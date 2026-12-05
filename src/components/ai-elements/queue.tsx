import React, { useState } from 'react';
import { ChevronDownIcon, ClockIcon, ListOrderedIcon, Trash2Icon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { QueuedPromptItem } from '@/types/ipc';

export const Queue: React.FC<{
  items: QueuedPromptItem[];
  onRemove: (id: string) => void;
  onClear?: () => void;
  className?: string;
}> = ({ items, onRemove, onClear, className }) => {
  const [open, setOpen] = useState(true);
  if (items.length === 0) return null;

  return (
    <Card
      data-slot="queue"
      className={cn('mb-2 gap-0 overflow-hidden py-0 shadow-xs', className)}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-center justify-between px-3 py-1.5">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-2 text-xs font-medium"
            >
              <ListOrderedIcon className="text-brand size-3.5" />
              <span>等待执行队列</span>
              <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[0.6875rem]">
                {items.length}
              </Badge>
              <ChevronDownIcon className={cn('size-3 transition-transform', open && 'rotate-180')} />
            </button>
          </CollapsibleTrigger>
          {onClear && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onClear}
              className="text-muted-foreground h-5.5 px-2 text-xs"
            >
              清空
            </Button>
          )}
        </div>

        <CollapsibleContent>
          <div className="border-border divide-y border-t">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="group flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ClockIcon className="text-muted-foreground size-3 shrink-0" />
                  <span className="text-muted-foreground font-mono text-[0.6875rem]">#{idx + 1}</span>
                  <span className="text-foreground truncate">{item.text || '(仅附件)'}</span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => onRemove(item.id)}
                  className="text-muted-foreground hover:text-destructive size-5.5 shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <Trash2Icon className="size-3" />
                </Button>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
