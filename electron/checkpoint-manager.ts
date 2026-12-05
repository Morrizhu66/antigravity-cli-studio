import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  CheckpointCaptureResult,
  CheckpointDiffResult,
  CheckpointFileChange,
  CheckpointRestoreResult,
} from '../src/types/ipc';

const execFileAsync = promisify(execFile);

const CHECKPOINTS_ROOT = path.join(os.homedir(), '.gemini', 'antigravity-cli-studio', 'checkpoints');
const MAX_SNAPSHOT_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB (pi-rewind safety cap)

const STATIC_EXCLUDES = [
  '.git/',
  '.git',
  '**/.git/',
  '**/.git',
  'node_modules/',
  '**/node_modules/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '**/__pycache__/',
  'dist/',
  'dist-electron/',
  'build/',
  'out/',
  '.next/',
  '.nuxt/',
  '.svelte-kit/',
  'target/',
  '.cache/',
  '.turbo/',
  '.parcel-cache/',
  '.DS_Store',
  '**/.DS_Store',
  '*.log',
  '.env',
  '.env.*',
];

// Per-workspace mutex so concurrent capture/diff/restore calls never collide on index.lock
const workspaceLocks = new Map<string, Promise<unknown>>();

function withWorkspaceLock<T>(cwd: string, fn: () => Promise<T>): Promise<T> {
  const key = path.resolve(cwd);
  const prev = workspaceLocks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  const settled = next.then(
    () => undefined,
    () => undefined
  );
  workspaceLocks.set(key, settled);
  return next;
}

/**
 * Strips inherited Git environment variables (e.g. GIT_DIR / GIT_WORK_TREE from Dev Containers
 * or custom shells) so shadow git operations NEVER accidentally mutate a user's real repo.
 */
function buildCleanGitEnv(extra?: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  delete env.GIT_OBJECT_DIRECTORY;
  delete env.GIT_ALTERNATE_OBJECT_DIRECTORIES;
  delete env.GIT_COMMON_DIR;
  delete env.GIT_NAMESPACE;
  delete env.GIT_PREFIX;
  if (extra) {
    Object.assign(env, extra);
  }
  return env;
}

function getShadowDir(cwd: string): string {
  const normalized = path.resolve(cwd);
  const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
  return path.join(CHECKPOINTS_ROOT, `${hash}.git`);
}

async function runShadowGit(
  shadowDir: string,
  cwd: string,
  args: string[],
  extraEnv?: Record<string, string>,
  timeoutMs = 20_000
): Promise<{ stdout: string; stderr: string }> {
  const fullArgs = [
    `--git-dir=${shadowDir}`,
    `--work-tree=${cwd}`,
    '-c',
    'core.autocrlf=false',
    '-c',
    'core.quotepath=false',
    '-c',
    'core.safecrlf=false',
    '-c',
    'user.name=Antigravity Studio',
    '-c',
    'user.email=studio@antigravity.local',
    ...args,
  ];
  return execFileAsync('git', fullArgs, {
    cwd,
    env: buildCleanGitEnv(extraEnv),
    timeout: timeoutMs,
    maxBuffer: 16 * 1024 * 1024,
  });
}

function collectOversizedPaths(cwd: string, maxFilesVisited = 6000): string[] {
  const largeRelPaths: string[] = [];
  const skipDirs = new Set([
    '.git',
    'node_modules',
    '.venv',
    'venv',
    '__pycache__',
    'dist',
    'dist-electron',
    'build',
    'out',
    '.next',
    '.nuxt',
    'target',
    '.cache',
    '.turbo',
  ]);
  const queue: string[] = [cwd];
  let visited = 0;

  while (queue.length > 0 && visited < maxFilesVisited) {
    const dir = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      visited++;
      if (visited >= maxFilesVisited) break;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) {
          queue.push(abs);
        }
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(abs);
          if (st.size > MAX_SNAPSHOT_FILE_BYTES) {
            const rel = path.relative(cwd, abs).split(path.sep).join('/');
            largeRelPaths.push(`/${rel}`);
          }
        } catch {
          // ignore unreadable
        }
      }
    }
  }
  return largeRelPaths;
}

