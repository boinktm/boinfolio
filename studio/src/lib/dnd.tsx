/**
 * Drag and drop with pointer events.
 *
 * The desktop app lets Windows deliver file drops to Rust, and on Windows that
 * switches off HTML5 drag and drop inside the page. So everything you can drag
 * in the editor (media tiles, blocks, new-block buttons, saves) uses pointer
 * events instead, and files dropped from Explorer are routed through the same
 * drop zones by position.
 *
 * Drop zones are plain elements:
 *   data-drop-zone="blocks:<saveId>"   a list; children carry data-drop-index
 *   data-drop-accepts="media block new-block files"
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MediaKind } from './names';
import type { BlockType } from './blocks';

export type DragPayload =
  | { kind: 'media'; ref: string; name: string; mediaKind: MediaKind; label: string }
  | { kind: 'block'; id: string; label: string }
  | { kind: 'new-block'; type: BlockType; label: string }
  | { kind: 'save'; id: string; label: string }
  | { kind: 'files'; files: readonly (string | File)[]; label: string };

export interface DropTarget { zone: string; index: number }
type Handler = (payload: DragPayload, index: number) => void;

interface DragState { payload: DragPayload; x: number; y: number }

interface Dnd {
  drag: DragState | null;
  over: DropTarget | null;
  /** Begin a possible drag from a pointerdown; it starts once the pointer moves a few pixels. */
  begin: (event: React.PointerEvent, payload: DragPayload) => void;
  register: (zone: string, handler: Handler) => () => void;
  /** For drops that do not come from the pointer (files from Explorer). */
  hoverAt: (x: number, y: number, payload: DragPayload | null) => void;
  dropAt: (x: number, y: number, payload: DragPayload) => boolean;
}

const Context = createContext<Dnd | null>(null);

function accepts(zone: HTMLElement, payload: DragPayload): boolean {
  const list = (zone.dataset.dropAccepts ?? '').split(/\s+/);
  if (!list.includes(payload.kind)) return false;
  // Kind filters such as data-drop-media="model" narrow what a slot takes.
  const only = zone.dataset.dropMedia;
  if (only && payload.kind === 'media') return only.split(/\s+/).includes(payload.mediaKind);
  return true;
}

export function findTarget(x: number, y: number, payload: DragPayload): DropTarget | null {
  let element = document.elementFromPoint(x, y) as HTMLElement | null;
  while (element) {
    const zone = element.closest<HTMLElement>('[data-drop-zone]');
    if (!zone) return null;
    if (accepts(zone, payload)) {
      const items = [...zone.querySelectorAll<HTMLElement>(':scope > [data-drop-index]')];
      if (!items.length) return { zone: zone.dataset.dropZone!, index: 0 };
      let index = items.length;
      for (const item of items) {
        const rect = item.getBoundingClientRect();
        if (y < rect.top + rect.height / 2) { index = Number(item.dataset.dropIndex); break; }
      }
      return { zone: zone.dataset.dropZone!, index };
    }
    element = zone.parentElement;
  }
  return null;
}

function autoScroll(x: number, y: number) {
  const under = document.elementFromPoint(x, y) as HTMLElement | null;
  const scroller = under?.closest<HTMLElement>('[data-autoscroll]');
  if (!scroller) return;
  const rect = scroller.getBoundingClientRect();
  const edge = 70;
  if (y < rect.top + edge) scroller.scrollTop -= Math.ceil((rect.top + edge - y) / 5);
  else if (y > rect.bottom - edge) scroller.scrollTop += Math.ceil((y - (rect.bottom - edge)) / 5);
}

export function DragProvider({ children }: { children: ReactNode }) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const [over, setOver] = useState<DropTarget | null>(null);
  const handlers = useRef(new Map<string, Handler>());
  const pointer = useRef({ x: 0, y: 0 });

  const register = useCallback((zone: string, handler: Handler) => {
    handlers.current.set(zone, handler);
    return () => { if (handlers.current.get(zone) === handler) handlers.current.delete(zone); };
  }, []);

  const hoverAt = useCallback((x: number, y: number, payload: DragPayload | null) => {
    setOver(payload ? findTarget(x, y, payload) : null);
  }, []);

  const dropAt = useCallback((x: number, y: number, payload: DragPayload) => {
    const target = findTarget(x, y, payload);
    setOver(null);
    if (!target) return false;
    const handler = handlers.current.get(target.zone);
    if (!handler) return false;
    handler(payload, target.index);
    return true;
  }, []);

  const begin = useCallback((event: React.PointerEvent, payload: DragPayload) => {
    if (event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let started = false;
    let frame = 0;
    const tick = () => { autoScroll(pointer.current.x, pointer.current.y); frame = requestAnimationFrame(tick); };
    const move = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      if (!started) {
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 5) return;
        started = true;
        document.body.classList.add('is-dragging');
        frame = requestAnimationFrame(tick);
      }
      e.preventDefault();
      setDrag({ payload, x: e.clientX, y: e.clientY });
      setOver(findTarget(e.clientX, e.clientY, payload));
    };
    const end = (e: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape);
      cancelAnimationFrame(frame);
      document.body.classList.remove('is-dragging');
      if (started) {
        // Swallow the click that follows a drag so buttons under the pointer do not fire.
        const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
        dropAt(e.clientX, e.clientY, payload);
      }
      setDrag(null);
      setOver(null);
    };
    const cancel = () => {
      started = false;
      end(new PointerEvent('pointerup'));
    };
    const escape = (k: KeyboardEvent) => { if (k.key === 'Escape') cancel(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape);
  }, [dropAt]);

  const value = useMemo(() => ({ drag, over, begin, register, hoverAt, dropAt }), [drag, over, begin, register, hoverAt, dropAt]);
  return <Context.Provider value={value}>
    {children}
    {drag && <div className="drag-ghost" style={{ transform: `translate(${drag.x + 14}px, ${drag.y + 10}px)` }}>{drag.payload.label}</div>}
  </Context.Provider>;
}

export function useDnd(): Dnd {
  const value = useContext(Context);
  if (!value) throw new Error('useDnd needs a DragProvider');
  return value;
}

/** Register a drop handler for a zone while the component is mounted. */
export function useDropZone(zone: string, handler: Handler) {
  const { register } = useDnd();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => register(zone, (payload, index) => latest.current(payload, index)), [zone, register]);
}
