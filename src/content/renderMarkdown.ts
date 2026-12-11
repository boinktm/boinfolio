import { extensionOf, parseMediaRef, resolveMediaUrl, withBaseUrl, youtubeEmbedUrl } from './media';
import { parseWidgetLine, widgetHtml } from './widgets';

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
 *   <youtube id="VIDEO_ID"></youtube>     an inline YouTube player (autoplays muted;
 *                                        add autoplay="0" to wait for a click)
 *   <carousel src="ref ref ref"></carousel>          a picture carousel (see widgets.ts)
 *   <compare before="ref" after="ref"></compare>     a before/after slider
 *
 * `ref` is a media reference (see media.ts): /content/media/<name> or
 * drive:<id>/<name>. Everything else is escaped and shown as text.
 */

export interface RenderOptions {
  /** Map a media reference to a URL. Defaults to the site's own resolver with no Drive key. */
  resolve?: (ref: string) => string | null;
  /** false stops YouTube videos autoplaying (the Studio editor). Default true. */
  autoplay?: boolean;
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

const REF = '(?:/content/media/[A-Za-z0-9._-]+|drive:[A-Za-z0-9_-]{10,200}(?:/[A-Za-z0-9._-]+)?)';
const IMAGE = new RegExp(`!\\[([^\\]]*)\\]\\((${REF})\\)`, 'g');
const YOUTUBE = /^<youtube\s+id="([A-Za-z0-9_-]{11})"(?:\s+autoplay="([01])")?\s*>\s*<\/youtube>\s*$/i;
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

/** The markup for an inline YouTube player. The id is checked, so it is safe in an attribute. */
export function youtubeHtml(id: string, autoplay = true): string {
  const src = youtubeEmbedUrl(id, autoplay);
  if (!src) return '';
  return `<div class="post-youtube"><iframe src="${escapeHtml(src)}" title="YouTube video" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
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
    const video = YOUTUBE.exec(line.trim());
    if (video?.[1]) { flush(); html.push(youtubeHtml(video[1], (options.autoplay ?? true) && video[2] !== '0')); continue; }
    const widget = parseWidgetLine(line);
    if (widget) { flush(); html.push(widgetHtml(widget, resolve)); continue; }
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
