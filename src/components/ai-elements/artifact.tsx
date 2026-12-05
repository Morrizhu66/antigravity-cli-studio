import React from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export const Artifact: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <Card
    data-slot="artifact"
    className={cn('gap-0 overflow-hidden py-0 shadow-xs', className)}
    {...props}
  >
    {children}
  </Card>
);

export const ArtifactHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    data-slot="artifact-header"
    className={cn(
      'border-border bg-muted/50 flex items-center justify-between gap-2 border-b px-3 py-2',
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export const ArtifactTitle: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    data-slot="artifact-title"
    className={cn('text-foreground truncate font-mono text-xs font-semibold', className)}
    {...props}
  />
);

export const ArtifactDescription: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    data-slot="artifact-description"
    className={cn('text-muted-foreground truncate text-xs', className)}
    {...props}
  />
);

export const ArtifactActions: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div data-slot="artifact-actions" className={cn('flex items-center gap-1', className)} {...props} />
);

export const ArtifactAction: React.FC<
  React.ComponentProps<typeof Button> & { tooltip?: string }
> = ({ tooltip, className, children, ...props }) => {
  const btn = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className={cn('text-muted-foreground hover:text-foreground size-6.5', className)}
      {...props}
    >
      {children}
    </Button>
  );
  if (!tooltip) return btn;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
};

export const ArtifactContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => (
  <div
    data-slot="artifact-content"
    className={cn('flex-1 overflow-y-auto p-3', className)}
    {...props}
  />
);
