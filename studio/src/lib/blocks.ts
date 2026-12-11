/**
 * The visual editor works on blocks; the site stores markdown. These two
 * functions convert between them so that rendering is unchanged:
 * renderMarkdown(toMarkdown(fromMarkdown(md))) === renderMarkdown(md).
 */
import { ANY_REF, parseMediaRef } from '../../../src/content/media';
import { youtubeId } from '../../../src/content/hud';
import { isPictureRef, parseWidgetLine, widgetLine } from '../../../src/content/widgets';

export type MediaBlockType = 'image' | 'video' | 'audio' | 'model';
export type BlockType = 'heading' | 'text' | MediaBlockType | 'youtube' | 'carousel' | 'compare';

export type Block =
  | { id: string; type: 'heading'; level: 1 | 2 | 3; text: string }
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'image'; src: string; alt: string }
  | { id: string; type: 'video' | 'audio' | 'model'; src: string }
  /** An inline YouTube player; autoplay starts it muted when the page opens. */
  | { id: string; type: 'youtube'; videoId: string; autoplay: boolean }
  /** Pictures shown one at a time with back/forward buttons. hidden keeps it off the site. */
  | { id: string; type: 'carousel'; refs: string[]; hidden: boolean }
  /** Two pictures on top of each other with a slider that reveals one or the other. */
  | { id: string; type: 'compare'; before: string; after: string; start: number; beforeLabel: string; afterLabel: string; hidden: boolean };

export const MEDIA_BLOCKS: readonly MediaBlockType[] = ['image', 'video', 'audio', 'model'];
export const isMediaBlock = (block: Block): block is Extract<Block, { src: string }> => MEDIA_BLOCKS.includes(block.type as MediaBlockType);

let counter = 0;
export const blockId = () => `b${Date.now().toString(36)}${(counter++).toString(36)}`;

const REF = `(?:/content/media/[A-Za-z0-9._-]+|drive:[A-Za-z0-9_-]{10,200}(?:/[A-Za-z0-9._-]+)?)`;
const MEDIA_LINE = new RegExp(`^<(video|audio|model)\\s+src="(${REF})"(?:\\s+controls)?\\s*>\\s*</\\1>\\s*$`, 'i');
const YOUTUBE_LINE = /^<youtube\s+id="([A-Za-z0-9_-]{11})"(?:\s+autoplay="([01])")?\s*>\s*<\/youtube>\s*$/i;
const IMAGE_ONLY = new RegExp(`^!\\[([^\\]]*)\\]\\((${REF})\\)$`);

export function fromMarkdown(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (!paragraph.length) return;
    const text = paragraph.join('\n');
    const image = paragraph.length === 1 ? IMAGE_ONLY.exec(text.trim()) : null;
    if (image?.[2]) blocks.push({ id: blockId(), type: 'image', alt: image[1] ?? '', src: image[2] });
    else blocks.push({ id: blockId(), type: 'text', text });
    paragraph = [];
  };
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const widget = parseWidgetLine(line);
    if (widget) {
      flush();
      if (widget.kind === 'carousel') blocks.push({ id: blockId(), type: 'carousel', refs: widget.refs, hidden: widget.hidden });
      else blocks.push({ id: blockId(), type: 'compare', before: widget.before, after: widget.after, start: widget.start, beforeLabel: widget.beforeLabel, afterLabel: widget.afterLabel, hidden: widget.hidden });
      continue;
    }
    const video = YOUTUBE_LINE.exec(line.trim());
    if (video?.[1]) {
      flush();
      blocks.push({ id: blockId(), type: 'youtube', videoId: video[1], autoplay: video[2] !== '0' });
      continue;
    }
    const media = MEDIA_LINE.exec(line.trim());
    if (media?.[1] && media[2]) {
      flush();
      blocks.push({ id: blockId(), type: media[1].toLowerCase() as 'video' | 'audio' | 'model', src: media[2] });
      continue;
    }
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    if (heading?.[1]) {
      flush();
      blocks.push({ id: blockId(), type: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] ?? '' });
      continue;
    }
    if (line.trim() === '') { flush(); continue; }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

export function blockToMarkdown(block: Block): string {
  switch (block.type) {
    case 'heading': return `${'#'.repeat(block.level)} ${block.text.replace(/\n+/g, ' ')}`;
    // A blank line inside a text block would split it in two on the site; keep it one paragraph.
    case 'text': return block.text.replace(/\n\s*\n/g, '\n').replace(/^\n+|\n+$/g, '');
    case 'image': return `![${block.alt.replace(/[\]\n]/g, ' ')}](${block.src})`;
    case 'video': return `<video src="${block.src}" controls></video>`;
    case 'audio': return `<audio src="${block.src}" controls></audio>`;
    case 'model': return `<model src="${block.src}"></model>`;
    case 'youtube': return `<youtube id="${block.videoId}"${block.autoplay ? '' : ' autoplay="0"'}></youtube>`;
    case 'carousel': return widgetLine({ kind: 'carousel', refs: block.refs, hidden: block.hidden });
    case 'compare': return widgetLine({ kind: 'compare', before: block.before, after: block.after, start: block.start, beforeLabel: block.beforeLabel, afterLabel: block.afterLabel, hidden: block.hidden });
  }
}

export function toMarkdown(blocks: readonly Block[]): string {
  const parts = blocks
    // Empty placeholders stay in the editor but are not written to the article.
    .filter(block => isComplete(block))
    .map(blockToMarkdown)
    .filter(Boolean);
  return parts.length ? `${parts.join('\n\n')}\n` : '';
}

/** Whether a block has enough in it to be written to the article. */
export function isComplete(block: Block): boolean {
  switch (block.type) {
    case 'youtube': return Boolean(youtubeId(block.videoId));
    case 'carousel': return block.refs.some(isPictureRef);
    case 'compare': return isPictureRef(block.before) && isPictureRef(block.after);
    case 'heading': case 'text': return block.text.trim() !== '';
    default: return Boolean(parseMediaRef(block.src));
  }
}

/** A fresh block of a type, optionally holding a media reference. */
export function makeBlock(type: BlockType, src = ''): Block {
  const id = blockId();
  if (type === 'heading') return { id, type, level: 2, text: '' };
  if (type === 'text') return { id, type, text: '' };
  if (type === 'youtube') return { id, type, videoId: youtubeId(src) ?? '', autoplay: true };
  if (type === 'carousel') return { id, type, refs: src ? [src] : [], hidden: false };
  if (type === 'compare') return { id, type, before: src, after: '', start: 50, beforeLabel: '', afterLabel: '', hidden: false };
  if (type === 'image') return { id, type, src, alt: altFromRef(src) };
  return { id, type, src };
}

export function altFromRef(ref: string): string {
  const name = parseMediaRef(ref)?.name ?? '';
  return name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
}

/** All media references in a markdown article, in order of first use. */
export function refsIn(markdown: string): string[] {
  return [...new Set(markdown.match(ANY_REF) ?? [])];
}

export function moveBlock(blocks: readonly Block[], id: string, toIndex: number): Block[] {
  const from = blocks.findIndex(block => block.id === id);
  if (from === -1) return [...blocks];
  const next = [...blocks];
  const [item] = next.splice(from, 1);
  const target = Math.max(0, Math.min(next.length, toIndex > from ? toIndex - 1 : toIndex));
  next.splice(target, 0, item!);
  return next;
}
