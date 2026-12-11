// The content model is the site's own: src/types/content.ts in the portfolio.
import type { ProjectSaveFile } from '../../../src/types/content';

export type { ProjectSaveFile };
export type Category = ProjectSaveFile['category'];
export type IconModel = ProjectSaveFile['iconModel'];

export const CATEGORIES = ['3D Art', 'Audio', 'Web', 'GameDev'] as const satisfies readonly Category[];

export const ICON_MODELS = [
  { id: 'custom', label: 'Voxel monolith' },
  { id: 'crystal', label: 'Crystal tower' },
  { id: 'cube', label: 'Cube' },
  { id: 'disc', label: 'Memory disc' },
] as const satisfies readonly { id: IconModel; label: string }[];

export const CAPACITY_KB = 8192;
export const SITE_REPO = { owner: 'boinktm', repo: 'boinkfolio', branch: 'main' } as const;
export const SITE_URL = 'https://boinktm.github.io/boinkfolio/';

export const CONTENT_DIR = 'public/content';
export const REGISTRY_PATH = `${CONTENT_DIR}/projects.json`;
export const MEDIA_DIR = `${CONTENT_DIR}/media`;
export const POSTS_DIR = `${CONTENT_DIR}/posts`;

/** Public settings the site reads (the Drive API key). */
export const SITE_CONFIG_PATH = `${CONTENT_DIR}/site.json`;
/** The Drive files in the media library (local files are listed from disk). */
export const LIBRARY_PATH = `${CONTENT_DIR}/library.json`;
/** The site's wording, fonts, folders, In Progress table and globe. */
export const HUD_PATH = `${CONTENT_DIR}/hud.json`;

/** GitHub Pages refuses to publish a site over 1 GB. */
export const PAGES_LIMIT_BYTES = 1024 ** 3;
/** GitHub refuses single files over 100 MB. */
export const GITHUB_FILE_LIMIT = 100 * 1024 ** 2;
/** Above this, a file kept in the repo gets a nudge toward Drive. */
export const LOCAL_WARN_BYTES = 20 * 1024 ** 2;

export const postPath = (slug: string) => `${POSTS_DIR}/${slug}.md`;
export const contentFileFor = (slug: string) => `content/posts/${slug}.md`;
export const mediaPath = (name: string) => `${MEDIA_DIR}/${name}`;
/** The URL a post uses for a media file, exactly as the site's renderer expects it. */
export const mediaRef = (name: string) => `/content/media/${name}`;
/** The value a save's modelUrl holds for a 3D file in the media library. */
export const modelRef = (name: string) => `content/media/${name}`;
/** The media-library file name a save's modelUrl points at, if it points into the local library. */
export const modelName = (save: Pick<ProjectSaveFile, 'modelUrl'>) => save.modelUrl?.match(/^\/?content\/media\/([A-Za-z0-9._-]+)$/)?.[1] ?? null;
/** A save's model as a media reference (the same form articles use), or null. */
export function modelRefOf(save: Pick<ProjectSaveFile, 'modelUrl'>): string | null {
  const local = modelName(save);
  if (local) return mediaRef(local);
  return save.modelUrl && /^drive:[A-Za-z0-9_-]{10,200}(\/[A-Za-z0-9._-]+)?$/.test(save.modelUrl) ? save.modelUrl : null;
}
/** The modelUrl value to store for a media reference. */
export const modelUrlFor = (ref: string) => (ref.startsWith('/content/media/') ? ref.slice(1) : ref);

/** The repo path of a save's article, or null if it has none yet. */
export function articlePath(save: Pick<ProjectSaveFile, 'contentFile'>): string | null {
  const file = save.contentFile?.trim().replace(/^\//, '');
  return file ? `public/${file}` : null;
}

export function isProjectSave(value: unknown): value is ProjectSaveFile {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.title === 'string' && typeof item.slug === 'string'
    && typeof item.sizeKB === 'number' && Array.isArray(item.tags);
}

export function parseRegistry(text: string): ProjectSaveFile[] {
  const value: unknown = JSON.parse(text);
  if (!Array.isArray(value)) throw new Error('projects.json is not a list.');
  const bad = value.findIndex(item => !isProjectSave(item));
  if (bad !== -1) throw new Error(`projects.json entry ${bad + 1} is missing required fields.`);
  return value as ProjectSaveFile[];
}

export const serializeRegistry = (list: readonly ProjectSaveFile[]) => `${JSON.stringify(list, null, 2)}\n`;

export function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function newSave(title: string, slug: string): ProjectSaveFile {
  return {
    id: slug,
    slug,
    title,
    category: '3D Art',
    sizeKB: 64,
    releaseDate: today(),
    iconModel: 'disc',
    iconColor: '#06e1fe',
    summary: '',
    tags: [],
    contentFile: contentFileFor(slug),
  };
}

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}
