import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ProjectSaveFile } from '../types/content';
import { renderMarkdown } from '../content/renderMarkdown';
import { youtubeEmbedUrl, type SiteConfig } from '../content/media';
import { groupByFolder } from '../content/hud';
import { ModelViewer, OrbitViewer } from './ModelViewer';
import { Barcode, Sticker } from './GraphicLayer';
import { Txt, useText } from './SiteText';

const pad2 = (n: number) => String(n).padStart(2, '0');

export const codeName = (project: ProjectSaveFile, index: number) =>
  `PROJ_${String(index + 1).padStart(2, '0')}_${project.title.toUpperCase().replace(/['’]/g, '').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`;

/** A save's featured YouTube video. Autoplays muted on the site; never in the editor. */
export function YouTubeHero({ id, autoplay }: { id: string; autoplay: boolean }) {
  const src = youtubeEmbedUrl(id, autoplay);
  if (!src) return null;
  return <div className="post-youtube works-youtube"><iframe key={src} src={src} title="YouTube video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>;
}

export interface WorksEdit {
  /** Replaces the article panel with Studio's editor for the selected save. */
  renderDetail: (project: ProjectSaveFile, index: number, total: number) => ReactNode;
  /** Lets a save in the list be dragged (into another folder). */
  onDragStart?: (event: React.PointerEvent, project: ProjectSaveFile) => void;
}

/** Mounts a live 3D viewer into every <model> block of a rendered article. */
function InlineModels({ host, html, color, animate }: { host: HTMLElement | null; html: string; color: string; animate: boolean }) {
  const [slots, setSlots] = useState<HTMLElement[]>([]);
  useEffect(() => { setSlots(host ? [...host.querySelectorAll<HTMLElement>('.post-model[data-model-src]')] : []); }, [host, html]);
  return <>{slots.map((slot, index) => createPortal(
    <OrbitViewer url={slot.dataset.modelSrc ?? ''} ext={slot.dataset.modelExt ?? 'glb'} color={color} animate={animate} compact />,
    slot, `model-${index}`,
  ))}</>;
}

