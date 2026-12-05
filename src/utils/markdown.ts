import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import { Marked } from 'marked';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseLocalFileHref(rawHref: string): {
  path: string;
  line?: number;
  endLine?: number;
} | null {
  if (!rawHref) return null;
  let clean = rawHref.trim();
  if (clean.startsWith('file://')) {
    clean = decodeURIComponent(clean.replace(/^file:\/\//, ''));
  } else if (!clean.startsWith('/Users/') && !clean.startsWith('/Volumes/') && !clean.startsWith('/opt/')) {
    return null;
  }

  let line: number | undefined;
  let endLine: number | undefined;
  const hashMatch = clean.match(/#L(\d+)(?:-L?(\d+))?$/i);
  if (hashMatch) {
    line = Number(hashMatch[1]);
    if (hashMatch[2]) endLine = Number(hashMatch[2]);
    clean = clean.slice(0, hashMatch.index);
  }
  return { path: clean, line, endLine };
}

function createMarkedInstance(skipAutoHighlight: boolean): Marked {
  return new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      code({ text, lang }) {
        const language = lang && hljs.getLanguage(lang) ? lang : '';
        let highlighted: string;
        try {
          if (language) {
            highlighted = hljs.highlight(text, { language }).value;
          } else if (skipAutoHighlight) {
            highlighted = escapeHtml(text);
          } else {
            highlighted = hljs.highlightAuto(text).value;
          }
        } catch {
          highlighted = escapeHtml(text);
        }
        const label = escapeHtml(language || lang || 'text');
        const encoded = encodeURIComponent(text);
        return `<div class="agy-code-block"><div class="agy-code-header"><span>${label}</span><button type="button" class="agy-code-copy" data-copy-code="${encoded}">Copy</button></div><pre><code class="hljs">${highlighted}</code></pre></div>`;
      },
      link({ href, title, tokens }) {
        const label = this.parser.parseInline(tokens);
        const local = parseLocalFileHref(href || '');
        if (local) {
          const lineAttrs =
            local.line !== undefined
              ? ` data-file-line="${local.line}"${local.endLine !== undefined ? ` data-file-end-line="${local.endLine}"` : ''}`
              : '';
          const titleAttr = escapeHtml(title || local.path);
          return `<a href="#file" class="agy-file-link" data-file-path="${escapeHtml(encodeURIComponent(local.path))}"${lineAttrs} title="${titleAttr}">${label}</a>`;
        }
        const safeHref = escapeHtml(href || '#');
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<a href="${safeHref}"${titleAttr} target="_blank" rel="noopener noreferrer">${label}</a>`;
      },
    },
  });
}

const fullMarked = createMarkedInstance(false);
const streamingMarked = createMarkedInstance(true);

function closeUnbalancedCodeFences(markdown: string): string {
  const fences = markdown.match(/(^|\n)```/g);
  if (fences && fences.length % 2 === 1) {
    return `${markdown}\n\`\`\``;
  }
  return markdown;
}

export function renderMarkdownHtml(
  markdown: string,
  options?: { isStreaming?: boolean }
): string {
  if (!markdown) return '';
  const streaming = Boolean(options?.isStreaming);
  const prepared = streaming ? closeUnbalancedCodeFences(markdown) : markdown;
  const rawHtml = (streaming ? streamingMarked : fullMarked).parse(prepared) as string;
  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: [
      'data-copy-code',
      'data-file-path',
      'data-file-line',
      'data-file-end-line',
      'target',
      'rel',
      'class',
    ],
  });
}
