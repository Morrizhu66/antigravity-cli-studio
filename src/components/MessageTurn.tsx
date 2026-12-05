import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircleIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CopyIcon,
  CornerUpLeftIcon,
  GitForkIcon,
  RotateCcwIcon,
  SparklesIcon,
  Undo2Icon,
} from 'lucide-react';
import { ActivityTree, type ActivityItem } from '@/components/ai-elements/activity-tree';
import { Confirmation } from '@/components/ai-elements/confirmation';
import { ElicitationCard } from '@/components/ai-elements/elicitation';
import {
  Message,
  MessageAction,
  MessageActions,
  MessageAttachments,
  MessageContent,
  MessageResponse,
} from '@/components/ai-elements/message';
import { Plan } from '@/components/ai-elements/plan';
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from '@/components/ai-elements/reasoning';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { useStudio } from '@/store/StudioContext';
import type {
  ConfirmationBlock,
  ConversationMessage,
  ElicitationBlock,
  PlanBlock,
  TextBlock,
  ThoughtBlock,
  TurnBlock,
} from '@/types/ipc';

interface PartitionedTurn {
  workItems: ActivityItem[];
  workStart: number;
  workEnd?: number;
  trailingThought?: ThoughtBlock;
  plans: PlanBlock[];
  confirmations: ConfirmationBlock[];
  elicitations: ElicitationBlock[];
  texts: TextBlock[];
}

function partitionTurn(blocks: TurnBlock[], msgCreatedAt: number): PartitionedTurn {
  const plans: PlanBlock[] = [];
  const confirmations: ConfirmationBlock[] = [];
  const elicitations: ElicitationBlock[] = [];
  const texts: TextBlock[] = [];
  const activity: ActivityItem[] = [];

  for (const b of blocks) {
    if (b.type === 'plan') plans.push(b);
    else if (b.type === 'confirmation') confirmations.push(b);
    else if (b.type === 'elicitation') elicitations.push(b);
    else if (b.type === 'text') texts.push(b);
    else if (b.type === 'thought') activity.push(b);
    else if (b.type === 'tool_call') {
      // Interactive ask_question tool calls are rendered cleanly via ElicitationCard
      const nameLower = (b.name || '').toLowerCase();
      const titleLower = (b.title || '').toLowerCase();
      if (nameLower === 'ask_question' || titleLower.includes('ask_question')) {
        continue;
      }
      activity.push(b);
    }
  }

  // If the last activity item is a Thought that appears right before/with final text (or after tools),
  // render it separately below the ActivityTree just like native Antigravity ("Worked for Xs" -> "Thought for Xs" -> Reply).
  let trailingThought: ThoughtBlock | undefined;
  let workItems = activity;
  const hasTools = activity.some((a) => a.type === 'tool_call');

  if (activity.length > 0 && activity[activity.length - 1].type === 'thought') {
    trailingThought = activity[activity.length - 1] as ThoughtBlock;
    workItems = activity.slice(0, -1);
  }

  // If there are no tools at all and only 1 thought, trailingThought already covers it cleanly.
  if (!hasTools && workItems.every((w) => w.type === 'thought')) {
    if (!trailingThought && workItems.length === 1) {
      trailingThought = workItems[0] as ThoughtBlock;
      workItems = [];
    }
  }

  const workStart = workItems[0]?.startedAt || msgCreatedAt;
  const lastWork = workItems[workItems.length - 1];
  const workEnd = lastWork?.endedAt;

  return {
    workItems,
    workStart,
    workEnd,
    trailingThought,
    plans,
    confirmations,
    elicitations,
    texts,
  };
}