function syncShadowExcludes(shadowDir: string, cwd: string): void {
  const infoDir = path.join(shadowDir, 'info');
  fs.mkdirSync(infoDir, { recursive: true });
  const lines: string[] = [...STATIC_EXCLUDES];

  // Respect project's own .gitignore patterns without modifying the workspace
  const gitignorePath = path.join(cwd, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    try {
      const raw = fs.readFileSync(gitignorePath, 'utf8');
      lines.push('# --- workspace .gitignore ---');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        lines.push(trimmed);
      }
    } catch {
      // ignore
    }
  }

  const largeFiles = collectOversizedPaths(cwd);
  if (largeFiles.length > 0) {
    lines.push('# --- oversized files (>10MiB) ---');
    lines.push(...largeFiles);
  }

  fs.writeFileSync(path.join(infoDir, 'exclude'), lines.join('\n') + '\n', 'utf8');
}

async function ensureShadowRepo(cwd: string): Promise<string> {
  const shadowDir = getShadowDir(cwd);
  if (!fs.existsSync(path.join(shadowDir, 'HEAD'))) {
    fs.mkdirSync(shadowDir, { recursive: true });
    await execFileAsync('git', ['init', '--bare', shadowDir], {
      env: buildCleanGitEnv(),
      timeout: 10_000,
    });
    // Record human-readable workspace origin for diagnostics
    fs.writeFileSync(path.join(shadowDir, 'workspace-path.txt'), path.resolve(cwd), 'utf8');
  }
  syncShadowExcludes(shadowDir, cwd);
  return shadowDir;
}

/**
 * Reads the workspace's OWN Git branch & HEAD (if it is a Git repo) purely read-only,
 * used for Pi-Rewind style cross-branch safety checks before restoring files.
 */
async function readWorkspaceGitRef(cwd: string): Promise<{ gitBranch?: string; gitHead?: string }> {
  try {
    const cleanEnv = buildCleanGitEnv();
    const { stdout: topOut } = await execFileAsync(
      'git',
      ['rev-parse', '--is-inside-work-tree'],
      { cwd, env: cleanEnv, timeout: 3000 }
    );
    if (topOut.trim() !== 'true') return {};
    let gitBranch: string | undefined;
    let gitHead: string | undefined;
    try {
      const { stdout } = await execFileAsync('git', ['branch', '--show-current'], {
        cwd,
        env: cleanEnv,
        timeout: 3000,
      });
      gitBranch = stdout.trim() || 'HEAD';
    } catch {
      // ignore
    }
    try {
      const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], {
        cwd,
        env: cleanEnv,
        timeout: 3000,
      });
      gitHead = stdout.trim() || undefined;
    } catch {
      // repo with no commits yet
    }
    return { gitBranch, gitHead };
  } catch {
    return {};
  }
}

async function getShadowHead(shadowDir: string, cwd: string): Promise<{ commit?: string; tree?: string }> {
  try {
    const { stdout: commitOut } = await runShadowGit(shadowDir, cwd, [
      'rev-parse',
      '--verify',
      'refs/heads/checkpoints',
    ]);
    const commit = commitOut.trim();
    if (!commit) return {};
    const { stdout: treeOut } = await runShadowGit(shadowDir, cwd, [
      'rev-parse',
      `${commit}^{tree}`,
    ]);
    return { commit, tree: treeOut.trim() };
  } catch {
    return {};
  }
}

export async function captureCheckpoint(
  cwd: string,
  label = 'turn'
): Promise<CheckpointCaptureResult | null> {
  if (!cwd || !fs.existsSync(cwd)) return null;
  const resolvedCwd = path.resolve(cwd);

  return withWorkspaceLock(resolvedCwd, async () => {
    const shadowDir = await ensureShadowRepo(resolvedCwd);
    const wsGit = await readWorkspaceGitRef(resolvedCwd);

    // Stage current workspace into isolated shadow index
    await runShadowGit(shadowDir, resolvedCwd, ['add', '-A', '--', '.']);
    const { stdout: treeOut } = await runShadowGit(shadowDir, resolvedCwd, ['write-tree']);
    const tree = treeOut.trim();

    const prev = await getShadowHead(shadowDir, resolvedCwd);
    if (prev.commit && prev.tree === tree) {
      return {
        commit: prev.commit,
        changed: false,
        gitBranch: wsGit.gitBranch,
        gitHead: wsGit.gitHead,
      };
    }

    const commitArgs = prev.commit
      ? ['commit-tree', tree, '-p', prev.commit, '-m', label]
      : ['commit-tree', tree, '-m', label];
    const { stdout: commitOut } = await runShadowGit(shadowDir, resolvedCwd, commitArgs);
    const commit = commitOut.trim();

    await runShadowGit(shadowDir, resolvedCwd, [
      'update-ref',
      'refs/heads/checkpoints',
      commit,
    ]);
    // Pin snapshot under refs/checkpoints/ so git gc never drops it
    await runShadowGit(shadowDir, resolvedCwd, [
      'update-ref',
      `refs/checkpoints/${commit.slice(0, 16)}`,
      commit,
    ]);

    return {
      commit,
      changed: true,
      gitBranch: wsGit.gitBranch,
      gitHead: wsGit.gitHead,
    };
  });
}

