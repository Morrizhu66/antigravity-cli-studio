import React, { useMemo, useState } from 'react';
import { CheckIcon, ChevronsUpDownIcon, SparklesIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

export interface ModelChoice {
  id: string;
  name: string;
}

export interface EffortChoice {
  value: string;
  name: string;
}

export interface ModelSelectorProps {
  models: ModelChoice[];
  currentModel: string;
  onSelectModel: (modelId: string) => void;
  efforts?: EffortChoice[];
  currentEffort?: string;
  onSelectEffort?: (effort: string) => void;
  compact?: boolean;
  side?: 'top' | 'bottom';
  align?: 'start' | 'end';
  disabled?: boolean;
  onResetToMain?: () => void;
  resetLabel?: string;
  triggerSlot?: string;
}

function getProviderGroup(id: string, name: string): string {
  const s = `${id} ${name}`.toLowerCase();
  if (s.includes('orchestrator')) return 'Orchestrator';
  if (s.includes('claude') || s.includes('opus') || s.includes('sonnet')) return 'Anthropic Claude';
  if (s.includes('gemini')) return 'Google Gemini';
  return 'Other Models';
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({
  models,
  currentModel,
  onSelectModel,
  efforts = [],
  currentEffort,
  onSelectEffort,
  compact = false,
  side = 'top',
  align = 'start',
  disabled = false,
  onResetToMain,
  resetLabel = '跟随主对话模型',
  triggerSlot,
}) => {
  const [open, setOpen] = useState(false);

  const activeChoice = useMemo(
    () => models.find((m) => m.id === currentModel),
    [models, currentModel]
  );

  const displayEffort = useMemo(() => {
    if (!currentEffort || efforts.length === 0) return undefined;
    return efforts.find((e) => e.value === currentEffort)?.name || currentEffort;
  }, [currentEffort, efforts]);

  const grouped = useMemo(() => {
    const map = new Map<string, ModelChoice[]>();
    for (const m of models) {
      const grp = getProviderGroup(m.id, m.name);
      const list = map.get(grp) || [];
      list.push(m);
      map.set(grp, list);
    }
    return Array.from(map.entries());
  }, [models]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          role="combobox"
          disabled={disabled}
          aria-expanded={open}
          data-slot={triggerSlot || 'model-selector-trigger'}
          className={cn(
            'text-foreground/90 hover:text-foreground h-6.5 justify-between gap-1.5 px-2 text-xs font-medium',
            compact ? 'min-w-0 shrink max-w-[190px]' : 'max-w-[230px]'
          )}
        >
          <SparklesIcon className="text-brand size-3 shrink-0" />
          <span className="min-w-0 truncate">{activeChoice?.name || currentModel || '选择模型'}</span>
          {displayEffort && (
            <Badge
              variant="secondary"
              className="h-4 shrink-0 px-1 font-mono text-[0.6875rem] capitalize"
            >
              {displayEffort}
            </Badge>
          )}
          <ChevronsUpDownIcon className="size-3 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>

      <PopoverContent side={side} align={align} className="w-76 p-0">
        <Command>
          <CommandInput placeholder="搜索模型名称或 ID…" className="h-9 text-xs" />
          <CommandList className="max-h-60">
            <CommandEmpty>未找到匹配的模型。</CommandEmpty>
            {grouped.map(([groupName, list]) => (
              <CommandGroup key={groupName} heading={groupName}>
                {list.map((m) => {
                  const selected = m.id === currentModel;
                  return (
                    <CommandItem
                      key={m.id}
                      value={`${m.name} ${m.id}`}
                      onSelect={() => {
                        onSelectModel(m.id);
                        setOpen(false);
                      }}
                    >
                      <CheckIcon
                        className={cn('size-3.5 shrink-0', selected ? 'opacity-100' : 'opacity-0')}
                      />
                      <span className="truncate font-medium">{m.name}</span>
                      <span className="text-muted-foreground ml-auto truncate font-mono text-[0.6875rem]">
                        {m.id}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>

        {efforts.length > 0 && onSelectEffort && (
          <>
            <Separator />
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="text-muted-foreground text-xs font-medium">Thinking</span>
              <div className="flex items-center gap-1">
                {efforts.map((eff) => (
                  <Button
                    key={eff.value}
                    type="button"
                    size="xs"
                    variant={currentEffort === eff.value ? 'secondary' : 'ghost'}
                    onClick={() => onSelectEffort(eff.value)}
                    className="h-6 px-2 text-xs"
                  >
                    {eff.name}
                  </Button>
                ))}
              </div>
            </div>
          </>
        )}

        {onResetToMain && (
          <>
            <Separator />
            <div className="px-2 py-1.5">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  onResetToMain();
                  setOpen(false);
                }}
                className="text-muted-foreground hover:text-foreground h-6.5 w-full justify-center text-xs"
              >
                {resetLabel}
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
};
