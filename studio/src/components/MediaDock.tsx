import { useMemo, useRef, useState } from 'react';
import { virtualSizeKB } from '../lib/article';
import { ICON_MODELS, type IconModel, type ProjectSaveFile } from '../lib/content';
import { useDnd } from '../lib/dnd';
import type { LibraryItem } from '../lib/library';
import { formatBytes, MEDIA_EXTENSIONS, type MediaKind } from '../lib/names';
import type { Studio } from '../useStudio';

const KIND_ICON: Record<MediaKind, string> = { image: '▣', video: '▶', audio: '♪', model: '◈', other: '·' };
const KIND_LABEL: Record<MediaKind, string> = { image: 'Images', video: 'Video', audio: 'Audio', model: '3D', other: 'Other' };
const ACCEPT = MEDIA_EXTENSIONS.map(ext => `.${ext}`).join(',');

export function MediaThumb({ item, studio }: { item: LibraryItem; studio: Studio }) {
  const url = studio.previewUrl(item.ref);
  if (item.kind === 'image' && url) return <img src={url} alt="" loading="lazy" draggable={false} />;
  if (item.kind === 'video' && url) return <video src={url} muted preload="metadata" />;
  return <span className={`kind-glyph kind-${item.kind}`}>{KIND_ICON[item.kind]}<small>{item.name.split('.').pop()?.toUpperCase()}</small></span>;
}

/** Upload buttons, the storage switch and live upload progress, shared by the dock and the picker. */
export function AddMedia({ studio, onAdded, compact = false }: { studio: Studio; onAdded?: (refs: string[]) => void; compact?: boolean }) {
  const { backend, drive, storage, setStorage, importMedia, linkDriveFile, uploads } = studio;
  const [link, setLink] = useState('');
  const input = useRef<HTMLInputElement>(null);

  async function pick() {
    if (!backend) return;
    if (!backend.desktop) { input.current?.click(); return; }
    const paths = await backend.pickMediaFiles();
    if (paths?.length) onAdded?.(await importMedia(paths));
  }

  async function addLink() {
    const ref = await linkDriveFile(link);
    if (ref) { setLink(''); onAdded?.([ref]); }
  }

  return <div className={`add-media ${compact ? 'compact' : ''}`}>
    <div className="row">
      <button type="button" className="xp-button primary" onClick={() => void pick()}>⇪ Upload files</button>
      <div className="segmented" role="group" aria-label="Store new files in">
        <button type="button" aria-pressed={storage === 'drive' && drive.connected} disabled={!drive.connected}
          title={drive.connected ? 'Upload to the Boinkfolio Media folder in Google Drive' : 'Connect Google Drive in Settings first'} onClick={() => setStorage('drive')}>Drive</button>
        <button type="button" aria-pressed={storage === 'local' || !drive.connected} title="Copy into public/content/media (counts toward the 1 GB GitHub Pages limit)" onClick={() => setStorage('local')}>Site folder</button>
      </div>
      <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={async event => {
        const files = [...(event.target.files ?? [])];
        event.target.value = '';
        if (files.length) onAdded?.(await importMedia(files));
      }} />
    </div>
    {!drive.connected && <p className="note">New files go to the site folder. <b>Connect Google Drive</b> in Settings to keep big files off GitHub.</p>}
    <div className="row link-row">
      <input value={link} placeholder="Paste a Google Drive link to an existing file" aria-label="Google Drive link" onChange={event => setLink(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && link.trim()) void addLink(); }} />
      <button type="button" className="xp-button subtle" disabled={!link.trim()} onClick={() => void addLink()}>Link</button>
    </div>
    {uploads.length > 0 && <ul className="uploads">
      {uploads.map(upload => <li key={upload.id} className={upload.state}>
        <span className="name">{upload.name}</span>
        <span className="bar"><i style={{ width: `${upload.total ? Math.round(upload.sent / upload.total * 100) : 4}%` }} /></span>
        <span className="pct">{upload.state === 'error' ? 'FAILED' : upload.state === 'done' ? 'DONE' : upload.total ? `${Math.round(upload.sent / upload.total * 100)}%` : '…'}</span>
        {upload.error && <small className="error-text">{upload.error}</small>}
      </li>)}
    </ul>}
  </div>;
}

export function MediaDock({ studio, save, onInsert }: { studio: Studio; save: ProjectSaveFile | null; onInsert: (refs: string[]) => void }) {
  const [tab, setTab] = useState<'media' | 'details'>('media');
  return <aside className="dock">
    <div className="dock-tabs segmented" role="tablist">
      <button type="button" role="tab" aria-pressed={tab === 'media'} onClick={() => setTab('media')}>Media</button>
      <button type="button" role="tab" aria-pressed={tab === 'details'} disabled={!save} onClick={() => setTab('details')}>Details</button>
    </div>
    {tab === 'media' || !save ? <MediaTray studio={studio} save={save} onInsert={onInsert} /> : <Details studio={studio} save={save} />}
  </aside>;
}

