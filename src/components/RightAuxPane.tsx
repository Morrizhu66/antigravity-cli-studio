import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileCode2,
  FileDiff,
  FolderOpen,
  Paperclip,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import { BtwSideChat } from '@/components/BtwSideChat';
import { DiffView } from '@/components/DiffView';
import { TerminalPane } from '@/components/TerminalPane';
import {
  Artifact,
  ArtifactAction,
  ArtifactActions,
  ArtifactContent,
  ArtifactDescription,
  ArtifactHeader,
  ArtifactTitle,
} from '@/components/ai-elements/artifact';
import { CodeBlock } from '@/components/ai-elements/code-block';
import { FileTree } from '@/components/ai-elements/file-tree';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { getAcpSessionId, useStudio, type AuxTab } from '@/store/StudioContext';
import type { ArtifactItem, WorkspaceFileItem } from '@/types/ipc';
import { renderMarkdownHtml } from '@/utils/markdown';

export const RightAuxPane: React.FC = () => {
  const {
    mainView,
    activeProject,
    activeConversation,
    gitInfo,
    refreshGitInfo,
    rightAuxOpen,
    rightAuxTab,
    setRightAuxTab,
    attachFileToComposer,
    filePreview,
    openFilePreview,
    closeFilePreview,
  } = useStudio();

  const [width, setWidth] = useState(400);
  const [filesSubTab, setFilesSubTab] = useState<'changes' | 'tree'>('changes');
  const [treeFiles, setTreeFiles] = useState<WorkspaceFileItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileDiff, setFileDiff] = useState<{
    oldText: string;
    newText: string;
    rawDiff: string;
  } | null>(null);
  const [previewBody, setPreviewBody] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [previewMarkdownRaw, setPreviewMarkdownRaw] = useState(false);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactItem | null>(null);
  const [artifactBody, setArtifactBody] = useState('');

  const cwd =
    mainView === 'launcher'
      ? activeProject?.path || ''
      : activeConversation?.projectPath || activeProject?.path || '';
  const activeAcpSessionId =
    mainView === 'chat' && activeConversation ? getAcpSessionId(activeConversation) : undefined;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      setWidth(Math.max(300, Math.min(720, startW - (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Load clicked file preview from chat links or FileTree
  useEffect(() => {
    if (!filePreview) {
      setPreviewBody('');
      setPreviewError('');
      return;
    }
    let active = true;
    setPreviewError('');
    void window.agyStudio
      .readFileContext(filePreview.path)
      .then((res) => {
        if (active) setPreviewBody(res.text);
      })
      .catch((err) => {
        if (active) setPreviewError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [filePreview]);

  const loadWorkspaceTree = async () => {
    if (!cwd) return;
    const items = await window.agyStudio.searchWorkspaceFiles(cwd, '', 200);
    setTreeFiles(items);
  };

  useEffect(() => {
    if (rightAuxTab === 'files' && filesSubTab === 'tree') {
      void loadWorkspaceTree();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightAuxTab, filesSubTab, cwd]);

  const loadArtifacts = async () => {
    if (!cwd) return;
    const items = await window.agyStudio.listArtifacts(cwd, activeAcpSessionId);
    setArtifacts(items);
  };

  useEffect(() => {
    if (rightAuxTab === 'artifacts') {
      void loadArtifacts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rightAuxTab, cwd, activeAcpSessionId]);

  const inspectGitFile = async (relPath: string) => {
    if (selectedFile === relPath) {
      setSelectedFile(null);
      setFileDiff(null);
      return;
    }
    setSelectedFile(relPath);
    const diff = await window.agyStudio.getGitDiff(cwd, relPath);
    setFileDiff(diff);
  };

  const openArtifact = async (art: ArtifactItem) => {
    setSelectedArtifact(art);
    const content = await window.agyStudio.readArtifactContent(art.path);
    setArtifactBody(content);
  };

  const previewExt = filePreview
    ? (filePreview.path.split('.').pop() || 'txt').toLowerCase()
    : 'txt';
  const previewName = filePreview ? filePreview.path.split('/').pop() || filePreview.path : '';
  const highlightRange: [number, number] | undefined =
    filePreview?.line !== undefined
      ? [filePreview.line, filePreview.endLine ?? filePreview.line]
      : undefined;

  const isBtwMode = rightAuxTab === 'btw';
  const showTerminal = rightAuxOpen && !isBtwMode && rightAuxTab === 'terminal';
  const [terminalMounted, setTerminalMounted] = useState(false);
  useEffect(() => {
    if (showTerminal) setTerminalMounted(true);
  }, [showTerminal]);

  return (
    <aside
      data-slot="right-aux-pane"
      className={cn(
        'bg-sidebar text-sidebar-foreground border-sidebar-border relative flex h-full shrink-0 flex-col border-l',
        !rightAuxOpen && 'hidden'
      )}
      style={{ width }}
    >
      {/* Resize Handle */}
      <div
        onMouseDown={startResize}
        className="hover:bg-brand/40 absolute top-0 left-0 z-10 h-full w-1 cursor-col-resize transition-colors"
      />

      {rightAuxOpen && isBtwMode && <BtwSideChat />}

      {rightAuxOpen && !isBtwMode && (
        <Tabs
          value={rightAuxTab}
          onValueChange={(v) => setRightAuxTab(v as AuxTab)}
          className={cn(
            'flex flex-col gap-0 overflow-hidden',
            rightAuxTab === 'terminal' ? 'shrink-0' : 'flex-1'
          )}
        >
          {/* Single clean workspace inspector tab bar aligned with TitleBar / Button styling */}
          <div
            data-slot="inspector-tab-bar"
            className="border-border flex h-[38px] shrink-0 items-center justify-between gap-2 border-b px-2.5"
          >
            <TabsList variant="ghost">
              <TabsTrigger value="files">
                <FileDiff className="size-3.5" />
                <span>文件</span>
                {gitInfo.changes.length > 0 && (
                  <Badge variant="secondary" className="h-4 px-1 text-[0.6875rem]">
                    {gitInfo.changes.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="artifacts">
                <FileCode2 className="size-3.5" />
                <span>产物</span>
                {artifacts.length > 0 && (
                  <Badge variant="secondary" className="h-4 px-1 text-[0.6875rem]">
                    {artifacts.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="terminal">
                <Terminal className="size-3.5" />
                <span>终端</span>
              </TabsTrigger>
            </TabsList>

            {rightAuxTab !== 'terminal' && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      if (rightAuxTab === 'artifacts') {
                        void loadArtifacts();
                      } else if (filesSubTab === 'tree') {
                        void loadWorkspaceTree();
                      } else {
                        void refreshGitInfo();
                      }
                    }}
                    className="text-muted-foreground hover:text-foreground size-6"
                  >
                    <RefreshCw className="size-3" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>刷新</TooltipContent>
              </Tooltip>
            )}
          </div>

        <TabsContent value="files" className="flex flex-1 flex-col overflow-hidden p-3">
          {filePreview ? (
            <Artifact className="flex flex-1 flex-col overflow-hidden">
              <ArtifactHeader>
                <div className="min-w-0">
                  <ArtifactTitle>
                    {previewName}
                    {filePreview.line !== undefined &&
                      `#L${filePreview.line}${
                        filePreview.endLine && filePreview.endLine !== filePreview.line
                          ? `-${filePreview.endLine}`
                          : ''
                      }`}
                  </ArtifactTitle>
                  <ArtifactDescription>{filePreview.path}</ArtifactDescription>
                </div>
                <ArtifactActions>
                  {previewExt === 'md' && filePreview.line === undefined && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setPreviewMarkdownRaw((v) => !v)}
                      className="h-6 px-2 text-xs"
                    >
                      {previewMarkdownRaw ? '预览' : '源码'}
                    </Button>
                  )}
                  <ArtifactAction
                    tooltip="引用到输入框"
                    onClick={() => attachFileToComposer(previewName, filePreview.path)}
                  >
                    <Paperclip className="size-3.5" />
                  </ArtifactAction>
                  <ArtifactAction
                    tooltip="在默认编辑器打开"
                    onClick={() => void window.agyStudio.openPath(filePreview.path)}
                  >
                    <ExternalLink className="size-3.5" />
                  </ArtifactAction>
                  <ArtifactAction
                    tooltip="在 Finder 中显示"
                    onClick={() => void window.agyStudio.revealInFinder(filePreview.path)}
                  >
                    <FolderOpen className="size-3.5" />
                  </ArtifactAction>
                  <ArtifactAction tooltip="关闭预览" onClick={closeFilePreview}>
                    <X className="size-3.5" />
                  </ArtifactAction>
                </ArtifactActions>
              </ArtifactHeader>
              <ArtifactContent className={previewExt === 'md' && filePreview.line === undefined && !previewMarkdownRaw ? 'p-4' : 'p-2'}>
                {previewError ? (
                  <div className="text-destructive p-3 text-xs">{previewError}</div>
                ) : previewExt === 'md' && filePreview.line === undefined && !previewMarkdownRaw ? (
                  <div
                    className="agy-markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownHtml(previewBody) }}
                  />
                ) : (
                  <CodeBlock
                    code={previewBody}
                    language={previewExt}
                    filename={previewName}
                    showLineNumbers
                    highlightLines={highlightRange}
                  />
                )}
              </ArtifactContent>
            </Artifact>
          ) : (
            <>
              <div className="border-border/60 mb-2.5 flex items-center gap-1 border-b pb-2">
                <Button
                  type="button"
                  size="xs"
                  variant={filesSubTab === 'changes' ? 'secondary' : 'ghost'}
                  onClick={() => setFilesSubTab('changes')}
                  className="h-6 px-2 text-xs"
                >
                  Git 改动{gitInfo.changes.length > 0 ? ` (${gitInfo.changes.length})` : ''}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={filesSubTab === 'tree' ? 'secondary' : 'ghost'}
                  onClick={() => setFilesSubTab('tree')}
                  className="h-6 px-2 text-xs"
                >
                  目录树
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto">
                {filesSubTab === 'changes' ? (
                  gitInfo.changes.length === 0 ? (
                    <div className="text-muted-foreground py-10 text-center text-xs">
                      {gitInfo.isRepo
                        ? `工作区干净 (${gitInfo.branch})，暂无未提交改动`
                        : '当前目录非 Git 仓库'}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {gitInfo.changes.map((ch) => (
                        <div key={ch.path} className="space-y-1.5">
                          <Card
                            onClick={() => void inspectGitFile(ch.path)}
                            className={cn(
                              'hover:bg-accent/40 cursor-pointer flex-row items-center justify-between gap-2 px-3 py-2 text-xs shadow-none transition-colors',
                              selectedFile === ch.path && 'border-brand'
                            )}
                          >
                            <span className="text-foreground truncate font-mono">{ch.path}</span>
                            <Badge
                              variant={ch.untracked ? 'success' : 'warning'}
                              className="h-4.5 px-1.5 font-mono text-[0.6875rem]"
                            >
                              {ch.status}
                            </Badge>
                          </Card>
                          {selectedFile === ch.path && fileDiff && (
                            <DiffView
                              filePath={ch.path}
                              oldText={fileDiff.oldText}
                              newText={fileDiff.newText}
                              rawDiff={fileDiff.rawDiff}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <FileTree
                    files={treeFiles}
                    changes={gitInfo.changes}
                    onSelectFile={(_rel, abs) => openFilePreview(abs)}
                    onAttachFile={(rel, abs) => attachFileToComposer(rel, abs)}
                  />
                )}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="artifacts" className="flex flex-1 flex-col overflow-y-auto p-3">

          {selectedArtifact ? (
            <Artifact className="flex flex-1 flex-col overflow-hidden">
              <ArtifactHeader>
                <div className="min-w-0">
                  <ArtifactTitle>{selectedArtifact.name}</ArtifactTitle>
                  <ArtifactDescription>
                    {selectedArtifact.source} · {(selectedArtifact.size / 1024).toFixed(1)} KB
                  </ArtifactDescription>
                </div>
                <ArtifactActions>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setSelectedArtifact(null)}
                    className="h-6 px-2 text-xs"
                  >
                    返回
                  </Button>
                  <ArtifactAction
                    tooltip="在 Finder 中显示"
                    onClick={() => void window.agyStudio.revealInFinder(selectedArtifact.path)}
                  >
                    <FolderOpen className="size-3.5" />
                  </ArtifactAction>
                </ArtifactActions>
              </ArtifactHeader>
              <ArtifactContent>
                {selectedArtifact.ext === '.md' ? (
                  <div
                    className="agy-markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownHtml(artifactBody) }}
                  />
                ) : (
                  <CodeBlock
                    code={artifactBody}
                    language={selectedArtifact.ext.replace('.', '')}
                    filename={selectedArtifact.name}
                    showLineNumbers
                  />
                )}
              </ArtifactContent>
            </Artifact>
          ) : artifacts.length === 0 ? (
            <div className="text-muted-foreground py-10 text-center text-xs">
              暂无会话或工作区产物
            </div>
          ) : (
            <div className="space-y-1.5">
              {artifacts.map((art) => (
                <Card
                  key={art.path}
                  className="group hover:bg-accent/40 flex-row items-center justify-between gap-2 px-3 py-2 text-xs shadow-none transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => void openArtifact(art)}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <div className="text-foreground truncate font-medium">{art.name}</div>
                    <div className="text-muted-foreground truncate text-[0.6875rem]">
                      {art.source} · {(art.size / 1024).toFixed(1)} KB
                    </div>
                  </button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => void window.agyStudio.revealInFinder(art.path)}
                        className="opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <FolderOpen className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>在 Finder 中显示</TooltipContent>
                  </Tooltip>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

      </Tabs>
      )}

      {/* Keep PTY TerminalPane mounted across BTW / panel toggles once opened so running TUI/shells are never killed */}
      <div className={cn('min-h-0 flex-1 overflow-hidden', !showTerminal && 'hidden')}>
        {terminalMounted && <TerminalPane />}
      </div>
    </aside>
  );
};
