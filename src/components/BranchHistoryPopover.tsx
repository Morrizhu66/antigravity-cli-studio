import React, { useState } from 'react';
import { HistoryIcon, RotateCwIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useStudio } from '@/store/StudioContext';

function formatBranchTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const BranchHistoryPopover: React.FC = () => {
  const { activeConversation, switchConversationBranch } = useStudio();
  const [open, setOpen] = useState(false);
  const [restoreFiles, setRestoreFiles] = useState(true);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  const branches = activeConversation?.branches || [];
  if (!activeConversation || branches.length === 0) return null;

  const currentTurns = activeConversation.messages.filter((m) => m.role === 'user').length;

  const handleSwitch = async (branchId: string) => {
    setSwitchingId(branchId);
    try {
      await switchConversationBranch(activeConversation.id, branchId, restoreFiles);
      setOpen(false);
    } finally {
      setSwitchingId(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="app-no-drag text-muted-foreground hover:text-foreground h-7 gap-1 px-2 text-xs font-medium"
            >
              <HistoryIcon className="size-3.5" />
              <span className="font-mono text-xs">{branches.length}</span>
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>回退分支与时间线（Pi 式无损切换）</TooltipContent>
      </Tooltip>

      <PopoverContent align="center" className="w-80 space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <span className="text-foreground text-xs font-semibold">会话时间线分支</span>
          <Badge variant="secondary" className="font-mono text-[0.6875rem]">
            当前 {currentTurns} 轮
          </Badge>
        </div>

        <label className="text-muted-foreground flex cursor-pointer items-center gap-2 text-xs select-none">
          <Checkbox checked={restoreFiles} onCheckedChange={(v) => setRestoreFiles(v)} />
          <span>切回分支时同步恢复对应文件快照</span>
        </label>

        <Separator />

        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
          {branches.map((br) => (
            <button
              key={br.id}
              type="button"
              disabled={switchingId !== null}
              onClick={() => void handleSwitch(br.id)}
              className="border-border/70 hover:border-brand/50 hover:bg-accent/50 flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-50"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="text-foreground line-clamp-2 text-xs font-medium leading-snug">
                  {br.label}
                </div>
                <div className="text-muted-foreground flex items-center gap-1.5 font-mono text-[0.6875rem]">
                  <span>{formatBranchTime(br.createdAt)}</span>
                  {br.fsSnapshot && <span>· 含文件快照</span>}
                </div>
              </div>
              <RotateCwIcon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};
