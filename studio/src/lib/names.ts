export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '') || 'save';
}

export function uniqueSlug(title: string, taken: readonly string[]): string {
  const base = slugify(title);
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** A media file name the site accepts (A-Z a-z 0-9 . _ -), unique among `taken`. */
export function safeMediaName(original: string, taken: readonly string[]): string {
  const dot = original.lastIndexOf('.');
  const ext = dot > 0 ? original.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const stem = slugify(dot > 0 ? original.slice(0, dot) : original);
  const used = new Set(taken.map(name => name.toLowerCase()));
  const make = (suffix: string) => `${stem}${suffix}${ext ? `.${ext}` : ''}`;
  if (!used.has(make(''))) return make('');
  for (let n = 2; ; n += 1) if (!used.has(make(`-${n}`))) return make(`-${n}`);
}

export { mediaKind, type MediaKind } from '../../../src/content/media';
import { mediaKind, parseMediaRef } from '../../../src/content/media';
import { altFromRef } from './blocks';

/** 3D files the site's Works viewer can show. .glb is best: one file with textures inside. */
export const MODEL_EXTENSIONS = ['glb', 'gltf', 'obj', 'fbx', 'stl'] as const;
export const MEDIA_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'mp4', 'webm', 'mov', 'm4v', 'ogv', 'mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', ...MODEL_EXTENSIONS] as const;

/** The file name inside a media reference ("/content/media/a.png" or "drive:<id>/a.png"). */
export const refName = (ref: string) => parseMediaRef(ref)?.name ?? '';

/** Article markup for a media reference, in the form the site renderer accepts. */
export function mediaMarkup(ref: string): string {
  const kind = mediaKind(refName(ref));
  if (kind === 'video') return `<video src="${ref}" controls></video>`;
  if (kind === 'audio') return `<audio src="${ref}" controls></audio>`;
  if (kind === 'model') return `<model src="${ref}"></model>`;
  return `![${altFromRef(ref)}](${ref})`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
