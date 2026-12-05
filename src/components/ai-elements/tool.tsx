import React, { useState } from 'react';
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleIcon,
  ClockIcon,
  CopyIcon,
  FileCodeIcon,
  FileEditIcon,
  GlobeIcon,
  Loader2Icon,
  SearchIcon,
  ShieldAlertIcon,
  SparklesIcon,
  TerminalIcon,
  WrenchIcon,
  XCircleIcon,
} from 'lucide-react';
import { DiffView } from '@/components/DiffView';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { AcpToolContentItem, AcpToolDiffContent, AcpToolLocation } from '@/types/acp';

export type ToolState =
  | 'input-streaming'
  | 'input-available'
  | 'approval-requested'
  | 'output-available'
  | 'output-error';

export function normalizeToolState(status?: string): ToolState {
  const s = (status || '').toLowerCase();
  if (s === 'approval-requested' || s === 'awaiting_approval') return 'approval-requested';
  if (s === 'completed' || s === 'done' || s === 'success') return 'output-available';
  if (s === 'failed' || s === 'error' || s === 'cancelled') return 'output-error';
  if (s === 'in_progress' || s === 'running') return 'input-available';
  return 'input-streaming';
}

export function ToolKindIcon({ kind, className }: { kind: string; className?: string }) {
  const k = kind.toLowerCase();
  if (k.includes('read')) return <FileCodeIcon className={cn('size-3.5 text-sky-500', className)} />;
  if (k.includes('edit') || k.includes('write')) {
    return <FileEditIcon className={cn('size-3.5 text-emerald-500', className)} />;
  }
  if (k.includes('exec') || k.includes('bash') || k.includes('term') || k.includes('cmd')) {
    return <TerminalIcon className={cn('size-3.5 text-amber-500', className)} />;
  }
  if (k.includes('search') || k.includes('grep') || k.includes('find')) {
    return <SearchIcon className={cn('size-3.5 text-purple-500', className)} />;
  }
  if (k.includes('fetch') || k.includes('web') || k.includes('browser')) {
    return <GlobeIcon className={cn('size-3.5 text-cyan-500', className)} />;
  }
  if (k.includes('think')) return <SparklesIcon className={cn('size-3.5 text-indigo-500', className)} />;
  return <WrenchIcon className={cn('text-muted-foreground size-3.5', className)} />;
}

export const ToolStatusBadge: React.FC<{ state: ToolState }> = ({ state }) => {
  switch (state) {
    case 'input-streaming':
      return (
        <Badge variant="secondary" className="h-5 gap-1 px-1.5 text-[0.6875rem]">
          <CircleIcon className="size-2.5" />
          Pending
        </Badge>
      );
    case 'input-available':
      return (
        <Badge variant="info" className="h-5 gap-1 px-1.5 text-[0.6875rem]">
          <ClockIcon className="size-2.5 animate-pulse" />
          Running
        </Badge>
      );
    case 'approval-requested':
      return (
        <Badge variant="warning" className="h-5 gap-1 px-1.5 text-[0.6875rem]">
          <ShieldAlertIcon className="size-2.5" />
          Approval
        </Badge>
      );
    case 'output-available':
      return (
        <Badge variant="success" className="h-5 gap-1 px-1.5 text-[0.6875rem]">
          <CheckCircle2Icon className="size-2.5" />
          Completed
        </Badge>
      );
    case 'output-error':
      return (
        <Badge variant="destructive" className="h-5 gap-1 px-1.5 text-[0.6875rem]">
          <XCircleIcon className="size-2.5" />
          Error
        </Badge>
      );
  }
};

export const Tool: React.FC<{
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ defaultOpen = false, className, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-slot="tool"
      className={cn(
        'border-border bg-card my-1.5 overflow-hidden rounded-xl border shadow-xs',
        className
      )}
    >
      {children}
    </Collapsible>
  );
};