function MediaTray({ studio, save, onInsert }: { studio: Studio; save: ProjectSaveFile | null; onInsert: (refs: string[]) => void }) {
  const { library, usage } = studio;
  const [kind, setKind] = useState<MediaKind | 'all'>('all');
  const [source, setSource] = useState<'all' | 'drive' | 'local'>('all');
  const [query, setQuery] = useState('');
  const dnd = useDnd();
  const items = useMemo(() => library.filter(item => (kind === 'all' || item.kind === kind) && (source === 'all' || item.source === source)
    && item.name.toLowerCase().includes(query.trim().toLowerCase())), [library, kind, source, query]);

  return <div className="tray">
    <AddMedia studio={studio} compact onAdded={refs => { if (save && refs.length) onInsert(refs); }} />
    <div className="tray-filters">
      <input type="search" value={query} placeholder="Search media" aria-label="Search media" onChange={event => setQuery(event.target.value)} />
      <div className="chips" role="group" aria-label="Kind">
        {(['all', 'image', 'video', 'audio', 'model'] as const).map(option => <button key={option} type="button" aria-pressed={kind === option} onClick={() => setKind(option)}>
          {option === 'all' ? 'All' : `${KIND_ICON[option]} ${KIND_LABEL[option]}`}
        </button>)}
      </div>
      <div className="chips" role="group" aria-label="Where">
        {(['all', 'drive', 'local'] as const).map(option => <button key={option} type="button" aria-pressed={source === option} onClick={() => setSource(option)}>
          {option === 'all' ? 'Everywhere' : option === 'drive' ? 'Drive' : 'Site folder'}
        </button>)}
      </div>
    </div>
    <p className="tray-hint">{save ? 'Drag a tile into the page, or click ＋ to add it at the end.' : 'Open a save to place media in it.'}</p>
    <ul className="tray-grid" data-autoscroll>
      {items.map(item => <li key={item.ref} className="tile" title={`${item.name}\n${formatBytes(item.size)} · ${item.source === 'drive' ? 'Google Drive' : 'Site folder'}`}
        onPointerDown={event => {
          if ((event.target as HTMLElement).closest('button')) return;
          dnd.begin(event, { kind: 'media', ref: item.ref, name: item.name, mediaKind: item.kind, label: `${KIND_ICON[item.kind]} ${item.name}` });
        }}>
        <div className="tile-thumb"><MediaThumb item={item} studio={studio} /></div>
        <span className={`tile-source ${item.source}`}>{item.source === 'drive' ? 'DRIVE' : 'LOCAL'}</span>
        <strong>{item.name}</strong>
        <small>{formatBytes(item.size)}{usage.has(item.ref) ? ' · in use' : ''}</small>
        {save && <button type="button" className="tile-add" aria-label={`Add ${item.name} to ${save.title}`} onClick={() => onInsert([item.ref])}>＋</button>}
      </li>)}
      {!items.length && <li className="tray-empty">{library.length ? 'Nothing matches.' : 'No media yet. Upload files or drop them on the window.'}</li>}
    </ul>
  </div>;
}

function Details({ studio, save }: { studio: Studio; save: ProjectSaveFile }) {
  const { updateSave, autoSize, setAuto, renameSlug, articles } = studio;
  const [slugText, setSlugText] = useState(save.slug);
  const auto = autoSize[save.id] ?? false;
  const suggested = virtualSizeKB(articles[save.id] ?? '');
  return <div className="details-panel">
    <label>Placeholder shape <small>shown when there is no 3D model</small>
      <select value={save.iconModel} onChange={event => updateSave(save.id, { iconModel: event.target.value as IconModel })}>
        {ICON_MODELS.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
    <label>Accent colour
      <span className="color-field">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(save.iconColor) ? save.iconColor : '#06e1fe'} onChange={event => updateSave(save.id, { iconColor: event.target.value })} />
        <input value={save.iconColor} spellCheck={false} onChange={event => updateSave(save.id, { iconColor: event.target.value })} />
      </span>
    </label>
    <label>File name <small>the article's .md name and the save's id in links</small>
      <input value={slugText} spellCheck={false} onChange={event => setSlugText(event.target.value)}
        onBlur={() => { if (slugText.trim() && slugText !== save.slug) renameSlug(save.id, slugText); else setSlugText(save.slug); }}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    </label>
    <label>Virtual size (KB) <small>the cosmetic memory-card size</small>
      <span className="size-field">
        <input type="number" min={32} max={4096} step={32} value={save.sizeKB} disabled={auto}
          onChange={event => updateSave(save.id, { sizeKB: Math.max(0, Number(event.target.value) || 0) })} />
        <label className="check"><input type="checkbox" checked={auto} onChange={event => setAuto(save.id, event.target.checked)} />Auto</label>
        {!auto && suggested !== save.sizeKB && <button type="button" className="link" onClick={() => setAuto(save.id, true)}>Use {suggested}</button>}
      </span>
    </label>
  </div>;
}
