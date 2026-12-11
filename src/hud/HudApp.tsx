import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useAudioSFX } from '../hooks/useAudioSFX';
import { useEnvironment } from '../hooks/useEnvironment';
import { fallbackProjects, loadProjects } from '../data/projects';
import { loadSiteConfig } from '../data/siteConfig';
import { loadHud } from '../data/hudContent';
import { extensionOf, parseMediaRef, resolveMediaUrl, withBaseUrl, type SiteConfig } from '../content/media';
import { displayOrder, emptyHud, fontStack, isEmail, parseLinks, type HudContent, type TextKey } from '../content/hud';
import type { ProjectSaveFile } from '../types/content';
import type { SoundName } from '../audio/AudioEngine';
import { HudWindow } from './HudWindow';
import type { WindowMode } from './HudWindow';
import { WorksPanel, type WorksEdit } from './WorksWindow';
import { ProgressPanel, type ProgressEdit } from './ProgressPanel';
import { AmbientPlayer } from './AmbientPlayer';
import { Barcode, GraphicLayer } from './GraphicLayer';
import { SiteTextProvider, Txt, useText } from './SiteText';
import './fontFaces';
import './hud.css';

const SpaceScene = lazy(() => import('./SpaceScene').then(module => ({ default: module.SpaceScene })));
const Globe = lazy(() => import('./Globe').then(module => ({ default: module.Globe })));

export const SECTIONS = [
  { id: 'about', label: 'nav.about', window: 'window.about' },
  { id: 'works', label: 'nav.works', window: 'window.works' },
  { id: 'progress', label: 'nav.progress', window: 'window.progress' },
  { id: 'inquiry', label: 'nav.inquiry', window: 'window.inquiry' },
] as const satisfies readonly { id: string; label: TextKey; window: TextKey }[];
export type Section = typeof SECTIONS[number]['id'];

