import React, { useEffect, useState } from 'react';
import {
  Blocks,
  Check,
  FolderOpen,
  FolderPlus,
  Home,
  MessageSquare,
  MessageSquareDashed,
  MessageSquarePlus,
  Server,
  Settings,
  Sparkles,
  TerminalSquare,
  Zap,
} from 'lucide-react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { getThemePreset, THEME_PRESETS } from '@/lib/themes';
import { normalizeModelCatalog, splitCompoundModelId } from '@/lib/models';
import { useStudio } from '@/store/StudioContext';

export const CommandPalette: React.FC = () => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    state,
    activeProject,
    activeConversation,
    availableModels,
    mainView,
    setMainView,
    addProjectFolder,
    selectProject,
    createConversation,
    selectConversation,
    sendMessage,
    setConfigOption,
    openBtwSideChat,
    toggleBtwSideChat,
    updatePreferences,
    setTurboMode,
    launchTerminalWithCommand,
  } = useStudio();

  const [query, setQuery] = useState('');

  useEffect(() => {
    if (commandPaletteOpen) {
      setQuery('');
    }
  }, [commandPaletteOpen]);

  const trimmed = query.trim();

  return (
    <CommandDialog
      open={commandPaletteOpen}
      onOpenChange={setCommandPaletteOpen}
      title="Quick Launcher"
      description="Search workspaces, conversations, commands, or start a new prompt."
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="搜索项目、会话、命令，或直接输入提示词按 Enter 执行…"
      />
      <CommandList>
        <CommandEmpty>未找到匹配的命令、工作区或会话。</CommandEmpty>

        {trimmed && (
          <>
            <CommandGroup heading="立即执行">
              <CommandItem
                value={`quick-run ${trimmed}`}
                onSelect={() => {
                  setCommandPaletteOpen(false);
                  void createConversation(activeProject?.path).then((created) => {
                    if (created) {
                      void sendMessage(trimmed, [], { targetConversation: created });
                    }
                  });
                }}
              >
                <Sparkles className="text-brand" />
                <span className="truncate">
                  在 {activeProject?.name || '当前工作区'} 中运行: “{trimmed}”
                </span>
                <CommandShortcut>新建对话并发送</CommandShortcut>
              </CommandItem>
              <CommandItem
                value={`quick-btw ${trimmed}`}
                onSelect={() => {
                  setCommandPaletteOpen(false);
                  openBtwSideChat(trimmed);
                }}
              >
                <MessageSquareDashed className="text-brand" />
                <span className="truncate">在侧边聊 (/btw) 中快速提问: “{trimmed}”</span>
                <CommandShortcut>不污染主对话</CommandShortcut>
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
          </>
        )}

        <CommandGroup heading="快捷操作">
          <CommandItem
            value="新建对话 New Conversation"
            onSelect={() => {
              setCommandPaletteOpen(false);
              void createConversation();
            }}
          >
            <MessageSquarePlus />
            <span>新建对话 (New Conversation)</span>
            <CommandShortcut>⌘N</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="侧边聊天 Side Chat BTW /btw"
            onSelect={() => {
              setCommandPaletteOpen(false);
              toggleBtwSideChat();
            }}
          >
            <MessageSquareDashed className="text-brand" />
            <span>打开 / 切换侧边聊天 (/btw · 不污染主对话)</span>
            <CommandShortcut>⌘⇧B</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="返回启动主页 Launcher Home"
            onSelect={() => {
              setCommandPaletteOpen(false);
              setMainView('launcher');
            }}
          >
            <Home />
            <span>返回启动主页 (Launcher Home)</span>
          </CommandItem>
          <CommandItem
            value="添加工作区文件夹 Open Workspace Folder"
            onSelect={() => {
              setCommandPaletteOpen(false);
              void addProjectFolder();
            }}
          >
            <FolderPlus />
            <span>添加工作区文件夹…</span>
            <CommandShortcut>⌘O</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="在内置终端启动 agy TUI"
            onSelect={() => {
              setCommandPaletteOpen(false);
              launchTerminalWithCommand(['__AGY__']);
            }}
          >
            <TerminalSquare />
            <span>在内置终端启动 agy TUI</span>
          </CommandItem>
          <CommandItem
            value="在 macOS Terminal.app 启动 agy"
            onSelect={() => {
              setCommandPaletteOpen(false);
              void window.agyStudio.openInExternalTerminal(activeProject?.path || '');
            }}
          >
            <TerminalSquare />
            <span>在 macOS Terminal.app 启动 agy</span>
            <CommandShortcut>⌘⇧T</CommandShortcut>
          </CommandItem>
          <CommandItem
            value="切换极速免审批模式 Turbo dangerously-skip-permissions"
            onSelect={() => {
              const next = !state.preferences.dangerouslySkipPermissions;
              setCommandPaletteOpen(false);
              void setTurboMode(next);
            }}
          >
            <Zap className="text-amber-500" />
            <span>
              {state.preferences.dangerouslySkipPermissions
                ? '关闭极速免审批模式 (恢复正常审批)'
                : '开启极速免审批模式 (Turbo · --dangerously-skip-permissions)'}
            </span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="切换模型">
          {normalizeModelCatalog(availableModels).map((m) => {
            const cur =
              mainView === 'launcher' || !activeConversation
                ? splitCompoundModelId(state.preferences.defaultModel).model
                : splitCompoundModelId(activeConversation.model).model;
            const active = cur === m.id;
            return (
              <CommandItem
                key={`model-${m.id}`}
                value={`model 切换模型 ${m.name} ${m.id}`}
                onSelect={() => {
                  setCommandPaletteOpen(false);
                  void setConfigOption('model', m.id);
                }}
              >
                <Sparkles className="text-brand" />
                <span>切换模型：{m.name}</span>
                <CommandShortcut className="flex items-center gap-1.5">
                  <span className="font-mono">{m.id}</span>
                  {active && <Check className="text-brand size-3" />}
                </CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="主题外观 (Themes)">
          {THEME_PRESETS.map((preset) => {
            const active = getThemePreset(state.preferences.theme).id === preset.id;
            return (
              <CommandItem
                key={preset.id}
                value={`theme 主题 切换外观 ${preset.id} ${preset.name} ${preset.enName} ${preset.mode} ${preset.tag}`}
                onSelect={() => {
                  updatePreferences({ theme: preset.id });
                  setCommandPaletteOpen(false);
                }}
              >
                <span
                  className="size-3 shrink-0 rounded-full ring-1 ring-black/20 dark:ring-white/25"
                  style={{ backgroundColor: preset.swatches[3] }}
                />
                <span>
                  {preset.name} ({preset.enName})
                </span>
                <CommandShortcut className="flex items-center gap-1.5">
                  <span>{preset.mode === 'dark' ? '暗色' : '亮色'}</span>
                  {active && <Check className="text-brand size-3" />}
                </CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="导航">
          <CommandItem
            value="MCP Servers 管理"
            onSelect={() => {
              setCommandPaletteOpen(false);
              setMainView('mcp');
            }}
          >
            <Server />
            <span>打开 MCP Servers 管理</span>
          </CommandItem>
          <CommandItem
            value="Plugins 插件管理"
            onSelect={() => {
              setCommandPaletteOpen(false);
              setMainView('plugins');
            }}
          >
            <Blocks />
            <span>打开 Plugins 插件管理</span>
          </CommandItem>
          <CommandItem
            value="Skills 技能库"
            onSelect={() => {
              setCommandPaletteOpen(false);
              setMainView('skills');
            }}
          >
            <Sparkles />
            <span>打开 Skills 技能库</span>
          </CommandItem>
          <CommandItem
            value="Settings 设置与启动器安装"
            onSelect={() => {
              setCommandPaletteOpen(false);
              setMainView('settings');
            }}
          >
            <Settings />
            <span>打开设置与系统启动器安装</span>
            <CommandShortcut>⌘,</CommandShortcut>
          </CommandItem>
        </CommandGroup>

        {state.projects.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="工作区">
              {state.projects.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`workspace ${p.name} ${p.path}`}
                  onSelect={() => {
                    setCommandPaletteOpen(false);
                    selectProject(p.id, true);
                  }}
                >
                  <FolderOpen className="text-brand" />
                  <span>{p.name}</span>
                  <CommandShortcut className="max-w-[200px] truncate">{p.path}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {state.conversations.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="最近会话">
              {state.conversations.slice(0, 12).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`conversation ${c.title} ${c.projectPath}`}
                  onSelect={() => {
                    setCommandPaletteOpen(false);
                    void selectConversation(c.id);
                  }}
                >
                  <MessageSquare />
                  <span className="truncate">{c.title}</span>
                  <CommandShortcut>{c.projectPath.split('/').pop()}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
};
