import React, { useRef, useState } from 'react';
import {
  AlertTriangleIcon,
  RefreshCwIcon,
  RotateCwIcon,
  TerminalSquareIcon,
  UploadIcon,
  XIcon,
} from 'lucide-react';
import { AntigravityLogo } from '@/components/AntigravityLogo';
import { Composer } from '@/components/Composer';
import { MessageTurn } from '@/components/MessageTurn';
import { RewindPickerDialog } from '@/components/RewindPickerDialog';
import { RollbackDialog } from '@/components/RollbackDialog';
import { Checkpoint } from '@/components/ai-elements/checkpoint';
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { extractAttachmentsFromDataTransfer, isFileDragEvent } from '@/lib/drop-files';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';

const EMPTY_PRESETS = [
  {
    title: '架构与代码导览',
    prompt: '请分析当前工作区目录结构与核心模块职责，用中文总结。',
  },
  {
    title: '制定方案 (/plan)',
    prompt: '/plan 帮我梳理下一步改造计划并列出需要修改的文件清单。',
  },
  {
    title: 'Git 变更检查',
    prompt: '检查当前工作区的 git status 和主要代码改动，指出潜在风险。',
  },
  {
    title: '查找问题并修复',
    prompt: '帮我检查项目构建或测试是否有报错，并给出修复建议。',
  },
];

export const ChatCanvas: React.FC = () => {
  const {
    acpStatus,
    cliInfo,
    activeProject,
    activeConversation,
    state,
    reconnectAcp,
    launchTerminalWithCommand,
    forkConversation,
    sendMessage,
    addComposerAttachments,
    openRollbackDialog,
    undoLastRollback,
    dismissRollbackBanner,
  } = useStudio();

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [undoingRollback, setUndoingRollback] = useState(false);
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

  const widthClass =
    state.preferences.conversationWidth === 'narrow'
      ? 'max-w-2xl'
      : state.preferences.conversationWidth === 'wide'
      ? 'max-w-5xl'
      : 'max-w-3xl';

  const messages = activeConversation?.messages || [];

  return (
    <div
      data-slot="chat-canvas"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDropCapture={handleDropCapture}
      onDrop={handleDrop}
      className="bg-background relative flex h-full flex-1 flex-col overflow-hidden"
    >
      {isDraggingFiles && (
        <div className="bg-background/80 pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-brand/60 backdrop-blur-[2px] transition-all">
          <div className="bg-card text-foreground border-border flex flex-col items-center gap-2 rounded-xl border px-6 py-4 shadow-lg">
            <UploadIcon className="text-brand size-6" />
            <div className="text-sm font-medium">松开鼠标即可添加到对话</div>
            <div className="text-muted-foreground text-xs">
              支持拖入代码、Markdown、图片、PDF 或整个文件夹
            </div>
          </div>
        </div>
      )}
      {/* ACP / CLI Connection Warning Banner */}
      {(!cliInfo.found || acpStatus.state === 'error') && (
        <div className="mx-auto mt-3 w-full max-w-3xl px-4">
          <Card className="flex-row items-center justify-between gap-3 border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300">
            <div className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 shrink-0" />
              <span>{acpStatus.error || '未检测到 agy CLI 或 ACP 服务未就绪'}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => launchTerminalWithCommand(['__AGY__', 'acp', '--login'])}
              >
                <TerminalSquareIcon className="size-3" /> 登录 / 诊断
              </Button>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => void reconnectAcp()}
              >
                <RefreshCwIcon className="size-3" /> 重连 ACP
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* AI Elements Stick-to-Bottom Conversation Stream */}
      <Conversation>
        <ConversationContent>
          <div className={cn('mx-auto w-full', widthClass)}>
            {!activeConversation || messages.length === 0 ? (
              <ConversationEmptyState
                icon={<AntigravityLogo size={48} />}
                title={
                  activeProject ? `准备在 ${activeProject.name} 中工作` : 'Antigravity CLI Studio'
                }
                description="由本机 agy acp 实时驱动，支持思考折叠、工具活动树、文件行号预览、持久化权限审批与上下文监控。"
              >
                <div className="mt-4 grid w-full max-w-xl grid-cols-2 gap-2.5 text-left">
                  {EMPTY_PRESETS.map((preset) => (
                    <Card
                      key={preset.title}
                      onClick={() => void sendMessage(preset.prompt)}
                      className="hover:border-ring/50 hover:bg-accent/40 cursor-pointer gap-1 p-3.5 shadow-xs transition-all"
                    >
                      <div className="text-foreground text-xs font-semibold">{preset.title}</div>
                      <div className="text-muted-foreground line-clamp-2 text-xs">
                        {preset.prompt}
                      </div>
                    </Card>
                  ))}
                </div>
              </ConversationEmptyState>
            ) : (
              messages.map((msg, idx) => {
                const hasEdits =
                  msg.role === 'assistant' &&
                  !msg.streaming &&
                  Boolean(
                    msg.blocks?.some(
                      (b) =>
                        b.type === 'tool_call' &&
                        (b.kind.toLowerCase().includes('edit') ||
                          b.kind.toLowerCase().includes('write'))
                    )
                  );

                // Find the preceding user message for this assistant turn so Checkpoint can rollback directly
                let prevUserMsgId: string | undefined;
                if (hasEdits) {
                  for (let i = idx - 1; i >= 0; i--) {
                    if (messages[i].role === 'user') {
                      prevUserMsgId = messages[i].id;
                      break;
                    }
                  }
                }

                return (
                  <React.Fragment key={msg.id}>
                    <MessageTurn msg={msg} conversationId={activeConversation.id} />
                    {hasEdits && idx < messages.length - 1 && (
                      <Checkpoint
                        label="Checkpoint · 代码已变更"
                        onRollback={
                          prevUserMsgId ? () => openRollbackDialog(prevUserMsgId!) : undefined
                        }
                        onFork={() => void forkConversation(activeConversation.id)}
                      />
                    )}
                  </React.Fragment>
                );
              })
            )}
          </div>
        </ConversationContent>
        <ConversationScrollButton className="bottom-4" />
      </Conversation>

      {/* Undoable Rollback Banner (Pi-style Redo Stack) */}
      {activeConversation?.lastRollbackBanner && (
        <div className="px-4 pb-1.5">
          <div className={cn('mx-auto w-full', widthClass)}>
            <div className="border-border bg-muted/60 text-foreground flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs">
              <span className="text-muted-foreground">
                已回退 {activeConversation.lastRollbackBanner.rewoundTurns} 轮对话
                {activeConversation.lastRollbackBanner.restoredFileCount > 0 &&
                  ` · 已恢复 ${activeConversation.lastRollbackBanner.restoredFileCount} 个文件`}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  disabled={undoingRollback}
                  onClick={async () => {
                    setUndoingRollback(true);
                    try {
                      await undoLastRollback(activeConversation.id);
                    } finally {
                      setUndoingRollback(false);
                    }
                  }}
                  className="h-6 gap-1 px-2 text-xs"
                >
                  <RotateCwIcon className="size-3" />
                  {undoingRollback ? '正在恢复…' : '撤销回退'}
                </Button>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  onClick={() => dismissRollbackBanner(activeConversation.id)}
                  className="text-muted-foreground size-6"
                >
                  <XIcon className="size-3" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pinned Floating Composer */}
      <div className="px-4 pt-1 pb-4">
        <div className={cn('mx-auto w-full', widthClass)}>
          <Composer />
        </div>
      </div>

      {/* Rollback Confirmation & Rewind Timeline Dialogs */}
      <RollbackDialog />
      <RewindPickerDialog />
    </div>
  );
};
