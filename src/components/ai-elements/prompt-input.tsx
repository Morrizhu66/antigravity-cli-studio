import React from 'react';
import {
  ArrowUpIcon,
  ArrowUpRightIcon,
  FolderIcon,
  Image as ImageIcon,
  ListPlusIcon,
  PaperclipIcon,
  SparklesIcon,
  SquareIcon,
  XIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { AttachmentPreview } from '@/types/ipc';

export const PromptInput: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { isDragging?: boolean; launching?: boolean }
> = ({ isDragging, launching, className, children, ...props }) => (
  <div
    data-slot="prompt-input"
    className={cn(
      'bg-card text-card-foreground border-border/65 rounded-2xl border shadow-xs transition-all',
      'focus-within:border-ring/50 focus-within:ring-ring/15 focus-within:ring-[2px]',
      isDragging && 'border-brand ring-brand/25 ring-[2px]',
      launching && 'agy-composer-launch',
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export const PromptInputAttachments: React.FC<{
  attachments: AttachmentPreview[];
  onRemove: (id: string) => void;
  onOpenFile?: (path: string) => void;
}> = ({ attachments, onRemove, onOpenFile }) => {
  if (attachments.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-3 pt-3">
      {attachments.map((att) =>
        att.kind === 'skill' ? (
          <Badge
            key={att.id}
            variant="secondary"
            title={
              [
                att.description,
                att.path ? `SKILL.md: ${att.path}` : '',
                att.path ? '点击预览技能文档' : '',
              ]
                .filter(Boolean)
                .join('\n')
            }
            data-slot="skill-attachment-badge"
            className="agy-chip-pop border-brand/35 bg-brand/10 text-brand hover:bg-brand/15 gap-1 border py-1 pr-1.5 pl-2 transition-colors"
          >
            <button
              type="button"
              onClick={() => att.path && onOpenFile?.(att.path)}
              className={cn(
                'inline-flex items-center gap-1 text-left',
                att.path && onOpenFile ? 'cursor-pointer' : 'cursor-default'
              )}
            >
              <SparklesIcon className="size-3 shrink-0" />
              <span className="decoration-brand/45 max-w-[180px] truncate font-mono text-xs font-medium underline underline-offset-2">
                /{att.name}
              </span>
              {att.path && onOpenFile && (
                <ArrowUpRightIcon className="size-3 shrink-0 opacity-75" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onRemove(att.id)}
              title="移除此技能"
              className="text-brand/70 hover:text-brand ml-0.5 cursor-pointer rounded-full p-0.5"
            >
              <XIcon className="size-3" />
            </button>
          </Badge>
        ) : (
          <Badge
            key={att.id}
            variant="secondary"
            title={att.path ? `${att.path}（点击预览）` : att.name}
            data-slot="attachment-badge"
            className="agy-chip-pop gap-1.5 py-1 pr-1.5 pl-2"
          >
            <button
              type="button"
              onClick={() => att.path && !att.isDir && onOpenFile?.(att.path)}
              className={cn(
                'inline-flex items-center gap-1.5 text-left',
                att.path && !att.isDir && onOpenFile
                  ? 'hover:text-brand cursor-pointer transition-colors'
                  : 'cursor-default'
              )}
            >
              {att.kind === 'image' && att.dataUrl ? (
                <img src={att.dataUrl} alt={att.name} className="size-4 rounded object-cover" />
              ) : att.kind === 'image' ? (
                <ImageIcon className="text-brand size-3" />
              ) : att.isDir ? (
                <FolderIcon className="text-brand size-3" />
              ) : (
                <PaperclipIcon className="text-brand size-3" />
              )}
              <span className="max-w-[180px] truncate font-mono text-xs">{att.name}</span>
            </button>
            <button
              type="button"
              onClick={() => onRemove(att.id)}
              className="text-muted-foreground hover:text-foreground cursor-pointer rounded-full p-0.5"
            >
              <XIcon className="size-3" />
            </button>
          </Badge>
        )
      )}
    </div>
  );
};

export interface PromptInputTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  onSubmitKey?: () => void;
}

export const PromptInputTextarea = React.forwardRef<HTMLTextAreaElement, PromptInputTextareaProps>(
  ({ className, onKeyDown, onSubmitKey, ...props }, ref) => {
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Never submit while CJK/IME composition is active
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        onKeyDown?.(e);
        return;
      }
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        onSubmitKey?.();
      }
    };

    return (
      <textarea
        ref={ref}
        data-slot="prompt-input-textarea"
        onKeyDown={handleKeyDown}
        className={cn(
          'selectable text-chat text-foreground placeholder:text-muted-foreground w-full resize-none bg-transparent px-4 pt-3.5 pb-2 outline-none',
          className
        )}
        {...props}
      />
    );
  }
);
PromptInputTextarea.displayName = 'PromptInputTextarea';

export const PromptInputFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    data-slot="prompt-input-footer"
    className={cn('flex flex-wrap items-center justify-between gap-2 px-2.5 pt-1 pb-2', className)}
    {...props}
  >
    {children}
  </div>
);

export const PromptInputTools: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    data-slot="prompt-input-tools"
    className={cn('flex flex-wrap items-center gap-1', className)}
    {...props}
  >
    {children}
  </div>
);

export const PromptInputSubmit: React.FC<{
  status: 'ready' | 'streaming' | 'queued';
  disabled?: boolean;
  onSubmit: () => void;
  onStop: () => void;
  onEnqueue?: () => void;
  enqueueLabel?: string;
}> = ({ status, disabled, onSubmit, onStop, onEnqueue, enqueueLabel = '排队' }) => {
  if (status === 'streaming') {
    return (
      <div className="flex items-center gap-1.5">
        {onEnqueue && !disabled && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={onEnqueue}
            title={
              enqueueLabel === '排队'
                ? '加入等待队列（当前回复结束后自动发送）'
                : '立即在侧边聊 (/btw) 中并行发送，不中断主任务'
            }
            className="h-8 gap-1 rounded-xl px-2.5 text-xs"
          >
            <ListPlusIcon className="size-3.5" />
            {enqueueLabel}
          </Button>
        )}
        <Button
          type="button"
          size="icon-sm"
          variant="destructive"
          onClick={onStop}
          title="停止生成"
          className="rounded-xl"
        >
          <SquareIcon className="size-3.5 fill-current" />
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      size="icon-sm"
      variant="brand"
      disabled={disabled}
      onClick={onSubmit}
      title="发送 (Enter)"
      className="group/send rounded-xl transition-transform duration-150 hover:-translate-y-0.5 active:scale-90 disabled:hover:translate-y-0"
    >
      <ArrowUpIcon
        className="size-4 transition-transform duration-150 group-hover/send:-translate-y-0.5"
        strokeWidth={2.5}
      />
    </Button>
  );
};
