import React, { useMemo, useState } from 'react';
import {
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  GitFork,
  Home,
  MessageSquare,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  Server,
  Settings,
  Sparkles,
  Star,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { AntigravityLogo } from '@/components/AntigravityLogo';
import { AppearancePopover } from '@/components/AppearancePopover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { getAcpSessionId, useStudio } from '@/store/StudioContext';
import type { ConversationRecord } from '@/types/ipc';

interface WorkspaceGroup {
  key: string;
  projectId?: string;
  path: string;
  name: string;
  isRegistered: boolean;
  conversations: ConversationRecord[];
}

export const Sidebar: React.FC = () => {
  const {
    state,
    cliInfo,
    acpStatus,
    activeProject,
    activeConversation,
    pendingPermissions,
    pendingElicitations,
    mainView,
    setMainView,
    addProjectFolder,
    selectProject,
    removeProject,
    createConversation,
    pickFolderAndCreateConversation,
    selectConversation,
    updateConversationMeta,
    updatePreferences,
    deleteConversation,
    forkConversation,
  } = useStudio();

  const [width, setWidth] = useState(276);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedWorkspaces, setCollapsedWorkspaces] = useState<Record<string, boolean>>({});

  const groupingMode = state.preferences.sidebarGrouping || 'workspace';

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      setWidth(Math.max(220, Math.min(420, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleWorkspaceOpen = (wsPath: string) => {
    setCollapsedWorkspaces((prev) => ({ ...prev, [wsPath]: !prev[wsPath] }));
  };

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.conversations
      .filter((c) => !c.archived)
      .filter((c) => {
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          c.projectPath.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [state.conversations, searchQuery]);

  const { pinnedConvs, todayConvs, earlierConvs } = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const pinned: ConversationRecord[] = [];
    const today: ConversationRecord[] = [];
    const earlier: ConversationRecord[] = [];
    for (const c of filteredConversations) {
      if (c.pinned) pinned.push(c);
      else if (new Date(c.updatedAt) >= startOfToday) today.push(c);
      else earlier.push(c);
    }
    return { pinnedConvs: pinned, todayConvs: today, earlierConvs: earlier };
  }, [filteredConversations]);

  // Option C: Group conversations by Workspace (registered projects + any orphan historical path)
  const workspaceGroups = useMemo<WorkspaceGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const byPath = new Map<string, WorkspaceGroup>();

    for (const proj of state.projects) {
      byPath.set(proj.path, {
        key: proj.path,
        projectId: proj.id,
        path: proj.path,
        name: proj.name,
        isRegistered: true,
        conversations: [],
      });
    }

    for (const conv of filteredConversations) {
      let grp = byPath.get(conv.projectPath);
      if (!grp) {
        const name = conv.projectPath.split('/').filter(Boolean).pop() || conv.projectPath;
        grp = {
          key: conv.projectPath,
          path: conv.projectPath,
          name,
          isRegistered: false,
          conversations: [],
        };
        byPath.set(conv.projectPath, grp);
      }
      grp.conversations.push(conv);
    }

    const groups = Array.from(byPath.values());
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.conversations.length > 0 ||
        g.name.toLowerCase().includes(q) ||
        g.path.toLowerCase().includes(q)
    );
  }, [state.projects, filteredConversations, searchQuery]);

  const renderConvItem = (conv: ConversationRecord, options?: { showWorkspaceTag?: boolean }) => {
    const isActive = mainView === 'chat' && activeConversation?.id === conv.id;
    const isStreaming = conv.messages.some((m) => m.role === 'assistant' && m.streaming);
    const convAcpId = getAcpSessionId(conv);
    const hasPerm = pendingPermissions.some((p) => p.sessionId === convAcpId);
    const hasElic = pendingElicitations.some((e) => e.sessionId === convAcpId);
    const projName = conv.projectPath.split('/').filter(Boolean).pop() || conv.projectPath;

    return (
      <div
        key={conv.id}
        className={cn(
          'group relative flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.8125rem] transition-colors',
          isActive
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground'
        )}
      >
        <button
          type="button"
          onClick={() => void selectConversation(conv.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
        >
          <div className="mt-0.5 shrink-0">
            {hasPerm || hasElic ? (
              <span className="block size-2 animate-pulse rounded-full bg-amber-400" />
            ) : isStreaming ? (
              <span className="bg-brand block size-2 animate-pulse rounded-full" />
            ) : (
              <MessageSquare className="size-3.5 opacity-60" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              {conv.pinned && <Pin className="size-2.5 shrink-0 opacity-60" />}
              <span className={cn('truncate', isActive ? 'font-semibold' : 'font-medium')}>
                {conv.title}
              </span>
              {conv.starred && <Star className="size-2.5 shrink-0 fill-amber-400 text-amber-400" />}
            </div>
            {options?.showWorkspaceTag && (
              <div className="text-muted-foreground mt-0.5 truncate font-mono text-[0.6875rem]">
                {projName}
              </div>
            )}
          </div>
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={cn(
                'pointer-events-none absolute top-1/2 right-1 size-6 -translate-y-1/2 rounded-md opacity-0 transition-opacity duration-150',
                'group-hover:pointer-events-auto group-hover:opacity-100',
                'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
                'data-[state=open]:pointer-events-auto data-[state=open]:opacity-100',
                isActive ? 'bg-sidebar-accent/95' : 'bg-sidebar-accent/90'
              )}
            >
              <MoreHorizontal className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem
              onClick={() => updateConversationMeta(conv.id, { pinned: !conv.pinned })}
            >
              <Pin />
              {conv.pinned ? '取消置顶' : '置顶会话'}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => updateConversationMeta(conv.id, { starred: !conv.starred })}
            >
              <Star />
              {conv.starred ? '取消星标' : '星标收藏'}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void forkConversation(conv.id)}>
              <GitFork />
              分叉会话 (Fork)
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                void window.agyStudio.openInExternalTerminal(conv.projectPath, convAcpId)
              }
            >
              <TerminalSquare />在终端继续 agy
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => void deleteConversation(conv.id)}
            >
              <Trash2 />
              删除会话
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  };

  return (
    <aside
      className="bg-sidebar text-sidebar-foreground border-sidebar-border relative flex h-full shrink-0 flex-col border-r"
      style={{ width }}
    >
      {/* Top Brand + Split New Conversation + Search + Grouping Toggle */}
      <div className="flex flex-col gap-2 p-2.5">
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => setMainView('launcher')}
            className="hover:bg-sidebar-accent flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors"
          >
            <AntigravityLogo size={20} />
            <span className="text-xs font-semibold tracking-tight">Antigravity CLI</span>
          </button>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant={mainView === 'launcher' ? 'secondary' : 'ghost'}
                size="icon-xs"
                onClick={() => setMainView('launcher')}
              >
                <Home className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>启动主页</TooltipContent>
          </Tooltip>
        </div>

        {/* Split New Conversation button: fast create on left, workspace selector dropdown on right */}
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void createConversation()}
            title={activeProject ? `在 ${activeProject.name} 中新建对话 (⌘N)` : '新建对话 (⌘N)'}
            className="min-w-0 flex-1 justify-between px-2.5"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <Plus className="size-3.5 shrink-0" />
              <span className="truncate">新建对话</span>
            </span>
            <Kbd>⌘N</Kbd>
          </Button>

          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="选择工作区新建对话"
                    className="shrink-0 px-2"
                  >
                    <ChevronDown className="size-3.5 opacity-75" />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>选择工作区新建对话</TooltipContent>
            </Tooltip>

            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-muted-foreground text-[0.6875rem]">
                在指定工作区开启新对话
              </DropdownMenuLabel>
              {state.projects.map((proj) => {
                const isCurrent = activeProject?.id === proj.id;
                return (
                  <DropdownMenuItem
                    key={proj.id}
                    onSelect={() => void createConversation(proj.path)}
                    className="items-start gap-2"
                  >
                    <FolderOpen className="text-brand mt-0.5 size-3.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{proj.name}</div>
                      <div className="text-muted-foreground truncate font-mono text-[0.6875rem]">
                        {proj.path}
                      </div>
                    </div>
                    {isCurrent && <Check className="text-brand mt-0.5 size-3.5 shrink-0" />}
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void pickFolderAndCreateConversation()}>
                <FolderPlus className="text-brand size-3.5" />
                <span>打开新文件夹并新建…</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索工作区或会话..."
            className="h-7.5 pl-8 text-xs"
          />
        </div>

        {/* Option C Dual-View Switcher: By Workspace Tree <-> By Time */}
        <div
          data-slot="sidebar-grouping-toggle"
          className="bg-muted/80 grid grid-cols-2 gap-0.5 rounded-lg p-0.5"
        >
          <button
            type="button"
            onClick={() => updatePreferences({ sidebarGrouping: 'workspace' })}
            className={cn(
              'cursor-pointer rounded-md py-1 text-xs font-medium transition-colors',
              groupingMode === 'workspace'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            按工作区
          </button>
          <button
            type="button"
            onClick={() => updatePreferences({ sidebarGrouping: 'time' })}
            className={cn(
              'cursor-pointer rounded-md py-1 text-xs font-medium transition-colors',
              groupingMode === 'time'
                ? 'bg-background text-foreground shadow-2xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            按时间
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {groupingMode === 'workspace' ? (
          <>
            {/* Pinned quick-access group */}
            {pinnedConvs.length > 0 && (
              <div className="mb-2.5">
                <div className="text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                  Pinned
                </div>
                <div className="space-y-0.5">
                  {pinnedConvs.map((c) => renderConvItem(c, { showWorkspaceTag: true }))}
                </div>
                <Separator className="mt-2.5" />
              </div>
            )}

            {/* Workspaces Header */}
            <div className="mb-1 flex items-center justify-between px-2 py-1">
              <span className="text-muted-foreground text-[0.6875rem] font-semibold uppercase tracking-wider">
                Workspaces
              </span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void addProjectFolder()}
                    className="text-muted-foreground hover:text-foreground size-5"
                  >
                    <FolderPlus className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>添加工作区目录 (⌘O)</TooltipContent>
              </Tooltip>
            </div>

            {/* Collapsible Workspace Tree */}
            <div className="space-y-1.5">
              {workspaceGroups.map((grp) => {
                const isCollapsed = Boolean(collapsedWorkspaces[grp.path]);
                const isActiveWs = activeProject?.path === grp.path;

                return (
                  <div key={grp.key} className="space-y-0.5">
                    <div
                      className={cn(
                        'group relative flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs transition-colors',
                        isActiveWs
                          ? 'bg-sidebar-accent/70 text-sidebar-accent-foreground'
                          : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/50'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          toggleWorkspaceOpen(grp.path);
                          if (grp.projectId) selectProject(grp.projectId, false);
                        }}
                        title={grp.path}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronRight className="text-muted-foreground size-3 shrink-0" />
                        ) : (
                          <ChevronDown className="text-muted-foreground size-3 shrink-0" />
                        )}
                        <FolderOpen
                          className={cn(
                            'size-3.5 shrink-0',
                            isActiveWs ? 'text-brand' : 'text-muted-foreground'
                          )}
                        />
                        <span className="truncate font-semibold">{grp.name}</span>
                        {grp.conversations.length > 0 && (
                          <Badge
                            variant="secondary"
                            className="ml-auto h-4 px-1.5 font-mono text-[0.6875rem] opacity-75 transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0 group-has-[[data-state=open]]:opacity-0"
                          >
                            {grp.conversations.length}
                          </Badge>
                        )}
                      </button>

                      {/* Hover / Focus / Menu-open overlay actions (zero width at rest) */}
                      <div
                        data-slot="workspace-row-actions"
                        className={cn(
                          'pointer-events-none absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5 rounded-md pl-2 opacity-0 transition-opacity duration-150',
                          'group-hover:pointer-events-auto group-hover:opacity-100',
                          'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
                          'group-has-[[data-state=open]]:pointer-events-auto group-has-[[data-state=open]]:opacity-100',
                          isActiveWs ? 'bg-sidebar-accent/95' : 'bg-sidebar/95 backdrop-blur-[2px]'
                        )}
                      >
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => void createConversation(grp.path)}
                              className="text-muted-foreground hover:text-foreground size-5.5"
                            >
                              <Plus className="size-3.5" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>在 {grp.name} 中新建对话</TooltipContent>
                        </Tooltip>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="text-muted-foreground hover:text-foreground size-5.5"
                            >
                              <MoreHorizontal className="size-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => void createConversation(grp.path)}>
                              <Plus />
                              在此工作区新建对话
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void window.agyStudio.openInExternalTerminal(grp.path)}
                            >
                              <TerminalSquare />
                              在终端启动 agy
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void window.agyStudio.revealInFinder(grp.path)}
                            >
                              <FolderOpen />
                              在访达中显示
                            </DropdownMenuItem>
                            {grp.projectId && state.projects.length > 1 && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => removeProject(grp.projectId!)}
                                >
                                  <Trash2 />
                                  从列表移除工作区
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="border-sidebar-border/80 ml-3 space-y-0.5 border-l pl-2">
                        {grp.conversations.length > 0 ? (
                          grp.conversations.map((c) => renderConvItem(c, { showWorkspaceTag: false }))
                        ) : (
                          <button
                            type="button"
                            onClick={() => void createConversation(grp.path)}
                            className="text-muted-foreground hover:text-foreground flex w-full cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs opacity-75 transition-opacity hover:opacity-100"
                          >
                            <Plus className="size-3" />
                            <span>开启新对话…</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* Timeline View ("按时间") */
          <>
            {pinnedConvs.length > 0 && (
              <div className="mb-2">
                <div className="text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                  Pinned
                </div>
                <div className="space-y-0.5">
                  {pinnedConvs.map((c) => renderConvItem(c, { showWorkspaceTag: true }))}
                </div>
              </div>
            )}

            {todayConvs.length > 0 && (
              <div className="mb-2">
                <div className="text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                  Today
                </div>
                <div className="space-y-0.5">
                  {todayConvs.map((c) => renderConvItem(c, { showWorkspaceTag: true }))}
                </div>
              </div>
            )}

            {earlierConvs.length > 0 && (
              <div className="mb-2">
                <div className="text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                  Earlier
                </div>
                <div className="space-y-0.5">
                  {earlierConvs.map((c) => renderConvItem(c, { showWorkspaceTag: true }))}
                </div>
              </div>
            )}

            {filteredConversations.length === 0 && (
              <div className="text-muted-foreground px-3 py-6 text-center text-xs">
                暂无会话，点击上方「新建对话」开始
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Navigation Rail */}
      <div className="border-sidebar-border space-y-0.5 border-t p-2">
        {[
          { id: 'skills' as const, label: 'Skills & Rules', icon: Sparkles },
          { id: 'mcp' as const, label: 'MCP Servers', icon: Server },
          { id: 'plugins' as const, label: 'Plugins', icon: Blocks },
        ].map((item) => {
          const Icon = item.icon;
          const active = mainView === item.id;
          return (
            <Button
              key={item.id}
              type="button"
              variant={active ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setMainView(item.id)}
              className="h-7.5 w-full justify-start gap-2 px-2.5 text-xs font-normal"
            >
              <Icon className={cn('size-3.5', active ? 'text-brand' : 'text-muted-foreground')} />
              <span className={active ? 'font-medium' : ''}>{item.label}</span>
            </Button>
          );
        })}

        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant={mainView === 'settings' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setMainView('settings')}
            className="h-7.5 min-w-0 flex-1 justify-start gap-2 px-2.5 text-xs font-normal"
          >
            <Settings
              className={cn(
                'size-3.5 shrink-0',
                mainView === 'settings' ? 'text-brand' : 'text-muted-foreground'
              )}
            />
            <span className={cn('truncate', mainView === 'settings' && 'font-medium')}>
              设置
            </span>
          </Button>
          <AppearancePopover />
        </div>

        {/* CLI Health Pill */}
        <div className="bg-muted/60 border-border mt-1.5 flex items-center justify-between rounded-md border px-2.5 py-1.5 text-[0.6875rem]">
          <span className="text-muted-foreground truncate font-mono">
            {cliInfo.found ? `agy v${cliInfo.version}` : 'agy 未检测到'}
          </span>
          <span
            className={cn(
              'shrink-0 font-medium',
              acpStatus.state === 'ready'
                ? 'text-emerald-600 dark:text-emerald-400'
                : acpStatus.state === 'connecting'
                ? 'text-brand'
                : 'text-destructive'
            )}
          >
            ● {acpStatus.state === 'ready' ? 'Ready' : acpStatus.state}
          </span>
        </div>
      </div>

      {/* Resize handle */}
      <div
        onMouseDown={startResize}
        className="hover:bg-brand/40 absolute top-0 right-0 h-full w-1 cursor-col-resize transition-colors"
      />
    </aside>
  );
};
