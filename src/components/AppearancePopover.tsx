import React, { useState } from 'react';
import { ArrowRightIcon, PaletteIcon } from 'lucide-react';
import { ThemePresetGrid } from '@/components/ThemePresetGrid';
import { FontSizeSegmentedControl } from '@/components/TypographyCompactControls';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { getThemePreset } from '@/lib/themes';
import { useStudio } from '@/store/StudioContext';

export const AppearancePopover: React.FC = () => {
  const { state, openSettings } = useStudio();
  const [open, setOpen] = useState(false);
  const active = getThemePreset(state.preferences.theme);
  const currentSize = Number(state.preferences.fontSize) || 15;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              data-slot="theme-popover-trigger"
              className="app-no-drag text-muted-foreground hover:text-foreground h-7 gap-1.5 px-2 text-xs font-medium"
            >
              <span
                className="size-2.5 shrink-0 rounded-full ring-1 ring-black/20 dark:ring-white/25"
                style={{ backgroundColor: active.swatches[3] }}
              />
              <PaletteIcon className="size-3.5" />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          外观与字号 · {active.name} · {currentSize}px
        </TooltipContent>
      </Tooltip>

      <PopoverContent side="top" align="start" className="w-80 space-y-3 p-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-foreground font-semibold">全局字号</span>
            <span className="text-muted-foreground font-mono">{currentSize}px</span>
          </div>
          <FontSizeSegmentedControl compact />
        </div>

        <Separator />

        <ThemePresetGrid columns={2} compact />

        <Separator />

        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            setOpen(false);
            openSettings('appearance');
          }}
          className="text-muted-foreground hover:text-foreground h-7 w-full justify-between px-2 text-xs"
        >
          <span>更多字体与排版设置</span>
          <ArrowRightIcon className="size-3.5" />
        </Button>
      </PopoverContent>
    </Popover>
  );
};
