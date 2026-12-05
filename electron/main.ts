import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AcpElicitationRequest,
  AcpElicitationResponse,
  AcpPermissionRequest,
  AcpPromptBlock,
  AcpSessionUpdateEvent,
} from '../src/types/acp';
import type { AcpStatusSnapshot, StudioState } from '../src/types/ipc';
import { AcpClient } from './acp-client';
import {
  captureCheckpoint,
  diffCheckpointToWorktree,
  getCheckpointFileDiff,
  restoreCheckpoint,
} from './checkpoint-manager';
import {
  addMcpServer,
  getCliInfo,
  getGitFileDiff,
  getLauncherPaths,
  getWorkspaceGitInfo,
  inspectDroppedPaths,
  installLaunchers,
  listArtifacts,
  listCliModels,
  listMcpServers,
  listPlugins,
  listSkills,
  openInExternalTerminal,
  readCliSettings,
  readFileForContext,
  removeMcpServer,
  resolveAgyBinary,
  searchWorkspaceFiles,
  toggleMcpServer,
  togglePlugin,
  installPlugin,
  uninstallPlugin,
  writeCliSettings,
} from './cli-services';
import { PtyManager } from './pty-manager';
import { loadStudioState, saveStudioState } from './store';

const APP_ROOT = path.resolve(__dirname, '..');
const DEFAULT_WORKSPACE = app.isPackaged ? os.homedir() : APP_ROOT;
const IS_SMOKE_TEST = process.argv.includes('--smoke-test');

function resolveCwd(cwd?: string): string {
  return cwd && cwd.trim() ? cwd : DEFAULT_WORKSPACE;
}

function extractWorkspaceArg(argv: string[]): string | undefined {
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg || arg.startsWith('-')) continue;
    if (arg.endsWith('main.cjs') || arg.endsWith('.js') || arg.endsWith('Electron')) continue;
    const resolved = path.resolve(arg);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return resolved;
    }
  }
  return undefined;
}

const initialWorkspaceArg = extractWorkspaceArg(process.argv);

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

const acp = new AcpClient();
const ptyManager = new PtyManager();
let studioState: StudioState = loadStudioState(initialWorkspaceArg || DEFAULT_WORKSPACE);

const gotLock = IS_SMOKE_TEST ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const ws = extractWorkspaceArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      if (ws) {
        mainWindow.webContents.send('studio:open-workspace', ws);
      }
    }
  });
}

function getAssetPath(name: string): string {
  return path.join(APP_ROOT, 'assets', name);
}

function sendShortcut(action: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send('studio:shortcut', action);
  }
}

function buildApplicationMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              {
                label: 'Settings…',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendShortcut('settings'),
              },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              {
                label: 'Quit Antigravity CLI Studio',
                accelerator: 'CmdOrCtrl+Q',
                click: () => {
                  isQuitting = true;
                  app.quit();
                },
              },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Conversation',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendShortcut('new-chat'),
        },
        {
          label: 'Quick Launcher…',
          accelerator: 'CmdOrCtrl+K',
          click: () => sendShortcut('command-palette'),
        },
        {
          label: 'Open Workspace Folder…',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendShortcut('open-folder'),
        },
        { type: 'separator' },
        {
          label: 'Launch agy in Terminal.app',
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => sendShortcut('external-terminal'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Toggle Left Sidebar',
          accelerator: 'CmdOrCtrl+B',
          click: () => sendShortcut('toggle-sidebar'),
        },
        {
          label: 'Toggle Auxiliary Pane',
          accelerator: 'CmdOrCtrl+J',
          click: () => sendShortcut('toggle-aux'),
        },
        {
          label: 'Toggle Side Chat (/btw)',
          accelerator: 'CmdOrCtrl+Shift+B',
          click: () => sendShortcut('toggle-btw'),
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Reset Font Size',
          accelerator: 'CmdOrCtrl+0',
          click: () => sendShortcut('font-reset'),
        },
        {
          label: 'Increase Font Size',
          accelerator: 'CmdOrCtrl+=',
          click: () => sendShortcut('font-increase'),
        },
        {
          label: 'Decrease Font Size',
          accelerator: 'CmdOrCtrl+-',
          click: () => sendShortcut('font-decrease'),
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function updateTrayMenu(): void {
  if (!tray) return;
  const recentProjects = studioState.projects.slice(0, 6);
  const menu = Menu.buildFromTemplate([
    {
      label: 'Show Antigravity CLI Studio',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'New Conversation (⌘N)',
      click: () => sendShortcut('new-chat'),
    },
    {
      label: 'Quick Launcher (⌘K)',
      click: () => sendShortcut('command-palette'),
    },
    { type: 'separator' },
    {
      label: 'Recent Workspaces',
      submenu:
        recentProjects.length > 0
          ? recentProjects.map((p) => ({
              label: p.name,
              sublabel: p.path,
              click: () => {
                if (mainWindow) {
                  mainWindow.show();
                  mainWindow.focus();
                  mainWindow.webContents.send('studio:open-workspace', p.path);
                }
              },
            }))
          : [{ label: 'No workspaces yet', enabled: false }],
    },
    {
      label: 'Open agy CLI in Terminal.app',
      click: () => {
        const active =
          studioState.projects.find((p) => p.id === studioState.activeProjectId)?.path ||
          DEFAULT_WORKSPACE;
        void openInExternalTerminal(active, undefined, studioState.preferences.agyPath);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  if (IS_SMOKE_TEST) return;
  const trayPath = getAssetPath('trayTemplate.png');
  if (!fs.existsSync(trayPath)) return;
  const img = nativeImage.createFromPath(trayPath);
  img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Antigravity CLI Studio');
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
  updateTrayMenu();
}

function resolveThemeWindowBg(theme?: string): string {
  switch (theme) {
    case 'light':
      return '#ffffff';
    case 'claude-warm':
      return '#faf9f5';
    case 'flexoki-light':
      return '#fffcf0';
    case 'catppuccin-latte':
      return '#eff1f5';
    case 'catppuccin-mocha':
      return '#1e1e2e';
    case 'tokyo-night':
      return '#1a1b26';
    case 'rose-pine':
      return '#191724';
    case 'vesper':
      return '#101010';
    case 'everforest':
      return '#272e33';
    default:
      return '#09090b';
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    show: !IS_SMOKE_TEST,
    title: 'Antigravity CLI Studio',
    icon: getAssetPath('icon-1024.png'),
    backgroundColor: resolveThemeWindowBg(studioState.preferences.theme),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 14, y: 12 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.on('close', (e) => {
    if (!isQuitting && !IS_SMOKE_TEST && process.platform === 'darwin' && studioState.preferences.keepInTray) {
      e.preventDefault();
      win.hide();
    }
  });

  // Prevent Electron from navigating the BrowserWindow when files are dragged/dropped outside drop targets
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(APP_ROOT, 'dist', 'index.html'));
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle('studio:bootstrap', async () => {
    const cliInfo = await getCliInfo(studioState.preferences.agyPath);
    if (acp.getStatus().state === 'disconnected' && cliInfo.found && !IS_SMOKE_TEST) {
      void acp.connect({
        agyPath: studioState.preferences.agyPath,
        appDataDir: studioState.preferences.appDataDir,
        sandbox: studioState.preferences.sandbox,
        dangerouslySkipPermissions: Boolean(
          studioState.preferences.dangerouslySkipPermissions ||
            studioState.preferences.defaultMode === 'turbo'
        ),
      });
    }
    return {
      state: studioState,
      cliInfo,
      acpStatus: acp.getStatus(),
      launcherStatus: getLauncherPaths(APP_ROOT),
      initialWorkspace: initialWorkspaceArg,
    };
  });

  ipcMain.handle('studio:save-state', (_e, nextState: StudioState) => {
    studioState = nextState;
    saveStudioState(nextState);
    updateTrayMenu();
  });

  ipcMain.handle('cli:info', (_e, customPath?: string) =>
    getCliInfo(customPath ?? studioState.preferences.agyPath)
  );
  ipcMain.handle('cli:models', () => listCliModels(studioState.preferences.agyPath));
  ipcMain.handle('cli:mcp-list', () => listMcpServers(studioState.preferences.agyPath));
  ipcMain.handle('cli:mcp-add', (_e, input) => addMcpServer(input, studioState.preferences.agyPath));
  ipcMain.handle('cli:mcp-remove', (_e, name: string) =>
    removeMcpServer(name, studioState.preferences.agyPath)
  );
  ipcMain.handle('cli:mcp-toggle', (_e, name: string, enabled: boolean) =>
    toggleMcpServer(name, enabled, studioState.preferences.agyPath)
  );

  ipcMain.handle('cli:plugin-list', () => listPlugins(studioState.preferences.agyPath));
  ipcMain.handle('cli:plugin-toggle', (_e, name: string, enabled: boolean) =>
    togglePlugin(name, enabled, studioState.preferences.agyPath)
  );
  ipcMain.handle('cli:plugin-install', (_e, target: string) =>
    installPlugin(target, studioState.preferences.agyPath)
  );
  ipcMain.handle('cli:plugin-uninstall', (_e, name: string) =>
    uninstallPlugin(name, studioState.preferences.agyPath)
  );

  ipcMain.handle('cli:skills-list', (_e, workspaceDir?: string) => listSkills(workspaceDir));
  ipcMain.handle('cli:settings-read', () => readCliSettings());
  ipcMain.handle('cli:settings-write', (_e, patch: Record<string, unknown>) =>
    writeCliSettings(patch)
  );

  ipcMain.handle('dialog:pick-folder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Workspace Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('dialog:pick-files', async () => {
    if (!mainWindow) return [];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Attach Files or Images',
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const imgExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
    const mimeImg: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };
    return res.filePaths.map((p) => {
      const ext = path.extname(p).toLowerCase();
      const stat = fs.statSync(p);
      let dataUrl: string | undefined;
      if (imgExts.has(ext) && stat.size <= 8 * 1024 * 1024) {
        const b64 = fs.readFileSync(p).toString('base64');
        dataUrl = `data:${mimeImg[ext]};base64,${b64}`;
      }
      return {
        path: p,
        name: path.basename(p),
        size: stat.size,
        mimeType: mimeImg[ext] || 'text/plain',
        dataUrl,
      };
    });
  });

  ipcMain.handle('workspace:inspect-paths', (_e, paths: string[]) => inspectDroppedPaths(paths));
  ipcMain.handle('workspace:git-info', (_e, cwd: string) => getWorkspaceGitInfo(cwd));
  ipcMain.handle('workspace:git-diff', (_e, cwd: string, filePath: string) =>
    getGitFileDiff(cwd, filePath)
  );
  ipcMain.handle('workspace:search-files', (_e, cwd: string, query: string, limit?: number) =>
    searchWorkspaceFiles(cwd, query, limit)
  );
  ipcMain.handle('workspace:read-file', (_e, absPath: string) => readFileForContext(absPath));
  ipcMain.handle('workspace:list-artifacts', (_e, cwd: string, sessionId?: string) =>
    listArtifacts(cwd, sessionId)
  );
  ipcMain.handle('workspace:read-artifact', (_e, absPath: string) =>
    fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf8') : ''
  );

  ipcMain.handle('system:reveal-in-finder', (_e, targetPath: string) => {
    shell.showItemInFolder(targetPath);
  });
  ipcMain.handle('system:open-path', (_e, targetPath: string) => shell.openPath(targetPath));
  ipcMain.handle('system:open-external', (_e, url: string) => shell.openExternal(url));
  ipcMain.handle('system:open-terminal', (_e, cwd: string, conversationId?: string) =>
    openInExternalTerminal(resolveCwd(cwd), conversationId, studioState.preferences.agyPath)
  );
  ipcMain.handle('system:install-launcher', () => installLaunchers(APP_ROOT));
  ipcMain.handle('system:launcher-status', () => getLauncherPaths(APP_ROOT));
  ipcMain.handle('system:set-title', (_e, title: string) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(title);
    }
  });

  // ACP
  ipcMain.handle('acp:connect', (_e, opts) => acp.connect(opts || {}));
  ipcMain.handle('acp:restart', (_e, opts) => acp.restart(opts || {}));
  ipcMain.handle('acp:list-sessions', (_e, cwd?: string) => acp.listSessions(cwd));
  ipcMain.handle('acp:new-session', (_e, cwd: string, additionalDirs?: string[]) =>
    acp.newSession(resolveCwd(cwd), additionalDirs)
  );
  ipcMain.handle('acp:load-or-resume', (_e, sessionId: string, cwd: string) =>
    acp.loadOrResumeSession(sessionId, resolveCwd(cwd))
  );
  ipcMain.handle('acp:fork-session', (_e, sessionId: string, cwd: string) =>
    acp.forkSession(sessionId, resolveCwd(cwd))
  );
  ipcMain.handle('acp:close-session', (_e, sessionId: string) => acp.closeSession(sessionId));
  ipcMain.handle('acp:send-prompt', async (_e, sessionId: string, prompt: AcpPromptBlock[]) => {
    const res = await acp.sendPrompt(sessionId, prompt);
    if (
      studioState.preferences.notifications &&
      mainWindow &&
      !mainWindow.isFocused() &&
      Notification.isSupported()
    ) {
      new Notification({
        title: 'Antigravity CLI Studio',
        body: 'Agent 回答已完成',
      }).show();
    }
    return res;
  });
  ipcMain.handle('acp:cancel-turn', (_e, sessionId: string) => {
    acp.cancelTurn(sessionId);
  });
  ipcMain.handle('acp:set-config-option', (_e, sessionId: string, configId: string, value: string) =>
    acp.setConfigOption(sessionId, configId, value)
  );
  ipcMain.handle('acp:set-mode', (_e, sessionId: string, modeId: string) =>
    acp.setMode(sessionId, modeId)
  );
  ipcMain.handle('acp:resolve-permission', (_e, requestId: string, optionId: string | null) => {
    acp.resolvePermission(requestId, optionId);
  });
  ipcMain.handle(
    'acp:resolve-elicitation',
    (_e, requestId: string, response: AcpElicitationResponse) => {
      acp.resolveElicitation(requestId, response);
    }
  );

  // Shadow Git Workspace Checkpoints
  ipcMain.handle('checkpoint:capture', (_e, cwd: string, label?: string) =>
    captureCheckpoint(cwd, label)
  );
  ipcMain.handle(
    'checkpoint:diff',
    (_e, cwd: string, targetCommit: string, expectedBranch?: string, expectedHead?: string) =>
      diffCheckpointToWorktree(cwd, targetCommit, expectedBranch, expectedHead)
  );
  ipcMain.handle('checkpoint:file-diff', (_e, cwd: string, targetCommit: string, relPath: string) =>
    getCheckpointFileDiff(cwd, targetCommit, relPath)
  );
  ipcMain.handle('checkpoint:restore', (_e, cwd: string, targetCommit: string) =>
    restoreCheckpoint(cwd, targetCommit)
  );

  // PTY
  ipcMain.handle('pty:create', (_e, opts) => {
    if (opts.command && opts.command[0] === '__AGY__') {
      const bin = resolveAgyBinary(studioState.preferences.agyPath) || 'agy';
      opts.command = [bin, ...opts.command.slice(1)];
    }
    return ptyManager.create(opts);
  });
  ipcMain.handle('pty:write', (_e, termId: string, data: string) => ptyManager.write(termId, data));
  ipcMain.handle('pty:resize', (_e, termId: string, cols: number, rows: number) =>
    ptyManager.resize(termId, cols, rows)
  );
  ipcMain.handle('pty:kill', (_e, termId: string) => ptyManager.kill(termId));

  // Forward ACP & PTY events to renderer
  acp.on('status', (status: AcpStatusSnapshot) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:status', status);
    }
  });
  acp.on('sessionUpdate', (event: AcpSessionUpdateEvent) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:event', event);
    }
  });
  acp.on('permissionRequest', (req: AcpPermissionRequest) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:permission-request', req);
      if (studioState.preferences.notifications && !mainWindow.isFocused() && Notification.isSupported()) {
        new Notification({
          title: 'Antigravity CLI 需要审批',
          body: req.toolCall.title || '请求执行工具权限',
        }).show();
      }
    }
  });
  acp.on('elicitationRequest', (req: AcpElicitationRequest) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('acp:elicitation-request', req);
      if (studioState.preferences.notifications && !mainWindow.isFocused() && Notification.isSupported()) {
        new Notification({
          title: 'Antigravity 需要你的回答',
          body: req.message || '请回到对话中选择选项或回答问题',
        }).show();
      }
    }
  });

  ptyManager.on('data', (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pty:data', payload);
    }
  });
  ptyManager.on('exit', (payload) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pty:exit', payload);
    }
  });
}

