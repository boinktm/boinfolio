import { useMemo, useState } from 'react';
import type { MediaBlockType } from '../lib/blocks';
import { formatBytes, mediaKind, refName } from '../lib/names';
import type { Studio } from '../useStudio';
import { Dialog } from './Dialogs';
import { AddMedia, MediaThumb } from './MediaDock';

const TITLE: Record<MediaBlockType, string> = { image: 'Choose an image', video: 'Choose a video', audio: 'Choose an audio file', model: 'Choose a 3D model' };

/** Pick one file from the library (or upload / link a new one) for a block or the 3D slot. */
export function MediaPicker({ studio, kind, onPick, onClose }: {
  studio: Studio; kind: MediaBlockType | null; onPick: (ref: string) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const items = useMemo(() => studio.library.filter(item => (!kind || item.kind === kind) && item.name.toLowerCase().includes(query.trim().toLowerCase())), [studio.library, kind, query]);
  const choose = (ref: string) => { onPick(ref); onClose(); };
  return <Dialog title={kind ? TITLE[kind] : 'Choose media'} onClose={onClose}>
    <div className="picker">
      <AddMedia studio={studio} onAdded={refs => {
        const match = refs.find(ref => !kind || mediaKind(refName(ref)) === kind);
        if (match) choose(match);
      }} />
      <input type="search" value={query} placeholder="Search" aria-label="Search media" onChange={event => setQuery(event.target.value)} autoFocus />
      <ul className="picker-grid">
        {items.map(item => <li key={item.ref}>
          <button type="button" onClick={() => choose(item.ref)}>
            <span className="tile-thumb"><MediaThumb item={item} studio={studio} /></span>
            <strong>{item.name}</strong>
            <small>{item.source === 'drive' ? 'Drive' : 'Site folder'} · {formatBytes(item.size)}</small>
          </button>
        </li>)}
        {!items.length && <li className="tray-empty">No {kind ?? 'media'} files yet. Upload one above.</li>}
      </ul>
    </div>
  </Dialog>;
}
