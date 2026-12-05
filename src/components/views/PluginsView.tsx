import React, { useEffect, useState } from 'react';
import { Blocks, Download, FolderOpen, RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PluginEntry } from '@/types/ipc';

export const PluginsView: React.FC = () => {
  const [plugins, setPlugins] = useState<PluginEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      setPlugins(await window.agyStudio.listPlugins());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;
    const res = await window.agyStudio.installPlugin(target.trim());
    setFeedback(res.output || (res.ok ? '安装成功' : '安装失败'));
    if (res.ok) {
      setTarget('');
      await load();
    }
  };

  return (
    <div className="bg-background flex-1 overflow-y-auto px-8 py-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-foreground flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Blocks className="text-brand size-4.5" />
              Plugins
            </h1>
            <p className="text-muted-foreground mt-1 text-xs">
              管理 <code className="font-mono">agy plugin</code> 已安装的扩展插件包
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="size-3.5" /> 刷新
          </Button>
        </div>

        <form onSubmit={handleInstall} className="mb-5 flex gap-2">
          <Input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="输入插件名 / plugin@marketplace / 本地路径或 URL 安装…"
            className="h-9 flex-1"
          />
          <Button type="submit" size="default">
            <Download className="size-3.5" /> 安装插件
          </Button>
        </form>

        {feedback && (
          <Card className="text-muted-foreground mb-4 px-3.5 py-2 font-mono text-xs shadow-none">
            {feedback}
          </Card>
        )}

        {loading ? (
          <div className="text-muted-foreground py-12 text-center text-xs">正在加载插件…</div>
        ) : plugins.length === 0 ? (
          <Card className="text-muted-foreground p-10 text-center text-xs shadow-none">
            暂无已安装的插件
          </Card>
        ) : (
          <div className="space-y-3">
            {plugins.map((p) => (
              <Card
                key={p.name}
                className="flex-row items-start justify-between gap-4 p-4 shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-foreground text-sm font-semibold">{p.name}</span>
                    <Badge variant="secondary" className="font-mono text-[0.6875rem]">
                      v{p.version}
                    </Badge>
                    <Badge variant={p.enabled ? 'success' : 'outline'} className="rounded-full">
                      {p.enabled ? 'enabled' : 'disabled'}
                    </Badge>
                  </div>
                  <div className="text-muted-foreground mt-1 truncate font-mono text-xs">
                    {p.path}
                  </div>
                  {p.skills && p.skills.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {p.skills.map((sk) => (
                        <Badge key={sk} variant="info">
                          skill: {sk}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => void window.agyStudio.revealInFinder(p.path)}
                      >
                        <FolderOpen className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>在 Finder 中打开</TooltipContent>
                  </Tooltip>

                  <Switch
                    checked={p.enabled}
                    onCheckedChange={async (checked) => {
                      const res = await window.agyStudio.togglePlugin(p.name, checked);
                      setFeedback(res.output);
                      await load();
                    }}
                  />

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={async () => {
                          const res = await window.agyStudio.uninstallPlugin(p.name);
                          setFeedback(res.output);
                          await load();
                        }}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>卸载插件</TooltipContent>
                  </Tooltip>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
