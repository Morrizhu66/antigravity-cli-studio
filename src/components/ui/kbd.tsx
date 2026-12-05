import * as React from 'react';
import { cn } from '@/lib/utils';

function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        'bg-muted text-muted-foreground pointer-events-none inline-flex h-4.5 min-w-4.5 items-center justify-center gap-1 rounded border border-border/80 px-1 font-mono text-[0.6875rem] font-medium select-none',
        className
      )}
      {...props}
    />
  );
}

export { Kbd };