export const ToolHeader: React.FC<{
  title: string;
  kind?: string;
  state: ToolState;
  locations?: AcpToolLocation[];
  durationMs?: number;
  className?: string;
}> = ({ title, kind = 'other', state, locations, durationMs, className }) => {
  const isActive = state === 'input-streaming' || state === 'input-available';
  return (
    <CollapsibleTrigger asChild>
      <button
        type="button"
        className={cn(
          'hover:bg-accent/50 flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors',
          className
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isActive ? (
            <Loader2Icon className="text-brand size-3.5 shrink-0 animate-spin" />
          ) : (
            <ToolKindIcon kind={kind} className="shrink-0" />
          )}
          {isActive ? (
            <Shimmer className="truncate font-medium">{title}</Shimmer>
          ) : (
            <span className="text-foreground truncate font-medium">{title}</span>
          )}
          {locations && locations.length > 0 && (
            <Badge variant="secondary" className="h-4.5 max-w-[180px] truncate px-1.5 font-mono text-[0.6875rem]">
              {locations[0].path.split('/').pop()}
              {locations[0].line ? `:${locations[0].line}` : ''}
            </Badge>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {durationMs !== undefined && durationMs > 0 && (
            <span className="text-muted-foreground font-mono text-[0.6875rem]">
              {(durationMs / 1000).toFixed(1)}s
            </span>
          )}
          <ToolStatusBadge state={state} />
          <ChevronDownIcon className="text-muted-foreground size-3.5" />
        </div>
      </button>
    </CollapsibleTrigger>
  );
};

export const ToolContent: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => (
  <CollapsibleContent>
    <div className={cn('border-border space-y-2.5 border-t p-3 text-xs', className)}>
      {children}
    </div>
  </CollapsibleContent>
);

export const ToolInput: React.FC<{ input: unknown }> = ({ input }) => {
  if (input === undefined) return null;
  return (
    <div>
      <div className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
        Parameters
      </div>
      <pre className="selectable border-border bg-muted/60 text-muted-foreground max-h-48 overflow-auto rounded-lg border p-2.5 font-mono text-xs">
        {typeof input === 'string' ? input : JSON.stringify(input, null, 2)}
      </pre>
    </div>
  );
};

export const InlineTerminalOutput: React.FC<{
  command?: string;
  output: string;
  isError?: boolean;
}> = ({ command, output, isError }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="selectable border-border overflow-hidden rounded-lg border bg-zinc-950 text-zinc-100">
      <div className="flex items-center justify-between border-b border-white/10 bg-zinc-900/90 px-3 py-1.5 text-xs text-zinc-400">
        <div className="flex min-w-0 items-center gap-1.5 font-mono">
          <TerminalIcon className="size-3 shrink-0 text-amber-400" />
          <span className="truncate">{command || 'terminal'}</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            void navigator.clipboard.writeText(output);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
          className="h-5 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
        >
          {copied ? <CheckCircle2Icon className="size-3 text-emerald-400" /> : <CopyIcon className="size-3" />}
        </Button>
      </div>
      <pre
        className={cn(
          'max-h-60 overflow-auto p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap',
          isError ? 'text-rose-300' : 'text-zinc-200'
        )}
      >
        {output}
      </pre>
    </div>
  );
};

export const ToolOutput: React.FC<{
  kind?: string;
  rawInput?: unknown;
  rawOutput?: unknown;
  content?: AcpToolContentItem[];
  isError?: boolean;
}> = ({ kind = '', rawInput, rawOutput, content, isError }) => {
  const diffs = (content || []).filter(
    (c): c is AcpToolDiffContent =>
      typeof c === 'object' && c !== null && (c as { type?: string }).type === 'diff'
  );

  const textOutputs = (content || [])
    .map((c) => {
      if (typeof c !== 'object' || c === null) return '';
      const item = c as { type?: string; text?: string; content?: { text?: string } };
      if (item.type === 'diff') return '';
      return item.content?.text || item.text || '';
    })
    .filter(Boolean);

  const outputText =
    textOutputs.length > 0
      ? textOutputs.join('\n')
      : rawOutput !== undefined
      ? typeof rawOutput === 'string'
        ? rawOutput
        : JSON.stringify(rawOutput, null, 2)
      : '';

  const k = kind.toLowerCase();
  const isTerminalKind =
    k.includes('exec') || k.includes('bash') || k.includes('term') || k.includes('cmd');
  const cmdHint =
    rawInput && typeof rawInput === 'object'
      ? String(
          (rawInput as Record<string, unknown>).CommandLine ||
            (rawInput as Record<string, unknown>).command ||
            ''
        )
      : '';

  if (diffs.length === 0 && !outputText) return null;

  return (
    <div className="space-y-2">
      {diffs.length > 0 && (
        <div className="space-y-2">
          {diffs.map((d, idx) => (
            <DiffView key={idx} filePath={d.path} oldText={d.oldText} newText={d.newText} />
          ))}
        </div>
      )}

      {outputText && (
        isTerminalKind ? (
          <InlineTerminalOutput command={cmdHint} output={outputText} isError={isError} />
        ) : (
          <div>
            <div className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
              {isError ? 'Error Output' : 'Result'}
            </div>
            <pre
              className={cn(
                'selectable max-h-60 overflow-auto rounded-lg border p-2.5 font-mono text-xs whitespace-pre-wrap',
                isError
                  ? 'border-destructive/40 bg-destructive/10 text-destructive dark:text-red-300'
                  : 'border-border bg-muted/60 text-muted-foreground'
              )}
            >
              {outputText}
            </pre>
          </div>
        )
      )}
    </div>
  );
};
