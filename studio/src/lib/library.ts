import { driveRef, localRef, mediaKind, type MediaKind } from '../../../src/content/media';
import type { FileEntry } from './backend';
import { MEDIA_DIR } from './content';

/** A file in Google Drive that the site uses. Stored in public/content/library.json. */
export interface DriveItem {
  id: string;
  name: string;
  mimeType?: string;
  size: number;
  createdTime?: string;
  /** Linked from elsewhere in Drive rather than uploaded by Studio. */
  linked?: boolean;
}

/** One entry in the media library, wherever the file lives. */
export interface LibraryItem {
  ref: string;
  name: string;
  kind: MediaKind;
  source: 'local' | 'drive';
  size: number;
  entry?: FileEntry;
  drive?: DriveItem;
}

const SAFE_NAME = /^[A-Za-z0-9._-]{1,180}$/;
const SAFE_ID = /^[A-Za-z0-9_-]{10,200}$/;

/** A file name safe for a media reference, keeping the extension. */
export function safeDriveName(name: string): string {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : '';
  const stem = (dot > 0 ? name.slice(0, dot) : name).normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120) || 'file';
  return ext ? `${stem}.${ext}` : stem;
}

export function parseLibrary(text: string): DriveItem[] {
  const value: unknown = JSON.parse(text);
  const list = value && typeof value === 'object' && Array.isArray((value as { drive?: unknown }).drive) ? (value as { drive: unknown[] }).drive : [];
  const items: DriveItem[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.id !== 'string' || !SAFE_ID.test(item.id)) continue;
    const name = typeof item.name === 'string' ? safeDriveName(item.name) : '';
    if (!SAFE_NAME.test(name)) continue;
    items.push({
      id: item.id,
      name,
      size: typeof item.size === 'number' ? item.size : Number(item.size) || 0,
      ...(typeof item.mimeType === 'string' ? { mimeType: item.mimeType } : {}),
      ...(typeof item.createdTime === 'string' ? { createdTime: item.createdTime } : {}),
      ...(item.linked === true ? { linked: true } : {}),
    });
  }
  return items;
}

export const serializeLibrary = (items: readonly DriveItem[]) =>
  `${JSON.stringify({ version: 1, note: 'Google Drive files used by the site. Managed by Memory Card Studio.', drive: items }, null, 2)}\n`;

/** Add or update Drive items by id, newest first. */
export function mergeDrive(current: readonly DriveItem[], incoming: readonly DriveItem[]): DriveItem[] {
  const byId = new Map(current.map(item => [item.id, item]));
  for (const item of incoming) byId.set(item.id, { ...byId.get(item.id), ...item, name: safeDriveName(item.name) });
  return [...byId.values()].sort((a, b) => (b.createdTime ?? '').localeCompare(a.createdTime ?? ''));
}

export function libraryItems(entries: readonly FileEntry[], drive: readonly DriveItem[]): LibraryItem[] {
  const local: LibraryItem[] = entries
    .filter(entry => entry.path.startsWith(`${MEDIA_DIR}/`) && !entry.path.endsWith('/.gitkeep'))
    .map(entry => {
      const name = entry.path.slice(MEDIA_DIR.length + 1);
      return { ref: localRef(name), name, kind: mediaKind(name), source: 'local', size: entry.size, entry };
    });
  const remote: LibraryItem[] = drive.map(item => ({
    ref: driveRef(item.id, item.name), name: item.name, kind: mediaKind(item.name), source: 'drive', size: item.size, drive: item,
  }));
  return [...remote, ...local];
}

/** Replace every use of one reference with another in an article. */
export function replaceRef(markdown: string, from: string, to: string): string {
  return markdown.split(from).join(to);
}
