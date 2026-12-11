import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, PointerEvent, ReactNode } from 'react';
import { Minus, Square, Copy, X, Disc3 } from 'lucide-react';
import { windowTitle } from '../../hooks/windowState';
import type { DesktopWindow, WindowAction, Viewport } from '../../hooks/windowState';
import { useAudioSFX } from '../../hooks/useAudioSFX';

const TITLEBAR = 32, FRAME_X = 6, FRAME_Y = 3;
/** Windows that open sized to what they hold rather than to a fixed preset. */
export function fitsContent(id: string) { return id === 'save' || id.startsWith('save:') || id.startsWith('save-'); }
interface Props { window: DesktopWindow; active: boolean; order: number; viewport: Viewport; dispatch: Dispatch<WindowAction>; children: ReactNode; }
export function WindowFrame({ window: entry, active, order, viewport, dispatch, children }: Props) {
  const title = windowTitle(entry);
  const { engine } = useAudioSFX();
  const frame = useRef<HTMLElement>(null);
  const gesture = useRef<{ x: number; y: number; bounds: DesktopWindow['bounds']; resize: boolean } | null>(null);
  useEffect(() => { if (active && !entry.minimized && !frame.current?.contains(document.activeElement)) frame.current?.focus({ preventScroll: true }); }, [active, entry.minimized]);
  const bounds = entry.maximized ? { x: 0, y: 0, ...viewport } : entry.bounds;
  // Save windows open sized to their content. Fitting stops once the person resizes the window themselves.
  const content = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const latest = useRef(entry.bounds);
  latest.current = entry.bounds;
  const [userSized, setUserSized] = useState(false);
  const fitting = fitsContent(entry.id) && !userSized && !entry.maximized && !entry.minimized;
  useLayoutEffect(() => {
    const inner = measure.current, scroller = content.current;
    if (!fitting || !inner || !scroller) return;
    const fit = () => {
      const scrollbar = scroller.offsetWidth - scroller.clientWidth;
      const width = Math.ceil(inner.offsetWidth + scrollbar + FRAME_X);
      const height = Math.ceil(inner.offsetHeight + TITLEBAR + FRAME_Y);
      const current = latest.current;
      if (Math.abs(current.width - width) > 1 || Math.abs(current.height - height) > 1) dispatch({ type: 'bounds', id: entry.id, bounds: { ...current, width, height } });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(inner);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [fitting, entry.id, dispatch, viewport.width, viewport.height]);
  function begin(event: PointerEvent<HTMLElement>, resize = false) {
    if (event.button !== 0 || entry.maximized || (event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    if (resize) setUserSized(true);
    gesture.current = { x: event.clientX, y: event.clientY, bounds: entry.bounds, resize };
  }
  function move(event: PointerEvent<HTMLElement>) {
    const start = gesture.current;
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    dispatch({ type: 'bounds', id: entry.id, bounds: start.resize ? { ...start.bounds, width: start.bounds.width + dx, height: start.bounds.height + dy } : { ...start.bounds, x: start.bounds.x + dx, y: start.bounds.y + dy } });
  }
  function action(type: 'close' | 'minimize' | 'maximize') {
    engine.play(type === 'maximize' ? 'open' : type);
    dispatch({ type, id: entry.id });
  }
  return <section ref={frame} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={`title-${entry.id}`} hidden={entry.minimized}
    className={`xp-window ${active ? 'active' : ''} ${entry.maximized ? 'maximized' : ''}`} style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height, zIndex: order + 10 }}
    onPointerDownCapture={() => { if (!active) dispatch({ type: 'focus', id: entry.id }); }}
    onFocusCapture={() => { if (!active) dispatch({ type: 'focus', id: entry.id }); }}>
    <header className="xp-titlebar" tabIndex={0} aria-label={`${title}. Arrow keys move; Shift and arrow keys resize.`}
      onPointerDown={event => begin(event)} onPointerMove={move} onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }} onLostPointerCapture={() => { gesture.current = null; }}
      onDoubleClick={event => { if (!(event.target as HTMLElement).closest('button')) action('maximize'); }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || entry.maximized || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
        const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0;
        if (event.shiftKey) setUserSized(true);
        dispatch({ type: 'bounds', id: entry.id, bounds: event.shiftKey ? { ...entry.bounds, width: entry.bounds.width + dx, height: entry.bounds.height + dy } : { ...entry.bounds, x: entry.bounds.x + dx, y: entry.bounds.y + dy } });
      }}>
      <Disc3 size={17} /><h2 id={`title-${entry.id}`}>{title}</h2>
      <div className="window-buttons"><button aria-label={`Minimize ${title}`} onClick={() => action('minimize')}><Minus size={16} /></button><button aria-label={`${entry.maximized ? 'Restore' : 'Maximize'} ${title}`} onClick={() => action('maximize')}>{entry.maximized ? <Copy size={14} /> : <Square size={14} />}</button><button className="close-button" aria-label={`Close ${title}`} onClick={() => action('close')}><X size={19} /></button></div>
    </header>
    <div ref={content} className="window-content">{fitsContent(entry.id) ? <div ref={measure} className={fitting ? 'window-fit fitting' : 'window-fit'}>{children}</div> : children}</div>
    {!entry.maximized && <div className="resize-grip" aria-hidden="true" onPointerDown={event => begin(event, true)} onPointerMove={move} onPointerUp={() => { gesture.current = null; }} onPointerCancel={() => { gesture.current = null; }} onLostPointerCapture={() => { gesture.current = null; }} />}
  </section>;
}
