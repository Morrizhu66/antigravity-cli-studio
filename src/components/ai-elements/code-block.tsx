import React, { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js';
import { CheckIcon, CopyIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface CodeBlockProps extends React.HTMLAttributes<HTMLDivElement> {
  code: string;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  highlightLines?: [number, number];
}

export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language,
  filename,
  showLineNumbers = false,
  highlightLines,
  className,
  ...props
}) => {
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => code.split('\n'), [code]);

  const highlightedLines = useMemo(() => {
    const lang = language && hljs.getLanguage(language) ? language : '';
    return lines.map((line) => {
      try {
        return lang
          ? hljs.highlight(line, { language: lang }).value
          : hljs.highlightAuto(line).value;
      } catch {
        return line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      }
    });
  }, [lines, language]);

  useEffect(() => {
    if (!highlightLines || !scrollRef.current) return;
    const targetLine = Math.max(1, highlightLines[0]);
    const el = scrollRef.current.querySelector(`[data-line="${targetLine}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [highlightLines, code]);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      data-slot="code-block"
      className={cn(
        'selectable border-border bg-muted/40 dark:bg-zinc-950/90 overflow-hidden rounded-lg border',
        className
      )}
      {...props}
    >
      <div className="border-border bg-muted/60 text-muted-foreground flex items-center justify-between border-b px-3 py-1.5 text-xs">
        <span className="truncate font-mono">{filename || language || 'code'}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={handleCopy}
          className="h-5.5 px-1.5 text-xs"
        >
          {copied ? (
            <CheckIcon className="size-3 text-emerald-500" />
          ) : (
            <CopyIcon className="size-3" />
          )}
        </Button>
      </div>
      <div
        ref={scrollRef}
        className="text-code max-h-[70vh] overflow-auto py-2 font-mono leading-relaxed"
      >
        {highlightedLines.map((html, idx) => {
          const lineNum = idx + 1;
          const isHighlighted =
            highlightLines &&
            lineNum >= highlightLines[0] &&
            lineNum <= (highlightLines[1] ?? highlightLines[0]);
          return (
            <div
              key={lineNum}
              data-line={lineNum}
              className={cn(
                'flex px-3',
                isHighlighted && 'bg-amber-500/12 dark:bg-blue-500/15'
              )}
            >
              {showLineNumbers && (
                <span className="text-muted-foreground/45 mr-3 w-8 shrink-0 select-none text-right">
                  {lineNum}
                </span>
              )}
              <span
                className="hljs flex-1 whitespace-pre"
                dangerouslySetInnerHTML={{ __html: html || ' ' }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
