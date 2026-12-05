import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { AgyStudioApi } from '../src/types/ipc';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: AgyStudioApi = {
  getBootstrap: () => ipcRenderer.invoke('studio:bootstrap'),
  saveState: (state) => ipcRenderer.invoke('studio:save-state', state),

  getCliInfo: (customPath) => ipcRenderer.invoke('cli:info', customPath),
  listCliModels: () => ipcRenderer.invoke('cli:models'),
  listMcpServers: () => ipcRenderer.invoke('cli:mcp-list'),
  addMcpServer: (input) => ipcRenderer.invoke('cli:mcp-add', input),
  removeMcpServer: (name) => ipcRenderer.invoke('cli:mcp-remove', name),
  toggleMcpServer: (name, enabled) => ipcRenderer.invoke('cli:mcp-toggle', name, enabled),

  listPlugins: () => ipcRenderer.invoke('cli:plugin-list'),
  togglePlugin: (name, enabled) => ipcRenderer.invoke('cli:plugin-toggle', name, enabled),
  installPlugin: (target) => ipcRenderer.invoke('cli:plugin-install', target),
  uninstallPlugin: (name) => ipcRenderer.invoke('cli:plugin-uninstall', name),

  listSkills: (workspaceDir) => ipcRenderer.invoke('cli:skills-list', workspaceDir),
  readCliSettings: () => ipcRenderer.invoke('cli:settings-read'),
  writeCliSettings: (patch) => ipcRenderer.invoke('cli:settings-write', patch),

  pickFolder: () => ipcRenderer.invoke('dialog:pick-folder'),
  pickFiles: () => ipcRenderer.invoke('dialog:pick-files'),
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  inspectDroppedPaths: (paths: string[]) => ipcRenderer.invoke('workspace:inspect-paths', paths),
  getGitInfo: (cwd) => ipcRenderer.invoke('workspace:git-info', cwd),
  getGitDiff: (cwd, filePath) => ipcRenderer.invoke('workspace:git-diff', cwd, filePath),
  searchWorkspaceFiles: (cwd, query, limit) =>
    ipcRenderer.invoke('workspace:search-files', cwd, query, limit),
  readFileContext: (absPath) => ipcRenderer.invoke('workspace:read-file', absPath),
  listArtifacts: (cwd, sessionId) => ipcRenderer.invoke('workspace:list-artifacts', cwd, sessionId),
  readArtifactContent: (absPath) => ipcRenderer.invoke('workspace:read-artifact', absPath),

  revealInFinder: (targetPath) => ipcRenderer.invoke('system:reveal-in-finder', targetPath),
  openPath: (targetPath) => ipcRenderer.invoke('system:open-path', targetPath),
  openExternalUrl: (url) => ipcRenderer.invoke('system:open-external', url),
  openInExternalTerminal: (cwd, conversationId) =>
    ipcRenderer.invoke('system:open-terminal', cwd, conversationId),
  installLauncher: () => ipcRenderer.invoke('system:install-launcher'),
  getLauncherStatus: () => ipcRenderer.invoke('system:launcher-status'),
  setWindowTitle: (title) => ipcRenderer.invoke('system:set-title', title),

  acpConnect: (opts) => ipcRenderer.invoke('acp:connect', opts),
  acpRestart: (opts) => ipcRenderer.invoke('acp:restart', opts),
  acpListSessions: (cwd) => ipcRenderer.invoke('acp:list-sessions', cwd),
  acpNewSession: (cwd, additionalDirs) => ipcRenderer.invoke('acp:new-session', cwd, additionalDirs),
  acpLoadOrResumeSession: (sessionId, cwd) =>
    ipcRenderer.invoke('acp:load-or-resume', sessionId, cwd),
  acpForkSession: (sessionId, cwd) => ipcRenderer.invoke('acp:fork-session', sessionId, cwd),
  acpCloseSession: (sessionId) => ipcRenderer.invoke('acp:close-session', sessionId),
  acpSendPrompt: (sessionId, prompt) => ipcRenderer.invoke('acp:send-prompt', sessionId, prompt),
  acpCancelTurn: (sessionId) => ipcRenderer.invoke('acp:cancel-turn', sessionId),
  acpSetConfigOption: (sessionId, configId, value) =>
    ipcRenderer.invoke('acp:set-config-option', sessionId, configId, value),
  acpSetMode: (sessionId, modeId) => ipcRenderer.invoke('acp:set-mode', sessionId, modeId),
  acpResolvePermission: (requestId, optionId) =>
    ipcRenderer.invoke('acp:resolve-permission', requestId, optionId),
  acpResolveElicitation: (requestId, response) =>
    ipcRenderer.invoke('acp:resolve-elicitation', requestId, response),

  checkpointCapture: (cwd, label) => ipcRenderer.invoke('checkpoint:capture', cwd, label),
  checkpointDiff: (cwd, targetCommit, expectedBranch, expectedHead) =>
    ipcRenderer.invoke('checkpoint:diff', cwd, targetCommit, expectedBranch, expectedHead),
  checkpointFileDiff: (cwd, targetCommit, relPath) =>
    ipcRenderer.invoke('checkpoint:file-diff', cwd, targetCommit, relPath),
  checkpointRestore: (cwd, targetCommit) =>
    ipcRenderer.invoke('checkpoint:restore', cwd, targetCommit),

  ptyCreate: (opts) => ipcRenderer.invoke('pty:create', opts),
  ptyWrite: (termId, data) => ipcRenderer.invoke('pty:write', termId, data),
  ptyResize: (termId, cols, rows) => ipcRenderer.invoke('pty:resize', termId, cols, rows),
  ptyKill: (termId) => ipcRenderer.invoke('pty:kill', termId),

  onAcpStatus: (cb) => subscribe('acp:status', cb),
  onAcpEvent: (cb) => subscribe('acp:event', cb),
  onPermissionRequest: (cb) => subscribe('acp:permission-request', cb),
  onElicitationRequest: (cb) => subscribe('acp:elicitation-request', cb),
  onPtyData: (cb) => subscribe('pty:data', cb),
  onPtyExit: (cb) => subscribe('pty:exit', cb),
  onOpenWorkspace: (cb) => subscribe('studio:open-workspace', cb),
  onShortcutAction: (cb) => subscribe('studio:shortcut', cb),
};

contextBridge.exposeInMainWorld('agyStudio', api);
