import { useMemo } from 'react';
import type { ProjectSaveFile } from '../types/content';
import { profile } from './profile';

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

export function GraphicLayer({ section, sectionIndex, projects }: { section: string | null; sectionIndex: number; projects: ProjectSaveFile[] }) {
  const ticker = [`${profile.name} // PORTFOLIO`, profile.tagline, ...projects.map((project, index) => `PROJ_${pad(index + 1)} ${project.title.toUpperCase()}`), 'SIGNAL CLEAR', 'ALL SYSTEMS NOMINAL'].join('   ///   ');
  return <div className="graphic-layer" aria-hidden="true">
    <div className="halftone ht-a" /><div className="halftone ht-b" />
    {(['tl', 'tr', 'bl', 'br'] as const).map(corner => <svg key={corner} className={`reg-mark ${corner}`} viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" /><path d="M12 0v24M0 12h24" /></svg>)}

    <div className="edge-label left"><span>{profile.name}//SYS</span><i /><span>RUNTIME 2.026</span><i /><span>PORTFOLIO ARCHIVE</span><b>Ø7</b></div>
    <div className="edge-label right"><span>NO UNAUTHORISED ACCESS</span><i /><span>SECTOR 7G</span><Barcode value="edge-right" height={14} /></div>

    <div className={`big-index ${section ? 'is-on' : ''}`} key={section ?? 'idle'}>
      <span className="big-num">{section ? pad(sectionIndex + 1) : '00'}</span>
      <span className="big-caption"><Sticker tone={section ? 'acid' : 'bone'}>{section ? `SECTION // ${section.toUpperCase()}` : 'STANDBY // SELECT'}</Sticker><Barcode value={section ?? 'idle'} /></span>
    </div>

    <div className="sticker-cluster">
      <Sticker tone="acid">AUTHORISED</Sticker>
      <Sticker tone="magenta">Ø7</Sticker>
      <span className="hazard" />
      <span className="cluster-note">UNIT B-04<br />{profile.name} SYSTEMS</span>
    </div>

    <div className="ticker"><div className="ticker-track"><span>{ticker}   ///   </span><span>{ticker}   ///   </span></div></div>
  </div>;
}