export function WorksPanel({ projects, folders, animate, config, resolve, loadArticle, onSound, onCommand, selectedId, onSelect, edit }: {
  projects: ProjectSaveFile[];
  folders: string[];
  animate: boolean;
  config: SiteConfig;
  resolve: (ref: string) => string | null;
  loadArticle: (project: ProjectSaveFile, signal: AbortSignal) => Promise<string>;
  onSound: (name: 'navigate' | 'confirm' | 'error') => void;
  onCommand: (command: string) => boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  edit?: WorksEdit;
}) {
  const { t } = useText();
  const name = t('brand.name');
  const prompt = `${name}:\\>`;
  const groups = useMemo(() => groupByFolder(projects, folders), [projects, folders]);
  const ordered = useMemo(() => groups.flatMap(group => group.items), [groups]);
  const [ownSelected, setOwnSelected] = useState<string | null>(null);
  const currentId = selectedId ?? ownSelected;
  const selected = Math.max(0, ordered.findIndex(item => item.id === currentId));
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [log, setLog] = useState<string[]>(() => [`LOADED: ${projects.length}_PROJECTS_FOUND...`, 'COMMAND LINE', `DIRECTORY: ${t('works.directory')}`, t('works.help')]);
  const [input, setInput] = useState('');
  const [post, setPost] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const [postHost, setPostHost] = useState<HTMLDivElement | null>(null);
  const project = ordered[Math.min(selected, ordered.length - 1)];

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [log]);
  useEffect(() => {
    setPost('');
    if (!project || edit) return;
    const controller = new AbortController();
    loadArticle(project, controller.signal)
      .then(text => { if (!controller.signal.aborted) setPost(text ? renderMarkdown(text, { resolve }) : ''); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [project, edit, loadArticle, resolve]);

  const lines = useMemo(() => ordered.map(codeName), [ordered]);

  function pick(index: number) {
    const id = ordered[index]?.id;
    if (!id) return;
    setOwnSelected(id); onSelect?.(id);
  }
  function choose(index: number) { if (index === selected) return; pick(index); onSound('navigate'); }
  function listKeys(event: KeyboardEvent) {
    if (event.key === 'ArrowDown') { event.preventDefault(); choose((selected + 1) % ordered.length); }
    if (event.key === 'ArrowUp') { event.preventDefault(); choose((selected - 1 + ordered.length) % ordered.length); }
  }
  function toggleFolder(folder: string) {
    setClosed(current => { const next = new Set(current); if (next.has(folder)) next.delete(folder); else next.add(folder); return next; });
    onSound('navigate');
  }
  function run(raw: string) {
    const [command = '', ...rest] = raw.trim().split(/\s+/); const arg = rest.join(' ').toLowerCase();
    const out: string[] = [`${prompt} ${raw}`];
    switch (command.toLowerCase()) {
      case '': break;
      case 'help': out.push('LS ............ LIST PROJECTS', 'OPEN <N|NAME> .. LOAD A PROJECT', 'ABOUT / PROGRESS / INQUIRY', 'CLEAR / EXIT'); break;
      case 'ls': case 'dir': for (const group of groups) {
        if (group.folder !== null) out.push(`  ${group.folder.toUpperCase()}/`);
        group.items.forEach(item => out.push(`${group.folder !== null ? '    ' : '  '}${lines[ordered.indexOf(item)]}`));
      } break;
      case 'open': case 'cd': case 'run': {
        const n = Number(arg); const found = Number.isInteger(n) && n >= 1 && n <= ordered.length ? n - 1 : ordered.findIndex((item, i) => item.slug.includes(arg) || lines[i]!.toLowerCase().includes(arg) || item.title.toLowerCase().includes(arg));
        if (arg && found >= 0) { pick(found); out.push(`LOADING ${lines[found]}... OK`); onSound('confirm'); }
        else { out.push(`ERR: NO PROJECT "${arg.toUpperCase()}"`); onSound('error'); }
        break;
      }
      case 'clear': case 'cls': setLog([]); setInput(''); return;
      case 'whoami': out.push(`${name.toLowerCase()} // ${t('about.role')}`); break;
      case 'date': out.push(new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'); break;
      default:
        if (!onCommand(command.toLowerCase())) { out.push(`ERR: UNKNOWN COMMAND "${command.toUpperCase()}"`); onSound('error'); }
        else out.push('OK');
    }
    setLog(current => [...current, ...out].slice(-80)); setInput('');
  }

  const row = (item: ProjectSaveFile, nested: boolean) => {
    const index = ordered.indexOf(item);
    return <button key={item.id} id={`proj-${item.id}`} role="option" aria-selected={index === selected}
      className={`${index === selected ? 'is-selected' : ''} ${nested ? 'is-nested' : ''}`} data-drop-index={edit ? groupIndex(item) : undefined}
      onMouseEnter={() => onSound('navigate')} onClick={() => choose(index)} title={item.title}
      onPointerDown={edit?.onDragStart ? event => edit.onDragStart!(event, item) : undefined}>{lines[index]}</button>;
  };
  const groupIndex = (item: ProjectSaveFile) => groups.find(group => group.items.includes(item))!.items.indexOf(item);

  if (!project) return <Txt k="works.empty" as="p" className="works-empty" />;
  return <div className="works">
    <div className="works-side">
      <div className="works-list" role="listbox" aria-label="Projects" tabIndex={0} onKeyDown={listKeys} aria-activedescendant={`proj-${project.id}`}>
        <p className="dim">LOADED: {projects.length}_PROJECTS_FOUND...<br />DIRECTORY: <Txt k="works.directory" /></p>
        <p className="dim">...</p>
        {groups.map(group => group.folder === null
          ? <div key="root" className="works-root" data-drop-zone={edit ? 'site-folder:' : undefined} data-drop-accepts={edit ? 'save' : undefined}>
            {group.items.map(item => row(item, false))}
          </div>
          : <div key={group.folder} className={`works-folder ${closed.has(group.folder) ? 'is-closed' : ''}`} data-drop-zone={edit ? `site-folder:${group.folder}` : undefined} data-drop-accepts={edit ? 'save' : undefined}>
            <button type="button" className="folder-row" aria-expanded={!closed.has(group.folder)} onClick={() => toggleFolder(group.folder!)}>
              <span className="folder-caret">{closed.has(group.folder) ? '▸' : '▾'}</span>{group.folder.toUpperCase()}/<span className="folder-count">{pad2(group.items.length)}</span>
            </button>
            {!closed.has(group.folder) && group.items.map(item => row(item, true))}
            {!closed.has(group.folder) && !group.items.length && <span className="folder-empty">(EMPTY)</span>}
          </div>)}
      </div>
      <div className="works-terminal" onClick={event => (event.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
        <div className="terminal-log" ref={logRef} aria-live="polite">{log.map((line, index) => <div key={index}>{line}</div>)}</div>
        <label className="terminal-input"><span>{prompt}</span><input aria-label="Command line" value={input} spellCheck={false} autoComplete="off" onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') run(input); }} placeholder="[CURSOR]" /></label>
      </div>
    </div>
    {edit
      ? <article className="works-detail is-editor" key={`edit-${project.id}`}>{edit.renderDetail(project, selected, ordered.length)}</article>
      : <article className="works-detail" key={project.id}>
      <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
      <div className="detail-stickers" aria-hidden="true"><Sticker tone="acid">{project.category.toUpperCase()}</Sticker><Sticker tone="bone">{String(selected + 1).padStart(2, '0')}/{String(ordered.length).padStart(2, '0')}</Sticker>{project.folder && <Sticker tone="signal">{project.folder.toUpperCase()}</Sticker>}{project.modelUrl && project.showModel !== false && <Sticker tone="magenta">3D</Sticker>}<Barcode value={project.id} /></div>
      <h3 className="glitch" data-text={lines[selected]}>{lines[selected]}</h3>
      <p className="works-meta">TYPE: <b>{project.category.toUpperCase()}</b> // YEAR: <b>{project.releaseDate.slice(0, 4)}</b> // STATUS: <b><Txt k="works.status" /></b></p>
      <p className="works-title">{project.title}</p>
      <p className="works-summary">{project.summary}</p>
      {project.youtube && <YouTubeHero id={project.youtube} autoplay />}
      {project.showModel !== false && <ModelViewer project={project} animate={animate} config={config} resolve={resolve} />}
      <ul className="works-tags">{project.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
      {post && <div className="works-post" ref={setPostHost} dangerouslySetInnerHTML={{ __html: post }} />}
      {post && <InlineModels host={postHost} html={post} color={project.iconColor || '#c8ff2e'} animate={animate} />}
      <footer className="micro"><span>SIZE {project.sizeKB}KB<br />REL {project.releaseDate}</span><span>CHK {project.id.length.toString(16).toUpperCase()}F2<br />SECTOR {String(selected + 1).padStart(3, '0')}</span></footer>
    </article>}
  </div>;
}
