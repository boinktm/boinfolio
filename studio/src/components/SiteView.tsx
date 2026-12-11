import { useCallback, useEffect, useMemo, useState } from 'react';
import { HudView, SECTIONS, type HudEdit, type Section } from '../../../src/hud/HudApp';
import { AudioProvider } from '../../../src/hooks/useAudioSFX';
import { DEFAULT_FONTS, DEFAULT_GLOBE, DEFAULT_TEXT, FONT_CATALOG, FONT_ROLES, TEXT_GROUPS, TEXT_KEYS, type HudContent, type TextKey } from '../../../src/content/hud';
import type { ProjectSaveFile } from '../lib/content';
import type { MediaBlockType } from '../lib/blocks';
import { useDnd, type DragPayload } from '../lib/dnd';
import { mediaKind, refName } from '../lib/names';
import type { Studio } from '../useStudio';
import { Composer, type ComposerApi } from './Composer';

type Drawer = 'fonts' | 'globe' | 'text' | null;
type Width = 'full' | 'laptop' | 'phone';
const WIDTHS: Record<Width, { label: string; px: number | null }> = { full: { label: 'Full', px: null }, laptop: { label: '1280', px: 1280 }, phone: { label: 'Phone', px: 390 } };

/**
 * The site itself, editable in place: click any wording to type over it, drop
 * media onto the globe or an In Progress page, drag saves between folders, and
 * open a save in Works to edit its article where it appears.
 */
