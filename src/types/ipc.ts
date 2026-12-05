import type {
  AcpConfigOption,
  AcpConnectionState,
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpInitializeResult,
  AcpModeItem,
  AcpModelItem,
  AcpPermissionOption,
  AcpPermissionRequest,
  AcpPlanEntry,
  AcpPromptBlock,
  AcpPromptResult,
  AcpPromptUsage,
  AcpSessionListItem,
  AcpSessionNewResult,
  AcpSessionUpdateEvent,
  AcpSlashCommand,
  AcpToolContentItem,
  AcpToolLocation,
} from './acp';

export interface ProjectOverrides {
  sandbox?: boolean;
  mode?: string;
  model?: string;
  effort?: string;
}

export interface ProjectRecord {
  id: string;
  path: string;
  name: string;
  lastOpenedAt: string;
  pinned?: boolean;
  overrides?: ProjectOverrides;
}

export interface ThoughtBlock {
  id: string;
  type: 'thought';
  text: string;
  startedAt: number;
  endedAt?: number;
}

export interface TextBlock {
  id: string;
  type: 'text';
  text: string;
}

export interface PlanBlock {
  id: string;
  type: 'plan';
  entries: AcpPlanEntry[];
}

export interface ToolCallBlock {
  id: string;
  type: 'tool_call';
  toolCallId: string;
  name?: string;
  args?: Record<string, unknown>;
  title: string;
  kind: string;
  status: string;
  rawInput?: unknown;
  rawOutput?: unknown;
  content?: AcpToolContentItem[];
  locations?: AcpToolLocation[];
  startedAt: number;
  endedAt?: number;
}

export interface ConfirmationBlock {
  id: string;
  type: 'confirmation';
  requestId: string;
  toolCall: AcpPermissionRequest['toolCall'];
  options: AcpPermissionOption[];
  state: 'approval-requested' | 'approval-responded';
  selectedOptionId?: string | null;
  selectedOptionName?: string;
  approved?: boolean;
  respondedAt?: number;
}

export interface ElicitationAnswerSummary {
  question: string;
  answer: string;
}

export interface ElicitationBlock {
  id: string;
  type: 'elicitation';
  requestId: string;
  toolCallId?: string;
  mode: 'form' | 'url' | string;
  message: string;
  url?: string;
  requestedSchema?: AcpElicitationRequest['requestedSchema'];
  state: 'pending' | 'responded';
  action?: 'accept' | 'decline' | 'cancel';
  content?: Record<string, unknown>;
  summary?: ElicitationAnswerSummary[];
  respondedAt?: number;
}

export type TurnBlock =
  | ThoughtBlock
  | TextBlock
  | PlanBlock
  | ToolCallBlock
  | ConfirmationBlock
  | ElicitationBlock;

export interface TurnCheckpoint {
  acpSessionIdBefore?: string; // '__EMPTY__' before turn 0, or forked sessionId
  fsSnapshotBefore?: string;
  fsSnapshotAfter?: string;
  gitBranchBefore?: string;
  gitHeadBefore?: string;
  capturedAt: number;
}

export interface ConversationBranchRecord {
  id: string;
  label: string;
  createdAt: number;
  acpSessionId: string;
  fsSnapshot?: string;
  messages: ConversationMessage[];
  rolledBackFromMsgId?: string;
}

export interface RollbackBannerState {
  branchId: string;
  rewoundTurns: number;
  restoredFileCount: number;
  timestamp: number;
}

export interface CheckpointCaptureResult {
  commit: string;
  changed: boolean;
  gitBranch?: string;
  gitHead?: string;
}

export interface CheckpointFileChange {
  path: string;
  status: 'M' | 'A' | 'D';
  insertions: number;
  deletions: number;
}

export interface CheckpointDiffResult {
  files: CheckpointFileChange[];
  totalInsertions: number;
  totalDeletions: number;
  currentGitBranch?: string;
  currentGitHead?: string;
  branchMismatch?: boolean;
  headMoved?: boolean;
}

