/**
 * Everything that touches the disk, the keychain or the local site server.
 * In the desktop app this is the Rust backend (src-tauri/src/lib.rs). Opened
 * in a plain browser (`npm run dev`) it is an in-memory copy of the site's
 * public/content, so the interface can be worked on without writing files.
 */
import { CONTENT_DIR } from './content';
import type { DriveItem } from './library';
import { MEDIA_EXTENSIONS } from './names';

export interface FileEntry { path: string; size: number; sha: string; absolute: string }
export interface WriteOp { path: string; text?: string; base64?: string; delete?: boolean }
export interface DriveStatus { configured: boolean; clientId: string | null; connected: boolean }
export interface DriveProgress { uploadId: string; sent: number; total: number }
/** Where an upload comes from: a path on disk, a file in the media folder, or a browser File. */
export type UploadSource = { path: string } | { relative: string } | { file: File };

export interface DriveBackend {
  status(): Promise<DriveStatus>;
  setClient(clientId: string, clientSecret: string): Promise<void>;
  /**
   * Opens the browser to sign in; resolves with the account email. `onUrl` gets the
   * sign-in link as soon as it exists, so it can be shown in case no browser opens.
   */
  connect(onUrl?: (url: string) => void): Promise<string>;
  disconnect(): Promise<void>;
  upload(root: string, source: UploadSource, name: string, uploadId: string): Promise<DriveItem>;
  list(): Promise<DriveItem[]>;
  info(id: string, apiKey?: string): Promise<DriveItem>;
  trash(id: string): Promise<void>;
  onProgress(handler: (progress: DriveProgress) => void): Promise<() => void>;
  /** Browser preview only: a local URL for a simulated Drive file. */
  localUrl?(id: string): string | null;
}

export interface Backend {
  readonly desktop: boolean;
  resolveSiteRoot(saved: string | null): Promise<string | null>;
  checkSiteRoot(root: string): Promise<boolean>;
  pickSiteRoot(): Promise<string | null>;
  listContent(root: string): Promise<FileEntry[]>;
  readText(root: string, path: string): Promise<string>;
  readBase64(root: string, path: string): Promise<string>;
  writeFiles(root: string, ops: readonly WriteOp[]): Promise<void>;
  /** Copy a file from disk (desktop drag-and-drop or picker) into the media folder. */
  importMedia(root: string, source: string, name: string): Promise<void>;
  /** Browser fallback for dropped File objects. */
  importFile(root: string, file: File, name: string): Promise<void>;
  pickMediaFiles(): Promise<string[] | null>;
  /** Sizes of files on disk (desktop only). */
  statFiles(paths: readonly string[]): Promise<{ path: string; size: number }[]>;
  drive: DriveBackend;
  fileUrl(entry: FileEntry): string;
  tokenGet(): Promise<string | null>;
  tokenSet(token: string): Promise<void>;
  tokenClear(): Promise<void>;
  legacyToken(): Promise<string | null>;
  previewStart(root: string): Promise<string>;
  previewStop(): Promise<void>;
  previewRunning(): Promise<boolean>;
  openUrl(url: string): Promise<void>;
}

// ------------------------------------------------------------------ helpers

export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(header.length + bytes.length);
  all.set(header);
  all.set(bytes, header.length);
  const digest = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const textToBase64 = (text: string) => bytesToBase64(new TextEncoder().encode(text));
export const base64ToText = (base64: string) => new TextDecoder().decode(base64ToBytes(base64));

// ------------------------------------------------------------------ desktop

