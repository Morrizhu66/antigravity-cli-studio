export interface FontPreset {
  id: string;
  name: string;
  subtitle: string;
  category: 'sans' | 'serif' | 'cjk' | 'mono';
  stack: string;
  sample: string;
}

export const UI_FONT_PRESETS: FontPreset[] = [
  {
    id: 'google-sans',
    name: 'Google Sans + 苹方',
    subtitle: '谷歌几何无衬线',
    category: 'sans',
    stack:
      "'Google Sans Flex Variable', 'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif",
    sample: '明快优雅 · Google Sans 123',
  },
  {
    id: 'geist',
    name: 'Geist + 苹方',
    subtitle: '现代极简无衬线',
    category: 'sans',
    stack: "'Geist Variable', 'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif",
    sample: '清晰利落 · Clean & Modern 123',
  },
  {
    id: 'pingfang',
    name: '系统原生 (SF Pro + 苹方)',
    subtitle: 'macOS 原生观感',
    category: 'cjk',
    stack: "'PingFang SC', -apple-system, BlinkMacSystemFont, sans-serif",
    sample: '原生精致 · macOS System Style',
  },
  {
    id: 'wenkai',
    name: '霞鹜文楷',
    subtitle: '温润书卷中文',
    category: 'cjk',
    stack: "'LXGW WenKai Lite', 'PingFang SC', serif",
    sample: '温润书卷气 · Gentle Reading Flow',
  },
  {
    id: 'serif',
    name: 'Newsreader + 华文宋体',
    subtitle: '长文衬线阅读',
    category: 'serif',
    stack: "'Newsreader Variable', 'Songti SC', 'New York', Georgia, serif",
    sample: '深度阅读 · Editorial Serif',
  },
];

export const MONO_FONT_PRESETS: FontPreset[] = [
  {
    id: 'google-sans-code',
    name: 'Google Sans Code',
    subtitle: '谷歌编程等宽',
    category: 'mono',
    stack: "'Google Sans Code Variable', 'SF Mono', Menlo, monospace",
    sample: 'const agy = () => "ready";',
  },
  {
    id: 'geist-mono',
    name: 'Geist Mono',
    subtitle: '极简现代等宽',
    category: 'mono',
    stack: "'Geist Mono Variable', 'SF Mono', Menlo, monospace",
    sample: 'const agy = () => "ready";',
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    subtitle: '经典高辨识等宽',
    category: 'mono',
    stack: "'JetBrains Mono Variable', 'SF Mono', Menlo, monospace",
    sample: 'const agy = () => "ready";',
  },
  {
    id: 'sf-mono',
    name: 'SF Mono',
    subtitle: 'macOS 原生等宽',
    category: 'mono',
    stack: "ui-monospace, 'SF Mono', Menlo, monospace",
    sample: 'const agy = () => "ready";',
  },
];

export const FONT_SIZE_OPTIONS = [
  { value: 13, label: '13px', name: '偏小' },
  { value: 14, label: '14px', name: '紧凑' },
  { value: 15, label: '15px', name: '标准' },
  { value: 16, label: '16px', name: '舒适' },
  { value: 18, label: '18px', name: '大号' },
] as const;

const LEGACY_UI_FONT_MAP: Record<string, string> = {
  inter: 'geist',
  jakarta: 'geist',
  plex: 'geist',
  hiragino: 'pingfang',
  rounded: 'pingfang',
};

const LEGACY_MONO_FONT_MAP: Record<string, string> = {
  'fira-code': 'geist-mono',
  menlo: 'sf-mono',
  'wenkai-mono': 'sf-mono',
};

export function normalizeUiFontId(id?: string): string {
  const mapped = id ? LEGACY_UI_FONT_MAP[id] || id : 'geist';
  return UI_FONT_PRESETS.some((f) => f.id === mapped) ? mapped : 'geist';
}

export function normalizeMonoFontId(id?: string): string {
  const mapped = id ? LEGACY_MONO_FONT_MAP[id] || id : 'geist-mono';
  return MONO_FONT_PRESETS.some((f) => f.id === mapped) ? mapped : 'geist-mono';
}

export function getUiFontFamily(id?: string): string {
  const resolved = normalizeUiFontId(id);
  return (UI_FONT_PRESETS.find((f) => f.id === resolved) || UI_FONT_PRESETS[0]).stack;
}

export function getMonoFontFamily(id?: string): string {
  const resolved = normalizeMonoFontId(id);
  return (MONO_FONT_PRESETS.find((f) => f.id === resolved) || MONO_FONT_PRESETS[0]).stack;
}

/**
 * Maps the user's chosen reading size (13-18px) to the root <html> font-size
 * so every rem-based UI element (sidebar, titlebar, right pane, composer, dialogs,
 * badges, settings, markdown) scales harmoniously as one system.
 */
export function getRootFontSizePx(fontSize?: number): number {
  const s = Number(fontSize) || 15;
  if (s <= 13) return 14;
  if (s <= 14) return 15;
  if (s <= 15) return 16;
  if (s <= 16) return 17.5;
  return 19.5;
}