export interface CheckpointRestoreResult {
  safetyCommit: string;
  restoredFiles: string[];
  deletedFiles: string[];
}

export interface AttachmentPreview {
  id: string;
  kind: 'file' | 'image' | 'skill';
  name: string;
  path?: string;
  description?: string;
  source?: string;
  isDir?: boolean;
  mimeType?: string;
  dataUrl?: string;
  size?: number;
}

export interface QueuedPromptItem {
  id: string;
  text: string;
  attachments: AttachmentPreview[];
  createdAt: number;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  createdAt: number;
  lastStepEndedAt?: number;
  text?: string;
  attachments?: AttachmentPreview[];
  checkpoint?: TurnCheckpoint;
  blocks?: TurnBlock[];
  streaming?: boolean;
  stopReason?: string;
  usage?: AcpPromptUsage;
  error?: string;
}

export interface FilePreviewTarget {
  path: string;
  line?: number;
  endLine?: number;
}

export interface ConversationRecord {
  id: string;
  acpSessionId?: string;
  title: string;
  projectPath: string;
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  starred?: boolean;
  archived?: boolean;
  model?: string;
  effort?: string;
  mode?: string;
  contextUsed?: number;
  contextSize?: number;
  lastUsage?: AcpPromptUsage;
  messages: ConversationMessage[];
  branches?: ConversationBranchRecord[];
  lastRollbackBanner?: RollbackBannerState | null;
  pendingLegacyContextPrefix?: string;
}

export interface BtwSessionState {
  key: string;
  acpSessionId?: string;
  projectPath: string;
  forkedFromMainTurns: number;
  forkedAt?: number;
  model?: string;
  effort?: string;
  configOptions?: AcpConfigOption[];
  modelOverridden?: boolean;
  legacyContextPending?: string;
  messages: ConversationMessage[];
  contextUsed?: number;
  contextSize?: number;
}

export type ThemeId =
  | 'dark'
  | 'catppuccin-mocha'
  | 'tokyo-night'
  | 'rose-pine'
  | 'vesper'
  | 'everforest'
  | 'light'
  | 'claude-warm'
  | 'flexoki-light'
  | 'catppuccin-latte';

export interface StudioPreferences {
  theme: ThemeId;
  conversationWidth: 'narrow' | 'standard' | 'wide';
  sidebarGrouping?: 'workspace' | 'time';
  uiFont: string;
  monoFont: string;
  fontSize: number;
  agyPath: string;
  appDataDir: string;
  defaultModel: string;
  defaultEffort: string;
  defaultMode: string;
  sandbox: boolean;
  dangerouslySkipPermissions?: boolean;
  notifications: boolean;
  keepInTray: boolean;
  autoApproveReadOnly: boolean;
}

export interface StudioState {
  projects: ProjectRecord[];
  conversations: ConversationRecord[];
  preferences: StudioPreferences;
  activeProjectId?: string;
  activeConversationId?: string;
}

export interface CliInfo {
  found: boolean;
  path: string;
  version: string;
  authDetected: boolean;
  settingsPath: string;
}

export interface McpServerEntry {
  name: string;
  type: string;
  status: 'enabled' | 'disabled' | string;
  commandOrUrl: string;
  raw?: Record<string, unknown>;
}

export interface PluginEntry {
  name: string;
  enabled: boolean;
  version: string;
  path: string;
  skills: string[];
}

export interface SkillEntry {
  name: string;
  description: string;
  source: 'global' | 'builtin' | 'agents' | 'workspace' | 'plugin';
  path: string;
  content: string;
}

export interface GitFileChange {
  path: string;
  status: string;
  staged: boolean;
  untracked: boolean;
}

export interface WorkspaceGitInfo {
  isRepo: boolean;
  branch: string;
  changes: GitFileChange[];
}

