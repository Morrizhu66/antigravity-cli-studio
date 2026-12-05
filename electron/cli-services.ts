import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AcpModelItem,
  ArtifactItem,
  CliInfo,
  GitFileChange,
  LauncherStatus,
  McpServerEntry,
  PluginEntry,
  SkillEntry,
  WorkspaceFileItem,
  WorkspaceGitInfo,
} from '../src/types/ipc';

const execFileAsync = promisify(execFile);

const HOME = os.homedir();
const CLI_SETTINGS_PATH = path.join(HOME, '.gemini', 'antigravity-cli', 'settings.json');
const CONFIG_MCP_PATH = path.join(HOME, '.gemini', 'config', 'mcp_config.json');

export function buildEnrichedEnv(extra?: Record<string, string>): NodeJS.ProcessEnv {
  const candidates: string[] = [
    path.join(HOME, '.gemini', 'bin'),
    path.join(HOME, '.local', 'bin'),
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ];

  // Include nvm node versions so node-based MCP servers work even when launched from Finder.
  const nvmDir = path.join(HOME, '.nvm', 'versions', 'node');
  try {
    if (fs.existsSync(nvmDir)) {
      const versions = fs
        .readdirSync(nvmDir)
        .filter((v) => v.startsWith('v'))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const v of versions) {
        const binDir = path.join(nvmDir, v, 'bin');
        if (fs.existsSync(binDir)) candidates.push(binDir);
      }
    }
  } catch {
    // ignore
  }

  const existing = (process.env.PATH || '').split(':').filter(Boolean);
  const merged = Array.from(new Set([...candidates, ...existing]));

  return {
    ...process.env,
    PATH: merged.join(':'),
    HOME,
    ...(extra || {}),
  };
}

export function resolveAgyBinary(customPath?: string): string {
  const candidates = [
    customPath?.trim(),
    process.env.AGY_BIN?.trim(),
    path.join(HOME, '.gemini', 'bin', 'agy'),
    path.join(HOME, '.local', 'bin', 'agy'),
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy',
    path.join(HOME, '.antigravity', 'bin', 'agy'),
  ].filter((p): p is string => Boolean(p));

  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        return c;
      }
    } catch {
      // ignore
    }
  }

  // Fallback to PATH lookup
  const envPath = buildEnrichedEnv().PATH || '';
  for (const dir of envPath.split(':')) {
    const p = path.join(dir, 'agy');
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        return p;
      }
    } catch {
      // ignore
    }
  }

  return '';
}

export function stripAnsiAndSpinners(input: string): string {
  // Remove ANSI CSI/OSC sequences and carriage-return spinner frames
  const noAnsi = input
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\x1b\][^\x07]*\x07/g, '');
  const lines = noAnsi.split('\n').map((line) => {
    const parts = line.split('\r');
    return parts[parts.length - 1];
  });
  return lines.join('\n').trim();
}

async function runAgy(
  args: string[],
  customPath?: string,
  timeoutMs = 15000
): Promise<{ stdout: string; stderr: string; ok: boolean }> {
  const bin = resolveAgyBinary(customPath);
  if (!bin) {
    return { stdout: '', stderr: 'agy binary not found', ok: false };
  }
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      env: buildEnrichedEnv(),
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    });
    return {
      stdout: stripAnsiAndSpinners(stdout),
      stderr: stripAnsiAndSpinners(stderr),
      ok: true,
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string };
    return {
      stdout: stripAnsiAndSpinners(e.stdout || ''),
      stderr: stripAnsiAndSpinners(e.stderr || e.message || 'Command failed'),
      ok: false,
    };
  }
}

export async function getCliInfo(customPath?: string): Promise<CliInfo> {
  const bin = resolveAgyBinary(customPath);
  if (!bin) {
    return {
      found: false,
      path: '',
      version: '',
      authDetected: false,
      settingsPath: CLI_SETTINGS_PATH,
    };
  }
  const ver = await runAgy(['--version'], bin, 6000);
  const authDetected =
    fs.existsSync(path.join(HOME, '.gemini', 'antigravity', 'installation_id')) ||
    fs.existsSync(path.join(HOME, '.gemini', 'oauth_creds.json')) ||
    fs.existsSync(CLI_SETTINGS_PATH);

  return {
    found: true,
    path: bin,
    version: ver.ok ? ver.stdout.split('\n')[0].trim() : 'unknown',
    authDetected,
    settingsPath: CLI_SETTINGS_PATH,
  };
}

