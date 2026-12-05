import React, { useState } from 'react';
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleIcon,
  ListChecksIcon,
  Loader2Icon,
} from 'lucide-react';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { AcpPlanEntry } from '@/types/acp';

export const Plan: React.FC<{
  entries: AcpPlanEntry[];
  isStreaming?: boolean;
  defaultOpen?: boolean;
  className?: string;
}> = ({ entries, isStreaming = false, defaultOpen = true, className }) => {
  const [open, setOpen] = useState(defaultOpen);
  const completedCount = entries.filter((e) => e.status === 'completed').length;
  const totalCount = entries.length;
  const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <Card
      data-slot="plan"
      className={cn('my-2 gap-0 overflow-hidden py-0 shadow-xs', className)}
    >
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="hover:bg-accent/40 flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors"
          >
            <div className="flex items-center gap-2">
              <ListChecksIcon className="text-brand size-4 shrink-0" />
              {isStreaming ? (
                <Shimmer className="text-xs font-semibold">Execution Plan</Shimmer>
              ) : (
                <span className="text-foreground text-xs font-semibold">Execution Plan</span>
              )}
              <Badge variant="secondary" className="h-4.5 px-1.5 font-mono text-[0.6875rem]">
                {completedCount}/{totalCount}
              </Badge>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="bg-muted h-1.5 w-20 overflow-hidden rounded-full">
                <div
                  className="bg-brand h-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <ChevronDownIcon
                className={cn(
                  'text-muted-foreground size-3.5 transition-transform',
                  open && 'rotate-180'
                )}
              />
            </div>
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <div className="border-border space-y-1.5 border-t px-3.5 py-3">
            {entries.map((entry, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs">
                {entry.status === 'completed' ? (
                  <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-emerald-500" />
                ) : entry.status === 'in_progress' ? (
                  <Loader2Icon className="text-brand mt-0.5 size-3.5 shrink-0 animate-spin" />
                ) : (
                  <CircleIcon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                )}
                <span
                  className={cn(
                    'leading-relaxed',
                    entry.status === 'completed'
                      ? 'text-muted-foreground line-through'
                      : 'text-foreground'
                  )}
                >
                  {entry.content}
                </span>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};
