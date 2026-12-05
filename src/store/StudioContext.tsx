import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  FONT_SIZE_OPTIONS,
  getMonoFontFamily,
  getRootFontSizePx,
  getUiFontFamily,
} from '@/lib/fonts';
import { getThemePreset } from '@/lib/themes';
import {
  clampEffortForModel,
  resolveModelChoicesAndEfforts,
  splitCompoundModelId,
} from '@/lib/models';
import {
  computeOrphanEndedAt,
  finalizeInterruptedMessage,
  messageHasOpenState,
} from '@/lib/message-recovery';
import type {
  AcpConfigOption,
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpModeItem,
  AcpModelItem,
  AcpPermissionRequest,
  AcpPromptBlock,
  AcpSessionNewResult,
  AcpSessionUpdateEvent,
  AcpSlashCommand,
} from '../types/acp';
import type {
  AcpStatusSnapshot,
  AttachmentPreview,
  BtwSessionState,
  CliInfo,
  ConfirmationBlock,
  ConversationBranchRecord,
  ConversationMessage,
  ConversationRecord,
  ElicitationAnswerSummary,
  ElicitationBlock,
  FilePreviewTarget,
  LauncherStatus,
  ProjectOverrides,
  ProjectRecord,
  QueuedPromptItem,
  SkillEntry,
  StudioPreferences,
  StudioState,
  ToolCallBlock,
  TurnBlock,
  TurnCheckpoint,
  WorkspaceGitInfo,
} from '../types/ipc';

export interface ComposerDraftInjection {
  text: string;
  attachments: AttachmentPreview[];
  key: number;
  append?: boolean;
}

export interface RollbackOptions {
  restoreFiles: boolean;
  restorePromptToComposer: boolean;
}

export function getAcpSessionId(conv: ConversationRecord): string {
  return conv.acpSessionId || conv.id;
}

export type MainView = 'launcher' | 'chat' | 'skills' | 'mcp' | 'plugins' | 'settings';
export type SettingsSection = 'general' | 'appearance' | 'workspace' | 'system';
export type AuxTab = 'btw' | 'files' | 'artifacts' | 'terminal';

