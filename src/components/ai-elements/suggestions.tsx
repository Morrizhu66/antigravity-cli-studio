import React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const Suggestions: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    data-slot="suggestions"
    className={cn('flex w-full items-center gap-1.5 overflow-x-auto pb-1', className)}
    {...props}
  >
    {children}
  </div>
);

export interface SuggestionProps extends Omit<React.ComponentProps<typeof Button>, 'onClick'> {
  suggestion: string;
  label?: string;
  onSelectSuggestion: (suggestion: string) => void;
}

export const Suggestion: React.FC<SuggestionProps> = ({
  suggestion,
  label,
  onSelectSuggestion,
  className,
  ...props
}) => (
  <Button
    type="button"
    variant="outline"
    size="xs"
    onClick={() => onSelectSuggestion(suggestion)}
    className={cn(
      'text-muted-foreground hover:text-foreground h-7 shrink-0 rounded-full px-3 text-xs font-normal',
      className
    )}
    {...props}
  >
    {label || suggestion}
  </Button>
);
