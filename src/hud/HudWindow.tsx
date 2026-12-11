import type { ReactNode } from 'react';
import { Minus, Square, X } from 'lucide-react';

export type WindowMode = 'normal' | 'min' | 'max';

export function HudWindow({ title, mode, onMode, onClose, children, className = '', tag }: {
  tag?: string; title: string; mode: WindowMode; onMode: (mode: WindowMode) => void; onClose: () => void; children: ReactNode; className?: string;
}) {
  return <section className={`hud-window mode-${mode} ${className}`} role="dialog" aria-label={title}>
    <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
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
