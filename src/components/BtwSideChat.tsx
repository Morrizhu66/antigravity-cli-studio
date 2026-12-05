import React, { useState } from 'react';
import {
  ArrowUpRightIcon,
  MessageSquareDashedIcon,
  RefreshCwIcon,
  SparklesIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { Composer } from '@/components/Composer';
import { MessageTurn } from '@/components/MessageTurn';
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';

const CONTEXT_PRESETS = [
  '用通俗的话解释一下刚才这轮回答的重点',
  '帮我挑挑毛病：当前方案有哪些潜在坑或边界情况？',
  '总结一下目前主对话已经确定的结论和待办',
];

const STANDALONE_PRESETS = [
  '帮我快速解释一下某个概念或报错信息',
  '写一段临时命令或小脚本，先不改动工作区',
];

export const BtwSideChat: React.FC = () => {
  const {
    mainView,
    activeConversation,
    activeBtwSession,
    btwFocusKey,
    sendBtwMessage,
    resetBtwSession,
    syncBtwFromMain,
    promoteBtwToConversation,
    insertTextToMainComposer,
    toggleRightInspector,
  } = useStudio();

  const [syncing, setSyncing] = useState(false);

  const messages = activeBtwSession?.messages || [];
  const isBtwStreaming = messages.some((m) => m.role === 'assistant' && m.streaming);

  const hasMainConv = Boolean(mainView === 'chat' && activeConversation);
  const mainUserTurns = hasMainConv
    ? activeConversation!.messages.filter((m) => m.role === 'user').length
    : 0;
  const isMainStreaming = hasMainConv
    ? activeConversation!.messages.some((m) => m.role === 'assistant' && m.streaming)
    : false;

  const hasForkedSession = Boolean(activeBtwSession?.acpSessionId);
  const forkedTurns = activeBtwSession?.forkedFromMainTurns ?? 0;
  const mainAdvancedSinceFork =
    hasMainConv && hasForkedSession && mainUserTurns > forkedTurns;

  const handleSync = async () => {
    if (isBtwStreaming || syncing) return;
    setSyncing(true);
    try {
      await syncBtwFromMain();
    } finally {
      setSyncing(false);
    }
  };

  const presets = mainUserTurns > 0 ? CONTEXT_PRESETS : STANDALONE_PRESETS;

  return (
    <div
      data-slot="btw-side-chat"
      className="flex h-full min-h-0 flex-1 flex-col"
    >
      {/* Single compact 38px Header */}
      <div className="border-border flex h-[38px] shrink-0 items-center justify-between gap-2 border-b px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <MessageSquareDashedIcon className="text-brand size-3.5 shrink-0" />
          <span className="text-foreground shrink-0 text-xs font-semibold">侧边聊</span>
          {isBtwStreaming ? (
            <span className="text-brand inline-flex shrink-0 items-center gap-1 text-[0.6875rem]">
              <span className="bg-brand size-1.5 animate-pulse rounded-full" />
              回答中
            </span>
          ) : (
            <span className="text-muted-foreground truncate text-[0.6875rem]">
              {hasMainConv
                ? hasForkedSession
                  ? forkedTurns > 0
                    ? `· 基于第 ${forkedTurns} 轮`
                    : '· 临时上下文'
                  : mainUserTurns > 0
                    ? `· 继承 ${mainUserTurns} 轮上下文`
                    : '· 不污染主对话'
                : '· 临时问答'}
            </span>
          )}

          {mainAdvancedSinceFork && (
            <button
              type="button"
              disabled={isBtwStreaming || syncing}
              onClick={() => void handleSync()}
              className="text-brand shrink-0 cursor-pointer text-[0.6875rem] font-medium hover:underline disabled:opacity-50"
            >
              同步最新 ({mainUserTurns}轮)
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {hasMainConv && mainUserTurns > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={isBtwStreaming || syncing}
                  onClick={() => void handleSync()}
                  className={cn(
                    'size-6',
                    mainAdvancedSinceFork
                      ? 'text-brand'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <RefreshCwIcon className={cn('size-3', syncing && 'animate-spin')} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {mainAdvancedSinceFork
                  ? `主对话已推进至第 ${mainUserTurns} 轮，点击同步最新上下文`
                  : '从当前主对话重新同步上下文'}
              </TooltipContent>
            </Tooltip>
          )}

          {messages.length > 0 && hasForkedSession && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={isBtwStreaming}
                  onClick={() => void promoteBtwToConversation()}
                  className="text-muted-foreground hover:text-foreground size-6"
                >
                  <ArrowUpRightIcon className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>转为左侧栏独立正式会话</TooltipContent>
            </Tooltip>
          )}

          {(messages.length > 0 || hasForkedSession) && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void resetBtwSession()}
                  className="text-muted-foreground hover:text-destructive size-6"
                >
                  <Trash2Icon className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>清空并重置本次侧边聊</TooltipContent>
            </Tooltip>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={toggleRightInspector}
                className="text-muted-foreground hover:text-foreground size-6"
              >
                <XIcon className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>返回工作区面板 (⌘J)</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Side-Chat Transcript Stream */}
      <Conversation className="min-h-0 flex-1 overflow-x-hidden">
        <ConversationContent className="px-3 py-3">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-2 py-8 text-center">
              <div className="bg-brand/10 text-brand mb-3 flex size-10 items-center justify-center rounded-xl">
                <SparklesIcon className="size-5" />
              </div>
              <div className="text-foreground text-sm font-semibold">
                随时插话，零污染主对话
              </div>
              <p className="text-muted-foreground mt-1.5 max-w-[280px] text-xs leading-relaxed">
                {mainUserTurns > 0
                  ? '基于 agy 原生会话分叉，自动带入当前主对话上下文，支持独立切换模型并行提问。'
                  : '在主输入框键入 /btw 问题，或直接在这里发起临时问答，所有讨论都不会写入主上下文。'}
              </p>

              <div className="mt-4 flex w-full flex-col gap-1.5 text-left">
                {presets.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendBtwMessage(prompt)}
                    className="border-border/80 bg-card/60 hover:bg-accent/60 hover:border-ring/40 text-foreground/90 cursor-pointer rounded-lg border px-2.5 py-2 text-left text-xs transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              {messages.map((msg) =>
                msg.role === 'system' ? (
                  <div
                    key={msg.id}
                    className="my-3 flex items-center gap-2 text-[0.6875rem] text-muted-foreground"
                  >
                    <div className="bg-border h-px flex-1" />
                    <span className="shrink-0">{msg.text}</span>
                    <div className="bg-border h-px flex-1" />
                  </div>
                ) : (
                  <MessageTurn
                    key={msg.id}
                    msg={msg}
                    mode="btw"
                    onInsertToMainComposer={insertTextToMainComposer}
                  />
                )
              )}
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton className="bottom-3" />
      </Conversation>

      {/* Reused Responsive Main Composer */}
      <div className="shrink-0 px-2.5 pt-1 pb-2.5">
        {isMainStreaming && (
          <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[0.6875rem] text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
            <span>主对话运行中 · 侧边聊可并行提问</span>
          </div>
        )}
        <Composer
          variant="btw"
          compact
          showQueue={false}
          focusKey={btwFocusKey}
          placeholder={
            mainUserTurns > 0
              ? '基于当前主对话随便问点别的…（/btw，不会写入主上下文）'
              : '发起临时侧边提问…（支持选模型、拖文件、/ 技能、@ 文件）'
          }
        />
      </div>
    </div>
  );
};