async function computeTempWorktreeTree(shadowDir: string, cwd: string): Promise<string> {
  const tmpIndex = path.join(shadowDir, `tmp-idx-${process.pid}-${Date.now()}`);
  try {
    const extraEnv = { GIT_INDEX_FILE: tmpIndex };
    await runShadowGit(shadowDir, cwd, ['add', '-A', '--', '.'], extraEnv);
    const { stdout } = await runShadowGit(shadowDir, cwd, ['write-tree'], extraEnv);
    return stdout.trim();
  } finally {
    try {
      if (fs.existsSync(tmpIndex)) fs.unlinkSync(tmpIndex);
    } catch {
      // ignore
    }
  }
}

export async function diffCheckpointToWorktree(
  cwd: string,
  targetCommit: string,
  expectedBranch?: string,
  expectedHead?: string
): Promise<CheckpointDiffResult> {
  const resolvedCwd = path.resolve(cwd);
  if (!cwd || !targetCommit || !fs.existsSync(resolvedCwd)) {
    return { files: [], totalInsertions: 0, totalDeletions: 0 };
  }

  return withWorkspaceLock(resolvedCwd, async () => {
    const shadowDir = await ensureShadowRepo(resolvedCwd);
    const wsGit = await readWorkspaceGitRef(resolvedCwd);
    const currentTree = await computeTempWorktreeTree(shadowDir, resolvedCwd);

    // Use --no-renames -z so Unicode/Chinese/space filenames parse 100% accurately
    const { stdout: statusRaw } = await runShadowGit(shadowDir, resolvedCwd, [
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      targetCommit,
      currentTree,
    ]);

    const { stdout: numstatRaw } = await runShadowGit(shadowDir, resolvedCwd, [
      'diff',
      '--no-renames',
      '--numstat',
      '-z',
      targetCommit,
      currentTree,
    ]);

    const statsMap = new Map<string, { insertions: number; deletions: number }>();
    if (numstatRaw) {
      const tokens = numstatRaw.split('\0').filter((t) => t.length > 0);
      for (const token of tokens) {
        const parts = token.split('\t');
        if (parts.length >= 3) {
          const ins = parts[0] === '-' ? 0 : Number(parts[0]) || 0;
          const del = parts[1] === '-' ? 0 : Number(parts[1]) || 0;
          const filePath = parts.slice(2).join('\t');
          statsMap.set(filePath, { insertions: ins, deletions: del });
        }
      }
    }

    const files: CheckpointFileChange[] = [];
    let totalInsertions = 0;
    let totalDeletions = 0;

    if (statusRaw) {
      const parts = statusRaw.split('\0');
      for (let i = 0; i + 1 < parts.length; i += 2) {
        const code = parts[i]?.trim();
        const filePath = parts[i + 1];
        if (!code || !filePath) continue;
        const status: 'M' | 'A' | 'D' = code.startsWith('A')
          ? 'A'
          : code.startsWith('D')
          ? 'D'
          : 'M';
        const st = statsMap.get(filePath) || { insertions: 0, deletions: 0 };
        totalInsertions += st.insertions;
        totalDeletions += st.deletions;
        files.push({
          path: filePath,
          status,
          insertions: st.insertions,
          deletions: st.deletions,
        });
      }
    }

    const branchMismatch =
      Boolean(expectedBranch && wsGit.gitBranch && expectedBranch !== wsGit.gitBranch);
    const headMoved = Boolean(expectedHead && wsGit.gitHead && expectedHead !== wsGit.gitHead);

    return {
      files,
      totalInsertions,
      totalDeletions,
      currentGitBranch: wsGit.gitBranch,
      currentGitHead: wsGit.gitHead,
      branchMismatch,
      headMoved,
    };
  });
}

