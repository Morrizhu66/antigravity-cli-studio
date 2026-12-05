import React, { useRef, useState } from 'react';
import {
  Blocks,
  FolderOpen,
  FolderPlus,
  GitBranch,
  MessageSquarePlus,
  Play,
  Rocket,
  Server,
  Sparkles,
  TerminalSquare,
  Upload,
} from 'lucide-react';
import { AntigravityLogo } from '@/components/AntigravityLogo';
import { Composer } from '@/components/Composer';
import { Suggestion, Suggestions } from '@/components/ai-elements/suggestions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { extractAttachmentsFromDataTransfer, isFileDragEvent } from '@/lib/drop-files';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';

const LAUNCHER_SUGGESTIONS = [
  { label: '项目架构分析', prompt: '分析当前工作区架构与核心模块，给出中文导览。' },
  { label: '/plan 制定改造计划', prompt: '/plan 梳理当前任务目标并设计实施步骤。' },
  { label: '检查 Git 变更', prompt: '检查当前仓库 git status 和 diff，总结修改内容。' },
  { label: '排查构建/测试问题', prompt: '检查项目类型检查、构建或测试状态，发现并修复问题。' },
];

export const LauncherHome: React.FC = () => {
  const {
    cliInfo,
    acpStatus,
    launcherStatus,
    state,
    activeProject,
    gitInfo,
    addProjectFolder,
    selectProject,
    createConversation,
    sendMessage,
    launchTerminalWithCommand,
    setMainView,
    addComposerAttachments,
  } = useStudio();

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0 || !e.relatedTarget) {
      dragDepthRef.current = 0;
      setIsDraggingFiles(false);
    }
  };

  const handleDropCapture = () => {
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    void extractAttachmentsFromDataTransfer(e.dataTransfer).then((items) => {
      if (items.length > 0) addComposerAttachments(items);
    });
  };

  return (
    <div
      data-slot="launcher-home"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDropCapture={handleDropCapture}
      onDrop={handleDrop}
      className="bg-background relative flex h-full flex-1 flex-col overflow-y-auto px-6 py-8"
    >
      {isDraggingFiles && (
        <div className="bg-background/80 pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-brand/60 backdrop-blur-[2px]">
          <div className="bg-card text-foreground border-border flex flex-col items-center gap-2 rounded-xl border px-6 py-4 shadow-lg">
            <Upload className="text-brand size-6" />
            <div className="text-sm font-medium">松开鼠标即可添加到输入框</div>
            <div className="text-muted-foreground text-xs">
              支持拖入代码、Markdown、图片、PDF 或整个文件夹
            </div>
          </div>
        </div>
      )}
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        {/* Hero Header */}
        <div className="flex flex-col items-center text-center">
          <AntigravityLogo size={54} className="mb-3" />
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            Antigravity CLI Studio
          </h1>
          <p className="text-muted-foreground mt-1.5 text-xs">
            桌面工作台与一键启动器 · 原生驱动{' '}
            <code className="text-brand font-mono font-medium">agy</code> 引擎
          </p>

          {/* Status Badges */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1">
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  cliInfo.found ? 'bg-emerald-500' : 'bg-destructive'
                )}
              />
              {cliInfo.found ? `agy v${cliInfo.version}` : '未检测到 agy'}
            </Badge>

            <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1">
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  acpStatus.state === 'ready' ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              ACP: {acpStatus.state}
            </Badge>

            {activeProject && (
              <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1">
                <FolderOpen className="text-brand size-3" />
                <span>{activeProject.name}</span>
                {gitInfo.isRepo && gitInfo.branch && (
                  <span className="text-muted-foreground inline-flex items-center gap-1 font-mono">
                    <GitBranch className="size-2.5" />
                    {gitInfo.branch}
                  </span>
                )}
              </Badge>
            )}
          </div>
        </div>

        {/* Integrated Launchpad Composer + Suggestions */}
        <div className="space-y-2.5">
          <Composer
            showQueue={false}
            placeholder="直接输入任务开始新会话…（支持 /plan、@引用文件、拖入截图）"
          />
          <Suggestions className="justify-center">
            {LAUNCHER_SUGGESTIONS.map((s) => (
              <Suggestion
                key={s.label}
                label={s.label}
                suggestion={s.prompt}
                onSelectSuggestion={(p) => void sendMessage(p)}
              />
            ))}
          </Suggestions>
        </div>

        {/* Workspaces Quick Launcher Grid */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <div className="text-muted-foreground flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
              <Rocket className="text-brand size-3.5" />
              <span>工作区快速启动 (Quick Launch)</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void addProjectFolder()}
            >
              <FolderPlus className="size-3.5" /> 打开文件夹…
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {state.projects.map((proj) => {
              const isActive = activeProject?.id === proj.id;
              return (
                <Card
                  key={proj.id}
                  onClick={() => selectProject(proj.id)}
                  className={cn(
                    'cursor-pointer gap-3 p-4 shadow-xs transition-all hover:border-foreground/20',
                    isActive && 'border-brand/50 ring-brand/15 ring-2'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="text-brand size-4 shrink-0" />
                      <span className="text-foreground truncate text-sm font-semibold">
                        {proj.name}
                      </span>
                    </div>
                    <div className="text-muted-foreground mt-1 truncate font-mono text-xs">
                      {proj.path}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="xs"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        void createConversation(proj.path);
                      }}
                    >
                      <MessageSquarePlus className="size-3" /> 新建对话
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectProject(proj.id);
                        launchTerminalWithCommand(['__AGY__']);
                      }}
                    >
                      <Play className="size-3" /> 内置终端运行 agy
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        void window.agyStudio.openInExternalTerminal(proj.path);
                      }}
                      title="在 macOS Terminal.app 启动"
                      className="text-muted-foreground ml-auto"
                    >
                      <TerminalSquare className="size-3.5" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>

        {/* Quick Actions & Ecosystem Shortcuts */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              label: '快速规划 (/plan)',
              desc: '先设计再动手写代码',
              icon: Sparkles,
              action: () => void sendMessage('/plan 请帮我分析当前项目并给出下一步开发计划。'),
            },
            {
              label: 'MCP Servers',
              desc: '管理 stdio / HTTP 服务',
              icon: Server,
              action: () => setMainView('mcp'),
            },
            {
              label: 'Plugins & Skills',
              desc: '查看已安装插件与技能',
              icon: Blocks,
              action: () => setMainView('skills'),
            },
            {
              label: '安装系统启动器',
              desc: launcherStatus?.installedAppExists
                ? '已安装到 /Applications'
                : '一键安装 .app 与 agy-ui',
              icon: Rocket,
              action: () => setMainView('settings'),
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Card
                key={card.label}
                onClick={card.action}
                className="hover:border-ring/50 hover:bg-accent/40 cursor-pointer gap-1 p-3.5 text-left shadow-xs transition-all"
              >
                <Icon className="text-brand mb-1.5 size-4" />
                <div className="text-foreground text-xs font-semibold">{card.label}</div>
                <div className="text-muted-foreground text-xs">{card.desc}</div>
              </Card>
            );
          })}
        </section>
      </div>
    </div>
  );
};
