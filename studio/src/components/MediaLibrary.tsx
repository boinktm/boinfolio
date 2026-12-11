import { useMemo, useState } from 'react';
import { GITHUB_FILE_LIMIT, LOCAL_WARN_BYTES, PAGES_LIMIT_BYTES, type ProjectSaveFile } from '../lib/content';
import type { LibraryItem } from '../lib/library';
import { formatBytes } from '../lib/names';
import type { Studio } from '../useStudio';
import { AddMedia, MediaThumb } from './MediaDock';

export function MediaLibrary({ studio, target, onInsert, confirm, onSettings }: {
  studio: Studio;
  target: ProjectSaveFile | null;
  onInsert: (refs: string[]) => void;
  confirm: (text: string) => Promise<boolean>;
  onSettings: () => void;
}) {
  const { library, usage, deleteMedia, moveToDrive, drive, syncDrive, localBytes, driveBytes, busy, backend } = studio;
  const [filter, setFilter] = useState<'all' | 'unused' | 'drive' | 'local'>('all');
  const [query, setQuery] = useState('');
  const [moving, setMoving] = useState(false);

  const items = library.filter(item => (filter === 'all' || (filter === 'unused' ? !usage.has(item.ref) : item.source === filter))
    && item.name.toLowerCase().includes(query.toLowerCase()));
  const local = useMemo(() => library.filter(item => item.source === 'local'), [library]);
  const percent = Math.min(100, (localBytes / PAGES_LIMIT_BYTES) * 100);

  async function move(names: string[]) {
    setMoving(true);
    try { await moveToDrive(names); } finally { setMoving(false); }
  }

  async function remove(item: LibraryItem) {
    const users = usage.get(item.ref);
    const where = item.source === 'drive' ? 'from the library' : 'from the site folder';
    const ok = await confirm(users?.length
      ? `${item.name} is used in ${users.join(', ')}. Remove it ${where} anyway? Those places will show it as missing.`
      : `Remove ${item.name} ${where}?${item.source === 'drive' && !item.drive?.linked ? ' It is also moved to the Drive bin (you can restore it from Drive for 30 days).' : ''}`);
    if (ok) await deleteMedia(item.ref, item.source === 'drive' && !item.drive?.linked && drive.connected);
  }

  return <section className="panel media-library">
    <header className="panel-head">
      <div>
        <h2>Media library</h2>
        <p>Images, video, audio and 3D models: in Google Drive, or in <code>public/content/media</code>. {target ? <>Insert adds them to <b>{target.title}</b>.</> : 'Open a save to insert media into it.'}</p>
      </div>
      <div className="panel-actions">
        {drive.connected && <button type="button" className="xp-button subtle" disabled={!!busy} onClick={() => void syncDrive()} title="Add files from the Boinkfolio Media folder in Drive that are not listed yet">Sync from Drive</button>}
        {!drive.connected && <button type="button" className="xp-button primary" onClick={onSettings}>Connect Google Drive…</button>}
      </div>
    </header>

    <div className="storage hud-panel">
      <div className="storage-row">
        <span className="storage-label">SITE FOLDER // GITHUB PAGES</span>
        <div className={`meter big ${percent > 80 ? 'hot' : ''}`} title={`${formatBytes(localBytes)} of ${formatBytes(PAGES_LIMIT_BYTES)}`}><span style={{ width: `${Math.max(percent, .5)}%` }} /></div>
        <span className="storage-value">{formatBytes(localBytes)} / 1 GB</span>
      </div>
      <div className="storage-row">
        <span className="storage-label">GOOGLE DRIVE // {drive.connected ? (drive.email ?? 'CONNECTED').toUpperCase() : 'NOT CONNECTED'}</span>
        <div className="meter big drive"><span style={{ width: driveBytes ? '100%' : '0%' }} /></div>
        <span className="storage-value">{formatBytes(driveBytes)} in {library.length - local.length} file{library.length - local.length === 1 ? '' : 's'}</span>
      </div>
      {local.length > 0 && drive.connected && <div className="storage-row action">
        <span>{local.length} file{local.length === 1 ? '' : 's'} ({formatBytes(local.reduce((sum, item) => sum + item.size, 0))}) still in the site folder.</span>
        <button type="button" className="xp-button primary" disabled={moving || !!busy} onClick={async () => {
          if (await confirm(`Upload all ${local.length} local media files to Google Drive, point every save at the Drive copies, and delete them from the site folder? Publish afterwards to make it live.`)) await move(local.map(item => item.name));
        }}>{moving ? 'Moving…' : 'Move all to Drive'}</button>
      </div>}
    </div>

    <AddMedia studio={studio} onAdded={refs => { if (target && refs.length) onInsert(refs); }} />

    <div className="library-filters">
      <input type="search" placeholder="Search files" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search media" />
      <div className="segmented" role="group" aria-label="Filter">
        {(['all', 'drive', 'local', 'unused'] as const).map(option => <button key={option} type="button" aria-pressed={filter === option} onClick={() => setFilter(option)}>
          {option === 'all' ? 'All' : option === 'drive' ? 'Drive' : option === 'local' ? 'Site folder' : 'Unused'}
        </button>)}
      </div>
    </div>

    {!items.length && <p className="empty">{library.length ? 'No files match.' : `No media yet. ${backend?.desktop ? 'Drop' : 'Upload'} images, video, audio or 3D models to add them.`}</p>}
    <ul className="media-grid">
      {items.map(item => {
        const users = usage.get(item.ref) ?? [];
        const heavy = item.source === 'local' && item.size >= LOCAL_WARN_BYTES;
        return <li key={item.ref} className={heavy ? 'heavy' : ''}>
          <div className="thumb"><MediaThumb item={item} studio={studio} /><span className={`tile-source ${item.source}`}>{item.source === 'drive' ? (item.drive?.linked ? 'DRIVE LINK' : 'DRIVE') : 'LOCAL'}</span></div>
          <strong title={item.name}>{item.name}</strong>
          <small>{formatBytes(item.size)} · {users.length ? `Used in ${users.join(', ')}` : 'Unused'}</small>
          {item.source === 'local' && item.size >= GITHUB_FILE_LIMIT && <small className="error-text">Over GitHub's 100 MB limit: move it to Drive to publish.</small>}
          {heavy && item.size < GITHUB_FILE_LIMIT && <small className="warn-text">Large for GitHub Pages. Consider Drive.</small>}
          <div className="row">
            <button type="button" className="xp-button" disabled={!target} onClick={() => onInsert([item.ref])}>{item.kind === 'model' ? 'Add 3D' : 'Insert'}</button>
            {item.source === 'local' && drive.connected && <button type="button" className="xp-button subtle" disabled={moving || !!busy} onClick={() => void move([item.name])}>→ Drive</button>}
            {item.source === 'drive' && <button type="button" className="xp-button subtle" onClick={() => void backend?.openUrl(`https://drive.google.com/file/d/${item.drive?.id}/view`)}>Open</button>}
            <button type="button" className="xp-button danger" onClick={() => void remove(item)}>Delete</button>
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
