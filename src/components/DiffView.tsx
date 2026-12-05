import React, { useMemo } from 'react';
import { structuredPatch } from 'diff';
import { cn } from '@/lib/utils';

interface DiffViewProps {
  filePath: string;
  oldText?: string | null;
  newText?: string | null;
  rawDiff?: string;
}

export const DiffView: React.FC<DiffViewProps> = ({ filePath, oldText, newText, rawDiff }) => {
  const lines = useMemo(() => {
    if (rawDiff && rawDiff.trim()) {
      return rawDiff.split('\n');
    }
    const patch = structuredPatch(
      filePath,
      filePath,
      oldText ?? '',
      newText ?? '',
      'before',
      'after',
      { context: 3 }
    );
    const out: string[] = [];
    for (const hunk of patch.hunks) {
      out.push(`@@ -${hunk.oldStart},${hunk.oldLines} +${hunk.newStart},${hunk.newLines} @@`);
      for (const l of hunk.lines) {
        out.push(l);
      }
    }
    if (out.length === 0 && newText) {
      return newText.split('\n').slice(0, 120).map((l) => `+${l}`);
    }
    return out;
  }, [filePath, oldText, newText, rawDiff]);

  if (lines.length === 0) {
    return (
      <div className="border-border text-muted-foreground rounded-lg border px-3 py-2 text-xs">
        No diff changes to display.
      </div>
    );
  }

  return (
    <div className="selectable text-code border-border bg-muted/40 dark:bg-zinc-950/80 overflow-hidden rounded-lg border font-mono">
      <div className="border-border bg-muted/60 text-muted-foreground border-b px-3 py-1.5 text-xs">
        {filePath}
      </div>
      <div className="max-h-80 overflow-auto p-2 leading-5">
        {lines.map((line, i) => {
          const isAdd = line.startsWith('+') && !line.startsWith('+++');
          const isDel = line.startsWith('-') && !line.startsWith('---');
          const isHunk = line.startsWith('@@');
          return (
            <div
              key={i}
              className={cn(
                'rounded-xs px-2 whitespace-pre',
                isAdd && 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                isDel && 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
                isHunk && 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
                !isAdd && !isDel && !isHunk && 'text-muted-foreground'
              )}
            >
              {line}
            </div>
          );
        })}
      </div>
    </div>
  );
};
