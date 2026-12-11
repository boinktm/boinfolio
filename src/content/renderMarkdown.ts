import { extensionOf, parseMediaRef, resolveMediaUrl, withBaseUrl } from './media';

export { withBaseUrl };

/**
 * The article format, kept deliberately small so the Studio editor can show
 * exactly what the site will:
 *
 *   # / ## / ###  headings          **bold**  *italic*
 *   ![alt](ref)                      images (inline)
 *   <video src="ref" controls></video>   on its own line
 *   <audio src="ref" controls></audio>   on its own line
 *   <model src="ref"></model>            an orbitable 3D viewer, on its own line
 *
 * `ref` is a media reference (see media.ts): /content/media/<name> or
 * drive:<id>/<name>. Everything else is escaped and shown as text.
 */

export interface RenderOptions {
  /** Map a media reference to a URL. Defaults to the site's own resolver with no Drive key. */
  resolve?: (ref: string) => string | null;
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

const REF = '(?:/content/media/[A-Za-z0-9._-]+|drive:[A-Za-z0-9_-]{10,200}(?:/[A-Za-z0-9._-]+)?)';
const IMAGE = new RegExp(`!\\[([^\\]]*)\\]\\((${REF})\\)`, 'g');
const BLOCK = new RegExp(`^<(video|audio|model)\\s+src="(${REF})"(?:\\s+controls)?\\s*>\\s*</\\1>\\s*$`, 'i');

function inline(text: string, resolve: (ref: string) => string | null): string {
  // Swap images for placeholders first so emphasis can never reach inside an attribute.
  const images: string[] = [];
  const marked = text.replace(/\u0000/g, '').replace(IMAGE, (match, alt: string, ref: string) => {
    const url = resolve(ref);
    if (!url) return match;
    images.push(`<img alt="${escapeHtml(alt)}" src="${escapeHtml(url)}" loading="lazy" />`);
    return `\u0000${images.length - 1}\u0000`;
  });
  return escapeHtml(marked)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\u0000(\d+)\u0000/g, (_match, index: string) => images[Number(index)] ?? '');
}

function block(kind: string, ref: string, resolve: (ref: string) => string | null): string | null {
  const url = resolve(ref);
  if (!url) return null;
  const src = escapeHtml(url);
  if (kind === 'video') return `<video src="${src}" controls preload="metadata" playsinline></video>`;
  if (kind === 'audio') return `<audio src="${src}" controls preload="metadata"></audio>`;
  const name = parseMediaRef(ref)?.name ?? '';
  const ext = extensionOf(name) || 'glb';
  return `<div class="post-model" data-model-src="${src}" data-model-ext="${escapeHtml(ext)}"></div>`;
}

export function renderMarkdown(markdown: string, options: RenderOptions = {}): string {
  const resolve = options.resolve ?? (ref => resolveMediaUrl(ref));
  const html: string[] = [];
  let buffer: string[] = [];
  const flush = () => {
    if (!buffer.length) return;
    html.push(`<p>${inline(buffer.join(' '), resolve)}</p>`);
    buffer = [];
  };
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const media = BLOCK.exec(line.trim());
    if (media?.[1] && media[2]) {
      const rendered = block(media[1].toLowerCase(), media[2], resolve);
      if (rendered) { flush(); html.push(rendered); continue; }
    }
    if (line.startsWith('# ')) { flush(); html.push(`<h1>${inline(line.slice(2), resolve)}</h1>`); continue; }
    if (line.startsWith('## ')) { flush(); html.push(`<h2>${inline(line.slice(3), resolve)}</h2>`); continue; }
    if (line.startsWith('### ')) { flush(); html.push(`<h3>${inline(line.slice(4), resolve)}</h3>`); continue; }
    if (line.trim() === '') { flush(); continue; }
    buffer.push(line);
  }
  flush();
  return html.join('');
}
