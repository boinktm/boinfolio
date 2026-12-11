import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { ProjectSaveFile } from '../types/content';
import { Txt, useText } from './SiteText';

/* Deterministic barcode from any string. */
export function Barcode({ value, height = 26, className = '' }: { value: string; height?: number; className?: string }) {
  const bars = useMemo(() => {
    let seed = 0; for (const char of value) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    const list: { x: number; w: number }[] = []; let x = 0;
    for (let i = 0; i < 34; i++) { seed = (seed * 1103515245 + 12345) >>> 0; const w = 1 + (seed >>> 16) % 3; if (i % 2 === 0) list.push({ x, w }); x += w; }
    return { list, width: x };
  }, [value]);
  return <svg className={`barcode ${className}`} viewBox={`0 0 ${bars.width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
    {bars.list.map(bar => <rect key={bar.x} x={bar.x} y={0} width={bar.w} height={height} />)}
  </svg>;
}

export function Sticker({ children, tone = 'acid', className = '' }: { children: React.ReactNode; tone?: 'acid' | 'magenta' | 'bone' | 'signal'; className?: string }) {
  return <span className={`sticker tone-${tone} ${className}`}>{children}</span>;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Measure how wide the big number is per unit of font size, so the CSS can fit
 * it into the gap beside the open window whatever font is chosen. Re-measures
 * when the number's size changes (a font loading or being switched).
 */
function useNumberFit() {
  const observer = useRef<ResizeObserver | null>(null);
  useEffect(() => () => observer.current?.disconnect(), []);
  return useCallback((element: HTMLSpanElement | null) => {
    observer.current?.disconnect();
    if (!element || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const size = parseFloat(getComputedStyle(element).fontSize);
      const width = element.offsetWidth; // layout size, unaffected by any scaling of the page
      if (!size || !width) return;
      const ratio = (width / size).toFixed(3);
      if (element.style.getPropertyValue('--num-ratio') !== ratio) element.style.setProperty('--num-ratio', ratio);
    };
    observer.current = new ResizeObserver(measure);
    observer.current.observe(element);
    measure();
  }, []);
}

export function GraphicLayer({ section, sectionLabel, sectionIndex, projects }: { section: string | null; sectionLabel: string; sectionIndex: number; projects: ProjectSaveFile[] }) {
  const { t } = useText();
  const fitNumber = useNumberFit();
  const ticker = [`${t('brand.name')} ${t('brand.suffix')}`, t('brand.tagline'), ...projects.map(project => project.title.trim()).filter(Boolean), t('ticker.extra')].join('   ///   ');
  return <div className="graphic-layer" aria-hidden="true">
    <div className="halftone ht-a" /><div className="halftone ht-b" />
    {(['tl', 'tr', 'bl', 'br'] as const).map(corner => <svg key={corner} className={`reg-mark ${corner}`} viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" /><path d="M12 0v24M0 12h24" /></svg>)}

    <div className="edge-label left"><Txt k="edge.left1" /><i /><Txt k="edge.left2" /><i /><Txt k="edge.left3" /><Txt k="edge.left4" as="b" /></div>
    <div className="edge-label right"><Txt k="edge.right1" /><i /><Txt k="edge.right2" /><Barcode value="edge-right" height={14} /></div>

    <div className={`big-index ${section ? 'is-on' : ''}`} key={section ?? 'idle'}>
      <span className="big-num" ref={fitNumber}>{section ? pad(sectionIndex + 1) : '00'}</span>
      <span className="big-caption"><Sticker tone={section ? 'acid' : 'bone'}>{section ? `${t('nav.section')} // ${sectionLabel}` : t('nav.standby')}</Sticker><Barcode value={section ?? 'idle'} /></span>
    </div>

    <div className="sticker-cluster">
      <Sticker tone="acid"><Txt k="sticker.1" /></Sticker>
      <Sticker tone="magenta"><Txt k="sticker.2" /></Sticker>
      <span className="hazard" />
      <Txt k="sticker.note" className="cluster-note" multiline />
    </div>

    <div className="ticker"><div className="ticker-track"><span>{ticker}   ///   </span><span>{ticker}   ///   </span></div></div>
  </div>;
}
