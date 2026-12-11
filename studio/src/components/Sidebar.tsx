import { CAPACITY_KB, type ProjectSaveFile } from '../lib/content';
import { useDnd, useDropZone } from '../lib/dnd';
import type { SaveStatus, Studio } from '../useStudio';

const number = new Intl.NumberFormat('en-US');
const LABEL: Record<NonNullable<SaveStatus>, string> = {
  new: 'Not published', edited: 'Unpublished edits', incoming: 'Newer on GitHub', conflict: 'Changed in both places',
};

export function Sidebar({ studio, onNew }: { studio: Studio; onNew: () => void }) {
  const { registry, active, openTab, moveSave, statusOf, library, changes, setRegistry } = studio;
  const dnd = useDnd();
  useDropZone('saves', (payload, index) => {
    if (payload.kind !== 'save') return;
    const from = registry.findIndex(save => save.id === payload.id);
    if (from === -1) return;
    const next = [...registry];
    const [item] = next.splice(from, 1);
    next.splice(index > from ? index - 1 : index, 0, item!);
    if (next.some((save, i) => save !== registry[i])) setRegistry(next);
  });
  const overIndex = dnd.over?.zone === 'saves' ? dnd.over.index : null;
  const draggingId = dnd.drag?.payload.kind === 'save' ? dnd.drag.payload.id : null;
  const used = registry.reduce((sum, save) => sum + Math.max(0, save.sizeKB), 0);
  const percent = Math.min(100, (used / CAPACITY_KB) * 100);
  const pendingCount = changes.length;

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

    <button type="button" className="xp-button primary new-save" onClick={onNew}>＋ New save</button>

    <span className="section-label">Saves</span>

    <nav className="save-list" aria-label="Saves" data-drop-zone="saves" data-drop-accepts="save" data-autoscroll>
      {registry.map((save, index) => <SaveRow
        key={save.id}
        index={index}
        save={save}
        lifted={draggingId === save.id}
        dropBefore={overIndex === index}
        onDragStart={event => dnd.begin(event, { kind: 'save', id: save.id, label: save.title || 'Untitled save' })}
        status={statusOf(save)}
        selected={active === `save:${save.id}`}
        first={index === 0}
        last={index === registry.length - 1}
        onOpen={() => openTab(`save:${save.id}`)}
        onMove={offset => moveSave(save.id, offset)}
      />)}
      {overIndex === registry.length && <div className="drop-line" aria-hidden="true" />}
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

function SaveRow({ save, index, status, selected, first, last, lifted, dropBefore, onOpen, onMove, onDragStart }: {
  save: ProjectSaveFile; index: number; status: SaveStatus; selected: boolean; first: boolean; last: boolean;
  lifted: boolean; dropBefore: boolean;
  onOpen: () => void; onMove: (offset: number) => void; onDragStart: (event: React.PointerEvent) => void;
}) {
  return <div className={`save-row ${selected ? 'selected' : ''} ${lifted ? 'is-lifted' : ''}`} data-drop-index={index}>
    {dropBefore && <div className="drop-line" aria-hidden="true" />}
    <button type="button" className="save-open" onClick={onOpen} onPointerDown={onDragStart}>
      <span className="save-chip" style={{ '--chip': save.iconColor } as React.CSSProperties} aria-hidden="true" />
      <span className="save-text">
        <strong>{save.title || 'Untitled save'}</strong>
        <small>{save.category} · {number.format(save.sizeKB)} KB</small>
      </span>
      {status && <span className={`badge ${status}`} title={LABEL[status]}>{LABEL[status]}</span>}
    </button>
    <span className="reorder">
      <button type="button" aria-label={`Move ${save.title} up`} disabled={first} onClick={() => onMove(-1)}>▲</button>
      <button type="button" aria-label={`Move ${save.title} down`} disabled={last} onClick={() => onMove(1)}>▼</button>
    </span>
  </div>;
}
