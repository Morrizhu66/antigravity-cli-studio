import React, { useMemo, useState } from 'react';
import {
  ChevronRightIcon,
  FileCodeIcon,
  FolderIcon,
  FolderOpenIcon,
  PaperclipIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { GitFileChange, WorkspaceFileItem } from '@/types/ipc';

interface TreeNode {
  name: string;
  relPath: string;
  absPath: string;
  isDir: boolean;
  children: TreeNode[];
}

function buildTree(items: WorkspaceFileItem[]): TreeNode[] {
  const root: TreeNode[] = [];
  const map = new Map<string, TreeNode>();

  const sorted = [...items].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.relPath.localeCompare(b.relPath);
  });

  for (const item of sorted) {
    const parts = item.relPath.split('/').filter(Boolean);
    let currentList = root;
    let accum = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      accum = accum ? `${accum}/${part}` : part;
      const isLeaf = i === parts.length - 1;
      let node = map.get(accum);
      if (!node) {
        node = {
          name: part,
          relPath: accum,
          absPath: isLeaf ? item.absPath : '',
          isDir: isLeaf ? item.isDir : true,
          children: [],
        };
        map.set(accum, node);
        currentList.push(node);
      }
      currentList = node.children;
    }
  }
  return root;
}

const FileTreeRow: React.FC<{
  node: TreeNode;
  depth: number;
  gitMap: Map<string, GitFileChange>;
  onSelectFile?: (node: TreeNode) => void;
  onAttachFile?: (node: TreeNode) => void;
}> = ({ node, depth, gitMap, onSelectFile, onAttachFile }) => {
  const [open, setOpen] = useState(depth < 1);
  const gitChange = gitMap.get(node.relPath);

  if (node.isDir) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className="hover:bg-accent/50 text-foreground flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs transition-colors"
        >
          <ChevronRightIcon
            className={cn(
              'text-muted-foreground size-3 shrink-0 transition-transform',
              open && 'rotate-90'
            )}
          />
          {open ? (
            <FolderOpenIcon className="text-brand size-3.5 shrink-0" />
          ) : (
            <FolderIcon className="text-brand size-3.5 shrink-0" />
          )}
          <span className="truncate font-medium">{node.name}</span>
        </button>
        {open && (
          <div>
            {node.children.map((child) => (
              <FileTreeRow
                key={child.relPath}
                node={child}
                depth={depth + 1}
                gitMap={gitMap}
                onSelectFile={onSelectFile}
                onAttachFile={onAttachFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      draggable={Boolean(node.absPath)}
      onDragStart={(e) => {
        if (!node.absPath) return;
        e.dataTransfer.setData('text/uri-list', `file://${encodeURI(node.absPath)}`);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      style={{ paddingLeft: `${depth * 12 + 20}px` }}
      className="group relative hover:bg-accent/50 flex items-center justify-between gap-1 rounded-md py-1 pr-1.5 text-xs transition-colors"
    >
      <button
        type="button"
        onClick={() => onSelectFile?.(node)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
      >
        <FileCodeIcon className="text-muted-foreground size-3.5 shrink-0" />
        <span className="text-foreground truncate font-mono text-[0.8125rem]">{node.name}</span>
      </button>
      {gitChange && (
        <Badge
          variant={gitChange.untracked ? 'success' : 'warning'}
          className="h-4 shrink-0 px-1 font-mono text-[0.6875rem] transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0"
        >
          {gitChange.status}
        </Badge>
      )}
      {onAttachFile && node.absPath && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => onAttachFile(node)}
              className="bg-accent/90 pointer-events-none absolute top-1/2 right-1 size-5 -translate-y-1/2 rounded-md opacity-0 transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
            >
              <PaperclipIcon className="size-3" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>引用到输入框</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
};

export const FileTree: React.FC<{
  files: WorkspaceFileItem[];
  changes: GitFileChange[];
  onSelectFile?: (relPath: string, absPath: string) => void;
  onAttachFile?: (relPath: string, absPath: string) => void;
  className?: string;
}> = ({ files, changes, onSelectFile, onAttachFile, className }) => {
  const tree = useMemo(() => buildTree(files), [files]);
  const gitMap = useMemo(() => new Map(changes.map((c) => [c.path, c])), [changes]);

  if (tree.length === 0) {
    return (
      <div className="text-muted-foreground py-8 text-center text-xs">暂无工作区文件</div>
    );
  }

  return (
    <div data-slot="file-tree" className={cn('space-y-0.5', className)}>
      {tree.map((node) => (
        <FileTreeRow
          key={node.relPath}
          node={node}
          depth={0}
          gitMap={gitMap}
          onSelectFile={
            onSelectFile
              ? (n) => n.absPath && onSelectFile(n.relPath, n.absPath)
              : undefined
          }
          onAttachFile={
            onAttachFile
              ? (n) => n.absPath && onAttachFile(n.relPath, n.absPath)
              : undefined
          }
        />
      ))}
    </div>
  );
};
