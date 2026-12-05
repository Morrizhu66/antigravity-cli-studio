import React, { useState } from 'react';
import {
  FolderGit2,
  GitBranch,
  MessageSquareDashed,
  PanelLeft,
  PanelRight,
  Search,
  Zap,
} from 'lucide-react';
import { BranchHistoryPopover } from '@/components/BranchHistoryPopover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { getAcpSessionId, useStudio } from '@/store/StudioContext';

export const TitleBar: React.FC = () => {
  const {
    activeProject,
    activeConversation,
    gitInfo,
    acpStatus,
    pendingPermissions,
    pendingElicitations,
    mainView,
    setMainView,
    leftSidebarOpen,
    setLeftSidebarOpen,
    rightAuxOpen,
    rightAuxTab,
    activeBtwSession,
    toggleBtwSideChat,
    toggleRightInspector,
    setCommandPaletteOpen,
    state,
    updateConversationMeta,
  } = useStudio();

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  const isStreaming =
    activeConversation?.messages.some((m) => m.role === 'assistant' && m.streaming) ?? false;
  const activeAcpId = activeConversation ? getAcpSessionId(activeConversation) : undefined;
  const hasPendingPerm =
    activeAcpId && pendingPermissions.some((p) => p.sessionId === activeAcpId);
  const hasPendingElic =
    activeAcpId && pendingElicitations.some((e) => e.sessionId === activeAcpId);

  const isTurboActive = Boolean(
    state.preferences.dangerouslySkipPermissions || acpStatus.dangerouslySkipPermissions
  );
  const isBtwOpen = rightAuxOpen && rightAuxTab === 'btw';
  const isInspectorOpen = rightAuxOpen && rightAuxTab !== 'btw';
  const isBtwStreaming = Boolean(
    activeBtwSession?.messages.some((m) => m.role === 'assistant' && m.streaming)
  );

  const commitTitle = () => {
    if (activeConversation && titleDraft.trim()) {
      updateConversationMeta(activeConversation.id, { title: titleDraft.trim() });
    }
    setEditingTitle(false);
  };

  return (
    <header className="app-drag bg-sidebar/95 border-border flex min-h-[40px] h-10 shrink-0 items-center justify-between border-b px-3 backdrop-blur-sm">
      {/* Left: macOS traffic-light spacer + sidebar toggle + workspace breadcrumb */}
      <div className="flex items-center gap-1.5 pl-[68px]">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setLeftSidebarOpen((o) => !o)}
              className={cn(
                'app-no-drag',
                leftSidebarOpen ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              <PanelLeft className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>切换左侧栏 (⌘B)</TooltipContent>
        </Tooltip>

        {activeProject && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setMainView('launcher')}
                className="app-no-drag gap-1.5 px-2 font-normal"
              >
                <FolderGit2 className="text-brand size-3.5" />
                <span className="text-foreground max-w-[140px] truncate font-medium">
                  {activeProject.name}
                </span>
                {gitInfo.isRepo && gitInfo.branch && (
                  <Badge variant="secondary" className="h-4.5 gap-1 px-1.5 font-mono text-[0.6875rem]">
                    <GitBranch className="size-2.5" />
                    {gitInfo.branch}
                  </Badge>
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{activeProject.path}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Center: Conversation title + live status badge */}
      <div className="flex min-w-0 items-center gap-2">
        {mainView === 'chat' && activeConversation ? (
          editingTitle ? (
            <Input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') setEditingTitle(false);
              }}
              className="app-no-drag h-6.5 w-64 text-center text-xs"
            />
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setTitleDraft(activeConversation.title);
                setEditingTitle(true);
              }}
              title="点击重命名会话"
              className="app-no-drag max-w-[300px] truncate font-medium"
            >
              <span className="truncate">{activeConversation.title}</span>
            </Button>
          )
        ) : (
          <span className="text-muted-foreground text-xs font-medium">
            {mainView === 'launcher' && 'Antigravity CLI Studio'}
            {mainView === 'skills' && 'Skills & Customizations'}
            {mainView === 'mcp' && 'MCP Servers'}
            {mainView === 'plugins' && 'Plugins Manager'}
            {mainView === 'settings' && '设置'}
          </span>
        )}

        {mainView === 'chat' && <BranchHistoryPopover />}

        {hasPendingPerm ? (
          <Badge variant="warning" className="gap-1.5 rounded-full">
            <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
            等待审批
          </Badge>
        ) : hasPendingElic ? (
          <Badge variant="info" className="gap-1.5 rounded-full">
            <span className="bg-brand size-1.5 animate-pulse rounded-full" />
            等待回答
          </Badge>
        ) : isStreaming ? (
          <Badge variant="info" className="gap-1.5 rounded-full">
            <span className="bg-brand size-1.5 animate-pulse rounded-full" />
            运行中
          </Badge>
        ) : acpStatus.state !== 'ready' ? (
          <Badge variant="warning" className="gap-1.5 rounded-full text-[0.6875rem]">
            <span
              className={cn(
                'size-1.5 rounded-full',
                acpStatus.state === 'connecting' ? 'bg-brand animate-pulse' : 'bg-destructive'
              )}
            />
            {acpStatus.state === 'connecting' ? 'Connecting' : 'Offline'}
          </Badge>
        ) : null}

        {isTurboActive && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                variant="warning"
                className="app-no-drag gap-1 rounded-full px-2 text-[0.6875rem]"
              >
                <Zap className="size-2.5 fill-current" />
                Turbo
              </Badge>
            </TooltipTrigger>
            <TooltipContent>极速免审批模式运行中 (--dangerously-skip-permissions)</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Right: Clean 3-control bar — Search, BTW Side-Chat, Workspace Panel */}
      <div className="flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              data-slot="search-palette-btn"
              onClick={() => setCommandPaletteOpen(true)}
              className="app-no-drag text-muted-foreground hover:text-foreground size-7"
            >
              <Search className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>搜索项目、会话与快捷命令 (⌘K)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isBtwOpen ? 'secondary' : 'ghost'}
              size="xs"
              data-slot="btw-toggle-btn"
              onClick={toggleBtwSideChat}
              className={cn(
                'app-no-drag h-7 gap-1.5 px-2 text-xs font-medium',
                isBtwOpen ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <MessageSquareDashed className={cn('size-3.5', isBtwOpen && 'text-brand')} />
              <span>侧边聊</span>
              {isBtwStreaming && (
                <span className="bg-brand size-1.5 animate-pulse rounded-full" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>侧边聊天 /btw · 不污染主对话 (⌘⇧B)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={isInspectorOpen ? 'secondary' : 'ghost'}
              size="icon-xs"
              data-slot="right-inspector-btn"
              onClick={toggleRightInspector}
              className={cn(
                'app-no-drag size-7',
                isInspectorOpen ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <PanelRight className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>切换右侧工作区面板 (⌘J)</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
};
