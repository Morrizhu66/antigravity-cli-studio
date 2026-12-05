import React from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FONT_SIZE_OPTIONS,
  getMonoFontFamily,
  getUiFontFamily,
  MONO_FONT_PRESETS,
  normalizeMonoFontId,
  normalizeUiFontId,
  UI_FONT_PRESETS,
} from '@/lib/fonts';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';

export const FontSizeSegmentedControl: React.FC<{
  compact?: boolean;
}> = ({ compact = false }) => {
  const { state, updatePreferences } = useStudio();
  const currentSize = Number(state.preferences.fontSize) || 15;

  return (
    <div className="bg-muted grid grid-cols-5 gap-0.5 rounded-lg p-0.5">
      {FONT_SIZE_OPTIONS.map((opt) => {
        const active = currentSize === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => updatePreferences({ fontSize: opt.value })}
            className={cn(
              'cursor-pointer rounded-md font-mono text-xs transition-colors',
              compact ? 'py-1' : 'py-1.5',
              active
                ? 'bg-background text-foreground font-semibold shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
            title={`${opt.label} · ${opt.name}`}
          >
            {opt.value}
          </button>
        );
      })}
    </div>
  );
};

export const TypographyCompactControls: React.FC<{
  showMiniPreview?: boolean;
}> = ({ showMiniPreview = false }) => {
  const { state, updatePreferences } = useStudio();
  const prefs = state.preferences;
  const currentSize = Number(prefs.fontSize) || 15;
  const activeUiFont = normalizeUiFontId(prefs.uiFont);
  const activeMonoFont = normalizeMonoFontId(prefs.monoFont);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label>全局字号</Label>
          <span className="text-muted-foreground font-mono text-xs">
            {currentSize}px · ⌘+ / ⌘-
          </span>
        </div>
        <FontSizeSegmentedControl />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>界面与正文字体</Label>
          <Select
            value={activeUiFont}
            onValueChange={(v) => updatePreferences({ uiFont: v })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {UI_FONT_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  <span style={{ fontFamily: preset.stack }} className="font-medium">
                    {preset.name}
                  </span>
                  <span className="text-muted-foreground ml-1.5 text-xs">
                    · {preset.subtitle}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label>代码与终端字体</Label>
          <Select
            value={activeMonoFont}
            onValueChange={(v) => updatePreferences({ monoFont: v })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MONO_FONT_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  <span style={{ fontFamily: preset.stack }} className="font-medium">
                    {preset.name}
                  </span>
                  <span className="text-muted-foreground ml-1.5 text-xs">
                    · {preset.subtitle}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {showMiniPreview && (
        <div
          className="border-border bg-muted/35 flex h-9 items-center justify-between gap-3 rounded-lg border px-3 text-xs"
          style={{ fontFamily: getUiFontFamily(activeUiFont) }}
        >
          <span className="text-foreground truncate">
            中文正文与 English Mixed 排版预览
          </span>
          <code
            className="text-brand shrink-0 truncate"
            style={{ fontFamily: getMonoFontFamily(activeMonoFont) }}
          >
            const agy = &quot;ready&quot;;
          </code>
        </div>
      )}
    </div>
  );
};
