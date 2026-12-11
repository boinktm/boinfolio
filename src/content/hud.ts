/**
 * Everything on the site that is not a save: the wording of every label, the
 * fonts, the save folders, the In Progress table and the 3D globe.
 *
 * Stored in public/content/hud.json, written by Memory Card Studio and read by
 * the site at load. Every field is optional: anything missing or invalid falls
 * back to the defaults below, so a half-written file can never break the page.
 */
import { parseMediaRef } from './media';

export const HUD_PATH = 'content/hud.json';

/** The site's wording. Keys are stable; values are what Studio edits. */
export const DEFAULT_TEXT = {
  'brand.name': 'BOINK',
  'brand.suffix': '// PORTFOLIO',
  'brand.tagline': '3D · AUDIO · WEB',

  'nav.about': 'ABOUT',
  'nav.works': 'WORKS',
  'nav.progress': 'IN PROGRESS',
  'nav.inquiry': 'INQUIRY',
  'nav.tag': 'NAV',
  'nav.close': 'ESC',
  'nav.section': 'SECTION',
  'nav.standby': 'STANDBY // SELECT',

  'window.about': 'SYSTEM://DISPLAY/ABOUT.EXE',
  'window.works': 'SYSTEM://DISPLAY/WORKS.EXE',
  'window.progress': 'SYSTEM://DISPLAY/IN_PROGRESS.EXE',
  'window.inquiry': 'SYSTEM://DISPLAY/INQUIRY.EXE',

  'about.boot': 'LOADING PROFILE... OK',
  'about.title': 'BOINK',
  'about.role': 'DIGITAL ARTIST AND CREATIVE DEVELOPER',
  'about.body': 'I build things that live somewhere between a render, a song and a website: wireframe geometry, reactive audio, and interfaces that feel like hardware.\n\nMost of my work starts in Blender and DaVinci Resolve and ends up running in the browser with Three.js, shaders and Web Audio.',
  'about.stat1.label': 'BASE',
  'about.stat1.value': 'EARTH // REMOTE',
  'about.stat2.label': 'STATUS',
  'about.stat2.value': 'OPEN TO WORK',
  'about.stat3.label': 'FOCUS',
  'about.stat3.value': 'REAL-TIME 3D',
  'about.stat4.label': 'ARCHIVE',
  'about.stat4.value': '{count} PROJECTS',

  'progress.boot': 'SCANNING WORKBENCH... OK',
  'progress.title': 'IN PROGRESS',
  'progress.intro': 'What is on the bench right now. Open a row to see the latest renders and sounds.',
  'progress.col.project': 'PROJECT',
  'progress.col.type': 'TYPE',
  'progress.col.stage': 'STAGE',
  'progress.col.progress': 'PROGRESS',
  'progress.col.updated': 'UPDATED',
  'progress.col.files': 'FILES',
  'progress.empty': 'NOTHING ON THE BENCH RIGHT NOW.',
  'progress.back': '◂ BACK TO TABLE',
  'progress.open': 'OPEN ▸',

  'inquiry.boot': 'OPENING SECURE CHANNEL...',
  'inquiry.title': 'INQUIRY',
  'inquiry.body': 'Commissions, collaborations, or just saying hi. Tell me what you are building and when you need it.',
  'inquiry.email': '',
  'inquiry.button': 'OPEN CHANNEL',
  'inquiry.noemail': 'CHANNEL ADDRESS NOT SET',
  'inquiry.links': '',
  'inquiry.stat1.label': 'RESPONSE',
  'inquiry.stat1.value': '~48 HOURS',
  'inquiry.stat2.label': 'AVAILABILITY',
  'inquiry.stat2.value': 'OPEN TO WORK',

  'works.status': 'DEPLOYED',
  'works.directory': '/USR/BOINK/WORKS',
  'works.help': 'TYPE "HELP" FOR COMMANDS',
  'works.empty': 'NO PROJECTS FOUND.',

  'micro.1': 'NODE_04 // TELEMETRY\nUPLINK 0.82\nACCESS · SEC 3',
  'micro.2': 'MESH_BUFFER\nINDEX 2048',
  'micro.3': 'SECTOR 7G\nDRIFT 0.003',
  'telemetry.left': 'DIGITAL',
  'telemetry.right': 'COORDINATE',
  'feed.title': 'SYSTEM FEED',
  'volume.label': 'VOLUME / SOUND',
  'edge.left1': 'BOINK//SYS',
  'edge.left2': 'RUNTIME 2.026',
  'edge.left3': 'PORTFOLIO ARCHIVE',
  'edge.left4': 'Ø7',
  'edge.right1': 'NO UNAUTHORISED ACCESS',
  'edge.right2': 'SECTOR 7G',
  'sticker.1': 'AUTHORISED',
  'sticker.2': 'Ø7',
  'sticker.note': 'UNIT B-04\nBOINK SYSTEMS',
  'ticker.extra': 'SIGNAL CLEAR   ///   ALL SYSTEMS NOMINAL',
} as const;

