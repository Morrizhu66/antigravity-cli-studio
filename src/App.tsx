import React, { useEffect } from 'react';
import { ChatCanvas } from '@/components/ChatCanvas';
import { CommandPalette } from '@/components/CommandPalette';
import { LauncherHome } from '@/components/LauncherHome';
import { RightAuxPane } from '@/components/RightAuxPane';
import { Sidebar } from '@/components/Sidebar';
import { TitleBar } from '@/components/TitleBar';
import { TooltipProvider } from '@/components/ui/tooltip';
import { McpView } from '@/components/views/McpView';
import { PluginsView } from '@/components/views/PluginsView';
import { SettingsView } from '@/components/views/SettingsView';
import { SkillsView } from '@/components/views/SkillsView';
import { StudioProvider, useStudio } from '@/store/StudioContext';

const StudioShell: React.FC = () => {
  const { ready, mainView, leftSidebarOpen } = useStudio();

  // Prevent Chromium/Electron default file-open navigation anywhere in the window
  useEffect(() => {
    const preventDrag = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventDrag);
    window.addEventListener('drop', preventDrag);
    return () => {
      window.removeEventListener('dragover', preventDrag);
      window.removeEventListener('drop', preventDrag);
    };
  }, []);

  return (
    <TooltipProvider delayDuration={250}>
      <div className="bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden">
        <TitleBar />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {leftSidebarOpen && <Sidebar />}
          <main className="flex min-w-0 flex-1 overflow-hidden">
            {!ready ? (
              <div className="text-muted-foreground flex flex-1 items-center justify-center text-xs">
                正在初始化 Antigravity CLI Studio…
              </div>
            ) : mainView === 'launcher' ? (
              <LauncherHome />
            ) : mainView === 'chat' ? (
              <ChatCanvas />
            ) : mainView === 'mcp' ? (
              <McpView />
            ) : mainView === 'plugins' ? (
              <PluginsView />
            ) : mainView === 'skills' ? (
              <SkillsView />
            ) : (
              <SettingsView />
            )}
          </main>
          <RightAuxPane />
        </div>
        <CommandPalette />
      </div>
    </TooltipProvider>
  );
};

export const App: React.FC = () => (
  <StudioProvider>
    <StudioShell />
  </StudioProvider>
);

export default App;