const MERIDIANS = 6;
/* Wireframe orb whose meridians turn around a tilted axis, with a gently precessing glowing ring. */
function Logo({ animate, speed, tilt }: { animate: boolean; speed: number; tilt: number }) {
  const meridians = useRef<(SVGEllipseElement | null)[]>([]);
  const ring = useRef<SVGGElement>(null);
  const spark = useRef<SVGEllipseElement>(null);
  useEffect(() => {
    let frame = 0; const start = performance.now();
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      meridians.current.forEach((el, k) => {
        if (!el) return;
        const theta = k * Math.PI / MERIDIANS + t * .45 * speed;
        el.setAttribute('rx', (26 * Math.abs(Math.sin(theta))).toFixed(2));
        el.setAttribute('opacity', Math.cos(theta) > 0 ? '.95' : '.3');
      });
      ring.current?.setAttribute('transform', `rotate(${(-18 + Math.sin(t * .5) * 5).toFixed(2)} 48 50)`);
      spark.current?.setAttribute('stroke-dashoffset', String(-(t * 40) % 290));
      if (animate) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [animate, speed]);
  return <svg className="hud-logo" viewBox="0 0 96 96" aria-hidden="true">
    <defs>
      <linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="#7d5cff" /><stop offset=".5" stopColor="#c9d9ff" /><stop offset="1" stopColor="#4f8dff" /></linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
    <g fill="none" stroke="#b9c9ea" strokeWidth=".8" transform={`rotate(${-tilt} 48 46)`}>
      <circle cx="48" cy="46" r="26" opacity=".9" />
      {[-18, -9, 0, 9, 18].map(y => <ellipse key={y} cx="48" cy={46 + y} rx={Math.sqrt(26 * 26 - y * y)} ry={3.2} opacity=".7" />)}
      {Array.from({ length: MERIDIANS }, (_, k) => <ellipse key={k} ref={el => { meridians.current[k] = el; }} cx="48" cy="46" rx={26 * Math.abs(Math.sin(k * Math.PI / MERIDIANS))} ry="26" />)}
    </g>
    <g ref={ring} transform="rotate(-18 48 50)">
      <ellipse cx="48" cy="50" rx="44" ry="13" fill="none" stroke="url(#ring)" strokeWidth="3" filter="url(#glow)" />
      <ellipse ref={spark} cx="48" cy="50" rx="44" ry="13" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeDasharray="22 268" strokeLinecap="round" opacity=".9" />
    </g>
  </svg>;
}

/** A <button> on the site; a div in the editor, where a button would swallow typing. */
function Press({ editing, className, onClick, onMouseEnter, onFocus, children, label, current, expanded }: {
  editing: boolean; className: string; onClick: () => void; onMouseEnter?: () => void; onFocus?: () => void; children: ReactNode;
  label?: string; current?: boolean; expanded?: boolean;
}) {
  if (editing) return <div className={className} role="button" tabIndex={-1} aria-label={label} onClick={onClick} onMouseEnter={onMouseEnter}>{children}</div>;
  return <button type="button" className={className} aria-label={label} aria-current={current ? 'page' : undefined} aria-expanded={expanded} onClick={onClick} onMouseEnter={onMouseEnter} onFocus={onFocus}>{children}</button>;
}

function MenuButton({ index, label, editing, onClick, onHover }: { index: number; label: TextKey; editing: boolean; onClick: () => void; onHover: () => void }) {
  return <div className="menu-row">
    <span className="menu-dot" />
    <Press editing={editing} className="hud-btn" expanded={false} onClick={onClick} onMouseEnter={onHover} onFocus={onHover}>
      <svg className="hud-btn-frame" viewBox="0 0 420 66" preserveAspectRatio="none" aria-hidden="true">
        <path className="outer" d="M14 1 H406 L419 14 V52 L406 65 H14 L1 52 V14 Z" />
        <path className="inner" d="M18 6 H400 L413 19 V47 L402 60 H20 L7 47 V19 Z" />
        <path className="tick" d="M398 9 h8 v8 M22 57 h-8 v-8" />
        <path className="sheen" d="M40 1 H190" />
        <path className="sheen low" d="M240 65 H380" />
      </svg>
      <span className="hud-btn-num">{String(index + 1).padStart(2, '0')} //</span><Txt k={label} className="hud-btn-label" />
    </Press>
    <span className="menu-dot" />
  </div>;
}

function Telemetry({ animate }: { animate: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => { if (!animate) return; const id = setInterval(() => setT(value => value + 1), 900); return () => clearInterval(id); }, [animate]);
  const a = (52.655 + Math.sin(t * .37) * .02).toFixed(3);
  const b = (52.193 + Math.cos(t * .29) * .02).toFixed(3);
  return <div className="hud-telemetry">
    <div className="tel-head"><Txt k="telemetry.left" /><i /><Txt k="telemetry.right" /></div>
    <div className="tel-grid" aria-hidden="true"><span>LAT / LNG /<br />TELEMETRY</span><span className="tel-sep" /><span>: {a}<br />R : {b}</span></div>
    <div className="tel-chip" aria-hidden="true"><i style={{ width: `${60 + Math.sin(t) * 25}%` }} /><span>SUBTL</span><span>{(2140 + (t % 9)).toString()}</span><span>DATA</span></div>
  </div>;
}

function SystemFeed({ animate }: { animate: boolean }) {
  return <div className={`hud-feed hud-box ${animate ? 'is-live' : ''}`}>
    <div className="feed-head"><Txt k="feed.title" /><i className="feed-hatch" /></div>
    <div className="feed-body" aria-hidden="true">
      <svg viewBox="0 0 110 46" className="feed-glyph"><path d="M4 8 L28 23 L4 38 M22 8 L46 23 L22 38 M64 8 L88 23 L64 38 M82 8 L106 23 L82 38" fill="none" stroke="#7fa6d6" strokeWidth="1.2" opacity=".75" /><path d="M46 23 H64" stroke="#7fa6d6" strokeWidth="1.2" /></svg>
      <div className="feed-bars">{[86, 44, 62, 30, 74, 20].map((w, i) => <i key={i} style={{ width: `${w}%`, animationDelay: `${i * -.7}s` }} />)}</div>
    </div>
  </div>;
}

function Stats({ keys, editing, vars }: { keys: [TextKey, TextKey][]; editing: boolean; vars?: Record<string, string | number> }) {
  const { t } = useText();
  return <dl className="info-stats">{keys.filter(([label]) => editing || t(label).trim()).map(([label, value]) => <div key={label}>
    <Txt k={label} as="dt" /><Txt k={value} as="dd" vars={vars} />
  </div>)}</dl>;
}

export interface HudEdit {
  setText: (key: TextKey, value: string) => void;
  works: WorksEdit;
  progress: ProgressEdit;
  /** Marks the brand globe as a drop target for a 3D model. */
  globeZone?: boolean;
}

export interface HudViewProps {
  projects: ProjectSaveFile[];
  config: SiteConfig;
  hud: HudContent;
  resolve: (ref: string) => string | null;
  loadArticle: (project: ProjectSaveFile, signal: AbortSignal) => Promise<string>;
  /** Control which section is open (the Studio editor does). */
  section?: Section | null;
  onSection?: (section: Section | null) => void;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  edit?: HudEdit;
}

/** The whole page, given its content. The site and Memory Card Studio both render this. */
export function HudView({ projects, config, hud, resolve, loadArticle, section, onSection, selectedId, onSelect, edit }: HudViewProps) {
  const { visible, reducedMotion } = useEnvironment();
  const { engine, status, volume } = useAudioSFX();
  const [ownOpen, setOwnOpen] = useState<Section | null>(null);
  const open = section !== undefined ? section : ownOpen;
  const setOpen = useCallback((next: Section | null) => { setOwnOpen(next); onSection?.(next); }, [onSection]);
  const [mode, setMode] = useState<WindowMode>('normal');
  const [wip, setWip] = useState<string | null>(null);
  const editing = Boolean(edit);
  useEffect(() => { setWip(null); }, [open]);
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'Escape') setOpen(null);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [setOpen]);
  const animate = visible && !reducedMotion;
  const sound = (name: SoundName) => engine.play(name);
  // Browsers only allow audio after a gesture: unlock on the first click anywhere.
  useEffect(() => {
    if (status === 'running' || status === 'unavailable') return;
    const unlock = () => { void engine.unlock().catch(() => undefined); };
    addEventListener('pointerdown', unlock, { once: true }); return () => removeEventListener('pointerdown', unlock);
  }, [engine, status]);

  function toggle(id: Section) {
    if (open === id) { setOpen(null); sound('close'); return; }
    setOpen(id); setMode('normal'); sound('open');
  }
  function command(name: string) {
    if (name === 'exit' || name === 'quit') { setOpen(null); sound('close'); return true; }
    const target = SECTIONS.find(item => item.id === name || (name === 'expertise' && item.id === 'progress'));
    if (target) { setOpen(target.id); sound('open'); return true; }
    return false;
  }
  const close = () => { setOpen(null); sound('close'); };
  const ordered = displayOrder(projects, hud.folders);
  const textOf = (key: TextKey) => hud.text[key] ?? '';
  const sectionInfo = SECTIONS.find(item => item.id === open);

  function panel(id: Section) {
    const info = SECTIONS.find(item => item.id === id)!;
    const shared = { title: <Txt k={info.window} />, label: textOf(info.window) || info.id, mode, onMode: (next: WindowMode) => { setMode(next); sound(next === 'min' ? 'minimize' : 'confirm'); }, onClose: close };
    if (id === 'works') return <HudWindow {...shared} className="is-works" tag={`${projects.length} FILES`}>
      <WorksPanel projects={projects} folders={hud.folders} animate={animate} config={config} resolve={resolve} loadArticle={loadArticle} onSound={sound} onCommand={command}
        selectedId={selectedId} onSelect={onSelect} edit={edit?.works} />
    </HudWindow>;
    if (id === 'about') return <HudWindow {...shared} framed code="DATA_BLOCK // 01"><div className="info-panel">
      <div className="info-main"><Txt k="about.boot" as="p" className="dim" /><Txt k="about.title" as="h3" /><Txt k="about.role" as="p" className="info-role" />
        <Txt k="about.body" as="div" className="info-body" multiline />
      </div>
      <Stats editing={editing} vars={{ count: projects.length }} keys={[['about.stat1.label', 'about.stat1.value'], ['about.stat2.label', 'about.stat2.value'], ['about.stat3.label', 'about.stat3.value'], ['about.stat4.label', 'about.stat4.value']]} />
    </div></HudWindow>;
    if (id === 'progress') return <HudWindow {...shared} framed wide code="DATA_BLOCK // 03" tag={`${hud.progress.length} ACTIVE`}>
      <div className="progress-panel">
        {!wip && <div className="info-main"><Txt k="progress.boot" as="p" className="dim" /><Txt k="progress.title" as="h3" /><Txt k="progress.intro" as="p" className="progress-intro" multiline /></div>}
        <ProgressPanel items={hud.progress} resolve={resolve} animate={animate} edit={edit?.progress} open={wip} onOpen={next => { setWip(next); sound(next ? 'open' : 'close'); }} />
      </div>
    </HudWindow>;
    const email = textOf('inquiry.email').trim() || '';
    const links = parseLinks(textOf('inquiry.links'));
    return <HudWindow {...shared} framed code="DATA_BLOCK // 04"><div className="info-panel">
      <div className="info-main"><Txt k="inquiry.boot" as="p" className="dim" /><Txt k="inquiry.title" as="h3" /><Txt k="inquiry.body" as="p" multiline />
        {editing
          ? <div className="edit-fields">
            <label><span>EMAIL</span><Txt k="inquiry.email" placeholder="you@example.com" /></label>
            <label><span>BUTTON</span><Txt k="inquiry.button" /></label>
            <label><span>LINKS</span><Txt k="inquiry.links" multiline placeholder={'Instagram | https://instagram.com/you\nYouTube | https://youtube.com/@you'} /></label>
          </div>
          : isEmail(email)
            ? <a className="hud-cta" href={`mailto:${email}`}><Txt k="inquiry.button" /> // {email.toUpperCase()}</a>
            : <Txt k="inquiry.noemail" as="p" className="dim" />}
        {!editing && links.length > 0 && <ul className="works-tags">{links.map(link => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer noopener">{link.label}</a></li>)}</ul>}
      </div>
      <Stats editing={editing} keys={[['inquiry.stat1.label', 'inquiry.stat1.value'], ['inquiry.stat2.label', 'inquiry.stat2.value']]} />
    </div></HudWindow>;
  }

  const globeRef = hud.globe.model ? resolve(hud.globe.model) : null;
  const logo = <Logo animate={animate} speed={hud.globe.spin / .6} tilt={hud.globe.tilt} />;
  const fonts = { '--hud-display': fontStack('display', hud.fonts.display), '--hud-wide': fontStack('wide', hud.fonts.wide), '--hud-mono': fontStack('mono', hud.fonts.mono) } as CSSProperties;
  const centered = open && open !== 'works';

  return <SiteTextProvider hud={hud} edit={edit?.setText}>
    <main className={`hud ${open ? `has-open on-${open}` : ''} ${mode === 'max' && open ? 'has-max' : ''} ${editing ? 'is-editing' : ''}`} style={fonts}>
      <Suspense fallback={<div className="hud-scene" />}><SpaceScene animate={animate} /></Suspense>
      <div className="hud-grid" aria-hidden="true" />
      <GraphicLayer section={open} sectionLabel={sectionInfo ? (hud.text[sectionInfo.label] ?? '').trim() || sectionInfo.id.toUpperCase() : ''} sectionIndex={SECTIONS.findIndex(item => item.id === open)} projects={ordered} />
      <Txt k="micro.1" className="hud-micro m1" multiline />
      <Txt k="micro.2" className="hud-micro m2" multiline />
      <Txt k="micro.3" className="hud-micro m3" multiline />

      <header className="hud-brand">
        <div className={`brand-globe ${edit?.globeZone ? 'is-zone' : ''}`} style={{ '--globe-size': `${hud.globe.size}px` } as CSSProperties} data-drop-zone={edit?.globeZone ? 'globe' : undefined} data-drop-accepts={edit?.globeZone ? 'media files' : undefined} data-drop-media={edit?.globeZone ? 'model' : undefined}>
          {globeRef
            ? <Suspense fallback={logo}><Globe url={globeRef} ext={extensionOf(parseMediaRef(hud.globe.model)?.name ?? '') || 'glb'} spin={hud.globe.spin} tilt={hud.globe.tilt} animate={animate} fallback={logo} /></Suspense>
            : logo}
        </div>
        <h1><Txt k="brand.name" /> <Txt k="brand.suffix" className="brand-suffix" /></h1>
      </header>
      <div className="hud-topline"><span aria-hidden="true">/ /</span><Txt k="brand.tagline" /><span aria-hidden="true">/ /</span></div>
      <Telemetry animate={animate} />

      {open ? <>
        <nav className="hud-header" aria-label="Main">
          <div className="header-rail">
            <Txt k="nav.tag" className="header-tag" />
            {SECTIONS.map((item, index) => <Press key={item.id} editing={editing} className={`header-tab ${open === item.id ? 'is-active' : ''}`} current={open === item.id}
              onClick={() => toggle(item.id)} onMouseEnter={() => sound('navigate')}><sup>{String(index + 1).padStart(2, '0')}</sup><Txt k={item.label} /></Press>)}
            <Press editing={editing} className="header-close" label="Close section and return to menu" onClick={close}><Txt k="nav.close" /></Press>
          </div>
          <div className="header-sub" aria-hidden="true"><i /><span>{textOf('nav.section') || 'SECTION'} {String(SECTIONS.findIndex(item => item.id === open) + 1).padStart(2, '0')} // {(sectionInfo && textOf(sectionInfo.label)) || open.toUpperCase()}</span><Barcode value={`nav-${open}`} /><i /></div>
        </nav>
        <div className={`hud-stage slot-${open} ${centered ? 'is-centered' : ''}`} key={open}>{panel(open)}</div>
      </> : <nav className="hud-menu" aria-label="Main">
        {SECTIONS.map((item, index) => <MenuButton key={item.id} index={index} label={item.label} editing={editing} onClick={() => toggle(item.id)} onHover={() => sound('navigate')} />)}
      </nav>}

      <AmbientPlayer animate={animate} />
      <div className="hud-volume">
        <label><Txt k="volume.label" /><input type="range" min={0} max={1} step={.01} value={volume} onChange={event => engine.setVolume(Number(event.target.value))} style={{ ['--v' as string]: `${volume * 100}%` }} /></label>
      </div>
      <SystemFeed animate={animate} />
    </main>
  </SiteTextProvider>;
}

/** The public site: loads its content from public/content and renders it. */
export function HudApp() {
  const [projects, setProjects] = useState(fallbackProjects);
  const [config, setConfig] = useState<SiteConfig>({});
  const [hud, setHud] = useState<HudContent>(emptyHud);
  useEffect(() => { void loadProjects().then(setProjects); void loadSiteConfig().then(setConfig); void loadHud().then(setHud); }, []);
  const resolve = useCallback((ref: string) => resolveMediaUrl(ref, config), [config]);
  const loadArticle = useCallback(async (project: ProjectSaveFile, signal: AbortSignal) => {
    if (!project.contentFile) return '';
    const response = await fetch(withBaseUrl(`/${project.contentFile.replace(/^\//, '')}`), { signal });
    const text = response.ok ? await response.text() : '';
    return /^\s*<!doctype/i.test(text) ? '' : text;
  }, []);
  return <HudView projects={projects} config={config} hud={hud} resolve={resolve} loadArticle={loadArticle} />;
}