export interface WorkspaceFileItem {
  name: string;
  relPath: string;
  absPath: string;
  isDir: boolean;
}

export interface ArtifactItem {
  name: string;
  path: string;
  ext: string;
  size: number;
  updatedAt: string;
  source: 'brain' | 'workspace';
}

export interface LauncherStatus {
  appBundlePath: string;
  appBundleExists: boolean;
  installedAppExists: boolean;
  cliLauncherPath: string;
  cliInstalledPath: string;
  cliInstalled: boolean;
}

export interface AcpStatusSnapshot {
  state: AcpConnectionState;
  error?: string;
  initResult?: AcpInitializeResult;
  agyPath?: string;
  agyVersion?: string;
  sandbox?: boolean;
  dangerouslySkipPermissions?: boolean;
}

export interface AgyStudioApi {
  getBootstrap: () => Promise<{
    state: StudioState;
    cliInfo: CliInfo;
    acpStatus: AcpStatusSnapshot;
    launcherStatus: LauncherStatus;
    initialWorkspace?: string;
  }>;
  saveState: (state: StudioState) => Promise<void>;

  // CLI inspection & management
  getCliInfo: (customPath?: string) => Promise<CliInfo>;
  listCliModels: () => Promise<AcpModelItem[]>;
  listMcpServers: () => Promise<McpServerEntry[]>;
  addMcpServer: (input: {
    name: string;
    transport: 'stdio' | 'http' | 'sse';
    commandOrUrl: string;
    args?: string[];
    env?: Record<string, string>;
  }) => Promise<{ ok: boolean; output: string }>;
  removeMcpServer: (name: string) => Promise<{ ok: boolean; output: string }>;
  toggleMcpServer: (name: string, enabled: boolean) => Promise<{ ok: boolean; output: string }>;

  listPlugins: () => Promise<PluginEntry[]>;
  togglePlugin: (name: string, enabled: boolean) => Promise<{ ok: boolean; output: string }>;
  installPlugin: (target: string) => Promise<{ ok: boolean; output: string }>;
  uninstallPlugin: (name: string) => Promise<{ ok: boolean; output: string }>;

  listSkills: (workspaceDir?: string) => Promise<SkillEntry[]>;
  readCliSettings: () => Promise<Record<string, unknown>>;
  writeCliSettings: (patch: Record<string, unknown>) => Promise<Record<string, unknown>>;

  // Workspace helpers
  pickFolder: () => Promise<string | null>;
  pickFiles: () => Promise<Array<{ path: string; name: string; size: number; mimeType: string; dataUrl?: string; isDir?: boolean }>>;
  getPathForFile: (file: File) => string;
  inspectDroppedPaths: (
    paths: string[]
  ) => Promise<Array<{ path: string; name: string; size: number; mimeType: string; dataUrl?: string; isDir: boolean; kind: 'image' | 'file' }>>;
  getGitInfo: (cwd: string) => Promise<WorkspaceGitInfo>;
  getGitDiff: (cwd: string, filePath: string) => Promise<{ oldText: string; newText: string; rawDiff: string }>;
  searchWorkspaceFiles: (cwd: string, query: string, limit?: number) => Promise<WorkspaceFileItem[]>;
  readFileContext: (absPath: string) => Promise<{ text: string; mimeType: string; truncated: boolean; isBinary?: boolean; isDir?: boolean }>;
  listArtifacts: (cwd: string, sessionId?: string) => Promise<ArtifactItem[]>;
  readArtifactContent: (absPath: string) => Promise<string>;

  // System / Launcher actions
  revealInFinder: (targetPath: string) => Promise<void>;
  openPath: (targetPath: string) => Promise<string>;
  openExternalUrl: (url: string) => Promise<void>;
  openInExternalTerminal: (cwd: string, conversationId?: string) => Promise<{ ok: boolean; error?: string }>;
  installLauncher: () => Promise<{ ok: boolean; message: string; status: LauncherStatus }>;
  getLauncherStatus: () => Promise<LauncherStatus>;
  setWindowTitle: (title: string) => Promise<void>;

