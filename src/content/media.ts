/**
 * Media references shared by the site and the Studio editor.
 *
 * Articles and projects.json point at media in one of two ways:
 *   /content/media/<name>      a file committed to the repo (public/content/media)
 *   drive:<fileId>/<name>      a file in Google Drive, shared "anyone with the link"
 *
 * The Drive form keeps the original file name after the id so the site knows the
 * extension (the 3D viewer needs it to pick a loader) and humans can read it.
 */

export interface SiteConfig {
  /** Browser API key for the Drive API, restricted to this site. Public by design. */
  driveApiKey?: string;
}

export type MediaKind = 'image' | 'video' | 'audio' | 'model' | 'other';

export type MediaRef =
  | { source: 'local'; name: string }
  | { source: 'drive'; id: string; name: string };

const NAME = '[A-Za-z0-9._-]+';
const DRIVE_ID = '[A-Za-z0-9_-]{10,200}';
export const LOCAL_REF = new RegExp(`^/?content/media/(${NAME})$`);
export const DRIVE_REF = new RegExp(`^drive:(${DRIVE_ID})(?:/(${NAME}))?$`);
/** Matches any media reference inside a larger string (for scanning articles). */
export const ANY_REF = new RegExp(`(?:/content/media/${NAME}|drive:${DRIVE_ID}(?:/${NAME})?)`, 'g');
const API_KEY = /^[A-Za-z0-9_-]{20,100}$/;

export function parseMediaRef(ref: string): MediaRef | null {
  const local = LOCAL_REF.exec(ref);
  if (local?.[1]) return { source: 'local', name: local[1] };
  const drive = DRIVE_REF.exec(ref);
  if (drive?.[1]) return { source: 'drive', id: drive[1], name: drive[2] ?? '' };
  return null;
}

export const localRef = (name: string) => `/content/media/${name}`;
export const driveRef = (id: string, name: string) => `drive:${id}/${name}`;

export function mediaKind(name: string): MediaKind {
  if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name)) return 'image';
  if (/\.(mp4|webm|ogv|mov|m4v)$/i.test(name)) return 'video';
  if (/\.(mp3|wav|ogg|oga|flac|m4a|aac|opus)$/i.test(name)) return 'audio';
  if (/\.(glb|gltf|obj|fbx|stl)$/i.test(name)) return 'model';
  return 'other';
}

export const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

/** A URL anyone can load for a publicly shared Drive file. */
export function driveUrl(id: string, apiKey?: string): string {
  // The Drive API serves the raw bytes with CORS and range requests, which 3D
  // loaders, Web Audio and video seeking all need. Without a key, fall back to
  // the download host, which is fine for <img> and <video> but not for fetch().
  if (apiKey && API_KEY.test(apiKey)) {
    return `https://www.googleapis.com/drive/v3/files/${id}?alt=media&key=${apiKey}`;
  }
  return `https://drive.usercontent.google.com/download?id=${id}&export=view`;
}

export function withBaseUrl(absolutePath: string, base = import.meta.env.BASE_URL): string {
  const trimmed = absolutePath.replace(/^\//, '');
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${trimmed}`;
}

/** Turn a reference into a loadable URL, or null if it is not a media reference. */
export function resolveMediaUrl(ref: string, config: SiteConfig = {}, base?: string): string | null {
  const parsed = parseMediaRef(ref);
  if (!parsed) return null;
  if (parsed.source === 'local') return withBaseUrl(`/content/media/${parsed.name}`, base);
  return driveUrl(parsed.id, config.driveApiKey);
}

/**
 * The embed address for a YouTube video. Autoplay has to start muted (browsers
 * block autoplay with sound); visitors unmute with the player's own button.
 * youtube-nocookie.com keeps YouTube from setting tracking cookies until play.
 */
export function youtubeEmbedUrl(id: string, autoplay = true): string {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return '';
  const params = new URLSearchParams({ rel: '0', playsinline: '1', modestbranding: '1' });
  if (autoplay) { params.set('autoplay', '1'); params.set('mute', '1'); }
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
}

/** Pull a Drive file id out of anything a user might paste: share links, open links, raw ids. */
export function driveIdFromInput(input: string): string | null {
  const text = input.trim();
  const patterns = [
    /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,200})/,
    /docs\.google\.com\/[a-z]+\/d\/([A-Za-z0-9_-]{10,200})/,
    /[?&]id=([A-Za-z0-9_-]{10,200})/,
    /^drive:([A-Za-z0-9_-]{10,200})/,
    /^([A-Za-z0-9_-]{20,200})$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) return match[1];
  }
  return null;
}

/** Read site.json leniently: an invalid key is dropped rather than trusted. */
export function parseSiteConfig(value: unknown): SiteConfig {
  if (!value || typeof value !== 'object') return {};
  const key = (value as Record<string, unknown>).driveApiKey;
  return typeof key === 'string' && API_KEY.test(key.trim()) ? { driveApiKey: key.trim() } : {};
}
