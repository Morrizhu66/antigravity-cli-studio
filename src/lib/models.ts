import type { AcpConfigOption, AcpModelItem } from '@/types/acp';
import type { EffortChoice, ModelChoice } from '@/components/ai-elements/model-selector';

export const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

export const EFFORT_LABELS: Record<string, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra',
  max: 'Max',
};

export interface NormalizedModelEntry {
  id: string;
  name: string;
  efforts: EffortChoice[];
}

export const DEFAULT_MODEL_CATALOG: NormalizedModelEntry[] = [
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
      { value: 'xhigh', name: 'Extra' },
    ],
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
    ],
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
      { value: 'xhigh', name: 'Extra' },
    ],
  },
  {
    id: 'gemini-pro-orchestrator-neon',
    name: 'Orchestrator (Neon)',
    efforts: [],
  },
  {
    id: 'gemini-pro-orchestrator',
    name: 'Orchestrator (Carbon)',
    efforts: [],
  },
  {
    id: 'gemini-pro-orchestrator-argon',
    name: 'Orchestrator (Argon)',
    efforts: [],
  },
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
    ],
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    efforts: [
      { value: 'low', name: 'Low' },
      { value: 'medium', name: 'Medium' },
      { value: 'high', name: 'High' },
    ],
  },
];

/**
 * Splits legacy compound `agy models` IDs (e.g. `gemini-4-neon-xhigh`) into
 * `{ model: 'gemini-4-neon', effort: 'xhigh' }`. Leaves non-effort suffixes
 * such as `gemini-pro-orchestrator-neon` intact.
 */
export function splitCompoundModelId(rawId?: string): { model: string; effort?: string } {
  if (!rawId) return { model: '' };
  const trimmed = rawId.trim();
  const match = trimmed.match(/^(.+)-(low|medium|high|xhigh|max)$/i);
  if (match && match[1]) {
    return { model: match[1], effort: match[2].toLowerCase() };
  }
  return { model: trimmed };
}

function sortEfforts(values: Iterable<string>): EffortChoice[] {
  const unique = Array.from(new Set(values));
  unique.sort((a, b) => {
    const ia = EFFORT_ORDER.indexOf(a as (typeof EFFORT_ORDER)[number]);
    const ib = EFFORT_ORDER.indexOf(b as (typeof EFFORT_ORDER)[number]);
    const ra = ia === -1 ? 999 : ia;
    const rb = ib === -1 ? 999 : ib;
    return ra - rb;
  });
  return unique.map((v) => ({ value: v, name: EFFORT_LABELS[v] || v }));
}

/**
 * Aggregates flat compound `agy models` entries (e.g. 20 variants) into base
 * models paired with their exact supported thinking efforts.
 */
export function normalizeModelCatalog(cliModels: AcpModelItem[]): NormalizedModelEntry[] {
  if (!cliModels || cliModels.length === 0) {
    return DEFAULT_MODEL_CATALOG;
  }
  const map = new Map<string, { name: string; effortSet: Set<string> }>();
  for (const item of cliModels) {
    const { model, effort } = splitCompoundModelId(item.modelId);
    if (!model) continue;
    const baseName = item.name.replace(/\s+\((Low|Medium|High|XHigh|Extra|Max)\)$/i, '').trim();
    const existing = map.get(model);
    if (existing) {
      if (effort) existing.effortSet.add(effort);
    } else {
      const effortSet = new Set<string>();
      if (effort) effortSet.add(effort);
      map.set(model, { name: baseName || item.name, effortSet });
    }
  }
  if (map.size === 0) return DEFAULT_MODEL_CATALOG;
  return Array.from(map.entries()).map(([id, entry]) => ({
    id,
    name: entry.name,
    efforts: sortEfforts(entry.effortSet),
  }));
}

/**
 * Resolves model choices and dynamic effort choices from live session `configOptions`
 * (authoritative) or falls back cleanly to normalized CLI models / defaults.
 * When `sessionCfg` includes `model`, an absent `thought_level` accurately yields `[]`
 * (e.g. Orchestrator models).
 */
export function resolveModelChoicesAndEfforts(
  sessionCfg: AcpConfigOption[] | undefined,
  cliModels: AcpModelItem[],
  selectedModelId: string
): { models: ModelChoice[]; efforts: EffortChoice[] } {
  const cfgModel = sessionCfg?.find((o) => o.id === 'model');
  if (cfgModel && cfgModel.options.length > 0) {
    const cfgEffort = sessionCfg?.find((o) => o.id === 'thought_level');
    return {
      models: cfgModel.options.map((o) => ({ id: o.value, name: o.name })),
      efforts: cfgEffort?.options ? cfgEffort.options.map((o) => ({ value: o.value, name: o.name })) : [],
    };
  }

  const catalog = normalizeModelCatalog(cliModels);
  const { model: normalizedSelected } = splitCompoundModelId(selectedModelId);
  const matched =
    catalog.find((m) => m.id === normalizedSelected) ||
    DEFAULT_MODEL_CATALOG.find((m) => m.id === normalizedSelected);

  return {
    models: catalog.map((m) => ({ id: m.id, name: m.name })),
    efforts: matched ? matched.efforts : [],
  };
}

/**
 * Clamps a thinking effort to one supported by `efforts`, returning `undefined`
 * when the model has no thinking effort levels.
 */
export function clampEffortForModel(
  effort: string | undefined,
  efforts: EffortChoice[]
): string | undefined {
  if (!efforts || efforts.length === 0) return undefined;
  const lower = effort?.toLowerCase();
  if (lower && efforts.some((e) => e.value === lower)) {
    return lower;
  }
  if (efforts.some((e) => e.value === 'high')) return 'high';
  return efforts[0].value;
}
