import React from 'react';
import { CheckCircle2Icon, CheckIcon, ShieldAlertIcon, XCircleIcon, XIcon } from 'lucide-react';
import { DiffView } from '@/components/DiffView';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { AcpPermissionOption, AcpPermissionRequest, AcpToolDiffContent } from '@/types/acp';

export interface ConfirmationProps {
  state: 'approval-requested' | 'approval-responded';
  approved?: boolean;
  selectedOptionName?: string;
  toolCall: AcpPermissionRequest['toolCall'];
  options: AcpPermissionOption[];
  onSelect: (optionId: string | null) => void;
  className?: string;
}

export const Confirmation: React.FC<ConfirmationProps> = ({
  state,
  approved,
  selectedOptionName,
  toolCall,
  options,
  onSelect,
  className,
}) => {
  const diffs = (toolCall.content || []).filter(
    (c): c is AcpToolDiffContent =>
      typeof c === 'object' && c !== null && (c as { type?: string }).type === 'diff'
  );

  // Compact immutable receipt once user has responded
  if (state === 'approval-responded') {
    return (
      <div
        data-slot="confirmation"
        data-state={state}
        className={cn(
          'my-1.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs',
          approved
            ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
            : 'border-rose-500/30 bg-rose-500/8 text-rose-700 dark:text-rose-300',
          className
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {approved ? (
            <CheckCircle2Icon className="size-3.5 shrink-0" />
          ) : (
            <XCircleIcon className="size-3.5 shrink-0" />
          )}
          <span className="truncate font-medium">
            {toolCall.title || '权限请求'}
          </span>
        </div>
        <Badge variant={approved ? 'success' : 'destructive'} className="shrink-0">
          {selectedOptionName || (approved ? '已允许' : '已拒绝')}
        </Badge>
      </div>
    );
  }

  return (
    <Card
      data-slot="confirmation"
      data-state={state}
      className={cn('my-2 border-amber-500/45 py-4 shadow-md', className)}
    >
      <CardContent className="flex items-start gap-3 px-4">
        <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
          <ShieldAlertIcon className="size-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-center gap-2">
            <Badge variant="warning">需要权限审批</Badge>
            {toolCall.kind && (
              <Badge variant="secondary" className="font-mono text-[0.6875rem]">
                {toolCall.kind}
              </Badge>
            )}
          </div>

          <div className="text-foreground text-sm font-medium">
            {toolCall.title || '请求执行敏感操作'}
          </div>

          {toolCall.rawInput !== undefined && (
            <pre className="selectable border-border bg-muted/60 text-muted-foreground max-h-40 overflow-auto rounded-lg border p-2.5 font-mono text-[0.8125rem]">
              {typeof toolCall.rawInput === 'string'
                ? toolCall.rawInput
                : JSON.stringify(toolCall.rawInput, null, 2)}
            </pre>
          )}

          {diffs.length > 0 && (
            <div className="space-y-2">
              {diffs.map((d, i) => (
                <DiffView key={i} filePath={d.path} oldText={d.oldText} newText={d.newText} />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {options.map((opt) => {
              const isReject =
                opt.kind?.includes('reject') ||
                opt.optionId.includes('reject') ||
                opt.optionId.includes('deny');
              const isAlways = opt.kind?.includes('always') || opt.optionId.includes('always');
              return (
                <Button
                  key={opt.optionId}
                  type="button"
                  size="sm"
                  variant={isReject ? 'destructive' : isAlways ? 'default' : 'secondary'}
                  onClick={() => onSelect(opt.optionId)}
                >
                  {isReject ? <XIcon className="size-3.5" /> : <CheckIcon className="size-3.5" />}
                  {opt.name}
                </Button>
              );
            })}
            <Button type="button" size="sm" variant="ghost" onClick={() => onSelect(null)}>
              取消
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
