import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  FileCodeIcon,
  FileEditIcon,
  FileTextIcon,
  TerminalIcon,
  WrenchIcon,
} from 'lucide-react';
import { DiffView } from '@/components/DiffView';
import {
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
} from '@/components/ai-elements/reasoning';
import { Shimmer } from '@/components/ai-elements/shimmer';
import { Badge } from '@/components/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import type { AcpToolDiffContent } from '@/types/acp';
import type { ThoughtBlock, ToolCallBlock } from '@/types/ipc';

function formatWorkedDuration(ms: number): string {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function getToolArgs(tc: ToolCallBlock): Record<string, unknown> {
  if (tc.args && typeof tc.args === 'object') return tc.args;
  if (tc.rawInput && typeof tc.rawInput === 'object') return tc.rawInput as Record<string, unknown>;
  return {};
}

function getToolTextOutput(tc: ToolCallBlock): string {
  const parts = (tc.content || [])
    .map((c) => {
      if (typeof c !== 'object' || c === null) return '';
      const item = c as { type?: string; text?: string; content?: { text?: string } };
      if (item.type === 'diff') return '';
      return item.content?.text || item.text || '';
    })
    .filter(Boolean);
  if (parts.length > 0) return parts.join('\n');
  if (typeof tc.rawOutput === 'string') return tc.rawOutput;
  if (tc.rawOutput && typeof tc.rawOutput === 'object') {
    const o = tc.rawOutput as Record<string, unknown>;
    if (typeof o.output === 'string') return o.output;
    return JSON.stringify(tc.rawOutput, null, 2);
  }
  return '';
}

function cleanCommandOutput(raw: string): { exitCode?: number; body: string } {
  const m = raw.match(/^Command exited with code (\d+)\.\s*(?:Command output:\s*)?/i);
  if (m) {
    return {
      exitCode: Number(m[1]),
      body: raw.slice(m[0].length).replace(/\r\n/g, '\n').trimEnd(),
    };
  }
  return { body: raw.replace(/\r\n/g, '\n').trimEnd() };
}

function summarizeCategories(tools: ToolCallBlock[]): string {
  let reads = 0;
  let edits = 0;
  let cmds = 0;
  for (const t of tools) {
    const k = `${t.name || ''} ${t.kind}`.toLowerCase();
    if (k.includes('read') || k.includes('list') || k.includes('find') || k.includes('search')) {
      reads++;
    } else if (k.includes('edit') || k.includes('write')) {
      edits++;
    } else if (k.includes('run_command') || k.includes('exec') || k.includes('bash') || k.includes('term')) {
      cmds++;
    }
  }
  const parts: string[] = [];
  if (reads > 0 && edits === 0 && cmds === 0) parts.push(`Analyzed ${reads} ${reads === 1 ? 'file' : 'files'}`);
  else if (reads > 0) parts.push('Explored files');
  if (edits > 0) parts.push(edits === 1 ? 'edited 1 file' : `edited ${edits} files`);
  if (cmds > 0) parts.push('ran commands');
  if (parts.length === 0) return `Ran ${tools.length} tools`;
  const joined = parts.join(', ');
  return joined.charAt(0).toUpperCase() + joined.slice(1);
}

const AnalyzeFileRow: React.FC<{
  tc: ToolCallBlock;
  onOpenFile: (path: string, line?: number, endLine?: number) => void;
}> = ({ tc, onOpenFile }) => {
  const args = getToolArgs(tc);
  const absPath = String(args.Path || args.path || tc.locations?.[0]?.path || '');
  const startLine =
    typeof args.StartLine === 'number'
      ? args.StartLine
      : tc.locations?.[0]?.line;
  const endLine = typeof args.EndLine === 'number' ? args.EndLine : undefined;
  const filename = absPath ? absPath.split('/').pop() || absPath : tc.title;
  const lineSuffix =
    startLine !== undefined
      ? `#L${startLine}${endLine !== undefined ? `-${endLine}` : ''}`
      : '';
  const running =
    tc.status === 'pending' || tc.status === 'in_progress' || tc.status === 'running';

  return (
    <div className="text-ui flex items-center gap-1.5 py-0.5">
      <span className="text-muted-foreground shrink-0">
        {running ? <Shimmer>Analyzing</Shimmer> : 'Analyzed'}
      </span>
      <button
        type="button"
        disabled={!absPath}
        onClick={() => absPath && onOpenFile(absPath, startLine, endLine)}
        title={absPath || tc.title}
        className="text-foreground/85 hover:text-foreground inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-muted/60 disabled:cursor-default"
      >
        {running ? (
          <Spinner className="size-3.5 text-muted-foreground" />
        ) : (
          <FileTextIcon className="text-muted-foreground size-3.5 shrink-0" />
        )}
        <span className="truncate font-mono text-[0.8125rem]">
          {filename}
          {lineSuffix && <span className="text-muted-foreground">{lineSuffix}</span>}
        </span>
      </button>
    </div>
  );
};

const EditFileRow: React.FC<{
  tc: ToolCallBlock;
  onOpenFile: (path: string, line?: number, endLine?: number) => void;
}> = ({ tc, onOpenFile }) => {
  const [open, setOpen] = useState(false);
  const args = getToolArgs(tc);
  const absPath = String(args.Path || args.TargetFile || tc.locations?.[0]?.path || '');
  const filename = absPath ? absPath.split('/').pop() || absPath : tc.title;
  const diffs = (tc.content || []).filter(
    (c): c is AcpToolDiffContent =>
      typeof c === 'object' && c !== null && (c as { type?: string }).type === 'diff'
  );
  const verb = (tc.name || '').includes('write') ? 'Created' : 'Edited';

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-0.5">
      <div className="flex items-center gap-1.5 text-sm">
        <span className="text-muted-foreground shrink-0">{verb}</span>
        <button
          type="button"
          onClick={() => (absPath ? onOpenFile(absPath) : setOpen((o) => !o))}
          className="text-foreground/85 hover:text-foreground inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-muted/60"
        >
          <FileEditIcon className="size-3.5 shrink-0 text-emerald-500" />
          <span className="truncate font-mono text-[0.8125rem]">{filename}</span>
        </button>
        {diffs.length > 0 && (
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
            >
              <ChevronDownIcon
                className={cn('size-3.5 transition-transform duration-200', open && 'rotate-180')}
              />
            </button>
          </CollapsibleTrigger>
        )}
      </div>
      {diffs.length > 0 && (
        <CollapsibleContent>
          <div className="mt-2 space-y-2">
            {diffs.map((d, i) => (
              <DiffView key={i} filePath={d.path} oldText={d.oldText} newText={d.newText} />
            ))}
          </div>
        </CollapsibleContent>
      )}
    </Collapsible>
  );
};

