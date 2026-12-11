import type { ReactNode } from 'react';
import { Minus, Square, X } from 'lucide-react';

export type WindowMode = 'normal' | 'min' | 'max';

/**
 * A HUD window. `framed` adds the Y2K / Marathon-style chassis used by the
 * centred info panels: notched corners, hard brackets, tick rails and a code strip.
 */
export function HudWindow({ title, label, mode, onMode, onClose, children, className = '', tag, framed = false, wide = false, code }: {
  tag?: string; title: ReactNode; label: string; mode: WindowMode; onMode: (mode: WindowMode) => void; onClose: () => void; children: ReactNode;
  className?: string; framed?: boolean; wide?: boolean; code?: string;
}) {
  return <section className={`hud-window mode-${mode} ${framed ? 'is-framed' : ''} ${wide ? 'is-wide' : ''} ${className}`} role="dialog" aria-label={label}>
    <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
    {framed && <div className="frame-deco" aria-hidden="true">
      <i className="bracket tl" /><i className="bracket tr" /><i className="bracket bl" /><i className="bracket br" />
      <i className="rail left" /><i className="rail right" />
      <span className="frame-code">{code}</span>
      <span className="frame-blocks"><b /><b /><b /><b /></span>
      <span className="frame-foot"><span>SYS.OK</span><i /><span>{code?.replace(/\D+/g, '') || '00'}-A</span></span>
    </div>}
    <header className="hud-window-bar">
      <h2>{title}</h2>
      <span className="bar-fill" aria-hidden="true"><span className="hazard" />{tag && <span className="sticker tone-acid">{tag}</span>}</span>
      <div className="hud-window-controls">
        <button aria-label={mode === 'min' ? 'Restore window' : 'Minimise window'} onClick={() => onMode(mode === 'min' ? 'normal' : 'min')}><Minus size={14} /></button>
        <button aria-label={mode === 'max' ? 'Restore window size' : 'Maximise window'} onClick={() => onMode(mode === 'max' ? 'normal' : 'max')}><Square size={12} /></button>
        <button aria-label="Close window" onClick={onClose}><X size={15} /></button>
      </div>
    </header>
    {mode !== 'min' && <div className="hud-window-body">{children}</div>}
    <i className="window-notch" aria-hidden="true" />
  </section>;
}