const DEFAULT_PREFS: StudioPreferences = {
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

interface StudioContextValue {
  ready: boolean;
  cliInfo: CliInfo;
  acpStatus: AcpStatusSnapshot;
  launcherStatus: LauncherStatus | null;
  state: StudioState;
  activeProject: ProjectRecord | undefined;
  activeConversation: ConversationRecord | undefined;
  gitInfo: WorkspaceGitInfo;
  allSkills: SkillEntry[];
  workspaceSkills: SkillEntry[];
  availableModels: AcpModelItem[];
  availableModes: AcpModeItem[];
  configOptions: AcpConfigOption[];
  btwConfigOptions: AcpConfigOption[];
  slashCommands: AcpSlashCommand[];
  pendingPermissions: AcpPermissionRequest[];
  pendingElicitations: AcpElicitationRequest[];
  mainView: MainView;
  setMainView: (view: MainView) => void;
  settingsSection: SettingsSection;
  setSettingsSection: (section: SettingsSection) => void;
  openSettings: (section?: SettingsSection) => void;
  leftSidebarOpen: boolean;
  setLeftSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
  rightAuxOpen: boolean;
  setRightAuxOpen: React.Dispatch<React.SetStateAction<boolean>>;
  rightAuxTab: AuxTab;
  setRightAuxTab: (tab: AuxTab) => void;
  toggleRightInspector: () => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  rewindPickerOpen: boolean;
  setRewindPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  rollbackTargetMsgId: string | null;
  openRollbackDialog: (userMsgId: string) => void;
  closeRollbackDialog: () => void;
  terminalAutoCommand: { cmd?: string[]; key: number } | null;
  launchTerminalWithCommand: (cmd?: string[]) => void;

  // Actions
  refreshCliAndModels: () => Promise<void>;
  refreshGitInfo: () => Promise<void>;
  reconnectAcp: (overrides?: {
    agyPath?: string;
    appDataDir?: string;
    sandbox?: boolean;
    dangerouslySkipPermissions?: boolean;
  }) => Promise<void>;
  addProjectFolder: (folderPath?: string) => Promise<ProjectRecord | null>;
  selectProject: (projectId: string, openLauncher?: boolean) => void;
  removeProject: (projectId: string) => void;
  updateProjectOverrides: (projectId: string, overrides: ProjectOverrides) => void;
  updatePreferences: (patch: Partial<StudioPreferences>) => void;

  createConversation: (projectPath?: string) => Promise<ConversationRecord | null>;
  pickFolderAndCreateConversation: () => Promise<ConversationRecord | null>;
  rebindConversationWorkspace: (convId: string, projectPath: string) => Promise<void>;
  selectConversation: (convId: string) => Promise<void>;
  updateConversationMeta: (
    convId: string,
    patch: Partial<Pick<ConversationRecord, 'title' | 'pinned' | 'starred' | 'archived'>>
  ) => void;
  deleteConversation: (convId: string) => Promise<void>;
  forkConversation: (convId: string) => Promise<void>;

  sendMessage: (
    text: string,
    attachments?: AttachmentPreview[],
    opts?: { targetConversation?: ConversationRecord }
  ) => Promise<void>;
  regenerateAssistantMessage: (assistantMsgId: string) => Promise<void>;
  queuedPrompts: QueuedPromptItem[];
  enqueuePrompt: (text: string, attachments?: AttachmentPreview[]) => void;
  removeQueuedPrompt: (id: string) => void;
  clearQueuedPrompts: () => void;
  pendingComposerAttachments: AttachmentPreview[];
  clearPendingComposerAttachments: () => void;
  addComposerAttachments: (items: AttachmentPreview[]) => void;
  attachFileToComposer: (relPath: string, absPath: string) => void;
  attachSkillToComposer: (skill: SkillEntry) => void;
  pendingComposerDraft: ComposerDraftInjection | null;
  clearPendingComposerDraft: () => void;
  filePreview: FilePreviewTarget | null;
  openFilePreview: (absPath: string, line?: number, endLine?: number) => void;
  closeFilePreview: () => void;
  cancelActiveTurn: () => void;
  setConfigOption: (configId: string, value: string) => Promise<void>;
  setMode: (modeId: string) => Promise<void>;
  setTurboMode: (enabled: boolean, fallbackMode?: string) => Promise<void>;
  resolvePermission: (requestId: string, optionId: string | null) => Promise<void>;
  resolveElicitation: (
    requestId: string,
    response: AcpElicitationResponse,
    summary?: ElicitationAnswerSummary[]
  ) => Promise<void>;
  rollbackToMessage: (
    convId: string,
    userMsgId: string,
    options: RollbackOptions
  ) => Promise<void>;
  undoLastRollback: (convId: string) => Promise<void>;
  switchConversationBranch: (
    convId: string,
    branchId: string,
    restoreFiles?: boolean
  ) => Promise<void>;
  dismissRollbackBanner: (convId: string) => void;

  // Ephemeral /btw Side-Chat (pure native session/fork, zero pollution of main context)
  activeBtwKey: string;
  activeBtwSession: BtwSessionState | undefined;
  btwFocusKey: number;
  openBtwSideChat: (initialQuestion?: string) => void;
  toggleBtwSideChat: () => void;
  sendBtwMessage: (text: string, attachments?: AttachmentPreview[]) => Promise<void>;
  cancelBtwTurn: () => void;
  resetBtwSession: () => Promise<void>;
  syncBtwFromMain: () => Promise<void>;
  setBtwConfigOption: (configId: 'model' | 'thought_level', value: string) => Promise<void>;
  resetBtwModelToMain: () => Promise<void>;
  promoteBtwToConversation: () => Promise<void>;
  insertTextToMainComposer: (text: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

const LOCAL_SLASH_COMMANDS: AcpSlashCommand[] = [
  { name: 'btw', description: '侧边聊天：基于当前上下文随时提问，不污染主对话（⌘⇧B）' },
  { name: 'new', description: '新建一个对话会话' },
  { name: 'clear', description: '新建空白对话并清空上下文' },
  { name: 'rewind', description: '打开时光机回退选择器（也可连按两次 Esc）' },
  { name: 'undo', description: '回退上一轮对话与文件改动' },
  { name: 'terminal', description: '在右侧打开集成终端并启动 agy CLI' },
  { name: 'mcp', description: '打开 MCP Servers 管理界面' },
  { name: 'plugins', description: '打开插件管理界面' },
  { name: 'skills', description: '浏览已安装的 Skills' },
  { name: 'settings', description: '打开应用与权限设置' },
];

async function buildAcpPromptBlocks(
  rawText: string,
  attachments: AttachmentPreview[] = [],
  prefix?: string
): Promise<AcpPromptBlock[]> {
  const trimmed = rawText.trim();
  const promptBlocks: AcpPromptBlock[] = [];
  if (prefix) {
    promptBlocks.push({ type: 'text', text: prefix });
  }
  const attachedSkills = attachments.filter((a) => a.kind === 'skill');

  for (const att of attachments) {
    if (att.kind === 'skill') {
      if (att.path) {
        try {
          const fileData = await window.agyStudio.readFileContext(att.path);
          if (!fileData.isDir && !fileData.isBinary) {
            promptBlocks.push({
              type: 'resource',
              resource: {
                uri: `file://${att.path}`,
                mimeType: 'text/markdown',
                text: fileData.text,
              },
            });
          }
        } catch {
          // Fall back to referencing skill path in header
        }
      }
    } else if (att.kind === 'image' && att.dataUrl) {
      const match = att.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        promptBlocks.push({
          type: 'image',
          mimeType: match[1],
          data: match[2],
        });
      }
    } else if (att.kind === 'file' && att.path) {
      if (att.isDir) {
        promptBlocks.push({ type: 'text', text: `[Attached directory: ${att.path}]` });
      } else {
        try {
          const fileData = await window.agyStudio.readFileContext(att.path);
          if (fileData.isDir) {
            promptBlocks.push({ type: 'text', text: `[Attached directory: ${att.path}]` });
          } else if (fileData.isBinary) {
            promptBlocks.push({
              type: 'text',
              text: `[Attached file: ${att.path}]`,
            });
          } else {
            promptBlocks.push({
              type: 'resource',
              resource: {
                uri: `file://${att.path}`,
                mimeType: fileData.mimeType,
                text: fileData.text,
              },
            });
          }
        } catch {
          promptBlocks.push({ type: 'text', text: `[Attached file: ${att.path}]` });
        }
      }
    }
  }

  if (attachedSkills.length > 0) {
    const skillLines = attachedSkills.map((s) =>
      s.path ? `- /${s.name} (file://${s.path})` : `- /${s.name}`
    );
    const skillHeader = `[Activated Skills (${attachedSkills.length}) — follow all of these skill instructions for this request:]\n${skillLines.join('\n')}`;
    promptBlocks.push({
      type: 'text',
      text: trimmed ? `${skillHeader}\n\n${rawText}` : skillHeader,
    });
  } else if (trimmed) {
    promptBlocks.push({ type: 'text', text: rawText });
  }

  return promptBlocks;
}

function applyAcpUpdateToAssistantMessage(
  baseMsg: ConversationMessage,
  update: AcpSessionUpdateEvent['update']
): ConversationMessage {
  const kind = update.sessionUpdate;
  const msg: ConversationMessage = {
    ...baseMsg,
    blocks: [...(baseMsg.blocks || [])],
  };
  const blocks = msg.blocks as TurnBlock[];

  if (kind === 'agent_thought_chunk') {
    const text = update.content?.text || '';
    const lastBlock = blocks[blocks.length - 1];
    if (lastBlock && lastBlock.type === 'thought' && !lastBlock.endedAt) {
      blocks[blocks.length - 1] = {
        ...lastBlock,
        text: lastBlock.text + text,
      };
    } else {
      blocks.push({
        id: makeId('thought'),
        type: 'thought',
        text,
        startedAt: msg.lastStepEndedAt || msg.createdAt || Date.now(),
      });
    }
  } else if (kind === 'agent_message_chunk') {
    const text = update.content?.text || '';
    const lastIdxBlock = blocks.length - 1;
    if (
      lastIdxBlock >= 0 &&
      blocks[lastIdxBlock].type === 'thought' &&
      !blocks[lastIdxBlock].endedAt
    ) {
      const now = Date.now();
      blocks[lastIdxBlock] = {
        ...blocks[lastIdxBlock],
        endedAt: now,
      };
      msg.lastStepEndedAt = now;
    }
    const curLast = blocks[blocks.length - 1];
    if (curLast && curLast.type === 'text') {
      blocks[blocks.length - 1] = { ...curLast, text: curLast.text + text };
    } else {
      blocks.push({ id: makeId('text'), type: 'text', text });
    }
  } else if (kind === 'plan' && Array.isArray(update.entries)) {
    const existingPlanIdx = blocks.findIndex((b) => b.type === 'plan');
    if (existingPlanIdx !== -1) {
      blocks[existingPlanIdx] = {
        ...blocks[existingPlanIdx],
        type: 'plan',
        entries: update.entries,
      };
    } else {
      blocks.push({
        id: makeId('plan'),
        type: 'plan',
        entries: update.entries,
      });
    }
  } else if (kind === 'tool_call' || kind === 'tool_call_update') {
    const tcId = String(update.toolCallId || '');
    const existingIdx = blocks.findIndex(
      (b) => b.type === 'tool_call' && b.toolCallId === tcId
    );
    if (existingIdx !== -1) {
      const existing = blocks[existingIdx] as ToolCallBlock;
      const status = String(update.status || existing.status);
      const done = status === 'completed' || status === 'failed' || status === 'cancelled';
      const now = Date.now();
      if (done) msg.lastStepEndedAt = now;
      blocks[existingIdx] = {
        ...existing,
        name: (update.name as string) || existing.name,
        args:
          update.args && typeof update.args === 'object'
            ? (update.args as Record<string, unknown>)
            : existing.args,
        title: (update.title as string) || existing.title,
        kind: (update.kind as string) || existing.kind,
        status,
        rawInput: update.rawInput !== undefined ? update.rawInput : existing.rawInput,
        rawOutput: update.rawOutput !== undefined ? update.rawOutput : existing.rawOutput,
        content: Array.isArray(update.content) ? update.content : existing.content,
        locations: Array.isArray(update.locations) ? update.locations : existing.locations,
        endedAt: done && !existing.endedAt ? now : existing.endedAt,
      };
    } else {
      const lastIdxBlock = blocks.length - 1;
      const now = Date.now();
      if (
        lastIdxBlock >= 0 &&
        blocks[lastIdxBlock].type === 'thought' &&
        !blocks[lastIdxBlock].endedAt
      ) {
        blocks[lastIdxBlock] = { ...blocks[lastIdxBlock], endedAt: now };
      }
      const status = String(update.status || 'pending');
      const done = status === 'completed' || status === 'failed' || status === 'cancelled';
      if (done) msg.lastStepEndedAt = now;
      blocks.push({
        id: makeId('tc'),
        type: 'tool_call',
        toolCallId: tcId || makeId('call'),
        name: update.name as string | undefined,
        args:
          update.args && typeof update.args === 'object'
            ? (update.args as Record<string, unknown>)
            : undefined,
        title: (update.title as string) || 'Tool Execution',
        kind: (update.kind as string) || 'other',
        status,
        rawInput: update.rawInput,
        rawOutput: update.rawOutput,
        content: Array.isArray(update.content) ? update.content : undefined,
        locations: Array.isArray(update.locations) ? update.locations : undefined,
        startedAt: now,
        endedAt: done ? now : undefined,
      });
    }
  }

  return msg;
}

function findBtwKeyByAcpSessionId(
  sessions: Record<string, BtwSessionState>,
  sessionId: string
): string | undefined {
  for (const [key, item] of Object.entries(sessions)) {
    if (item.acpSessionId && item.acpSessionId === sessionId) {
      return key;
    }
  }
  return undefined;
}

function buildLegacySummaryPrefix(messages: ConversationMessage[]): string {
  const recent = messages.slice(-10);
  const lines: string[] = [
    '[Session Context Restored After Rollback — Earlier conversation summary:]',
  ];
  for (const m of recent) {
    if (m.role === 'user' && m.text) {
      lines.push(`User: ${m.text.slice(0, 400)}`);
    } else if (m.role === 'assistant') {
      const txt = (m.blocks || [])
        .filter((b): b is { id: string; type: 'text'; text: string } => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .slice(0, 600);
      if (txt) lines.push(`Assistant: ${txt}`);
    }
  }
  lines.push('[End of restored summary. Continue naturally from the user message below:]\n');
  return lines.join('\n');
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [cliInfo, setCliInfo] = useState<CliInfo>({
    found: false,
    path: '',
    version: '',
    authDetected: false,
    settingsPath: '',
  });
  const [acpStatus, setAcpStatus] = useState<AcpStatusSnapshot>({ state: 'disconnected' });
  const [launcherStatus, setLauncherStatus] = useState<LauncherStatus | null>(null);
  const [state, setState] = useState<StudioState>({
    projects: [],
    conversations: [],
    preferences: DEFAULT_PREFS,
  });
  const [gitInfo, setGitInfo] = useState<WorkspaceGitInfo>({ isRepo: false, branch: '', changes: [] });
  const [allSkills, setAllSkills] = useState<SkillEntry[]>([]);
  const [workspaceSkills, setWorkspaceSkills] = useState<SkillEntry[]>([]);
  const [availableModels, setAvailableModels] = useState<AcpModelItem[]>([]);
  const [availableModes, setAvailableModes] = useState<AcpModeItem[]>([
    { id: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' },
    { id: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
    { id: 'auto', name: 'Auto', description: 'Approve edits and safe commands; ask before irreversible actions.' },
    { id: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' },
  ]);
  const [sessionConfigOptions, setSessionConfigOptions] = useState<
    Record<string, AcpConfigOption[]>
  >({});
  const [acpCommands, setAcpCommands] = useState<AcpSlashCommand[]>([]);
  const [pendingPermissions, setPendingPermissions] = useState<AcpPermissionRequest[]>([]);
  const [pendingElicitations, setPendingElicitations] = useState<AcpElicitationRequest[]>([]);

  const [mainView, setMainViewState] = useState<MainView>('launcher');
  const mainViewRef = useRef<MainView>('launcher');
  mainViewRef.current = mainView;
  const setMainView = useCallback((view: MainView) => {
    mainViewRef.current = view;
    setMainViewState(view);
  }, []);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const openSettings = useCallback(
    (section?: SettingsSection) => {
      if (section) setSettingsSection(section);
      setMainView('settings');
    },
    [setMainView]
  );
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightAuxOpen, setRightAuxOpen] = useState(true);
  const [rightAuxTab, setRightAuxTabState] = useState<AuxTab>('files');
  const lastInspectorTabRef = useRef<Exclude<AuxTab, 'btw'>>('files');
  const setRightAuxTab = useCallback((tab: AuxTab) => {
    if (tab !== 'btw') {
      lastInspectorTabRef.current = tab;
    }
    setRightAuxTabState(tab);
  }, []);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [rewindPickerOpen, setRewindPickerOpen] = useState(false);
  const [rollbackTargetMsgId, setRollbackTargetMsgId] = useState<string | null>(null);
  const [terminalAutoCommand, setTerminalAutoCommand] = useState<{ cmd?: string[]; key: number } | null>(
    null
  );
  const [queuedPrompts, setQueuedPrompts] = useState<QueuedPromptItem[]>([]);
  const [pendingComposerAttachments, setPendingComposerAttachments] = useState<AttachmentPreview[]>(
    []
  );
  const [pendingComposerDraft, setPendingComposerDraft] = useState<ComposerDraftInjection | null>(
    null
  );
  const [filePreview, setFilePreview] = useState<FilePreviewTarget | null>(null);
  const [btwSessions, setBtwSessions] = useState<Record<string, BtwSessionState>>({});
  const [btwFocusKey, setBtwFocusKey] = useState(0);
  const lastEscTimeRef = useRef<number>(0);

  const loadedSessionsRef = useRef<Set<string>>(new Set());
  const loadingSessionsRef = useRef<Map<string, Promise<AcpSessionNewResult>>>(new Map());
  const inFlightMainSessionsRef = useRef<Set<string>>(new Set());
  const btwInFlightRef = useRef<Set<string>>(new Set());
  const cancelTimersRef = useRef<Map<string, number>>(new Map());
  const configQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const saveTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const acpStatusRef = useRef(acpStatus);
  acpStatusRef.current = acpStatus;
  const queuedRef = useRef<QueuedPromptItem[]>(queuedPrompts);
  queuedRef.current = queuedPrompts;
  const btwSessionsRef = useRef<Record<string, BtwSessionState>>(btwSessions);
  btwSessionsRef.current = btwSessions;
  const sessionConfigOptionsRef = useRef<Record<string, AcpConfigOption[]>>(sessionConfigOptions);
  sessionConfigOptionsRef.current = sessionConfigOptions;
  const rightAuxOpenRef = useRef(rightAuxOpen);
  rightAuxOpenRef.current = rightAuxOpen;
  const rightAuxTabRef = useRef(rightAuxTab);
  rightAuxTabRef.current = rightAuxTab;
  const refreshGitInfoRef = useRef<() => Promise<void>>(async () => {});

  const enqueueSessionConfigTask = useCallback(
    (queueKey: string, task: () => Promise<void>): Promise<void> => {
      const prev = configQueueRef.current.get(queueKey) || Promise.resolve();
      const next = prev
        .catch(() => {})
        .then(task)
        .finally(() => {
          if (configQueueRef.current.get(queueKey) === next) {
            configQueueRef.current.delete(queueKey);
          }
        });
      configQueueRef.current.set(queueKey, next);
      return next;
    },
    []
  );

  const updateSessionConfigOptions = useCallback(
    (sessionId: string, opts?: AcpConfigOption[]) => {
      if (!sessionId || !opts || opts.length === 0) return;
      setSessionConfigOptions((prev) => {
        const next = { ...prev, [sessionId]: opts };
        sessionConfigOptionsRef.current = next;
        return next;
      });
    },
    []
  );

  const updateBtwSessions = useCallback(
    (updater: (prev: Record<string, BtwSessionState>) => Record<string, BtwSessionState>) => {
      setBtwSessions((prev) => {
        const next = updater(prev);
        btwSessionsRef.current = next;
        return next;
      });
    },
    []
  );

  // Persist state with streaming-aware debounce so rapid chunks never stall IPC disk writes
  const persistState = useCallback((next: StudioState, delayMs = 300) => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void window.agyStudio.saveState(next);
    }, delayMs);
  }, []);

  const updateState = useCallback(
    (updater: (prev: StudioState) => StudioState, options?: { deferSaveMs?: number }) => {
      setState((prev) => {
        const next = updater(prev);
        stateRef.current = next;
        persistState(next, options?.deferSaveMs ?? 300);
        return next;
      });
    },
    [persistState]
  );

  const clearCancelTimer = useCallback((timerKey: string) => {
    const tid = cancelTimersRef.current.get(timerKey);
    if (tid !== undefined) {
      window.clearTimeout(tid);
      cancelTimersRef.current.delete(timerKey);
    }
  }, []);

  const forceFinalizeMainConversation = useCallback(
    (convId: string, opts: { orphaned?: boolean; stopReason?: string; error?: string }) => {
      const targetConv = stateRef.current.conversations.find((c) => c.id === convId);
      if (targetConv) {
        const acpId = getAcpSessionId(targetConv);
        setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== acpId));
        setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== acpId));
      }
      if (convId === stateRef.current.activeConversationId) {
        setQueuedPrompts([]);
      }
      updateState(
        (prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) => {
            if (c.id !== convId) return c;
            let changed = false;
            const nextMsgs = c.messages.map((m) => {
              if (!messageHasOpenState(m)) return m;
              changed = true;
              const endMs = opts.orphaned ? computeOrphanEndedAt(c, m) : Date.now();
              return finalizeInterruptedMessage(m, endMs, {
                stopReason: opts.stopReason ?? 'cancelled',
                error: opts.error,
              });
            });
            return changed ? { ...c, updatedAt: new Date().toISOString(), messages: nextMsgs } : c;
          }),
        }),
        { deferSaveMs: 50 }
      );
    },
    [updateState]
  );

  const forceFinalizeBtwSession = useCallback(
    (key: string, opts: { stopReason?: string; error?: string }) => {
      const targetSes = btwSessionsRef.current[key];
      if (targetSes?.acpSessionId) {
        const btwAcpId = targetSes.acpSessionId;
        setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== btwAcpId));
        setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== btwAcpId));
      }
      updateBtwSessions((prev) => {
        const cur = prev[key];
        if (!cur) return prev;
        let changed = false;
        const nextMsgs = cur.messages.map((m) => {
          if (!messageHasOpenState(m)) return m;
          changed = true;
          return finalizeInterruptedMessage(m, Date.now(), {
            stopReason: opts.stopReason ?? 'cancelled',
            error: opts.error,
          });
        });
        if (!changed) return prev;
        return {
          ...prev,
          [key]: { ...cur, messages: nextMsgs },
        };
      });
    },
    [updateBtwSessions]
  );

  // Sync HTML theme class & data-theme attribute (10 presets: 6 dark + 4 light)
  useEffect(() => {
    const html = document.documentElement;
    const preset = getThemePreset(state.preferences.theme);
    const isDark = preset.mode === 'dark';
    html.classList.toggle('dark', isDark);
    html.classList.toggle('light', !isDark);
    html.dataset.theme = preset.id;
  }, [state.preferences.theme]);

  // Sync live global typography CSS variables (whole app font-family + root rem scale)
  useEffect(() => {
    const root = document.documentElement.style;
    const size = Number(state.preferences.fontSize) || 15;
    const rootPx = getRootFontSizePx(size);
    root.setProperty('--font-sans-active', getUiFontFamily(state.preferences.uiFont));
    root.setProperty('--font-mono-active', getMonoFontFamily(state.preferences.monoFont));
    root.setProperty('--font-root-size', `${rootPx}px`);
    root.setProperty('--font-size-chat', `${size}px`);
    root.setProperty('--font-size-ui', `${Math.max(12, size - 1.5)}px`);
    root.setProperty('--font-size-code', `${Math.max(12, size - 1.5)}px`);
  }, [state.preferences.uiFont, state.preferences.monoFont, state.preferences.fontSize]);

  const activeProject = useMemo(
    () =>
      state.projects.find((p) => p.id === state.activeProjectId) ||
      state.projects[0],
    [state.projects, state.activeProjectId]
  );

  const activeConversation = useMemo(
    () => state.conversations.find((c) => c.id === state.activeConversationId),
    [state.conversations, state.activeConversationId]
  );

  const configOptions = useMemo(() => {
    if (mainView === 'launcher' || !activeConversation) return [];
    return sessionConfigOptions[getAcpSessionId(activeConversation)] || [];
  }, [activeConversation, mainView, sessionConfigOptions]);

  const slashCommands = useMemo(() => {
    const merged = new Map<string, AcpSlashCommand>();
    for (const c of acpCommands) merged.set(c.name, c);
    for (const c of LOCAL_SLASH_COMMANDS) {
      if (!merged.has(c.name)) merged.set(c.name, c);
    }
    return Array.from(merged.values());
  }, [acpCommands]);

  const effectiveWorkspacePath =
    mainView === 'launcher'
      ? activeProject?.path
      : activeConversation?.projectPath || activeProject?.path;

  const refreshGitInfo = useCallback(async () => {
    if (!effectiveWorkspacePath) return;
    try {
      const info = await window.agyStudio.getGitInfo(effectiveWorkspacePath);
      setGitInfo(info);
    } catch {
      // ignore
    }
  }, [effectiveWorkspacePath]);
  refreshGitInfoRef.current = refreshGitInfo;

  useEffect(() => {
    void refreshGitInfo();
  }, [refreshGitInfo]);

  useEffect(() => {
    let alive = true;
    const sourceRank: Record<SkillEntry['source'], number> = {
      workspace: 0,
      global: 1,
      agents: 2,
      plugin: 3,
      builtin: 4,
    };
    void window.agyStudio
      .listSkills(effectiveWorkspacePath)
      .then((list) => {
        if (!alive) return;
        const sorted = [...list].sort(
          (a, b) =>
            (sourceRank[a.source] ?? 9) - (sourceRank[b.source] ?? 9) ||
            a.name.localeCompare(b.name)
        );
        const deduped: SkillEntry[] = [];
        const seenNames = new Set<string>();
        for (const s of sorted) {
          const key = s.name.toLowerCase();
          if (seenNames.has(key)) continue;
          seenNames.add(key);
          deduped.push(s);
        }
        setAllSkills(deduped);
        setWorkspaceSkills(deduped.filter((s) => s.source === 'workspace'));
      })
      .catch(() => {
        if (alive) {
          setAllSkills([]);
          setWorkspaceSkills([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [effectiveWorkspacePath]);

  const refreshCliAndModels = useCallback(async () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await window.agyStudio.saveState(stateRef.current).catch(() => {});
    const [info, models, launcher] = await Promise.all([
      window.agyStudio.getCliInfo(stateRef.current.preferences.agyPath),
      window.agyStudio.listCliModels(),
      window.agyStudio.getLauncherStatus(),
    ]);
    setCliInfo(info);
    if (models.length > 0) setAvailableModels(models);
    setLauncherStatus(launcher);
  }, []);

  const applySessionMetadata = useCallback(
    (convId: string, res: AcpSessionNewResult) => {
      if (res.models?.availableModels?.length) {
        setAvailableModels(res.models.availableModels);
      }
      if (res.modes?.availableModes?.length) {
        setAvailableModes(res.modes.availableModes);
      }
      if (res.sessionId && res.configOptions?.length) {
        updateSessionConfigOptions(res.sessionId, res.configOptions);
      }
      const modelOpt = res.configOptions?.find((o) => o.id === 'model')?.currentValue;
      const thoughtOpt = res.configOptions?.find((o) => o.id === 'thought_level');
      const modeOpt =
        res.modes?.currentModeId || res.configOptions?.find((o) => o.id === 'mode')?.currentValue;

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) => {
          if (c.id !== convId) return c;
          const nextModel = splitCompoundModelId(
            modelOpt || c.model || res.models?.currentModelId
          ).model;
          const nextEffort = res.configOptions
            ? thoughtOpt?.currentValue
            : c.effort;
          return {
            ...c,
            model: nextModel,
            effort: nextEffort,
            mode: modeOpt || c.mode,
          };
        }),
      }));
    },
    [updateSessionConfigOptions, updateState]
  );

  // Bootstrap & IPC event subscriptions
  useEffect(() => {
    let mounted = true;
    void window.agyStudio.getBootstrap().then(async (boot) => {
      if (!mounted) return;
      let nextState = boot.state;
      // Migrate legacy compound defaultModel (e.g. `gemini-4-neon-xhigh`) cleanly
      if (nextState.preferences?.defaultModel) {
        const split = splitCompoundModelId(nextState.preferences.defaultModel);
        if (split.effort && split.model !== nextState.preferences.defaultModel) {
          nextState = {
            ...nextState,
            preferences: {
              ...nextState.preferences,
              defaultModel: split.model,
              defaultEffort: nextState.preferences.defaultEffort || split.effort,
            },
          };
          void window.agyStudio.saveState(nextState);
        }
      }
      if (boot.initialWorkspace) {
        const existing = nextState.projects.find((p) => p.path === boot.initialWorkspace);
        if (existing) {
          nextState = { ...nextState, activeProjectId: existing.id };
        } else {
          const id = makeId('proj');
          const name = boot.initialWorkspace.split('/').filter(Boolean).pop() || boot.initialWorkspace;
          const proj: ProjectRecord = {
            id,
            path: boot.initialWorkspace,
            name,
            lastOpenedAt: new Date().toISOString(),
            pinned: false,
          };
          nextState = {
            ...nextState,
            projects: [proj, ...nextState.projects],
            activeProjectId: id,
          };
        }
      }
      setState(nextState);
      setCliInfo(boot.cliInfo);
      setAcpStatus(boot.acpStatus);
      setLauncherStatus(boot.launcherStatus);
      if (nextState.activeConversationId) {
        setMainView('chat');
      } else {
        setMainView('launcher');
      }
      setReady(true);

      // Load models in background
      try {
        const models = await window.agyStudio.listCliModels();
        if (mounted && models.length > 0) setAvailableModels(models);
      } catch {
        // ignore
      }
    });

    const unsubStatus = window.agyStudio.onAcpStatus((status) => {
      setAcpStatus(status);
      if (status.state !== 'ready') {
        loadedSessionsRef.current.clear();
      }
      if (status.state === 'error' || status.state === 'disconnected') {
        inFlightMainSessionsRef.current.clear();
        btwInFlightRef.current.clear();
        for (const tid of cancelTimersRef.current.values()) {
          window.clearTimeout(tid);
        }
        cancelTimersRef.current.clear();
        setPendingPermissions([]);
        setPendingElicitations([]);
        const disconnectErr = status.error || 'ACP 连接已断开，当前生成已中断。';
        updateState(
          (prev) => {
            let anyChanged = false;
            const nextConvs = prev.conversations.map((c) => {
              let convChanged = false;
              const nextMsgs = c.messages.map((m) => {
                if (!messageHasOpenState(m)) return m;
                convChanged = true;
                anyChanged = true;
                return finalizeInterruptedMessage(m, Date.now(), {
                  stopReason: 'interrupted',
                  error: m.error || disconnectErr,
                });
              });
              return convChanged ? { ...c, updatedAt: new Date().toISOString(), messages: nextMsgs } : c;
            });
            return anyChanged ? { ...prev, conversations: nextConvs } : prev;
          },
          { deferSaveMs: 50 }
        );
        updateBtwSessions((prev) => {
          let anyChanged = false;
          const next: Record<string, BtwSessionState> = {};
          for (const [k, ses] of Object.entries(prev)) {
            let sesChanged = false;
            const nextMsgs = ses.messages.map((m) => {
              if (!messageHasOpenState(m)) return m;
              sesChanged = true;
              anyChanged = true;
              return finalizeInterruptedMessage(m, Date.now(), {
                stopReason: 'interrupted',
                error: m.error || disconnectErr,
              });
            });
            next[k] = sesChanged ? { ...ses, messages: nextMsgs } : ses;
          }
          return anyChanged ? next : prev;
        });
      }
    });

    const unsubPerm = window.agyStudio.onPermissionRequest((req) => {
      setPendingPermissions((prev) => [...prev, req]);
      const btwKey = findBtwKeyByAcpSessionId(btwSessionsRef.current, req.sessionId);
      if (btwKey) {
        setRightAuxOpen(true);
        setRightAuxTab('btw');
        updateBtwSessions((prev) => {
          const ses = prev[btwKey];
          if (!ses) return prev;
          const msgs = [...ses.messages];
          let lastIdx = msgs.length - 1;
          if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant') {
            msgs.push({
              id: makeId('btw_msg'),
              role: 'assistant',
              createdAt: Date.now(),
              blocks: [],
              streaming: true,
            });
            lastIdx = msgs.length - 1;
          }
          const msg = msgs[lastIdx];
          const blocks = [...(msg.blocks || [])];
          if (!blocks.some((b) => b.type === 'confirmation' && b.requestId === req.requestId)) {
            blocks.push({
              id: makeId('conf'),
              type: 'confirmation',
              requestId: req.requestId,
              toolCall: req.toolCall,
              options: req.options,
              state: 'approval-requested',
            });
          }
          msgs[lastIdx] = { ...msg, blocks };
          return { ...prev, [btwKey]: { ...ses, messages: msgs } };
        });
        return;
      }

      updateState((prev) => {
        const idx = prev.conversations.findIndex((c) => getAcpSessionId(c) === req.sessionId);
        if (idx === -1) return prev;
        const conv = prev.conversations[idx];
        const msgs = [...conv.messages];
        let lastIdx = msgs.length - 1;
        if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant') {
          msgs.push({
            id: makeId('msg'),
            role: 'assistant',
            createdAt: Date.now(),
            blocks: [],
            streaming: true,
          });
          lastIdx = msgs.length - 1;
        }
        const msg = msgs[lastIdx];
        const blocks = [...(msg.blocks || [])];
        if (!blocks.some((b) => b.type === 'confirmation' && b.requestId === req.requestId)) {
          const confBlock: ConfirmationBlock = {
            id: makeId('conf'),
            type: 'confirmation',
            requestId: req.requestId,
            toolCall: req.toolCall,
            options: req.options,
            state: 'approval-requested',
          };
          blocks.push(confBlock);
        }
        msgs[lastIdx] = { ...msg, blocks };
        const nextConvs = [...prev.conversations];
        nextConvs[idx] = { ...conv, updatedAt: new Date().toISOString(), messages: msgs };
        return { ...prev, conversations: nextConvs };
      });
    });

    const unsubElic = window.agyStudio.onElicitationRequest((req) => {
      setPendingElicitations((prev) => [...prev, req]);
      const btwKey = findBtwKeyByAcpSessionId(btwSessionsRef.current, req.sessionId);
      if (btwKey) {
        setRightAuxOpen(true);
        setRightAuxTab('btw');
        updateBtwSessions((prev) => {
          const ses = prev[btwKey];
          if (!ses) return prev;
          const msgs = [...ses.messages];
          let lastIdx = msgs.length - 1;
          if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant') {
            msgs.push({
              id: makeId('btw_msg'),
              role: 'assistant',
              createdAt: Date.now(),
              blocks: [],
              streaming: true,
            });
            lastIdx = msgs.length - 1;
          }
          const msg = msgs[lastIdx];
          const blocks = [...(msg.blocks || [])];
          const prevBlockIdx = blocks.length - 1;
          if (
            prevBlockIdx >= 0 &&
            blocks[prevBlockIdx].type === 'thought' &&
            !blocks[prevBlockIdx].endedAt
          ) {
            blocks[prevBlockIdx] = { ...blocks[prevBlockIdx], endedAt: Date.now() };
          }
          if (!blocks.some((b) => b.type === 'elicitation' && b.requestId === req.requestId)) {
            blocks.push({
              id: makeId('elic'),
              type: 'elicitation',
              requestId: req.requestId,
              toolCallId: req.toolCallId,
              mode: req.mode,
              message: req.message,
              url: req.url,
              requestedSchema: req.requestedSchema,
              state: 'pending',
            });
          }
          msgs[lastIdx] = { ...msg, blocks };
          return { ...prev, [btwKey]: { ...ses, messages: msgs } };
        });
        return;
      }

      updateState((prev) => {
        const idx = prev.conversations.findIndex((c) => getAcpSessionId(c) === req.sessionId);
        if (idx === -1) return prev;
        const conv = prev.conversations[idx];
        const msgs = [...conv.messages];
        let lastIdx = msgs.length - 1;
        if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant') {
          msgs.push({
            id: makeId('msg'),
            role: 'assistant',
            createdAt: Date.now(),
            blocks: [],
            streaming: true,
          });
          lastIdx = msgs.length - 1;
        }
        const msg = msgs[lastIdx];
        const blocks = [...(msg.blocks || [])];
        // Close any open thought block when agent asks user a question
        const prevBlockIdx = blocks.length - 1;
        if (
          prevBlockIdx >= 0 &&
          blocks[prevBlockIdx].type === 'thought' &&
          !blocks[prevBlockIdx].endedAt
        ) {
          blocks[prevBlockIdx] = { ...blocks[prevBlockIdx], endedAt: Date.now() };
        }
        if (!blocks.some((b) => b.type === 'elicitation' && b.requestId === req.requestId)) {
          const elicBlock: ElicitationBlock = {
            id: makeId('elic'),
            type: 'elicitation',
            requestId: req.requestId,
            toolCallId: req.toolCallId,
            mode: req.mode,
            message: req.message,
            url: req.url,
            requestedSchema: req.requestedSchema,
            state: 'pending',
          };
          blocks.push(elicBlock);
        }
        msgs[lastIdx] = { ...msg, blocks };
        const nextConvs = [...prev.conversations];
        nextConvs[idx] = { ...conv, updatedAt: new Date().toISOString(), messages: msgs };
        return { ...prev, conversations: nextConvs };
      });
    });

    const unsubOpenWs = window.agyStudio.onOpenWorkspace((wsPath) => {
      updateState((prev) => {
        const existing = prev.projects.find((p) => p.path === wsPath);
        if (existing) {
          return {
            ...prev,
            activeProjectId: existing.id,
            projects: prev.projects.map((p) =>
              p.id === existing.id ? { ...p, lastOpenedAt: new Date().toISOString() } : p
            ),
          };
        }
        const name = wsPath.split('/').filter(Boolean).pop() || wsPath;
        const proj: ProjectRecord = {
          id: makeId('proj'),
          path: wsPath,
          name,
          lastOpenedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          projects: [proj, ...prev.projects],
          activeProjectId: proj.id,
        };
      });
      setMainView('launcher');
    });

    const unsubEvent = window.agyStudio.onAcpEvent((ev) => {
      const { sessionId, update } = ev;
      if (!update || !update.sessionUpdate) return;
      const kind = update.sessionUpdate;

      if (kind === 'available_commands_update' && Array.isArray(update.availableCommands)) {
        setAcpCommands(update.availableCommands);
        return;
      }

      // Isolate ephemeral /btw side-chat events so they never touch main conversation state
      const btwKey = findBtwKeyByAcpSessionId(btwSessionsRef.current, sessionId);
      if (btwKey) {
        if (kind === 'usage_update') {
          updateBtwSessions((prev) => {
            const ses = prev[btwKey];
            if (!ses) return prev;
            return {
              ...prev,
              [btwKey]: {
                ...ses,
                contextUsed: typeof update.used === 'number' ? update.used : ses.contextUsed,
                contextSize: typeof update.size === 'number' ? update.size : ses.contextSize,
              },
            };
          });
          return;
        }
        if (kind === 'config_option_update' && Array.isArray(update.configOptions)) {
          const mOpt = update.configOptions.find((o) => o.id === 'model')?.currentValue;
          const thoughtOpt = update.configOptions.find((o) => o.id === 'thought_level');
          updateBtwSessions((prev) => {
            const ses = prev[btwKey];
            if (!ses) return prev;
            return {
              ...prev,
              [btwKey]: {
                ...ses,
                configOptions: update.configOptions,
                model: mOpt || ses.model,
                effort: thoughtOpt?.currentValue,
              },
            };
          });
          return;
        }
        if (
          kind === 'current_mode_update' ||
          kind === 'session_info_update' ||
          kind === 'user_message_chunk'
        ) {
          return;
        }
        updateBtwSessions((prev) => {
          const ses = prev[btwKey];
          if (!ses) return prev;
          const msgs = [...ses.messages];
          const lastIdx = msgs.length - 1;
          if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant' || !msgs[lastIdx].streaming) {
            return prev;
          }
          msgs[lastIdx] = applyAcpUpdateToAssistantMessage(msgs[lastIdx], update);
          return { ...prev, [btwKey]: { ...ses, messages: msgs } };
        });
        return;
      }

      if (kind === 'config_option_update' && Array.isArray(update.configOptions)) {
        updateSessionConfigOptions(sessionId, update.configOptions);
        const mOpt = update.configOptions.find((o) => o.id === 'model')?.currentValue;
        const thoughtOpt = update.configOptions.find((o) => o.id === 'thought_level');
        const modeOpt = update.configOptions.find((o) => o.id === 'mode')?.currentValue;
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            getAcpSessionId(c) === sessionId
              ? {
                  ...c,
                  model: mOpt || c.model,
                  effort: thoughtOpt?.currentValue,
                  mode: modeOpt || c.mode,
                }
              : c
          ),
        }));
        return;
      }

      if (kind === 'current_mode_update' && update.currentModeId) {
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            getAcpSessionId(c) === sessionId ? { ...c, mode: update.currentModeId } : c
          ),
        }));
        return;
      }

      if (kind === 'session_info_update' && update.title) {
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            getAcpSessionId(c) === sessionId ? { ...c, title: update.title || c.title } : c
          ),
        }));
        return;
      }

      if (kind === 'usage_update') {
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) =>
            getAcpSessionId(c) === sessionId
              ? {
                  ...c,
                  contextUsed: typeof update.used === 'number' ? update.used : c.contextUsed,
                  contextSize: typeof update.size === 'number' ? update.size : c.contextSize,
                }
              : c
          ),
        }));
        return;
      }

      if (kind === 'user_message_chunk') {
        return;
      }

      // Stream message / thought / tool / plan blocks into the active streaming assistant message
      updateState(
        (prev) => {
          const idx = prev.conversations.findIndex((c) => getAcpSessionId(c) === sessionId);
          if (idx === -1) return prev;
          const conv = prev.conversations[idx];
          const msgs = [...conv.messages];
          const lastIdx = msgs.length - 1;
          // Only append live stream chunks into an actively streaming assistant message
          // so late/replayed notifications can never duplicate completed historical turns.
          if (lastIdx < 0 || msgs[lastIdx].role !== 'assistant' || !msgs[lastIdx].streaming) {
            return prev;
          }
          msgs[lastIdx] = applyAcpUpdateToAssistantMessage(msgs[lastIdx], update);
          const nextConvs = [...prev.conversations];
          nextConvs[idx] = {
            ...conv,
            updatedAt: new Date().toISOString(),
            messages: msgs,
          };
          return { ...prev, conversations: nextConvs };
        },
        { deferSaveMs: 1200 }
      );
    });

    return () => {
      mounted = false;
      unsubStatus();
      unsubPerm();
      unsubElic();
      unsubOpenWs();
      unsubEvent();
    };
  }, [setRightAuxTab, updateBtwSessions, updateSessionConfigOptions, updateState]);

  const reconnectAcp = useCallback(
    async (overrides?: {
      agyPath?: string;
      appDataDir?: string;
      sandbox?: boolean;
      dangerouslySkipPermissions?: boolean;
    }) => {
      loadedSessionsRef.current.clear();
      loadingSessionsRef.current.clear();
      setPendingPermissions([]);
      const prefs = stateRef.current.preferences;
      const status = await window.agyStudio.acpRestart({
        agyPath: overrides?.agyPath ?? prefs.agyPath,
        appDataDir: overrides?.appDataDir ?? prefs.appDataDir,
        sandbox: overrides?.sandbox ?? prefs.sandbox,
        dangerouslySkipPermissions:
          overrides?.dangerouslySkipPermissions ?? Boolean(prefs.dangerouslySkipPermissions),
      });
      acpStatusRef.current = status;
      setAcpStatus(status);
    },
    []
  );

  const ensureSessionAttached = useCallback(
    async (
      convId: string,
      acpSessionId: string,
      projectPath: string
    ): Promise<AcpSessionNewResult> => {
      const existing = loadingSessionsRef.current.get(acpSessionId);
      if (existing) return existing;
      const promise = window.agyStudio
        .acpLoadOrResumeSession(acpSessionId, projectPath)
        .then((res) => {
          loadedSessionsRef.current.add(acpSessionId);
          applySessionMetadata(convId, res);
          return res;
        })
        .finally(() => {
          loadingSessionsRef.current.delete(acpSessionId);
        });
      loadingSessionsRef.current.set(acpSessionId, promise);
      return promise;
    },
    [applySessionMetadata]
  );

  // Cold-start & ACP-reconnect auto-attach: pull authoritative session configOptions immediately
  useEffect(() => {
    if (!ready || acpStatus.state !== 'ready' || mainView !== 'chat' || !activeConversation) {
      return;
    }
    const acpId = getAcpSessionId(activeConversation);
    if (!acpId || loadedSessionsRef.current.has(acpId)) return;
    void ensureSessionAttached(
      activeConversation.id,
      acpId,
      activeConversation.projectPath
    ).catch(() => {});
  }, [
    acpStatus.state,
    activeConversation?.acpSessionId,
    activeConversation?.id,
    activeConversation?.projectPath,
    ensureSessionAttached,
    mainView,
    ready,
  ]);

  const applyConfigToAcpSessionSerial = useCallback(
    async (
      sessionId: string,
      desired: { mode?: string; model?: string; effort?: string },
      initialConfig?: AcpConfigOption[],
      trackMainSessionConfig = true
    ): Promise<AcpConfigOption[] | undefined> => {
      let latestCfg = initialConfig;
      const cleanModel = splitCompoundModelId(desired.model);
      const baseModel = cleanModel.model;
      const targetEffort = desired.effort || cleanModel.effort;

      if (desired.mode && desired.mode !== 'default' && desired.mode !== 'turbo') {
        const curMode = latestCfg?.find((o) => o.id === 'mode')?.currentValue;
        if (curMode !== desired.mode) {
          await window.agyStudio.acpSetMode(sessionId, desired.mode).catch(() => {});
        }
      }

      if (baseModel) {
        const curModel = latestCfg?.find((o) => o.id === 'model')?.currentValue;
        if (curModel !== baseModel) {
          try {
            const res = await window.agyStudio.acpSetConfigOption(sessionId, 'model', baseModel);
            if (res.configOptions?.length) latestCfg = res.configOptions;
          } catch {
            // Keep existing config if backend rejects unknown model
          }
        }
      }

      if (targetEffort) {
        const thoughtOpt = latestCfg?.find((o) => o.id === 'thought_level');
        const allowed = thoughtOpt
          ? thoughtOpt.options.some((o) => o.value === targetEffort)
          : latestCfg === undefined;
        if (allowed && thoughtOpt?.currentValue !== targetEffort) {
          try {
            const res = await window.agyStudio.acpSetConfigOption(
              sessionId,
              'thought_level',
              targetEffort
            );
            if (res.configOptions?.length) latestCfg = res.configOptions;
          } catch {
            // ignore if model does not accept effort
          }
        }
      }

      if (trackMainSessionConfig && latestCfg?.length) {
        updateSessionConfigOptions(sessionId, latestCfg);
      }
      return latestCfg;
    },
    [updateSessionConfigOptions]
  );

  const addProjectFolder = useCallback(
    async (folderPath?: string): Promise<ProjectRecord | null> => {
      const chosen = folderPath || (await window.agyStudio.pickFolder());
      if (!chosen) return null;
      let created: ProjectRecord | null = null;
      updateState((prev) => {
        const existing = prev.projects.find((p) => p.path === chosen);
        if (existing) {
          created = existing;
          return {
            ...prev,
            activeProjectId: existing.id,
            projects: prev.projects.map((p) =>
              p.id === existing.id ? { ...p, lastOpenedAt: new Date().toISOString() } : p
            ),
          };
        }
        const name = chosen.split('/').filter(Boolean).pop() || chosen;
        created = {
          id: makeId('proj'),
          path: chosen,
          name,
          lastOpenedAt: new Date().toISOString(),
        };
        return {
          ...prev,
          projects: [created, ...prev.projects],
          activeProjectId: created.id,
        };
      });
      return created;
    },
    [updateState]
  );

  const selectProject = useCallback(
    (projectId: string, openLauncher = false) => {
      updateState((prev) => ({
        ...prev,
        activeProjectId: projectId,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, lastOpenedAt: new Date().toISOString() } : p
        ),
      }));
      if (openLauncher) {
        setMainView('launcher');
      }
    },
    [updateState]
  );

  const removeProject = useCallback(
    (projectId: string) => {
      updateState((prev) => {
        const remaining = prev.projects.filter((p) => p.id !== projectId);
        return {
          ...prev,
          projects: remaining,
          activeProjectId:
            prev.activeProjectId === projectId ? remaining[0]?.id : prev.activeProjectId,
        };
      });
    },
    [updateState]
  );

  const updateProjectOverrides = useCallback(
    (projectId: string, overrides: ProjectOverrides) => {
      updateState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, overrides: { ...p.overrides, ...overrides } } : p
        ),
      }));
    },
    [updateState]
  );

  const updatePreferences = useCallback(
    (patch: Partial<StudioPreferences>) => {
      updateState((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, ...patch },
      }));
    },
    [updateState]
  );

  const createConversation = useCallback(
    async (projectPathArg?: string): Promise<ConversationRecord | null> => {
      const cwd = projectPathArg || activeProject?.path || '';
      const proj = stateRef.current.projects.find((p) => p.path === cwd);
      const prefs = stateRef.current.preferences;

      const desiredMode = proj?.overrides?.mode || prefs.defaultMode;
      const splitDefault = splitCompoundModelId(proj?.overrides?.model || prefs.defaultModel);
      const desiredModel = splitDefault.model;
      const desiredEffort = proj?.overrides?.effort || prefs.defaultEffort || splitDefault.effort;

      const wantsTurbo =
        desiredMode === 'turbo' || Boolean(prefs.dangerouslySkipPermissions);
      if (wantsTurbo && !acpStatusRef.current.dangerouslySkipPermissions) {
        updatePreferences({ dangerouslySkipPermissions: true });
        await reconnectAcp({ dangerouslySkipPermissions: true });
      }

      const res = await window.agyStudio.acpNewSession(cwd);
      loadedSessionsRef.current.add(res.sessionId);

      // Strictly serialize mode -> model -> thought_level to avoid racing Switching model calls
      const finalCfg = await applyConfigToAcpSessionSerial(
        res.sessionId,
        { mode: desiredMode, model: desiredModel, effort: desiredEffort },
        res.configOptions,
        true
      );
      const activeCfg = finalCfg || res.configOptions;
      const finalModel =
        activeCfg?.find((o) => o.id === 'model')?.currentValue ||
        desiredModel ||
        res.models?.currentModelId;
      const finalThoughtOpt = activeCfg?.find((o) => o.id === 'thought_level');
      const finalEffort = activeCfg ? finalThoughtOpt?.currentValue : desiredEffort;
      const finalMode =
        desiredMode && desiredMode !== 'turbo'
          ? activeCfg?.find((o) => o.id === 'mode')?.currentValue || desiredMode
          : res.modes?.currentModeId || 'default';

      const now = new Date().toISOString();
      const conv: ConversationRecord = {
        id: res.sessionId,
        acpSessionId: res.sessionId,
        title: 'New Conversation',
        projectPath: cwd,
        createdAt: now,
        updatedAt: now,
        model: finalModel,
        effort: finalEffort,
        mode: finalMode,
        messages: [],
      };

      updateState((prev) => ({
        ...prev,
        activeProjectId: proj?.id || prev.activeProjectId,
        activeConversationId: conv.id,
        conversations: [conv, ...prev.conversations],
      }));
      applySessionMetadata(conv.id, { ...res, configOptions: activeCfg });
      setMainView('chat');
      return conv;
    },
    [
      activeProject?.path,
      applyConfigToAcpSessionSerial,
      applySessionMetadata,
      reconnectAcp,
      updatePreferences,
      updateState,
    ]
  );

  const pickFolderAndCreateConversation = useCallback(async (): Promise<ConversationRecord | null> => {
    const proj = await addProjectFolder();
    if (!proj) return null;
    return createConversation(proj.path);
  }, [addProjectFolder, createConversation]);

  const rebindConversationWorkspace = useCallback(
    async (convId: string, projectPath: string): Promise<void> => {
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (!conv || conv.projectPath === projectPath) return;
      // Only rebind in-place if no messages have been sent yet; otherwise start a fresh conversation there
      if (conv.messages.length > 0) {
        await createConversation(projectPath);
        return;
      }

      const oldAcpId = getAcpSessionId(conv);
      const proj = stateRef.current.projects.find((p) => p.path === projectPath);
      const prefs = stateRef.current.preferences;

      // Create a genuine new ACP session bound to the new cwd so agy acp loads its workspace skills
      const res = await window.agyStudio.acpNewSession(projectPath);
      loadedSessionsRef.current.add(res.sessionId);

      // Cleanly close the unused previous empty ACP session
      if (oldAcpId && oldAcpId !== res.sessionId) {
        void window.agyStudio.acpCloseSession(oldAcpId).catch(() => {});
        loadedSessionsRef.current.delete(oldAcpId);
      }

      const desiredMode = proj?.overrides?.mode || conv.mode || prefs.defaultMode;
      const splitDesired = splitCompoundModelId(
        proj?.overrides?.model || conv.model || prefs.defaultModel
      );
      const desiredModel = splitDesired.model;
      const desiredEffort =
        proj?.overrides?.effort || conv.effort || prefs.defaultEffort || splitDesired.effort;

      const finalCfg = await applyConfigToAcpSessionSerial(
        res.sessionId,
        { mode: desiredMode, model: desiredModel, effort: desiredEffort },
        res.configOptions,
        true
      );
      const activeCfg = finalCfg || res.configOptions;
      const finalModel =
        activeCfg?.find((o) => o.id === 'model')?.currentValue || desiredModel;
      const finalEffort = activeCfg
        ? activeCfg.find((o) => o.id === 'thought_level')?.currentValue
        : desiredEffort;

      updateState((prev) => ({
        ...prev,
        activeProjectId: proj?.id || prev.activeProjectId,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                projectPath,
                acpSessionId: res.sessionId,
                model: finalModel || c.model,
                effort: finalEffort,
                mode: desiredMode || c.mode,
                updatedAt: new Date().toISOString(),
              }
            : c
        ),
      }));
      applySessionMetadata(convId, { ...res, configOptions: activeCfg });

      const staleBtw = btwSessionsRef.current[convId];
      if (staleBtw) {
        if (staleBtw.acpSessionId) {
          void window.agyStudio.acpCloseSession(staleBtw.acpSessionId).catch(() => {});
          loadedSessionsRef.current.delete(staleBtw.acpSessionId);
        }
        updateBtwSessions((prev) => {
          const next = { ...prev };
          delete next[convId];
          return next;
        });
      }
    },
    [
      applyConfigToAcpSessionSerial,
      applySessionMetadata,
      createConversation,
      updateBtwSessions,
      updateState,
    ]
  );

  const selectConversation = useCallback(
    async (convId: string) => {
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (!conv) return;
      const matchingProj = stateRef.current.projects.find((p) => p.path === conv.projectPath);
      updateState((prev) => ({
        ...prev,
        activeConversationId: convId,
        activeProjectId: matchingProj?.id || prev.activeProjectId,
      }));
      setMainView('chat');

      const acpId = getAcpSessionId(conv);
      if (!loadedSessionsRef.current.has(acpId)) {
        try {
          await ensureSessionAttached(convId, acpId, conv.projectPath);
        } catch {
          // If session cannot be loaded by ACP, keep transcript visible; sendMessage will auto-resume/re-create.
        }
      }
    },
    [ensureSessionAttached, updateState]
  );

  const updateConversationMeta = useCallback(
    (
      convId: string,
      patch: Partial<Pick<ConversationRecord, 'title' | 'pinned' | 'starred' | 'archived'>>
    ) => {
      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) => (c.id === convId ? { ...c, ...patch } : c)),
      }));
    },
    [updateState]
  );

  const deleteConversation = useCallback(
    async (convId: string) => {
      const target = stateRef.current.conversations.find((c) => c.id === convId);
      const idsToClose = new Set<string>([convId]);
      if (target) {
        idsToClose.add(getAcpSessionId(target));
        for (const m of target.messages) {
          if (m.checkpoint?.acpSessionIdBefore && m.checkpoint.acpSessionIdBefore !== '__EMPTY__') {
            idsToClose.add(m.checkpoint.acpSessionIdBefore);
          }
        }
        for (const br of target.branches || []) {
          if (br.acpSessionId) idsToClose.add(br.acpSessionId);
        }
      }
      const btwForConv = btwSessionsRef.current[convId];
      if (btwForConv?.acpSessionId) {
        idsToClose.add(btwForConv.acpSessionId);
      }
      for (const sid of idsToClose) {
        void window.agyStudio.acpCloseSession(sid).catch(() => {});
        loadedSessionsRef.current.delete(sid);
      }
      if (btwForConv) {
        updateBtwSessions((prev) => {
          const next = { ...prev };
          delete next[convId];
          return next;
        });
      }
      updateState((prev) => {
        const remaining = prev.conversations.filter((c) => c.id !== convId);
        const nextActive =
          prev.activeConversationId === convId ? remaining[0]?.id : prev.activeConversationId;
        return {
          ...prev,
          conversations: remaining,
          activeConversationId: nextActive,
        };
      });
    },
    [updateBtwSessions, updateState]
  );

  const forkConversation = useCallback(
    async (convId: string) => {
      const source = stateRef.current.conversations.find((c) => c.id === convId);
      if (!source) return;
      const sourceAcpId = getAcpSessionId(source);
      const res = await window.agyStudio.acpForkSession(sourceAcpId, source.projectPath);
      loadedSessionsRef.current.add(res.sessionId);
      const now = new Date().toISOString();
      const forked: ConversationRecord = {
        ...source,
        id: res.sessionId,
        acpSessionId: res.sessionId,
        title: `${source.title} (Fork)`,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        branches: [],
        lastRollbackBanner: null,
      };
      updateState((prev) => ({
        ...prev,
        activeConversationId: forked.id,
        conversations: [forked, ...prev.conversations],
      }));
      applySessionMetadata(forked.id, res);
      setMainView('chat');
    },
    [applySessionMetadata, updateState]
  );

  const launchTerminalWithCommand = useCallback(
    (cmd?: string[]) => {
      setRightAuxOpen(true);
      setRightAuxTab('terminal');
      setTerminalAutoCommand({ cmd, key: Date.now() });
    },
    [setRightAuxTab]
  );

  const toggleRightInspector = useCallback(() => {
    if (rightAuxOpenRef.current && rightAuxTabRef.current !== 'btw') {
      setRightAuxOpen(false);
    } else {
      setRightAuxOpen(true);
      setRightAuxTab(lastInspectorTabRef.current || 'files');
    }
  }, [setRightAuxTab]);

  const activeBtwKey = useMemo(
    () => (mainView === 'chat' && activeConversation ? activeConversation.id : '__standalone__'),
    [activeConversation, mainView]
  );

  const activeBtwSession = btwSessions[activeBtwKey];
  const btwConfigOptions = activeBtwSession?.configOptions || [];

  const getLiveBtwContext = useCallback(() => {
    const curState = stateRef.current;
    const conv = curState.conversations.find((c) => c.id === curState.activeConversationId);
    const proj =
      curState.projects.find((p) => p.id === curState.activeProjectId) || curState.projects[0];
    const useConv = Boolean(conv && mainViewRef.current !== 'launcher');
    const key = useConv && conv ? conv.id : '__standalone__';
    const cwd = (useConv && conv?.projectPath) || proj?.path || '';
    const mainUserTurns =
      useConv && conv ? conv.messages.filter((m) => m.role === 'user').length : 0;
    return { key, conv: useConv ? conv : undefined, cwd, mainUserTurns };
  }, []);

  const sendBtwMessage = useCallback(
    async (rawText: string, attachments: AttachmentPreview[] = []) => {
      const trimmed = rawText.trim();
      if (!trimmed && attachments.length === 0) return;

      const { key, conv, cwd, mainUserTurns } = getLiveBtwContext();
      setRightAuxOpen(true);
      setRightAuxTab('btw');
      setBtwFocusKey((k) => k + 1);

      const existing = btwSessionsRef.current[key];
      if (
        btwInFlightRef.current.has(key) ||
        existing?.messages.some((m) => m.role === 'assistant' && m.streaming)
      ) {
        return;
      }
      btwInFlightRef.current.add(key);

      let btwAcpId = existing?.acpSessionId;
      let btwCfg: AcpConfigOption[] | undefined = existing?.configOptions;
      let forkedFromMainTurns = existing?.forkedFromMainTurns ?? mainUserTurns;
      let forkedAt = existing?.forkedAt;
      let legacyContextPending = existing?.legacyContextPending;
      let resolvedModel = existing?.model;
      let resolvedEffort = existing?.effort;
      const modelOverridden = Boolean(existing?.modelOverridden);

      try {
        // Ensure existing BTW session is still attached after any ACP restart
        if (btwAcpId && !loadedSessionsRef.current.has(btwAcpId)) {
          try {
            const resumed = await window.agyStudio.acpLoadOrResumeSession(btwAcpId, cwd);
            loadedSessionsRef.current.add(btwAcpId);
            if (resumed.configOptions?.length) btwCfg = resumed.configOptions;
          } catch {
            btwAcpId = undefined;
          }
        }

        // Pure native ACP `session/fork` from main conversation (or isolated new session if empty/standalone)
        if (!btwAcpId) {
          const prefs = stateRef.current.preferences;
          if (conv && mainUserTurns > 0) {
            const mainAcpId = getAcpSessionId(conv);
            const mainStreaming = conv.messages.some((m) => m.role === 'assistant' && m.streaming);
            if (!mainStreaming && !loadedSessionsRef.current.has(mainAcpId)) {
              try {
                await ensureSessionAttached(conv.id, mainAcpId, conv.projectPath);
              } catch {
                // Will fall back to fresh session + legacy summary below
              }
            }
            try {
              const forked = await window.agyStudio.acpForkSession(mainAcpId, conv.projectPath);
              btwAcpId = forked.sessionId;
              loadedSessionsRef.current.add(btwAcpId);
              if (forked.configOptions?.length) btwCfg = forked.configOptions;
              forkedFromMainTurns = mainUserTurns;
              forkedAt = Date.now();
            } catch {
              const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
              btwAcpId = fresh.sessionId;
              loadedSessionsRef.current.add(btwAcpId);
              if (fresh.configOptions?.length) btwCfg = fresh.configOptions;
              forkedFromMainTurns = mainUserTurns;
              forkedAt = Date.now();
              legacyContextPending = buildLegacySummaryPrefix(conv.messages);
            }
          } else {
            const fresh = await window.agyStudio.acpNewSession(cwd);
            btwAcpId = fresh.sessionId;
            loadedSessionsRef.current.add(btwAcpId);
            if (fresh.configOptions?.length) btwCfg = fresh.configOptions;
            forkedFromMainTurns = 0;
            forkedAt = Date.now();
          }

          // Apply custom pre-selected BTW model/effort, or inherit main conversation's active model/effort
          const desiredModel = modelOverridden
            ? resolvedModel
            : conv?.model || splitCompoundModelId(prefs.defaultModel).model;
          const desiredEffort = modelOverridden
            ? resolvedEffort
            : conv?.effort || prefs.defaultEffort || splitCompoundModelId(prefs.defaultModel).effort;

          const appliedCfg = await applyConfigToAcpSessionSerial(
            btwAcpId,
            { model: desiredModel, effort: desiredEffort },
            btwCfg,
            false
          );
          if (appliedCfg?.length) btwCfg = appliedCfg;

          resolvedModel =
            btwCfg?.find((o) => o.id === 'model')?.currentValue ||
            desiredModel ||
            resolvedModel;
          resolvedEffort = btwCfg
            ? btwCfg.find((o) => o.id === 'thought_level')?.currentValue
            : desiredEffort;
        }

        const userMsg: ConversationMessage = {
          id: makeId('btw_u'),
          role: 'user',
          createdAt: Date.now(),
          text: rawText,
          attachments,
        };
        const assistantMsgId = makeId('btw_a');
        const assistantPlaceholder: ConversationMessage = {
          id: assistantMsgId,
          role: 'assistant',
          createdAt: Date.now() + 1,
          blocks: [],
          streaming: true,
        };

        const targetAcpId = btwAcpId;
        updateBtwSessions((prev) => {
          const cur = prev[key];
          return {
            ...prev,
            [key]: {
              key,
              acpSessionId: targetAcpId,
              projectPath: cwd,
              forkedFromMainTurns,
              forkedAt: forkedAt ?? cur?.forkedAt ?? Date.now(),
              model: resolvedModel ?? cur?.model,
              effort: resolvedEffort,
              configOptions: btwCfg ?? cur?.configOptions,
              modelOverridden: cur?.modelOverridden,
              legacyContextPending: undefined,
              contextUsed: cur?.contextUsed,
              contextSize: cur?.contextSize,
              messages: [...(cur?.messages || []), userMsg, assistantPlaceholder],
            },
          };
        });

        const promptBlocks = await buildAcpPromptBlocks(rawText, attachments, legacyContextPending);

        try {
          const result = await window.agyStudio.acpSendPrompt(targetAcpId, promptBlocks);
          updateBtwSessions((prev) => {
            const cur = prev[key];
            if (!cur) return prev;
            return {
              ...prev,
              [key]: {
                ...cur,
                messages: cur.messages.map((m) => {
                  if (m.id !== assistantMsgId && !m.streaming) return m;
                  const finalized = finalizeInterruptedMessage(m, Date.now(), {
                    stopReason: result?.stopReason || m.stopReason || 'end_turn',
                  });
                  return {
                    ...finalized,
                    usage: result?.usage,
                  };
                }),
              },
            };
          });
          void refreshGitInfoRef.current();
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err);
          updateBtwSessions((prev) => {
            const cur = prev[key];
            if (!cur) return prev;
            return {
              ...prev,
              [key]: {
                ...cur,
                messages: cur.messages.map((m) =>
                  m.id === assistantMsgId || m.streaming
                    ? finalizeInterruptedMessage(m, Date.now(), {
                        stopReason: 'error',
                        error: errMsg,
                      })
                    : m
                ),
              },
            };
          });
        }
      } finally {
        btwInFlightRef.current.delete(key);
        clearCancelTimer(`btw:${key}`);
      }
    },
    [
      applyConfigToAcpSessionSerial,
      clearCancelTimer,
      ensureSessionAttached,
      getLiveBtwContext,
      setRightAuxTab,
      updateBtwSessions,
    ]
  );

  const openBtwSideChat = useCallback(
    (initialQuestion?: string) => {
      setRightAuxOpen(true);
      setRightAuxTab('btw');
      setBtwFocusKey((k) => k + 1);
      if (initialQuestion && initialQuestion.trim()) {
        void sendBtwMessage(initialQuestion.trim());
      }
    },
    [sendBtwMessage, setRightAuxTab]
  );

  const toggleBtwSideChat = useCallback(() => {
    if (rightAuxOpenRef.current && rightAuxTabRef.current === 'btw') {
      setRightAuxOpen(false);
    } else {
      setRightAuxOpen(true);
      setRightAuxTab('btw');
      setBtwFocusKey((k) => k + 1);
    }
  }, [setRightAuxTab]);

  const cancelBtwTurn = useCallback(() => {
    const { key } = getLiveBtwContext();
    const ses = btwSessionsRef.current[key];
    if (!ses) return;

    if (ses.acpSessionId) {
      const btwAcpId = ses.acpSessionId;
      setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== btwAcpId));
      setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== btwAcpId));
      void window.agyStudio.acpCancelTurn(btwAcpId);
    }

    const isLive = btwInFlightRef.current.has(key);
    const timerKey = `btw:${key}`;
    if (!isLive || cancelTimersRef.current.has(timerKey)) {
      clearCancelTimer(timerKey);
      btwInFlightRef.current.delete(key);
      forceFinalizeBtwSession(key, { stopReason: 'cancelled' });
      return;
    }

    const tid = window.setTimeout(() => {
      cancelTimersRef.current.delete(timerKey);
      const cur = btwSessionsRef.current[key];
      if (btwInFlightRef.current.has(key) || cur?.messages.some((m) => messageHasOpenState(m))) {
        btwInFlightRef.current.delete(key);
        forceFinalizeBtwSession(key, { stopReason: 'cancelled' });
      }
    }, 4000);
    cancelTimersRef.current.set(timerKey, tid);
  }, [clearCancelTimer, forceFinalizeBtwSession, getLiveBtwContext]);

  const resetBtwSession = useCallback(async () => {
    const { key } = getLiveBtwContext();
    const ses = btwSessionsRef.current[key];
    if (!ses) return;
    if (ses.acpSessionId) {
      if (ses.messages.some((m) => m.streaming)) {
        void window.agyStudio.acpCancelTurn(ses.acpSessionId);
      }
      void window.agyStudio.acpCloseSession(ses.acpSessionId).catch(() => {});
      loadedSessionsRef.current.delete(ses.acpSessionId);
      setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== ses.acpSessionId));
      setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== ses.acpSessionId));
    }
    updateBtwSessions((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setBtwFocusKey((k) => k + 1);
  }, [getLiveBtwContext, updateBtwSessions]);

  const syncBtwFromMain = useCallback(async () => {
    const { key, conv, cwd, mainUserTurns } = getLiveBtwContext();
    const existing = btwSessionsRef.current[key];
    if (btwInFlightRef.current.has(key) || existing?.messages.some((m) => m.streaming)) return;
    btwInFlightRef.current.add(key);

    try {
      if (existing?.acpSessionId) {
        void window.agyStudio.acpCloseSession(existing.acpSessionId).catch(() => {});
        loadedSessionsRef.current.delete(existing.acpSessionId);
      }

      let nextAcpId: string | undefined;
      let nextCfg: AcpConfigOption[] | undefined;
      let legacyContextPending: string | undefined;

      if (conv && mainUserTurns > 0) {
        const mainAcpId = getAcpSessionId(conv);
        const mainStreaming = conv.messages.some((m) => m.role === 'assistant' && m.streaming);
        if (!mainStreaming && !loadedSessionsRef.current.has(mainAcpId)) {
          try {
            await ensureSessionAttached(conv.id, mainAcpId, conv.projectPath);
          } catch {
            // fallback below
          }
        }
        try {
          const forked = await window.agyStudio.acpForkSession(mainAcpId, conv.projectPath);
          nextAcpId = forked.sessionId;
          loadedSessionsRef.current.add(nextAcpId);
          if (forked.configOptions?.length) nextCfg = forked.configOptions;
        } catch {
          const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
          nextAcpId = fresh.sessionId;
          loadedSessionsRef.current.add(nextAcpId);
          if (fresh.configOptions?.length) nextCfg = fresh.configOptions;
          legacyContextPending = buildLegacySummaryPrefix(conv.messages);
        }

        if (existing?.modelOverridden && nextAcpId) {
          const applied = await applyConfigToAcpSessionSerial(
            nextAcpId,
            { model: existing.model, effort: existing.effort },
            nextCfg,
            false
          );
          if (applied?.length) nextCfg = applied;
        }
      }

      const dividerMsg: ConversationMessage | null =
        existing && existing.messages.length > 0
          ? {
              id: makeId('btw_sys'),
              role: 'system',
              createdAt: Date.now(),
              text:
                mainUserTurns > 0
                  ? `已同步主对话最新上下文（共 ${mainUserTurns} 轮）`
                  : '已重置为当前空上下文',
            }
          : null;

      const syncedModel = existing?.modelOverridden
        ? nextCfg?.find((o) => o.id === 'model')?.currentValue || existing.model
        : nextCfg?.find((o) => o.id === 'model')?.currentValue || conv?.model;
      const syncedEffort = existing?.modelOverridden
        ? nextCfg
          ? nextCfg.find((o) => o.id === 'thought_level')?.currentValue
          : existing.effort
        : nextCfg
          ? nextCfg.find((o) => o.id === 'thought_level')?.currentValue
          : conv?.effort;

      updateBtwSessions((prev) => ({
        ...prev,
        [key]: {
          key,
          acpSessionId: nextAcpId,
          projectPath: cwd,
          forkedFromMainTurns: mainUserTurns,
          forkedAt: Date.now(),
          model: syncedModel,
          effort: syncedEffort,
          configOptions: nextCfg,
          modelOverridden: existing?.modelOverridden,
          legacyContextPending,
          messages: dividerMsg ? [...(existing?.messages || []), dividerMsg] : existing?.messages || [],
        },
      }));
      setBtwFocusKey((k) => k + 1);
    } finally {
      btwInFlightRef.current.delete(key);
    }
  }, [applyConfigToAcpSessionSerial, ensureSessionAttached, getLiveBtwContext, updateBtwSessions]);

  const setBtwConfigOption = useCallback(
    async (configId: 'model' | 'thought_level', value: string) => {
      const { key, conv, cwd, mainUserTurns } = getLiveBtwContext();
      const existing = btwSessionsRef.current[key];
      const splitVal = configId === 'model' ? splitCompoundModelId(value) : { model: value };
      const cleanVal = configId === 'model' ? splitVal.model : value;

      if (!existing?.acpSessionId) {
        const baseModel =
          configId === 'model'
            ? cleanVal
            : existing?.model || conv?.model || splitCompoundModelId(stateRef.current.preferences.defaultModel).model;
        const { efforts } = resolveModelChoicesAndEfforts(existing?.configOptions, availableModels, baseModel);
        const nextEffort =
          configId === 'thought_level'
            ? cleanVal
            : clampEffortForModel(
                existing?.effort || conv?.effort || stateRef.current.preferences.defaultEffort,
                efforts
              );
        updateBtwSessions((prev) => {
          const cur = prev[key];
          return {
            ...prev,
            [key]: {
              key,
              projectPath: cur?.projectPath || cwd,
              forkedFromMainTurns: cur?.forkedFromMainTurns ?? mainUserTurns,
              forkedAt: cur?.forkedAt,
              model: baseModel,
              effort: nextEffort,
              configOptions: cur?.configOptions,
              modelOverridden: true,
              legacyContextPending: cur?.legacyContextPending,
              messages: cur?.messages || [],
              contextUsed: cur?.contextUsed,
              contextSize: cur?.contextSize,
            },
          };
        });
        return;
      }

      const btwAcpId = existing.acpSessionId;
      await enqueueSessionConfigTask(`btw:${btwAcpId}`, async () => {
        try {
          const curSes = btwSessionsRef.current[key];
          if (!curSes || curSes.acpSessionId !== btwAcpId) return;
          if (!loadedSessionsRef.current.has(btwAcpId)) {
            await window.agyStudio.acpLoadOrResumeSession(btwAcpId, curSes.projectPath || cwd);
            loadedSessionsRef.current.add(btwAcpId);
          }

          const res = await window.agyStudio.acpSetConfigOption(btwAcpId, configId, cleanVal);
          const nextCfg = res.configOptions;
          const mOpt = nextCfg?.find((o) => o.id === 'model')?.currentValue;
          const thoughtOpt = nextCfg?.find((o) => o.id === 'thought_level');

          updateBtwSessions((prev) => {
            const cur = prev[key];
            if (!cur || cur.acpSessionId !== btwAcpId) return prev;
            const nextModel = mOpt || (configId === 'model' ? cleanVal : cur.model);
            let nextEffort = nextCfg
              ? thoughtOpt?.currentValue
              : configId === 'thought_level'
                ? cleanVal
                : cur.effort;
            if (!nextCfg && configId === 'model') {
              const { efforts } = resolveModelChoicesAndEfforts(
                undefined,
                availableModels,
                nextModel || ''
              );
              nextEffort = clampEffortForModel(nextEffort, efforts);
            }
            return {
              ...prev,
              [key]: {
                ...cur,
                configOptions: nextCfg || cur.configOptions,
                model: nextModel,
                effort: nextEffort,
                modelOverridden: true,
              },
            };
          });
        } catch (err) {
          console.warn('[btw] setBtwConfigOption failed:', err);
        }
      });
    },
    [availableModels, enqueueSessionConfigTask, getLiveBtwContext, updateBtwSessions]
  );

  const resetBtwModelToMain = useCallback(async () => {
    const { key, conv } = getLiveBtwContext();
    const existing = btwSessionsRef.current[key];
    if (!existing) return;

    const prefs = stateRef.current.preferences;
    const splitDef = splitCompoundModelId(prefs.defaultModel);
    const targetModel = conv?.model || splitDef.model;
    const targetEffort = conv?.effort || prefs.defaultEffort || splitDef.effort;

    if (!existing.acpSessionId) {
      updateBtwSessions((prev) => {
        const cur = prev[key];
        if (!cur) return prev;
        return {
          ...prev,
          [key]: {
            ...cur,
            model: targetModel,
            effort: targetEffort,
            modelOverridden: false,
          },
        };
      });
      return;
    }

    const btwAcpId = existing.acpSessionId;
    await enqueueSessionConfigTask(`btw:${btwAcpId}`, async () => {
      try {
        const curSes = btwSessionsRef.current[key];
        if (!curSes || curSes.acpSessionId !== btwAcpId) return;
        const appliedCfg = await applyConfigToAcpSessionSerial(
          btwAcpId,
          { model: targetModel, effort: targetEffort },
          curSes.configOptions,
          false
        );
        const cfg = appliedCfg || curSes.configOptions;
        updateBtwSessions((prev) => {
          const cur = prev[key];
          if (!cur || cur.acpSessionId !== btwAcpId) return prev;
          return {
            ...prev,
            [key]: {
              ...cur,
              configOptions: cfg,
              model: cfg?.find((o) => o.id === 'model')?.currentValue || targetModel,
              effort: cfg ? cfg.find((o) => o.id === 'thought_level')?.currentValue : targetEffort,
              modelOverridden: false,
            },
          };
        });
      } catch (err) {
        console.warn('[btw] resetBtwModelToMain failed:', err);
      }
    });
  }, [
    applyConfigToAcpSessionSerial,
    enqueueSessionConfigTask,
    getLiveBtwContext,
    updateBtwSessions,
  ]);

  const promoteBtwToConversation = useCallback(async () => {
    const { key, conv, cwd } = getLiveBtwContext();
    const ses = btwSessionsRef.current[key];
    if (!ses || !ses.acpSessionId || ses.messages.length === 0) return;
    if (ses.messages.some((m) => m.streaming)) return;

    const cleanMessages = ses.messages.filter((m) => m.role !== 'system');
    const firstUser = cleanMessages.find((m) => m.role === 'user')?.text?.trim();
    const title = firstUser
      ? `BTW · ${firstUser.slice(0, 42).replace(/\s+/g, ' ')}`
      : `${conv?.title || 'Side Chat'} (BTW)`;

    const prefs = stateRef.current.preferences;
    const splitDef = splitCompoundModelId(prefs.defaultModel);
    const promotedModel = ses.model || conv?.model || splitDef.model;
    const promotedEffort = ses.configOptions
      ? ses.effort
      : ses.effort ?? conv?.effort ?? prefs.defaultEffort;

    const now = new Date().toISOString();
    const promoted: ConversationRecord = {
      id: ses.acpSessionId,
      acpSessionId: ses.acpSessionId,
      title,
      projectPath: ses.projectPath || cwd,
      createdAt: now,
      updatedAt: now,
      model: promotedModel,
      effort: promotedEffort,
      mode: conv?.mode || prefs.defaultMode,
      contextUsed: ses.contextUsed,
      contextSize: ses.contextSize,
      messages: cleanMessages,
    };

    if (ses.configOptions?.length) {
      updateSessionConfigOptions(ses.acpSessionId, ses.configOptions);
    }

    updateBtwSessions((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    updateState((prev) => {
      const matchedProj = prev.projects.find((p) => p.path === promoted.projectPath);
      return {
        ...prev,
        activeConversationId: promoted.id,
        activeProjectId: matchedProj?.id || prev.activeProjectId,
        conversations: [promoted, ...prev.conversations],
      };
    });
    setRightAuxTab(lastInspectorTabRef.current || 'files');
    setMainView('chat');
  }, [
    getLiveBtwContext,
    setMainView,
    setRightAuxTab,
    updateBtwSessions,
    updateSessionConfigOptions,
    updateState,
  ]);

  const insertTextToMainComposer = useCallback((text: string) => {
    if (!text.trim()) return;
    setPendingComposerDraft({
      text,
      attachments: [],
      key: Date.now(),
      append: true,
    });
  }, []);

  const sendMessage = useCallback(
    async (
      rawText: string,
      attachments: AttachmentPreview[] = [],
      opts?: { targetConversation?: ConversationRecord }
    ) => {
      const trimmed = rawText.trim();
      if (!trimmed && attachments.length === 0) return;

      // Intercept /btw side-chat command (supports both bare `/btw` and `/btw <question>`)
      const btwMatch = trimmed.match(/^\/btw(?:\s+([\s\S]+))?$/i);
      if (btwMatch) {
        const q = btwMatch[1]?.trim() || '';
        setRightAuxOpen(true);
        setRightAuxTab('btw');
        setBtwFocusKey((k) => k + 1);
        if (q || attachments.length > 0) {
          void sendBtwMessage(btwMatch[1]?.trim() || '', attachments);
        }
        return;
      }

      // Intercept studio-local slash commands
      if (trimmed === '/new' || trimmed === '/clear') {
        await createConversation();
        return;
      }
      if (trimmed === '/rewind') {
        setRewindPickerOpen(true);
        return;
      }
      if (trimmed === '/undo') {
        const curConv = stateRef.current.conversations.find(
          (c) => c.id === stateRef.current.activeConversationId
        );
        const lastUser = curConv
          ? [...curConv.messages].reverse().find((m) => m.role === 'user')
          : undefined;
        if (lastUser) {
          setRollbackTargetMsgId(lastUser.id);
        } else {
          setRewindPickerOpen(true);
        }
        return;
      }
      if (trimmed === '/terminal') {
        launchTerminalWithCommand(['__AGY__']);
        return;
      }
      if (trimmed === '/mcp') {
        setMainView('mcp');
        return;
      }
      if (trimmed === '/plugins') {
        setMainView('plugins');
        return;
      }
      if (trimmed === '/skills') {
        setMainView('skills');
        return;
      }
      if (trimmed === '/settings') {
        setMainView('settings');
        return;
      }

      let conv: ConversationRecord | undefined =
        opts?.targetConversation ||
        stateRef.current.conversations.find((c) => c.id === stateRef.current.activeConversationId);
      if (!opts?.targetConversation && (!conv || mainViewRef.current === 'launcher')) {
        const created = await createConversation();
        if (!created) return;
        conv = created;
      }
      if (!conv) return;

      let activeAcpId = getAcpSessionId(conv);
      if (!loadedSessionsRef.current.has(activeAcpId)) {
        try {
          await ensureSessionAttached(conv.id, activeAcpId, conv.projectPath);
        } catch {
          // Create fresh session if historical session ID no longer exists in ACP storage
          const res = await window.agyStudio.acpNewSession(conv.projectPath);
          loadedSessionsRef.current.add(res.sessionId);
          const convIdStable = conv.id;
          const newAcpId = res.sessionId;
          updateState((prev) => ({
            ...prev,
            conversations: prev.conversations.map((c) =>
              c.id === convIdStable ? { ...c, acpSessionId: newAcpId } : c
            ),
          }));
          conv = { ...conv, acpSessionId: newAcpId };
          activeAcpId = newAcpId;
          applySessionMetadata(convIdStable, res);
        }
      }

      const convId = conv.id;
      const legacyPrefix = conv.pendingLegacyContextPrefix || '';
      const isFirstTurn = conv.messages.length === 0;

      // Optimistically append the user bubble & streaming placeholder on frame 0
      // so sending feels instantaneous with a crisp spring-launch entrance (no pre-send pause).
      const userMsgId = makeId('msg');
      const nowMs = Date.now();
      const userMsg: ConversationMessage = {
        id: userMsgId,
        role: 'user',
        createdAt: nowMs,
        text: rawText,
        attachments,
      };
      const assistantMsgId = makeId('msg');
      const assistantPlaceholder: ConversationMessage = {
        id: assistantMsgId,
        role: 'assistant',
        createdAt: nowMs + 1,
        blocks: [],
        streaming: true,
      };

      const attachedSkills = attachments.filter((a) => a.kind === 'skill');
      const autoTitle =
        conv.title === 'New Conversation'
          ? trimmed
            ? trimmed.slice(0, 48).replace(/\s+/g, ' ')
            : attachedSkills.length > 0
              ? attachedSkills.map((s) => `/${s.name}`).join(' ').slice(0, 48)
              : conv.title
          : conv.title;

      const targetConvSnapshot = conv;
      updateState((prev) => {
        const exists = prev.conversations.some((c) => c.id === convId);
        const baseConv = exists ? prev.conversations.find((c) => c.id === convId)! : targetConvSnapshot;
        const updatedConv: ConversationRecord = {
          ...baseConv,
          title: autoTitle,
          updatedAt: new Date().toISOString(),
          lastRollbackBanner: null,
          pendingLegacyContextPrefix: undefined,
          messages: [...baseConv.messages, userMsg, assistantPlaceholder],
        };
        return {
          ...prev,
          activeConversationId: convId,
          conversations: exists
            ? prev.conversations.map((c) => (c.id === convId ? updatedConv : c))
            : [updatedConv, ...prev.conversations],
        };
      });
      setMainView('chat');

      // Capture pre-turn dual-plane checkpoint strictly BEFORE acpSendPrompt:
      // 1) Isolated Shadow Git filesystem snapshot (~40ms)
      // 2) Native 18ms agy ACP session/fork for bit-exact LLM context rollback
      const [fsBefore, forkedBefore] = await Promise.all([
        window.agyStudio.checkpointCapture(conv.projectPath, 'pre-turn').catch(() => null),
        isFirstTurn
          ? Promise.resolve(null)
          : window.agyStudio.acpForkSession(activeAcpId, conv.projectPath).catch(() => null),
      ]);

      const turnCheckpoint: TurnCheckpoint = {
        acpSessionIdBefore: isFirstTurn ? '__EMPTY__' : forkedBefore?.sessionId,
        fsSnapshotBefore: fsBefore?.commit,
        gitBranchBefore: fsBefore?.gitBranch,
        gitHeadBefore: fsBefore?.gitHead,
        capturedAt: Date.now(),
      };

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === userMsgId ? { ...m, checkpoint: turnCheckpoint } : m
                ),
              }
            : c
        ),
      }));

      // Build ACP PromptBlocks using shared helper
      const promptBlocks = await buildAcpPromptBlocks(rawText, attachments, legacyPrefix);

      inFlightMainSessionsRef.current.add(convId);
      try {
        const result = await window.agyStudio.acpSendPrompt(activeAcpId, promptBlocks);
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) => {
            if (c.id !== convId) return c;
            const msgs = c.messages.map((m) => {
              if (m.id !== assistantMsgId && !m.streaming) return m;
              const finalized = finalizeInterruptedMessage(m, Date.now(), {
                stopReason: result?.stopReason || m.stopReason || 'end_turn',
              });
              return {
                ...finalized,
                usage: result?.usage,
              };
            });
            return {
              ...c,
              updatedAt: new Date().toISOString(),
              lastUsage: result?.usage || c.lastUsage,
              messages: msgs,
            };
          }),
        }));
        void refreshGitInfoRef.current();

        // Capture post-turn snapshot asynchronously for fast per-turn diff stats
        void window.agyStudio
          .checkpointCapture(conv.projectPath, 'post-turn')
          .then((fsAfter) => {
            if (!fsAfter?.commit) return;
            updateState((prev) => ({
              ...prev,
              conversations: prev.conversations.map((c) => {
                if (c.id !== convId) return c;
                return {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === userMsgId && m.checkpoint
                      ? { ...m, checkpoint: { ...m.checkpoint, fsSnapshotAfter: fsAfter.commit } }
                      : m
                  ),
                };
              }),
            }));
          })
          .catch(() => {});

        if (result?.stopReason !== 'cancelled' && queuedRef.current.length > 0) {
          const [nextItem, ...rest] = queuedRef.current;
          setQueuedPrompts(rest);
          setTimeout(() => {
            void sendMessage(nextItem.text, nextItem.attachments);
          }, 80);
        }
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        updateState((prev) => ({
          ...prev,
          conversations: prev.conversations.map((c) => {
            if (c.id !== convId) return c;
            const msgs = c.messages.map((m) =>
              m.id === assistantMsgId || m.streaming
                ? finalizeInterruptedMessage(m, Date.now(), {
                    stopReason: 'error',
                    error: errMsg,
                  })
                : m
            );
            return { ...c, messages: msgs };
          }),
        }));
      } finally {
        inFlightMainSessionsRef.current.delete(convId);
        clearCancelTimer(`main:${convId}`);
      }
    },
    [
      applySessionMetadata,
      clearCancelTimer,
      createConversation,
      ensureSessionAttached,
      launchTerminalWithCommand,
      sendBtwMessage,
      setMainView,
      setRightAuxTab,
      updateState,
    ]
  );

  const enqueuePrompt = useCallback((text: string, attachments: AttachmentPreview[] = []) => {
    if (!text.trim() && attachments.length === 0) return;
    setQueuedPrompts((prev) => [
      ...prev,
      { id: makeId('q'), text, attachments, createdAt: Date.now() },
    ]);
  }, []);

  const removeQueuedPrompt = useCallback((id: string) => {
    setQueuedPrompts((prev) => prev.filter((q) => q.id !== id));
  }, []);

  const clearQueuedPrompts = useCallback(() => {
    setQueuedPrompts([]);
  }, []);

  const addComposerAttachments = useCallback((items: AttachmentPreview[]) => {
    if (!items || items.length === 0) return;
    setPendingComposerAttachments((prev) => [...prev, ...items]);
  }, []);

  const attachFileToComposer = useCallback((relPath: string, absPath: string) => {
    setPendingComposerAttachments((prev) => [
      ...prev,
      {
        id: makeId('att'),
        kind: 'file',
        name: relPath,
        path: absPath,
      },
    ]);
  }, []);

  const attachSkillToComposer = useCallback((skill: SkillEntry) => {
    setPendingComposerAttachments((prev) => [
      ...prev,
      {
        id: makeId('skill'),
        kind: 'skill',
        name: skill.name,
        path: skill.path,
        description: skill.description,
        source: skill.source,
      },
    ]);
  }, []);

  const clearPendingComposerAttachments = useCallback(() => {
    setPendingComposerAttachments([]);
  }, []);

  const clearPendingComposerDraft = useCallback(() => {
    setPendingComposerDraft(null);
  }, []);

  const openRollbackDialog = useCallback((userMsgId: string) => {
    setRollbackTargetMsgId(userMsgId);
  }, []);

  const closeRollbackDialog = useCallback(() => {
    setRollbackTargetMsgId(null);
  }, []);

  const openFilePreview = useCallback(
    (absPath: string, line?: number, endLine?: number) => {
      setFilePreview({ path: absPath, line, endLine });
      setRightAuxOpen(true);
      setRightAuxTab('files');
    },
    [setRightAuxTab]
  );

  const closeFilePreview = useCallback(() => {
    setFilePreview(null);
  }, []);

  const regenerateAssistantMessage = useCallback(
    async (assistantMsgId: string) => {
      const conv = stateRef.current.conversations.find(
        (c) => c.id === stateRef.current.activeConversationId
      );
      if (!conv) return;
      const idx = conv.messages.findIndex((m) => m.id === assistantMsgId);
      if (idx <= 0) return;
      for (let i = idx - 1; i >= 0; i--) {
        const m = conv.messages[i];
        if (m.role === 'user') {
          await sendMessage(m.text || '', m.attachments || []);
          return;
        }
      }
    },
    [sendMessage]
  );

  const cancelActiveTurn = useCallback(() => {
    const conv = stateRef.current.conversations.find(
      (c) => c.id === stateRef.current.activeConversationId
    );
    if (!conv) return;
    const acpId = getAcpSessionId(conv);
    setQueuedPrompts([]);
    setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== acpId));
    setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== acpId));
    void window.agyStudio.acpCancelTurn(acpId);

    const isLive = inFlightMainSessionsRef.current.has(conv.id);
    const timerKey = `main:${conv.id}`;
    if (!isLive || cancelTimersRef.current.has(timerKey)) {
      clearCancelTimer(timerKey);
      inFlightMainSessionsRef.current.delete(conv.id);
      forceFinalizeMainConversation(conv.id, { orphaned: !isLive, stopReason: 'cancelled' });
      return;
    }

    const tid = window.setTimeout(() => {
      cancelTimersRef.current.delete(timerKey);
      const curConv = stateRef.current.conversations.find((c) => c.id === conv.id);
      if (
        inFlightMainSessionsRef.current.has(conv.id) ||
        curConv?.messages.some((m) => messageHasOpenState(m))
      ) {
        inFlightMainSessionsRef.current.delete(conv.id);
        forceFinalizeMainConversation(conv.id, { orphaned: false, stopReason: 'cancelled' });
      }
    }, 4000);
    cancelTimersRef.current.set(timerKey, tid);
  }, [clearCancelTimer, forceFinalizeMainConversation]);

  const setConfigOption = useCallback(
    async (configId: string, value: string) => {
      const splitVal = configId === 'model' ? splitCompoundModelId(value) : { model: value };
      const cleanValue = configId === 'model' ? splitVal.model : value;
      const convId = stateRef.current.activeConversationId;
      const conv = stateRef.current.conversations.find((c) => c.id === convId);

      // In Launcher view (or when no conversation exists), edit global default preferences — never mutate a hidden background conversation!
      if (mainViewRef.current === 'launcher' || !convId || !conv) {
        if (configId === 'model') {
          const { efforts } = resolveModelChoicesAndEfforts(
            undefined,
            availableModels,
            cleanValue
          );
          const nextEffort = clampEffortForModel(
            splitVal.effort || stateRef.current.preferences.defaultEffort,
            efforts
          );
          updatePreferences({ defaultModel: cleanValue, defaultEffort: nextEffort || '' });
        } else if (configId === 'thought_level') {
          updatePreferences({ defaultEffort: cleanValue });
        } else if (configId === 'mode') {
          updatePreferences({ defaultMode: cleanValue });
        }
        return;
      }

      const acpId = getAcpSessionId(conv);
      await enqueueSessionConfigTask(acpId, async () => {
        try {
          // Ensure cold-start / reconnected session is attached BEFORE setting config options
          if (!loadedSessionsRef.current.has(acpId)) {
            await ensureSessionAttached(convId, acpId, conv.projectPath);
          }

          const res = await window.agyStudio.acpSetConfigOption(acpId, configId, cleanValue);
          const nextCfg = res.configOptions;
          if (nextCfg?.length) {
            updateSessionConfigOptions(acpId, nextCfg);
          }
          const mOpt = nextCfg?.find((o) => o.id === 'model')?.currentValue;
          const thoughtOpt = nextCfg?.find((o) => o.id === 'thought_level');
          const modeOpt = nextCfg?.find((o) => o.id === 'mode')?.currentValue;

          updateState((prev) => ({
            ...prev,
            conversations: prev.conversations.map((c) => {
              if (c.id !== convId) return c;
              const nextModel = mOpt || (configId === 'model' ? cleanValue : c.model);
              let nextEffort = nextCfg
                ? thoughtOpt?.currentValue
                : configId === 'thought_level'
                  ? cleanValue
                  : c.effort;
              if (!nextCfg && configId === 'model') {
                const { efforts } = resolveModelChoicesAndEfforts(
                  undefined,
                  availableModels,
                  nextModel || ''
                );
                nextEffort = clampEffortForModel(nextEffort, efforts);
              }
              return {
                ...c,
                model: nextModel,
                effort: nextEffort,
                mode: modeOpt || (configId === 'mode' ? cleanValue : c.mode),
              };
            }),
          }));
        } catch (err) {
          console.warn('[acp] setConfigOption failed:', err);
        }
      });
    },
    [
      availableModels,
      enqueueSessionConfigTask,
      ensureSessionAttached,
      updatePreferences,
      updateSessionConfigOptions,
      updateState,
    ]
  );

  const setTurboMode = useCallback(
    async (enabled: boolean, fallbackMode?: string) => {
      const prefs = stateRef.current.preferences;
      const safeFallback =
        fallbackMode && fallbackMode !== 'turbo'
          ? fallbackMode
          : prefs.defaultMode && prefs.defaultMode !== 'turbo'
            ? prefs.defaultMode
            : 'default';

      if (enabled) {
        updatePreferences({ dangerouslySkipPermissions: true });
      } else {
        updatePreferences({
          dangerouslySkipPermissions: false,
          ...(prefs.defaultMode === 'turbo' ? { defaultMode: safeFallback } : {}),
        });
      }

      const needsRestart =
        Boolean(acpStatusRef.current.dangerouslySkipPermissions) !== enabled ||
        acpStatusRef.current.state !== 'ready';
      if (needsRestart) {
        await reconnectAcp({ dangerouslySkipPermissions: enabled });
      }

      const convId = stateRef.current.activeConversationId;
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (mainViewRef.current !== 'launcher' && convId && conv) {
        const acpId = getAcpSessionId(conv);
        if (needsRestart) {
          try {
            await ensureSessionAttached(convId, acpId, conv.projectPath);
          } catch {
            // session will re-attach or recreate on next prompt
          }
        }
        if (!enabled) {
          const targetMode =
            fallbackMode && fallbackMode !== 'turbo'
              ? fallbackMode
              : conv.mode && conv.mode !== 'turbo'
                ? conv.mode
                : safeFallback;
          try {
            await window.agyStudio.acpSetMode(acpId, targetMode);
          } catch {
            // ignore
          }
          updateState((prev) => ({
            ...prev,
            conversations: prev.conversations.map((c) =>
              c.id === convId ? { ...c, mode: targetMode } : c
            ),
          }));
        }
      }
    },
    [ensureSessionAttached, reconnectAcp, updatePreferences, updateState]
  );

  const setMode = useCallback(
    async (modeId: string) => {
      if (modeId === 'turbo') {
        if (mainViewRef.current === 'launcher' || !stateRef.current.activeConversationId) {
          updatePreferences({ defaultMode: 'turbo', dangerouslySkipPermissions: true });
        }
        await setTurboMode(true);
        return;
      }

      const turboOn = Boolean(
        stateRef.current.preferences.dangerouslySkipPermissions ||
          acpStatusRef.current.dangerouslySkipPermissions
      );
      if (turboOn) {
        await setTurboMode(false, modeId);
        return;
      }

      const convId = stateRef.current.activeConversationId;
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (mainViewRef.current === 'launcher' || !convId || !conv) {
        updatePreferences({ defaultMode: modeId });
        return;
      }
      const acpId = getAcpSessionId(conv);
      await enqueueSessionConfigTask(acpId, async () => {
        try {
          if (!loadedSessionsRef.current.has(acpId)) {
            await ensureSessionAttached(convId, acpId, conv.projectPath);
          }
          await window.agyStudio.acpSetMode(acpId, modeId);
          updateState((prev) => ({
            ...prev,
            conversations: prev.conversations.map((c) =>
              c.id === convId ? { ...c, mode: modeId } : c
            ),
          }));
        } catch (err) {
          console.warn('[acp] setMode failed:', err);
        }
      });
    },
    [enqueueSessionConfigTask, ensureSessionAttached, setTurboMode, updatePreferences, updateState]
  );

  const resolvePermission = useCallback(
    async (requestId: string, optionId: string | null) => {
      setPendingPermissions((prev) => prev.filter((p) => p.requestId !== requestId));
      const updateMessagesPerm = (messages: ConversationMessage[]): ConversationMessage[] =>
        messages.map((m) => {
          if (!m.blocks?.some((b) => b.type === 'confirmation' && b.requestId === requestId)) {
            return m;
          }
          return {
            ...m,
            blocks: m.blocks.map((b) => {
              if (b.type !== 'confirmation' || b.requestId !== requestId) return b;
              const opt = b.options.find((o) => o.optionId === optionId);
              const isReject =
                !optionId ||
                Boolean(
                  opt?.kind?.includes('reject') ||
                    optionId.includes('reject') ||
                    optionId.includes('deny')
                );
              return {
                ...b,
                state: 'approval-responded',
                selectedOptionId: optionId,
                selectedOptionName: opt?.name || (optionId ? '已允许' : '已取消'),
                approved: !isReject,
                respondedAt: Date.now(),
              };
            }),
          };
        });

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) => ({
          ...c,
          messages: updateMessagesPerm(c.messages),
        })),
      }));
      updateBtwSessions((prev) => {
        let changed = false;
        const next: Record<string, BtwSessionState> = {};
        for (const [k, ses] of Object.entries(prev)) {
          const updated = updateMessagesPerm(ses.messages);
          if (updated !== ses.messages) changed = true;
          next[k] = { ...ses, messages: updated };
        }
        return changed ? next : prev;
      });
      await window.agyStudio.acpResolvePermission(requestId, optionId);
    },
    [updateBtwSessions, updateState]
  );

  const resolveElicitation = useCallback(
    async (
      requestId: string,
      response: AcpElicitationResponse,
      summary?: ElicitationAnswerSummary[]
    ) => {
      setPendingElicitations((prev) => prev.filter((e) => e.requestId !== requestId));
      const updateMessagesElic = (messages: ConversationMessage[]): ConversationMessage[] =>
        messages.map((m) => {
          if (!m.blocks?.some((b) => b.type === 'elicitation' && b.requestId === requestId)) {
            return m;
          }
          return {
            ...m,
            blocks: m.blocks.map((b) => {
              if (b.type !== 'elicitation' || b.requestId !== requestId) return b;
              return {
                ...b,
                state: 'responded',
                action: response.action,
                content: response.content,
                summary,
                respondedAt: Date.now(),
              };
            }),
          };
        });

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) => ({
          ...c,
          messages: updateMessagesElic(c.messages),
        })),
      }));
      updateBtwSessions((prev) => {
        let changed = false;
        const next: Record<string, BtwSessionState> = {};
        for (const [k, ses] of Object.entries(prev)) {
          const updated = updateMessagesElic(ses.messages);
          if (updated !== ses.messages) changed = true;
          next[k] = { ...ses, messages: updated };
        }
        return changed ? next : prev;
      });
      await window.agyStudio.acpResolveElicitation(requestId, response);
    },
    [updateBtwSessions, updateState]
  );

  const applyConvSettingsToAcpSession = useCallback(
    async (
      sessionId: string,
      conv: ConversationRecord,
      initialConfig?: AcpConfigOption[]
    ): Promise<AcpConfigOption[] | undefined> => {
      return applyConfigToAcpSessionSerial(
        sessionId,
        { mode: conv.mode, model: conv.model, effort: conv.effort },
        initialConfig,
        true
      );
    },
    [applyConfigToAcpSessionSerial]
  );

  const rollbackToMessage = useCallback(
    async (convId: string, userMsgId: string, options: RollbackOptions) => {
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (!conv) return;
      const targetIdx = conv.messages.findIndex((m) => m.id === userMsgId);
      if (targetIdx === -1) return;
      const targetMsg = conv.messages[targetIdx];
      const currentAcpId = getAcpSessionId(conv);

      // Stop any active streaming turn before rewinding
      if (conv.messages.some((m) => m.streaming)) {
        void window.agyStudio.acpCancelTurn(currentAcpId);
        await new Promise((r) => setTimeout(r, 140));
      }

      const rewoundUserTurns = conv.messages
        .slice(targetIdx)
        .filter((m) => m.role === 'user').length;
      const cp = targetMsg.checkpoint;

      // 1. Filesystem restore (or safety capture if chat-only rollback)
      let safetyCommit: string | undefined;
      let restoredFileCount = 0;
      if (options.restoreFiles && cp?.fsSnapshotBefore) {
        const res = await window.agyStudio.checkpointRestore(conv.projectPath, cp.fsSnapshotBefore);
        safetyCommit = res.safetyCommit;
        restoredFileCount = res.restoredFiles.length + res.deletedFiles.length;
      } else {
        const safety = await window.agyStudio
          .checkpointCapture(conv.projectPath, 'pre-rollback-safety')
          .catch(() => null);
        safetyCommit = safety?.commit;
      }

      // 2. Preserve abandoned timeline as a Pi-style reversible branch / Redo entry
      const cleanedCurrentMsgs = conv.messages.map((m) =>
        m.streaming ? { ...m, streaming: false, stopReason: m.stopReason || 'cancelled' } : m
      );
      const lastUserText =
        [...cleanedCurrentMsgs]
          .reverse()
          .find((m) => m.role === 'user')
          ?.text?.trim()
          .slice(0, 36) || conv.title;
      const savedBranch: ConversationBranchRecord = {
        id: makeId('branch'),
        label: `回退前（共 ${cleanedCurrentMsgs.filter((m) => m.role === 'user').length} 轮 · ${lastUserText}）`,
        createdAt: Date.now(),
        acpSessionId: currentAcpId,
        fsSnapshot: safetyCommit,
        messages: cleanedCurrentMsgs,
        rolledBackFromMsgId: userMsgId,
      };

      // 3. Roll back LLM context on ACP plane
      const keptMessages = conv.messages.slice(0, targetIdx);
      let nextAcpSessionId: string;
      let pendingLegacyContextPrefix: string | undefined;

      if (cp?.acpSessionIdBefore === '__EMPTY__' || keptMessages.length === 0) {
        const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
        loadedSessionsRef.current.add(fresh.sessionId);
        nextAcpSessionId = fresh.sessionId;
        const finalCfg = await applyConvSettingsToAcpSession(
          nextAcpSessionId,
          conv,
          fresh.configOptions
        );
        applySessionMetadata(convId, { ...fresh, configOptions: finalCfg || fresh.configOptions });
      } else if (cp?.acpSessionIdBefore) {
        // Native 18ms forked ACP session: bit-exact LLM context rollback!
        nextAcpSessionId = cp.acpSessionIdBefore;
        try {
          await ensureSessionAttached(convId, nextAcpSessionId, conv.projectPath);
        } catch {
          const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
          loadedSessionsRef.current.add(fresh.sessionId);
          nextAcpSessionId = fresh.sessionId;
          pendingLegacyContextPrefix = buildLegacySummaryPrefix(keptMessages);
          await applyConvSettingsToAcpSession(nextAcpSessionId, conv, fresh.configOptions);
        }
      } else {
        // Legacy pre-upgrade turn without saved fork: start fresh ACP session + summary seed
        const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
        loadedSessionsRef.current.add(fresh.sessionId);
        nextAcpSessionId = fresh.sessionId;
        pendingLegacyContextPrefix = buildLegacySummaryPrefix(keptMessages);
        await applyConvSettingsToAcpSession(nextAcpSessionId, conv, fresh.configOptions);
      }

      // Prune excess branches beyond 15
      const allBranches = [savedBranch, ...(conv.branches || [])];
      const keptBranches = allBranches.slice(0, 15);
      for (const pruned of allBranches.slice(15)) {
        if (pruned.acpSessionId && pruned.acpSessionId !== nextAcpSessionId) {
          void window.agyStudio.acpCloseSession(pruned.acpSessionId).catch(() => {});
        }
      }

      // Clear any stale pending permissions / elicitations belonging to rolled-back session
      setPendingPermissions((prev) => prev.filter((p) => p.sessionId !== currentAcpId));
      setPendingElicitations((prev) => prev.filter((e) => e.sessionId !== currentAcpId));

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                acpSessionId: nextAcpSessionId,
                updatedAt: new Date().toISOString(),
                messages: keptMessages,
                branches: keptBranches,
                pendingLegacyContextPrefix,
                lastRollbackBanner: {
                  branchId: savedBranch.id,
                  rewoundTurns: rewoundUserTurns,
                  restoredFileCount,
                  timestamp: Date.now(),
                },
              }
            : c
        ),
      }));

      if (options.restorePromptToComposer) {
        setPendingComposerDraft({
          text: targetMsg.text || '',
          attachments: targetMsg.attachments || [],
          key: Date.now(),
        });
      }

      setRollbackTargetMsgId(null);
      void refreshGitInfo();
    },
    [
      applyConvSettingsToAcpSession,
      applySessionMetadata,
      ensureSessionAttached,
      refreshGitInfo,
      updateState,
    ]
  );

  const switchConversationBranch = useCallback(
    async (convId: string, branchId: string, restoreFiles = true) => {
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      if (!conv) return;
      const targetBranch = (conv.branches || []).find((b) => b.id === branchId);
      if (!targetBranch) return;
      const currentAcpId = getAcpSessionId(conv);

      if (conv.messages.some((m) => m.streaming)) {
        void window.agyStudio.acpCancelTurn(currentAcpId);
        await new Promise((r) => setTimeout(r, 120));
      }

      // Capture safety snapshot of current branch before switching
      let safetyCommit: string | undefined;
      if (restoreFiles && targetBranch.fsSnapshot) {
        const res = await window.agyStudio.checkpointRestore(
          conv.projectPath,
          targetBranch.fsSnapshot
        );
        safetyCommit = res.safetyCommit;
      } else {
        const safety = await window.agyStudio
          .checkpointCapture(conv.projectPath, 'branch-switch-safety')
          .catch(() => null);
        safetyCommit = safety?.commit;
      }

      const currentTurnCount = conv.messages.filter((m) => m.role === 'user').length;
      const currentBranchEntry: ConversationBranchRecord | null =
        currentTurnCount > 0
          ? {
              id: makeId('branch'),
              label: `切换前（共 ${currentTurnCount} 轮）`,
              createdAt: Date.now(),
              acpSessionId: currentAcpId,
              fsSnapshot: safetyCommit,
              messages: conv.messages,
            }
          : null;

      let nextAcpId = targetBranch.acpSessionId;
      try {
        await ensureSessionAttached(convId, nextAcpId, conv.projectPath);
      } catch {
        const fresh = await window.agyStudio.acpNewSession(conv.projectPath);
        loadedSessionsRef.current.add(fresh.sessionId);
        nextAcpId = fresh.sessionId;
      }

      const remainingBranches = (conv.branches || []).filter((b) => b.id !== branchId);
      const nextBranches = currentBranchEntry
        ? [currentBranchEntry, ...remainingBranches].slice(0, 15)
        : remainingBranches;

      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                acpSessionId: nextAcpId,
                updatedAt: new Date().toISOString(),
                messages: targetBranch.messages,
                branches: nextBranches,
                pendingLegacyContextPrefix: undefined,
                lastRollbackBanner: null,
              }
            : c
        ),
      }));

      void refreshGitInfo();
    },
    [ensureSessionAttached, refreshGitInfo, updateState]
  );

  const undoLastRollback = useCallback(
    async (convId: string) => {
      const conv = stateRef.current.conversations.find((c) => c.id === convId);
      const branchId = conv?.lastRollbackBanner?.branchId || conv?.branches?.[0]?.id;
      if (!branchId) return;
      await switchConversationBranch(convId, branchId, true);
    },
    [switchConversationBranch]
  );

  const dismissRollbackBanner = useCallback(
    (convId: string) => {
      updateState((prev) => ({
        ...prev,
        conversations: prev.conversations.map((c) =>
          c.id === convId ? { ...c, lastRollbackBanner: null } : c
        ),
      }));
    },
    [updateState]
  );

  // Global keyboard & menu shortcuts
  useEffect(() => {
    const unsub = window.agyStudio.onShortcutAction((action) => {
      if (action === 'new-chat') void createConversation();
      else if (action === 'command-palette') setCommandPaletteOpen((o) => !o);
      else if (action === 'open-folder') void addProjectFolder();
      else if (action === 'toggle-sidebar') setLeftSidebarOpen((o) => !o);
      else if (action === 'toggle-aux') toggleRightInspector();
      else if (action === 'toggle-btw') toggleBtwSideChat();
      else if (action === 'settings') setMainView('settings');
      else if (action === 'font-increase') {
        const cur = Number(stateRef.current.preferences.fontSize) || 15;
        const sizes = FONT_SIZE_OPTIONS.map((o) => o.value);
        const next = sizes.find((s) => s > cur) ?? sizes[sizes.length - 1];
        updatePreferences({ fontSize: next });
      } else if (action === 'font-decrease') {
        const cur = Number(stateRef.current.preferences.fontSize) || 15;
        const sizes = FONT_SIZE_OPTIONS.map((o) => o.value);
        const prev = [...sizes].reverse().find((s) => s < cur) ?? sizes[0];
        updatePreferences({ fontSize: prev });
      } else if (action === 'font-reset') {
        updatePreferences({ fontSize: 15 });
      } else if (action === 'external-terminal') {
        const isLauncher = mainViewRef.current === 'launcher' || !activeConversation;
        const cwd = isLauncher
          ? activeProject?.path || ''
          : activeConversation.projectPath || activeProject?.path || '';
        void window.agyStudio.openInExternalTerminal(
          cwd,
          isLauncher ? undefined : getAcpSessionId(activeConversation)
        );
      }
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void createConversation();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleBtwSideChat();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setLeftSidebarOpen((o) => !o);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleRightInspector();
      } else if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        setMainView('settings');
      } else if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const cur = Number(stateRef.current.preferences.fontSize) || 15;
        const sizes = FONT_SIZE_OPTIONS.map((o) => o.value);
        const next = sizes.find((s) => s > cur) ?? sizes[sizes.length - 1];
        updatePreferences({ fontSize: next });
      } else if ((e.metaKey || e.ctrlKey) && e.key === '-') {
        e.preventDefault();
        const cur = Number(stateRef.current.preferences.fontSize) || 15;
        const sizes = FONT_SIZE_OPTIONS.map((o) => o.value);
        const prev = [...sizes].reverse().find((s) => s < cur) ?? sizes[0];
        updatePreferences({ fontSize: prev });
      } else if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault();
        updatePreferences({ fontSize: 15 });
      } else if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        // Esc+Esc quick rewind shortcut (Pi-Rewind / Claude Code style)
        const hasOpenDialog = Boolean(document.querySelector('[role="dialog"]'));
        if (!hasOpenDialog && mainViewRef.current === 'chat') {
          const now = Date.now();
          if (now - lastEscTimeRef.current < 380) {
            lastEscTimeRef.current = 0;
            const curConv = stateRef.current.conversations.find(
              (c) => c.id === stateRef.current.activeConversationId
            );
            if (curConv && curConv.messages.some((m) => m.role === 'user')) {
              e.preventDefault();
              setRewindPickerOpen(true);
            }
          } else {
            lastEscTimeRef.current = now;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unsub();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    activeConversation,
    activeProject?.path,
    addProjectFolder,
    createConversation,
    setMainView,
    toggleBtwSideChat,
    toggleRightInspector,
    updatePreferences,
  ]);

  const value: StudioContextValue = {
    ready,
    cliInfo,
    acpStatus,
    launcherStatus,
    state,
    activeProject,
    activeConversation,
    gitInfo,
    allSkills,
    workspaceSkills,
    availableModels,
    availableModes,
    configOptions,
    btwConfigOptions,
    slashCommands,
    pendingPermissions,
    pendingElicitations,
    mainView,
    setMainView,
    settingsSection,
    setSettingsSection,
    openSettings,
    leftSidebarOpen,
    setLeftSidebarOpen,
    rightAuxOpen,
    setRightAuxOpen,
    rightAuxTab,
    setRightAuxTab,
    toggleRightInspector,
    commandPaletteOpen,
    setCommandPaletteOpen,
    rewindPickerOpen,
    setRewindPickerOpen,
    rollbackTargetMsgId,
    openRollbackDialog,
    closeRollbackDialog,
    terminalAutoCommand,
    launchTerminalWithCommand,
    refreshCliAndModels,
    refreshGitInfo,
    reconnectAcp,
    addProjectFolder,
    selectProject,
    removeProject,
    updateProjectOverrides,
    updatePreferences,
    createConversation,
    pickFolderAndCreateConversation,
    rebindConversationWorkspace,
    selectConversation,
    updateConversationMeta,
    deleteConversation,
    forkConversation,
    sendMessage,
    regenerateAssistantMessage,
    queuedPrompts,
    enqueuePrompt,
    removeQueuedPrompt,
    clearQueuedPrompts,
    pendingComposerAttachments,
    clearPendingComposerAttachments,
    addComposerAttachments,
    attachFileToComposer,
    attachSkillToComposer,
    pendingComposerDraft,
    clearPendingComposerDraft,
    filePreview,
    openFilePreview,
    closeFilePreview,
    cancelActiveTurn,
    setConfigOption,
    setMode,
    setTurboMode,
    resolvePermission,
    resolveElicitation,
    rollbackToMessage,
    undoLastRollback,
    switchConversationBranch,
    dismissRollbackBanner,
    activeBtwKey,
    activeBtwSession,
    btwFocusKey,
    openBtwSideChat,
    toggleBtwSideChat,
    sendBtwMessage,
    cancelBtwTurn,
    resetBtwSession,
    syncBtwFromMain,
    setBtwConfigOption,
    resetBtwModelToMain,
    promoteBtwToConversation,
    insertTextToMainComposer,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