export async function listCliModels(customPath?: string): Promise<AcpModelItem[]> {
  const res = await runAgy(['models'], customPath, 15000);
  if (!res.ok || !res.stdout) return [];
  const items: AcpModelItem[] = [];
  for (const rawLine of res.stdout.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Fetching')) continue;
    const match = line.match(/^(\S+)\s+(.+)$/);
    if (match) {
      items.push({ modelId: match[1].trim(), name: match[2].trim() });
    }
  }
  return items;
}

export async function listMcpServers(customPath?: string): Promise<McpServerEntry[]> {
  const res = await runAgy(['mcp', 'list'], customPath, 10000);
  let configMap: Record<string, Record<string, unknown>> = {};
  try {
    if (fs.existsSync(CONFIG_MCP_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_MCP_PATH, 'utf8'));
      configMap = parsed.mcpServers || {};
    }
  } catch {
    // ignore
  }

  const entries: McpServerEntry[] = [];
  if (res.ok && res.stdout) {
    const lines = res.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (line.startsWith('NAME') || line.startsWith('No MCP')) continue;
      // Columns: NAME  TYPE  STATUS  COMMAND/URL
      const parts = line.split(/\s{2,}/);
      if (parts.length >= 4) {
        const name = parts[0].trim();
        entries.push({
          name,
          type: parts[1].trim(),
          status: parts[2].trim(),
          commandOrUrl: parts.slice(3).join('  ').trim(),
          raw: configMap[name],
        });
      }
    }
  }

  if (entries.length === 0 && Object.keys(configMap).length > 0) {
    for (const [name, cfg] of Object.entries(configMap)) {
      const cmd = typeof cfg.command === 'string'
        ? `${cfg.command} ${Array.isArray(cfg.args) ? cfg.args.join(' ') : ''}`.trim()
        : String(cfg.url || cfg.httpUrl || '');
      entries.push({
        name,
        type: cfg.command ? 'stdio' : 'http',
        status: cfg.disabled ? 'disabled' : 'enabled',
        commandOrUrl: cmd,
        raw: cfg,
      });
    }
  }
  return entries;
}

