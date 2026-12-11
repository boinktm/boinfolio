import { parseMediaRef } from '../../../src/content/media';
import { refsIn } from './blocks';
import { mediaKind, refName } from './names';

/** Media references a post uses (local and Drive), in order of first use. */
export const referencedMedia = refsIn;

/**
 * The memory-card "virtual size" shown on the site: 64 KB plus 1 KB per 50
 * characters, 256 KB per image and 1024 KB per video the article uses, in
 * 32 KB steps between 32 and 4096 KB. Same rule the old Memory Card Manager used.
 */
export function virtualSizeKB(markdown: string): number {
  const text = Math.ceil(markdown.length / 50);
  const media = referencedMedia(markdown).reduce((sum, ref) => {
    const kind = mediaKind(refName(ref));
    return sum + (kind === 'video' ? 1024 : kind === 'model' ? 512 : kind === 'image' ? 256 : 128);
  }, 0);
  const rounded = Math.ceil((64 + text + media) / 32) * 32;
  return Math.min(4096, Math.max(32, rounded));
}

export interface LintIssue { line: number; message: string }

/**
 * Things the site's renderer (src/content/renderMarkdown.ts) does not display.
 * It understands # / ## / ### headings, paragraphs, **bold**, *italic*,
 * ![images](ref) and <video|audio|model src="ref"></…> on their own line, where
 * ref is /content/media/<name> or drive:<id>/<name>.
 */
export function lintArticle(markdown: string, mediaOnDisk: ReadonlySet<string>): LintIssue[] {
  const issues: LintIssue[] = [];
  let inFence = false;
  const REF = /(?:\/content\/media\/[A-Za-z0-9._-]+|drive:[A-Za-z0-9_-]{10,200}(?:\/[A-Za-z0-9._-]+)?)/;
  markdown.replace(/\r\n/g, '\n').split('\n').forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    if (text.startsWith('```')) {
      if (!inFence) issues.push({ line, message: 'Code blocks show as plain text on the site.' });
      inFence = !inFence;
      return;
    }
    if (inFence || !text) return;
    if (/^#{4,}\s/.test(text)) issues.push({ line, message: 'Only #, ## and ### headings are styled; this shows as text.' });
    if (/^([-*+]|\d+\.)\s/.test(text)) issues.push({ line, message: 'Lists are not supported; items run together as one paragraph.' });
    if (/^>/.test(text)) issues.push({ line, message: 'Quotes are not supported; the > shows as text.' });
    if (/^\|.*\|$/.test(text)) issues.push({ line, message: 'Tables are not supported.' });
    if (/`[^`]+`/.test(text)) issues.push({ line, message: 'Inline code shows with its backticks.' });
    if (/(^|[^!])\[[^\]]+\]\([^)]+\)/.test(text)) issues.push({ line, message: 'Links are not clickable on the site; the brackets show as text.' });
    for (const match of text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
      const src = match[1] ?? '';
      if (!new RegExp(`^${REF.source}$`).test(src)) {
        issues.push({ line, message: `Images must come from the media library or Drive (${src} will not show).` });
      }
    }
    const isMedia = new RegExp(`^<(video|audio|model)\\s+src="${REF.source}"(?:\\s+controls)?\\s*>\\s*</\\1>$`, 'i').test(text);
    if (!isMedia && /<[a-z][^>]*>/i.test(text)) {
      issues.push({ line, message: /<(video|audio|model)/i.test(text)
        ? 'Video, audio and 3D blocks must sit on their own line, e.g. <video src="/content/media/…" controls></video>.'
        : 'HTML shows as text on the site.' });
    }
    for (const match of text.matchAll(new RegExp(REF.source, 'g'))) {
      const parsed = parseMediaRef(match[0]);
      if (parsed?.source === 'local' && !mediaOnDisk.has(parsed.name)) issues.push({ line, message: `${parsed.name} is not in the media library.` });
    }
  });
  return issues;
}

export interface Edit { value: string; selectionStart: number; selectionEnd: number }

/** Wrap the selection in `marker` (bold/italic), or insert a placeholder. */
export function wrapSelection(value: string, start: number, end: number, marker: string, placeholder: string): Edit {
  const selected = value.slice(start, end) || placeholder;
  const next = `${value.slice(0, start)}${marker}${selected}${marker}${value.slice(end)}`;
  return { value: next, selectionStart: start + marker.length, selectionEnd: start + marker.length + selected.length };
}

/** Set the heading level of every line touched by the selection (0 = plain). */
export function setHeading(value: string, start: number, end: number, level: 0 | 1 | 2 | 3): Edit {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = value.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const block = value.slice(lineStart, lineEnd).split('\n').map(line => {
    const bare = line.replace(/^#{1,6}\s+/, '');
    return level ? `${'#'.repeat(level)} ${bare}` : bare;
  }).join('\n');
  const next = value.slice(0, lineStart) + block + value.slice(lineEnd);
  return { value: next, selectionStart: lineStart, selectionEnd: lineStart + block.length };
}

/** Insert a block (image/video) on its own line at the caret. */
export function insertBlock(value: string, caret: number, block: string): Edit {
  const before = value.slice(0, caret);
  const after = value.slice(caret);
  const lead = before.length === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const inserted = `${lead}${block}${trail}`;
  const position = caret + lead.length + block.length;
  return { value: before + inserted + after, selectionStart: position, selectionEnd: position };
}
