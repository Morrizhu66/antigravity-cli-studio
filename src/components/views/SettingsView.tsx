import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Cpu,
  FolderCog,
  FolderOpen,
  Palette,
  RefreshCw,
  Rocket,
  RotateCcw,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Terminal,
  Zap,
} from 'lucide-react';
import { ThemePresetGrid } from '@/components/ThemePresetGrid';
import { TypographyCompactControls } from '@/components/TypographyCompactControls';
import {
  clampEffortForModel,
  normalizeModelCatalog,
  splitCompoundModelId,
} from '@/lib/models';
import { getThemePreset } from '@/lib/themes';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
import { cn } from '@/lib/utils';
import { type SettingsSection, useStudio } from '@/store/StudioContext';

const NAV_ITEMS: Array<{
  id: SettingsSection;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: '通用与默认', desc: '模型、模式与安全权限', icon: SlidersHorizontal },
  { id: 'appearance', label: '外观与排版', desc: '主题、字体与字号缩放', icon: Palette },
  { id: 'workspace', label: '工作区覆盖', desc: '按项目独立配置参数', icon: FolderCog },
  { id: 'system', label: '引擎与系统', desc: 'CLI 路径、启动器与诊断', icon: Cpu },
];

const WIDTH_OPTIONS = [
  { id: 'narrow' as const, label: '紧凑', hint: 'Narrow' },
  { id: 'standard' as const, label: '标准', hint: 'Standard' },
  { id: 'wide' as const, label: '宽屏', hint: 'Wide' },
];