function desktopBackend(): Backend {
  const core = import('@tauri-apps/api/core');
  const call = async <T>(command: string, args?: Record<string, unknown>) => (await core).invoke<T>(command, args);
  return {
    desktop: true,
    resolveSiteRoot: saved => call<string | null>('resolve_site_root', { saved }),
    checkSiteRoot: root => call<boolean>('check_site_root', { root }),
    async pickSiteRoot() {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const picked = await open({ directory: true, multiple: false, title: 'Select the portfolio site folder (boinkfolio-main)' });
      return typeof picked === 'string' ? picked : null;
    },
    listContent: root => call<FileEntry[]>('list_content', { root }),
    readText: (root, path) => call<string>('read_text', { root, path }),
    readBase64: (root, path) => call<string>('read_base64', { root, path }),
    writeFiles: async (root, files) => { await call('write_files', { root, files }); },
    importMedia: async (root, source, name) => { await call('import_media', { root, source, name }); },
    async importFile(root, file, name) {
      const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()));
      await call('write_files', { root, files: [{ path: `${CONTENT_DIR}/media/${name}`, base64 }] });
    },
    async pickMediaFiles() {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const picked = await open({
        multiple: true,
        title: 'Add images, videos or 3D models',
        filters: [{ name: 'Images, video, audio and 3D models', extensions: [...MEDIA_EXTENSIONS] }],
      });
      if (!picked) return null;
      return Array.isArray(picked) ? picked : [picked];
    },
    statFiles: paths => call<{ path: string; size: number }[]>('stat_files', { paths }),
    drive: {
      async status() {
        const raw = await call<{ configured: boolean; client_id: string | null; connected: boolean }>('drive_status');
        return { configured: raw.configured, clientId: raw.client_id, connected: raw.connected };
      },
      setClient: (clientId, clientSecret) => call('drive_set_client', { clientId, clientSecret }),
      async connect(onUrl) {
        const { listen } = await import('@tauri-apps/api/event');
        const stop = await listen<string>('drive-auth-url', event => onUrl?.(event.payload));
        try { return await call<string>('drive_connect'); } finally { stop(); }
      },
      disconnect: () => call('drive_disconnect'),
      async upload(root, source, name, uploadId) {
        if ('file' in source) {
          // Only browser drops give File objects; the desktop app always has a path.
          throw new Error('Drop files onto the window (not into a field) to upload them.');
        }
        return call<DriveItem>('drive_upload', { root, source: 'path' in source ? source.path : null, relative: 'relative' in source ? source.relative : null, name, uploadId });
      },
      list: () => call<DriveItem[]>('drive_list'),
      info: (id, apiKey) => call<DriveItem>('drive_file_info', { id, apiKey: apiKey ?? null }),
      trash: id => call('drive_trash', { id }),
      async onProgress(handler) {
        const { listen } = await import('@tauri-apps/api/event');
        return listen<DriveProgress>('drive-progress', event => handler(event.payload));
      },
    },
    fileUrl: entry => {
      // convertFileSrc is synchronous; core is already loaded by the time anything renders.
      return `${resolvedCore?.convertFileSrc(entry.absolute) ?? ''}?v=${entry.sha.slice(0, 8)}`;
    },
    tokenGet: () => call<string | null>('token_get'),
    tokenSet: async token => { await call('token_set', { token }); },
    tokenClear: async () => { await call('token_clear'); },
    legacyToken: () => call<string | null>('legacy_token'),
    previewStart: root => call<string>('site_preview_start', { root }),
    previewStop: async () => { await call('site_preview_stop'); },
    previewRunning: () => call<boolean>('site_preview_running'),
    async openUrl(url) {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(url);
    },
  };
}

let resolvedCore: typeof import('@tauri-apps/api/core') | null = null;

// ------------------------------------------------------------------ browser (in-memory)

