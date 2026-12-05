import React, { useState } from 'react';
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  DotIcon,
  Loader2Icon,
  SparklesIcon,
  XCircleIcon,
} from 'lucide-react';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Badge } from '@/components/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

export const ChainOfThought: React.FC<{
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ defaultOpen = true, className, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-slot="chain-of-thought"
      className={cn('border-border bg-card my-1.5 rounded-xl border px-3 py-2 shadow-xs', className)}
    >
      {children}
    </Collapsible>
  );
};

export const ChainOfThoughtHeader: React.FC<{
  stepCount: number;
  isStreaming?: boolean;
  title?: string;
  className?: string;
}> = ({ stepCount, isStreaming = false, title, className }) => (
  <CollapsibleTrigger asChild>
    <button
      type="button"
      className={cn(
        'text-muted-foreground hover:text-foreground flex w-full cursor-pointer items-center justify-between gap-2 py-0.5 text-xs font-medium transition-colors',
        className
      )}
    >
      <div className="flex items-center gap-2">
        <SparklesIcon className="text-brand size-3.5" />
        {isStreaming ? (
          <Shimmer>{title || `正在执行多步操作 (${stepCount} 步)…`}</Shimmer>
        ) : (
          <span>{title || `执行链路 · ${stepCount} 个步骤`}</span>
        )}
      </div>
      <ChevronDownIcon className="size-3.5" />
    </button>
  </CollapsibleTrigger>
);

export const ChainOfThoughtContent: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => (
  <CollapsibleContent>
    <div className={cn('mt-2.5 space-y-2 pl-1', className)}>{children}</div>
  </CollapsibleContent>
);

export const ChainOfThoughtStep: React.FC<{
  icon?: React.ReactNode;
  label: React.ReactNode;
  description?: string;
  status?: 'complete' | 'active' | 'pending' | 'error';
  badges?: string[];
  children?: React.ReactNode;
}> = ({ icon, label, description, status = 'complete', badges, children }) => (
  <div className="relative flex gap-2.5 text-xs">
    {/* Vertical timeline rail */}
    <div className="flex flex-col items-center">
      <div
        className={cn(
          'bg-muted flex size-5 shrink-0 items-center justify-center rounded-full border',
          status === 'active' && 'border-brand/60 bg-brand/10',
          status === 'complete' && 'border-emerald-500/40 bg-emerald-500/10',
          status === 'error' && 'border-destructive/50 bg-destructive/10'
        )}
      >
        {icon ||
          (status === 'active' ? (
            <Loader2Icon className="text-brand size-3 animate-spin" />
          ) : status === 'complete' ? (
            <CheckCircle2Icon className="size-3 text-emerald-500" />
          ) : status === 'error' ? (
            <XCircleIcon className="text-destructive size-3" />
          ) : (
            <DotIcon className="text-muted-foreground size-3.5" />
          ))}
      </div>
      <div className="bg-border mt-1 w-px flex-1" />
    </div>

    <div className="min-w-0 flex-1 pb-2">
      <div className="text-foreground flex flex-wrap items-center gap-1.5 font-medium">
        {status === 'active' && typeof label === 'string' ? <Shimmer>{label}</Shimmer> : label}
        {badges?.map((b, i) => (
          <Badge key={i} variant="secondary" className="h-4 px-1.5 font-mono text-[0.6875rem]">
            {b}
          </Badge>
        ))}
      </div>
      {description && <div className="text-muted-foreground mt-0.5 text-xs">{description}</div>}
      {children && <div className="mt-1.5">{children}</div>}
    </div>
  </div>
);
