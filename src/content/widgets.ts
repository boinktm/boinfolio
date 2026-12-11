import { mediaKind, parseMediaRef } from './media';

/**
 * Picture widgets in an article. Each is one line of markdown, so the Studio
 * editor and the site read the same thing:
 *
 *   <carousel src="ref ref ref"></carousel>
 *   <compare before="ref" after="ref"></compare>
 *
 * Both take hidden="1" (kept in the article but not shown on the site).
 * compare also takes start="0-100" (where the slider begins) and
 * before-label / after-label.
 */

export interface CarouselWidget { kind: 'carousel'; refs: string[]; hidden: boolean }
export interface CompareWidget { kind: 'compare'; before: string; after: string; start: number; beforeLabel: string; afterLabel: string; hidden: boolean }
export type Widget = CarouselWidget | CompareWidget;

export const MAX_CAROUSEL = 40;
const LINE = /^<(carousel|compare)((?:\s+[a-z-]+="[^"<>]*")*)\s*>\s*<\/\1>\s*$/i;
const ATTR = /([a-z-]+)="([^"<>]*)"/gi;

/** A picture reference: a valid media ref that is not plainly some other kind of file. */
export function isPictureRef(ref: string): boolean {
  const parsed = parseMediaRef(ref);
  if (!parsed) return false;
  return !parsed.name || mediaKind(parsed.name) === 'image';
}

/** Labels are plain text in an attribute: no quotes or angle brackets, one line, short. */
export const cleanLabel = (value: string) => value.replace(/["<>\n\r]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);

export function parseWidgetLine(line: string): Widget | null {
  const match = LINE.exec(line.trim());
  if (!match?.[1]) return null;
  const attrs: Record<string, string> = {};
  for (const [, key, value] of (match[2] ?? '').matchAll(ATTR)) attrs[key!.toLowerCase()] = value ?? '';
  const hidden = attrs.hidden === '1';
  if (match[1].toLowerCase() === 'carousel') {
    const refs = (attrs.src ?? '').split(/\s+/).filter(isPictureRef).slice(0, MAX_CAROUSEL);
    return refs.length ? { kind: 'carousel', refs, hidden } : null;
  }
  const before = attrs.before ?? '';
  const after = attrs.after ?? '';
  if (!isPictureRef(before) || !isPictureRef(after)) return null;
  const start = Number(attrs.start);
  return {
    kind: 'compare', before, after, hidden,
    start: Number.isFinite(start) && attrs.start !== '' ? Math.round(Math.min(100, Math.max(0, start))) : 50,
    beforeLabel: cleanLabel(attrs['before-label'] ?? ''),
    afterLabel: cleanLabel(attrs['after-label'] ?? ''),
  };
}

export function widgetLine(widget: Widget): string {
  const hidden = widget.hidden ? ' hidden="1"' : '';
  if (widget.kind === 'carousel') return `<carousel src="${widget.refs.filter(isPictureRef).slice(0, MAX_CAROUSEL).join(' ')}"${hidden}></carousel>`;
  const start = widget.start === 50 ? '' : ` start="${Math.round(Math.min(100, Math.max(0, widget.start)))}"`;
  const before = cleanLabel(widget.beforeLabel) ? ` before-label="${cleanLabel(widget.beforeLabel)}"` : '';
  const after = cleanLabel(widget.afterLabel) ? ` after-label="${cleanLabel(widget.afterLabel)}"` : '';
  return `<compare before="${widget.before}" after="${widget.after}"${start}${before}${after}${hidden}></compare>`;
}

const esc = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
const altOf = (ref: string) => (parseMediaRef(ref)?.name ?? '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();

/** The markup for a widget. Hidden widgets and unresolvable pictures render nothing. */
export function widgetHtml(widget: Widget, resolve: (ref: string) => string | null): string {
  if (widget.hidden) return '';
  if (widget.kind === 'carousel') {
    const slides = widget.refs.map(ref => ({ ref, url: resolve(ref) })).filter((slide): slide is { ref: string; url: string } => Boolean(slide.url));
    if (!slides.length) return '';
    const many = slides.length > 1;
    return `<div class="post-carousel" data-count="${slides.length}">`
      + `<div class="pc-frame">${slides.map((slide, index) => `<figure class="pc-slide${index ? '' : ' is-on'}"><img alt="${esc(altOf(slide.ref))}" src="${esc(slide.url)}" loading="lazy" /></figure>`).join('')}</div>`
      + (many ? '<button type="button" class="pc-nav pc-prev" aria-label="Previous picture">‹</button><button type="button" class="pc-nav pc-next" aria-label="Next picture">›</button>' : '')
      + (many ? `<div class="pc-bar"><span class="pc-count">1 / ${slides.length}</span><span class="pc-dots">${slides.map((_, index) => `<button type="button" class="pc-dot${index ? '' : ' is-on'}" data-index="${index}" aria-label="Picture ${index + 1}"></button>`).join('')}</span></div>` : '')
      + '</div>';
  }
  const before = resolve(widget.before);
  const after = resolve(widget.after);
  if (!before || !after) return '';
  const beforeLabel = esc(widget.beforeLabel || 'BEFORE');
  const afterLabel = esc(widget.afterLabel || 'AFTER');
  return `<div class="post-compare" data-start="${widget.start}">`
    + `<img class="cmp-after" alt="${afterLabel}" src="${esc(after)}" loading="lazy" />`
    + `<div class="cmp-before"><img alt="${beforeLabel}" src="${esc(before)}" loading="lazy" /></div>`
    + '<span class="cmp-handle" aria-hidden="true"></span>'
    + `<span class="cmp-label is-before">${beforeLabel}</span><span class="cmp-label is-after">${afterLabel}</span>`
    + `<input class="cmp-range" type="range" min="0" max="100" value="${widget.start}" aria-label="Slide to compare ${beforeLabel} and ${afterLabel}" />`
    + '</div>';
}