export async function getCheckpointFileDiff(
  cwd: string,
  targetCommit: string,
  relPath: string
): Promise<{ oldText: string; newText: string; rawDiff: string }> {
  const resolvedCwd = path.resolve(cwd);
  return withWorkspaceLock(resolvedCwd, async () => {
    const shadowDir = await ensureShadowRepo(resolvedCwd);
    let oldText = '';
    try {
      const { stdout } = await runShadowGit(shadowDir, resolvedCwd, [
        'show',
        `${targetCommit}:${relPath}`,
      ]);
      oldText = stdout.slice(0, 140_000);
    } catch {
      oldText = '';
    }

    let newText = '';
    const absPath = path.resolve(resolvedCwd, relPath);
    try {
      if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
        newText = fs.readFileSync(absPath).subarray(0, 140_000).toString('utf8');
      }
    } catch {
      newText = '';
    }

    let rawDiff = '';
    try {
      const currentTree = await computeTempWorktreeTree(shadowDir, resolvedCwd);
      const { stdout } = await runShadowGit(shadowDir, resolvedCwd, [
        'diff',
        '--no-renames',
        targetCommit,
        currentTree,
        '--',
        relPath,
      ]);
      rawDiff = stdout;
    } catch {
      rawDiff = '';
    }

    return { oldText, newText, rawDiff };
  });
}

function pruneEmptyParentDirs(startDir: string, stopAtRoot: string): void {
  const rootResolved = path.resolve(stopAtRoot);
  let cur = path.resolve(startDir);
  while (cur.startsWith(rootResolved) && cur !== rootResolved) {
    try {
      const items = fs.readdirSync(cur);
      if (items.length === 0) {
        fs.rmdirSync(cur);
        cur = path.dirname(cur);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
}

/**
 * Safely restores workspace files back to `targetCommit`:
 * 1. Captures a pre-rollback safety snapshot first (enabling 1-click Undo Rollback / Redo).
 * 2. Computes the exact path-scoped diff between targetCommit and current safetyCommit.
 * 3. Checks out only Modified/Deleted paths from targetCommit and removes only files explicitly
 *    Added after targetCommit — NEVER executes `git clean`, so .env / node_modules / .git are 100% safe.
 */
export async function restoreCheckpoint(
  cwd: string,
  targetCommit: string
): Promise<CheckpointRestoreResult> {
  const resolvedCwd = path.resolve(cwd);
  if (!cwd || !targetCommit || !fs.existsSync(resolvedCwd)) {
    throw new Error('Workspace directory or checkpoint commit is missing');
  }

  // Step 1: Capture pre-rollback safety snapshot (locks workspace internally)
  const safety = await captureCheckpoint(resolvedCwd, 'pre-rollback-safety');
  if (!safety) {
    throw new Error('Failed to capture safety snapshot before rollback');
  }

  return withWorkspaceLock(resolvedCwd, async () => {
    const shadowDir = await ensureShadowRepo(resolvedCwd);

    const { stdout: statusRaw } = await runShadowGit(shadowDir, resolvedCwd, [
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      targetCommit,
      safety.commit,
    ]);

    const pathsToRestore: string[] = [];
    const pathsToDelete: string[] = [];

    if (statusRaw) {
      const parts = statusRaw.split('\0');
      for (let i = 0; i + 1 < parts.length; i += 2) {
        const code = parts[i]?.trim();
        const relPath = parts[i + 1];
        if (!code || !relPath) continue;
        // Guardrail: never touch anything inside .git
        if (relPath === '.git' || relPath.startsWith('.git/')) continue;
        if (code.startsWith('A')) {
          pathsToDelete.push(relPath);
        } else {
          // M or D (modified or deleted since targetCommit -> restore exact target bytes)
          pathsToRestore.push(relPath);
        }
      }
    }

    // Step 2: Remove only files explicitly added after targetCommit
    const deletedFiles: string[] = [];
    for (const rel of pathsToDelete) {
      const abs = path.resolve(resolvedCwd, rel);
      // Safety boundary check: must remain strictly inside workspace root
      if (!abs.startsWith(resolvedCwd + path.sep)) continue;
      try {
        if (fs.existsSync(abs)) {
          fs.rmSync(abs, { recursive: true, force: true });
          deletedFiles.push(rel);
          pruneEmptyParentDirs(path.dirname(abs), resolvedCwd);
        }
      } catch {
        // ignore locked files
      }
    }

    // Step 3: Restore modified & deleted files in safe ARG_MAX chunks
    const restoredFiles: string[] = [];
    const CHUNK = 80;
    for (let i = 0; i < pathsToRestore.length; i += CHUNK) {
      const slice = pathsToRestore.slice(i, i + CHUNK);
      await runShadowGit(shadowDir, resolvedCwd, ['checkout', targetCommit, '--', ...slice]);
      restoredFiles.push(...slice);
    }

    // Step 4: Sync shadow index to targetCommit cleanly
    await runShadowGit(shadowDir, resolvedCwd, ['read-tree', targetCommit]).catch(() => {});

    return {
      safetyCommit: safety.commit,
      restoredFiles,
      deletedFiles,
    };
  });
}