app.whenReady().then(async () => {
  app.setName('Antigravity CLI Studio');
  if (!IS_SMOKE_TEST && process.platform === 'darwin' && app.dock) {
    const dockIcon = getAssetPath('icon-1024.png');
    if (fs.existsSync(dockIcon)) {
      app.dock.setIcon(nativeImage.createFromPath(dockIcon));
    }
  }
  buildApplicationMenu();
  registerIpcHandlers();
  createTray();
  mainWindow = createWindow();

  if (IS_SMOKE_TEST) {
    const errors: string[] = [];
    mainWindow.webContents.on('console-message', (_e, level, msg) => {
      if (level >= 3) errors.push(`console:${msg}`);
    });
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
      errors.push(`renderer-gone:${details.reason}`);
    });
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const probe = await mainWindow!.webContents.executeJavaScript(`
          (async () => {
            // Wait up to 4s for bootstrap (getCliInfo) to finish mounting ChatCanvas / LauncherHome
            let dropTarget = null;
            for (let i = 0; i < 40; i++) {
              dropTarget =
                document.querySelector('[data-slot="chat-canvas"]') ||
                document.querySelector('[data-slot="launcher-home"]') ||
                document.querySelector('[data-slot="prompt-input"]');
              if (dropTarget) break;
              await new Promise((r) => setTimeout(r, 100));
            }

            const hasBridge =
              typeof window.agyStudio === 'object' &&
              typeof window.agyStudio.acpConnect === 'function' &&
              typeof window.agyStudio.getPathForFile === 'function' &&
              typeof window.agyStudio.inspectDroppedPaths === 'function' &&
              typeof window.agyStudio.checkpointCapture === 'function' &&
              typeof window.agyStudio.checkpointDiff === 'function' &&
              typeof window.agyStudio.checkpointRestore === 'function' &&
              typeof window.agyStudio.acpResolveElicitation === 'function' &&
              typeof window.agyStudio.onElicitationRequest === 'function';

            // Verify real Electron 35 webUtils + inspectDroppedPaths + DOM drop into chat/composer
            const inspected = await window.agyStudio.inspectDroppedPaths([
              ${JSON.stringify(path.join(APP_ROOT, 'package.json'))},
              ${JSON.stringify(path.join(APP_ROOT, 'assets', 'icon-1024.png'))},
              ${JSON.stringify(APP_ROOT)},
            ]);

            const hasSidebarGroupingToggle = Boolean(
              document.querySelector('[data-slot="sidebar-grouping-toggle"]')
            );
            const hasTitleBarDecluttered =
              Boolean(document.querySelector('[data-slot="search-palette-btn"]')) &&
              Boolean(document.querySelector('[data-slot="btw-toggle-btn"]')) &&
              Boolean(document.querySelector('[data-slot="right-inspector-btn"]'));
            const hasSidebarThemeTrigger = Boolean(
              document.querySelector('[data-slot="theme-popover-trigger"]')
            );
            const hasComposerWorkspaceBar = Boolean(
              document.querySelector('[data-slot="composer-workspace-bar"]')
            );
            const btwToggleBtn = document.querySelector('[data-slot="btw-toggle-btn"]');
            const inspectorToggleBtn = document.querySelector('[data-slot="right-inspector-btn"]');
            let hasBtwSideChat = false;
            let hasCleanInspectorSwitch = false;
            if (btwToggleBtn) {
              btwToggleBtn.click();
              await new Promise((r) => setTimeout(r, 150));
              hasBtwSideChat = Boolean(
                document.querySelector('[data-slot="btw-side-chat"]') &&
                  document.querySelector('[data-slot="btw-input"]') &&
                  document.querySelector('[data-slot="btw-model-selector"]') &&
                  !document.querySelector('[data-slot="inspector-tab-bar"]')
              );
              if (inspectorToggleBtn) {
                inspectorToggleBtn.click();
                await new Promise((r) => setTimeout(r, 150));
                hasCleanInspectorSwitch = Boolean(
                  document.querySelector('[data-slot="inspector-tab-bar"]') &&
                    !document.querySelector('[data-slot="btw-side-chat"]')
                );
              }
            }

            let dropAttachedCount = 0;
            let dropAttachedNames = [];
            if (dropTarget) {
              const dt = new DataTransfer();
              dt.setData(
                'text/uri-list',
                'file://' + ${JSON.stringify(path.join(APP_ROOT, 'package.json'))} + '\\nfile://' + ${JSON.stringify(path.join(APP_ROOT, 'assets', 'icon-1024.png'))}
              );
              dropTarget.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
              dropTarget.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
              dropTarget.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
              await new Promise((r) => setTimeout(r, 250));
              const badges = Array.from(document.querySelectorAll('[data-slot="attachment-badge"]'));
              dropAttachedCount = badges.length;
              dropAttachedNames = badges.map((b) => (b.textContent || '').trim());
            }

            // Also test webUtils.getPathForFile with a synthetic File (must not throw)
            let getPathSafe = false;
            try {
              const res = window.agyStudio.getPathForFile(new File(['hi'], 'test.txt', { type: 'text/plain' }));
              getPathSafe = typeof res === 'string';
            } catch {
              getPathSafe = false;
            }

            return {
              hasBridge,
              getPathSafe,
              hasSidebarGroupingToggle,
              hasTitleBarDecluttered,
              hasSidebarThemeTrigger,
              hasComposerWorkspaceBar,
              hasBtwSideChat,
              hasCleanInspectorSwitch,
              inspectedCount: inspected.length,
              inspectedKinds: inspected.map((i) => i.name + ':' + (i.isDir ? 'dir' : i.kind)),
              dropAttachedCount,
              dropAttachedNames,
              rootHtmlLen: document.getElementById('root')?.innerHTML.length || 0,
              title: document.title,
            };
          })()
        `);
        if (
          !probe.hasBridge ||
          !probe.getPathSafe ||
          !probe.hasSidebarGroupingToggle ||
          !probe.hasTitleBarDecluttered ||
          !probe.hasSidebarThemeTrigger ||
          !probe.hasComposerWorkspaceBar ||
          !probe.hasBtwSideChat ||
          !probe.hasCleanInspectorSwitch ||
          probe.inspectedCount < 3 ||
          probe.dropAttachedCount < 2 ||
          probe.rootHtmlLen < 50 ||
          errors.length > 0
        ) {
          console.error('ELECTRON_SMOKE_FAIL', JSON.stringify({ probe, errors }));
          process.exitCode = 1;
        } else {
          console.log('ELECTRON_SMOKE_OK', JSON.stringify(probe));
        }
      } catch (err) {
        console.error('ELECTRON_SMOKE_ERR', err);
        process.exitCode = 1;
      } finally {
        isQuitting = true;
        ptyManager.killAll();
        await acp.disconnect();
        app.quit();
      }
    });
  }
});

app.on('activate', () => {
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  } else {
    mainWindow = createWindow();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  ptyManager.killAll();
  void acp.disconnect();
});