export const MessageTurn: React.FC<{
  msg: ConversationMessage;
  conversationId?: string;
  mode?: 'main' | 'btw';
  onInsertToMainComposer?: (text: string) => void;
}> = ({ msg, conversationId, mode = 'main', onInsertToMainComposer }) => {
  const {
    allSkills,
    resolvePermission,
    resolveElicitation,
    regenerateAssistantMessage,
    forkConversation,
    openFilePreview,
    openRollbackDialog,
  } = useStudio();
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [insertedMsg, setInsertedMsg] = useState(false);
  // Animate only freshly sent messages (< 1.8s old on mount), never historical reloads
  const isFreshMount = useRef(Date.now() - msg.createdAt < 1800).current;

  const blocks = msg.blocks || [];
  const parted = useMemo(
    () => partitionTurn(blocks, msg.createdAt),
    [blocks, msg.createdAt]
  );

  const fullMarkdownText = useMemo(
    () => parted.texts.map((b) => b.text).join('\n\n'),
    [parted.texts]
  );

  const skillByLowerName = useMemo(() => {
    const map = new Map<string, (typeof allSkills)[number]>();
    for (const s of allSkills) {
      map.set(s.name.toLowerCase(), s);
    }
    return map;
  }, [allSkills]);

  if (msg.role === 'user') {
    const handleCopyUser = () => {
      if (!msg.text) return;
      void navigator.clipboard.writeText(msg.text);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1500);
    };

    const renderUserTextWithSkillLinks = (raw?: string) => {
      if (!raw) return null;
      if (skillByLowerName.size === 0) return raw;
      const parts: React.ReactNode[] = [];
      const regex = /(^|[\s([（【])([/@][a-zA-Z0-9._-]+)/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(raw)) !== null) {
        const prefix = match[1];
        const token = match[2];
        const skillName = token.slice(1).toLowerCase();
        const skill = skillByLowerName.get(skillName);
        if (!skill) continue;
        const tokenStart = match.index + prefix.length;
        if (tokenStart > lastIndex) {
          parts.push(raw.slice(lastIndex, tokenStart));
        }
        parts.push(
          <button
            key={`${tokenStart}-${skill.name}`}
            type="button"
            onClick={() => openFilePreview(skill.path)}
            title={`${skill.description ? `${skill.description}\n` : ''}SKILL.md: ${skill.path}\n（点击打开技能文档）`}
            className="border-brand/35 bg-brand/10 text-brand hover:bg-brand/18 mx-0.5 inline-flex cursor-pointer items-center gap-0.5 rounded-md border px-1.5 py-0 align-baseline font-mono text-[0.88em] font-medium transition-colors"
          >
            <SparklesIcon className="size-3 shrink-0" />
            <span className="decoration-brand/45 underline underline-offset-2">{token}</span>
            <ArrowUpRightIcon className="size-2.5 shrink-0 opacity-75" />
          </button>
        );
        lastIndex = tokenStart + token.length;
      }
      if (parts.length === 0) return raw;
      if (lastIndex < raw.length) parts.push(raw.slice(lastIndex));
      return parts;
    };

    return (
      <Message from="user" className={isFreshMount ? 'agy-msg-user-enter' : undefined}>
        <MessageContent from="user">
          <MessageAttachments attachments={msg.attachments} onOpenFile={openFilePreview} />
          {msg.text && (
            <div className="selectable leading-relaxed whitespace-pre-wrap">
              {renderUserTextWithSkillLinks(msg.text)}
            </div>
          )}
        </MessageContent>
        <MessageActions className="justify-end">
          {mode === 'main' && (
            <MessageAction
              tooltip="回退到此处"
              data-slot="rollback-turn-btn"
              onClick={() => openRollbackDialog(msg.id)}
            >
              <Undo2Icon className="size-3.5" />
            </MessageAction>
          )}
          {msg.text && (
            <MessageAction tooltip="复制消息" onClick={handleCopyUser}>
              {copiedMsg ? (
                <CheckIcon className="size-3.5 text-emerald-500" />
              ) : (
                <CopyIcon className="size-3.5" />
              )}
            </MessageAction>
          )}
        </MessageActions>
      </Message>
    );
  }

  const handleCopyResponse = () => {
    if (!fullMarkdownText) return;
    void navigator.clipboard.writeText(fullMarkdownText);
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 1500);
  };

  const hasOpenTool = parted.workItems.some(
    (w) =>
      w.type === 'tool_call' &&
      (w.status === 'pending' || w.status === 'in_progress' || w.status === 'running')
  );
  const hasOpenThought =
    (parted.trailingThought && !parted.trailingThought.endedAt) ||
    parted.workItems.some((w) => w.type === 'thought' && !w.endedAt);
  const hasPendingElicitation = parted.elicitations.some((e) => e.state === 'pending');

  const isWaitingBetweenSteps =
    Boolean(msg.streaming) &&
    !hasOpenTool &&
    !hasOpenThought &&
    !hasPendingElicitation &&
    parted.texts.length === 0;

  return (
    <Message from="assistant" className={isFreshMount ? 'agy-msg-assistant-enter' : undefined}>
      <MessageContent from="assistant">
        {/* 1. Native Antigravity Collapsible Work Activity Tree */}
        {parted.workItems.length > 0 && (
          <ActivityTree
            items={parted.workItems}
            startedAt={parted.workStart}
            endedAt={parted.workEnd}
            isStreaming={Boolean(msg.streaming && parted.texts.length === 0 && !parted.trailingThought)}
            onOpenFile={openFilePreview}
          />
        )}

        {/* 2. Execution Plan */}
        {parted.plans.map((p) => (
          <Plan key={p.id} entries={p.entries} isStreaming={Boolean(msg.streaming)} />
        ))}

        {/* 3. Human-in-the-Loop Confirmations (inline + persistent receipt) */}
        {parted.confirmations.map((cb) => (
          <Confirmation
            key={cb.id}
            state={cb.state}
            approved={cb.approved}
            selectedOptionName={cb.selectedOptionName}
            toolCall={cb.toolCall}
            options={cb.options}
            onSelect={(optId) => void resolvePermission(cb.requestId, optId)}
          />
        ))}

        {/* 3.5 Interactive Questions / MCP Elicitations (ask_question) */}
        {parted.elicitations.map((eb) => (
          <ElicitationCard
            key={eb.id}
            block={eb}
            onRespond={(resp, summary) => void resolveElicitation(eb.requestId, resp, summary)}
          />
        ))}

        {/* 4. Trailing Thought ("Thought for Xs ⌄") right above the final reply */}
        {parted.trailingThought && (
          <Reasoning
            key={parted.trailingThought.id}
            isStreaming={Boolean(msg.streaming && !parted.trailingThought.endedAt)}
            startedAt={parted.trailingThought.startedAt}
            endedAt={parted.trailingThought.endedAt}
          >
            <ReasoningTrigger />
            <ReasoningContent>{parted.trailingThought.text}</ReasoningContent>
          </Reasoning>
        )}

        {/* 5. Calm monochrome Thinking shimmer when waiting for model/next step */}
        {isWaitingBetweenSteps && (
          <div className="py-1 text-sm">
            <Shimmer>Thinking…</Shimmer>
          </div>
        )}

        {/* 6. Final Full-Width Markdown Reply (with smooth streaming & caret) */}
        {parted.texts.map((tb, idx) => (
          <MessageResponse
            key={tb.id}
            content={tb.text}
            isStreaming={Boolean(msg.streaming && idx === parted.texts.length - 1)}
            onOpenFile={openFilePreview}
          />
        ))}

        {msg.error && (
          <div className="border-destructive/40 bg-destructive/10 text-destructive dark:text-red-300 mt-1 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs">
            <AlertCircleIcon className="mt-0.5 size-3.5 shrink-0" />
            <span className="selectable">{msg.error}</span>
          </div>
        )}
      </MessageContent>

      {/* Quiet hover-only action icons */}
      {!msg.streaming && fullMarkdownText && (
        <MessageActions>
          <MessageAction tooltip="复制 Markdown" onClick={handleCopyResponse}>
            {copiedMsg ? (
              <CheckIcon className="size-3.5 text-emerald-500" />
            ) : (
              <CopyIcon className="size-3.5" />
            )}
          </MessageAction>
          {mode === 'btw' && onInsertToMainComposer && (
            <MessageAction
              tooltip="引用到主输入框"
              onClick={() => {
                onInsertToMainComposer(fullMarkdownText);
                setInsertedMsg(true);
                setTimeout(() => setInsertedMsg(false), 1500);
              }}
            >
              {insertedMsg ? (
                <CheckIcon className="size-3.5 text-emerald-500" />
              ) : (
                <CornerUpLeftIcon className="size-3.5" />
              )}
            </MessageAction>
          )}
          {mode === 'main' && (
            <>
              <MessageAction
                tooltip="重新生成"
                onClick={() => void regenerateAssistantMessage(msg.id)}
              >
                <RotateCcwIcon className="size-3.5" />
              </MessageAction>
              {conversationId && (
                <MessageAction
                  tooltip="分叉会话 (Fork)"
                  onClick={() => void forkConversation(conversationId)}
                >
                  <GitForkIcon className="size-3.5" />
                </MessageAction>
              )}
            </>
          )}
        </MessageActions>
      )}
    </Message>
  );
};
