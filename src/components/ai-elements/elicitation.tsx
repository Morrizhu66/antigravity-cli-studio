import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2Icon,
  CheckIcon,
  CornerDownLeftIcon,
  ExternalLinkIcon,
  HelpCircleIcon,
  XCircleIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import type {
  AcpElicitationChoice,
  AcpElicitationFieldSchema,
  AcpElicitationResponse,
} from '@/types/acp';
import type { ElicitationAnswerSummary, ElicitationBlock } from '@/types/ipc';

interface ParsedChoice {
  value: string;
  label: string;
  recommended: boolean;
  description?: string;
}

interface ParsedQuestionField {
  key: string;
  otherKey?: string;
  title: string;
  description?: string;
  required: boolean;
  kind: 'single' | 'multi' | 'boolean' | 'number' | 'text';
  choices: ParsedChoice[];
  defaultValue?: unknown;
}

function parseChoiceLabel(raw: string): { label: string; recommended: boolean } {
  const recRe = /^\s*\(?\s*(?:Recommended|推荐)\s*\)?\s*[:：\-]?\s*/i;
  if (recRe.test(raw)) {
    return { label: raw.replace(recRe, '').trim() || raw.trim(), recommended: true };
  }
  return { label: raw.trim(), recommended: false };
}

function normalizeChoices(list?: AcpElicitationChoice[], enumVals?: string[], enumNames?: string[]): ParsedChoice[] {
  if (Array.isArray(list) && list.length > 0) {
    return list.map((item) => {
      const parsed = parseChoiceLabel(item.title || item.const);
      return {
        value: item.const,
        label: parsed.label,
        recommended: parsed.recommended,
        description: item.description,
      };
    });
  }
  if (Array.isArray(enumVals) && enumVals.length > 0) {
    return enumVals.map((v, i) => {
      const parsed = parseChoiceLabel(enumNames?.[i] || v);
      return {
        value: v,
        label: parsed.label,
        recommended: parsed.recommended,
      };
    });
  }
  return [];
}

function parseSchemaFields(
  schema?: ElicitationBlock['requestedSchema']
): ParsedQuestionField[] {
  const props = schema?.properties || {};
  const requiredSet = new Set(schema?.required || []);
  const keys = Object.keys(props);
  const consumedOtherKeys = new Set<string>();
  const fields: ParsedQuestionField[] = [];

  for (const key of keys) {
    if (consumedOtherKeys.has(key)) continue;
    const spec: AcpElicitationFieldSchema = props[key] || {};
    const maybeOtherKey = `${key}_other`;
    const hasPairedOther =
      Object.prototype.hasOwnProperty.call(props, maybeOtherKey) &&
      (props[maybeOtherKey]?.type === 'string' || !props[maybeOtherKey]?.type);

    // Determine field kind
    const singleChoices = normalizeChoices(spec.oneOf, spec.enum, spec.enumNames);
    const multiChoices =
      spec.type === 'array'
        ? normalizeChoices(
            spec.items?.anyOf || spec.items?.oneOf,
            spec.items?.enum
          )
        : [];

    let kind: ParsedQuestionField['kind'] = 'text';
    let choices: ParsedChoice[] = [];
    if (multiChoices.length > 0 || spec.type === 'array') {
      kind = 'multi';
      choices = multiChoices;
    } else if (singleChoices.length > 0) {
      kind = 'single';
      choices = singleChoices;
    } else if (spec.type === 'boolean') {
      kind = 'boolean';
    } else if (spec.type === 'number' || spec.type === 'integer') {
      kind = 'number';
    }

    if (hasPairedOther && (kind === 'single' || kind === 'multi')) {
      consumedOtherKeys.add(maybeOtherKey);
    }

    fields.push({
      key,
      otherKey: hasPairedOther && (kind === 'single' || kind === 'multi') ? maybeOtherKey : undefined,
      title: spec.title || key,
      description: spec.description,
      required: requiredSet.has(key),
      kind,
      choices,
      defaultValue: spec.default,
    });
  }

  return fields;
}

