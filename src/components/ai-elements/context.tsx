import React from 'react';
import { Button } from '@/components/ui/button';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Separator } from '@/components/ui/separator';
import type { AcpPromptUsage } from '@/types/acp';

function formatTokens(n?: number): string {
  if (n === undefined || n === null) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export interface ContextProps {
  usedTokens?: number;
  maxTokens?: number;
  usage?: AcpPromptUsage;
}

export const Context: React.FC<ContextProps> = ({ usedTokens, maxTokens, usage }) => {
  if (usedTokens === undefined || !maxTokens) return null;
  const pct = Math.min(100, Math.max(0, (usedTokens / maxTokens) * 100));
  const r = 6.5;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - pct / 100);

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-muted-foreground hover:text-foreground h-6.5 gap-1.5 px-2 font-mono text-xs"
        >
          <svg width="16" height="16" viewBox="0 0 18 18" className="-rotate-90">
            <circle
              cx="9"
              cy="9"
              r={r}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.2"
              strokeWidth="2.2"
            />
            <circle
              cx="9"
              cy="9"
              r={r}
              fill="none"
              stroke={pct > 80 ? 'var(--destructive)' : 'var(--brand)'}
              strokeWidth="2.2"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
          <span>{pct.toFixed(1)}%</span>
        </Button>
      </HoverCardTrigger>

      <HoverCardContent align="end" className="w-64 space-y-2.5 p-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Context Window</span>
            <span className="text-muted-foreground font-mono">
              {formatTokens(usedTokens)} / {formatTokens(maxTokens)}
            </span>
          </div>
          <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
            <div
              className="bg-brand h-full transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {usage && (
          <>
            <Separator />
            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Input</span>
                <span className="font-mono">{formatTokens(usage.inputTokens)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Output</span>
                <span className="font-mono">{formatTokens(usage.outputTokens)}</span>
              </div>
              {usage.thoughtTokens ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Reasoning</span>
                  <span className="font-mono">{formatTokens(usage.thoughtTokens)}</span>
                </div>
              ) : null}
              {usage.cachedReadTokens ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Cache Read</span>
                  <span className="font-mono">{formatTokens(usage.cachedReadTokens)}</span>
                </div>
              ) : null}
            </div>
          </>
        )}
      </HoverCardContent>
    </HoverCard>
  );
};
