import React from 'react';
import { CheckIcon, MoonIcon, SunIcon } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { DARK_THEMES, getThemePreset, LIGHT_THEMES, type ThemeDefinition } from '@/lib/themes';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';

const ThemeSwatchCard: React.FC<{
  preset: ThemeDefinition;
  active: boolean;
  compact?: boolean;
  onSelect: () => void;
}> = ({ preset, active, compact = false, onSelect }) => (
  <button
    type="button"
    onClick={onSelect}
    className={cn(
      'flex cursor-pointer flex-col gap-1.5 rounded-lg border text-left transition-all',
      compact ? 'p-2' : 'p-2.5',
      active
        ? 'border-brand bg-accent/70 ring-brand/20 ring-2'
        : 'border-border hover:bg-accent/40'
    )}
  >
    <div className="flex items-center justify-between gap-1">
      <span className="text-foreground truncate text-xs font-medium">{preset.name}</span>
      {active && <CheckIcon className="text-brand size-3 shrink-0" />}
    </div>
    <div className="flex items-center gap-1">
      {preset.swatches.map((hex, i) => (
        <span
          key={i}
          className={cn(
            'flex-1 rounded-[3px] ring-1 ring-black/10 ring-inset dark:ring-white/10',
            compact ? 'h-2.5' : 'h-3'
          )}
          style={{ backgroundColor: hex }}
        />
      ))}
    </div>
    {!compact && (
      <span className="text-muted-foreground line-clamp-1 text-[0.6875rem]">{preset.tag}</span>
    )}
  </button>
);

export const ThemePresetGrid: React.FC<{
  columns?: 2 | 3;
  compact?: boolean;
}> = ({ columns = 3, compact = false }) => {
  const { state, updatePreferences } = useStudio();
  const active = getThemePreset(state.preferences.theme);
  const gridCls =
    columns === 2 ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-1 gap-2 sm:grid-cols-3';

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="text-muted-foreground flex items-center gap-1.5 text-[0.6875rem] font-medium">
          <MoonIcon className="size-3" />
          <span>暗色系 ({DARK_THEMES.length})</span>
        </div>
        <div className={gridCls}>
          {DARK_THEMES.map((preset) => (
            <ThemeSwatchCard
              key={preset.id}
              preset={preset}
              active={active.id === preset.id}
              compact={compact}
              onSelect={() => updatePreferences({ theme: preset.id })}
            />
          ))}
        </div>
      </div>

      <Separator />

      <div className="space-y-1.5">
        <div className="text-muted-foreground flex items-center gap-1.5 text-[0.6875rem] font-medium">
          <SunIcon className="size-3" />
          <span>亮色系 ({LIGHT_THEMES.length})</span>
        </div>
        <div className={gridCls}>
          {LIGHT_THEMES.map((preset) => (
            <ThemeSwatchCard
              key={preset.id}
              preset={preset}
              active={active.id === preset.id}
              compact={compact}
              onSelect={() => updatePreferences({ theme: preset.id })}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
