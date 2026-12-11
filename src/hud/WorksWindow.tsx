import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ProjectSaveFile } from '../types/content';
import { renderMarkdown, withBaseUrl } from '../content/renderMarkdown';
import { resolveMediaUrl, type SiteConfig } from '../content/media';
import { profile } from './profile';
import { ModelViewer, OrbitViewer } from './ModelViewer';
import { Barcode, Sticker } from './GraphicLayer';

export const codeName = (project: ProjectSaveFile, index: number) =>
  `PROJ_${String(index + 1).padStart(2, '0')}_${project.title.toUpperCase().replace(/['’]/g, '').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

const user = profile.name.toLowerCase();
const prompt = `${profile.name}:\\>`;

/** Mounts a live 3D viewer into every <model> block of a rendered article. */
function InlineModels({ host, html, color, animate }: { host: HTMLElement | null; html: string; color: string; animate: boolean }) {
  const [slots, setSlots] = useState<HTMLElement[]>([]);
  useEffect(() => { setSlots(host ? [...host.querySelectorAll<HTMLElement>('.post-model[data-model-src]')] : []); }, [host, html]);
  return <>{slots.map((slot, index) => createPortal(
    <OrbitViewer url={slot.dataset.modelSrc ?? ''} ext={slot.dataset.modelExt ?? 'glb'} color={color} animate={animate} compact />,
    slot, `model-${index}`,
  ))}</>;
}

export function WorksPanel({ projects, animate, config, onSound, onCommand }: {
  projects: ProjectSaveFile[]; animate: boolean; config: SiteConfig; onSound: (name: 'navigate' | 'confirm' | 'error') => void; onCommand: (command: string) => boolean;
}) {
  const [selected, setSelected] = useState(0);
  const [log, setLog] = useState<string[]>(() => [`LOADED: ${projects.length}_PROJECTS_FOUND...`, 'COMMAND LINE', `DIRECTORY: /USR/${profile.name}/WORKS`, `TYPE "HELP" FOR COMMANDS`]);
  const [input, setInput] = useState('');
  const [post, setPost] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const [postHost, setPostHost] = useState<HTMLDivElement | null>(null);
  const project = projects[Math.min(selected, projects.length - 1)];

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [log]);
  useEffect(() => {
    setPost('');
    if (!project?.contentFile) return;
    const controller = new AbortController();
    fetch(withBaseUrl(`/${project.contentFile.replace(/^\//, '')}`), { signal: controller.signal })
      .then(response => response.ok ? response.text() : '')
      .then(text => setPost(text && !/^\s*<!doctype/i.test(text) ? renderMarkdown(text, { resolve: ref => resolveMediaUrl(ref, config) }) : ''))
      .catch(() => undefined);
    return () => controller.abort();
  }, [project?.contentFile, config]);

  const lines = useMemo(() => projects.map(codeName), [projects]);

  function choose(index: number) { if (index === selected) return; setSelected(index); onSound('navigate'); }
  function listKeys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') { event.preventDefault(); choose((selected + 1) % projects.length); }
    if (event.key === 'ArrowUp') { event.preventDefault(); choose((selected - 1 + projects.length) % projects.length); }
  }
  function run(raw: string) {
    const [command = '', ...rest] = raw.trim().split(/\s+/); const arg = rest.join(' ').toLowerCase();
    const out: string[] = [`${prompt} ${raw}`];
    switch (command.toLowerCase()) {
      case '': break;
      case 'help': out.push('LS ............ LIST PROJECTS', 'OPEN <N|NAME> .. LOAD A PROJECT', 'ABOUT / EXPERTISE / INQUIRY', 'CLEAR / EXIT'); break;
      case 'ls': case 'dir': lines.forEach(line => out.push(`  ${line}`)); break;
      case 'open': case 'cd': case 'run': {
        const n = Number(arg); const found = Number.isInteger(n) && n >= 1 && n <= projects.length ? n - 1 : projects.findIndex((item, i) => item.slug.includes(arg) || lines[i]!.toLowerCase().includes(arg) || item.title.toLowerCase().includes(arg));
        if (arg && found >= 0) { setSelected(found); out.push(`LOADING ${lines[found]}... OK`); onSound('confirm'); }
        else { out.push(`ERR: NO PROJECT "${arg.toUpperCase()}"`); onSound('error'); }
        break;
      }
      case 'clear': case 'cls': setLog([]); setInput(''); return;
      case 'whoami': out.push(`${user} // ${profile.role.toUpperCase()}`); break;
      case 'date': out.push(new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'); break;
      default:
        if (!onCommand(command.toLowerCase())) { out.push(`ERR: UNKNOWN COMMAND "${command.toUpperCase()}"`); onSound('error'); }
        else out.push('OK');
    }
    setLog(current => [...current, ...out].slice(-80)); setInput('');
  }

  if (!project) return <p className="works-empty">NO PROJECTS FOUND.</p>;
  return <div className="works">
    <div className="works-side">
      <div className="works-list" role="listbox" aria-label="Projects" tabIndex={0} onKeyDown={listKeys} aria-activedescendant={`proj-${project.id}`}>
        <p className="dim">LOADED: {projects.length}_PROJECTS_FOUND...<br />DIRECTORY: /USR/{profile.name}/WORKS</p>
        <p className="dim">...</p>
        {lines.map((line, index) => <button key={projects[index]!.id} id={`proj-${projects[index]!.id}`} role="option" aria-selected={index === selected} className={index === selected ? 'is-selected' : ''} onMouseEnter={() => onSound('navigate')} onClick={() => choose(index)} title={projects[index]!.title}>{line}</button>)}
      </div>
      <div className="works-terminal" onClick={event => (event.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
        <div className="terminal-log" ref={logRef} aria-live="polite">{log.map((line, index) => <div key={index}>{line}</div>)}</div>
        <label className="terminal-input"><span>{prompt}</span><input aria-label="Command line" value={input} spellCheck={false} autoComplete="off" onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') run(input); }} placeholder="[CURSOR]" /></label>
      </div>
    </div>
    <article className="works-detail" key={project.id}>
      <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
      <div className="detail-stickers" aria-hidden="true"><Sticker tone="acid">{project.category.toUpperCase()}</Sticker><Sticker tone="bone">{String(selected + 1).padStart(2, '0')}/{String(projects.length).padStart(2, '0')}</Sticker>{project.modelUrl && <Sticker tone="magenta">3D</Sticker>}<Barcode value={project.id} /></div>
      <h3 className="glitch" data-text={lines[selected]}>{lines[selected]}</h3>
      <p className="works-meta">TYPE: <b>{project.category.toUpperCase()}</b> // YEAR: <b>{project.releaseDate.slice(0, 4)}</b> // STATUS: <b>DEPLOYED</b></p>
      <p className="works-title">{project.title}</p>
      <p className="works-summary">{project.summary}</p>
      <ModelViewer project={project} animate={animate} config={config} />
      <ul className="works-tags">{project.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
      {post && <div className="works-post" ref={setPostHost} dangerouslySetInnerHTML={{ __html: post }} />}
      {post && <InlineModels host={postHost} html={post} color={project.iconColor || '#c8ff2e'} animate={animate} />}
      <footer className="micro"><span>SIZE {project.sizeKB}KB<br />REL {project.releaseDate}</span><span>CHK {project.id.length.toString(16).toUpperCase()}F2<br />SECTOR {String(selected + 1).padStart(3, '0')}</span></footer>
    </article>
  </div>;
}
