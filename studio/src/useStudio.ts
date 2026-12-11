import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { virtualSizeKB } from './lib/article';
import { base64ToText, createBackend, gitBlobSha, type Backend, type DriveStatus, type FileEntry, type UploadSource, type WriteOp } from './lib/backend';
import {
  articlePath, contentFileFor, GITHUB_FILE_LIMIT, HUD_PATH, LIBRARY_PATH, LOCAL_WARN_BYTES, MEDIA_DIR, modelRefOf, modelUrlFor, newSave,
  parseRegistry, postPath, REGISTRY_PATH, serializeRegistry, SITE_CONFIG_PATH, type ProjectSaveFile,
} from './lib/content';
import { GitHub, GitHubError } from './lib/github';
import { libraryItems, mergeDrive, parseLibrary, replaceRef, safeDriveName, serializeLibrary, type DriveItem, type LibraryItem } from './lib/library';
import { formatBytes, MEDIA_EXTENSIONS, refName, safeMediaName, uniqueSlug } from './lib/names';
import { driveIdFromInput, driveRef, driveUrl, localRef, parseMediaRef, parseSiteConfig, type SiteConfig } from '../../src/content/media';
import { refsIn } from './lib/blocks';
import { emptyHud, parseHud, serializeHud, type HudContent } from '../../src/content/hud';
import { addFolder, moveFolder, moveSaveTo, removeFolder, renameFolder } from './lib/folders';
import { acceptLocal, acceptRemote, compare, INCOMING, OUTGOING, seedBase, type Change, type ShaMap } from './lib/sync';

export type TabId = `save:${string}` | 'site' | 'media' | 'changes';
export interface Notice { kind: 'info' | 'ok' | 'error'; text: string; link?: { label: string; url: string } }
export interface Remote { head: string; tree: string; files: ShaMap; checkedAt: number }
export interface Account { login: string; canPush: boolean }
export interface Deploy { sha: string; state: 'waiting' | 'running' | 'live' | 'failed'; url?: string }
export type SaveStatus = 'new' | 'edited' | 'incoming' | 'conflict' | null;
export type StoragePlace = 'drive' | 'local';
export interface Upload { id: string; name: string; sent: number; total: number; state: 'uploading' | 'done' | 'error'; error?: string }
export interface DriveInfo extends DriveStatus { email: string | null }

const SAVE_DELAY = 600;
const baseKey = (root: string) => `studio-base:${root}`;
const fail = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function shaOfText(text: string) {
  return gitBlobSha(new TextEncoder().encode(text));
}