export interface ElicitationCardProps {
  block: ElicitationBlock;
  onRespond: (
    response: AcpElicitationResponse,
    summary: ElicitationAnswerSummary[]
  ) => void;
}

export const ElicitationCard: React.FC<ElicitationCardProps> = ({ block, onRespond }) => {
  const fields = useMemo(
    () => parseSchemaFields(block.requestedSchema),
    [block.requestedSchema]
  );

  // Per-field interactive values
  const [singleValues, setSingleValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of fields) {
      if (f.kind === 'single') {
        const rec = f.choices.find((c) => c.recommended);
        if (typeof f.defaultValue === 'string') init[f.key] = f.defaultValue;
        else if (rec) init[f.key] = rec.value;
      }
    }
    return init;
  });

  const [multiValues, setMultiValues] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {};
    for (const f of fields) {
      if (f.kind === 'multi') {
        init[f.key] = Array.isArray(f.defaultValue) ? (f.defaultValue as string[]) : [];
      }
    }
    return init;
  });

  const [otherSelected, setOtherSelected] = useState<Record<string, boolean>>({});
  const [otherText, setOtherText] = useState<Record<string, string>>({});
  const [textValues, setTextValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of fields) {
      if (f.kind === 'text' || f.kind === 'number') {
        init[f.key] = f.defaultValue !== undefined ? String(f.defaultValue) : '';
      }
    }
    return init;
  });
  const [boolValues, setBoolValues] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const f of fields) {
      if (f.kind === 'boolean') init[f.key] = Boolean(f.defaultValue);
    }
    return init;
  });
  const [submitting, setSubmitting] = useState(false);

  const isPending = block.state === 'pending';

  const canSubmit = useMemo(() => {
    if (block.mode === 'url') return true;
    if (fields.length === 0) return true;
    return fields.every((f) => {
      if (f.kind === 'single') {
        if (otherSelected[f.key]) return Boolean((otherText[f.key] || '').trim());
        return Boolean(singleValues[f.key]) || !f.required;
      }
      if (f.kind === 'multi') {
        const picked = (multiValues[f.key] || []).length;
        const custom = Boolean(otherSelected[f.key] && (otherText[f.key] || '').trim());
        return picked > 0 || custom || !f.required;
      }
      if (f.kind === 'text' || f.kind === 'number') {
        return !f.required || Boolean((textValues[f.key] || '').trim());
      }
      return true;
    });
  }, [block.mode, fields, multiValues, otherSelected, otherText, singleValues, textValues]);

  const handleSubmit = () => {
    if (!isPending || submitting || !canSubmit) return;
    setSubmitting(true);

    if (block.mode === 'url') {
      onRespond(
        { action: 'accept' },
        [{ question: block.message || '外部链接确认', answer: block.url || '已确认' }]
      );
      return;
    }

    const content: Record<string, unknown> = {};
    const summary: ElicitationAnswerSummary[] = [];

    for (const f of fields) {
      if (f.kind === 'single') {
        if (f.otherKey && otherSelected[f.key] && (otherText[f.key] || '').trim()) {
          const custom = otherText[f.key].trim();
          content[f.otherKey] = custom;
          summary.push({ question: f.title, answer: custom });
        } else if (singleValues[f.key]) {
          const val = singleValues[f.key];
          content[f.key] = val;
          const choice = f.choices.find((c) => c.value === val);
          summary.push({ question: f.title, answer: choice?.label || val });
        }
      } else if (f.kind === 'multi') {
        const vals = multiValues[f.key] || [];
        const labels: string[] = [];
        if (vals.length > 0) {
          content[f.key] = vals;
          for (const v of vals) {
            const c = f.choices.find((ch) => ch.value === v);
            labels.push(c?.label || v);
          }
        }
        if (f.otherKey && otherSelected[f.key] && (otherText[f.key] || '').trim()) {
          const custom = otherText[f.key].trim();
          content[f.otherKey] = custom;
          labels.push(custom);
        }
        if (labels.length > 0) {
          summary.push({ question: f.title, answer: labels.join('、') });
        }
      } else if (f.kind === 'boolean') {
        const b = Boolean(boolValues[f.key]);
        content[f.key] = b;
        summary.push({ question: f.title, answer: b ? '是' : '否' });
      } else if (f.kind === 'number') {
        const raw = (textValues[f.key] || '').trim();
        if (raw !== '') {
          const n = Number(raw);
          content[f.key] = Number.isNaN(n) ? raw : n;
          summary.push({ question: f.title, answer: raw });
        }
      } else {
        const raw = (textValues[f.key] || '').trim();
        if (raw !== '') {
          content[f.key] = raw;
          summary.push({ question: f.title, answer: raw });
        }
      }
    }

    onRespond({ action: 'accept', content }, summary);
  };

  const handleDecline = (action: 'decline' | 'cancel') => {
    if (!isPending || submitting) return;
    setSubmitting(true);
    onRespond(
      { action },
      [{ question: block.message || '问询', answer: action === 'decline' ? '已跳过' : '已取消' }]
    );
  };

  // Single-question single-select keyboard shortcuts (1-9 pick, Enter submit)
  useEffect(() => {
    if (!isPending || block.mode !== 'form' || fields.length !== 1 || fields[0].kind !== 'single') {
      return;
    }
    const field = fields[0];
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = Number(e.key);
      if (num >= 1 && num <= field.choices.length) {
        e.preventDefault();
        setOtherSelected((prev) => ({ ...prev, [field.key]: false }));
        setSingleValues((prev) => ({ ...prev, [field.key]: field.choices[num - 1].value }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [block.mode, fields, isPending]);

  // Persistent Answered Receipt (quiet, calm, native Antigravity style)
  if (!isPending) {
    const accepted = block.action === 'accept';
    return (
      <div
        data-slot="elicitation-receipt"
        className="border-border/60 bg-muted/30 my-1.5 rounded-xl border px-3.5 py-2.5 text-xs"
      >
        <div className="flex items-center gap-2">
          {accepted ? (
            <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-500" />
          ) : (
            <XCircleIcon className="text-muted-foreground size-3.5 shrink-0" />
          )}
          <span className="text-muted-foreground font-medium">
            {accepted ? '已回答问询' : block.action === 'decline' ? '已跳过问询' : '已取消问询'}
          </span>
        </div>
        {block.summary && block.summary.length > 0 && (
          <div className="mt-2 space-y-1.5 pl-5">
            {block.summary.map((item, idx) => (
              <div key={idx} className="flex flex-wrap items-baseline gap-1.5">
                <span className="text-muted-foreground">{item.question}</span>
                <Badge variant="secondary" className="font-normal">
                  {item.answer}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Card
      data-slot="elicitation-card"
      className="border-brand/35 bg-card my-2 gap-4 rounded-2xl p-4 shadow-sm"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircleIcon className="text-brand size-4 shrink-0" />
          <span className="text-foreground text-sm font-semibold">
            {fields.length > 1 ? `需要确认 ${fields.length} 个问题` : '需要你的确认'}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => handleDecline('decline')}
          className="text-muted-foreground hover:text-foreground"
        >
          跳过
        </Button>
      </div>

      {/* URL Mode */}
      {block.mode === 'url' ? (
        <div className="space-y-3">
          <p className="text-foreground text-sm leading-relaxed">{block.message}</p>
          {block.url && (
            <div className="border-border bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="text-muted-foreground truncate font-mono text-xs">{block.url}</span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void window.agyStudio.openExternalUrl(block.url!)}
              >
                <ExternalLinkIcon className="size-3" />
                打开链接
              </Button>
            </div>
          )}
        </div>
      ) : (
        /* Form / ask_question Mode */
        <div className="space-y-4">
          {fields.map((field, fIdx) => {
            const isOtherActive = Boolean(otherSelected[field.key]);
            return (
              <div key={field.key} className="space-y-2">
                <div className="flex items-baseline gap-2">
                  {fields.length > 1 && (
                    <span className="text-brand font-mono text-xs font-semibold">
                      {fIdx + 1}/{fields.length}
                    </span>
                  )}
                  <div className="text-foreground text-sm font-medium leading-snug">
                    {field.title}
                  </div>
                  {field.kind === 'multi' && (
                    <Badge variant="outline" className="text-[0.6875rem]">
                      可多选
                    </Badge>
                  )}
                </div>

                {field.description && (
                  <div className="text-muted-foreground text-xs">{field.description}</div>
                )}

                {/* Single-select choices */}
                {field.kind === 'single' && (
                  <div className="space-y-1.5">
                    {field.choices.map((ch, cIdx) => {
                      const selected = !isOtherActive && singleValues[field.key] === ch.value;
                      return (
                        <button
                          key={ch.value}
                          type="button"
                          onClick={() => {
                            setOtherSelected((prev) => ({ ...prev, [field.key]: false }));
                            setSingleValues((prev) => ({ ...prev, [field.key]: ch.value }));
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                            selected
                              ? 'border-brand/70 bg-brand/8 text-foreground shadow-2xs'
                              : 'border-border/80 bg-background/60 text-foreground/90 hover:border-foreground/25 hover:bg-accent/40'
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-xs',
                              selected
                                ? 'border-brand bg-brand text-brand-foreground font-semibold'
                                : 'border-border text-muted-foreground'
                            )}
                          >
                            {selected ? <CheckIcon className="size-3 stroke-[2.5]" /> : cIdx + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm leading-snug">
                              <span className={selected ? 'font-medium' : ''}>{ch.label}</span>
                              {ch.recommended && (
                                <Badge variant="info" className="rounded-full px-1.5 py-0 text-[0.6875rem]">
                                  推荐
                                </Badge>
                              )}
                            </div>
                            {ch.description && (
                              <div className="text-muted-foreground text-xs">{ch.description}</div>
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {/* Paired Other free-form choice */}
                    {field.otherKey && (
                      <div
                        className={cn(
                          'rounded-xl border px-3 py-2 transition-all',
                          isOtherActive
                            ? 'border-brand/70 bg-brand/8'
                            : 'border-border/80 bg-background/60 hover:border-foreground/25'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setOtherSelected((prev) => ({ ...prev, [field.key]: true }))
                          }
                          className="flex w-full cursor-pointer items-center gap-2.5 text-left text-sm"
                        >
                          <span
                            className={cn(
                              'inline-flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-xs',
                              isOtherActive
                                ? 'border-brand bg-brand text-brand-foreground font-semibold'
                                : 'border-border text-muted-foreground'
                            )}
                          >
                            {isOtherActive ? (
                              <CheckIcon className="size-3 stroke-[2.5]" />
                            ) : (
                              field.choices.length + 1
                            )}
                          </span>
                          <span className="text-muted-foreground">其他（自定义回答）</span>
                        </button>
                        {isOtherActive && (
                          <div className="mt-2 pl-7">
                            <Input
                              autoFocus
                              value={otherText[field.key] || ''}
                              onChange={(e) =>
                                setOtherText((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing && canSubmit) {
                                  e.preventDefault();
                                  handleSubmit();
                                }
                              }}
                              placeholder="输入你的自定义想法…"
                              className="h-8 text-sm"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Multi-select choices */}
                {field.kind === 'multi' && (
                  <div className="space-y-1.5">
                    {field.choices.map((ch) => {
                      const picked = (multiValues[field.key] || []).includes(ch.value);
                      const toggle = () => {
                        setMultiValues((prev) => {
                          const cur = prev[field.key] || [];
                          const next = cur.includes(ch.value)
                            ? cur.filter((v) => v !== ch.value)
                            : [...cur, ch.value];
                          return { ...prev, [field.key]: next };
                        });
                      };
                      return (
                        <div
                          key={ch.value}
                          onClick={toggle}
                          className={cn(
                            'flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                            picked
                              ? 'border-brand/70 bg-brand/8 text-foreground'
                              : 'border-border/80 bg-background/60 text-foreground/90 hover:border-foreground/25 hover:bg-accent/40'
                          )}
                        >
                          <Checkbox
                            checked={picked}
                            onCheckedChange={toggle}
                            onClick={(e) => e.stopPropagation()}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm leading-snug">
                              <span className={picked ? 'font-medium' : ''}>{ch.label}</span>
                              {ch.recommended && (
                                <Badge variant="info" className="rounded-full px-1.5 py-0 text-[0.6875rem]">
                                  推荐
                                </Badge>
                              )}
                            </div>
                            {ch.description && (
                              <div className="text-muted-foreground text-xs">{ch.description}</div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {field.otherKey && (
                      <div
                        className={cn(
                          'rounded-xl border px-3 py-2 transition-all',
                          isOtherActive
                            ? 'border-brand/70 bg-brand/8'
                            : 'border-border/80 bg-background/60 hover:border-foreground/25'
                        )}
                      >
                        <div
                          onClick={() =>
                            setOtherSelected((prev) => ({
                              ...prev,
                              [field.key]: !prev[field.key],
                            }))
                          }
                          className="flex cursor-pointer items-center gap-2.5 text-sm"
                        >
                          <Checkbox
                            checked={isOtherActive}
                            onCheckedChange={(v) =>
                              setOtherSelected((prev) => ({ ...prev, [field.key]: v }))
                            }
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span className="text-muted-foreground">其他补充（自定义输入）</span>
                        </div>
                        {isOtherActive && (
                          <div className="mt-2 pl-6">
                            <Input
                              autoFocus
                              value={otherText[field.key] || ''}
                              onChange={(e) =>
                                setOtherText((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              placeholder="输入补充内容…"
                              className="h-8 text-sm"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Generic Boolean field */}
                {field.kind === 'boolean' && (
                  <div className="border-border flex items-center justify-between rounded-xl border px-3 py-2">
                    <span className="text-muted-foreground text-xs">
                      {boolValues[field.key] ? '已开启 (true)' : '未开启 (false)'}
                    </span>
                    <Switch
                      checked={Boolean(boolValues[field.key])}
                      onCheckedChange={(v) =>
                        setBoolValues((prev) => ({ ...prev, [field.key]: v }))
                      }
                    />
                  </div>
                )}

                {/* Generic Text / Number field */}
                {(field.kind === 'text' || field.kind === 'number') && (
                  <Input
                    type={field.kind === 'number' ? 'number' : 'text'}
                    value={textValues[field.key] || ''}
                    onChange={(e) =>
                      setTextValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder="请输入回答…"
                    className="h-8.5 text-sm"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-muted-foreground text-xs">
          {block.mode === 'form' && fields.length === 1 && fields[0].kind === 'single'
            ? '可按数字键快速选择'
            : '提交后 Agent 将依据你的选择继续执行'}
        </span>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => handleDecline('cancel')}
          >
            取消
          </Button>
          <Button
            type="button"
            variant="brand"
            size="sm"
            disabled={!canSubmit || submitting}
            onClick={handleSubmit}
          >
            <span>{block.mode === 'url' ? '已完成并继续' : '提交回答'}</span>
            <CornerDownLeftIcon className="size-3.5" />
          </Button>
        </div>
      </div>
    </Card>
  );
};
