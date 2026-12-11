import { useState } from 'react';
import { groupByFolder } from '../../../src/content/hud';
import { CAPACITY_KB, type ProjectSaveFile } from '../lib/content';
import { useDnd, useDropZone } from '../lib/dnd';
import type { SaveStatus, Studio } from '../useStudio';

const number = new Intl.NumberFormat('en-US');
const LABEL: Record<NonNullable<SaveStatus>, string> = {
  new: 'Not published', edited: 'Unpublished edits', incoming: 'Newer on GitHub', conflict: 'Changed in both places',
};
const zoneOf = (folder: string | null) => `folder:${folder ?? ''}`;

export function Sidebar({ studio, onNew }: { studio: Studio; onNew: () => void }) {
  const { registry, active, openTab, library, changes, hud, createFolder } = studio;
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [naming, setNaming] = useState<string | null>(null);
  const used = registry.reduce((sum, save) => sum + Math.max(0, save.sizeKB), 0);
  const percent = Math.min(100, (used / CAPACITY_KB) * 100);
  const pendingCount = changes.length;
  const groups = groupByFolder(registry, hud.folders);
  const toggle = (folder: string) => setClosed(current => { const next = new Set(current); if (next.has(folder)) next.delete(folder); else next.add(folder); return next; });

  return <aside className="sidebar">
    <div className="card-slot">
      <div className="card-graphic" aria-hidden="true"><i /><b /></div>
      <div>
        <strong>MEMORY CARD</strong>
        <span className="slot-name">Slot 1</span>
        <div className="meter" title={`${number.format(used)} of ${number.format(CAPACITY_KB)} KB`}>
          <span style={{ width: `${percent}%` }} className={used > CAPACITY_KB ? 'over' : ''} />
        </div>
        <small>{number.format(Math.max(0, CAPACITY_KB - used))} KB free</small>
      </div>
    </div>

    <button type="button" className={`site-link ${active === 'site' ? 'selected' : ''}`} onClick={() => openTab('site')}>
      <span className="site-link-icon" aria-hidden="true">◉</span>
      <span><b>Site editor</b><small>Edit the page as visitors see it</small></span>
    </button>

    <button type="button" className="xp-button primary new-save" onClick={onNew}>＋ New save</button>

    <div className="section-row">
      <span className="section-label">Saves</span>
      <button type="button" className="mini-button" onClick={() => setNaming('')} title="Make a folder to group saves on the site">＋ Folder</button>
    </div>
    {naming !== null && <form className="folder-new" onSubmit={event => { event.preventDefault(); if (createFolder(naming)) setNaming(null); }}>
      <input autoFocus value={naming} maxLength={40} placeholder="Folder name" aria-label="New folder name" onChange={event => setNaming(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') setNaming(null); }} onBlur={() => { if (!naming.trim()) setNaming(null); }} />
      <button type="submit" className="mini-button" disabled={!naming.trim()}>Add</button>
    </form>}

    <nav className="save-list" aria-label="Saves" data-autoscroll>
      {groups.map(group => <FolderGroup key={group.folder ?? '(root)'} studio={studio} folder={group.folder} saves={group.items}
        showHeader={group.folder !== null || hud.folders.length > 0}
        collapsed={group.folder !== null && closed.has(group.folder)} onToggle={() => group.folder && toggle(group.folder)}
        first={hud.folders.indexOf(group.folder ?? '') === 0} last={hud.folders.indexOf(group.folder ?? '') === hud.folders.length - 1} />)}
      {!registry.length && <p className="empty">No saves yet. Click New save.</p>}
    </nav>

    <div className="sidebar-links">
      <button type="button" className={active === 'media' ? 'selected' : ''} onClick={() => openTab('media')}>
        <span className="link-icon media-icon" aria-hidden="true" />Media library<span className="count">{library.length}</span>
      </button>
      <button type="button" className={active === 'changes' ? 'selected' : ''} onClick={() => openTab('changes')}>
        <span className="link-icon changes-icon" aria-hidden="true" />Changes &amp; publish
        {pendingCount > 0 && <span className="count hot">{pendingCount}</span>}
      </button>
    </div>
  </aside>;
}

function FolderGroup({ studio, folder, saves, showHeader, collapsed, onToggle, first, last }: {
  studio: Studio; folder: string | null; saves: ProjectSaveFile[]; showHeader: boolean; collapsed: boolean; onToggle: () => void; first: boolean; last: boolean;
}) {
  const { active, openTab, statusOf, placeSave, renameFolderTo, deleteFolder, shiftFolder } = studio;
  const dnd = useDnd();
  const zone = zoneOf(folder);
  const [renaming, setRenaming] = useState<string | null>(null);
  useDropZone(zone, (payload, index) => {
    if (payload.kind !== 'save') return;
    placeSave(payload.id, folder, collapsed ? Number.MAX_SAFE_INTEGER : index);
  });
  const overIndex = dnd.over?.zone === zone ? dnd.over.index : null;
  const draggingId = dnd.drag?.payload.kind === 'save' ? dnd.drag.payload.id : null;
  const isOver = overIndex !== null && draggingId !== null;

  return <div className={`folder-group ${folder === null ? 'is-root' : ''} ${isOver ? 'is-over' : ''}`} data-drop-zone={zone} data-drop-accepts="save">
    {showHeader && (folder === null
      ? <div className="folder-head root"><span className="folder-icon" aria-hidden="true">⌂</span>Top level<span className="count">{saves.length}</span></div>
      : <div className="folder-head">
        <button type="button" className="folder-toggle" aria-expanded={!collapsed} onClick={onToggle} title={collapsed ? 'Open folder' : 'Close folder'}>
          <span className="caret" aria-hidden="true">{collapsed ? '▸' : '▾'}</span><span className="folder-icon" aria-hidden="true">{collapsed ? '🗀' : '🗁'}</span>
        </button>
        {renaming !== null
          ? <form className="folder-rename" onSubmit={event => { event.preventDefault(); if (renameFolderTo(folder, renaming)) setRenaming(null); }}>
            <input autoFocus value={renaming} maxLength={40} aria-label="Folder name" onChange={event => setRenaming(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape') setRenaming(null); }} onBlur={() => { if (renaming.trim() && renaming !== folder) renameFolderTo(folder, renaming); setRenaming(null); }} />
          </form>
          : <button type="button" className="folder-name" onClick={onToggle} onDoubleClick={() => setRenaming(folder)} title="Double-click to rename">{folder}</button>}
        <span className="count">{saves.length}</span>
        <span className="folder-tools">
          <button type="button" aria-label={`Rename ${folder}`} title="Rename" onClick={() => setRenaming(folder)}>✎</button>
          <button type="button" aria-label={`Move ${folder} up`} title="Move folder up" disabled={first} onClick={() => shiftFolder(folder, -1)}>▲</button>
          <button type="button" aria-label={`Move ${folder} down`} title="Move folder down" disabled={last} onClick={() => shiftFolder(folder, 1)}>▼</button>
          <button type="button" className="danger" aria-label={`Delete folder ${folder}`} title="Delete folder (its saves move to the top level)"
            onClick={() => { deleteFolder(folder); studio.say('info', `Deleted the folder “${folder}”. Its saves are at the top level now.`); }}>✕</button>
        </span>
      </div>)}
    {!collapsed && saves.map((save, index) => <SaveRow
      key={save.id}
      index={index}
      save={save}
      nested={folder !== null}
      lifted={draggingId === save.id}
      dropBefore={overIndex === index}
      onDragStart={event => dnd.begin(event, { kind: 'save', id: save.id, label: save.title || 'Untitled save' })}
      status={statusOf(save)}
      selected={active === `save:${save.id}`}
      first={index === 0}
      last={index === saves.length - 1}
      onOpen={() => openTab(`save:${save.id}`)}
      onMove={offset => placeSave(save.id, folder, index + offset)}
    />)}
    {!collapsed && overIndex === saves.length && draggingId && <div className="drop-line" aria-hidden="true" />}
    {!collapsed && folder !== null && !saves.length && <p className="folder-empty">Empty. Drag saves here.</p>}
  </div>;
}

function SaveRow({ save, index, status, selected, first, last, lifted, dropBefore, nested, onOpen, onMove, onDragStart }: {
  save: ProjectSaveFile; index: number; status: SaveStatus; selected: boolean; first: boolean; last: boolean;
  lifted: boolean; dropBefore: boolean; nested: boolean;
  onOpen: () => void; onMove: (offset: number) => void; onDragStart: (event: React.PointerEvent) => void;
}) {
  return <div className={`save-row ${selected ? 'selected' : ''} ${lifted ? 'is-lifted' : ''} ${nested ? 'is-nested' : ''}`} data-drop-index={index}>
    {dropBefore && <div className="drop-line" aria-hidden="true" />}
    <button type="button" className="save-open" onClick={onOpen} onPointerDown={onDragStart} title="Click to open · drag to move into a folder">
      <span className="save-chip" style={{ '--chip': save.iconColor } as React.CSSProperties} aria-hidden="true" />
      <span className="save-text">
        <strong>{save.title || 'Untitled save'}</strong>
        <small>{save.category} · {number.format(save.sizeKB)} KB{save.showModel === false ? ' · 3D off' : ''}</small>
      </span>
      {status && <span className={`badge ${status}`} title={LABEL[status]}>{LABEL[status]}</span>}
    </button>
    <span className="reorder">
      <button type="button" aria-label={`Move ${save.title} up`} disabled={first} onClick={() => onMove(-1)}>▲</button>
      <button type="button" aria-label={`Move ${save.title} down`} disabled={last} onClick={() => onMove(1)}>▼</button>
    </span>
  </div>;
}
