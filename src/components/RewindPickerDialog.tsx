import React from 'react';
import { HistoryIcon, RotateCcwIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useStudio } from '@/store/StudioContext';

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const RewindPickerDialog: React.FC = () => {
  const {
    activeConversation,
    rewindPickerOpen,
    setRewindPickerOpen,
    openRollbackDialog,
  } = useStudio();

  const userTurns = (activeConversation?.messages || [])
    .map((m, idx) => ({ msg: m, msgIndex: idx }))
    .filter((item) => item.msg.role === 'user');

  return (
    <Dialog open={rewindPickerOpen} onOpenChange={setRewindPickerOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <HistoryIcon className="text-brand size-4" />
            选择要回退的轮次 (Rewind)
          </DialogTitle>
          <DialogDescription>
            选择任意一轮，将对话上下文与文件改动回退到该条指令发送之前（快捷键：连按两次 Esc 或 /rewind）。
          </DialogDescription>
        </DialogHeader>

        {userTurns.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center text-xs">
            当前会话还没有可回退的历史轮次
          </div>
        ) : (
          <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {[...userTurns].reverse().map((item, revIdx) => {
              const turnNumber = userTurns.length - revIdx;
              const hasFs = Boolean(item.msg.checkpoint?.fsSnapshotBefore);
              const hasNativeFork = Boolean(item.msg.checkpoint?.acpSessionIdBefore);
              return (
                <button
                  key={item.msg.id}
                  type="button"
                  onClick={() => {
                    setRewindPickerOpen(false);
                    openRollbackDialog(item.msg.id);
                  }}
                  className="border-border/80 hover:border-brand/50 hover:bg-accent/50 flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-all"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="font-mono text-[0.6875rem]">
                        第 {turnNumber} 轮
                      </Badge>
                      <span className="text-muted-foreground font-mono text-[0.6875rem]">
                        {formatTime(item.msg.createdAt)}
                      </span>
                      {hasFs && (
                        <Badge variant="outline" className="text-[0.6875rem]">
                          含文件快照
                        </Badge>
                      )}
                      {hasNativeFork && (
                        <Badge variant="outline" className="text-[0.6875rem]">
                          精确上下文
                        </Badge>
                      )}
                    </div>
                    <div className="text-foreground line-clamp-2 text-xs leading-relaxed">
                      {item.msg.text || '（附件消息）'}
                    </div>
                  </div>
                  <RotateCcwIcon className="text-muted-foreground mt-1 size-3.5 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
