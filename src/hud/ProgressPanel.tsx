import { useEffect, useState } from 'react';
import { extensionOf, mediaKind, parseMediaRef, youtubeEmbedUrl } from '../content/media';
import { youtubeId, type ProgressItem } from '../content/hud';
import { OrbitViewer } from './ModelViewer';
import { Txt, useText } from './SiteText';

const COLUMNS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
const pad = (n: number) => String(n).padStart(2, '0');
const nameOf = (ref: string) => parseMediaRef(ref)?.name ?? ref;

export interface ProgressEdit {
  onChange: (items: ProgressItem[]) => void;
  /** Open the media library to pick a file for a row's gallery. */
  onPick?: (done: (ref: string) => void) => void;
}

export function newProgressItem(): ProgressItem {
  return { id: `wip-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, title: 'NEW PROJECT', type: '3D', stage: 'BLOCKING', progress: 10, updated: new Date().toISOString().slice(0, 10), note: '', media: [] };
}

/** "In Progress": a spreadsheet of what is on the bench; each row opens a gallery page. */
export function ProgressPanel({ items, resolve, animate, edit, open, onOpen }: {
  items: ProgressItem[];
  resolve: (ref: string) => string | null;
  animate: boolean;
  edit?: ProgressEdit;
  open: string | null;
  onOpen: (id: string | null) => void;
}) {
  const item = items.find(entry => entry.id === open) ?? null;
  const update = (id: string, patch: Partial<ProgressItem>) => edit?.onChange(items.map(entry => (entry.id === id ? { ...entry, ...patch } : entry)));
  if (item) return <ProgressPage item={item} resolve={resolve} animate={animate} edit={edit ? { ...edit, update: patch => update(item.id, patch) } : undefined} onBack={() => onOpen(null)} />;
  return <ProgressSheet items={items} edit={edit} update={update} onOpen={onOpen} />;
}

function ProgressSheet({ items, edit, update, onOpen }: {
  items: ProgressItem[]; edit?: ProgressEdit; update: (id: string, patch: Partial<ProgressItem>) => void; onOpen: (id: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const move = (index: number, offset: number) => {
    const next = [...items]; const [entry] = next.splice(index, 1); next.splice(index + offset, 0, entry!); edit?.onChange(next);
  };
  const cell = (id: string, field: 'title' | 'type' | 'stage', value: string) => (edit
    ? <input className="sheet-input" value={value} aria-label={field} onChange={event => update(id, { [field]: event.target.value })} onClick={event => event.stopPropagation()} />
    : value);
  return <div className="sheet-wrap">
    <div className="sheet-formula" aria-hidden="true"><span>fx</span><b>{selected ? (items.find(entry => entry.id === selected)?.title ?? '') : '=WORKBENCH()'}</b></div>
    <div className="sheet" role="table" aria-label="Projects in progress">
      <div className="sheet-row sheet-letters" role="presentation" aria-hidden="true"><span />{COLUMNS.map(letter => <span key={letter}>{letter}</span>)}</div>
      <div className="sheet-row sheet-head" role="row">
        <span className="sheet-num" role="presentation">1</span>
        <Txt k="progress.col.project" className="sheet-th" />
        <Txt k="progress.col.type" className="sheet-th" />
        <Txt k="progress.col.stage" className="sheet-th" />
        <Txt k="progress.col.progress" className="sheet-th" />
        <Txt k="progress.col.updated" className="sheet-th" />
        <Txt k="progress.col.files" className="sheet-th" />
        <span className="sheet-th" />
      </div>
      {items.map((entry, index) => <div key={entry.id} role="row" className={`sheet-row ${selected === entry.id ? 'is-selected' : ''}`}
        tabIndex={edit ? -1 : 0}
        onClick={() => { setSelected(entry.id); if (!edit) onOpen(entry.id); }}
        onKeyDown={event => { if (!edit && event.key === 'Enter') onOpen(entry.id); }}>
        <span className="sheet-num">{index + 2}</span>
        <span className="sheet-td strong">{cell(entry.id, 'title', entry.title)}</span>
        <span className="sheet-td">{cell(entry.id, 'type', entry.type)}</span>
        <span className="sheet-td">{cell(entry.id, 'stage', entry.stage)}</span>
        <span className="sheet-td sheet-progress">
          <i style={{ width: `${entry.progress}%` }} />
          {edit
            ? <input className="sheet-input num" type="number" min={0} max={100} value={entry.progress} aria-label="Progress percent" onClick={event => event.stopPropagation()} onChange={event => update(entry.id, { progress: Math.max(0, Math.min(100, Number(event.target.value) || 0)) })} />
            : <b>{entry.progress}%</b>}
        </span>
        <span className="sheet-td">{edit
          ? <input className="sheet-input" type="date" value={entry.updated} aria-label="Updated" onClick={event => event.stopPropagation()} onChange={event => update(entry.id, { updated: event.target.value })} />
          : entry.updated || '—'}</span>
        <span className="sheet-td">{pad(entry.media.length)}</span>
        <span className="sheet-td sheet-actions">
          <button type="button" className="sheet-open" onClick={event => { event.stopPropagation(); onOpen(entry.id); }}><Txt k="progress.open" /></button>
          {edit && <>
            <button type="button" title="Move up" disabled={index === 0} onClick={event => { event.stopPropagation(); move(index, -1); }}>▲</button>
            <button type="button" title="Move down" disabled={index === items.length - 1} onClick={event => { event.stopPropagation(); move(index, 1); }}>▼</button>
            <button type="button" title="Delete row" className="danger" onClick={event => { event.stopPropagation(); edit.onChange(items.filter(other => other.id !== entry.id)); }}>✕</button>
          </>}
        </span>
      </div>)}
      {!items.length && <div className="sheet-row sheet-empty"><span className="sheet-num">2</span><Txt k="progress.empty" className="sheet-td" /></div>}
    </div>
    {edit && <button type="button" className="sheet-add" onClick={() => edit.onChange([...items, newProgressItem()])}>＋ ADD ROW</button>}
  </div>;
}

function ProgressPage({ item, resolve, animate, edit, onBack }: {
  item: ProgressItem; resolve: (ref: string) => string | null; animate: boolean;
  edit?: ProgressEdit & { update: (patch: Partial<ProgressItem>) => void }; onBack: () => void;
}) {
  const { t } = useText();
  const [zoom, setZoom] = useState<string | null>(null);
  const [link, setLink] = useState('');
  useEffect(() => {
    if (!zoom) return;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setZoom(null); } };
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true);
  }, [zoom]);
  const firstVideo = item.media.find(ref => ref.startsWith('youtube:'));
  const setMedia = (media: string[]) => edit?.update({ media });
  const addLink = () => { const id = youtubeId(link); if (id) { setMedia([...item.media, `youtube:${id}`]); setLink(''); } };

  return <div className="wip-page">
    <div className="wip-head">
      <button type="button" className="wip-back" onClick={onBack}><Txt k="progress.back" /></button>
      <span className="wip-stage">{item.stage} // {item.progress}%</span>
    </div>
    {edit
      ? <input className="wip-title edit" value={item.title} aria-label="Title" onChange={event => edit.update({ title: event.target.value })} />
      : <h3 className="wip-title">{item.title}</h3>}
    <div className="wip-bar"><i style={{ width: `${item.progress}%` }} /></div>
    {edit
      ? <textarea className="wip-note edit" value={item.note} placeholder="A few lines about where this is at." rows={3} onChange={event => edit.update({ note: event.target.value })} />
      : item.note && <p className="wip-note">{item.note}</p>}

    <div className={`wip-gallery ${edit ? 'is-editing' : ''}`} data-drop-zone={edit ? `progress:${item.id}` : undefined} data-drop-accepts={edit ? 'media files' : undefined}>
      {item.media.map((ref, index) => {
        const yt = ref.startsWith('youtube:') ? ref.slice(8) : null;
        const url = yt ? null : resolve(ref);
        const kind = yt ? 'youtube' : mediaKind(nameOf(ref));
        return <figure key={`${ref}-${index}`} className={`wip-tile kind-${kind}`} data-drop-index={edit ? index : undefined}>
          {kind === 'image' && url && <button type="button" className="wip-zoom" onClick={() => setZoom(url)} aria-label={`Enlarge ${nameOf(ref)}`}><img src={url} alt={nameOf(ref)} loading="lazy" /></button>}
          {kind === 'video' && url && <video src={url} controls preload="metadata" playsInline />}
          {kind === 'audio' && url && <div className="wip-audio"><span>♪ {nameOf(ref).toUpperCase()}</span><audio src={url} controls preload="metadata" /></div>}
          {kind === 'model' && url && <OrbitViewer url={url} ext={extensionOf(nameOf(ref)) || 'glb'} color="#c8ff2e" animate={animate} compact />}
          {yt && <div className="post-youtube"><iframe src={youtubeEmbedUrl(yt, !edit && ref === firstVideo)} title="YouTube video" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>}
          {!yt && !url && <div className="media-missing">MISSING // {nameOf(ref)}</div>}
          {edit && <figcaption className="wip-tools">
            <button type="button" title="Move earlier" disabled={index === 0} onClick={() => { const next = [...item.media]; next.splice(index - 1, 0, next.splice(index, 1)[0]!); setMedia(next); }}>◂</button>
            <button type="button" title="Move later" disabled={index === item.media.length - 1} onClick={() => { const next = [...item.media]; next.splice(index + 1, 0, next.splice(index, 1)[0]!); setMedia(next); }}>▸</button>
            <button type="button" title="Remove from this page" className="danger" onClick={() => setMedia(item.media.filter((_, other) => other !== index))}>✕</button>
          </figcaption>}
        </figure>;
      })}
      {edit && <div className="wip-drop">
        <b>DROP FILES OR MEDIA TILES HERE</b>
        <span>Images, audio, video and 3D models</span>
        <div className="wip-drop-row">
          {edit.onPick && <button type="button" className="chip-button" onClick={() => edit.onPick!(ref => setMedia([...item.media, ref]))}>Choose from library…</button>}
          <input value={link} placeholder="Paste a YouTube link" aria-label="YouTube link" onChange={event => setLink(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') addLink(); }} />
          <button type="button" className="chip-button" disabled={!youtubeId(link)} onClick={addLink}>Add video</button>
        </div>
      </div>}
      {!edit && !item.media.length && <p className="dim">{t('progress.empty')}</p>}
    </div>
    {zoom && <div className="wip-lightbox" role="dialog" aria-label="Image" onClick={() => setZoom(null)}><img src={zoom} alt="" /><span>CLICK OR ESC TO CLOSE</span></div>}
  </div>;
}
