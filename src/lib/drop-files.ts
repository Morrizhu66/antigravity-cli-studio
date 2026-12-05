import type { AttachmentPreview } from '@/types/ipc';

function makeAttId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isFileDragEvent(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false;
  if (dt.files && dt.files.length > 0) return true;
  const types = Array.from(dt.types || []);
  return types.includes('Files') || types.includes('text/uri-list');
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function parseUriList(raw: string): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (trimmed.startsWith('file://')) {
      out.push(trimmed);
    }
  }
  return out;
}

/**
 * Extracts AttachmentPreview items from a DOM DragEvent's DataTransfer.
 * Uses Electron 35's official webUtils.getPathForFile() bridge (since File.path was
 * removed in Electron 32+), with text/uri-list and FileReader fallbacks for virtual
 * browser-dragged images.
 */
export async function extractAttachmentsFromDataTransfer(
  dt: DataTransfer | null | undefined
): Promise<AttachmentPreview[]> {
  if (!dt) return [];

  const localPaths: string[] = [];
  const virtualFiles: File[] = [];

  const files = Array.from(dt.files || []);
  for (const file of files) {
    let resolvedPath = '';
    if (typeof window.agyStudio?.getPathForFile === 'function') {
      resolvedPath = window.agyStudio.getPathForFile(file);
    }
    if (!resolvedPath) {
      const legacy = (file as File & { path?: string }).path;
      if (typeof legacy === 'string' && legacy) resolvedPath = legacy;
    }

    if (resolvedPath) {
      localPaths.push(resolvedPath);
    } else {
      virtualFiles.push(file);
    }
  }

  // Fallback for apps (Finder aliases, VS Code, internal FileTree) that populate text/uri-list
  if (localPaths.length === 0) {
    const uriList = parseUriList(dt.getData('text/uri-list'));
    for (const uri of uriList) localPaths.push(uri);
  }

  const results: AttachmentPreview[] = [];
  const seenPaths = new Set<string>();

  if (localPaths.length > 0 && typeof window.agyStudio?.inspectDroppedPaths === 'function') {
    const uniquePaths = Array.from(new Set(localPaths));
    try {
      const inspected = await window.agyStudio.inspectDroppedPaths(uniquePaths);
      for (const item of inspected) {
        if (seenPaths.has(item.path)) continue;
        seenPaths.add(item.path);
        results.push({
          id: makeAttId(item.kind === 'image' ? 'img' : 'file'),
          kind: item.kind,
          name: item.name,
          path: item.path,
          isDir: item.isDir,
          mimeType: item.mimeType,
          dataUrl: item.dataUrl,
          size: item.size,
        });
      }
    } catch {
      // Fallback: attach raw paths if inspect IPC fails
      for (const p of uniquePaths) {
        const clean = p.startsWith('file://') ? decodeURIComponent(p.replace(/^file:\/\//, '')) : p;
        if (seenPaths.has(clean)) continue;
        seenPaths.add(clean);
        results.push({
          id: makeAttId('file'),
          kind: 'file',
          name: clean.split('/').filter(Boolean).pop() || clean,
          path: clean,
        });
      }
    }
  }

  // Handle virtual / in-memory files (e.g., images dragged from a browser tab without disk path)
  for (const file of virtualFiles) {
    if (file.type.startsWith('image/')) {
      try {
        const dataUrl = await readAsDataUrl(file);
        results.push({
          id: makeAttId('img'),
          kind: 'image',
          name: file.name || 'dropped-image.png',
          mimeType: file.type,
          dataUrl,
          size: file.size,
        });
      } catch {
        // ignore unreadable blob
      }
    }
  }

  return results;
}
