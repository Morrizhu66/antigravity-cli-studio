import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { Shimmer } from '@/components/ai-elements/shimmer';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

interface ReasoningContextValue {
  isStreaming: boolean;
  isOpen: boolean;
  durationSec: string | null;
}

const ReasoningCtx = createContext<ReasoningContextValue>({
  isStreaming: false,
  isOpen: false,
  durationSec: null,
});

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec || 1}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

/**
 * Smoothly reveals newly arrived thought summary characters via requestAnimationFrame
 * so thinking prose flows naturally instead of flashing in one frame, while already
 * completed historical thoughts appear instantly.
 */
function useSmoothReveal(fullText: string, animate: boolean): string {
  const wasEverAnimatingRef = useRef(animate);
  if (animate) wasEverAnimatingRef.current = true;

  const [visibleLen, setVisibleLen] = useState(() => (animate ? 0 : fullText.length));
  const visibleRef = useRef(visibleLen);
  visibleRef.current = visibleLen;

  const targetRef = useRef(fullText);
  targetRef.current = fullText;

  const animateRef = useRef(animate);
  animateRef.current = animate;

  useEffect(() => {
    if (!wasEverAnimatingRef.current) {
      if (visibleRef.current !== fullText.length) {
        visibleRef.current = fullText.length;
        setVisibleLen(fullText.length);
      }
      return;
    }

    if (visibleRef.current >= fullText.length) {
      if (visibleRef.current > fullText.length) {
        visibleRef.current = fullText.length;
        setVisibleLen(fullText.length);
      }
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const targetLen = targetRef.current.length;
      const cur = visibleRef.current;
      if (cur >= targetLen) return;

      if (now - lastTime >= 26) {
        lastTime = now;
        const backlog = targetLen - cur;
        const inc = animateRef.current
          ? Math.max(3, Math.ceil(backlog * 0.16))
          : Math.max(6, Math.ceil(backlog * 0.35));
        const next = Math.min(targetLen, cur + inc);
        visibleRef.current = next;
        setVisibleLen(next);
        if (next >= targetLen) return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [fullText, animate]);

  return wasEverAnimatingRef.current && visibleLen < fullText.length
    ? fullText.slice(0, visibleLen)
    : fullText;
}

export interface ReasoningProps {
  isStreaming?: boolean;
  startedAt?: number;
  endedAt?: number;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Reasoning: React.FC<ReasoningProps> = ({
  isStreaming = false,
  startedAt,
  endedAt,
  defaultOpen = false,
  className,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(isStreaming || defaultOpen);
  const [now, setNow] = useState(() => Date.now());
  const userToggledRef = useRef(false);
  const prevStreamingRef = useRef(isStreaming);

  useEffect(() => {
    if (!isStreaming) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  useEffect(() => {
    if (isStreaming && !userToggledRef.current) {
      setIsOpen(true);
    } else if (prevStreamingRef.current && !isStreaming && !userToggledRef.current) {
      const t = window.setTimeout(() => setIsOpen(false), 700);
      return () => window.clearTimeout(t);
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming]);

  const durationSec = startedAt
    ? formatDuration((endedAt || (isStreaming ? now : startedAt)) - startedAt)
    : null;

  const handleOpenChange = (open: boolean) => {
    userToggledRef.current = true;
    setIsOpen(open);
  };

  return (
    <ReasoningCtx.Provider value={{ isStreaming, isOpen, durationSec }}>
      <Collapsible
        open={isOpen}
        onOpenChange={handleOpenChange}
        data-slot="reasoning"
        className={cn('my-1', className)}
      >
        {children}
      </Collapsible>
    </ReasoningCtx.Provider>
  );
};

export const ReasoningTrigger: React.FC<{ className?: string; title?: string }> = ({
  className,
  title,
}) => {
  const { isStreaming, isOpen, durationSec } = useContext(ReasoningCtx);

  return (
    <CollapsibleTrigger asChild>
      <button
        type="button"
        className={cn(
          'text-ui text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1.5 py-0.5 transition-colors',
          className
        )}
      >
        {isStreaming ? (
          <Shimmer>
            {title || (durationSec ? `Thinking (${durationSec})…` : 'Thinking…')}
          </Shimmer>
        ) : (
          <span>{title || (durationSec ? `Thought for ${durationSec}` : 'Thought')}</span>
        )}
        <ChevronDownIcon
          className={cn(
            'size-3.5 opacity-60 transition-transform duration-200',
            isOpen ? 'rotate-180' : 'rotate-0'
          )}
        />
      </button>
    </CollapsibleTrigger>
  );
};

export const ReasoningContent: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => {
  const { isStreaming } = useContext(ReasoningCtx);
  const rawText = typeof children === 'string' ? children : null;
  const revealed = useSmoothReveal(rawText ?? '', Boolean(rawText && isStreaming));

  return (
    <CollapsibleContent>
      <div
        className={cn(
          'selectable text-ui text-muted-foreground/90 pt-1.5 pb-1 leading-relaxed whitespace-pre-wrap',
          className
        )}
      >
        {rawText !== null ? revealed : children}
      </div>
    </CollapsibleContent>
  );
};