export function useStudio() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [root, setRoot] = useState<string | null>(null);
  const [needsRoot, setNeedsRoot] = useState(false);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [registry, setRegistryState] = useState<ProjectSaveFile[]>([]);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [articles, setArticles] = useState<Record<string, string>>({});
  const [autoSize, setAutoSize] = useState<Record<string, boolean>>({});
  const [tabs, setTabs] = useState<TabId[]>([]);
  const [active, setActive] = useState<TabId | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [remoteRegistry, setRemoteRegistry] = useState<ProjectSaveFile[] | null>(null);
  const [base, setBaseState] = useState<Record<string, string> | null>(null);
  const [deploy, setDeploy] = useState<Deploy | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The Google sign-in link while Studio waits for it, in case no browser window appears. */
  const [driveAuthUrl, setDriveAuthUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [siteConfig, setSiteConfigState] = useState<SiteConfig>({});
  const [hud, setHudState] = useState<HudContent>(emptyHud);
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const [driveItems, setDriveItemsState] = useState<DriveItem[]>([]);
  const [drive, setDrive] = useState<DriveInfo>({ configured: false, clientId: null, connected: false, email: null });
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [storage, setStorageState] = useState<StoragePlace>(() => (localStorage.getItem('studio-storage') === 'local' ? 'local' : 'drive'));
  const driveItemsRef = useRef(driveItems);
  driveItemsRef.current = driveItems;

  const pending = useRef(new Map<string, WriteOp>());
  const timer = useRef<number | undefined>(undefined);
  const registryRef = useRef(registry);
  registryRef.current = registry;
  const articlesRef = useRef(articles);
  articlesRef.current = articles;

  const say = useCallback((kind: Notice['kind'], text: string, link?: Notice['link']) => setNotice({ kind, text, link }), []);

  // ------------------------------------------------------------ disk

  const rescan = useCallback(async (b = backend, r = root) => {
    if (!b || !r) return [] as FileEntry[];
    const list = await b.listContent(r);
    setEntries(list);
    return list;
  }, [backend, root]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (!backend || !root || !pending.current.size) return;
    const ops = [...pending.current.values()];
    pending.current.clear();
    setSaving(true);
    try {
      await backend.writeFiles(root, ops);
      // Update shas locally instead of re-hashing the whole folder.
      const updates = await Promise.all(ops.map(async op => ({
        op, sha: op.delete ? '' : op.text !== undefined ? await shaOfText(op.text) : '',
      })));
      setEntries(current => {
        const map = new Map(current.map(entry => [entry.path, entry]));
        let needsScan = false;
        for (const { op, sha } of updates) {
          if (op.delete) { map.delete(op.path); continue; }
          if (!sha) { needsScan = true; continue; }
          const size = new TextEncoder().encode(op.text ?? '').length;
          const old = map.get(op.path);
          map.set(op.path, { path: op.path, size, sha, absolute: old?.absolute ?? op.path });
          if (!old) needsScan = true;
        }
        if (needsScan) void rescan();
        return [...map.values()].sort((a, b) => a.path.localeCompare(b.path));
      });
    } catch (error) {
      for (const op of ops) if (!pending.current.has(op.path)) pending.current.set(op.path, op);
      say('error', `Could not save to disk: ${fail(error)}`);
    } finally {
      setSaving(false);
    }
  }, [backend, root, rescan, say]);

  const queue = useCallback((op: WriteOp) => {
    pending.current.set(op.path, op);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
  }, [flush]);

  const setRegistry = useCallback((next: ProjectSaveFile[]) => {
    registryRef.current = next;
    setRegistryState(next);
    queue({ path: REGISTRY_PATH, text: serializeRegistry(next) });
  }, [queue]);

  /** Re-read projects.json and every article from disk. */
  const reload = useCallback(async (b = backend, r = root) => {
    if (!b || !r) return;
    const list = await rescan(b, r);
    const has = new Set(list.map(entry => entry.path));
    let saves: ProjectSaveFile[] = [];
    try {
      saves = has.has(REGISTRY_PATH) ? parseRegistry(await b.readText(r, REGISTRY_PATH)) : [];
      setRegistryError(null);
    } catch (error) {
      setRegistryError(fail(error));
    }
    const config = has.has(SITE_CONFIG_PATH) ? await b.readText(r, SITE_CONFIG_PATH).then(text => parseSiteConfig(JSON.parse(text)), () => ({})) : {};
    setSiteConfigState(config);
    const hudData = has.has(HUD_PATH) ? await b.readText(r, HUD_PATH).then(text => parseHud(JSON.parse(text)), () => emptyHud()) : emptyHud();
    hudRef.current = hudData;
    setHudState(hudData);
    const library = has.has(LIBRARY_PATH) ? await b.readText(r, LIBRARY_PATH).then(parseLibrary, () => []) : [];
    driveItemsRef.current = library;
    setDriveItemsState(library);
    const texts: Record<string, string> = {};
    await Promise.all(saves.map(async save => {
      const path = articlePath(save);
      texts[save.id] = path && has.has(path) ? await b.readText(r, path).catch(() => '') : '';
    }));
    registryRef.current = saves;
    setRegistryState(saves);
    setArticles(texts);
    setAutoSize(Object.fromEntries(saves.map(save => [save.id, save.sizeKB === virtualSizeKB(texts[save.id] ?? '')])));
    setTabs(current => current.filter(tab => !tab.startsWith('save:') || saves.some(save => `save:${save.id}` === tab)));
  }, [backend, root, rescan]);

  // ------------------------------------------------------------ startup

  useEffect(() => {
    void (async () => {
      const b = await createBackend();
      setBackend(b);
      const found = await b.resolveSiteRoot(localStorage.getItem('studio-root'));
      if (!found) { setNeedsRoot(true); return; }
      localStorage.setItem('studio-root', found);
      setRoot(found);
      const stored = localStorage.getItem(baseKey(found));
      setBaseState(stored ? JSON.parse(stored) as Record<string, string> : null);
      await reload(b, found);
      const saved = await b.tokenGet().catch(() => null);
      setToken(saved);
      setActive('site');
      setTabs(['site', 'changes']);
    })().catch(error => say('error', fail(error)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chooseRoot = useCallback(async () => {
    if (!backend) return;
    const picked = await backend.pickSiteRoot();
    if (!picked) return;
    if (!await backend.checkSiteRoot(picked)) {
      say('error', 'That folder is not the portfolio site. Pick the folder that holds package.json and public/content.');
      return;
    }
    await flush();
    localStorage.setItem('studio-root', picked);
    setRoot(picked);
    setNeedsRoot(false);
    const stored = localStorage.getItem(baseKey(picked));
    setBaseState(stored ? JSON.parse(stored) as Record<string, string> : null);
    setRemote(null);
    await reload(backend, picked);
    setTabs(['site', 'changes']);
    setActive('site');
  }, [backend, flush, reload, say]);

  const setBase = useCallback((next: Record<string, string>) => {
    setBaseState(next);
    if (root) localStorage.setItem(baseKey(root), JSON.stringify(next));
  }, [root]);

  // ------------------------------------------------------------ GitHub

  const github = useMemo(() => (token ? new GitHub(token) : null), [token]);

  const refreshRemote = useCallback(async (quiet = false) => {
    if (!github) return null;
    try {
      const snap = await github.snapshot();
      const next: Remote = { ...snap, checkedAt: Date.now() };
      setRemote(next);
      const sha = snap.files[REGISTRY_PATH];
      if (sha) {
        try { setRemoteRegistry(parseRegistry(base64ToText(await github.blob(sha)))); } catch { setRemoteRegistry(null); }
      } else setRemoteRegistry([]);
      return next;
    } catch (error) {
      if (!quiet) say('error', fail(error));
      return null;
    }
  }, [github, say]);

  useEffect(() => {
    if (!github) { setAccount(null); setRemote(null); return; }
    void (async () => {
      try { setAccount(await github.check()); } catch (error) { say('error', fail(error)); return; }
      await refreshRemote();
    })();
  }, [github, refreshRemote, say]);

  // Check GitHub again when the window comes back into focus (at most once a minute).
  useEffect(() => {
    const onFocus = () => {
      if (remote && Date.now() - remote.checkedAt > 60_000 && !busy) void refreshRemote(true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [remote, busy, refreshRemote]);

  const localMap = useMemo<ShaMap>(() => Object.fromEntries(entries.map(entry => [entry.path, entry.sha])), [entries]);

  // First time this folder meets GitHub: remember what already matches.
  useEffect(() => {
    if (remote && root && base === null) setBase(seedBase(localMap, remote.files));
  }, [remote, root, base, localMap, setBase]);

  const changes = useMemo<Change[]>(
    () => (remote && base ? compare(localMap, remote.files, base) : []),
    [localMap, remote, base],
  );

  const saveToken = useCallback(async (value: string) => {
    if (!backend) return;
    const trimmed = value.trim();
    if (!trimmed) { say('error', 'Paste a token first.'); return; }
    try {
      const check = await new GitHub(trimmed).check();
      await backend.tokenSet(trimmed);
      setToken(trimmed);
      say('ok', check.canPush
        ? `Connected to GitHub as ${check.login}. The token is stored in Windows Credential Manager.`
        : `Connected as ${check.login}, but this token cannot publish to boinktm/boinkfolio. Give it Contents: Read and write.`);
    } catch (error) {
      say('error', fail(error));
    }
  }, [backend, say]);

  const forgetToken = useCallback(async () => {
    if (!backend) return;
    await backend.tokenClear();
    setToken(null);
    say('info', 'Signed out of GitHub on this computer.');
  }, [backend, say]);

  // ------------------------------------------------------------ deploy status

  useEffect(() => {
    if (!github || !deploy || deploy.state === 'live' || deploy.state === 'failed') return;
    const started = Date.now();
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        const run = await github.deployRun(deploy.sha);
        if (run) {
          const state: Deploy['state'] = run.status !== 'completed' ? 'running' : run.conclusion === 'success' ? 'live' : 'failed';
          setDeploy(current => (current?.sha === deploy.sha ? { ...current, state, url: run.url } : current));
          if (state === 'live' || state === 'failed') return;
        }
      } catch { /* Actions may be hidden from this token; keep the last state. */ }
      if (Date.now() - started < 8 * 60_000) window.setTimeout(() => void tick(), 8000);
    };
    const first = window.setTimeout(() => void tick(), 4000);
    return () => { stopped = true; window.clearTimeout(first); };
  }, [github, deploy?.sha]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ publish / get latest

  const applyRemote = useCallback(async (paths: readonly string[], snap: Remote) => {
    if (!backend || !root || !github) return;
    const ops: WriteOp[] = [];
    for (const path of paths) {
      const sha = snap.files[path];
      ops.push(sha ? { path, base64: await github.blob(sha) } : { path, delete: true });
    }
    if (ops.length) await backend.writeFiles(root, ops);
  }, [backend, root, github]);

  const getLatest = useCallback(async () => {
    if (!github || !root) return;
    setBusy('Getting the latest from GitHub…');
    try {
      await flush();
      const local = Object.fromEntries((await rescan()).map(entry => [entry.path, entry.sha]));
      const snap = await refreshRemote();
      if (!snap) return;
      const currentBase = base ?? seedBase(local, snap.files);
      const incoming = compare(local, snap.files, currentBase).filter(change => INCOMING.includes(change.kind)).map(change => change.path);
      if (!incoming.length) { say('ok', 'Already up to date with GitHub.'); return; }
      await applyRemote(incoming, snap);
      setBase(acceptRemote(currentBase, snap.files, incoming));
      await reload();
      say('ok', `Brought in ${incoming.length} file${incoming.length === 1 ? '' : 's'} from GitHub.`);
    } catch (error) {
      say('error', fail(error));
    } finally { setBusy(null); }
  }, [github, root, flush, rescan, refreshRemote, base, applyRemote, setBase, reload, say]);

  const resolveConflict = useCallback(async (path: string, keep: 'mine' | 'theirs') => {
    if (!remote || !base) return;
    try {
      if (keep === 'theirs') {
        await applyRemote([path], remote);
        setBase(acceptRemote(base, remote.files, [path]));
        await reload();
      } else {
        setBase(acceptRemote(base, remote.files, [path]));
      }
    } catch (error) { say('error', fail(error)); }
  }, [remote, base, applyRemote, setBase, reload, say]);

  /** Put a file back the way GitHub has it. */
  const discard = useCallback(async (path: string) => {
    if (!remote || !base || !backend || !root) return;
    try {
      await flush();
      await applyRemote([path], remote);
      setBase(acceptRemote(base, remote.files, [path]));
      await reload();
    } catch (error) { say('error', fail(error)); }
  }, [remote, base, backend, root, flush, applyRemote, setBase, reload, say]);

  const publish = useCallback(async (message: string) => {
    if (!github || !backend || !root) return;
    setBusy('Publishing…');
    try {
      await flush();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const list = await rescan();
        const local = Object.fromEntries(list.map(entry => [entry.path, entry.sha]));
        const snap = await refreshRemote();
        if (!snap) return;
        const currentBase = base ?? seedBase(local, snap.files);
        const all = compare(local, snap.files, currentBase);
        if (all.some(change => change.kind === 'conflict')) {
          setActive('changes'); setTabs(current => (current.includes('changes') ? current : [...current, 'changes']));
          say('error', 'Some files changed both here and on GitHub. Pick which version to keep in Changes, then publish.');
          return;
        }
        const outgoing = all.filter(change => OUTGOING.includes(change.kind));
        if (!outgoing.length) { say('info', 'Nothing to publish. Everything here is already on GitHub.'); return; }
        const tooBig = outgoing.filter(change => change.kind !== 'deleted' && (list.find(entry => entry.path === change.path)?.size ?? 0) >= GITHUB_FILE_LIMIT);
        if (tooBig.length) {
          setActive('media'); setTabs(current => (current.includes('media') ? current : [...current, 'media']));
          say('error', `GitHub refuses files over 100 MB: ${tooBig.map(change => change.path.split('/').pop()).join(', ')}. Use “Move to Drive” in the Media library, then publish.`);
          return;
        }
        const upload: Record<string, string> = {};
        for (const change of outgoing) if (change.kind !== 'deleted') upload[change.path] = await backend.readBase64(root, change.path);
        const remove = outgoing.filter(change => change.kind === 'deleted').map(change => change.path);
        try {
          const sha = await github.commit({ parent: snap.head, parentTree: snap.tree, message: message.trim() || 'Update portfolio content', upload, remove });
          const paths = outgoing.map(change => change.path);
          setBase(acceptLocal(currentBase, local, paths));
          setRemote({ ...snap, head: sha, files: acceptLocal(snap.files, local, paths), checkedAt: Date.now() });
          void refreshRemote(true);
          setDeploy({ sha, state: 'waiting' });
          say('ok', `Published ${paths.length} file${paths.length === 1 ? '' : 's'}. The live site updates in about a minute.`);
          return;
        } catch (error) {
          if (error instanceof GitHubError && (error.status === 409 || error.status === 422) && attempt === 0) continue;
          throw error;
        }
      }
    } catch (error) {
      say('error', fail(error));
    } finally { setBusy(null); }
  }, [github, backend, root, flush, rescan, refreshRemote, base, setBase, say]);

  // ------------------------------------------------------------ saves

  const openTab = useCallback((tab: TabId) => {
    setTabs(current => (current.includes(tab) ? current : [...current, tab]));
    setActive(tab);
  }, []);

  const closeTab = useCallback((tab: TabId) => {
    setTabs(current => {
      const index = current.indexOf(tab);
      const next = current.filter(item => item !== tab);
      setActive(was => (was === tab ? next[Math.min(index, next.length - 1)] ?? null : was));
      return next;
    });
  }, []);

  const createSave = useCallback((title: string) => {
    const list = registryRef.current;
    const slug = uniqueSlug(title, [...list.map(save => save.slug), ...list.map(save => save.id)]);
    const save = newSave(title.trim(), slug);
    const markdown = '';
    setArticles(current => ({ ...current, [save.id]: markdown }));
    setAutoSize(current => ({ ...current, [save.id]: true }));
    setRegistry([{ ...save, sizeKB: virtualSizeKB(markdown) }, ...list]);
    queue({ path: postPath(slug), text: markdown });
    openTab(`save:${save.id}`);
  }, [setRegistry, queue, openTab]);

  const updateSave = useCallback((id: string, patch: Partial<ProjectSaveFile>) => {
    setRegistry(registryRef.current.map(save => (save.id === id ? { ...save, ...patch } : save)));
  }, [setRegistry]);

  const updateArticle = useCallback((id: string, markdown: string) => {
    setArticles(current => ({ ...current, [id]: markdown }));
    const save = registryRef.current.find(item => item.id === id);
    if (!save) return;
    const contentFile = save.contentFile || contentFileFor(save.slug);
    const path = articlePath({ contentFile });
    if (path) queue({ path, text: markdown });
    const patch: Partial<ProjectSaveFile> = {};
    if (contentFile !== save.contentFile) patch.contentFile = contentFile;
    if (autoSize[id]) {
      const size = virtualSizeKB(markdown);
      if (size !== save.sizeKB) patch.sizeKB = size;
    }
    if (Object.keys(patch).length) updateSave(id, patch);
  }, [queue, autoSize, updateSave]);

  const setAuto = useCallback((id: string, on: boolean) => {
    setAutoSize(current => ({ ...current, [id]: on }));
    if (on) updateSave(id, { sizeKB: virtualSizeKB(articlesRef.current[id] ?? '') });
  }, [updateSave]);

  const renameSlug = useCallback((id: string, wanted: string) => {
    const list = registryRef.current;
    const save = list.find(item => item.id === id);
    if (!save) return;
    const slug = uniqueSlug(wanted, list.filter(item => item.id !== id).flatMap(item => [item.slug, item.id]));
    if (slug === save.slug) return;
    const oldPath = articlePath(save);
    const markdown = articlesRef.current[id] ?? '';
    queue({ path: postPath(slug), text: markdown });
    if (oldPath && oldPath !== postPath(slug)) queue({ path: oldPath, delete: true });
    updateSave(id, { slug, contentFile: contentFileFor(slug) });
  }, [queue, updateSave]);

  const deleteSave = useCallback((id: string) => {
    const save = registryRef.current.find(item => item.id === id);
    if (!save) return;
    const path = articlePath(save);
    if (path && entries.some(entry => entry.path === path)) queue({ path, delete: true });
    setRegistry(registryRef.current.filter(item => item.id !== id));
    closeTab(`save:${id}`);
    say('info', `Deleted “${save.title}” here. Publish to remove it from the live site.`);
  }, [entries, queue, setRegistry, closeTab, say]);

  const moveSave = useCallback((id: string, offset: number) => {
    const list = registryRef.current;
    const from = list.findIndex(item => item.id === id);
    const to = from + offset;
    if (from === -1 || to < 0 || to >= list.length) return;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setRegistry(next);
  }, [setRegistry]);

  // ------------------------------------------------------------ site wording, fonts, folders, In Progress, globe

  /** Change hud.json. Takes the new value or a function of the current one. */
  const setHud = useCallback((next: HudContent | ((current: HudContent) => HudContent)) => {
    const value = typeof next === 'function' ? next(hudRef.current) : next;
    hudRef.current = value;
    setHudState(value);
    queue({ path: HUD_PATH, text: serializeHud(value) });
  }, [queue]);

  const createFolder = useCallback((wanted: string) => {
    const result = addFolder(hudRef.current.folders, wanted);
    if (result.name && result.folders.length !== hudRef.current.folders.length) setHud(current => ({ ...current, folders: result.folders }));
    return result.name;
  }, [setHud]);

  const renameFolderTo = useCallback((from: string, wanted: string) => {
    const result = renameFolder(registryRef.current, hudRef.current.folders, from, wanted);
    if (!result) { say('error', 'That folder name is empty or already used.'); return false; }
    setHud(current => ({ ...current, folders: result.folders }));
    if (result.list.some((save, index) => save !== registryRef.current[index])) setRegistry(result.list);
    return true;
  }, [setHud, setRegistry, say]);

  const deleteFolder = useCallback((name: string) => {
    const result = removeFolder(registryRef.current, hudRef.current.folders, name);
    setHud(current => ({ ...current, folders: result.folders }));
    if (result.list.some((save, index) => save !== registryRef.current[index])) setRegistry(result.list);
  }, [setHud, setRegistry]);

  const shiftFolder = useCallback((name: string, offset: number) => {
    setHud(current => ({ ...current, folders: moveFolder(current.folders, name, offset) }));
  }, [setHud]);

  /** Put a save into a folder (null: the top level) at a position among that folder's saves. */
  const placeSave = useCallback((id: string, folder: string | null, index: number) => {
    const next = moveSaveTo(registryRef.current, hudRef.current.folders, id, folder, index);
    if (next.some((save, i) => save !== registryRef.current[i])) setRegistry(next);
  }, [setRegistry]);

  // ------------------------------------------------------------ site config and Drive

  const setSiteConfig = useCallback((patch: Partial<SiteConfig>) => {
    setSiteConfigState(current => {
      const next = { ...current, ...patch };
      if (!next.driveApiKey) delete next.driveApiKey;
      queue({ path: SITE_CONFIG_PATH, text: `${JSON.stringify(next, null, 2)}\n` });
      return next;
    });
  }, [queue]);

  const setDriveItems = useCallback((next: DriveItem[]) => {
    driveItemsRef.current = next;
    setDriveItemsState(next);
    queue({ path: LIBRARY_PATH, text: serializeLibrary(next) });
  }, [queue]);

  const setStorage = useCallback((place: StoragePlace) => {
    setStorageState(place);
    localStorage.setItem('studio-storage', place);
  }, []);

  const refreshDrive = useCallback(async (b = backend) => {
    if (!b) return;
    try {
      const status = await b.drive.status();
      setDrive(current => ({ ...status, email: status.connected ? current.email : null }));
    } catch (error) { say('error', fail(error)); }
  }, [backend, say]);

  useEffect(() => { if (backend) void refreshDrive(backend); }, [backend, refreshDrive]);

  useEffect(() => {
    if (!backend) return;
    let stop: (() => void) | undefined;
    void backend.drive.onProgress(progress => {
      setUploads(current => current.map(upload => (upload.id === progress.uploadId ? { ...upload, sent: progress.sent, total: progress.total } : upload)));
    }).then(unlisten => { stop = unlisten; });
    return () => stop?.();
  }, [backend]);

  const setDriveClient = useCallback(async (clientId: string, clientSecret: string) => {
    if (!backend) return false;
    try {
      await backend.drive.setClient(clientId, clientSecret);
      await refreshDrive();
      say('ok', 'Google OAuth client saved in Windows Credential Manager. Now click Connect Google Drive.');
      return true;
    } catch (error) { say('error', fail(error)); return false; }
  }, [backend, refreshDrive, say]);

  const connectDrive = useCallback(async () => {
    if (!backend) return;
    setBusy('Waiting for Google sign-in in your browser…');
    try {
      const email = await backend.drive.connect(setDriveAuthUrl);
      setDrive(current => ({ ...current, connected: true, email }));
      setStorage('drive');
      say('ok', `Google Drive connected as ${email}. New media now uploads to the “Boinkfolio Media” folder.`);
    } catch (error) { say('error', fail(error)); } finally { setBusy(null); setDriveAuthUrl(null); }
  }, [backend, say, setStorage]);

  const disconnectDrive = useCallback(async () => {
    if (!backend) return;
    try {
      await backend.drive.disconnect();
      setDrive(current => ({ ...current, connected: false, email: null }));
      say('info', 'Google Drive disconnected on this computer. Files already on Drive stay online.');
    } catch (error) { say('error', fail(error)); }
  }, [backend, say]);

  /** Add files from the app's Drive folder that the library does not list yet. */
  const syncDrive = useCallback(async () => {
    if (!backend || !drive.connected) return;
    setBusy('Reading the Boinkfolio Media folder…');
    try {
      const found = await backend.drive.list();
      const known = new Set(driveItemsRef.current.map(item => item.id));
      const fresh = found.filter(item => !known.has(item.id));
      if (fresh.length) setDriveItems(mergeDrive(driveItemsRef.current, fresh));
      say('ok', fresh.length ? `Added ${fresh.length} file${fresh.length === 1 ? '' : 's'} from Drive to the library.` : 'The library already lists everything in the Drive folder.');
    } catch (error) { say('error', fail(error)); } finally { setBusy(null); }
  }, [backend, drive.connected, setDriveItems, say]);

  // ------------------------------------------------------------ media

  const media = useMemo(
    () => entries.filter(entry => entry.path.startsWith(`${MEDIA_DIR}/`) && !entry.path.endsWith('/.gitkeep')),
    [entries],
  );
  const library = useMemo<LibraryItem[]>(() => libraryItems(entries, driveItems), [entries, driveItems]);
  /** Bytes the repo holds under public/content (what GitHub Pages has to publish). */
  const localBytes = useMemo(() => entries.reduce((sum, entry) => sum + entry.size, 0), [entries]);
  const driveBytes = useMemo(() => driveItems.reduce((sum, item) => sum + item.size, 0), [driveItems]);

  /** Which saves use each media reference (articles and 3D models). */
  const usage = useMemo(() => {
    const map = new Map<string, string[]>();
    const add = (ref: string, label: string) => map.set(ref, [...(map.get(ref) ?? []), label]);
    for (const save of registry) {
      for (const ref of refsIn(articles[save.id] ?? '')) add(ref, save.title);
      const model = modelRefOf(save);
      if (model) add(model, `${save.title} (3D)`);
    }
    if (hud.globe.model) add(hud.globe.model, 'Site globe');
    for (const item of hud.progress) for (const ref of item.media) if (!ref.startsWith('youtube:')) add(ref, `${item.title} (In Progress)`);
    return map;
  }, [registry, articles, hud]);

  /** A URL Studio can show a media reference with, or null if it is missing. */
  const previewUrl = useCallback((ref: string): string | null => {
    const parsed = parseMediaRef(ref);
    if (!parsed || !backend) return null;
    if (parsed.source === 'local') {
      const entry = media.find(item => item.path === `${MEDIA_DIR}/${parsed.name}`);
      return entry ? backend.fileUrl(entry) : null;
    }
    return backend.drive.localUrl?.(parsed.id) ?? driveUrl(parsed.id, siteConfig.driveApiKey);
  }, [backend, media, siteConfig.driveApiKey]);

  const uploadToDrive = useCallback(async (source: UploadSource, original: string) => {
    if (!backend || !root) throw new Error('No site folder.');
    const name = safeDriveName(original);
    const id = `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    setUploads(current => [...current, { id, name, sent: 0, total: 0, state: 'uploading' }]);
    try {
      const item = await backend.drive.upload(root, source, name, id);
      setUploads(current => current.map(upload => (upload.id === id ? { ...upload, state: 'done', sent: upload.total || 1, total: upload.total || 1 } : upload)));
      window.setTimeout(() => setUploads(current => current.filter(upload => upload.id !== id)), 4000);
      setDriveItems(mergeDrive(driveItemsRef.current, [{ ...item, name: safeDriveName(item.name || name) }]));
      return driveRef(item.id, safeDriveName(item.name || name));
    } catch (error) {
      setUploads(current => current.map(upload => (upload.id === id ? { ...upload, state: 'error', error: fail(error) } : upload)));
      throw error;
    }
  }, [backend, root, setDriveItems]);

  /**
   * Bring files into the library and return their references. With Drive
   * connected (and chosen) they upload there; otherwise they are copied into
   * public/content/media, with a warning when that eats into the 1 GB limit.
   */
  const importMedia = useCallback(async (sources: readonly (string | File)[], place: StoragePlace = storage) => {
    if (!backend || !root || !sources.length) return [] as string[];
    const allowed = new RegExp(`\\.(${MEDIA_EXTENSIONS.join('|')})$`, 'i');
    const usable = sources.filter(source => allowed.test(typeof source === 'string' ? source : source.name));
    if (usable.length < sources.length) say('error', `Skipped ${sources.length - usable.length} file${sources.length - usable.length === 1 ? '' : 's'} the site cannot show (images, video, audio and .glb/.gltf/.obj/.fbx/.stl only).`);
    const toDrive = place === 'drive' && drive.connected;
    const refs: string[] = [];
    const taken = media.map(entry => entry.path.slice(MEDIA_DIR.length + 1));
    const sizes = new Map((await backend.statFiles(usable.filter((s): s is string => typeof s === 'string')).catch(() => [])).map(stat => [stat.path, stat.size]));
    let big = 0;
    if (!toDrive) setBusy('Adding media…');
    try {
      for (const source of usable) {
        const original = typeof source === 'string' ? source.split(/[\\/]/).pop() ?? 'file' : source.name;
        const size = typeof source === 'string' ? sizes.get(source) ?? 0 : source.size;
        if (toDrive) {
          refs.push(await uploadToDrive(typeof source === 'string' ? { path: source } : { file: source }, original));
          continue;
        }
        if (size >= GITHUB_FILE_LIMIT) {
          say('error', `${original} is ${formatBytes(size)}. GitHub refuses files over 100 MB, so it has to go to Google Drive (Settings → Google Drive).`);
          continue;
        }
        if (size >= LOCAL_WARN_BYTES) big += 1;
        const name = safeMediaName(original, [...taken, ...refs.map(refName)]);
        if (typeof source === 'string') await backend.importMedia(root, source, name);
        else await backend.importFile(root, source, name);
        refs.push(localRef(name));
      }
      if (!toDrive) await rescan();
      if (big) say('info', `${big} large file${big === 1 ? ' was' : 's were'} kept in the site folder. GitHub Pages stops at 1 GB; connect Google Drive and use “Move to Drive” to free space.`);
      return refs;
    } catch (error) {
      say('error', fail(error));
      return refs;
    } finally { if (!toDrive) setBusy(null); }
  }, [backend, root, storage, drive.connected, media, uploadToDrive, rescan, say]);

  /** Kept for the old call sites: import and return local file names or references. */
  const addMedia = importMedia;

  /** Link a file that is already in Drive (shared "Anyone with the link"). */
  const linkDriveFile = useCallback(async (input: string, fallbackName?: string) => {
    if (!backend) return null;
    const id = driveIdFromInput(input);
    if (!id) { say('error', 'That is not a Google Drive link. Use Share → Copy link on the file in Drive.'); return null; }
    try {
      let item: DriveItem;
      try {
        item = await backend.drive.info(id, siteConfig.driveApiKey);
      } catch (error) {
        if (!fallbackName) throw error;
        item = { id, name: fallbackName, size: 0 };
      }
      const name = safeDriveName(item.name || fallbackName || 'file');
      if (!MEDIA_EXTENSIONS.some(ext => name.toLowerCase().endsWith(`.${ext}`))) {
        say('error', `${name} is not an image, video, audio or 3D file the site can show.`);
        return null;
      }
      setDriveItems(mergeDrive(driveItemsRef.current, [{ ...item, name, linked: true, createdTime: item.createdTime ?? new Date().toISOString() }]));
      say('ok', `Linked ${name} from Drive. Make sure it is shared “Anyone with the link”.`);
      return driveRef(id, name);
    } catch (error) { say('error', fail(error)); return null; }
  }, [backend, siteConfig.driveApiKey, setDriveItems, say]);

  /** Replace one reference with another in every article and 3D model slot. */
  const rewriteRef = useCallback((from: string, to: string) => {
    for (const save of registryRef.current) {
      const markdown = articlesRef.current[save.id] ?? '';
      if (markdown.includes(from)) updateArticle(save.id, replaceRef(markdown, from, to));
    }
    const list = registryRef.current.map(save => (modelRefOf(save) === from ? { ...save, modelUrl: modelUrlFor(to) } : save));
    if (list.some((save, index) => save !== registryRef.current[index])) setRegistry(list);
    const current = hudRef.current;
    const uses = current.globe.model === from || current.progress.some(item => item.media.includes(from));
    if (uses) setHud({
      ...current,
      globe: current.globe.model === from ? { ...current.globe, model: to } : current.globe,
      progress: current.progress.map(item => (item.media.includes(from) ? { ...item, media: item.media.map(ref => (ref === from ? to : ref)) } : item)),
    });
  }, [updateArticle, setRegistry, setHud]);

  /** Upload a file from the site folder to Drive, point everything at it, and remove the local copy. */
  const moveToDrive = useCallback(async (names: readonly string[]) => {
    if (!backend || !root) return 0;
    if (!drive.connected) { say('error', 'Connect Google Drive in Settings first.'); return 0; }
    await flush();
    let moved = 0;
    for (const name of names) {
      try {
        const ref = await uploadToDrive({ relative: `${MEDIA_DIR}/${name}` }, name);
        rewriteRef(localRef(name), ref);
        await flush();
        await backend.writeFiles(root, [{ path: `${MEDIA_DIR}/${name}`, delete: true }]);
        moved += 1;
      } catch (error) {
        say('error', `${name}: ${fail(error)}`);
        break;
      }
    }
    await rescan();
    if (moved) say('ok', `Moved ${moved} file${moved === 1 ? '' : 's'} to Google Drive and updated every save that used ${moved === 1 ? 'it' : 'them'}. Publish to make it live.`);
    return moved;
  }, [backend, root, drive.connected, flush, uploadToDrive, rewriteRef, rescan, say]);

  const deleteMedia = useCallback(async (ref: string, trashOnDrive = false) => {
    if (!backend || !root) return;
    const parsed = parseMediaRef(ref);
    if (!parsed) return;
    try {
      if (parsed.source === 'local') {
        await backend.writeFiles(root, [{ path: `${MEDIA_DIR}/${parsed.name}`, delete: true }]);
        await rescan();
        return;
      }
      if (trashOnDrive) await backend.drive.trash(parsed.id);
      setDriveItems(driveItemsRef.current.filter(item => item.id !== parsed.id));
    } catch (error) { say('error', fail(error)); }
  }, [backend, root, rescan, setDriveItems, say]);

  // ------------------------------------------------------------ status per save

  const statusOf = useCallback((save: ProjectSaveFile): SaveStatus => {
    if (!remote || !remoteRegistry) return null;
    const path = articlePath(save);
    const fileChange = path ? changes.find(change => change.path === path) : undefined;
    if (fileChange?.kind === 'conflict') return 'conflict';
    const theirs = remoteRegistry.find(item => item.id === save.id);
    if (!theirs) return 'new';
    if (JSON.stringify(theirs) !== JSON.stringify(save) || (fileChange && OUTGOING.includes(fileChange.kind))) {
      const registryChange = changes.find(change => change.path === REGISTRY_PATH);
      if (registryChange && INCOMING.includes(registryChange.kind) && !fileChange) return 'incoming';
      return 'edited';
    }
    if (fileChange && INCOMING.includes(fileChange.kind)) return 'incoming';
    return null;
  }, [remote, remoteRegistry, changes]);

  // Write everything before the window closes.
  useEffect(() => {
    const onHide = () => { void flush(); };
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => { window.removeEventListener('beforeunload', onHide); document.removeEventListener('visibilitychange', onHide); };
  }, [flush]);

  return {
    backend, root, needsRoot, chooseRoot, entries, media, registry, registryError, articles, autoSize,
    tabs, active, setActive, openTab, closeTab, setTabs,
    token, account, remote, changes, deploy, busy, notice, setNotice, say, saving,
    saveToken, forgetToken, refreshRemote, getLatest, publish, resolveConflict, discard, flush, reload,
    createSave, updateSave, updateArticle, setAuto, renameSlug, deleteSave, moveSave, setRegistry,
    addMedia, deleteMedia, statusOf,
    siteConfig, setSiteConfig, drive, refreshDrive, setDriveClient, connectDrive, driveAuthUrl, disconnectDrive, syncDrive,
    uploads, setUploads, storage, setStorage, importMedia, linkDriveFile, moveToDrive, library, usage, previewUrl,
    localBytes, driveBytes, driveItems,
    hud, setHud, createFolder, renameFolderTo, deleteFolder, shiftFolder, placeSave,
  };
}

export type Studio = ReturnType<typeof useStudio>;
