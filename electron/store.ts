import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sanitizeLoadedConversations } from '../src/lib/message-recovery';
import type { StudioPreferences, StudioState } from '../src/types/ipc';

const STUDIO_DIR = path.join(os.homedir(), '.gemini', 'antigravity-cli-studio');
const STATE_PATH = path.join(STUDIO_DIR, 'state.json');

export const DEFAULT_PREFERENCES: StudioPreferences = {
  theme: 'dark',
  conversationWidth: 'standard',
  sidebarGrouping: 'workspace',
  uiFont: 'geist',
  monoFont: 'geist-mono',
  fontSize: 15,
  agyPath: '',
  appDataDir: 'antigravity-cli',
  defaultModel: 'gemini-4-neon',
  defaultEffort: 'high',
  defaultMode: 'default',
  sandbox: false,
  dangerouslySkipPermissions: false,
  notifications: true,
  keepInTray: true,
  autoApproveReadOnly: false,
};

export function createDefaultState(defaultWorkspace?: string): StudioState {
  const initialPath = defaultWorkspace || process.cwd();
  const initialProjectId = `proj_${Buffer.from(initialPath).toString('base64url').slice(0, 12)}`;
  const now = new Date().toISOString();
  return {
    projects: [
      {
        id: initialProjectId,
        path: initialPath,
        name: path.basename(initialPath) || initialPath,
        lastOpenedAt: now,
        pinned: true,
      },
    ],
    conversations: [],
    preferences: { ...DEFAULT_PREFERENCES },
    activeProjectId: initialProjectId,
    activeConversationId: undefined,
  };
}

export function loadStudioState(defaultWorkspace?: string): StudioState {
  try {
    if (!fs.existsSync(STATE_PATH)) {
      const initial = createDefaultState(defaultWorkspace);
      saveStudioState(initial);
      return initial;
    }
    const raw = fs.readFileSync(STATE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudioState>;
    const base = createDefaultState(defaultWorkspace);
    const rawConversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
    const { conversations, changed } = sanitizeLoadedConversations(rawConversations);
    const loadedState: StudioState = {
      projects: Array.isArray(parsed.projects) && parsed.projects.length > 0 ? parsed.projects : base.projects,
      conversations,
      preferences: { ...DEFAULT_PREFERENCES, ...(parsed.preferences || {}) },
      activeProjectId: parsed.activeProjectId || parsed.projects?.[0]?.id || base.activeProjectId,
      activeConversationId: parsed.activeConversationId,
    };
    if (changed) {
      try {
        saveStudioState(loadedState);
      } catch {
        // ignore read-only / transient disk failure
      }
    }
    return loadedState;
  } catch {
    return createDefaultState(defaultWorkspace);
  }
}

export function saveStudioState(state: StudioState): void {
  fs.mkdirSync(STUDIO_DIR, { recursive: true });
  const tmpPath = `${STATE_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, STATE_PATH);
}