export function SiteView({ studio, onPick, onApi, onSelectSave, dock, onToggleDock }: {
  studio: Studio;
  dock: boolean;
  onToggleDock: () => void;
  onPick: (kind: MediaBlockType | null, done: (ref: string) => void) => void;
  onApi: (id: string, api: ComposerApi | null) => void;
  onSelectSave: (id: string | null) => void;
}) {
  const { registry, hud, setHud, previewUrl, siteConfig, articles, importMedia, placeSave } = studio;
  const dnd = useDnd();
  const [section, setSection] = useState<Section | null>(() => (localStorage.getItem('studio-site-section') as Section | null) || null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(true);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [width, setWidth] = useState<Width>('full');

  const go = useCallback((next: Section | null) => {
    setSection(next);
    if (next) localStorage.setItem('studio-site-section', next); else localStorage.removeItem('studio-site-section');
  }, []);
  // The save open in Works is the one media dropped into the page goes to.
  useEffect(() => { onSelectSave(section === 'works' ? selected ?? registry[0]?.id ?? null : null); }, [section, selected, registry, onSelectSave]);

  const setText = useCallback((key: TextKey, value: string) => setHud(current => {
    const text = { ...current.text };
    if (value === DEFAULT_TEXT[key]) delete text[key]; else text[key] = value;
    return { ...current, text };
  }), [setHud]);

  // ---------------------------------------------------- drop targets inside the page
  const firstModel = (refs: string[]) => refs.find(ref => mediaKind(refName(ref)) === 'model');
  useEffect(() => {
    const stops: (() => void)[] = [];
    stops.push(dnd.register('globe', (payload: DragPayload) => {
      const set = (ref: string | undefined) => { if (ref) setHud(current => ({ ...current, globe: { ...current.globe, model: ref } })); };
      if (payload.kind === 'media') set(payload.mediaKind === 'model' ? payload.ref : undefined);
      else if (payload.kind === 'files') void importMedia(payload.files).then(refs => set(firstModel(refs)));
    }));
    for (const item of hud.progress) {
      stops.push(dnd.register(`progress:${item.id}`, (payload: DragPayload, index) => {
        const add = (refs: string[]) => {
          if (!refs.length) return;
          setHud(current => ({ ...current, progress: current.progress.map(entry => {
            if (entry.id !== item.id) return entry;
            const media = [...entry.media];
            media.splice(Math.min(index, media.length), 0, ...refs.filter(ref => !media.includes(ref)));
            return { ...entry, media };
          }) }));
        };
        if (payload.kind === 'media') add([payload.ref]);
        else if (payload.kind === 'files') void importMedia(payload.files).then(add);
      }));
    }
    for (const folder of [null, ...hud.folders]) {
      stops.push(dnd.register(`site-folder:${folder ?? ''}`, (payload: DragPayload, index) => {
        if (payload.kind === 'save') placeSave(payload.id, folder, index);
      }));
    }
    return () => stops.forEach(stop => stop());
  }, [dnd.register, hud.progress, hud.folders, setHud, importMedia, placeSave]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = useMemo<HudEdit>(() => ({
    setText,
    globeZone: true,
    works: {
      renderDetail: (project: ProjectSaveFile) => {
        const index = registry.findIndex(save => save.id === project.id);
        return <Composer studio={studio} save={registry[index] ?? project} index={Math.max(0, index)} total={registry.length} onPick={onPick} onApi={onApi} />;
      },
      onDragStart: (event, project) => dnd.begin(event, { kind: 'save', id: project.id, label: project.title || 'Untitled save' }),
    },
    progress: {
      onChange: items => setHud(current => ({ ...current, progress: items })),
      onPick: done => onPick(null, done),
    },
  }), [setText, registry, studio, onPick, onApi, dnd, setHud]);

  const loadArticle = useCallback(async (project: ProjectSaveFile) => articles[project.id] ?? '', [articles]);
  const frame = WIDTHS[width].px;

  return <div className="site-editor">
    <div className="site-toolbar">
      <div className="segmented" role="group" aria-label="Page">
        <button type="button" aria-pressed={section === null} onClick={() => go(null)}>Menu</button>
        {SECTIONS.map(item => <button key={item.id} type="button" aria-pressed={section === item.id} onClick={() => go(item.id)}>
          {(hud.text[item.label] ?? DEFAULT_TEXT[item.label]).trim() || item.id}
        </button>)}
      </div>
      <span className="grow" />
      <div className="segmented" role="group" aria-label="Mode">
        <button type="button" aria-pressed={editing} onClick={() => setEditing(true)} title="Click text to change it; drop media into the page">✎ Edit</button>
        <button type="button" aria-pressed={!editing} onClick={() => setEditing(false)} title="Use the page exactly as a visitor would">▶ Preview</button>
      </div>
      <div className="segmented" role="group" aria-label="Width">
        {(Object.keys(WIDTHS) as Width[]).map(key => <button key={key} type="button" aria-pressed={width === key} onClick={() => setWidth(key)}>{WIDTHS[key].label}</button>)}
      </div>
      <button type="button" className="xp-button subtle" aria-pressed={dock} onClick={onToggleDock} title="Media you can drag into the page">▦ Media</button>
      <button type="button" className="xp-button subtle" aria-pressed={drawer === 'fonts'} onClick={() => setDrawer(drawer === 'fonts' ? null : 'fonts')}>Aa Fonts</button>
      <button type="button" className="xp-button subtle" aria-pressed={drawer === 'globe'} onClick={() => setDrawer(drawer === 'globe' ? null : 'globe')}>◍ Globe</button>
      <button type="button" className="xp-button subtle" aria-pressed={drawer === 'text'} onClick={() => setDrawer(drawer === 'text' ? null : 'text')}>¶ All text</button>
    </div>
    {editing && <p className="site-hint">
      Click any wording to change it (Enter or click away to keep it, Esc to undo). {section === 'works' ? 'The open save is editable right in the window; drag a save in the list onto a folder to move it.' : section === 'progress' ? 'Edit cells in the sheet; open a row to drop images, audio, video, models or YouTube links into its page.' : 'Drop a 3D model on the globe at the top left to replace it.'}
    </p>}

    <div className="site-stage">
      <div className={`site-canvas ${frame ? 'is-framed' : ''}`} style={frame ? { width: frame } : undefined}>
        <AudioProvider>
          <HudView projects={registry} config={siteConfig} hud={hud} resolve={previewUrl} loadArticle={loadArticle}
            section={section} onSection={go} selectedId={selected} onSelect={setSelected} edit={editing ? edit : undefined} />
        </AudioProvider>
      </div>
      {drawer && <aside className="site-drawer hud-panel">
        <header><b>{drawer === 'fonts' ? 'Fonts' : drawer === 'globe' ? 'Globe' : 'All text'}</b><button type="button" aria-label="Close panel" onClick={() => setDrawer(null)}>✕</button></header>
        {drawer === 'fonts' && <FontsPanel hud={hud} setHud={setHud} />}
        {drawer === 'globe' && <GlobePanel hud={hud} setHud={setHud} onPick={onPick} />}
        {drawer === 'text' && <TextPanel hud={hud} setText={setText} />}
      </aside>}
    </div>
  </div>;
}

function FontsPanel({ hud, setHud }: { hud: HudContent; setHud: Studio['setHud'] }) {
  return <div className="drawer-body">
    <p className="dim">Each role sets a group of text across the whole site. Fonts are bundled with the site, so they load fast and need no outside service.</p>
    {FONT_ROLES.map(({ role, label, hint }) => {
      const current = FONT_CATALOG.find(font => font.id === hud.fonts[role]) ?? FONT_CATALOG[0]!;
      return <div key={role} className="font-role">
        <span className="field-label">{label}</span>
        <small className="dim">{hint}</small>
        <div className="font-list" role="radiogroup" aria-label={label}>
          {FONT_CATALOG.map(font => <button key={font.id} type="button" role="radio" aria-checked={font.id === current.id}
            className={font.id === current.id ? 'is-on' : ''} style={{ fontFamily: font.family }}
            onClick={() => setHud(value => ({ ...value, fonts: { ...value.fonts, [role]: font.id } }))}>
            {font.label}<span>BOINK 0123</span>
          </button>)}
        </div>
      </div>;
    })}
    <button type="button" className="xp-button subtle" onClick={() => setHud(value => ({ ...value, fonts: { ...DEFAULT_FONTS } }))}>Reset fonts</button>
  </div>;
}

function GlobePanel({ hud, setHud, onPick }: { hud: HudContent; setHud: Studio['setHud']; onPick: (kind: MediaBlockType | null, done: (ref: string) => void) => void }) {
  const globe = hud.globe;
  const set = (patch: Partial<HudContent['globe']>) => setHud(value => ({ ...value, globe: { ...value.globe, ...patch } }));
  return <div className="drawer-body">
    <p className="dim">The orb next to the name at the top left. Use your own 3D model (.glb, .gltf, .obj, .fbx or .stl): drop it on the globe in the page, or choose it here. It is centred and scaled to fit automatically.</p>
    <div className="globe-file">
      <span className="field-label">MODEL</span>
      <b>{globe.model ? refName(globe.model) : 'Built-in wireframe orb'}</b>
      <div className="row">
        <button type="button" className="chip-button" onClick={() => onPick('model', ref => set({ model: ref }))}>{globe.model ? 'Change model…' : 'Choose model…'}</button>
        {globe.model && <button type="button" className="chip-button" onClick={() => set({ model: '' })}>Use the built-in orb</button>}
      </div>
    </div>
    <label className="slider"><span>Spin <b>{globe.spin.toFixed(1)}</b></span><input type="range" min={-3} max={3} step={0.1} value={globe.spin} onChange={event => set({ spin: Number(event.target.value) })} /><small>Turns per 10 seconds; 0 stands still, below 0 spins the other way.</small></label>
    <label className="slider"><span>Size <b>{globe.size}px</b></span><input type="range" min={48} max={220} step={2} value={globe.size} onChange={event => set({ size: Number(event.target.value) })} /></label>
    <label className="slider"><span>Tilt <b>{globe.tilt}°</b></span><input type="range" min={-45} max={45} step={1} value={globe.tilt} onChange={event => set({ tilt: Number(event.target.value) })} /></label>
    <button type="button" className="xp-button subtle" onClick={() => set({ spin: DEFAULT_GLOBE.spin, size: DEFAULT_GLOBE.size, tilt: DEFAULT_GLOBE.tilt })}>Reset motion and size</button>
  </div>;
}

function TextPanel({ hud, setText }: { hud: HudContent; setText: (key: TextKey, value: string) => void }) {
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLowerCase();
  return <div className="drawer-body">
    <p className="dim">Every piece of wording on the site, including bits that only show on some screen sizes. Leave a field empty to hide it where the site allows.</p>
    <input className="text-filter" value={filter} placeholder="Find text…" aria-label="Find text" onChange={event => setFilter(event.target.value)} />
    {TEXT_GROUPS.map(group => {
      const keys = TEXT_KEYS.filter(key => group.prefix.some(prefix => key.startsWith(prefix)))
        .filter(key => !query || key.includes(query) || (hud.text[key] ?? DEFAULT_TEXT[key]).toLowerCase().includes(query));
      if (!keys.length) return null;
      return <fieldset key={group.label} className="text-group">
        <legend>{group.label}</legend>
        {keys.map(key => {
          const value = hud.text[key] ?? DEFAULT_TEXT[key];
          const long = value.length > 60 || value.includes('\n') || DEFAULT_TEXT[key].includes('\n');
          return <label key={key} className="text-field">
            <span>{key}{hud.text[key] !== undefined && <button type="button" className="reset" title="Back to the original wording" onClick={event => { event.preventDefault(); setText(key, DEFAULT_TEXT[key]); }}>reset</button>}</span>
            {long
              ? <textarea rows={3} defaultValue={value} key={value} onBlur={event => { if (event.target.value !== value) setText(key, event.target.value); }} />
              : <input defaultValue={value} key={value} onBlur={event => { if (event.target.value !== value) setText(key, event.target.value); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />}
          </label>;
        })}
      </fieldset>;
    })}
  </div>;
}
