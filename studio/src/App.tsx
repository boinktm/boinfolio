import { useCallback, useEffect, useRef, useState } from 'react';
import { ChangesPanel } from './components/ChangesPanel';
import { Composer, type ComposerApi } from './components/Composer';
import { ConfirmDialog, NewSaveDialog, SettingsDialog } from './components/Dialogs';
import { MediaDock } from './components/MediaDock';
import { MediaLibrary } from './components/MediaLibrary';
import { MediaPicker } from './components/MediaPicker';
import { SaveEditor } from './components/SaveEditor';
import { SiteView } from './components/SiteView';
import { Sidebar } from './components/Sidebar';
import type { MediaBlockType } from './lib/blocks';
import { SITE_URL, type ProjectSaveFile } from './lib/content';
import { DragProvider, useDnd, type DragPayload } from './lib/dnd';
import { OUTGOING } from './lib/sync';
import { useStudio, type TabId } from './useStudio';
// The site's own sigil, so the studio carries the same mark.
import sealUrl from '../../public/sigils/seal.svg?url';

type EditMode = 'visual' | 'markdown';
interface PickRequest { kind: MediaBlockType | null; done: (ref: string) => void }

export default function App() {
  return <DragProvider><Shell /></DragProvider>;
}

function Shell() {
  const studio = useStudio();
  const dnd = useDnd();
  const { registry, tabs, active, setActive, closeTab, openTab, notice, setNotice, busy, saving, changes, backend, root } = studio;
  const [dialog, setDialog] = useState<'new' | 'settings' | null>(null);
  const [question, setQuestion] = useState<{ text: string; answer: (yes: boolean) => void } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [lastSave, setLastSave] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<'idle' | 'starting'>('idle');
  const [mode, setModeState] = useState<EditMode>(() => (localStorage.getItem('studio-mode') === 'markdown' ? 'markdown' : 'visual'));
  const [picker, setPicker] = useState<PickRequest | null>(null);
  const [dock, setDock] = useState(() => localStorage.getItem('studio-dock') !== 'closed');
  /** The save open in the site editor's Works window, if any. */
  const [siteSave, setSiteSave] = useState<string | null>(null);
  const apis = useRef(new Map<string, ComposerApi>());
  const setMode = (next: EditMode) => { setModeState(next); localStorage.setItem('studio-mode', next); };
  const toggleDock = () => setDock(open => { localStorage.setItem('studio-dock', open ? 'closed' : 'open'); return !open; });

  const confirm = useCallback((text: string) => new Promise<boolean>(resolve => {
    setQuestion({ text, answer: yes => { setQuestion(null); resolve(yes); } });
  }), []);

  const onApi = useCallback((id: string, api: ComposerApi | null) => {
    if (api) apis.current.set(id, api);
    else apis.current.delete(id);
  }, []);

  const onPick = useCallback((kind: MediaBlockType | null, done: (ref: string) => void) => setPicker({ kind, done }), []);

  useEffect(() => {
    if (active?.startsWith('save:')) setLastSave(active.slice(5));
  }, [active]);

  const targetSave = registry.find(save => save.id === lastSave) ?? null;
  const activeSave = active?.startsWith('save:') ? registry.find(save => `save:${save.id}` === active) ?? null
    : active === 'site' ? registry.find(save => save.id === siteSave) ?? null : null;
  const showDock = dock && (Boolean(activeSave) || active === 'site');

  const insertInto = useCallback((id: string, refs: string[]) => {
    if (!refs.length) return;
    // In the site editor the save is already open in the Works window.
    if (active === 'site' && apis.current.has(id)) { apis.current.get(id)!.insert(refs); return; }
    openTab(`save:${id}`);
    // The editor may only just be mounting; give it a frame to register.
    requestAnimationFrame(() => requestAnimationFrame(() => apis.current.get(id)?.insert(refs)));
  }, [openTab, active]);

  // Files dropped from Explorer land on whatever drop zone is under the
  // cursor (a block slot, the 3D slot, a spot in the article). Anywhere else
  // they go into the library and, when a save is open, the end of its article.
  const filesPayload = (files: readonly (string | File)[]): DragPayload => ({ kind: 'files', files, label: `${files.length || ''} file${files.length === 1 ? '' : 's'}`.trim() });
  const dropFiles = useRef<(x: number, y: number, files: readonly (string | File)[]) => void>(() => undefined);
  dropFiles.current = (x, y, files) => {
    if (!files.length) return;
    if (dnd.dropAt(x, y, filesPayload(files))) return;
    void (async () => {
      const refs = await studio.importMedia(files);
      if (!refs.length) return;
      if (activeSave) insertInto(activeSave.id, refs);
      else studio.say('ok', `Added ${refs.length} file${refs.length === 1 ? '' : 's'} to the media library.`);
    })();
  };
  const hover = useRef(dnd.hoverAt);
  hover.current = dnd.hoverAt;

  useEffect(() => {
    if (!backend) return;
    if (!backend.desktop) {
      // Browser preview: ordinary HTML5 file drops.
      const isFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
      const over = (event: DragEvent) => {
        if (!isFiles(event)) return;
        event.preventDefault();
        setDropping(true);
        hover.current(event.clientX, event.clientY, filesPayload([]));
      };
      const leave = (event: DragEvent) => { if (!event.relatedTarget) { setDropping(false); hover.current(0, 0, null); } };
      const drop = (event: DragEvent) => {
        if (!isFiles(event)) return;
        event.preventDefault();
        setDropping(false);
        dropFiles.current(event.clientX, event.clientY, [...(event.dataTransfer?.files ?? [])]);
      };
      window.addEventListener('dragover', over);
      window.addEventListener('dragleave', leave);
      window.addEventListener('drop', drop);
      return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', leave); window.removeEventListener('drop', drop); };
    }
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) => getCurrentWebview().onDragDropEvent(event => {
      const payload = event.payload;
      // Tauri reports physical pixels; the page works in CSS pixels.
      const scale = window.devicePixelRatio || 1;
      if (payload.type === 'enter' || payload.type === 'over') {
        setDropping(true);
        hover.current(payload.position.x / scale, payload.position.y / scale, filesPayload([]));
      } else if (payload.type === 'leave') {
        setDropping(false);
        hover.current(0, 0, null);
      } else if (payload.type === 'drop') {
        setDropping(false);
        dropFiles.current(payload.position.x / scale, payload.position.y / scale, payload.paths);
      }
    })).then(stop => { if (cancelled) stop(); else unlisten = stop; });
    return () => { cancelled = true; unlisten?.(); };
  }, [backend]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 's') { event.preventDefault(); void studio.flush().then(() => studio.say('ok', 'Saved to the site folder.')); }
      if (key === 'n' && !event.shiftKey) { event.preventDefault(); setDialog('new'); }
      if (key === 'w' && active) { event.preventDefault(); closeTab(active); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studio, active, closeTab]);

  async function deleteSave(save: ProjectSaveFile) {
    if (await confirm(`Delete “${save.title}”? It disappears from the memory card and its article file is removed. Media files stay in the library.`)) {
      studio.deleteSave(save.id);
    }
  }

  async function previewSite() {
    if (!backend?.desktop || !root) { studio.say('info', 'The local site preview needs the desktop app.'); return; }
    setPreviewState('starting');
    try {
      await studio.flush();
      const url = await backend.previewStart(root);
      await backend.openUrl(url);
      studio.say('ok', `Local site running at ${url} with your unpublished edits.`);
    } catch (error) {
      studio.say('error', error instanceof Error ? error.message : String(error));
    } finally { setPreviewState('idle'); }
  }

  const outgoing = changes.filter(change => OUTGOING.includes(change.kind)).length;
  const conflicts = changes.filter(change => change.kind === 'conflict').length;

  if (studio.needsRoot) {
    return <div className="first-run">
      <div className="xp-window">
        <div className="xp-titlebar"><span>Memory Card Studio</span></div>
        <div className="xp-body">
          <h2>Where is the portfolio site?</h2>
          <p>Pick the folder that holds the site (the one with <code>package.json</code> and <code>public/content</code>, usually <code>boinkfolio-main</code>).</p>
          <button type="button" className="xp-button primary" onClick={() => void studio.chooseRoot()}>Choose folder…</button>
          {notice && <p className={`error-text ${notice.kind}`}>{notice.text}</p>}
        </div>
      </div>
    </div>;
  }

  return <div className="studio">
    <header className="menubar">
      <div className="brand"><img className="sigil" src={sealUrl} alt="" />Memory Card Studio</div>
      <div className="menu-actions">
        <button type="button" className="tool" onClick={() => setDialog('new')} title="New save (Ctrl+N)"><span className="glyph">＋</span>New save</button>
        <button type="button" className="tool" onClick={() => openTab('site')} title="Edit the page as visitors see it"><span className="glyph">◉</span>Site</button>
        <button type="button" className="tool" onClick={() => openTab('media')}><span className="glyph">▦</span>Media</button>
        <button type="button" className={`tool ${studio.drive.connected ? 'is-on' : ''}`} onClick={() => setDialog('settings')} title={studio.drive.connected ? `Google Drive: ${studio.drive.email ?? 'connected'}` : 'Set up Google Drive storage'}>
          <span className="glyph">☁</span>{studio.drive.connected ? 'Drive on' : 'Drive off'}
        </button>
        <button type="button" className="tool" disabled={previewState === 'starting'} onClick={() => void previewSite()} title="Run the site on this computer with your unpublished edits">
          <span className="glyph">▶</span>{previewState === 'starting' ? 'Starting…' : 'Preview site'}
        </button>
        <button type="button" className="tool" onClick={() => void backend?.openUrl(SITE_URL)}><span className="glyph">◎</span>Live site</button>
        <button type="button" className="tool" onClick={() => setDialog('settings')}><span className="glyph">⚙</span>Settings</button>
        <button type="button" className="start-button compact" onClick={() => openTab('changes')}>
          {conflicts ? `Resolve ${conflicts}` : outgoing ? `Publish ${outgoing}` : 'Publish'}
        </button>
      </div>
    </header>

    <div className={`body ${showDock ? 'with-dock' : ''}`}>
      <Sidebar studio={studio} onNew={() => setDialog('new')} />
      <main className="main">
        <div className="tabstrip" role="tablist">
          {tabs.map(tab => <Tab key={tab} tab={tab} studio={studio} selected={tab === active} onSelect={() => setActive(tab)} onClose={() => closeTab(tab)} />)}
        </div>
        <div className="tab-body">
          {studio.registryError && <p className="warning">projects.json could not be read: {studio.registryError}. Fix the file or use Get latest.</p>}
          {!active && <div className="empty-state">
            <img className="sigil" src={sealUrl} alt="" />
            <h2>Select a save to edit it</h2>
            <p>Open as many saves as you like; each gets its own tab. Everything saves to the site folder as you type, and goes live when you publish.</p>
            <button type="button" className="xp-button primary" onClick={() => setDialog('new')}>New save</button>
          </div>}
          {tabs.map(tab => {
            if (!tab.startsWith('save:')) return null;
            const save = registry.find(item => `save:${item.id}` === tab);
            if (!save) return null;
            const index = registry.indexOf(save);
            return <div key={tab} hidden={tab !== active} className="tab-page save-page">
              <div className="save-toolbar">
                <div className="segmented" role="group" aria-label="Editor">
                  <button type="button" aria-pressed={mode === 'visual'} onClick={() => setMode('visual')} title="Edit the page as it will look">Visual</button>
                  <button type="button" aria-pressed={mode === 'markdown'} onClick={() => setMode('markdown')} title="Edit the article's Markdown source">Markdown</button>
                </div>
                <span className="grow" />
                <button type="button" className="xp-button subtle" aria-pressed={dock} onClick={toggleDock}>{dock ? 'Hide media panel' : 'Show media panel'}</button>
                <button type="button" className="xp-button danger" onClick={() => void deleteSave(save)}>Delete save</button>
              </div>
              {mode === 'visual'
                ? <Composer studio={studio} save={save} index={index} total={registry.length} onPick={onPick} onApi={onApi} />
                : <SaveEditor studio={studio} save={save} onApi={onApi} onPick={() => onPick(null, ref => insertInto(save.id, [ref]))} />}
            </div>;
          })}
          {active === 'site' && <div className="tab-page site-page">
            <SiteView studio={studio} onPick={onPick} onApi={onApi} onSelectSave={setSiteSave} dock={dock} onToggleDock={toggleDock} />
          </div>}
          {active === 'media' && <MediaLibrary studio={studio} target={targetSave} confirm={confirm} onSettings={() => setDialog('settings')} onInsert={refs => targetSave && insertInto(targetSave.id, refs)} />}
          {active === 'changes' && <ChangesPanel studio={studio} confirm={confirm} onSettings={() => setDialog('settings')} />}
        </div>
      </main>
      {showDock && <MediaDock studio={studio} save={activeSave} onInsert={refs => activeSave && insertInto(activeSave.id, refs)} />}
    </div>

    <footer className="statusbar">
      <span className="cell">{saving ? 'Saving…' : 'All edits saved to disk'}</span>
      <span className="cell grow" title={root ?? ''}>{root}</span>
      <span className="cell">{studio.token ? (studio.account ? `GitHub: ${studio.account.login}` : 'GitHub: checking…') : 'GitHub: not connected'}</span>
      {busy && <span className="cell busy">{busy}</span>}
      {notice && <span className={`cell notice ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>
        {notice.text}<button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>✕</button>
      </span>}
    </footer>

    {dropping && <div className="drop-overlay" aria-hidden="true"><div>{dnd.over ? 'Release to place it here' : `Drop on the page to place it · anywhere else adds it to the library${activeSave ? ' and the end of this article' : ''}`}{studio.storage === 'drive' && studio.drive.connected ? ' (uploads to Google Drive)' : ''}</div></div>}
    {picker && <MediaPicker studio={studio} kind={picker.kind} onPick={picker.done} onClose={() => setPicker(null)} />}
    {dialog === 'new' && <NewSaveDialog onCreate={studio.createSave} onClose={() => setDialog(null)} />}
    {dialog === 'settings' && <SettingsDialog studio={studio} onClose={() => setDialog(null)} />}
    {question && <ConfirmDialog text={question.text} onAnswer={question.answer} />}
  </div>;
}

function Tab({ tab, studio, selected, onSelect, onClose }: {
  tab: TabId; studio: ReturnType<typeof useStudio>; selected: boolean; onSelect: () => void; onClose: () => void;
}) {
  const save = tab.startsWith('save:') ? studio.registry.find(item => `save:${item.id}` === tab) : null;
  const label = save ? save.title || 'Untitled save' : tab === 'site' ? 'Site editor' : tab === 'media' ? 'Media library' : 'Changes & publish';
  return <div className={`tab ${selected ? 'selected' : ''}`} role="tab" aria-selected={selected}>
    <button type="button" className="tab-label" onClick={onSelect} onAuxClick={event => { if (event.button === 1) onClose(); }}>
      {save && <span className="save-chip small" style={{ '--chip': save.iconColor } as React.CSSProperties} aria-hidden="true" />}
      {label}
    </button>
    <button type="button" className="tab-close" aria-label={`Close ${label}`} onClick={onClose}>✕</button>
  </div>;
}
