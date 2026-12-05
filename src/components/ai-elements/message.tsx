import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Folder, Image as ImageIcon, Paperclip, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { AttachmentPreview } from '@/types/ipc';
import { renderMarkdownHtml } from '@/utils/markdown';

const CJK_CHAR_RE = /[\u4e00-\u9fff]/;
const ASCII_WORD_RE = /[A-Za-z0-9_-]/;
const STREAM_TOKEN_RE =
  /\n+|[\u4e00-\u9fff]{1,2}|[A-Za-z0-9_.-]+(?:[ \t]+)?|[^\s\u4e00-\u9fffA-Za-z0-9_.-]+(?:[ \t]+)?|[ \t]+/g;

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const SKIP_TOKENIZE_TAGS = new Set([
  'pre',
  'code',
  'button',
  'svg',
  'math',
  'style',
  'script',
  'textarea',
]);

const TABLE_STRUCTURAL_TAGS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup']);

const HTML_ATTR_MAP: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  autocomplete: 'autoComplete',
};

/**
 * Snap streaming reveal index to a natural English word or CJK 2-char phrase boundary
 * so every mounted blur-fade span appears as a complete unit and never re-flashes.
 */
function snapToTokenBoundary(text: string, rawNext: number, targetLen: number): number {
  let next = Math.min(targetLen, rawNext);
  if (next >= targetLen) return targetLen;

  // Never slice mid UTF-16 surrogate pair (emoji / rare CJK)
  const prevCode = text.charCodeAt(next - 1);
  if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
    next = Math.min(targetLen, next + 1);
    if (next >= targetLen) return targetLen;
  }

  // Keep English/code identifiers intact up to 14 chars
  if (ASCII_WORD_RE.test(text[next - 1]) && ASCII_WORD_RE.test(text[next])) {
    let ext = next;
    const limit = Math.min(targetLen, next + 14);
    while (ext < limit && ASCII_WORD_RE.test(text[ext])) ext++;
    if (ext < targetLen && text[ext] === ' ') ext++;
    return ext;
  }

  // Keep consecutive CJK characters aligned to 2-char phrase boundaries
  if (CJK_CHAR_RE.test(text[next - 1]) && CJK_CHAR_RE.test(text[next])) {
    let runStart = next - 1;
    while (runStart > 0 && CJK_CHAR_RE.test(text[runStart - 1])) runStart--;
    if ((next - runStart) % 2 === 1) {
      return Math.min(targetLen, next + 1);
    }
  }

  return next;
}

function domNodeToStreamingReact(
  node: ChildNode,
  keyPrefix: string,
  skipTokenize: boolean
): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent || '';
    if (!raw) return null;
    if (skipTokenize) return raw;

    const parts = raw.match(STREAM_TOKEN_RE);
    if (!parts) return raw;
    return parts.map((part, idx) =>
      /^\s+$/.test(part)
        ? part
        : React.createElement(
            'span',
            { key: `${keyPrefix}t${idx}`, className: 'agy-stream-tok' },
            part
          )
    );
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'script' || tag === 'iframe' || tag === 'object') return null;

  const props: Record<string, unknown> = { key: keyPrefix };
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const name = attr.name.toLowerCase();
    if (name.startsWith('on') || name === 'style') continue;
    const reactName = HTML_ATTR_MAP[name] || attr.name;
    props[reactName] = attr.value;
  }

  if (VOID_HTML_TAGS.has(tag)) {
    return React.createElement(tag, props);
  }

  const nextSkip = skipTokenize || SKIP_TOKENIZE_TAGS.has(tag);
  const stripWhitespaceChildren = TABLE_STRUCTURAL_TAGS.has(tag);
  const children: React.ReactNode[] = [];
  for (let i = 0; i < el.childNodes.length; i++) {
    const rawChild = el.childNodes[i];
    if (
      stripWhitespaceChildren &&
      rawChild.nodeType === Node.TEXT_NODE &&
      !(rawChild.textContent || '').trim()
    ) {
      continue;
    }
    const child = domNodeToStreamingReact(rawChild, `${keyPrefix}-${i}`, nextSkip);
    if (child !== null && child !== undefined) {
      if (Array.isArray(child)) {
        for (const c of child) children.push(c);
      } else {
        children.push(child);
      }
    }
  }

  return React.createElement(tag, props, children.length > 0 ? children : undefined);
}

let sharedTemplateEl: HTMLTemplateElement | null = null;

function renderStreamingHtmlToReact(sanitizedHtml: string): React.ReactNode[] {
  if (!sanitizedHtml) return [];
  if (!sharedTemplateEl && typeof document !== 'undefined') {
    sharedTemplateEl = document.createElement('template');
  }
  if (!sharedTemplateEl) return [];
  sharedTemplateEl.innerHTML = sanitizedHtml;
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < sharedTemplateEl.content.childNodes.length; i++) {
    const rendered = domNodeToStreamingReact(
      sharedTemplateEl.content.childNodes[i],
      `b${i}`,
      false
    );
    if (rendered !== null && rendered !== undefined) {
      nodes.push(rendered);
    }
  }
  return nodes;
}