export const SettingsView: React.FC = () => {
  const {
    cliInfo,
    acpStatus,
    launcherStatus,
    state,
    activeProject,
    availableModels,
    settingsSection,
    setSettingsSection,
    updatePreferences,
    updateProjectOverrides,
    reconnectAcp,
    setTurboMode,
    refreshCliAndModels,
  } = useStudio();

  const [agyPathDraft, setAgyPathDraft] = useState(state.preferences.agyPath);
  const [appDataDirDraft, setAppDataDirDraft] = useState(state.preferences.appDataDir);
  const [cliSettingsJson, setCliSettingsJson] = useState('');
  const [installMsg, setInstallMsg] = useState('');
  const [diagOpen, setDiagOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    activeProject?.id || state.projects[0]?.id || ''
  );

  useEffect(() => {
    if (!selectedProjectId && (activeProject?.id || state.projects[0]?.id)) {
      setSelectedProjectId(activeProject?.id || state.projects[0]?.id || '');
    } else if (
      selectedProjectId &&
      !state.projects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(activeProject?.id || state.projects[0]?.id || '');
    }
  }, [activeProject?.id, selectedProjectId, state.projects]);

  useEffect(() => {
    if (settingsSection !== 'system') return;
    void window.agyStudio.readCliSettings().then((obj) => {
      setCliSettingsJson(JSON.stringify(obj, null, 2));
    });
  }, [settingsSection]);

  const catalog = useMemo(() => normalizeModelCatalog(availableModels), [availableModels]);
  const prefs = state.preferences;

  const currentDefaultModel = splitCompoundModelId(prefs.defaultModel).model;
  const defaultModelEntry = catalog.find((m) => m.id === currentDefaultModel);
  const defaultEfforts = defaultModelEntry?.efforts || [];

  const targetProject =
    state.projects.find((p) => p.id === selectedProjectId) ||
    activeProject ||
    state.projects[0];

  const projOverrideModel = splitCompoundModelId(targetProject?.overrides?.model).model;
  const projOverrideModelEntry = catalog.find((m) => m.id === projOverrideModel);
  const projOverrideEfforts = projOverrideModelEntry?.efforts || [];
  const hasAnyProjectOverride = Boolean(
    targetProject?.overrides?.mode ||
      targetProject?.overrides?.model ||
      targetProject?.overrides?.effort
  );

  const activeTheme = getThemePreset(prefs.theme);
  const launcherAllReady = Boolean(
    launcherStatus?.installedAppExists && launcherStatus?.cliInstalled
  );
  const settingsFilePath = cliInfo.settingsPath || '~/.gemini/antigravity-cli/settings.json';

  const handleInstallLauncher = async () => {
    const res = await window.agyStudio.installLauncher();
    setInstallMsg(res.message);
    await refreshCliAndModels();
  };

  const handleSaveAgyAndRestart = async () => {
    updatePreferences({
      agyPath: agyPathDraft.trim(),
      appDataDir: appDataDirDraft.trim() || 'antigravity-cli',
    });
    await refreshCliAndModels();
    await reconnectAcp();
  };

  return (
    <div className="bg-background flex-1 overflow-y-auto px-6 py-6 sm:px-8">
      <div className="mx-auto flex max-w-4xl flex-col gap-6 md:flex-row md:items-start">
        {/* Left Navigation Rail */}
        <aside className="w-full shrink-0 md:sticky md:top-0 md:w-48">
          <div className="mb-3 px-2">
            <h1 className="text-foreground flex items-center gap-2 text-base font-semibold tracking-tight">
              <SettingsIcon className="text-brand size-4" />
              <span>设置</span>
            </h1>
            <p className="text-muted-foreground mt-0.5 text-[0.6875rem]">
              Antigravity CLI Studio
            </p>
          </div>

          <nav className="grid grid-cols-2 gap-1 md:flex md:flex-col">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = settingsSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSettingsSection(item.id)}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                    active
                      ? 'bg-accent text-accent-foreground font-medium'
                      : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      active ? 'text-brand' : 'text-muted-foreground'
                    )}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-xs">{item.label}</div>
                    <div className="text-muted-foreground hidden truncate text-[0.6875rem] md:block">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Focused Section Content */}
        <div className="min-w-0 flex-1 max-w-2xl space-y-5">
          {settingsSection === 'general' && (
            <>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">AI 默认策略</CardTitle>
                  <CardDescription>
                    新建对话及启动页发出的默认任务配置（项目有独立覆盖时以项目为准）
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>默认模型</Label>
                    <Select
                      value={currentDefaultModel}
                      onValueChange={(v) => {
                        const entry = catalog.find((m) => m.id === v);
                        const nextEffort = clampEffortForModel(
                          prefs.defaultEffort,
                          entry?.efforts || []
                        );
                        updatePreferences({
                          defaultModel: v,
                          defaultEffort: nextEffort || '',
                        });
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {catalog.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>默认思考强度</Label>
                    {defaultEfforts.length > 0 ? (
                      <Select
                        value={
                          clampEffortForModel(prefs.defaultEffort, defaultEfforts) ||
                          defaultEfforts[0].value
                        }
                        onValueChange={(v) => updatePreferences({ defaultEffort: v })}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {defaultEfforts.map((eff) => (
                            <SelectItem key={eff.value} value={eff.value}>
                              {eff.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <div className="border-border bg-muted/40 text-muted-foreground flex h-9 items-center rounded-md border px-3 text-xs">
                        当前模型无独立思考强度档位
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <Label>默认执行模式</Label>
                      {prefs.dangerouslySkipPermissions && (
                        <span className="text-[0.6875rem] font-medium text-amber-600 dark:text-amber-400">
                          Turbo 接管中
                        </span>
                      )}
                    </div>
                    <Select
                      disabled={Boolean(prefs.dangerouslySkipPermissions)}
                      value={
                        prefs.defaultMode === 'turbo' ? 'default' : prefs.defaultMode || 'default'
                      }
                      onValueChange={(v) => updatePreferences({ defaultMode: v })}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="default">Default · 修改前询问</SelectItem>
                        <SelectItem value="accept-edits">Accept Edits · 自动改文件</SelectItem>
                        <SelectItem value="auto">Auto · 安全命令自动放行</SelectItem>
                        <SelectItem value="plan">Plan · 先规划再执行</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">安全与权限</CardTitle>
                  <CardDescription>
                    控制自动审批与沙箱隔离；切换后会平滑重启 ACP 引擎并保持当前会话
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="border-border divide-border divide-y overflow-hidden rounded-xl border">
                    <div
                      className={cn(
                        'flex items-center justify-between gap-4 px-4 py-3 transition-colors',
                        prefs.dangerouslySkipPermissions && 'bg-amber-500/8'
                      )}
                    >
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="pref-turbo"
                          className="flex cursor-pointer items-center gap-2 text-xs font-medium"
                        >
                          <Zap
                            className={cn(
                              'size-3.5 text-amber-500',
                              prefs.dangerouslySkipPermissions && 'fill-amber-500'
                            )}
                          />
                          <span>极速免审批模式</span>
                          <code className="text-muted-foreground font-mono text-[0.6875rem] font-normal">
                            --dangerously-skip-permissions
                          </code>
                          {prefs.dangerouslySkipPermissions && (
                            <Badge variant="warning" className="h-4.5 px-1.5 text-[0.6875rem]">
                              已启用
                            </Badge>
                          )}
                        </Label>
                        <div className="text-muted-foreground text-xs">
                          自动批准文件修改与终端命令（仅显式 deny 规则保留），启用时将接管默认执行模式
                        </div>
                      </div>
                      <Switch
                        id="pref-turbo"
                        checked={Boolean(prefs.dangerouslySkipPermissions)}
                        onCheckedChange={(checked) => void setTurboMode(checked)}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="space-y-0.5">
                        <Label htmlFor="pref-sandbox" className="cursor-pointer text-xs font-medium">
                          开启终端沙箱 <code className="text-muted-foreground font-mono font-normal">--sandbox</code>
                        </Label>
                        <div className="text-muted-foreground text-xs">
                          限制命令对宿主系统的写入与网络权限，可与极速免审批叠加使用
                        </div>
                      </div>
                      <Switch
                        id="pref-sandbox"
                        checked={prefs.sandbox}
                        onCheckedChange={(checked) => {
                          updatePreferences({ sandbox: checked });
                          void reconnectAcp({ sandbox: checked });
                        }}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">桌面行为</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="border-border divide-border divide-y overflow-hidden rounded-xl border">
                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="pref-notifications"
                          className="cursor-pointer text-xs font-medium"
                        >
                          桌面通知提醒
                        </Label>
                        <div className="text-muted-foreground text-xs">
                          窗口不在前台时，Agent 完成回答或请求权限时发送 macOS 通知
                        </div>
                      </div>
                      <Switch
                        id="pref-notifications"
                        checked={prefs.notifications}
                        onCheckedChange={(checked) =>
                          updatePreferences({ notifications: checked })
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-4 px-4 py-3">
                      <div className="space-y-0.5">
                        <Label
                          htmlFor="pref-keepInTray"
                          className="cursor-pointer text-xs font-medium"
                        >
                          关闭窗口时保留在菜单栏托盘
                        </Label>
                        <div className="text-muted-foreground text-xs">
                          点击左上角关闭按钮隐藏窗口而非退出，可从顶部菜单栏随时唤出
                        </div>
                      </div>
                      <Switch
                        id="pref-keepInTray"
                        checked={prefs.keepInTray}
                        onCheckedChange={(checked) =>
                          updatePreferences({ keepInTray: checked })
                        }
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {settingsSection === 'appearance' && (
            <>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">排版与对话布局</CardTitle>
                  <CardDescription>
                    即时作用于全应用界面、对话正文、代码块与内置终端
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <TypographyCompactControls showMiniPreview />

                  <div className="space-y-1.5">
                    <Label>对话流宽度</Label>
                    <div className="bg-muted grid grid-cols-3 gap-0.5 rounded-lg p-0.5">
                      {WIDTH_OPTIONS.map((w) => {
                        const active = prefs.conversationWidth === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => updatePreferences({ conversationWidth: w.id })}
                            className={cn(
                              'cursor-pointer rounded-md py-1.5 text-xs transition-colors',
                              active
                                ? 'bg-background text-foreground font-semibold shadow-xs'
                                : 'text-muted-foreground hover:text-foreground'
                            )}
                          >
                            {w.label}
                            <span className="text-muted-foreground ml-1 font-normal">
                              ({w.hint})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <div>
                    <CardTitle className="text-sm">主题配色</CardTitle>
                    <CardDescription>精选 6 款暗色与 4 款亮色护眼主题</CardDescription>
                  </div>
                  <Badge variant="secondary" className="shrink-0 text-[0.6875rem]">
                    {activeTheme.name}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <ThemePresetGrid columns={3} />
                </CardContent>
              </Card>
            </>
          )}

          {settingsSection === 'workspace' && (
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">工作区独立覆盖</CardTitle>
                    <CardDescription>
                      为特定项目指定默认模式、模型与思考强度；选择“继承”则使用全局设置
                    </CardDescription>
                  </div>
                  {targetProject && hasAnyProjectOverride && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        updateProjectOverrides(targetProject.id, {
                          mode: undefined,
                          model: undefined,
                          effort: undefined,
                        })
                      }
                      className="text-muted-foreground hover:text-foreground h-7 gap-1 px-2 text-xs"
                    >
                      <RotateCcw className="size-3" />
                      全部恢复继承
                    </Button>
                  )}
                </div>

                {state.projects.length > 0 && (
                  <div className="flex items-center gap-2.5">
                    <Label className="shrink-0 text-xs">目标工作区</Label>
                    <Select
                      value={targetProject?.id || ''}
                      onValueChange={setSelectedProjectId}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="选择一个工作区" />
                      </SelectTrigger>
                      <SelectContent>
                        {state.projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            <span className="font-medium">{p.name}</span>
                            <span className="text-muted-foreground ml-2 font-mono text-[0.6875rem]">
                              {p.path}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </CardHeader>

              <CardContent>
                {targetProject ? (
                  <div className="space-y-4">
                    <div className="text-muted-foreground truncate font-mono text-[0.6875rem]">
                      路径：{targetProject.path}
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label>执行模式覆盖</Label>
                        <Select
                          value={targetProject.overrides?.mode || '__inherit__'}
                          onValueChange={(v) =>
                            updateProjectOverrides(targetProject.id, {
                              mode: v === '__inherit__' ? undefined : v,
                            })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__inherit__">继承全局设置</SelectItem>
                            <SelectItem value="default">Default</SelectItem>
                            <SelectItem value="accept-edits">Accept Edits</SelectItem>
                            <SelectItem value="auto">Auto</SelectItem>
                            <SelectItem value="plan">Plan</SelectItem>
                            <SelectItem value="turbo">Turbo (极速免审批)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>模型覆盖</Label>
                        <Select
                          value={projOverrideModel || '__inherit__'}
                          onValueChange={(v) => {
                            if (v === '__inherit__') {
                              updateProjectOverrides(targetProject.id, {
                                model: undefined,
                                effort: undefined,
                              });
                              return;
                            }
                            const entry = catalog.find((m) => m.id === v);
                            const nextEff = clampEffortForModel(
                              targetProject.overrides?.effort,
                              entry?.efforts || []
                            );
                            updateProjectOverrides(targetProject.id, {
                              model: v,
                              effort: nextEff,
                            });
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__inherit__">继承全局模型</SelectItem>
                            {catalog.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>思考强度覆盖</Label>
                        {!projOverrideModel || projOverrideEfforts.length > 0 ? (
                          <Select
                            value={targetProject.overrides?.effort || '__inherit__'}
                            onValueChange={(v) =>
                              updateProjectOverrides(targetProject.id, {
                                effort: v === '__inherit__' ? undefined : v,
                              })
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__inherit__">继承全局强度</SelectItem>
                              {(projOverrideModel
                                ? projOverrideEfforts
                                : defaultEfforts
                              ).map((eff) => (
                                <SelectItem key={eff.value} value={eff.value}>
                                  {eff.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <div className="border-border bg-muted/40 text-muted-foreground flex h-9 items-center rounded-md border px-3 text-xs">
                            该模型无思考档位
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-muted-foreground py-6 text-center text-xs">
                    暂无工作区项目，请先从左侧栏添加一个工作区目录
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {settingsSection === 'system' && (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <span>Antigravity CLI 引擎</span>
                      <Badge
                        variant={acpStatus.state === 'ready' ? 'success' : 'warning'}
                        className="font-mono text-[0.6875rem]"
                      >
                        {cliInfo.found ? `v${cliInfo.version}` : '未找到'} · {acpStatus.state}
                      </Badge>
                    </CardTitle>
                    <CardDescription>
                      配置本地 agy 可执行文件及数据目录，修改后需重启 ACP 引擎生效
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => void handleSaveAgyAndRestart()}
                    className="shrink-0"
                  >
                    <RefreshCw className="size-3" /> 保存并重启 ACP
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="agy-path">agy 二进制路径（留空自动探测）</Label>
                      <Input
                        id="agy-path"
                        value={agyPathDraft}
                        onChange={(e) => setAgyPathDraft(e.target.value)}
                        placeholder={cliInfo.path || '~/.gemini/bin/agy'}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="app-data-dir">CLI 数据目录 (--app-data-dir)</Label>
                      <Input
                        id="app-data-dir"
                        value={appDataDirDraft}
                        onChange={(e) => setAppDataDirDraft(e.target.value)}
                        placeholder="antigravity-cli"
                        className="font-mono"
                      />
                    </div>
                  </div>
                  {cliInfo.path && (
                    <div className="text-muted-foreground truncate text-xs">
                      当前路径：<code className="font-mono">{cliInfo.path}</code>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Launcher Installation (compact 1-row bar when already installed) */}
              <Card>
                {launcherAllReady && !installMsg ? (
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                      <span className="text-foreground font-medium">
                        桌面启动器与 <code className="font-mono">agy-ui</code> 命令已就绪
                      </span>
                      <span className="text-muted-foreground hidden truncate sm:inline">
                        · /Applications &amp; ~/.local/bin
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleInstallLauncher()}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <RefreshCw className="size-3" /> 重新安装
                    </Button>
                  </CardContent>
                ) : (
                  <>
                    <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
                      <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2 text-sm">
                          <Rocket className="text-brand size-4" />
                          <span>macOS 桌面启动器 &amp; agy-ui 命令</span>
                        </CardTitle>
                        <CardDescription>
                          安装到 /Applications 并在 ~/.local/bin 注册命令行入口
                        </CardDescription>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        onClick={() => void handleInstallLauncher()}
                        className="shrink-0"
                      >
                        <Terminal className="size-3.5" /> 一键安装
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="text-muted-foreground flex items-center gap-2">
                        <CheckCircle2
                          className={cn(
                            'size-3.5 shrink-0',
                            launcherStatus?.installedAppExists
                              ? 'text-emerald-500'
                              : 'text-muted-foreground'
                          )}
                        />
                        <span>
                          /Applications 启动器：
                          {launcherStatus?.installedAppExists ? '已安装' : '尚未安装'}
                        </span>
                      </div>
                      <div className="text-muted-foreground flex items-center gap-2">
                        <CheckCircle2
                          className={cn(
                            'size-3.5 shrink-0',
                            launcherStatus?.cliInstalled
                              ? 'text-emerald-500'
                              : 'text-muted-foreground'
                          )}
                        />
                        <span>
                          CLI 命令 <code className="font-mono">agy-ui</code>：
                          {launcherStatus?.cliInstalled
                            ? `已链接至 ${launcherStatus.cliInstalledPath}`
                            : '尚未安装'}
                        </span>
                      </div>
                      {installMsg && (
                        <Badge variant="success" className="mt-1 w-full justify-start py-1.5 text-xs">
                          {installMsg}
                        </Badge>
                      )}
                    </CardContent>
                  </>
                )}
              </Card>

              {/* Collapsible Advanced Diagnostics */}
              <Card>
                <Collapsible open={diagOpen} onOpenChange={setDiagOpen}>
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="hover:bg-accent/40 flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-5 py-3.5 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-foreground text-xs font-semibold">
                          高级诊断 · CLI 配置文件只读查看
                        </div>
                        <div className="text-muted-foreground truncate font-mono text-[0.6875rem]">
                          {settingsFilePath}
                        </div>
                      </div>
                      <ChevronDown
                        className={cn(
                          'text-muted-foreground size-4 shrink-0 transition-transform',
                          diagOpen && 'rotate-180'
                        )}
                      />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <CardContent className="space-y-2.5 pt-0 pb-4">
                      <pre className="selectable border-border bg-muted/50 text-muted-foreground max-h-48 overflow-auto rounded-lg border p-3 font-mono text-xs">
                        {cliSettingsJson || '{}'}
                      </pre>
                      {cliInfo.settingsPath && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => void window.agyStudio.revealInFinder(cliInfo.settingsPath)}
                          className="gap-1.5"
                        >
                          <FolderOpen className="size-3" />
                          在访达中显示配置文件
                        </Button>
                      )}
                    </CardContent>
                  </CollapsibleContent>
                </Collapsible>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
