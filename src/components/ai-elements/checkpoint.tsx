import React from 'react';
import { BookmarkIcon, GitForkIcon, Undo2Icon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export interface CheckpointProps {
  label?: string;
  onFork?: () => void;
  onRollback?: () => void;
  className?: string;
}

export const Checkpoint: React.FC<CheckpointProps> = ({
  label = 'Checkpoint · 文件已变更',
  onFork,
  onRollback,
  className,
}) => (
  <div
    data-slot="checkpoint"
    className={cn('text-muted-foreground my-2 flex items-center gap-2 text-xs', className)}
  >
    <BookmarkIcon className="size-3 shrink-0 opacity-70" />
    <span className="shrink-0">{label}</span>
    <Separator className="flex-1" />
    {onRollback && (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onRollback}
            className="text-muted-foreground hover:text-foreground h-6 gap-1 px-2 text-xs"
          >
            <Undo2Icon className="size-3" />
            回退
          </Button>
        </TooltipTrigger>
        <TooltipContent>回退到该轮修改之前</TooltipContent>
      </Tooltip>
    )}
    {onFork && (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onFork}
            className="text-muted-foreground hover:text-foreground h-6 gap-1 px-2 text-xs"
          >
            <GitForkIcon className="size-3" />
            分叉会话
          </Button>
        </TooltipTrigger>
        <TooltipContent>从当前节点分叉出新会话</TooltipContent>
      </Tooltip>
    )}
  </div>
);