/**
 * Smoothly reveals streaming markdown text using requestAnimationFrame snapped to
 * word / CJK-phrase boundaries, with a short settle window so the final token's
 * Blur-Fade animation completes gracefully before collapsing to plain HTML.
 */
function useSmoothStream(content: string, isStreaming: boolean): {
  displayedContent: string;
  isAnimating: boolean;
  useAnimatedTree: boolean;
} {
  const wasEverStreamingRef = useRef(isStreaming);
  if (isStreaming) wasEverStreamingRef.current = true;

  const [revealedLen, setRevealedLen] = useState(() => (isStreaming ? 0 : content.length));
  const [settling, setSettling] = useState(false);
  const revealedRef = useRef(revealedLen);
  revealedRef.current = revealedLen;

  const targetRef = useRef(content);
  targetRef.current = content;

  const streamingRef = useRef(isStreaming);
  streamingRef.current = isStreaming;

  useEffect(() => {
    // Historical message that was never streaming -> always show full content immediately
    if (!wasEverStreamingRef.current) {
      if (revealedRef.current !== content.length) {
        revealedRef.current = content.length;
        setRevealedLen(content.length);
      }
      return;
    }

    if (revealedRef.current >= content.length) {
      if (revealedRef.current > content.length) {
        revealedRef.current = content.length;
        setRevealedLen(content.length);
      }
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const targetText = targetRef.current;
      const targetLen = targetText.length;
      const current = revealedRef.current;

      if (current >= targetLen) {
        return;
      }

      const dt = now - lastTime;
      // Render at ~30fps (~32ms) so marked + DOMPurify stays sub-millisecond & ultra-smooth
      if (dt >= 30) {
        lastTime = now;
        const backlog = targetLen - current;
        let advance: number;
        if (streamingRef.current) {
          // Adaptive velocity: natural ~120-150 chars/sec base, accelerating smoothly when backlog grows
          advance = Math.max(2, Math.ceil(backlog * 0.16));
        } else {
          // Stream already finished on the wire -> finish reveal briskly (~240ms max) without snapping
          advance = Math.max(4, Math.ceil(backlog * 0.34));
        }

        const next = snapToTokenBoundary(targetText, current + advance, targetLen);
        revealedRef.current = next;
        setRevealedLen(next);

        if (next >= targetLen) return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [content, isStreaming]);

  const isAnimating = wasEverStreamingRef.current && revealedLen < content.length;
  const activeStream = isStreaming || isAnimating;

  // Keep the blur-fade React tree mounted for 360ms after the last token arrives
  // so the final words finish focusing smoothly before switching back to raw HTML.
  useEffect(() => {
    if (!wasEverStreamingRef.current) return;
    if (activeStream) {
      setSettling(true);
      return;
    }
    if (!settling) return;
    const timer = window.setTimeout(() => setSettling(false), 360);
    return () => window.clearTimeout(timer);
  }, [activeStream, settling]);

  const displayedContent = isAnimating ? content.slice(0, revealedLen) : content;
  const useAnimatedTree = wasEverStreamingRef.current && (activeStream || settling);
  return { displayedContent, isAnimating, useAnimatedTree };
}

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  from: 'user' | 'assistant' | 'system';
}

export const Message: React.FC<MessageProps> = ({ from, className, children, ...props }) => (
  <div
    data-slot="message"
    data-from={from}
    className={cn(
      'group flex w-full py-2.5',
      from === 'user' ? 'is-user justify-end' : 'is-assistant justify-start',
      className
    )}
    {...props}
  >
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1.5',
        from === 'user' ? 'max-w-[82%] items-end' : 'w-full'
      )}
    >
      {children}
    </div>
  </div>
);

export interface MessageContentProps extends React.HTMLAttributes<HTMLDivElement> {
  from?: 'user' | 'assistant' | 'system';
}

