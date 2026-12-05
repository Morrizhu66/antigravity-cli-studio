import type {
  ConversationMessage,
  ConversationRecord,
  TurnBlock,
} from '../types/ipc';

const OPEN_TOOL_STATUSES = new Set(['pending', 'in_progress', 'running']);

export function finalizeMessageBlocks(
  blocks: TurnBlock[] | undefined,
  endedAtMs: number
): { blocks: TurnBlock[]; changed: boolean } {
  if (!blocks || blocks.length === 0) {
    return { blocks: blocks || [], changed: false };
  }

  let changed = false;
  const next = blocks.map((b): TurnBlock => {
    if (b.type === 'thought' && !b.endedAt) {
      changed = true;
      return {
        ...b,
        endedAt: Math.max(b.startedAt || endedAtMs, endedAtMs),
      };
    }
    if (b.type === 'tool_call' && OPEN_TOOL_STATUSES.has(b.status)) {
      changed = true;
      return {
        ...b,
        status: 'failed',
        endedAt: b.endedAt || Math.max(b.startedAt || endedAtMs, endedAtMs),
      };
    }
    if (b.type === 'confirmation' && b.state === 'approval-requested') {
      changed = true;
      return {
        ...b,
        state: 'approval-responded',
        approved: false,
        respondedAt: endedAtMs,
      };
    }
    if (b.type === 'elicitation' && b.state === 'pending') {
      changed = true;
      return {
        ...b,
        state: 'responded',
        action: 'cancel',
        respondedAt: endedAtMs,
      };
    }
    return b;
  });

  return { blocks: changed ? next : blocks, changed };
}

export function messageHasOpenState(msg: ConversationMessage): boolean {
  if (msg.streaming) return true;
  return Boolean(
    msg.blocks?.some(
      (b) =>
        (b.type === 'thought' && !b.endedAt) ||
        (b.type === 'tool_call' && OPEN_TOOL_STATUSES.has(b.status)) ||
        (b.type === 'confirmation' && b.state === 'approval-requested') ||
        (b.type === 'elicitation' && b.state === 'pending')
    )
  );
}

export function finalizeInterruptedMessage(
  msg: ConversationMessage,
  endedAtMs: number,
  opts?: { stopReason?: string; error?: string }
): ConversationMessage {
  const { blocks, changed } = finalizeMessageBlocks(msg.blocks, endedAtMs);
  if (!msg.streaming && !changed && opts?.stopReason === undefined && opts?.error === undefined) {
    return msg;
  }
  return {
    ...msg,
    blocks,
    streaming: false,
    stopReason: opts?.stopReason ?? msg.stopReason ?? 'cancelled',
    error: opts?.error !== undefined ? opts.error : msg.error,
  };
}

export function computeOrphanEndedAt(
  conv: Pick<ConversationRecord, 'updatedAt'>,
  msg: ConversationMessage
): number {
  let latestBlockTs = msg.createdAt || 0;
  if (typeof msg.lastStepEndedAt === 'number' && Number.isFinite(msg.lastStepEndedAt)) {
    latestBlockTs = Math.max(latestBlockTs, msg.lastStepEndedAt);
  }
  for (const b of msg.blocks || []) {
    if (b.type === 'thought' || b.type === 'tool_call') {
      if (typeof b.startedAt === 'number' && Number.isFinite(b.startedAt)) {
        latestBlockTs = Math.max(latestBlockTs, b.startedAt);
      }
      if (typeof b.endedAt === 'number' && Number.isFinite(b.endedAt)) {
        latestBlockTs = Math.max(latestBlockTs, b.endedAt);
      }
    } else if ((b.type === 'confirmation' || b.type === 'elicitation') && b.respondedAt) {
      latestBlockTs = Math.max(latestBlockTs, b.respondedAt);
    }
  }
  const convUpdatedMs = Date.parse(conv.updatedAt);
  if (Number.isFinite(convUpdatedMs) && convUpdatedMs >= latestBlockTs) {
    return convUpdatedMs;
  }
  return latestBlockTs > 0 ? latestBlockTs : Date.now();
}

export function sanitizeLoadedConversations(conversations: ConversationRecord[]): {
  conversations: ConversationRecord[];
  changed: boolean;
} {
  let anyChanged = false;
  const nextConversations = conversations.map((conv) => {
    let convChanged = false;
    const nextMessages = (conv.messages || []).map((m) => {
      if (!messageHasOpenState(m)) return m;
      convChanged = true;
      anyChanged = true;
      const orphanEndedAt = computeOrphanEndedAt(conv, m);
      return finalizeInterruptedMessage(m, orphanEndedAt, {
        stopReason: m.stopReason || 'interrupted',
        error:
          m.error ||
          (m.streaming
            ? '本次生成因应用重启或连接中断而停止，可直接继续发送消息恢复。'
            : undefined),
      });
    });
    return convChanged ? { ...conv, messages: nextMessages } : conv;
  });
  return {
    conversations: anyChanged ? nextConversations : conversations,
    changed: anyChanged,
  };
}
