import React, { useState } from 'react';
import { BookOpenIcon, ChevronDownIcon, FileTextIcon } from 'lucide-react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

export const Sources: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-slot="sources"
      className={cn('text-muted-foreground my-1.5 text-xs', className)}
    >
      {children}
    </Collapsible>
  );
};

export const SourcesTrigger: React.FC<{
  count: number;
  className?: string;
}> = ({ count, className }) => (
  <CollapsibleTrigger asChild>
    <button
      type="button"
      className={cn(
        'hover:text-foreground inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium transition-colors',
        className
      )}
    >
      <BookOpenIcon className="size-3" />
      <span>引用 / 涉及 {count} 个文件</span>
      <ChevronDownIcon className="size-3" />
    </button>
  </CollapsibleTrigger>
);

export const SourcesContent: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className, children }) => (
  <CollapsibleContent>
    <div className={cn('mt-1.5 flex flex-wrap gap-1.5', className)}>{children}</div>
  </CollapsibleContent>
);

export const Source: React.FC<{
  path: string;
  line?: number;
  onClick?: () => void;
}> = ({ path, line, onClick }) => (
  <button
    type="button"
    onClick={onClick || (() => void window.agyStudio.revealInFinder(path))}
    title={path}
    className="border-border bg-card hover:bg-accent inline-flex max-w-[260px] cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-mono transition-colors"
  >
    <FileTextIcon className="text-brand size-3 shrink-0" />
    <span className="text-foreground truncate">
      {path.split('/').pop()}
      {line ? `:${line}` : ''}
    </span>
  </button>
);
