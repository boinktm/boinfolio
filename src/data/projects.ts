import type { ProjectSaveFile } from '../types/content';

export const fallbackProjects: ProjectSaveFile[] = [
  { id: 'seven-towers', slug: 'seven-towers', title: 'Seven Towers', category: '3D Art', sizeKB: 1024, releaseDate: '2026-09-07', iconModel: 'crystal', iconColor: '#91dbff', summary: 'Seven translucent monoliths, illuminated cores, and a slowly drifting camera in a deep blue void. Built with React Three Fiber and physical materials.', tags: ['Three.js', 'Materials', 'Environment'], contentFile: '' },
  { id: 'ocean-fog', slug: 'ocean-fog', title: 'Ocean Fog', category: '3D Art', sizeKB: 384, releaseDate: '2026-09-07', iconModel: 'cube', iconColor: '#98b7ff', summary: 'A procedural ocean of fog combining three noise layers, gentle vertex displacement, and distance haze. Motion respects the operating system’s accessibility preference.', tags: ['GLSL', 'Procedural', 'Shaders'], contentFile: '' },
  { id: 'sound-system', slug: 'sound-system', title: 'Sound System', category: 'Audio', sizeKB: 768, releaseDate: '2026-09-07', iconModel: 'disc', iconColor: '#c2a1f7', summary: 'An original synthesized ambient chord, resonant filter movement, and spatial interface chimes. Gesture unlock, voice limits, and tab suspension keep playback predictable.', tags: ['Web Audio', 'Synthesis', 'Spatial'], contentFile: '' },
  { id: 'luna-desktop', slug: 'luna-desktop', title: 'Luna Desktop', category: 'Web', sizeKB: 512, releaseDate: '2026-09-08', iconModel: 'custom', iconColor: '#92e3c1', summary: 'A windowed desktop with draggable and resizable frames, a memory-card browser, and a docked taskbar. Keyboard window movement and responsive bounds keep every control within reach.', tags: ['React', 'TypeScript', 'Interface'], contentFile: '' },
];

export const projects = fallbackProjects;

const CATEGORIES: readonly ProjectSaveFile['category'][] = ['GameDev', 'Web', '3D Art', 'Audio'];
const ICONS: readonly ProjectSaveFile['iconModel'][] = ['cube', 'crystal', 'disc', 'custom'];
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);

/**
 * Accept a projects.json entry if it has the essentials and fill in the rest,
 * so one hand-edited or half-written entry can never take the whole site down.
 */
export function normalizeProject(value: unknown): ProjectSaveFile | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const id = text(item.id).trim();
  const title = text(item.title).trim();
  if (!id || !title) return null;
  const category = CATEGORIES.includes(item.category as never) ? item.category as ProjectSaveFile['category'] : '3D Art';
  const iconModel = ICONS.includes(item.iconModel as never) ? item.iconModel as ProjectSaveFile['iconModel'] : 'crystal';
  const date = text(item.releaseDate);
  const project: ProjectSaveFile = {
    id,
    title,
    slug: text(item.slug, id) || id,
    category,
    sizeKB: typeof item.sizeKB === 'number' && Number.isFinite(item.sizeKB) ? Math.max(0, item.sizeKB) : 64,
    releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    iconModel,
    iconColor: /^#[0-9a-f]{3,8}$/i.test(text(item.iconColor)) ? text(item.iconColor) : '#5cc8ff',
    summary: text(item.summary),
    tags: Array.isArray(item.tags) ? item.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    contentFile: text(item.contentFile),
  };
  if (typeof item.bannerUrl === 'string' && item.bannerUrl) project.bannerUrl = item.bannerUrl;
  if (typeof item.modelUrl === 'string' && item.modelUrl) project.modelUrl = item.modelUrl;
  const folder = text(item.folder).replace(/\s+/g, ' ').trim().slice(0, 40);
  if (folder) project.folder = folder;
  if (item.showModel === false) project.showModel = false;
  if (typeof item.youtube === 'string' && /^[A-Za-z0-9_-]{11}$/.test(item.youtube)) project.youtube = item.youtube;
  return project;
}

export async function loadProjects(): Promise<ProjectSaveFile[]> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}content/projects.json`, { cache: 'no-cache' });
    if (!response.ok) return fallbackProjects;
    const data: unknown = await response.json();
    if (!Array.isArray(data)) return fallbackProjects;
    const list = data.map(normalizeProject).filter((item): item is ProjectSaveFile => item !== null);
    return list.length ? list : fallbackProjects;
  } catch {
    return fallbackProjects;
  }
}

export function storageStats(entries: readonly Pick<ProjectSaveFile, 'sizeKB'>[], capacity = 8192) {
  const used = entries.reduce((sum, entry) => sum + (Number.isFinite(entry.sizeKB) ? Math.max(0, entry.sizeKB) : 0), 0);
  return { capacity, used, free: Math.max(0, capacity - used), overflow: Math.max(0, used - capacity), percent: Math.min(100, used / capacity * 100) };
}
