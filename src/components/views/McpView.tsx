import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Server, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type { McpServerEntry } from '@/types/ipc';

export const McpView: React.FC = () => {
  const [servers, setServers] = useState<McpServerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [name, setName] = useState('');
  const [transport, setTransport] = useState<'stdio' | 'http' | 'sse'>('stdio');
  const [commandOrUrl, setCommandOrUrl] = useState('');
  const [argsText, setArgsText] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const list = await window.agyStudio.listMcpServers();
      setServers(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggle = async (s: McpServerEntry, checked: boolean) => {
    const res = await window.agyStudio.toggleMcpServer(s.name, checked);
    setFeedback(res.output);
    await load();
  };

  const handleRemove = async (s: McpServerEntry) => {
    const res = await window.agyStudio.removeMcpServer(s.name);
    setFeedback(res.output);
    await load();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !commandOrUrl.trim()) return;
    const args = argsText.trim() ? argsText.trim().split(/\s+/) : [];
    const res = await window.agyStudio.addMcpServer({
      name: name.trim(),
      transport,
      commandOrUrl: commandOrUrl.trim(),
      args,
    });
    setFeedback(res.output || (res.ok ? '已添加 MCP Server' : '添加失败'));
    if (res.ok) {
      setName('');
      setCommandOrUrl('');
      setArgsText('');
      setShowAdd(false);
      await load();
    }
  };

  return (
    <div className="bg-background flex-1 overflow-y-auto px-8 py-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-foreground flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Server className="text-brand size-4.5" />
              MCP Servers
            </h1>
            <p className="text-muted-foreground mt-1 text-xs">
              管理本地 <code className="font-mono">agy mcp</code> 配置的 Model Context Protocol 服务器
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="size-3.5" /> 刷新
            </Button>
            <Button type="button" size="sm" onClick={() => setShowAdd(true)}>
              <Plus className="size-3.5" /> 添加 Server
            </Button>
          </div>
        </div>

        {feedback && (
          <Card className="mb-4 flex-row items-center justify-between px-3.5 py-2 text-xs shadow-none">
            <span className="text-muted-foreground font-mono">{feedback}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setFeedback('')}
            >
              <X className="size-3.5" />
            </Button>
          </Card>
        )}

        {loading ? (
          <div className="text-muted-foreground py-12 text-center text-xs">正在读取 MCP 列表…</div>
        ) : servers.length === 0 ? (
          <Card className="text-muted-foreground p-10 text-center text-xs shadow-none">
            暂无已配置的 MCP Server
          </Card>
        ) : (
          <div className="space-y-2.5">
            {servers.map((s) => {
              const enabled = s.status === 'enabled';
              return (
                <Card
                  key={s.name}
                  className="flex-row items-center justify-between gap-4 p-4 shadow-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-foreground text-sm font-semibold">{s.name}</span>
                      <Badge variant="secondary" className="font-mono text-[0.6875rem]">
                        {s.type}
                      </Badge>
                      <Badge variant={enabled ? 'success' : 'outline'} className="rounded-full">
                        {s.status}
                      </Badge>
                    </div>
                    <div className="selectable text-muted-foreground mt-1 truncate font-mono text-xs">
                      {s.commandOrUrl}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Switch
                      checked={enabled}
                      onCheckedChange={(checked) => void handleToggle(s, checked)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => void handleRemove(s)}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        <Dialog open={showAdd} onOpenChange={setShowAdd}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>添加 MCP Server</DialogTitle>
              <DialogDescription>
                配置本地 stdio 命令或远程 HTTP / SSE MCP 服务。
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleAdd} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="mcp-name">名称</Label>
                <Input
                  id="mcp-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：my-mcp"
                />
              </div>

              <div className="space-y-1.5">
                <Label>传输方式</Label>
                <Select
                  value={transport}
                  onValueChange={(v) => setTransport(v as 'stdio' | 'http' | 'sse')}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stdio">stdio (本地命令)</SelectItem>
                    <SelectItem value="http">http (Streamable HTTP)</SelectItem>
                    <SelectItem value="sse">sse (Server-Sent Events)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mcp-cmd">{transport === 'stdio' ? '命令路径' : 'URL 地址'}</Label>
                <Input
                  id="mcp-cmd"
                  required
                  value={commandOrUrl}
                  onChange={(e) => setCommandOrUrl(e.target.value)}
                  placeholder={transport === 'stdio' ? 'npx' : 'https://example.com/mcp'}
                  className="font-mono"
                />
              </div>

              {transport === 'stdio' && (
                <div className="space-y-1.5">
                  <Label htmlFor="mcp-args">参数（空格分隔）</Label>
                  <Input
                    id="mcp-args"
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    placeholder="-y @modelcontextprotocol/server-filesystem /path"
                    className="font-mono"
                  />
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowAdd(false)}>
                  取消
                </Button>
                <Button type="submit" size="sm">
                  保存添加
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};