export const MessageContent: React.FC<MessageContentProps> = ({
  from = 'assistant',
  className,
  children,
  ...props
}) => (
  <div
    data-slot="message-content"
    className={cn(
      'text-chat flex min-w-0 flex-col gap-1.5',
      from === 'user' &&
        'bg-secondary text-secondary-foreground border-border rounded-2xl border px-4 py-2.5 shadow-xs',
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export const MessageAttachments: React.FC<{
  attachments?: AttachmentPreview[];
  onOpenFile?: (path: string) => void;
  className?: string;
}> = ({ attachments, onOpenFile, className }) => {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className={cn('flex flex-wrap gap-1.5', className)}>
      {attachments.map((att) =>
        att.kind === 'skill' ? (
          <button
            key={att.id}
            type="button"
            onClick={() => att.path && onOpenFile?.(att.path)}
            title={
              [
                att.description,
                att.path ? `SKILL.md: ${att.path}` : '',
                att.path ? '点击打开技能文档' : '',
              ]
                .filter(Boolean)
                .join('\n')
            }
            data-slot="message-skill-link"
            className={cn(
              'border-brand/35 bg-brand/10 text-brand hover:bg-brand/18 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium transition-colors',
              att.path && onOpenFile ? 'cursor-pointer' : 'cursor-default'
            )}
          >
            <Sparkles className="size-3 shrink-0" />
            <span className="decoration-brand/45 underline underline-offset-2">/{att.name}</span>
            {att.path && onOpenFile && <ArrowUpRight className="size-3 shrink-0 opacity-75" />}
          </button>
        ) : att.kind === 'image' && att.dataUrl ? (
          <img
            key={att.id}
            src={att.dataUrl}
            alt={att.name}
            className="border-border size-16 rounded-lg border object-cover"
          />
        ) : (
          <Badge
            key={att.id}
            variant="secondary"
            title={att.path ? `${att.path}（点击预览）` : att.name}
            onClick={() => att.path && !att.isDir && onOpenFile?.(att.path)}
            className={cn(
              'font-mono text-xs',
              att.path && !att.isDir && onOpenFile && 'hover:text-brand cursor-pointer transition-colors'
            )}
          >
            {att.kind === 'image' ? <ImageIcon /> : att.isDir ? <Folder /> : <Paperclip />}
            {att.name}
          </Badge>
        )
      )}
    </div>
  );
};

export interface MessageResponseProps extends React.HTMLAttributes<HTMLDivElement> {
  content: string;
  isStreaming?: boolean;
  onOpenFile?: (path: string, line?: number, endLine?: number) => void;
}

export const MessageResponse: React.FC<MessageResponseProps> = ({
  content,
  isStreaming = false,
  onOpenFile,
  className,
  ...props
}) => {
  const { displayedContent, isAnimating, useAnimatedTree } = useSmoothStream(content, isStreaming);
  const activelyStreaming = isStreaming || isAnimating;

  const html = useMemo(
    () => renderMarkdownHtml(displayedContent, { isStreaming: activelyStreaming }),
    [displayedContent, activelyStreaming]
  );

  const animatedNodes = useMemo(
    () => (useAnimatedTree ? renderStreamingHtmlToReact(html) : null),
    [html, useAnimatedTree]
  );

  const handleMarkdownClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const copyBtn = target.closest('[data-copy-code]') as HTMLElement | null;
    if (copyBtn) {
      const code = decodeURIComponent(copyBtn.getAttribute('data-copy-code') || '');
      void navigator.clipboard.writeText(code);
      const orig = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      setTimeout(() => {
        copyBtn.textContent = orig || 'Copy';
      }, 1400);
      return;
    }

    const fileLink = target.closest('a[data-file-path]') as HTMLAnchorElement | null;
    if (fileLink) {
      e.preventDefault();
      const absPath = decodeURIComponent(fileLink.getAttribute('data-file-path') || '');
      const lineStr = fileLink.getAttribute('data-file-line');
      const endStr = fileLink.getAttribute('data-file-end-line');
      const line = lineStr ? Number(lineStr) : undefined;
      const endLine = endStr ? Number(endStr) : undefined;
      if (absPath) {
        if (onOpenFile) onOpenFile(absPath, line, endLine);
        else void window.agyStudio.revealInFinder(absPath);
      }
      return;
    }

    const link = target.closest('a') as HTMLAnchorElement | null;
    if (link && link.href) {
      if (link.href.startsWith('http://') || link.href.startsWith('https://')) {
        e.preventDefault();
        void window.agyStudio.openExternalUrl(link.href);
      }
    }
  };

  if (!displayedContent) return null;

  if (useAnimatedTree && animatedNodes) {
    return (
      <div
        data-slot="message-response"
        onClick={handleMarkdownClick}
        className={cn(
          'agy-markdown',
          activelyStreaming && 'agy-markdown-streaming',
          className
        )}
        {...props}
      >
        {animatedNodes}
      </div>
    );
  }

  return (
    <div
      data-slot="message-response"
      onClick={handleMarkdownClick}
      className={cn('agy-markdown', className)}
      dangerouslySetInnerHTML={{ __html: html }}
      {...props}
    />
  );
};

export const MessageActions: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  children,
  ...props
}) => (
  <div
    data-slot="message-actions"
    className={cn(
      'flex flex-wrap items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100',
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export interface MessageActionProps extends React.ComponentProps<typeof Button> {
  tooltip?: string;
  label?: string;
}

export const MessageAction: React.FC<MessageActionProps> = ({
  tooltip,
  label,
  className,
  children,
  ...props
}) => {
  const btn = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={label || tooltip}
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
