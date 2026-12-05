import React, { useEffect, useState } from 'react';
import {
  AlertTriangleIcon,
  ChevronDownIcon,
  CornerDownLeftIcon,
  FileDiffIcon,
  RotateCcwIcon,
} from 'lucide-react';
import { DiffView } from '@/components/DiffView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';
import type { CheckpointDiffResult } from '@/types/ipc';

export const RollbackDialog: React.FC = () => {
  const {
    activeConversation,
    rollbackTargetMsgId,
    closeRollbackDialog,
    rollbackToMessage,
  } = useStudio();

  const [diffInfo, setDiffInfo] = useState<CheckpointDiffResult | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [restoreFiles, setRestoreFiles] = useState(true);
  const [restorePrompt, setRestorePrompt] = useState(true);
  const [rollingBack, setRollingBack] = useState(false);
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [expandedDiff, setExpandedDiff] = useState<{
    oldText: string;
    newText: string;
    rawDiff: string;
  } | null>(null);

  const open = Boolean(rollbackTargetMsgId && activeConversation);
  const targetIdx =
    activeConversation && rollbackTargetMsgId
      ? activeConversation.messages.findIndex((m) => m.id === rollbackTargetMsgId)
      : -1;
  const targetMsg =
    targetIdx >= 0 && activeConversation ? activeConversation.messages[targetIdx] : undefined;
  const checkpoint = targetMsg?.checkpoint;
  const rewoundTurns =
    targetIdx >= 0 && activeConversation
      ? activeConversation.messages.slice(targetIdx).filter((m) => m.role === 'user').length
      : 0;

  useEffect(() => {
    if (!open || !activeConversation || !targetMsg) {
      setDiffInfo(null);
      setExpandedFile(null);
      setExpandedDiff(null);
      setRollingBack(false);
      return;
    }

    setRestorePrompt(true);
    setExpandedFile(null);
    setExpandedDiff(null);

    if (!checkpoint?.fsSnapshotBefore) {
      setDiffInfo({ files: [], totalInsertions: 0, totalDeletions: 0 });
      setRestoreFiles(false);
      setLoadingDiff(false);
      return;
    }

    let alive = true;
    setLoadingDiff(true);
    void window.agyStudio
      .checkpointDiff(
        activeConversation.projectPath,
        checkpoint.fsSnapshotBefore,
        checkpoint.gitBranchBefore,
        checkpoint.gitHeadBefore
      )
      .then((res) => {
        if (!alive) return;
        setDiffInfo(res);
        setRestoreFiles(res.files.length > 0 && !res.branchMismatch);
      })
      .catch(() => {
        if (!alive) return;
        setDiffInfo({ files: [], totalInsertions: 0, totalDeletions: 0 });
        setRestoreFiles(false);
      })
      .finally(() => {
        if (alive) setLoadingDiff(false);
      });

    return () => {
      alive = false;
    };
  }, [
    open,
    activeConversation,
    targetMsg,
    checkpoint?.fsSnapshotBefore,
    checkpoint?.gitBranchBefore,
    checkpoint?.gitHeadBefore,
  ]);

  const toggleFileDiff = async (relPath: string) => {
    if (!activeConversation || !checkpoint?.fsSnapshotBefore) return;
    if (expandedFile === relPath) {
      setExpandedFile(null);
      setExpandedDiff(null);
      return;
    }
    setExpandedFile(relPath);
    setExpandedDiff(null);
    try {
      const d = await window.agyStudio.checkpointFileDiff(
        activeConversation.projectPath,
        checkpoint.fsSnapshotBefore,
        relPath
      );
      setExpandedDiff(d);
    } catch {
      setExpandedDiff({ oldText: '', newText: '', rawDiff: '' });
    }
  };

  const handleConfirm = async () => {
    if (!activeConversation || !rollbackTargetMsgId || rollingBack) return;
    setRollingBack(true);
    try {
      await rollbackToMessage(activeConversation.id, rollbackTargetMsgId, {
        restoreFiles: Boolean(checkpoint?.fsSnapshotBefore && diffInfo && diffInfo.files.length > 0 && restoreFiles),
        restorePromptToComposer: restorePrompt,
      });
    } finally {
      setRollingBack(false);
    }
  };

  // Support pressing Enter inside modal to confirm quickly (like native Antigravity)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !rollingBack && !loadingDiff) {
        e.preventDefault();
        void handleConfirm();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rollingBack, loadingDiff, restoreFiles, restorePrompt, diffInfo]);

  const hasFsSnapshot = Boolean(checkpoint?.fsSnapshotBefore);
  const changedFiles = diffInfo?.files || [];
  const hasFileChanges = hasFsSnapshot && changedFiles.length > 0;
  const isLegacyTurn = !checkpoint?.acpSessionIdBefore;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !rollingBack && closeRollbackDialog()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <RotateCcwIcon className="text-brand size-4" />
            确认回退
          </DialogTitle>
          <DialogDescription>
            将撤回此轮及之后的 {rewoundTurns} 轮对话，原分支会自动保留并支持一键撤销回退。
          </DialogDescription>
        </DialogHeader>

        {/* Target User Prompt Preview */}
        {targetMsg?.text && (
          <div className="border-border bg-muted/40 text-foreground/90 line-clamp-2 rounded-lg border px-3 py-2 text-xs leading-relaxed">
            “{targetMsg.text}”
          </div>
        )}

        {/* File Change Summary */}
        <div className="space-y-2.5">
          {loadingDiff ? (
            <div className="text-muted-foreground flex items-center gap-2 py-2 text-xs">
              <Spinner className="size-3.5" />
              正在检查工作区文件改动…
            </div>
          ) : !hasFsSnapshot ? (
            <div className="text-muted-foreground text-xs">
              该轮次早于检查点机制启用，无磁盘快照记录，仅支持回退对话上下文。
            </div>
          ) : changedFiles.length === 0 ? (
            <div className="text-muted-foreground text-xs">
              该操作及之后未产生代码或文件内容改动。
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-foreground flex items-center gap-1.5 font-medium">
                  <FileDiffIcon className="text-muted-foreground size-3.5" />
                  受影响文件（{changedFiles.length} 个）
                </span>
                <span className="font-mono text-xs">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{diffInfo?.totalInsertions || 0}
                  </span>{' '}
                  <span className="text-destructive">-{diffInfo?.totalDeletions || 0}</span>
                </span>
              </div>

              <div className="border-border max-h-52 space-y-1 overflow-y-auto rounded-lg border p-1.5">
                {changedFiles.map((f) => {
                  const isOpen = expandedFile === f.path;
                  return (
                    <div key={f.path} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => void toggleFileDiff(f.path)}
                        className="hover:bg-accent/60 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <ChevronDownIcon
                            className={cn(
                              'text-muted-foreground size-3 shrink-0 transition-transform',
                              isOpen ? 'rotate-0' : '-rotate-90'
                            )}
                          />
                          <Badge
                            variant={
                              f.status === 'A'
                                ? 'destructive'
                                : f.status === 'D'
                                ? 'success'
                                : 'warning'
                            }
                            className="h-4.5 px-1.5 font-mono text-[0.6875rem]"
                          >
                            {f.status === 'A' ? '删新建' : f.status === 'D' ? '复已删' : '还原'}
                          </Badge>
                          <span className="text-foreground truncate font-mono">{f.path}</span>
                        </div>
                        <span className="text-muted-foreground shrink-0 font-mono text-[0.6875rem]">
                          {f.insertions > 0 && `+${f.insertions} `}
                          {f.deletions > 0 && `-${f.deletions}`}
                        </span>
                      </button>
                      {isOpen && expandedDiff && (
                        <div className="px-1 pb-1">
                          <DiffView
                            filePath={f.path}
                            oldText={expandedDiff.oldText}
                            newText={expandedDiff.newText}
                            rawDiff={expandedDiff.rawDiff}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Cross-branch / Manual Git Commit Safety Warning (Pi-Rewind guardrail) */}
          {(diffInfo?.branchMismatch || diffInfo?.headMoved) && hasFileChanges && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
              <div>
                {diffInfo.branchMismatch
                  ? `检测到工作区 Git 分支已从 ${checkpoint?.gitBranchBefore} 切换为 ${diffInfo.currentGitBranch}，已默认取消文件恢复以防跨分支覆盖。`
                  : '检测到期间存在手动 Git 提交（HEAD 已移动），请确认是否仍需恢复工作区文件。'}
              </div>
            </div>
          )}

          {isLegacyTurn && targetIdx > 0 && (
            <div className="text-muted-foreground text-xs">
              提示：此早期轮次将自动新建干净会话并摘要保留前序对话上下文。
            </div>
          )}
        </div>

        {/* Checkboxes (matching Antigravity native modal) */}
        <div className="space-y-2.5 pt-1">
          <label
            className={cn(
              'flex items-center gap-2.5 text-sm select-none',
              hasFileChanges ? 'cursor-pointer text-foreground' : 'cursor-not-allowed text-muted-foreground opacity-60'
            )}
          >
            <Checkbox
              checked={hasFileChanges && restoreFiles}
              disabled={!hasFileChanges}
              onCheckedChange={(v) => setRestoreFiles(v)}
            />
            <span>恢复文件内容改动</span>
          </label>

          <label className="text-foreground flex cursor-pointer items-center gap-2.5 text-sm select-none">
            <Checkbox
              checked={restorePrompt}
              onCheckedChange={(v) => setRestorePrompt(v)}
            />
            <span>将该条提示词填回输入框（便于微调重发）</span>
          </label>
        </div>

        <DialogFooter className="pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={rollingBack}
            onClick={closeRollbackDialog}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="brand"
            disabled={rollingBack || loadingDiff}
            onClick={() => void handleConfirm()}
          >
            {rollingBack ? (
              <>
                <Spinner className="size-3.5" />
                正在回退…
              </>
            ) : (
              <>
                <span>回退到此处</span>
                <CornerDownLeftIcon className="size-3.5" />
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