export type TextKey = keyof typeof DEFAULT_TEXT;
export const TEXT_KEYS = Object.keys(DEFAULT_TEXT) as TextKey[];

/** Groups for Studio's "All text" list. */
export const TEXT_GROUPS: { label: string; prefix: string[] }[] = [
  { label: 'Brand', prefix: ['brand.'] },
  { label: 'Menu and header', prefix: ['nav.', 'window.'] },
  { label: 'About', prefix: ['about.'] },
  { label: 'In Progress', prefix: ['progress.'] },
  { label: 'Inquiry', prefix: ['inquiry.'] },
  { label: 'Works', prefix: ['works.'] },
  { label: 'Decoration', prefix: ['micro.', 'telemetry.', 'feed.', 'volume.', 'edge.', 'sticker.', 'ticker.'] },
];

// ---------------------------------------------------------------- fonts

export type FontRole = 'display' | 'wide' | 'mono';
export interface FontChoice { id: string; label: string; family: string; kind: 'sans' | 'wide' | 'mono' }

/** Fonts bundled with the site (all SIL Open Font License). */
export const FONT_CATALOG: readonly FontChoice[] = [
  { id: 'rajdhani', label: 'Rajdhani', family: "'Rajdhani'", kind: 'sans' },
  { id: 'michroma', label: 'Michroma', family: "'Michroma'", kind: 'wide' },
  { id: 'share-tech-mono', label: 'Share Tech Mono', family: "'Share Tech Mono'", kind: 'mono' },
  { id: 'orbitron', label: 'Orbitron', family: "'Orbitron'", kind: 'wide' },
  { id: 'audiowide', label: 'Audiowide', family: "'Audiowide'", kind: 'wide' },
  { id: 'syncopate', label: 'Syncopate', family: "'Syncopate'", kind: 'wide' },
  { id: 'tektur', label: 'Tektur', family: "'Tektur'", kind: 'wide' },
  { id: 'oxanium', label: 'Oxanium', family: "'Oxanium'", kind: 'sans' },
  { id: 'chakra-petch', label: 'Chakra Petch', family: "'Chakra Petch'", kind: 'sans' },
  { id: 'exo-2', label: 'Exo 2', family: "'Exo 2'", kind: 'sans' },
  { id: 'saira', label: 'Saira', family: "'Saira'", kind: 'sans' },
  { id: 'space-grotesk', label: 'Space Grotesk', family: "'Space Grotesk'", kind: 'sans' },
  { id: 'bai-jamjuree', label: 'Bai Jamjuree', family: "'Bai Jamjuree'", kind: 'sans' },
  { id: 'space-mono', label: 'Space Mono', family: "'Space Mono'", kind: 'mono' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', family: "'JetBrains Mono'", kind: 'mono' },
  { id: 'ibm-plex-mono', label: 'IBM Plex Mono', family: "'IBM Plex Mono'", kind: 'mono' },
  { id: 'kode-mono', label: 'Kode Mono', family: "'Kode Mono'", kind: 'mono' },
  { id: 'vt323', label: 'VT323 (pixel terminal)', family: "'VT323'", kind: 'mono' },
  { id: 'major-mono-display', label: 'Major Mono Display', family: "'Major Mono Display'", kind: 'mono' },
];

export const FONT_ROLES: { role: FontRole; label: string; hint: string }[] = [
  { role: 'display', label: 'Headings & menu', hint: 'Menu buttons, section and project titles, article headings' },
  { role: 'wide', label: 'Wide accents', hint: 'Window titles, top navigation, stickers, code names' },
  { role: 'mono', label: 'Body / terminal', hint: 'Window text, articles, the command line' },
];

export type HudFonts = Record<FontRole, string>;
export const DEFAULT_FONTS: HudFonts = { display: 'rajdhani', wide: 'michroma', mono: 'share-tech-mono' };
const FALLBACK: Record<FontRole, string> = {
  display: "'Segoe UI', sans-serif",
  wide: "'Rajdhani', sans-serif",
  mono: 'ui-monospace, monospace',
};

/** The CSS font-family stack for a role. */
export function fontStack(role: FontRole, id: string): string {
  const font = FONT_CATALOG.find(item => item.id === id) ?? FONT_CATALOG.find(item => item.id === DEFAULT_FONTS[role])!;
  return `${font.family}, ${FALLBACK[role]}`;
}

// ---------------------------------------------------------------- In Progress

export interface ProgressItem {
  id: string;
  title: string;
  type: string;
  stage: string;
  /** 0 to 100. */
  progress: number;
  /** YYYY-MM-DD or empty. */
  updated: string;
  note: string;
  /** Media references (/content/media/x, drive:id/x) and youtube:<id> entries. */
  media: string[];
}

// ---------------------------------------------------------------- globe

export interface HudGlobe {
  /** A 3D model media reference; empty keeps the built-in wireframe orb. */
  model: string;
  /** Turns per ~10 seconds; negative spins the other way, 0 stands still. */
  spin: number;
  /** Size of the globe in pixels. */
  size: number;
  /** Tilt in degrees. */
  tilt: number;
}
export const DEFAULT_GLOBE: HudGlobe = { model: '', spin: 0.6, size: 92, tilt: 14 };

// ---------------------------------------------------------------- the file

export interface HudContent {
  text: Partial<Record<TextKey, string>>;
  fonts: HudFonts;
  /** Folder names in the order the site lists them. */
  folders: string[];
  progress: ProgressItem[];
  globe: HudGlobe;
}

export const emptyHud = (): HudContent => ({ text: {}, fonts: { ...DEFAULT_FONTS }, folders: [], progress: [], globe: { ...DEFAULT_GLOBE } });

const MAX_TEXT = 6000;
const str = (value: unknown, max = 400) => (typeof value === 'string' ? value.slice(0, max) : '');
const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

export const FOLDER_NAME = /^[^/\\<>"|?*\u0000-\u001f]{1,40}$/;
export const cleanFolder = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 40);

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
/** A YouTube video id from a URL, a youtube: reference or a bare id. */
export function youtubeId(input: string): string | null {
  const text = input.trim();
  if (YOUTUBE_ID.test(text)) return text;
  const patterns = [
    /^youtube:([A-Za-z0-9_-]{11})$/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /youtube(?:-nocookie)?\.com\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/.*[?&]v=([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) return match[1];
  }
  return null;
}

/** A gallery entry is a media reference or youtube:<id>. */
export const isGalleryRef = (ref: string) => Boolean(parseMediaRef(ref)) || /^youtube:[A-Za-z0-9_-]{11}$/.test(ref);

export function parseProgressItem(value: unknown, index = 0): ProgressItem | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const id = /^[a-z0-9-]{1,60}$/.test(str(item.id)) ? str(item.id) : `item-${index + 1}`;
  const date = str(item.updated, 10);
  return {
    id,
    title: str(item.title, 120),
    type: str(item.type, 60),
    stage: str(item.stage, 60),
    progress: Math.round(clamp(item.progress, 0, 100, 0)),
    updated: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    note: str(item.note, MAX_TEXT),
    media: Array.isArray(item.media) ? item.media.filter((ref): ref is string => typeof ref === 'string' && isGalleryRef(ref)).slice(0, 200) : [],
  };
}

/** Read hud.json leniently: whatever is valid is kept, the rest falls back. */
export function parseHud(value: unknown): HudContent {
  const hud = emptyHud();
  if (!value || typeof value !== 'object') return hud;
  const data = value as Record<string, unknown>;

  if (data.text && typeof data.text === 'object') {
    for (const [key, text] of Object.entries(data.text as Record<string, unknown>)) {
      if (key in DEFAULT_TEXT && typeof text === 'string') hud.text[key as TextKey] = text.slice(0, MAX_TEXT);
    }
  }
  if (data.fonts && typeof data.fonts === 'object') {
    for (const role of ['display', 'wide', 'mono'] as const) {
      const id = (data.fonts as Record<string, unknown>)[role];
      if (typeof id === 'string' && FONT_CATALOG.some(font => font.id === id)) hud.fonts[role] = id;
    }
  }
  if (Array.isArray(data.folders)) {
    const seen = new Set<string>();
    for (const raw of data.folders) {
      const name = typeof raw === 'string' ? cleanFolder(raw) : '';
      if (name && FOLDER_NAME.test(name) && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); hud.folders.push(name); }
    }
  }
  if (Array.isArray(data.progress)) {
    const ids = new Set<string>();
    data.progress.forEach((raw, index) => {
      const item = parseProgressItem(raw, index);
      if (!item) return;
      while (ids.has(item.id)) item.id = `${item.id}-x`.slice(0, 60);
      ids.add(item.id);
      hud.progress.push(item);
    });
  }
  if (data.globe && typeof data.globe === 'object') {
    const globe = data.globe as Record<string, unknown>;
    const model = str(globe.model, 300);
    hud.globe = {
      model: parseMediaRef(model) ? model : '',
      spin: clamp(globe.spin, -3, 3, DEFAULT_GLOBE.spin),
      size: Math.round(clamp(globe.size, 48, 220, DEFAULT_GLOBE.size)),
      tilt: clamp(globe.tilt, -45, 45, DEFAULT_GLOBE.tilt),
    };
  }
  return hud;
}

