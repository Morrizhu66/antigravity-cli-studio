import React, { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { ExternalLink, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getMonoFontFamily } from '@/lib/fonts';
import { getThemePreset } from '@/lib/themes';
import { getAcpSessionId, useStudio } from '@/store/StudioContext';

export const TerminalPane: React.FC = () => {
  const { mainView, activeProject, activeConversation, state, terminalAutoCommand } = useStudio();
  const cwd =
    (mainView === 'launcher'
      ? activeProject?.path
      : activeConversation?.projectPath || activeProject?.path) || '';
  const activeAcpSessionId =
    mainView === 'chat' && activeConversation ? getAcpSessionId(activeConversation) : undefined;

  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const activeTermIdRef = useRef<string | null>(null);

  const [termId, setTermId] = useState<string | null>(null);
  const [exitedCode, setExitedCode] = useState<number | null>(null);
  const lastAutoKeyRef = useRef<number>(0);

  const spawnPty = async (cmd?: string[]) => {
    if (activeTermIdRef.current) {
      await window.agyStudio.ptyKill(activeTermIdRef.current);
      activeTermIdRef.current = null;
    }
    setExitedCode(null);
    termRef.current?.clear();

    const cols = termRef.current?.cols || 90;
    const rows = termRef.current?.rows || 28;
    const res = await window.agyStudio.ptyCreate({ cwd, cols, rows, command: cmd });
    activeTermIdRef.current = res.termId;
    setTermId(res.termId);
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const activeTheme = getThemePreset(state.preferences.theme);
    const term = new Terminal({
      cursorBlink: true,
      fontSize: Math.max(11, (state.preferences.fontSize || 15) - 2),
      fontFamily: getMonoFontFamily(state.preferences.monoFont),
      theme: activeTheme.terminal,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();

    termRef.current = term;
    fitRef.current = fit;

    const dataDispose = term.onData((data) => {
      if (activeTermIdRef.current) {
        void window.agyStudio.ptyWrite(activeTermIdRef.current, data);
      }
    });

    const unsubData = window.agyStudio.onPtyData((payload) => {
      if (payload.termId === activeTermIdRef.current) {
        term.write(payload.data);
      }
    });

    const unsubExit = window.agyStudio.onPtyExit((payload) => {
      if (payload.termId === activeTermIdRef.current) {
        setExitedCode(payload.code);
        term.writeln(`\r\n\x1b[90m[Process exited with code ${payload.code}]\x1b[0m`);
      }
    });

    const ro = new ResizeObserver(() => {
      try {
        fit.fit();
        if (activeTermIdRef.current) {
          void window.agyStudio.ptyResize(activeTermIdRef.current, term.cols, term.rows);
        }
      } catch {
        // ignore
      }
    });
    ro.observe(el);

    void spawnPty();

    return () => {
      ro.disconnect();
      dataDispose.dispose();
      unsubData();
      unsubExit();
      if (activeTermIdRef.current) {
        void window.agyStudio.ptyKill(activeTermIdRef.current);
        activeTermIdRef.current = null;
      }
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!termRef.current) return;
    const activeTheme = getThemePreset(state.preferences.theme);
    termRef.current.options.theme = activeTheme.terminal;
    termRef.current.options.fontFamily = getMonoFontFamily(state.preferences.monoFont);
    termRef.current.options.fontSize = Math.max(11, (state.preferences.fontSize || 15) - 2);
    try {
      fitRef.current?.fit();
    } catch {
      // ignore
    }
  }, [state.preferences.theme, state.preferences.monoFont, state.preferences.fontSize]);

  useEffect(() => {
    if (terminalAutoCommand && terminalAutoCommand.key !== lastAutoKeyRef.current) {
      lastAutoKeyRef.current = terminalAutoCommand.key;
      void spawnPty(terminalAutoCommand.cmd);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terminalAutoCommand]);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="border-border flex flex-wrap items-center gap-1.5 border-b px-2.5 py-2">
        <Button type="button" variant="outline" size="xs" onClick={() => void spawnPty()}>
          <Plus className="size-3" /> 新终端
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => void spawnPty(['__AGY__'])}
          className="text-brand"
        >
          <Play className="size-3" /> 启动 agy TUI
        </Button>

        {activeAcpSessionId && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  void spawnPty(['__AGY__', '--conversation', activeAcpSessionId])
                }
              >
                <RotateCcw className="size-3" /> 恢复会话
              </Button>
            </TooltipTrigger>
            <TooltipContent>在终端中恢复当前会话</TooltipContent>
          </Tooltip>
        )}

        <div className="ml-auto flex items-center gap-1">
          {termId && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => {
                    if (activeTermIdRef.current) void window.agyStudio.ptyKill(activeTermIdRef.current);
                  }}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>终止进程</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() =>
                  void window.agyStudio.openInExternalTerminal(cwd, activeAcpSessionId)
                }
                className="text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>在系统 Terminal.app 打开</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {exitedCode !== null && (
        <div className="bg-amber-500/12 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
          终端已退出 (code {exitedCode})，点击「新终端」或「启动 agy TUI」重启。
        </div>
      )}

      <div
        ref={containerRef}
        className="flex-1 overflow-hidden p-1.5"
        style={{ backgroundColor: getThemePreset(state.preferences.theme).terminal.background }}
      />
    </div>
  );
};