const seedText = import.meta.glob('../../../public/content/**/*.{md,json}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const seedUrls = import.meta.glob('../../../public/content/**/*.{png,jpg,jpeg,gif,webp,avif,svg,mp4,webm,glb,gltf,obj,fbx,stl}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function memoryBackend(): Backend {
  const files = new Map<string, { bytes: Uint8Array; url?: string }>();
  const ready = (async () => {
    const toRepo = (key: string) => `public/${key.split('/public/')[1]}`;
    for (const [key, text] of Object.entries(seedText)) files.set(toRepo(key), { bytes: new TextEncoder().encode(text) });
    for (const [key, url] of Object.entries(seedUrls)) {
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
      files.set(toRepo(key), { bytes, url });
    }
  })();
  const urls = new Map<string, string>();
  return {
    desktop: false,
    resolveSiteRoot: async () => 'browser-preview',
    checkSiteRoot: async () => true,
    pickSiteRoot: async () => 'browser-preview',
    async listContent() {
      await ready;
      const out: FileEntry[] = [];
      for (const [path, file] of files) out.push({ path, size: file.bytes.length, sha: await gitBlobSha(file.bytes), absolute: path });
      return out.sort((a, b) => a.path.localeCompare(b.path));
    },
    async readText(_root, path) {
      await ready;
      const file = files.get(path);
      if (!file) throw new Error(`${path} not found`);
      return new TextDecoder().decode(file.bytes);
    },
    async readBase64(_root, path) {
      await ready;
      const file = files.get(path);
      if (!file) throw new Error(`${path} not found`);
      return bytesToBase64(file.bytes);
    },
    async writeFiles(_root, ops) {
      await ready;
      for (const op of ops) {
        if (op.delete) { files.delete(op.path); continue; }
        const bytes = op.text !== undefined ? new TextEncoder().encode(op.text) : base64ToBytes(op.base64 ?? '');
        files.set(op.path, { bytes });
        urls.delete(op.path);
      }
    },
    async importMedia() { throw new Error('Only the desktop app can read files by path.'); },
    async importFile(_root, file, name) {
      await ready;
      const path = `${CONTENT_DIR}/media/${name}`;
      files.set(path, { bytes: new Uint8Array(await file.arrayBuffer()), url: URL.createObjectURL(file) });
    },
    pickMediaFiles: async () => null,
    statFiles: async () => [],
    drive: memoryDrive(files),
    fileUrl(entry) {
      const file = files.get(entry.path);
      if (file?.url) return file.url;
      let url = urls.get(entry.path);
      if (!url && file) {
        url = URL.createObjectURL(new Blob([file.bytes.slice().buffer]));
        urls.set(entry.path, url);
      }
      return url ?? '';
    },
    tokenGet: async () => sessionStorage.getItem('studio-token'),
    tokenSet: async token => sessionStorage.setItem('studio-token', token.trim()),
    tokenClear: async () => sessionStorage.removeItem('studio-token'),
    legacyToken: async () => null,
    previewStart: async () => { throw new Error('Local site preview needs the desktop app.'); },
    previewStop: async () => {},
    previewRunning: async () => false,
    openUrl: async url => { window.open(url, '_blank', 'noopener'); },
  };
}

/**
 * A pretend Drive for the browser preview, so uploads, linking and moving can be
 * tried without a Google account. Files live in memory until the tab closes.
 */
function memoryDrive(files: Map<string, { bytes: Uint8Array; url?: string }>): DriveBackend {
  // The preview pretends an OAuth client is already saved, so Connect works straight away.
  const state = { configured: true, clientId: 'simulated.apps.googleusercontent.com' as string | null, connected: false };
  const stored = new Map<string, { item: DriveItem; url: string }>();
  const listeners = new Set<(progress: DriveProgress) => void>();
  const fakeId = () => `sim${crypto.randomUUID().replace(/-/g, '')}`.slice(0, 28);
  return {
    status: async () => ({ ...state }),
    async setClient(clientId) { state.configured = true; state.clientId = clientId; state.connected = false; },
    async connect() {
      if (!state.configured) throw new Error('Add your Google OAuth client first.');
      state.connected = true;
      return 'preview@example.com';
    },
    async disconnect() { state.connected = false; },
    async upload(_root, source, name, uploadId) {
      if (!state.connected) throw new Error('Google Drive is not connected.');
      let blob: Blob;
      if ('file' in source) blob = source.file;
      else if ('relative' in source) {
        const file = files.get(source.relative);
        if (!file) throw new Error(`${source.relative} not found`);
        blob = new Blob([file.bytes.slice().buffer]);
      } else throw new Error('The browser preview cannot read files by path.');
      const total = blob.size || 1;
      for (let step = 1; step <= 5; step += 1) {
        await new Promise(resolve => setTimeout(resolve, 120));
        listeners.forEach(listener => listener({ uploadId, sent: Math.round(total * step / 5), total }));
      }
      const item: DriveItem = { id: fakeId(), name, size: blob.size, createdTime: new Date().toISOString() };
      stored.set(item.id, { item, url: URL.createObjectURL(blob) });
      return item;
    },
    list: async () => [...stored.values()].map(entry => entry.item),
    async info(id) {
      const found = stored.get(id);
      if (found) return found.item;
      throw new Error('The browser preview can only link files uploaded in this session.');
    },
    async trash(id) { stored.delete(id); },
    async onProgress(handler) { listeners.add(handler); return () => listeners.delete(handler); },
    localUrl: id => stored.get(id)?.url ?? null,
  };
}

export const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function createBackend(): Promise<Backend> {
  if (isDesktop()) {
    resolvedCore = await import('@tauri-apps/api/core');
    return desktopBackend();
  }
  return memoryBackend();
}