/** Write only what differs from the defaults, so the file stays readable. */
export function serializeHud(hud: HudContent): string {
  const out: Record<string, unknown> = {};
  const text = Object.fromEntries(Object.entries(hud.text).filter(([key, value]) => value !== DEFAULT_TEXT[key as TextKey]));
  if (Object.keys(text).length) out.text = text;
  const fonts = Object.fromEntries(Object.entries(hud.fonts).filter(([role, id]) => id !== DEFAULT_FONTS[role as FontRole]));
  if (Object.keys(fonts).length) out.fonts = fonts;
  if (hud.folders.length) out.folders = hud.folders;
  if (hud.progress.length) out.progress = hud.progress;
  const globe = Object.fromEntries(Object.entries(hud.globe).filter(([key, value]) => value !== DEFAULT_GLOBE[key as keyof HudGlobe]));
  if (Object.keys(globe).length) out.globe = globe;
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** The text for a key, with {count}-style placeholders filled in. */
export function textOf(hud: Pick<HudContent, 'text'>, key: TextKey, vars: Record<string, string | number> = {}): string {
  const raw = hud.text[key] ?? DEFAULT_TEXT[key];
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export interface HudLink { label: string; url: string }
/** "Label | https://…" per line. Only https and mailto links are kept. */
export function parseLinks(text: string): HudLink[] {
  const links: HudLink[] = [];
  for (const line of text.split('\n')) {
    const [label = '', url = ''] = line.split('|').map(part => part.trim());
    const target = url || label;
    if (/^https:\/\/[^\s"'<>]+$/i.test(target) || /^mailto:[^\s"'<>]+$/i.test(target)) links.push({ label: url ? label : target.replace(/^https:\/\/(www\.)?/, ''), url: target });
  }
  return links;
}

export const isEmail = (value: string) => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value.trim());

// ---------------------------------------------------------------- folders

export interface FolderGroup<T> { folder: string | null; items: T[] }

/**
 * Group saves for display: each known folder in order (empty ones included),
 * then saves with no folder (or a folder the list does not know) at the root.
 */
export function groupByFolder<T extends { folder?: string }>(items: readonly T[], folders: readonly string[]): FolderGroup<T>[] {
  const known = new Map(folders.map(name => [name.toLowerCase(), name]));
  const groups: FolderGroup<T>[] = folders.map(folder => ({ folder, items: [] }));
  const root: T[] = [];
  for (const item of items) {
    const name = item.folder ? known.get(item.folder.toLowerCase()) : undefined;
    if (name) groups.find(group => group.folder === name)!.items.push(item);
    else root.push(item);
  }
  return [...groups, { folder: null, items: root }];
}

/** Saves in the order the site shows them (folder by folder, then the root). */
export function displayOrder<T extends { folder?: string }>(items: readonly T[], folders: readonly string[]): T[] {
  return groupByFolder(items, folders).flatMap(group => group.items);
}
