import React, { useCallback } from 'react';
import { ArrowDownIcon } from 'lucide-react';
import { StickToBottom, useStickToBottomContext } from 'use-stick-to-bottom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ConversationProps = React.ComponentProps<typeof StickToBottom>;

export const Conversation: React.FC<ConversationProps> = ({ className, ...props }) => (
  <StickToBottom
    data-slot="conversation"
    className={cn('relative flex-1 overflow-y-auto', className)}
    initial="instant"
    resize="smooth"
    role="log"
    {...props}
  />
);

export type ConversationContentProps = React.ComponentProps<typeof StickToBottom.Content>;

export const ConversationContent: React.FC<ConversationContentProps> = ({
  className,
  ...props
}) => (
  <StickToBottom.Content
    data-slot="conversation-content"
    className={cn('flex flex-col px-4 pt-4 pb-6', className)}
    {...props}
  />
);

export interface ConversationEmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
}

export const ConversationEmptyState: React.FC<ConversationEmptyStateProps> = ({
  className,
  title = 'Start a conversation',
  description = 'Type a message below to start working with Antigravity.',
  icon,
  children,
  ...props
}) => (
  <div
    data-slot="conversation-empty-state"
    className={cn(
      'flex size-full flex-col items-center justify-center gap-3 px-4 py-14 text-center',
      className
    )}
    {...props}
  >
    {icon && <div className="text-muted-foreground">{icon}</div>}
    <div className="space-y-1">
      <h2 className="text-foreground text-lg font-semibold tracking-tight">{title}</h2>
      {description && <p className="text-muted-foreground max-w-md text-xs">{description}</p>}
    </div>
    {children}
  </div>
);

export type ConversationScrollButtonProps = React.ComponentProps<typeof Button>;

export const ConversationScrollButton: React.FC<ConversationScrollButtonProps> = ({
  className,
  children,
  ...props
}) => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  const handleScroll = useCallback(() => {
    void scrollToBottom();
  }, [scrollToBottom]);

  if (isAtBottom) return null;

  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      onClick={handleScroll}
      className={cn(
        'bg-popover/95 absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full shadow-lg backdrop-blur-sm',
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          <ArrowDownIcon className="size-3" />
          回到底部
        </>
      )}
    </Button>
  );
};