export async function addMcpServer(
  input: {
    name: string;
    transport: 'stdio' | 'http' | 'sse';
    commandOrUrl: string;
    args?: string[];
    env?: Record<string, string>;
  },
  customPath?: string
): Promise<{ ok: boolean; output: string }> {
  const args = ['mcp', 'add', '--transport', input.transport];
  if (input.env) {
    for (const [k, v] of Object.entries(input.env)) {
      if (k.trim()) args.push('--env', `${k.trim()}=${v}`);
    }
  }
  args.push(input.name.trim(), input.commandOrUrl.trim());
  if (input.transport === 'stdio' && input.args && input.args.length > 0) {
    args.push('--', ...input.args);
  }
  const res = await runAgy(args, customPath, 15000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

export async function removeMcpServer(name: string, customPath?: string): Promise<{ ok: boolean; output: string }> {
  const res = await runAgy(['mcp', 'remove', name], customPath, 10000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

export async function toggleMcpServer(
  name: string,
  enabled: boolean,
  customPath?: string
): Promise<{ ok: boolean; output: string }> {
  const res = await runAgy(['mcp', enabled ? 'enable' : 'disable', name], customPath, 10000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

export async function listPlugins(customPath?: string): Promise<PluginEntry[]> {
  const res = await runAgy(['plugin', 'list', '--json'], customPath, 10000);
  if (!res.ok || !res.stdout) return [];
  try {
    const start = res.stdout.indexOf('[');
    if (start === -1) return [];
    const parsed = JSON.parse(res.stdout.slice(start));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function togglePlugin(
  name: string,
  enabled: boolean,
  customPath?: string
): Promise<{ ok: boolean; output: string }> {
  const res = await runAgy(['plugin', enabled ? 'enable' : 'disable', name], customPath, 10000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

export async function installPlugin(target: string, customPath?: string): Promise<{ ok: boolean; output: string }> {
  const res = await runAgy(['plugin', 'install', target], customPath, 30000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

export async function uninstallPlugin(name: string, customPath?: string): Promise<{ ok: boolean; output: string }> {
  const res = await runAgy(['plugin', 'uninstall', name], customPath, 15000);
  return { ok: res.ok, output: res.stdout || res.stderr };
}

function parseSkillMarkdown(raw: string, fallbackName: string): { name: string; description: string } {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---/);
  let name = fallbackName;
  let description = '';
  if (match) {
    const fm = match[1];
    const nameMatch = fm.match(/^name:\s*(.+)$/m);
    if (nameMatch) name = nameMatch[1].trim().replace(/^['"]|['"]$/g, '');
    const descInline = fm.match(/^description:\s*(.+)$/m);
    if (descInline) {
      const val = descInline[1].trim();
      if (val !== '>-' && val !== '|' && val !== '>') {
        description = val.replace(/^['"]|['"]$/g, '');
      } else {
        const lines = fm.split('\n');
        const idx = lines.findIndex((l) => /^description:/.test(l));
        const block: string[] = [];
        for (let i = idx + 1; i < lines.length; i++) {
          if (/^\s+/.test(lines[i])) block.push(lines[i].trim());
          else break;
        }
        description = block.join(' ');
      }
    }
  }
  return { name, description };
}

export async function listSkills(workspaceDir?: string): Promise<SkillEntry[]> {
  const roots: Array<{ dir: string; source: SkillEntry['source'] }> = [
    { dir: path.join(HOME, '.gemini', 'config', 'skills'), source: 'global' },
    { dir: path.join(HOME, '.gemini', 'skills'), source: 'global' },
    { dir: path.join(HOME, '.gemini', 'antigravity', 'global_skills'), source: 'global' },
    { dir: path.join(HOME, '.agents', 'skills'), source: 'agents' },
    { dir: path.join(HOME, '.gemini', 'antigravity', 'builtin', 'skills'), source: 'builtin' },
  ];

  // Also scan plugin skills
  const pluginRoot = path.join(HOME, '.gemini', 'config', 'plugins');
  try {
    if (fs.existsSync(pluginRoot)) {
      for (const plug of fs.readdirSync(pluginRoot)) {
        const sdir = path.join(pluginRoot, plug, 'skills');
        if (fs.existsSync(sdir)) roots.push({ dir: sdir, source: 'plugin' });
      }
    }
  } catch {
    // ignore
  }

  if (workspaceDir) {
    // Match agy acp's workspace skill roots (.agents/skills, .agent/skills) plus .gemini/.claude
    roots.push({ dir: path.join(workspaceDir, '.agents', 'skills'), source: 'workspace' });
    roots.push({ dir: path.join(workspaceDir, '.agent', 'skills'), source: 'workspace' });
    roots.push({ dir: path.join(workspaceDir, '.gemini', 'skills'), source: 'workspace' });
    roots.push({ dir: path.join(workspaceDir, '.claude', 'skills'), source: 'workspace' });
  }

  const seenPaths = new Set<string>();
  const skills: SkillEntry[] = [];

  for (const { dir, source } of roots) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir)) {
        const skillFile = path.join(dir, entry, 'SKILL.md');
        if (!fs.existsSync(skillFile)) continue;
        const real = fs.realpathSync(skillFile);
        if (seenPaths.has(real)) continue;
        seenPaths.add(real);
        const content = fs.readFileSync(skillFile, 'utf8');
        const meta = parseSkillMarkdown(content, entry);
        skills.push({
          name: meta.name,
          description: meta.description,
          source,
          path: skillFile,
          content,
        });
      }
    } catch {
      // ignore unreadable dirs
    }
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export function readCliSettings(): Record<string, unknown> {
  try {
    if (!fs.existsSync(CLI_SETTINGS_PATH)) return {};
    return JSON.parse(fs.readFileSync(CLI_SETTINGS_PATH, 'utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function writeCliSettings(patch: Record<string, unknown>): Record<string, unknown> {
  const current = readCliSettings();
  const next = { ...current, ...patch };
  fs.mkdirSync(path.dirname(CLI_SETTINGS_PATH), { recursive: true });
  fs.writeFileSync(CLI_SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export async function getWorkspaceGitInfo(cwd: string): Promise<WorkspaceGitInfo> {
  if (!cwd || !fs.existsSync(cwd)) {
    return { isRepo: false, branch: '', changes: [] };
  }
  try {
    const { stdout: topOut } = await execFileAsync('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd,
      timeout: 4000,
    });
    if (topOut.trim() !== 'true') {
      return { isRepo: false, branch: '', changes: [] };
    }
    let branch = 'HEAD';
    try {
      const { stdout: b } = await execFileAsync('git', ['branch', '--show-current'], { cwd, timeout: 4000 });
      branch = b.trim() || 'HEAD';
    } catch {
      // ignore
    }
    const { stdout: statusOut } = await execFileAsync('git', ['status', '--porcelain=v1'], {
      cwd,
      timeout: 5000,
    });
    const changes: GitFileChange[] = [];
    for (const line of statusOut.split('\n')) {
      if (!line) continue;
      const xy = line.slice(0, 2);
      const filePath = line.slice(3).trim();
      changes.push({
        path: filePath,
        status: xy.trim() || 'M',
        staged: xy[0] !== ' ' && xy[0] !== '?',
        untracked: xy === '??',
      });
    }
    return { isRepo: true, branch, changes };
  } catch {
    return { isRepo: false, branch: '', changes: [] };
  }
}

export async function getGitFileDiff(
  cwd: string,
  filePath: string
): Promise<{ oldText: string; newText: string; rawDiff: string }> {
  const absPath = path.resolve(cwd, filePath);
  let newText = '';
  try {
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      const buf = fs.readFileSync(absPath);
      newText = buf.subarray(0, 120_000).toString('utf8');
    }
  } catch {
    // ignore
  }

  let oldText = '';
  try {
    const { stdout } = await execFileAsync('git', ['show', `HEAD:${filePath}`], {
      cwd,
      timeout: 4000,
      maxBuffer: 2 * 1024 * 1024,
    });
    oldText = stdout;
  } catch {
    oldText = '';
  }

  let rawDiff = '';
  try {
    const { stdout } = await execFileAsync('git', ['diff', '--', filePath], {
      cwd,
      timeout: 4000,
      maxBuffer: 2 * 1024 * 1024,
    });
    rawDiff = stdout;
  } catch {
    rawDiff = '';
  }

  return { oldText, newText, rawDiff };
}

const IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.nuxt',
  '__pycache__',
  '.venv',
  'target',
  'launcher',
]);

export function searchWorkspaceFiles(cwd: string, query: string, limit = 40): WorkspaceFileItem[] {
  if (!cwd || !fs.existsSync(cwd)) return [];
  const q = query.trim().toLowerCase();
  const results: WorkspaceFileItem[] = [];
  const queue: string[] = [cwd];
  let visited = 0;

  while (queue.length > 0 && results.length < limit && visited < 4000) {
    const current = queue.shift()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      visited++;
      if (IGNORE_DIRS.has(entry.name)) continue;
      if (entry.name.startsWith('.') && entry.name !== '.env' && !entry.name.startsWith('.gemini')) {
        continue;
      }
      const absPath = path.join(current, entry.name);
      const relPath = path.relative(cwd, absPath);
      const isDir = entry.isDirectory();

      if (!q || relPath.toLowerCase().includes(q) || entry.name.toLowerCase().includes(q)) {
        results.push({ name: entry.name, relPath, absPath, isDir });
        if (results.length >= limit) break;
      }

      if (isDir) {
        queue.push(absPath);
      }
    }
  }

  return results;
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const BINARY_EXTS = new Set([
  '.pdf',
  '.mp4',
  '.mov',
  '.avi',
  '.mkv',
  '.webm',
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.zip',
  '.tar',
  '.gz',
  '.7z',
  '.rar',
  '.dmg',
  '.pkg',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.wasm',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.sqlite',
  '.db',
  '.ico',
  '.icns',
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.heic',
  '.bmp',
]);

export function inspectDroppedPaths(paths: string[]): Array<{
  path: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl?: string;
  isDir: boolean;
  kind: 'image' | 'file';
}> {
  const out: Array<{
    path: string;
    name: string;
    size: number;
    mimeType: string;
    dataUrl?: string;
    isDir: boolean;
    kind: 'image' | 'file';
  }> = [];

  for (const rawPath of paths) {
    if (!rawPath) continue;
    let absPath = rawPath.trim();
    if (absPath.startsWith('file://')) {
      try {
        absPath = decodeURIComponent(new URL(absPath).pathname);
      } catch {
        absPath = decodeURIComponent(absPath.replace(/^file:\/\//, ''));
      }
    }
    if (!absPath || !fs.existsSync(absPath)) continue;
    try {
      const stat = fs.statSync(absPath);
      const isDir = stat.isDirectory();
      const name = path.basename(absPath) || absPath;
      const ext = path.extname(absPath).toLowerCase();
      const imgMime = !isDir ? IMAGE_MIME_BY_EXT[ext] : undefined;
      let dataUrl: string | undefined;
      if (imgMime && stat.size <= 8 * 1024 * 1024) {
        const b64 = fs.readFileSync(absPath).toString('base64');
        dataUrl = `data:${imgMime};base64,${b64}`;
      }
      out.push({
        path: absPath,
        name,
        size: isDir ? 0 : stat.size,
        mimeType: imgMime || (isDir ? 'inode/directory' : 'application/octet-stream'),
        dataUrl,
        isDir,
        kind: dataUrl ? 'image' : 'file',
      });
    } catch {
      // skip inaccessible path
    }
  }
  return out;
}

export function readFileForContext(absPath: string): {
  text: string;
  mimeType: string;
  truncated: boolean;
  isBinary?: boolean;
  isDir?: boolean;
} {
  const MAX = 180_000;
  const stat = fs.statSync(absPath);
  if (stat.isDirectory()) {
    return {
      text: '',
      mimeType: 'inode/directory',
      truncated: false,
      isDir: true,
    };
  }
  const ext = path.extname(absPath).toLowerCase();
  if (BINARY_EXTS.has(ext)) {
    return {
      text: '',
      mimeType: IMAGE_MIME_BY_EXT[ext] || 'application/octet-stream',
      truncated: false,
      isBinary: true,
    };
  }
  const truncated = stat.size > MAX;
  const fd = fs.openSync(absPath, 'r');
  try {
    const len = Math.min(stat.size, MAX);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, 0);
    // Detect binary files via NUL bytes in first 8KB
    const sample = buf.subarray(0, Math.min(len, 8192));
    if (sample.includes(0)) {
      return {
        text: '',
        mimeType: 'application/octet-stream',
        truncated: false,
        isBinary: true,
      };
    }
    const mimeMap: Record<string, string> = {
      '.ts': 'text/typescript',
      '.tsx': 'text/typescript',
      '.js': 'text/javascript',
      '.jsx': 'text/javascript',
      '.json': 'application/json',
      '.md': 'text/markdown',
      '.py': 'text/x-python',
      '.css': 'text/css',
      '.html': 'text/html',
      '.xml': 'application/xml',
      '.yaml': 'text/yaml',
      '.yml': 'text/yaml',
      '.sh': 'text/x-shellscript',
    };
    return {
      text: buf.toString('utf8'),
      mimeType: mimeMap[ext] || 'text/plain',
      truncated,
      isBinary: false,
      isDir: false,
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function listArtifacts(cwd: string, sessionId?: string): ArtifactItem[] {
  const items: ArtifactItem[] = [];
  const exts = new Set(['.md', '.html', '.htm', '.txt', '.json', '.png', '.svg']);

  const scanDir = (dir: string, source: 'brain' | 'workspace', depth = 0) => {
    if (!dir || !fs.existsSync(dir) || depth > 2) return;
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (IGNORE_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        const abs = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (source === 'brain' || entry.name === 'docs' || entry.name === 'artifacts') {
            scanDir(abs, source, depth + 1);
          }
        } else {
          const ext = path.extname(entry.name).toLowerCase();
          if (exts.has(ext)) {
            const st = fs.statSync(abs);
            items.push({
              name: entry.name,
              path: abs,
              ext,
              size: st.size,
              updatedAt: st.mtime.toISOString(),
              source,
            });
          }
        }
      }
    } catch {
      // ignore
    }
  };

  if (sessionId) {
    scanDir(path.join(HOME, '.gemini', 'antigravity-cli', 'brain', sessionId), 'brain');
    scanDir(path.join(HOME, '.gemini', 'antigravity', 'brain', sessionId), 'brain');
  }
  if (cwd) {
    scanDir(cwd, 'workspace');
  }

  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 60);
}

export async function openInExternalTerminal(
  cwd: string,
  conversationId?: string,
  customPath?: string
): Promise<{ ok: boolean; error?: string }> {
  const bin = resolveAgyBinary(customPath) || 'agy';
  const targetCwd = cwd && fs.existsSync(cwd) ? cwd : HOME;
  const safeCwd = targetCwd.replace(/'/g, "'\\''");
  const safeBin = bin.replace(/'/g, "'\\''");
  const convArg = conversationId ? ` --conversation '${conversationId.replace(/'/g, "'\\''")}'` : '';
  const shellCmd = `cd '${safeCwd}' && '${safeBin}'${convArg}`;
  const appleScript = `tell application "Terminal"\nactivate\ndo script "${shellCmd.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\nend tell`;
  try {
    await execFileAsync('osascript', ['-e', appleScript], { timeout: 6000 });
    return { ok: true };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function getLauncherPaths(appRoot: string): LauncherStatus {
  const appBundlePath = path.join(appRoot, 'launcher', 'Antigravity CLI Studio.app');
  const systemAppPath = path.join('/Applications', 'Antigravity CLI Studio.app');
  const userAppPath = path.join(HOME, 'Applications', 'Antigravity CLI Studio.app');
  const cliLauncherPath = path.join(appRoot, 'bin', 'agy-ui');
  const cliInstalledPath = path.join(HOME, '.local', 'bin', 'agy-ui');

  let cliInstalled = false;
  try {
    cliInstalled = fs.existsSync(cliInstalledPath);
  } catch {
    cliInstalled = false;
  }

  return {
    appBundlePath,
    appBundleExists: fs.existsSync(appBundlePath),
    installedAppExists: fs.existsSync(systemAppPath) || fs.existsSync(userAppPath),
    cliLauncherPath,
    cliInstalledPath,
    cliInstalled,
  };
}

export async function installLaunchers(appRoot: string): Promise<{ ok: boolean; message: string; status: LauncherStatus }> {
  const paths = getLauncherPaths(appRoot);
  try {
    const localBinDir = path.join(HOME, '.local', 'bin');
    fs.mkdirSync(localBinDir, { recursive: true });
    if (fs.existsSync(paths.cliInstalledPath) || fs.lstatSync(paths.cliInstalledPath).isSymbolicLink()) {
      fs.unlinkSync(paths.cliInstalledPath);
    }
  } catch {
    // ignore lstat if missing
  }

  try {
    const isPackagedAsar = appRoot.includes(`${path.sep}app.asar`);
    if (isPackagedAsar) {
      const wrapper = `#!/usr/bin/env bash\nset -euo pipefail\nif [ "\${1:-}" = "--help" ] || [ "\${1:-}" = "-h" ]; then\n  echo "Usage: agy-ui [workspace-path]"\n  exit 0\nfi\nif [ -n "\${1:-}" ]; then\n  TARGET="$(cd "\$1" 2>/dev/null && pwd || echo "\$1")"\n  open -a "Antigravity CLI Studio" --args "\$TARGET"\nelse\n  open -a "Antigravity CLI Studio"\nfi\n`;
      fs.writeFileSync(paths.cliInstalledPath, wrapper, { mode: 0o755 });
      return {
        ok: true,
        message: '已安装命令行入口到 ~/.local/bin/agy-ui',
        status: getLauncherPaths(appRoot),
      };
    }

    if (fs.existsSync(paths.cliLauncherPath)) {
      fs.chmodSync(paths.cliLauncherPath, 0o755);
      fs.symlinkSync(paths.cliLauncherPath, paths.cliInstalledPath);
    }
    let targetAppsDir = '/Applications';
    try {
      fs.accessSync('/Applications', fs.constants.W_OK);
    } catch {
      targetAppsDir = path.join(HOME, 'Applications');
      fs.mkdirSync(targetAppsDir, { recursive: true });
    }
    const dstApp = path.join(targetAppsDir, 'Antigravity CLI Studio.app');
    if (fs.existsSync(paths.appBundlePath)) {
      if (fs.existsSync(dstApp)) {
        fs.rmSync(dstApp, { recursive: true, force: true });
      }
      await execFileAsync('cp', ['-R', paths.appBundlePath, dstApp], { timeout: 10000 });
      const lsregister =
        '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
      if (fs.existsSync(lsregister)) {
        await execFileAsync(lsregister, ['-f', dstApp], { timeout: 5000 }).catch(() => {});
      }
    }
    return {
      ok: true,
      message: `已安装到 ${dstApp} 与 ~/.local/bin/agy-ui`,
      status: getLauncherPaths(appRoot),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
      status: getLauncherPaths(appRoot),
    };
  }
}
