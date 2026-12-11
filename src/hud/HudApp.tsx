import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useAudioSFX } from '../hooks/useAudioSFX';
import { useEnvironment } from '../hooks/useEnvironment';
import { fallbackProjects, loadProjects } from '../data/projects';
import { loadSiteConfig } from '../data/siteConfig';
import type { SiteConfig } from '../content/media';
import type { SoundName } from '../audio/AudioEngine';
import { HudWindow } from './HudWindow';
import type { WindowMode } from './HudWindow';
import { WorksPanel } from './WorksWindow';
import { AmbientPlayer } from './AmbientPlayer';
import { profile } from './profile';
import { Barcode, GraphicLayer } from './GraphicLayer';
import './hud.css';

const SpaceScene = lazy(() => import('./SpaceScene').then(module => ({ default: module.SpaceScene })));
const sections = [
  { id: 'about', label: 'ABOUT' },
  { id: 'works', label: 'WORKS' },
  { id: 'expertise', label: 'EXPERTISE' },
  { id: 'inquiry', label: 'INQUIRY' },
] as const;
type Section = typeof sections[number]['id'];

const MERIDIANS = 6;
/* Wireframe orb whose meridians turn around a tilted axis, with a gently precessing glowing ring. */
function Logo({ animate }: { animate: boolean }) {
  const meridians = useRef<(SVGEllipseElement | null)[]>([]);
  const ring = useRef<SVGGElement>(null);
  const spark = useRef<SVGEllipseElement>(null);
  useEffect(() => {
    let frame = 0; const start = performance.now();
    const draw = (now: number) => {
      const t = (now - start) / 1000;
      meridians.current.forEach((el, k) => {
        if (!el) return;
        const theta = k * Math.PI / MERIDIANS + t * .45;
        el.setAttribute('rx', (26 * Math.abs(Math.sin(theta))).toFixed(2));
        el.setAttribute('opacity', Math.cos(theta) > 0 ? '.95' : '.3');
      });
      ring.current?.setAttribute('transform', `rotate(${(-18 + Math.sin(t * .5) * 5).toFixed(2)} 48 50)`);
      spark.current?.setAttribute('stroke-dashoffset', String(-(t * 40) % 290));
      if (animate) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [animate]);
  return <svg className="hud-logo" viewBox="0 0 96 96" aria-hidden="true">
    <defs>
      <linearGradient id="ring" x1="0" x2="1"><stop offset="0" stopColor="#7d5cff" /><stop offset=".5" stopColor="#c9d9ff" /><stop offset="1" stopColor="#4f8dff" /></linearGradient>
      <filter id="glow"><feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
    </defs>
    <g fill="none" stroke="#b9c9ea" strokeWidth=".8" transform="rotate(-14 48 46)">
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

function MenuButton({ index, label, active, onClick, onHover }: { index: number; label: string; active: boolean; onClick: () => void; onHover: () => void }) {
  return <div className={`menu-row ${active ? 'is-active' : ''}`}>
    <span className="menu-dot" />
    <button className="hud-btn" aria-expanded={active} onClick={onClick} onMouseEnter={onHover} onFocus={onHover}>
      <svg className="hud-btn-frame" viewBox="0 0 420 66" preserveAspectRatio="none" aria-hidden="true">
        <path className="outer" d="M14 1 H406 L419 14 V52 L406 65 H14 L1 52 V14 Z" />
        <path className="inner" d="M18 6 H400 L413 19 V47 L402 60 H20 L7 47 V19 Z" />
        <path className="tick" d="M398 9 h8 v8 M22 57 h-8 v-8" />
        <path className="sheen" d="M40 1 H190" />
        <path className="sheen low" d="M240 65 H380" />
      </svg>
      <span className="hud-btn-num">{String(index + 1).padStart(2, '0')} //</span><span className="hud-btn-label">{label}</span>
    </button>
    <span className="menu-dot" />
  </div>;
}

function Telemetry({ animate }: { animate: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => { if (!animate) return; const id = setInterval(() => setT(value => value + 1), 900); return () => clearInterval(id); }, [animate]);
  const a = (52.655 + Math.sin(t * .37) * .02).toFixed(3);
  const b = (52.193 + Math.cos(t * .29) * .02).toFixed(3);
  return <div className="hud-telemetry" aria-hidden="true">
    <div className="tel-head"><span>DIGITAL</span><i /><span>COORDINATE</span></div>
    <div className="tel-grid"><span>LAT / LNG /<br />TELEMETRY</span><span className="tel-sep" /><span>: {a}<br />R : {b}</span></div>
    <div className="tel-chip"><i style={{ width: `${60 + Math.sin(t) * 25}%` }} /><span>SUBTL</span><span>{(2140 + (t % 9)).toString()}</span><span>DATA</span></div>
  </div>;
}

function SystemFeed({ animate }: { animate: boolean }) {
  return <div className={`hud-feed hud-box ${animate ? 'is-live' : ''}`} aria-hidden="true">
    <div className="feed-head"><span>SYSTEM FEED</span><i className="feed-hatch" /></div>
    <div className="feed-body">
      <svg viewBox="0 0 110 46" className="feed-glyph"><path d="M4 8 L28 23 L4 38 M22 8 L46 23 L22 38 M64 8 L88 23 L64 38 M82 8 L106 23 L82 38" fill="none" stroke="#7fa6d6" strokeWidth="1.2" opacity=".75" /><path d="M46 23 H64" stroke="#7fa6d6" strokeWidth="1.2" /></svg>
      <div className="feed-bars">{[86, 44, 62, 30, 74, 20].map((w, i) => <i key={i} style={{ width: `${w}%`, animationDelay: `${i * -.7}s` }} />)}</div>
    </div>
  </div>;
}

export function HudApp() {
  const { visible, reducedMotion } = useEnvironment();
  const { engine, status, volume } = useAudioSFX();
  const [projects, setProjects] = useState(fallbackProjects);
  const [open, setOpen] = useState<Section | null>(null);
  const [mode, setMode] = useState<WindowMode>('normal');
  const [config, setConfig] = useState<SiteConfig>({});
  useEffect(() => { void loadProjects().then(setProjects); void loadSiteConfig().then(setConfig); }, []);
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);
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
    const target = sections.find(section => section.id === name);
    if (target) { setOpen(target.id); sound('open'); return true; }
    return false;
  }
  const close = () => { setOpen(null); sound('close'); };

  function panel(id: Section) {
    const title = `SYSTEM://DISPLAY/${id.toUpperCase()}.EXE`;
    const shared = { title, mode, onMode: (next: WindowMode) => { setMode(next); sound(next === 'min' ? 'minimize' : 'confirm'); }, onClose: close };
    if (id === 'works') return <HudWindow {...shared} className="is-works" tag={`${projects.length} FILES`}><WorksPanel projects={projects} animate={animate} config={config} onSound={sound} onCommand={command} /></HudWindow>;
    if (id === 'about') return <HudWindow {...shared}><div className="info-panel">
      <div className="info-main"><p className="dim">LOADING PROFILE... OK</p><h3>{profile.name}</h3><p className="info-role">{profile.role.toUpperCase()}</p>{profile.about.map(text => <p key={text}>{text}</p>)}</div>
      <dl className="info-stats">{profile.stats.map(stat => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}<div><dt>ARCHIVE</dt><dd>{projects.length} PROJECTS</dd></div></dl>
    </div></HudWindow>;
    if (id === 'expertise') return <HudWindow {...shared}><div className="skill-grid">{profile.expertise.map(skill => <div className="skill" key={skill.group}>
      <div className="skill-head"><span>{skill.group}</span><span>{Math.round(skill.level * 100)}%</span></div>
      <div className="skill-bar"><i style={{ width: `${skill.level * 100}%` }} /></div>
      <ul>{skill.items.map(item => <li key={item}>{item}</li>)}</ul>
    </div>)}</div></HudWindow>;
    return <HudWindow {...shared}><div className="info-panel">
      <div className="info-main"><p className="dim">OPENING SECURE CHANNEL...</p><h3>INQUIRY</h3><p>Commissions, collaborations, or just saying hi. Tell me what you are building and when you need it.</p>
        {profile.email ? <a className="hud-cta" href={`mailto:${profile.email}`}>OPEN CHANNEL // {profile.email.toUpperCase()}</a> : <p className="dim">CHANNEL ADDRESS NOT SET // ADD ONE IN profile.ts</p>}
        {profile.links.length > 0 && <ul className="works-tags">{profile.links.map(link => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}</a></li>)}</ul>}
      </div>
      <dl className="info-stats"><div><dt>RESPONSE</dt><dd>~48 HOURS</dd></div><div><dt>AVAILABILITY</dt><dd>{profile.stats.find(stat => stat.label === 'STATUS')?.value ?? 'OPEN'}</dd></div></dl>
    </div></HudWindow>;
  }

  return <main className={`hud ${open ? 'has-open' : ''} ${mode === 'max' && open ? 'has-max' : ''}`}>
    <Suspense fallback={<div className="hud-scene" />}><SpaceScene animate={animate} /></Suspense>
    <div className="hud-grid" aria-hidden="true" />
    <GraphicLayer section={open} sectionIndex={sections.findIndex(section => section.id === open)} projects={projects} />
    <div className="hud-micro m1" aria-hidden="true">NODE_04 // TELEMETRY<br />UPLINK 0.82<br />ACCESS · SEC 3</div>
    <div className="hud-micro m2" aria-hidden="true">MESH_BUFFER<br />INDEX 2048</div>
    <div className="hud-micro m3" aria-hidden="true">SECTOR 7G<br />DRIFT 0.003</div>

    <header className="hud-brand"><Logo animate={animate} /><h1>{profile.name} <span>// PORTFOLIO</span></h1></header>
    <div className="hud-topline" aria-hidden="true"><span>/ /</span>{profile.tagline}<span>/ /</span></div>
    <Telemetry animate={animate} />

    {open ? <>
      <nav className="hud-header" aria-label="Main">
        <div className="header-rail">
          <span className="header-tag">NAV</span>
          {sections.map((section, index) => <button key={section.id} className={`header-tab ${open === section.id ? 'is-active' : ''}`} aria-current={open === section.id ? 'page' : undefined}
            onClick={() => toggle(section.id)} onMouseEnter={() => sound('navigate')}><sup>{String(index + 1).padStart(2, '0')}</sup>{section.label}</button>)}
          <button className="header-close" aria-label="Close section and return to menu" onClick={close}>ESC</button>
        </div>
        <div className="header-sub" aria-hidden="true"><i /><span>SECTION {String(sections.findIndex(section => section.id === open) + 1).padStart(2, '0')} // {open.toUpperCase()}</span><Barcode value={`nav-${open}`} /><i /></div>
      </nav>
      <div className={`hud-stage slot-${open}`} key={open}>{panel(open)}</div>
    </> : <nav className="hud-menu" aria-label="Main">
      {sections.map((section, index) => <MenuButton key={section.id} index={index} label={section.label} active={false} onClick={() => toggle(section.id)} onHover={() => sound('navigate')} />)}
    </nav>}

    <AmbientPlayer animate={animate} />
    <div className="hud-volume">
      <label><span>VOLUME / SOUND</span><input type="range" min={0} max={1} step={.01} value={volume} onChange={event => engine.setVolume(Number(event.target.value))} style={{ ['--v' as string]: `${volume * 100}%` }} /></label>
    </div>
    <SystemFeed animate={animate} />
  </main>;
}
