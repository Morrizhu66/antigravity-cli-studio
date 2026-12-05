import React, { useEffect, useMemo, useState } from 'react';
import { FolderOpen, Search, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';
import type { SkillEntry } from '@/types/ipc';
import { renderMarkdownHtml } from '@/utils/markdown';

export const SkillsView: React.FC = () => {
  const { activeProject, activeConversation, attachSkillToComposer, setMainView } = useStudio();
  const effectiveDir = activeConversation?.projectPath || activeProject?.path;
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [selected, setSelected] = useState<SkillEntry | null>(null);

  useEffect(() => {
    void window.agyStudio.listSkills(effectiveDir).then((list) => {
      setSkills(list);
      if (list.length > 0) {
        setSelected((prev) => list.find((s) => s.path === prev?.path) || list[0]);
      } else {
        setSelected(null);
      }
    });
  }, [effectiveDir]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return skills.filter((s) => {
      if (sourceFilter !== 'all' && s.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }, [skills, filter, sourceFilter]);

  return (
    <div className="flex h-full flex-1 overflow-hidden">
      {/* Left list */}
      <div className="bg-sidebar border-border flex w-80 shrink-0 flex-col border-r">
        <div className="border-border space-y-2.5 border-b p-3">
          <div className="text-foreground flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="text-brand size-4" />
            <span>Skills ({skills.length})</span>
          </div>
          <div className="relative">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="搜索技能名称或描述…"
              className="h-7.5 pl-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {['all', 'global', 'builtin', 'agents', 'plugin', 'workspace'].map((src) => (
              <Button
                key={src}
                type="button"
                size="xs"
                variant={sourceFilter === src ? 'secondary' : 'ghost'}
                onClick={() => setSourceFilter(src)}
                className="h-6 px-2 text-xs capitalize"
              >
                {src}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {filtered.map((sk) => {
            const active = selected?.path === sk.path;
            return (
              <button
                key={sk.path}
                type="button"
                onClick={() => setSelected(sk)}
                className={cn(
                  'w-full cursor-pointer rounded-lg border p-2.5 text-left transition-colors',
                  active
                    ? 'bg-accent border-border text-accent-foreground'
                    : 'hover:bg-accent/50 border-transparent'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-foreground truncate font-mono text-xs font-semibold">
                    /{sk.name}
                  </span>
                  <Badge variant="outline" className="h-4 px-1.5 text-[0.6875rem]">
                    {sk.source}
                  </Badge>
                </div>
                <div className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                  {sk.description || '无描述'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right detail */}
      <div className="bg-background flex-1 overflow-y-auto p-6">
        {selected ? (
          <div className="mx-auto max-w-3xl">
            <div className="flex items-start justify-between gap-4 pb-4">
              <div>
                <h2 className="text-foreground font-mono text-lg font-semibold">/{selected.name}</h2>
                <div className="text-muted-foreground mt-1 font-mono text-xs">
                  {selected.path}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    attachSkillToComposer(selected);
                    setMainView(activeConversation ? 'chat' : 'launcher');
                  }}
                >
                  <Sparkles className="size-3.5" /> 引用到对话
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void window.agyStudio.revealInFinder(selected.path)}
                >
                  <FolderOpen className="size-3.5" /> 在 Finder 中显示
                </Button>
              </div>
            </div>
            <Separator className="mb-5" />
            <div
              className="agy-markdown"
              dangerouslySetInnerHTML={{ __html: renderMarkdownHtml(selected.content) }}
            />
          </div>
        ) : (
          <div className="text-muted-foreground py-20 text-center text-xs">
            从左侧选择一个 Skill 查看详细指令
          </div>
        )}
      </div>
    </div>
  );
};