  // ACP session engine
  acpConnect: (opts?: {
    agyPath?: string;
    appDataDir?: string;
    sandbox?: boolean;
    dangerouslySkipPermissions?: boolean;
  }) => Promise<AcpStatusSnapshot>;
  acpRestart: (opts?: {
    agyPath?: string;
    appDataDir?: string;
    sandbox?: boolean;
    dangerouslySkipPermissions?: boolean;
  }) => Promise<AcpStatusSnapshot>;
  acpListSessions: (cwd?: string) => Promise<AcpSessionListItem[]>;
  acpNewSession: (cwd: string, additionalDirs?: string[]) => Promise<AcpSessionNewResult>;
  acpLoadOrResumeSession: (sessionId: string, cwd: string) => Promise<AcpSessionNewResult>;
  acpForkSession: (sessionId: string, cwd: string) => Promise<AcpSessionNewResult>;
  acpCloseSession: (sessionId: string) => Promise<void>;
  acpSendPrompt: (sessionId: string, prompt: AcpPromptBlock[]) => Promise<AcpPromptResult>;
  acpCancelTurn: (sessionId: string) => Promise<void>;
  acpSetConfigOption: (sessionId: string, configId: string, value: string) => Promise<{ configOptions?: AcpConfigOption[] }>;
  acpSetMode: (sessionId: string, modeId: string) => Promise<void>;
  acpResolvePermission: (requestId: string, optionId: string | null) => Promise<void>;
  acpResolveElicitation: (requestId: string, response: AcpElicitationResponse) => Promise<void>;

  // Shadow Git workspace checkpoints
  checkpointCapture: (cwd: string, label?: string) => Promise<CheckpointCaptureResult | null>;
  checkpointDiff: (
    cwd: string,
    targetCommit: string,
    expectedBranch?: string,
    expectedHead?: string
  ) => Promise<CheckpointDiffResult>;
  checkpointFileDiff: (
    cwd: string,
    targetCommit: string,
    relPath: string
  ) => Promise<{ oldText: string; newText: string; rawDiff: string }>;
  checkpointRestore: (cwd: string, targetCommit: string) => Promise<CheckpointRestoreResult>;

  // PTY terminal
  ptyCreate: (opts: { cwd: string; cols?: number; rows?: number; command?: string[] }) => Promise<{ termId: string }>;
  ptyWrite: (termId: string, data: string) => Promise<void>;
  ptyResize: (termId: string, cols: number, rows: number) => Promise<void>;
  ptyKill: (termId: string) => Promise<void>;

  // Event subscriptions (return unsubscribe fn)
  onAcpStatus: (cb: (status: AcpStatusSnapshot) => void) => () => void;
  onAcpEvent: (cb: (event: AcpSessionUpdateEvent) => void) => () => void;
  onPermissionRequest: (cb: (req: AcpPermissionRequest) => void) => () => void;
  onElicitationRequest: (cb: (req: AcpElicitationRequest) => void) => () => void;
  onPtyData: (cb: (payload: { termId: string; data: string }) => void) => () => void;
  onPtyExit: (cb: (payload: { termId: string; code: number }) => void) => () => void;
  onOpenWorkspace: (cb: (workspacePath: string) => void) => () => void;
  onShortcutAction: (cb: (action: string) => void) => () => void;
}

export type {
  AcpConfigOption,
  AcpConnectionState,
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpInitializeResult,
  AcpModeItem,
  AcpModelItem,
  AcpPermissionRequest,
  AcpPromptBlock,
  AcpPromptResult,
  AcpSessionListItem,
  AcpSessionNewResult,
  AcpSessionUpdateEvent,
  AcpSlashCommand,
};
