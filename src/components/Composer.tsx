import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  AtSign,
  Check,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Monitor,
  Paperclip,
  Shield,
  ShieldCheck,
  ShieldOff,
  Slash,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Context } from '@/components/ai-elements/context';
import { ModelSelector } from '@/components/ai-elements/model-selector';
import {
  PromptInput,
  PromptInputAttachments,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from '@/components/ai-elements/prompt-input';
import { Queue } from '@/components/ai-elements/queue';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { extractAttachmentsFromDataTransfer, isFileDragEvent } from '@/lib/drop-files';
import { resolveModelChoicesAndEfforts, splitCompoundModelId } from '@/lib/models';
import { cn } from '@/lib/utils';
import { useStudio } from '@/store/StudioContext';
import type { AcpSlashCommand, AttachmentPreview, SkillEntry, WorkspaceFileItem } from '@/types/ipc';

interface ComposerProps {
  placeholder?: string;
  compact?: boolean;
  showQueue?: boolean;
  variant?: 'main' | 'btw';
  focusKey?: number;
}

const MODE_META: Record<string, { label: string; desc: string }> = {
  default: {
    label: '默认模式',
    desc: '修改文件与执行命令前询问确认',
  },
  'accept-edits': {
    label: '自动编辑',
    desc: '自动允许工作区文件编辑，命令仍需确认',
  },
  auto: {
    label: '智能审批',
    desc: '自动放行编辑与安全命令，高风险操作前询问',
  },
  plan: {
    label: '规划模式',
    desc: '先规划完整方案，确认后再执行',
  },
};

export const Composer: React.FC<ComposerProps> = ({
  placeholder = '向 Antigravity 发送指令… (/ 或 @ 引用多个技能与文件，Shift+Tab 切换模式)',
  compact = false,
  showQueue = true,
  variant = 'main',
  focusKey = 0,
}) => {
  const isBtw = variant === 'btw';
  const {
    acpStatus,
    activeProject,
    activeConversation,
    activeBtwSession,
    allSkills,
    workspaceSkills,
    availableModels,
    availableModes,
    configOptions,
    btwConfigOptions,
    slashCommands,
    state,
    mainView,
    setMainView,
    addProjectFolder,
    selectProject,
    createConversation,
    rebindConversationWorkspace,
    queuedPrompts,
    enqueuePrompt,
    removeQueuedPrompt,
    clearQueuedPrompts,
    pendingComposerAttachments,
    clearPendingComposerAttachments,
    pendingComposerDraft,
    clearPendingComposerDraft,
    openFilePreview,
    updatePreferences,
    sendMessage,
    sendBtwMessage,
    cancelActiveTurn,
    cancelBtwTurn,
    setConfigOption,
    setBtwConfigOption,
    resetBtwModelToMain,
    setMode,
    reconnectAcp,
  } = useStudio();

  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentPreview[]>([]);
  const [slashOpen, setSlashOpen] = useState(false);
  const [slashFilter, setSlashFilter] = useState('');
  const [slashIdx, setSlashIdx] = useState(0);

  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionFiles, setMentionFiles] = useState<WorkspaceFileItem[]>([]);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false);
  const [launching, setLaunching] = useState(false);
  const launchTimerRef = useRef<number | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dragDepthRef = useRef(0);

  const isNewTaskContext =
    mainView === 'launcher' || !activeConversation || activeConversation.messages.length === 0;
  const currentWorkspacePath =
    mainView === 'launcher'
      ? activeProject?.path || ''
      : activeConversation?.projectPath || activeProject?.path || '';
  const currentWorkspaceName =
    state.projects.find((p) => p.path === currentWorkspacePath)?.name ||
    currentWorkspacePath.split('/').filter(Boolean).pop() ||
    '选择工作区';

  const handleSelectWorkspaceFromComposer = async (targetPath: string) => {
    if (!targetPath || targetPath === currentWorkspacePath) return;
    const proj = state.projects.find((p) => p.path === targetPath);
    if (mainView === 'launcher' || !activeConversation) {
      if (proj) selectProject(proj.id, false);
      return;
    }
    setSwitchingWorkspace(true);
    try {
      if (activeConversation.messages.length === 0) {
        // Rebind empty conversation to a real fresh ACP session in the chosen cwd (reloads workspace skills!)
        await rebindConversationWorkspace(activeConversation.id, targetPath);
      } else {
        // Ongoing conversation -> open a new conversation in the target workspace
        await createConversation(targetPath);
      }
    } finally {
      setSwitchingWorkspace(false);
    }
  };

  const handlePickNewFolderFromComposer = async () => {
    const added = await addProjectFolder();
    if (!added) return;
    if (mainView === 'launcher' || !activeConversation) return;
    setSwitchingWorkspace(true);
    try {
      if (activeConversation.messages.length === 0) {
        await rebindConversationWorkspace(activeConversation.id, added.path);
      } else {
        await createConversation(added.path);
      }
    } finally {
      setSwitchingWorkspace(false);
    }
  };

  const isLauncherContext = mainView === 'launcher' || !activeConversation;
  const isMainStreaming =
    !isLauncherContext &&
    (activeConversation?.messages.some((m) => m.role === 'assistant' && m.streaming) ?? false);
  const isBtwStreaming = Boolean(
    activeBtwSession?.messages.some((m) => m.role === 'assistant' && m.streaming)
  );
  const isStreaming = isBtw ? isBtwStreaming : isMainStreaming;

  const splitDefaultPref = useMemo(
    () => splitCompoundModelId(state.preferences.defaultModel),
    [state.preferences.defaultModel]
  );

  const currentModel = useMemo(() => {
    if (isBtw) {
      if (activeBtwSession?.model) return splitCompoundModelId(activeBtwSession.model).model;
      if (!isLauncherContext && activeConversation?.model) {
        return splitCompoundModelId(activeConversation.model).model;
      }
      return splitDefaultPref.model;
    }
    if (isLauncherContext) {
      return splitDefaultPref.model;
    }
    return (
      splitCompoundModelId(
        activeConversation?.model || configOptions.find((o) => o.id === 'model')?.currentValue
      ).model || splitDefaultPref.model
    );
  }, [
    activeBtwSession?.model,
    activeConversation?.model,
    configOptions,
    isBtw,
    isLauncherContext,
    splitDefaultPref.model,
  ]);

  const currentEffort = useMemo(() => {
    if (isBtw) {
      if (activeBtwSession?.modelOverridden || activeBtwSession?.acpSessionId) {
        return activeBtwSession.effort;
      }
      if (!isLauncherContext && activeConversation) {
        return activeConversation.effort;
      }
      return state.preferences.defaultEffort || splitDefaultPref.effort;
    }
    if (isLauncherContext) {
      return state.preferences.defaultEffort || splitDefaultPref.effort;
    }
    if (configOptions.length > 0) {
      return configOptions.find((o) => o.id === 'thought_level')?.currentValue;
    }
    return activeConversation?.effort;
  }, [
    activeBtwSession?.acpSessionId,
    activeBtwSession?.effort,
    activeBtwSession?.modelOverridden,
    activeConversation,
    configOptions,
    isBtw,
    isLauncherContext,
    splitDefaultPref.effort,
    state.preferences.defaultEffort,
  ]);

  const currentMode = isLauncherContext
    ? state.preferences.defaultMode
    : activeConversation?.mode ||
      configOptions.find((o) => o.id === 'mode')?.currentValue ||
      state.preferences.defaultMode;

  const isTurboActive = Boolean(
    state.preferences.dangerouslySkipPermissions || acpStatus.dangerouslySkipPermissions
  );
  const isReconnecting = acpStatus.state === 'connecting';

  const { models: modelChoices, efforts: effortChoices } = useMemo(() => {
    const activeCfg = isBtw
      ? btwConfigOptions.length > 0
        ? btwConfigOptions
        : !activeBtwSession?.modelOverridden && !isLauncherContext
          ? configOptions
          : undefined
      : isLauncherContext
        ? undefined
        : configOptions;
    return resolveModelChoicesAndEfforts(activeCfg, availableModels, currentModel);
  }, [
    activeBtwSession?.modelOverridden,
    availableModels,
    btwConfigOptions,
    configOptions,
    currentModel,
    isBtw,
    isLauncherContext,
  ]);

  const attachedSkillNames = useMemo(() => {
    const set = new Set<string>();
    for (const a of attachments) {
      if (a.kind === 'skill') set.add(a.name.toLowerCase());
    }
    return set;
  }, [attachments]);

  const skillByLowerName = useMemo(() => {
    const map = new Map<string, SkillEntry>();
    for (const s of allSkills) map.set(s.name.toLowerCase(), s);
    return map;
  }, [allSkills]);

  type SlashEntry =
    | { kind: 'skill'; skill: SkillEntry }
    | { kind: 'command'; cmd: AcpSlashCommand };

  const slashEntries = useMemo<SlashEntry[]>(() => {
    const q = slashFilter.trim().toLowerCase();
    const matchedSkills: SlashEntry[] = allSkills
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
      )
      .slice(0, 14)
      .map((skill) => ({ kind: 'skill', skill }));

    const matchedCmds: SlashEntry[] = slashCommands
      .filter((c) => {
        if (skillByLowerName.has(c.name.toLowerCase())) return false;
        if (
          isBtw &&
          ['btw', 'new', 'clear', 'rewind', 'undo', 'terminal', 'mcp', 'plugins', 'skills', 'settings'].includes(
            c.name
          )
        ) {
          return false;
        }
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 10)
      .map((cmd) => ({ kind: 'command', cmd }));

    return [...matchedSkills, ...matchedCmds];
  }, [allSkills, isBtw, slashCommands, slashFilter, skillByLowerName]);

  type MentionEntry =
    | { kind: 'skill'; skill: SkillEntry }
    | { kind: 'file'; file: WorkspaceFileItem };

  const mentionEntries = useMemo<MentionEntry[]>(() => {
    const q = mentionQuery.trim().toLowerCase();
    const matchedSkills: MentionEntry[] = allSkills
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
      )
      .slice(0, 10)
      .map((skill) => ({ kind: 'skill', skill }));

    const matchedFiles: MentionEntry[] = mentionFiles
      .slice(0, 14)
      .map((file) => ({ kind: 'file', file }));

    return [...matchedSkills, ...matchedFiles];
  }, [allSkills, mentionFiles, mentionQuery]);

  // Auto-focus when BTW side-chat opens or syncs
  useEffect(() => {
    if (!isBtw || focusKey <= 0) return;
    const t = window.setTimeout(() => textareaRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [isBtw, focusKey]);

  // Accept file / skill attachments clicked from FileTree, SkillsView, or dropped onto ChatCanvas
  useEffect(() => {
    if (isBtw || !pendingComposerAttachments || pendingComposerAttachments.length === 0) return;
    setAttachments((prev) => {
      const next = [...prev];
      for (const item of pendingComposerAttachments) {
        if (
          item.kind === 'skill' &&
          next.some((a) => a.kind === 'skill' && a.name.toLowerCase() === item.name.toLowerCase())
        ) {
          continue;
        }
        if (item.path && next.some((a) => a.path === item.path)) continue;
        next.push(item);
      }
      return next;
    });
    clearPendingComposerAttachments();
    textareaRef.current?.focus();
  }, [isBtw, pendingComposerAttachments, clearPendingComposerAttachments]);

  // Restore rolled-back user prompt or append quote from /btw side chat into Composer
  useEffect(() => {
    if (isBtw || !pendingComposerDraft) return;
    if (pendingComposerDraft.append) {
      setText((prev) =>
        prev.trim() ? `${prev.trimEnd()}\n\n${pendingComposerDraft.text}` : pendingComposerDraft.text
      );
    } else {
      setText(pendingComposerDraft.text);
    }
    if (pendingComposerDraft.attachments.length > 0) {
      setAttachments(pendingComposerDraft.attachments);
    }
    clearPendingComposerDraft();
    setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 30);
  }, [isBtw, pendingComposerDraft, clearPendingComposerDraft]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  useEffect(() => {
    if (!mentionOpen) return;
    const cwd = isLauncherContext
      ? activeProject?.path
      : activeConversation?.projectPath || activeProject?.path;
    if (!cwd) return;
    let active = true;
    void window.agyStudio.searchWorkspaceFiles(cwd, mentionQuery, 20).then((items) => {
      if (active) {
        setMentionFiles(items);
        setMentionIdx(0);
      }
    });
    return () => {
      active = false;
    };
  }, [
    mentionOpen,
    mentionQuery,
    isLauncherContext,
    activeConversation?.projectPath,
    activeProject?.path,
  ]);

  const handleTextChange = (val: string) => {
    setText(val);
    const cursor = textareaRef.current?.selectionStart ?? val.length;
    const beforeCursor = val.slice(0, cursor);

    // Trigger `/` anywhere at start or after whitespace so users can invoke multiple skills
    const slashMatch = beforeCursor.match(/(?:^|\s)\/([^\s]*)$/);
    if (slashMatch) {
      setSlashOpen(true);
      setSlashFilter(slashMatch[1]);
      setSlashIdx(0);
      setMentionOpen(false);
      return;
    } else {
      setSlashOpen(false);
    }

    const atMatch = beforeCursor.match(/(?:^|\s)@([^\s]*)$/);
    if (atMatch) {
      setMentionOpen(true);
      setMentionQuery(atMatch[1]);
      setMentionIdx(0);
    } else {
      setMentionOpen(false);
    }
  };

  const toggleSkillAttachment = (skill: SkillEntry, mode: 'add' | 'toggle' = 'add') => {
    setAttachments((prev) => {
      const exists = prev.some(
        (a) => a.kind === 'skill' && a.name.toLowerCase() === skill.name.toLowerCase()
      );
      if (exists) {
        return mode === 'toggle'
          ? prev.filter(
              (a) => !(a.kind === 'skill' && a.name.toLowerCase() === skill.name.toLowerCase())
            )
          : prev;
      }
      return [
        ...prev,
        {
          id: `skill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'skill',
          name: skill.name,
          path: skill.path,
          description: skill.description,
          source: skill.source,
        },
      ];
    });
  };

  const stripTriggerBeforeCursor = (triggerChar: '/' | '@') => {
    const cursor = textareaRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, cursor);
    const after = text.slice(cursor);
    const regex = triggerChar === '/' ? /(^|\s)\/([^\s]*)$/ : /(^|\s)@([^\s]*)$/;
    const replacedBefore = before.replace(regex, '$1');
    const nextText = replacedBefore + after;
    setText(nextText);
    const nextPos = replacedBefore.length;
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const applySlashEntry = (entry: SlashEntry) => {
    setSlashOpen(false);
    if (entry.kind === 'skill') {
      stripTriggerBeforeCursor('/');
      toggleSkillAttachment(entry.skill, 'add');
      return;
    }

    const cmdName = entry.cmd.name;
    if (
      !isBtw &&
      ['new', 'clear', 'rewind', 'undo', 'terminal', 'mcp', 'plugins', 'skills', 'settings'].includes(
        cmdName
      )
    ) {
      setText('');
      void sendMessage(`/${cmdName}`);
      return;
    }
    const cursor = textareaRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, cursor).replace(/(^|\s)\/([^\s]*)$/, `$1/${cmdName} `);
    const after = text.slice(cursor);
    setText(before + after);
    const nextPos = before.length;
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const applyMentionEntry = (entry: MentionEntry) => {
    setMentionOpen(false);
    if (entry.kind === 'skill') {
      stripTriggerBeforeCursor('@');
      toggleSkillAttachment(entry.skill, 'add');
      return;
    }
    const file = entry.file;
    const cursor = textareaRef.current?.selectionStart ?? text.length;
    const before = text.slice(0, cursor).replace(/(^|\s)@([^\s]*)$/, `$1@${file.relPath} `);
    const after = text.slice(cursor);
    setText(before + after);
    if (!file.isDir && !attachments.some((a) => a.path === file.absPath)) {
      setAttachments((prev) => [
        ...prev,
        {
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'file',
          name: file.relPath,
          path: file.absPath,
        },
      ]);
    }
    const nextPos = before.length;
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const triggerLaunchMotion = () => {
    setLaunching(false);
    if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
    requestAnimationFrame(() => {
      setLaunching(true);
      launchTimerRef.current = window.setTimeout(() => setLaunching(false), 300);
    });
  };

  const handleSubmitOrEnqueue = async () => {
    if (!text.trim() && attachments.length === 0) return;
    if (isBtw && isBtwStreaming) return;
    triggerLaunchMotion();
    const payloadText = text;
    const payloadAtts = attachments;
    const trimmed = payloadText.trim();
    setText('');
    setAttachments([]);
    setSlashOpen(false);
    setMentionOpen(false);

    if (isBtw) {
      await sendBtwMessage(payloadText, payloadAtts);
      return;
    }

    // /btw side-chat commands always dispatch immediately in parallel — even while main turn is streaming!
    if (/^\/btw(?:\s+[\s\S]*)?$/i.test(trimmed)) {
      await sendMessage(payloadText, payloadAtts);
      return;
    }

    if (isStreaming) {
      enqueuePrompt(payloadText, payloadAtts);
      return;
    }
    await sendMessage(payloadText, payloadAtts);
  };

  const handlePickFiles = async () => {
    const picked = await window.agyStudio.pickFiles();
    if (!picked || picked.length === 0) return;
    const mapped: AttachmentPreview[] = picked.map((f) => ({
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: f.dataUrl ? 'image' : 'file',
      name: f.name,
      path: f.path,
      mimeType: f.mimeType,
      dataUrl: f.dataUrl,
      size: f.size,
    }));
    setAttachments((prev) => [...prev, ...mapped]);
  };

  const appendAttachments = (items: AttachmentPreview[]) => {
    if (items.length === 0) return;
    setAttachments((prev) => {
      const next = [...prev];
      for (const item of items) {
        if (item.path && next.some((a) => a.path === item.path)) continue;
        next.push(item);
      }
      return next;
    });
    textareaRef.current?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const dt = e.clipboardData;
    if (!dt) return;
    if (dt.files && dt.files.length > 0) {
      e.preventDefault();
      void extractAttachmentsFromDataTransfer(dt).then(appendAttachments);
      return;
    }
    const items = dt.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (!blob) continue;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          appendAttachments([
            {
              id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'image',
              name: blob.name || 'pasted-image.png',
              mimeType: blob.type,
              dataUrl,
            },
          ]);
        };
        reader.readAsDataURL(blob);
      }
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0 || !e.relatedTarget) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!isFileDragEvent(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    void extractAttachmentsFromDataTransfer(e.dataTransfer).then(appendAttachments);
  };

  const cycleMode = () => {
    if (isTurboActive || isStreaming || isReconnecting) return;
    const order = availableModes.map((m) => m.id);
    if (order.length === 0) return;
    const idx = order.indexOf(currentMode);
    const next = order[(idx + 1) % order.length];
    void setMode(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;

    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      cycleMode();
      return;
    }

    if (slashOpen && slashEntries.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIdx((i) => (i + 1) % slashEntries.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIdx((i) => (i - 1 + slashEntries.length) % slashEntries.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = slashEntries[Math.min(slashIdx, slashEntries.length - 1)];
        if (picked) applySlashEntry(picked);
        return;
      }
      if (e.key === 'Escape') {
        setSlashOpen(false);
        return;
      }
    }

    if (mentionOpen && mentionEntries.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIdx((i) => (i + 1) % mentionEntries.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIdx((i) => (i - 1 + mentionEntries.length) % mentionEntries.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = mentionEntries[Math.min(mentionIdx, mentionEntries.length - 1)];
        if (picked) applyMentionEntry(picked);
        return;
      }
      if (e.key === 'Escape') {
        setMentionOpen(false);
        return;
      }
    }
  };

  return (
    <div
      className="relative"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {showQueue && !isBtw && (
        <Queue
          items={queuedPrompts}
          onRemove={removeQueuedPrompt}
          onClear={clearQueuedPrompts}
        />
      )}

      {/* Slash Skills & Commands Popover (supports multi-skill selection anywhere in text) */}
      {slashOpen && slashEntries.length > 0 && (
        <div
          className={cn(
            'bg-popover text-popover-foreground border-border animate-in fade-in-0 zoom-in-95 absolute bottom-full left-0 z-30 mb-2 w-full max-w-lg overflow-y-auto rounded-xl border p-1.5 shadow-lg',
            isBtw ? 'max-h-52' : 'max-h-72'
          )}
        >
          {slashEntries.some((e) => e.kind === 'skill') && (
            <div className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
              <span>技能 Skills（可连续引用多个，添加为可点击链接）</span>
            </div>
          )}
          {slashEntries.map((entry, idx) => {
            const isFirstCmd =
              entry.kind === 'command' &&
              (idx === 0 || slashEntries[idx - 1].kind !== 'command');
            if (entry.kind === 'skill') {
              const sk = entry.skill;
              const alreadyAdded = attachedSkillNames.has(sk.name.toLowerCase());
              return (
                <button
                  key={`sk-${sk.path}`}
                  type="button"
                  onClick={() => applySlashEntry(entry)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                    idx === slashIdx ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                  )}
                >
                  <Sparkles className="text-brand mt-0.5 size-3.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-brand font-mono font-semibold">/{sk.name}</span>
                      <span className="bg-muted text-muted-foreground rounded px-1 py-0 text-[0.625rem]">
                        {sk.source}
                      </span>
                      {alreadyAdded && (
                        <span className="text-emerald-600 dark:text-emerald-400 ml-auto inline-flex items-center gap-0.5 text-[0.6875rem]">
                          <Check className="size-3" /> 已引用
                        </span>
                      )}
                    </div>
                    {sk.description && (
                      <div className="text-muted-foreground mt-0.5 line-clamp-1">
                        {sk.description}
                      </div>
                    )}
                  </div>
                </button>
              );
            }
            const cmd = entry.cmd;
            return (
              <React.Fragment key={`cmd-${cmd.name}`}>
                {isFirstCmd && (
                  <div className="text-muted-foreground mt-1 border-t border-border/60 px-2 pt-2 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                    斜杠命令 Commands
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => applySlashEntry(entry)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                    idx === slashIdx ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                  )}
                >
                  <span className="text-brand shrink-0 font-mono font-semibold">/{cmd.name}</span>
                  <span className="text-muted-foreground line-clamp-1">{cmd.description}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* @ Unified Skills & Workspace Files Mention Popover */}
      {mentionOpen && (
        <div
          className={cn(
            'bg-popover text-popover-foreground border-border animate-in fade-in-0 zoom-in-95 absolute bottom-full left-0 z-30 mb-2 w-full max-w-lg overflow-y-auto rounded-xl border p-1.5 shadow-lg',
            isBtw ? 'max-h-52' : 'max-h-72'
          )}
        >
          {mentionEntries.length === 0 ? (
            <div className="text-muted-foreground px-2.5 py-2 text-xs">未匹配到技能或文件</div>
          ) : (
            mentionEntries.map((entry, idx) => {
              const isFirstSkill = entry.kind === 'skill' && idx === 0;
              const isFirstFile =
                entry.kind === 'file' &&
                (idx === 0 || mentionEntries[idx - 1].kind !== 'file');

              if (entry.kind === 'skill') {
                const sk = entry.skill;
                const alreadyAdded = attachedSkillNames.has(sk.name.toLowerCase());
                return (
                  <React.Fragment key={`ms-${sk.path}`}>
                    {isFirstSkill && (
                      <div className="text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider">
                        技能 Skills（支持 @ 多个技能）
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => applyMentionEntry(entry)}
                      className={cn(
                        'flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                        idx === mentionIdx ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                      )}
                    >
                      <Sparkles className="text-brand mt-0.5 size-3.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-brand font-mono font-semibold">/{sk.name}</span>
                          <span className="bg-muted text-muted-foreground rounded px-1 py-0 text-[0.625rem]">
                            {sk.source}
                          </span>
                          {alreadyAdded && (
                            <span className="text-emerald-600 dark:text-emerald-400 ml-auto inline-flex items-center gap-0.5 text-[0.6875rem]">
                              <Check className="size-3" /> 已引用
                            </span>
                          )}
                        </div>
                        {sk.description && (
                          <div className="text-muted-foreground line-clamp-1">{sk.description}</div>
                        )}
                      </div>
                    </button>
                  </React.Fragment>
                );
              }

              const f = entry.file;
              return (
                <React.Fragment key={`mf-${f.absPath}`}>
                  {isFirstFile && (
                    <div
                      className={cn(
                        'text-muted-foreground px-2 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider',
                        idx > 0 && 'border-border/60 mt-1 border-t pt-2'
                      )}
                    >
                      工作区文件 / 文件夹
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => applyMentionEntry(entry)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                      idx === mentionIdx ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                    )}
                  >
                    {f.isDir ? (
                      <Folder className="text-brand size-3.5 shrink-0" />
                    ) : (
                      <FileText className="text-muted-foreground size-3.5 shrink-0" />
                    )}
                    <span className="truncate font-mono">{f.relPath}</span>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      )}

      {/* Clean single-card Composer aligned across Main Chat & BTW Side-Chat */}
      <div>
        {!isBtw && (
          <div
            data-slot="composer-workspace-bar"
            className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
          >
            <div className="flex min-w-0 items-center gap-1">
              {/* Environment label */}
              <span className="text-muted-foreground inline-flex h-6 items-center gap-1 px-1.5">
                <Monitor className="size-3.5 opacity-75" />
                <span>{state.preferences.sandbox ? '沙箱' : '本机'}</span>
              </span>

              {/* Workspace Picker Dropdown */}
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={switchingWorkspace || isStreaming}
                        className="text-foreground/90 hover:text-foreground h-6 max-w-[200px] gap-1 px-1.5 text-xs font-medium"
                      >
                        {switchingWorkspace ? (
                          <Loader2 className="text-brand size-3.5 shrink-0 animate-spin" />
                        ) : (
                          <FolderOpen className="text-muted-foreground size-3.5 shrink-0" />
                        )}
                        <span className="truncate">{currentWorkspaceName}</span>
                        <ChevronDown className="size-3 shrink-0 opacity-60" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>
                    {isNewTaskContext
                      ? `当前工作区：${currentWorkspacePath || '未选择'}（点击切换，将同步加载该项目 Skills）`
                      : `当前会话工作区：${currentWorkspacePath}（切换其他工作区将开启新对话）`}
                  </TooltipContent>
                </Tooltip>

                <DropdownMenuContent align="start" side="top" className="w-72 p-1.5">
                  <DropdownMenuLabel className="text-muted-foreground px-2 py-1 text-[0.6875rem]">
                    {isNewTaskContext
                      ? '选择本次任务的工作区（同步加载项目 Skills）'
                      : '选择其他工作区将开启新对话'}
                  </DropdownMenuLabel>
                  {state.projects.map((proj) => {
                    const selected = proj.path === currentWorkspacePath;
                    return (
                      <DropdownMenuItem
                        key={proj.id}
                        onSelect={() => void handleSelectWorkspaceFromComposer(proj.path)}
                        className="items-start gap-2 rounded-md px-2 py-1.5"
                      >
                        <FolderOpen className="text-brand mt-0.5 size-3.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{proj.name}</div>
                          <div className="text-muted-foreground truncate font-mono text-[0.6875rem]">
                            {proj.path}
                          </div>
                        </div>
                        {selected && <Check className="text-brand mt-0.5 size-3.5 shrink-0" />}
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handlePickNewFolderFromComposer()}>
                    <FolderPlus className="text-brand size-3.5" />
                    <span>打开其他文件夹…</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Multi-Select Skills Picker Dropdown */}
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className={cn(
                          'h-6 gap-1 px-1.5 text-xs',
                          attachedSkillNames.size > 0 || workspaceSkills.length > 0
                            ? 'text-foreground/90 hover:text-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Sparkles
                          className={cn(
                            'size-3 shrink-0',
                            attachedSkillNames.size > 0 || workspaceSkills.length > 0
                              ? 'text-brand'
                              : 'opacity-65'
                          )}
                        />
                        <span className="truncate">
                          {attachedSkillNames.size > 0
                            ? `已选 ${attachedSkillNames.size} 个技能`
                            : workspaceSkills.length > 0
                              ? `${workspaceSkills.length} 个项目 Skill`
                              : `技能 (${allSkills.length})`}
                        </span>
                        <ChevronDown className="size-3 shrink-0 opacity-60" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>
                    点击快速勾选多个技能引用（也可直接输入 / 或 @ 引用多个技能）
                  </TooltipContent>
                </Tooltip>

                <DropdownMenuContent align="start" side="top" className="max-h-80 w-80 overflow-y-auto p-1.5">
                  <DropdownMenuLabel className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[0.6875rem]">
                    <span>多选技能引用（点击切换勾选）</span>
                    <span className="font-mono">{attachedSkillNames.size} 已选</span>
                  </DropdownMenuLabel>
                  {allSkills.length === 0 ? (
                    <div className="text-muted-foreground px-2 py-3 text-center text-xs">
                      暂无可用 Skills
                    </div>
                  ) : (
                    allSkills.map((sk) => {
                      const checked = attachedSkillNames.has(sk.name.toLowerCase());
                      return (
                        <DropdownMenuItem
                          key={sk.path}
                          onSelect={(e) => {
                            e.preventDefault();
                            toggleSkillAttachment(sk, 'toggle');
                          }}
                          className="items-start gap-2 rounded-md px-2 py-1.5"
                        >
                          <Sparkles className="text-brand mt-0.5 size-3.5 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-medium">/{sk.name}</span>
                              <span className="bg-muted text-muted-foreground rounded px-1 py-0 text-[0.625rem]">
                                {sk.source}
                              </span>
                            </div>
                            {sk.description && (
                              <div className="text-muted-foreground mt-0.5 line-clamp-1 text-[0.6875rem]">
                                {sk.description}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            title="预览 SKILL.md"
                            onClick={(e) => {
                              e.stopPropagation();
                              openFilePreview(sk.path);
                            }}
                            className="text-muted-foreground hover:text-brand mt-0.5 cursor-pointer rounded p-0.5"
                          >
                            <ArrowUpRight className="size-3.5" />
                          </button>
                          {checked && <Check className="text-brand mt-0.5 size-3.5 shrink-0" />}
                        </DropdownMenuItem>
                      );
                    })
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setMainView('skills')}>
                    <Sparkles className="text-brand size-3.5" />
                    <span>打开 Skills 技能库管理…</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {switchingWorkspace && (
              <span className="text-muted-foreground shrink-0 text-[0.6875rem]">
                正在绑定工作区与 Skills…
              </span>
            )}
          </div>
        )}

        <PromptInput isDragging={isDragging} launching={launching}>
        <PromptInputAttachments
          attachments={attachments}
          onRemove={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
          onOpenFile={openFilePreview}
        />

        <PromptInputTextarea
          ref={textareaRef}
          data-slot={isBtw ? 'btw-input' : 'prompt-input-textarea'}
          rows={compact ? 2 : 2}
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onSubmitKey={() => void handleSubmitOrEnqueue()}
          onPaste={handlePaste}
          placeholder={placeholder}
        />

        <PromptInputFooter className={isBtw ? 'flex-nowrap gap-1.5' : undefined}>
          <PromptInputTools className={isBtw ? 'min-w-0 flex-1 flex-nowrap gap-0.5 overflow-hidden' : undefined}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => void handlePickFiles()}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                >
                  <Paperclip className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>添加文件或图片</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => {
                    setText((t) => (!t || /\s$/.test(t) ? `${t}/` : `${t} /`));
                    setSlashOpen(true);
                    setSlashFilter('');
                    setSlashIdx(0);
                    setMentionOpen(false);
                    textareaRef.current?.focus();
                  }}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                >
                  <Slash className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>引用技能或斜杠命令 (/)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => {
                    setText((t) => (!t || /\s$/.test(t) ? `${t}@` : `${t} @`));
                    setMentionOpen(true);
                    setMentionQuery('');
                    setMentionIdx(0);
                    setSlashOpen(false);
                    textareaRef.current?.focus();
                  }}
                  className="text-muted-foreground hover:text-foreground shrink-0"
                >
                  <AtSign className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>引用技能或工作区文件 (@，支持多个)</TooltipContent>
            </Tooltip>

            <Separator
              orientation="vertical"
              className={cn('h-4 shrink-0', isBtw ? 'mx-0.5' : 'mx-1')}
            />

            {/* Searchable Provider-Grouped ModelSelector + Thinking Effort */}
            <ModelSelector
              models={modelChoices}
              currentModel={currentModel}
              onSelectModel={(v) =>
                void (isBtw ? setBtwConfigOption('model', v) : setConfigOption('model', v))
              }
              efforts={effortChoices}
              currentEffort={currentEffort}
              onSelectEffort={(v) =>
                void (isBtw
                  ? setBtwConfigOption('thought_level', v)
                  : setConfigOption('thought_level', v))
              }
              compact={isBtw}
              side="top"
              align="start"
              disabled={isBtw && isBtwStreaming}
              triggerSlot={isBtw ? 'btw-model-selector' : 'model-selector-trigger'}
              onResetToMain={
                isBtw && activeBtwSession?.modelOverridden
                  ? () => void resetBtwModelToMain()
                  : undefined
              }
            />

            {/* Mode Selector & Sandbox only shown in main conversation Composer */}
            {!isBtw && (
              <>
                <DropdownMenu>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          data-slot="mode-selector-trigger"
                          disabled={isReconnecting}
                          className={cn(
                            'h-6.5 gap-1 px-2 text-xs font-medium',
                            isTurboActive
                              ? 'bg-amber-500/10 text-amber-600 hover:bg-amber-500/15 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300'
                              : currentMode === 'plan'
                                ? 'text-purple-600 hover:text-purple-600 dark:text-purple-400'
                                : currentMode === 'auto'
                                  ? 'text-emerald-600 hover:text-emerald-600 dark:text-emerald-400'
                                  : currentMode === 'accept-edits'
                                    ? 'text-sky-600 hover:text-sky-600 dark:text-sky-400'
                                    : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {isReconnecting ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : isTurboActive ? (
                            <Zap className="size-3 fill-current" />
                          ) : (
                            <ShieldCheck className="size-3 opacity-80" />
                          )}
                          <span>
                            {isReconnecting
                              ? '重连中…'
                              : isTurboActive
                                ? '极速模式'
                                : MODE_META[currentMode]?.label ||
                                  availableModes.find((m) => m.id === currentMode)?.name ||
                                  currentMode}
                          </span>
                          <ChevronDown className="size-3 opacity-55" />
                        </Button>
                      </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent>
                      {isTurboActive
                        ? '极速免审批模式已开启 (--dangerously-skip-permissions)，点击切换执行模式'
                        : '点击选择执行模式（含极速免审批），或按 Shift+Tab 切换常规模式'}
                    </TooltipContent>
                  </Tooltip>

                  <DropdownMenuContent align="start" side="top" className="w-72 p-1.5">
                    <DropdownMenuLabel className="text-muted-foreground flex items-center justify-between px-2 py-1 text-[0.6875rem] font-semibold">
                      <span>执行与审批模式</span>
                      <span className="font-mono text-[0.625rem] font-normal opacity-80">Shift+Tab</span>
                    </DropdownMenuLabel>

                    {availableModes.map((m) => {
                      const selected = !isTurboActive && currentMode === m.id;
                      const meta = MODE_META[m.id];
                      const disabledByStream = isStreaming && isTurboActive;
                      return (
                        <DropdownMenuItem
                          key={m.id}
                          disabled={disabledByStream || isReconnecting}
                          onSelect={() => void setMode(m.id)}
                          className="items-start gap-2 rounded-md px-2 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-foreground font-medium">
                              {meta?.label || m.name}
                            </div>
                            <p className="text-muted-foreground mt-0.5 text-[0.6875rem] leading-snug">
                              {meta?.desc || m.description}
                            </p>
                          </div>
                          {selected && <Check className="text-brand mt-0.5 size-3.5 shrink-0" />}
                        </DropdownMenuItem>
                      );
                    })}

                    <DropdownMenuSeparator />

                    <DropdownMenuItem
                      disabled={isStreaming || isReconnecting}
                      onSelect={() => void setMode('turbo')}
                      className={cn(
                        'items-start gap-2 rounded-md px-2 py-2',
                        isTurboActive && 'bg-amber-500/10 focus:bg-amber-500/15'
                      )}
                    >
                      <Zap className="mt-0.5 size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-amber-600 dark:text-amber-400">
                          Turbo · 极速免审批
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-[0.6875rem] leading-snug">
                          跳过所有工具与命令审批直接执行（仅显式 deny 规则保留）。
                          {isStreaming ? ' 当前回复完成后可切换。' : ' 切换时自动重连引擎。'}
                        </p>
                        <code className="text-muted-foreground/80 mt-1 block font-mono text-[0.625rem]">
                          --dangerously-skip-permissions
                        </code>
                      </div>
                      {isTurboActive && (
                        <Check className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                      )}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={isStreaming || isReconnecting}
                      onClick={async () => {
                        const nextSandbox = !state.preferences.sandbox;
                        updatePreferences({ sandbox: nextSandbox });
                        await reconnectAcp({ sandbox: nextSandbox });
                      }}
                      className={cn(
                        'h-6.5 gap-1 px-2 text-xs',
                        state.preferences.sandbox
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground'
                      )}
                    >
                      {state.preferences.sandbox ? (
                        <Shield className="size-3" />
                      ) : (
                        <ShieldOff className="size-3" />
                      )}
                      <span className="hidden md:inline">
                        {state.preferences.sandbox ? 'Sandbox' : 'Host'}
                      </span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {state.preferences.sandbox
                      ? 'Sandbox 已开启（点击关闭并重连）'
                      : 'Sandbox 未开启（点击开启并重连）'}
                  </TooltipContent>
                </Tooltip>
              </>
            )}
          </PromptInputTools>

          {/* Right: Circular Context Ring (main) + Submit/Stop/Queue */}
          <div className="flex shrink-0 items-center gap-2">
            {!isBtw && (
              <Context
                usedTokens={activeConversation?.contextUsed}
                maxTokens={activeConversation?.contextSize}
                usage={activeConversation?.lastUsage}
              />
            )}

            <PromptInputSubmit
              status={isStreaming ? 'streaming' : 'ready'}
              disabled={!text.trim() && attachments.length === 0}
              onSubmit={() => void handleSubmitOrEnqueue()}
              onEnqueue={isBtw ? undefined : () => void handleSubmitOrEnqueue()}
              enqueueLabel={/^\/btw(?:\s+[\s\S]*)?$/i.test(text.trim()) ? '侧边发送' : '排队'}
              onStop={isBtw ? cancelBtwTurn : cancelActiveTurn}
            />
          </div>
        </PromptInputFooter>
      </PromptInput>
      </div>
    </div>
  );
};