const RunCommandRow: React.FC<{ tc: ToolCallBlock }> = ({ tc }) => {
  const [open, setOpen] = useState(false);
  const args = getToolArgs(tc);
  const cmdLine = String(args.CommandLine || args.command || '');
  const summary = String(args.toolSummary || tc.title || 'command');
  const running =
    tc.status === 'pending' || tc.status === 'in_progress' || tc.status === 'running';
  const failed = tc.status === 'failed' || tc.status === 'error' || tc.status === 'cancelled';

  const rawOut = getToolTextOutput(tc);
  const parsed = cleanCommandOutput(rawOut);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-0.5">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground inline-flex max-w-full cursor-pointer items-center gap-1.5 py-0.5 text-left text-sm transition-colors"
        >
          {running ? (
            <Spinner className="size-3.5 shrink-0" />
          ) : (
            <TerminalIcon className="size-3.5 shrink-0 opacity-65" />
          )}
          <span className="truncate">
            {running ? <Shimmer>Running {summary}…</Shimmer> : `Ran ${summary}`}
          </span>
          {failed && (
            <Badge variant="destructive" className="h-4 px-1.5 text-[0.6875rem]">
              exit {parsed.exitCode ?? 1}
            </Badge>
          )}
          <ChevronDownIcon
            className={cn(
              'size-3.5 shrink-0 opacity-60 transition-transform duration-200',
              open && 'rotate-180'
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="selectable text-code border-border/60 bg-muted/45 dark:bg-zinc-900/65 mt-1.5 overflow-hidden rounded-lg border px-3.5 py-2.5 font-mono">
          {cmdLine && (
            <div className="text-muted-foreground mb-2 break-all">
              <span className="select-none opacity-60">$ </span>
              <span className="text-foreground/90">{cmdLine}</span>
            </div>
          )}
          {parsed.body && (
            <pre className="text-muted-foreground max-h-56 overflow-auto leading-relaxed whitespace-pre-wrap">
              {parsed.body}
            </pre>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

const GenericToolRow: React.FC<{ tc: ToolCallBlock }> = ({ tc }) => {
  const [open, setOpen] = useState(false);
  const running =
    tc.status === 'pending' || tc.status === 'in_progress' || tc.status === 'running';
  const rawOut = getToolTextOutput(tc);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="py-0.5">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground inline-flex max-w-full cursor-pointer items-center gap-1.5 py-0.5 text-left text-sm transition-colors"
        >
          {running ? (
            <Spinner className="size-3.5 shrink-0" />
          ) : (
            <WrenchIcon className="size-3.5 shrink-0 opacity-65" />
          )}
          <span className="truncate">
            {running ? <Shimmer>{tc.title}…</Shimmer> : tc.title}
          </span>
          <ChevronDownIcon
            className={cn(
              'size-3.5 shrink-0 opacity-60 transition-transform duration-200',
              open && 'rotate-180'
            )}
          />
        </button>
      </CollapsibleTrigger>
      {(rawOut || tc.rawInput !== undefined) && (
        <CollapsibleContent>
          <div className="selectable border-border/60 bg-muted/45 mt-1.5 rounded-lg border p-2.5 font-mono text-[0.8125rem] text-muted-foreground">
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap">
              {rawOut || JSON.stringify(tc.rawInput, null, 2)}
            </pre>
          </div>
        </CollapsibleContent>
      )}
    </Collapsible>
  );
};

export type ActivityItem = ThoughtBlock | ToolCallBlock;

export interface ActivityTreeProps {
  items: ActivityItem[];
  startedAt: number;
  endedAt?: number;
  isStreaming: boolean;
  onOpenFile: (path: string, line?: number, endLine?: number) => void;
}

export const ActivityTree: React.FC<ActivityTreeProps> = ({
  items,
  startedAt,
  endedAt,
  isStreaming,
  onOpenFile,
}) => {
  const [outerOpen, setOuterOpen] = useState(isStreaming);
  const [groupOpen, setGroupOpen] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const userToggledOuter = useRef(false);
  const prevStreaming = useRef(isStreaming);

  useEffect(() => {
    if (!isStreaming) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  useEffect(() => {
    if (isStreaming && !userToggledOuter.current) {
      setOuterOpen(true);
    } else if (prevStreaming.current && !isStreaming && !userToggledOuter.current) {
      const t = window.setTimeout(() => setOuterOpen(false), 600);
      return () => window.clearTimeout(t);
    }
    prevStreaming.current = isStreaming;
  }, [isStreaming]);

  const tools = items.filter((i): i is ToolCallBlock => i.type === 'tool_call');
  const elapsedLabel = formatWorkedDuration(
    (endedAt || (isStreaming ? now : startedAt)) - startedAt
  );
  const categorySummary = summarizeCategories(tools);

  const handleOuterChange = (open: boolean) => {
    userToggledOuter.current = true;
    setOuterOpen(open);
  };

  return (
    <Collapsible
      open={outerOpen}
      onOpenChange={handleOuterChange}
      data-slot="activity-tree"
      className="my-1"
    >
      {/* Level 1: Worked for Xs */}
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="text-ui text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1.5 py-0.5 transition-colors"
        >
          {isStreaming ? (
            <Shimmer>{`Working (${elapsedLabel})…`}</Shimmer>
          ) : (
            <span>{`Worked for ${elapsedLabel}`}</span>
          )}
          <ChevronDownIcon
            className={cn(
              'size-3.5 opacity-60 transition-transform duration-200',
              outerOpen && 'rotate-180'
            )}
          />
        </button>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="mt-1 space-y-1">
          {/* Level 2: Explored files, ran commands */}
          {tools.length > 0 ? (
            <Collapsible open={groupOpen} onOpenChange={setGroupOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="text-ui text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1.5 py-0.5 transition-colors"
                >
                  <span>{categorySummary}</span>
                  <ChevronDownIcon
                    className={cn(
                      'size-3.5 opacity-60 transition-transform duration-200',
                      groupOpen && 'rotate-180'
                    )}
                  />
                </button>
              </CollapsibleTrigger>

              <CollapsibleContent>
                <div className="border-border/50 mt-1 ml-1.5 space-y-1 border-l pl-3">
                  {items.map((item) => {
                    if (item.type === 'thought') {
                      return (
                        <Reasoning
                          key={item.id}
                          isStreaming={Boolean(isStreaming && !item.endedAt)}
                          startedAt={item.startedAt}
                          endedAt={item.endedAt}
                        >
                          <ReasoningTrigger />
                          <ReasoningContent>{item.text}</ReasoningContent>
                        </Reasoning>
                      );
                    }
                    const k = `${item.name || ''} ${item.kind}`.toLowerCase();
                    if (k.includes('read_file') || item.kind === 'read') {
                      return (
                        <AnalyzeFileRow
                          key={item.id}
                          tc={item}
                          onOpenFile={onOpenFile}
                        />
                      );
                    }
                    if (k.includes('edit') || k.includes('write') || item.kind === 'edit') {
                      return (
                        <EditFileRow
                          key={item.id}
                          tc={item}
                          onOpenFile={onOpenFile}
                        />
                      );
                    }
                    if (k.includes('run_command') || item.kind === 'execute') {
                      return <RunCommandRow key={item.id} tc={item} />;
                    }
                    return <GenericToolRow key={item.id} tc={item} />;
                  })}
                </div>
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <div className="space-y-1">
              {items.map((item) =>
                item.type === 'thought' ? (
                  <Reasoning
                    key={item.id}
                    isStreaming={Boolean(isStreaming && !item.endedAt)}
                    startedAt={item.startedAt}
                    endedAt={item.endedAt}
                  >
                    <ReasoningTrigger />
                    <ReasoningContent>{item.text}</ReasoningContent>
                  </Reasoning>
                ) : null
              )}
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};
