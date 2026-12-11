import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { renderMarkdown } from '../../../src/content/renderMarkdown';
import { extensionOf, parseMediaRef, youtubeEmbedUrl } from '../../../src/content/media';
import { youtubeId } from '../../../src/content/hud';
import { attachPostWidgets } from '../../../src/content/postWidgets';
import { isPictureRef, MAX_CAROUSEL } from '../../../src/content/widgets';
import { altFromRef, blockToMarkdown, fromMarkdown, isMediaBlock, makeBlock, moveBlock, toMarkdown, type Block, type BlockType, type MediaBlockType } from '../lib/blocks';
import { CATEGORIES, modelRefOf, modelUrlFor, type Category, type ProjectSaveFile } from '../lib/content';
import { useDnd, useDropZone, type DragPayload } from '../lib/dnd';
import { mediaKind, refName } from '../lib/names';
import type { Studio } from '../useStudio';
import { ModelPreview } from './ModelPreview';

export const BLOCK_LABEL: Record<BlockType, string> = {
  heading: 'Heading', text: 'Text', image: 'Image', video: 'Video', audio: 'Audio', model: '3D model', youtube: 'YouTube', carousel: 'Carousel', compare: 'Before / after',
};
export const BLOCK_ICON: Record<BlockType, string> = { heading: 'H', text: '¶', image: '▣', video: '▶', audio: '♪', model: '◈', youtube: '▷', carousel: '⇆', compare: '◧' };
const KIND_TO_BLOCK: Record<string, MediaBlockType> = { image: 'image', video: 'video', audio: 'audio', model: 'model' };


/** A textarea that grows with its content. */
function GrowingText(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; textRef?: React.Ref<HTMLTextAreaElement> }) {
  const { textRef, ...rest } = props;
  const local = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const area = local.current;
    if (!area) return;
    area.style.height = '0px';
    area.style.height = `${area.scrollHeight}px`;
  }, [props.value]);
  return <textarea rows={1} {...rest} ref={element => {
    local.current = element;
    if (typeof textRef === 'function') textRef(element);
    else if (textRef) (textRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = element;
  }} />;
}

export interface ComposerApi {
  /** Insert media references as blocks (at the end, or at an index). */
  insert: (refs: string[], index?: number) => void;
}

export function Composer({ studio, save, index, total, onPick, onApi }: {
  studio: Studio;
  save: ProjectSaveFile;
  index: number;
  total: number;
  onPick: (kind: MediaBlockType | null, done: (ref: string) => void) => void;
  onApi: (id: string, api: ComposerApi | null) => void;
}) {
  const { articles, updateArticle, updateSave, previewUrl, importMedia } = studio;
  const markdown = articles[save.id] ?? '';
  const [blocks, setBlocks] = useState<Block[]>(() => fromMarkdown(markdown));
  const emitted = useRef(markdown);
  const history = useRef<{ past: string[]; future: string[]; at: number }>({ past: [], future: [], at: 0 });
  const [focus, setFocus] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const dnd = useDnd();

  // Changes made elsewhere (Markdown mode, Get latest, Move to Drive) re-read the article.
  useEffect(() => {
    if (markdown !== emitted.current) {
      emitted.current = markdown;
      setBlocks(fromMarkdown(markdown));
    }
  }, [markdown]);

  const commit = useCallback((next: Block[]) => {
    setBlocks(next);
    const md = toMarkdown(next);
    if (md === emitted.current) return;
    const h = history.current;
    // Group quick successive edits (typing) into one undo step.
    if (Date.now() - h.at > 900) h.past = [...h.past.slice(-80), emitted.current];
    h.future = [];
    h.at = Date.now();
    emitted.current = md;
    updateArticle(save.id, md);
  }, [updateArticle, save.id]);

  const step = useCallback((direction: 'undo' | 'redo') => {
    const h = history.current;
    const from = direction === 'undo' ? h.past : h.future;
    const target = from.pop();
    if (target === undefined) return;
    (direction === 'undo' ? h.future : h.past).push(emitted.current);
    h.at = 0;
    emitted.current = target;
    setBlocks(fromMarkdown(target));
    updateArticle(save.id, target);
  }, [updateArticle, save.id]);

  const patch = useCallback((id: string, change: Partial<Block>) => {
    commit(blocks.map(block => (block.id === id ? { ...block, ...change } as Block : block)));
  }, [blocks, commit]);

  const insertBlocks = useCallback((made: Block[], at = blocks.length) => {
    const next = [...blocks];
    next.splice(Math.max(0, Math.min(at, next.length)), 0, ...made);
    commit(next);
    const first = made[0];
    if (first && !isMediaBlock(first)) setFocus(first.id);
  }, [blocks, commit]);

  const blocksFromRefs = useCallback((refs: string[]) => refs.map(ref => {
    const type = KIND_TO_BLOCK[mediaKind(refName(ref))] ?? 'image';
    return makeBlock(type, ref);
  }), []);

  const insert = useCallback((refs: string[], at?: number) => insertBlocks(blocksFromRefs(refs), at), [insertBlocks, blocksFromRefs]);

  useEffect(() => {
    onApi(save.id, { insert });
    return () => onApi(save.id, null);
  }, [save.id, insert, onApi]);

  // --------------------------------------------------------- drop handling

  useDropZone(`blocks:${save.id}`, (payload, at) => {
    if (payload.kind === 'block') commit(moveBlock(blocks, payload.id, at));
    else if (payload.kind === 'new-block') insertBlocks([makeBlock(payload.type)], at);
    else if (payload.kind === 'media') insert([payload.ref], at);
    else if (payload.kind === 'files') void importMedia(payload.files).then(refs => insert(refs, at));
  });

  useDropZone(`model:${save.id}`, payload => {
    const set = (ref: string | undefined) => { if (ref) updateSave(save.id, { modelUrl: modelUrlFor(ref) }); };
    if (payload.kind === 'media') set(payload.ref);
    else if (payload.kind === 'files') void importMedia(payload.files).then(refs => set(refs.find(ref => mediaKind(refName(ref)) === 'model')));
  });

  // --------------------------------------------------------- details

  const model = modelRefOf(save);
  const modelUrl = model ? previewUrl(model) : null;
  const color = /^#[0-9a-f]{3,8}$/i.test(save.iconColor) ? save.iconColor : '#c8ff2e';
  const addTag = (raw: string) => {
    const tags = raw.split(',').map(tag => tag.trim()).filter(Boolean).filter(tag => !save.tags.includes(tag));
    if (tags.length) updateSave(save.id, { tags: [...save.tags, ...tags] });
    setTagDraft('');
  };

  const overIndex = dnd.over?.zone === `blocks:${save.id}` ? dnd.over.index : null;
  const dragging = dnd.drag?.payload;
  const draggingBlock = dragging?.kind === 'block' ? dragging.id : null;

  return <div className="composer">
    <div className="composer-bar">
      <button type="button" className="xp-button subtle" title="Undo (structure and text)" onClick={() => step('undo')}>↶ Undo</button>
      <button type="button" className="xp-button subtle" title="Redo" onClick={() => step('redo')}>↷ Redo</button>
      <span className="composer-hint">Grab a block by the <b>⠿ strip on its left</b> and drag it up or down · drop files or media tiles anywhere in the page</span>
    </div>
    <div className="canvas-scroll" data-autoscroll>
      <article className="canvas works-detail">
        <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />

        <div className="detail-stickers">
          <label className="sticker tone-acid sticker-select" title="Category">
            <select value={save.category} onChange={event => updateSave(save.id, { category: event.target.value as Category })} aria-label="Category">
              {CATEGORIES.map(option => <option key={option} value={option}>{option.toUpperCase()}</option>)}
            </select>
          </label>
          <span className="sticker tone-bone">{String(index + 1).padStart(2, '0')}/{String(total).padStart(2, '0')}</span>
          {save.showModel && <span className="sticker tone-magenta">3D</span>}
          <label className="sticker tone-signal sticker-select" title="Folder on the site">
            <select value={save.folder ?? ''} aria-label="Folder" onChange={event => studio.placeSave(save.id, event.target.value || null, Number.MAX_SAFE_INTEGER)}>
              <option value="">NO FOLDER</option>
              {studio.hud.folders.map(folder => <option key={folder} value={folder}>📁 {folder.toUpperCase()}</option>)}
            </select>
          </label>
        </div>

        <input className="code-name title-input" value={save.title} placeholder="Save name" aria-label="Save name" title="The save's name, shown on the site exactly as typed"
          onChange={event => updateSave(save.id, { title: event.target.value })} />
        <p className="works-meta">TYPE: <b>{save.category.toUpperCase()}</b> // YEAR:{' '}
          <input className="inline-date" type="date" value={save.releaseDate} onChange={event => updateSave(save.id, { releaseDate: event.target.value })} aria-label="Release date" />
          {' '}// STATUS: <b>DEPLOYED</b></p>
        <GrowingText className="works-summary edit" value={save.summary} placeholder="One or two lines that sum the project up." aria-label="Summary"
          onChange={event => updateSave(save.id, { summary: event.target.value })} />

        <FeaturedVideo value={save.youtube ?? ''} onChange={id => updateSave(save.id, { youtube: id || undefined })} />

        <ul className="works-tags tag-editor">
          {save.tags.map(tag => <li key={tag}>{tag}<button type="button" aria-label={`Remove tag ${tag}`} onClick={() => updateSave(save.id, { tags: save.tags.filter(item => item !== tag) })}>✕</button></li>)}
          <li className="tag-input"><input value={tagDraft} placeholder="+ TAG" aria-label="Add tag" onChange={event => setTagDraft(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addTag(tagDraft); } if (event.key === 'Backspace' && !tagDraft && save.tags.length) updateSave(save.id, { tags: save.tags.slice(0, -1) }); }}
            onBlur={() => tagDraft && addTag(tagDraft)} /></li>
        </ul>

        <div className="block-list works-post" data-drop-zone={`blocks:${save.id}`} data-drop-accepts="media block new-block files">
          {blocks.map((block, position) => <BlockRow
            key={block.id}
            block={block}
            position={position}
            count={blocks.length}
            studio={studio}
            color={color}
            focused={focus === block.id}
            lifted={draggingBlock === block.id}
            dropBefore={overIndex === position}
            onFocus={() => setFocus(block.id)}
            onBlur={() => setFocus(current => (current === block.id ? null : current))}
            onChange={change => patch(block.id, change)}
            onReplace={next => commit(blocks.map(item => (item.id === block.id ? next : item)))}
            onMove={offset => commit(moveBlock(blocks, block.id, position + offset + (offset > 0 ? 1 : 0)))}
            onDuplicate={() => insertBlocks([{ ...block, id: makeBlock(block.type).id } as Block], position + 1)}
            onRemove={() => commit(blocks.filter(item => item.id !== block.id))}
            onInsertAfter={type => insertBlocks([makeBlock(type)], position + 1)}
            onPick={(kind, done) => onPick(kind, done)}
            onDragStart={event => dnd.begin(event, { kind: 'block', id: block.id, label: `${BLOCK_ICON[block.type]} ${BLOCK_LABEL[block.type]}` })}
          />)}
          {overIndex === blocks.length && <div className="drop-line" aria-hidden="true" />}
          {!blocks.length && <div className="empty-article">
            <b>NO ARTICLE YET</b>
            <span>Drag a block or a media tile in here, drop files from Explorer, or start with a block below.</span>
          </div>}
        </div>

        <Palette onAdd={type => insertBlocks([makeBlock(type)])} onDragStart={(event, type) => dnd.begin(event, { kind: 'new-block', type, label: `${BLOCK_ICON[type]} ${BLOCK_LABEL[type]}` })} />

        <div className="model-section">
        <label className="switch-row" title="Show a 3D viewer for this save, below the article">
          <input type="checkbox" checked={Boolean(save.showModel)} onChange={event => updateSave(save.id, { showModel: event.target.checked || undefined })} />
          <span className="switch" aria-hidden="true" />
          <span>3D viewer below the article: <b>{save.showModel ? 'ON' : 'OFF'}</b></span>
        </label>

        {save.showModel && <div className={`hero-slot ${dnd.over?.zone === `model:${save.id}` ? 'is-over' : ''}`} data-drop-zone={`model:${save.id}`} data-drop-accepts="media files" data-drop-media="model">
          {model && modelUrl
            ? <ModelPreview url={modelUrl} ext={extensionOf(refName(model)) || 'glb'} color={color} shape={save.iconModel} />
            : <div className="hero-empty">
              <ModelPreview url="" ext="glb" color={color} shape={save.iconModel} />
              <div className="hero-empty-note"><b>WORKS VIEWER // PLACEHOLDER SHAPE</b><span>Drop a .glb, .gltf, .obj, .fbx or .stl here to show your own model.</span></div>
            </div>}
          <div className="hero-actions">
            <button type="button" className="chip-button" onClick={() => onPick('model', ref => updateSave(save.id, { modelUrl: modelUrlFor(ref) }))}>{model ? 'Change model' : 'Choose model'}</button>
            {model && <button type="button" className="chip-button" onClick={() => updateSave(save.id, { modelUrl: undefined })}>Remove</button>}
            {model && <span className="hero-file">{parseMediaRef(model)?.source === 'drive' ? 'DRIVE' : 'SITE FOLDER'} // {refName(model)}</span>}
          </div>
        </div>}

        </div>

        <footer className="micro"><span>SIZE {save.sizeKB}KB<br />REL {save.releaseDate}</span><span>FILE {save.contentFile || 'none yet'}<br />{blocks.length} BLOCKS</span></footer>
      </article>
    </div>
  </div>;
}

function Palette({ onAdd, onDragStart }: { onAdd: (type: BlockType) => void; onDragStart: (event: React.PointerEvent, type: BlockType) => void }) {
  return <div className="palette" role="toolbar" aria-label="Add a block">
    <span className="palette-label">ADD BLOCK</span>
    {(Object.keys(BLOCK_LABEL) as BlockType[]).map(type => <button key={type} type="button" className="palette-item" title={`Click to add at the end, or drag into place`}
      onPointerDown={event => onDragStart(event, type)} onClick={() => onAdd(type)}>
      <span className="palette-icon">{BLOCK_ICON[type]}</span>{BLOCK_LABEL[type]}
    </button>)}
  </div>;
}

function BlockRow({ block, position, count, studio, color, focused, lifted, dropBefore, onFocus, onBlur, onChange, onReplace, onMove, onDuplicate, onRemove, onInsertAfter, onPick, onDragStart }: {
  block: Block; position: number; count: number; studio: Studio; color: string; focused: boolean; lifted: boolean; dropBefore: boolean;
  onFocus: () => void; onBlur: () => void;
  onChange: (change: Partial<Block>) => void; onReplace: (block: Block) => void; onMove: (offset: number) => void;
  onDuplicate: () => void; onRemove: () => void; onInsertAfter: (type: BlockType) => void;
  onPick: (kind: MediaBlockType, done: (ref: string) => void) => void;
  onDragStart: (event: React.PointerEvent) => void;
}) {
  const [adding, setAdding] = useState(false);
  const text = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { if (focused && block.type === 'text') text.current?.focus(); }, [focused, block.type]);

  const wrap = (marker: string) => {
    const area = text.current;
    if (!area || block.type !== 'text') return;
    const { selectionStart: start, selectionEnd: end, value } = area;
    const chosen = value.slice(start, end) || (marker === '**' ? 'bold' : 'italic');
    onChange({ text: `${value.slice(0, start)}${marker}${chosen}${marker}${value.slice(end)}` });
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(start + marker.length, start + marker.length + chosen.length); });
  };

  const convert = (type: 'heading' | 'text', level: 1 | 2 | 3 = 2) => {
    if (block.type !== 'heading' && block.type !== 'text') return;
    onReplace(type === 'heading' ? { id: block.id, type, level, text: block.text.replace(/\n+/g, ' ') } : { id: block.id, type, text: block.text });
  };

  const off = (block.type === 'carousel' || block.type === 'compare') && block.hidden;
  return <div className={`block-row type-${block.type} ${lifted ? 'is-lifted' : ''} ${focused ? 'is-focused' : ''} ${off ? 'is-off' : ''}`} data-drop-index={position}>
    {dropBefore && <div className="drop-line" aria-hidden="true" />}
    <button type="button" className="drag-handle" aria-label={`Drag ${BLOCK_LABEL[block.type]} block to move it`} title="Hold and drag to move this block" onPointerDown={onDragStart}>
      <span className="grip" aria-hidden="true">⠿</span>
      <span className="block-type" aria-hidden="true">{BLOCK_LABEL[block.type]}</span>
    </button>
    <div className="block-body">
      {block.type === 'heading' && <input className={`heading-input level-${block.level}`} value={block.text} placeholder={`Heading ${block.level}`}
        onFocus={onFocus} onBlur={onBlur} autoFocus={focused} onChange={event => onChange({ text: event.target.value })}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); onInsertAfter('text'); } }} />}

      {block.type === 'text' && (focused || !block.text.trim()
        ? <GrowingText textRef={text} className="text-input" value={block.text} placeholder="Write here. **bold**, *italic*." onFocus={onFocus} onBlur={onBlur}
          onChange={event => onChange({ text: event.target.value })}
          onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') { event.preventDefault(); wrap('**'); }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') { event.preventDefault(); wrap('*'); }
          }} />
        : <div className="text-preview" role="button" tabIndex={0} onClick={onFocus} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); onFocus(); } }}
          dangerouslySetInnerHTML={{ __html: renderMarkdown(blockToMarkdown(block), { resolve: ref => studio.previewUrl(ref) }) }} />)}

      {block.type === 'youtube' && <YouTubeBody block={block} onChange={onChange} />}
      {block.type === 'carousel' && <CarouselBody block={block} studio={studio} onChange={onChange} onPick={onPick} />}
      {block.type === 'compare' && <CompareBody block={block} studio={studio} onChange={onChange} onPick={onPick} />}
      {isMediaBlock(block) && <MediaBody block={block} studio={studio} color={color} onChange={onChange} onPick={onPick} />}
    </div>
    <div className="block-tools">
      {block.type === 'heading' && <span className="seg">
        {([1, 2, 3] as const).map(level => <button key={level} type="button" aria-pressed={block.level === level} onClick={() => onChange({ level })}>H{level}</button>)}
        <button type="button" title="Turn into text" onClick={() => convert('text')}>¶</button>
      </span>}
      {block.type === 'text' && <span className="seg">
        <button type="button" title="Bold (Ctrl+B)" onMouseDown={event => event.preventDefault()} onClick={() => { onFocus(); requestAnimationFrame(() => wrap('**')); }}><b>B</b></button>
        <button type="button" title="Italic (Ctrl+I)" onMouseDown={event => event.preventDefault()} onClick={() => { onFocus(); requestAnimationFrame(() => wrap('*')); }}><i>I</i></button>
        <button type="button" title="Turn into heading" onClick={() => convert('heading')}>H</button>
      </span>}
      <span className="seg">
        <button type="button" title="Move up" disabled={position === 0} onClick={() => onMove(-1)}>▲</button>
        <button type="button" title="Move down" disabled={position === count - 1} onClick={() => onMove(1)}>▼</button>
        <button type="button" title="Duplicate" onClick={onDuplicate}>⧉</button>
        <button type="button" title="Add a block below" aria-expanded={adding} onClick={() => setAdding(value => !value)}>＋</button>
        <button type="button" title="Delete block" className="danger" onClick={onRemove}>✕</button>
      </span>
      {adding && <span className="seg add-menu">
        {(Object.keys(BLOCK_LABEL) as BlockType[]).map(type => <button key={type} type="button" onClick={() => { setAdding(false); onInsertAfter(type); }}>{BLOCK_ICON[type]} {BLOCK_LABEL[type]}</button>)}
      </span>}
    </div>
  </div>;
}

function MediaBody({ block, studio, color, onChange, onPick }: {
  block: Extract<Block, { src: string }>; studio: Studio; color: string;
  onChange: (change: Partial<Block>) => void;
  onPick: (kind: MediaBlockType, done: (ref: string) => void) => void;
}) {
  const dnd = useDnd();
  const zone = `slot:${block.id}`;
  useDropZone(zone, (payload: DragPayload) => {
    if (payload.kind === 'media') onChange(block.type === 'image' ? { src: payload.ref, alt: altFromRef(payload.ref) } : { src: payload.ref });
    else if (payload.kind === 'files') void studio.importMedia(payload.files).then(refs => {
      const ref = refs.find(item => mediaKind(refName(item)) === block.type) ?? refs[0];
      if (ref) onChange(block.type === 'image' ? { src: ref, alt: altFromRef(ref) } : { src: ref });
    });
  });
  const url = block.src ? studio.previewUrl(block.src) : null;
  const parsed = parseMediaRef(block.src);
  const source = parsed ? (parsed.source === 'drive' ? 'DRIVE' : 'SITE FOLDER') : '';
  const pick = () => onPick(block.type, ref => onChange(block.type === 'image' ? { src: ref, alt: altFromRef(ref) } : { src: ref }));

  if (!block.src) {
    return <div className={`media-slot ${dnd.over?.zone === zone ? 'is-over' : ''}`} data-drop-zone={zone} data-drop-accepts="media files" data-drop-media={block.type}>
      <span className="slot-icon">{BLOCK_ICON[block.type]}</span>
      <span>Drop {block.type === 'model' ? 'a 3D model' : `${block.type === 'image' ? 'an' : 'a'} ${block.type}`} here</span>
      <button type="button" className="chip-button" onClick={pick}>Choose…</button>
    </div>;
  }

  return <div className="media-body" data-drop-zone={zone} data-drop-accepts="media" data-drop-media={block.type}>
    {block.type === 'image' && (url ? <img src={url} alt={block.alt} draggable={false} /> : <Missing name={refName(block.src)} />)}
    {block.type === 'video' && (url ? <video src={url} controls preload="metadata" /> : <Missing name={refName(block.src)} />)}
    {block.type === 'audio' && (url ? <audio src={url} controls preload="metadata" /> : <Missing name={refName(block.src)} />)}
    {block.type === 'model' && (url ? <ModelPreview url={url} ext={extensionOf(refName(block.src)) || 'glb'} color={color} compact /> : <Missing name={refName(block.src)} />)}
    <div className="media-meta">
      {block.type === 'image' && <input className="alt-input" value={block.alt} placeholder="Describe the image (for screen readers)" aria-label="Image description"
        onChange={event => onChange({ alt: event.target.value })} />}
      <span className="media-source">{source} // {refName(block.src)}</span>
      <button type="button" className="chip-button" onClick={pick}>Replace</button>
    </div>
  </div>;
}

/** A paste-a-link field for a YouTube video, with a (non-autoplaying) preview. */
function YouTubeField({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const [draft, setDraft] = useState(value ? `https://youtu.be/${value}` : '');
  useEffect(() => { setDraft(value ? `https://youtu.be/${value}` : ''); }, [value]);
  const parsed = youtubeId(draft);
  return <div className="yt-field">
    <input value={draft} placeholder="Paste a YouTube link (youtube.com/watch?v=…, youtu.be/…, Shorts)" aria-label={label}
      onChange={event => { setDraft(event.target.value); const id = youtubeId(event.target.value); if (id || !event.target.value.trim()) onChange(id ?? ''); }} />
    {draft.trim() && !parsed && <small className="error-text error">That does not look like a YouTube link.</small>}
    {value && <button type="button" className="chip-button" onClick={() => { setDraft(''); onChange(''); }}>Remove</button>}
  </div>;
}

function YouTubePreview({ id }: { id: string }) {
  const src = youtubeEmbedUrl(id, false);
  return src ? <div className="post-youtube"><iframe src={src} title="YouTube preview" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div> : null;
}

function FeaturedVideo({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return <div className={`featured-video ${value ? 'has-video' : ''}`}>
    <span className="field-label">FEATURED VIDEO <small>plays at the top of this save on the site, muted, as soon as it opens</small></span>
    <YouTubeField value={value} onChange={onChange} label="Featured YouTube video" />
    {value && <YouTubePreview id={value} />}
  </div>;
}

function YouTubeBody({ block, onChange }: { block: Extract<Block, { type: 'youtube' }>; onChange: (change: Partial<Block>) => void }) {
  return <div className="youtube-body">
    <YouTubeField value={block.videoId} onChange={videoId => onChange({ videoId })} label="YouTube link" />
    {block.videoId ? <YouTubePreview id={block.videoId} /> : <div className="media-slot"><span className="slot-icon">▷</span><span>Paste a YouTube link above</span></div>}
    <label className="check-row"><input type="checkbox" checked={block.autoplay} onChange={event => onChange({ autoplay: event.target.checked })} /> Start playing (muted) when the page opens</label>
  </div>;
}

function Missing({ name }: { name: string }) {
  return <div className="media-missing">MISSING // {name || 'unknown file'}<small>Not in the site folder or the Drive library.</small></div>;
}

/** The site's own markup for a widget, live (buttons and slider work), for the editor. */
function WidgetPreview({ markdown, studio }: { markdown: string; studio: Studio }) {
  const html = renderMarkdown(markdown, { resolve: ref => studio.previewUrl(ref) });
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => attachPostWidgets(host), [host, html]);
  return html ? <div className="widget-preview works-post" ref={setHost} dangerouslySetInnerHTML={{ __html: html }} /> : null;
}

function ShowSwitch({ hidden, onChange, what }: { hidden: boolean; onChange: (hidden: boolean) => void; what: string }) {
  return <label className="switch-row" title={`Show or hide this ${what} on the site without deleting it`}>
    <input type="checkbox" checked={!hidden} onChange={event => onChange(!event.target.checked)} />
    <span className="switch" aria-hidden="true" />
    <span>{what} on the site: <b>{hidden ? 'HIDDEN' : 'SHOWN'}</b></span>
  </label>;
}

const pictureRefs = (refs: string[]) => refs.filter(isPictureRef);

function CarouselBody({ block, studio, onChange, onPick }: {
  block: Extract<Block, { type: 'carousel' }>; studio: Studio;
  onChange: (change: Partial<Block>) => void;
  onPick: (kind: MediaBlockType, done: (ref: string) => void) => void;
}) {
  const dnd = useDnd();
  const zone = `slot:${block.id}`;
  const add = (refs: string[]) => onChange({ refs: [...block.refs, ...pictureRefs(refs)].slice(0, MAX_CAROUSEL) });
  useDropZone(zone, (payload: DragPayload) => {
    if (payload.kind === 'media') add([payload.ref]);
    else if (payload.kind === 'files') void studio.importMedia(payload.files).then(refs => add(refs.filter(ref => mediaKind(refName(ref)) === 'image')));
  });
  const move = (from: number, offset: number) => {
    const to = from + offset;
    if (to < 0 || to >= block.refs.length) return;
    const refs = [...block.refs];
    [refs[from], refs[to]] = [refs[to]!, refs[from]!];
    onChange({ refs });
  };
  return <div className="widget-body">
    <ShowSwitch hidden={block.hidden} onChange={hidden => onChange({ hidden })} what="Carousel" />
    {block.refs.length > 0 && <WidgetPreview markdown={blockToMarkdown({ ...block, hidden: false })} studio={studio} />}
    <div className={`thumb-strip ${dnd.over?.zone === zone ? 'is-over' : ''}`} data-drop-zone={zone} data-drop-accepts="media files" data-drop-media="image">
      {block.refs.map((ref, index) => {
        const url = studio.previewUrl(ref);
        return <figure className="thumb" key={`${ref}-${index}`}>
          {url ? <img src={url} alt="" draggable={false} /> : <span className="thumb-missing">MISSING</span>}
          <figcaption>
            <b>{index + 1}</b>
            <button type="button" title="Earlier" disabled={index === 0} onClick={() => move(index, -1)}>◀</button>
            <button type="button" title="Later" disabled={index === block.refs.length - 1} onClick={() => move(index, 1)}>▶</button>
            <button type="button" title="Remove from the carousel" className="danger" onClick={() => onChange({ refs: block.refs.filter((_, i) => i !== index) })}>✕</button>
          </figcaption>
        </figure>;
      })}
      {block.refs.length < MAX_CAROUSEL && <button type="button" className="thumb-add" onClick={() => onPick('image', ref => add([ref]))}>
        <span>＋ Add picture</span><small>or drop pictures here</small>
      </button>}
    </div>
  </div>;
}

function CompareSide({ blockId, side, refValue, label, studio, onSet, onLabel, onPick }: {
  blockId: string; side: 'before' | 'after'; refValue: string; label: string; studio: Studio;
  onSet: (ref: string) => void; onLabel: (label: string) => void;
  onPick: (kind: MediaBlockType, done: (ref: string) => void) => void;
}) {
  const dnd = useDnd();
  const zone = `slot:${blockId}:${side}`;
  useDropZone(zone, (payload: DragPayload) => {
    if (payload.kind === 'media' && isPictureRef(payload.ref)) onSet(payload.ref);
    else if (payload.kind === 'files') void studio.importMedia(payload.files).then(refs => { const ref = refs.find(item => mediaKind(refName(item)) === 'image'); if (ref) onSet(ref); });
  });
  const url = refValue ? studio.previewUrl(refValue) : null;
  return <div className={`compare-side media-slot ${dnd.over?.zone === zone ? 'is-over' : ''} ${refValue ? 'is-filled' : ''}`} data-drop-zone={zone} data-drop-accepts="media files" data-drop-media="image">
    <span className="field-label">{side === 'before' ? 'BEFORE' : 'AFTER'}</span>
    {refValue ? (url ? <img src={url} alt="" draggable={false} /> : <Missing name={refName(refValue)} />) : <span>Drop a picture here</span>}
    <button type="button" className="chip-button" onClick={() => onPick('image', onSet)}>{refValue ? 'Replace' : 'Choose…'}</button>
    <input className="alt-input" value={label} maxLength={40} placeholder={`Label (default: ${side.toUpperCase()})`} aria-label={`${side} label`} onChange={event => onLabel(event.target.value)} />
  </div>;
}

function CompareBody({ block, studio, onChange, onPick }: {
  block: Extract<Block, { type: 'compare' }>; studio: Studio;
  onChange: (change: Partial<Block>) => void;
  onPick: (kind: MediaBlockType, done: (ref: string) => void) => void;
}) {
  const ready = isPictureRef(block.before) && isPictureRef(block.after);
  return <div className="widget-body">
    <ShowSwitch hidden={block.hidden} onChange={hidden => onChange({ hidden })} what="Before / after slider" />
    {ready && <WidgetPreview markdown={blockToMarkdown({ ...block, hidden: false })} studio={studio} />}
    <div className="compare-sides">
      <CompareSide blockId={block.id} side="before" refValue={block.before} label={block.beforeLabel} studio={studio} onPick={onPick}
        onSet={ref => onChange({ before: ref })} onLabel={beforeLabel => onChange({ beforeLabel })} />
      <CompareSide blockId={block.id} side="after" refValue={block.after} label={block.afterLabel} studio={studio} onPick={onPick}
        onSet={ref => onChange({ after: ref })} onLabel={afterLabel => onChange({ afterLabel })} />
    </div>
    <label className="range-row">Slider starts at <input type="range" min={0} max={100} value={block.start} onChange={event => onChange({ start: Number(event.target.value) })} /> <b>{block.start}%</b></label>
    {!ready && <small className="hint-text">Add both pictures to show the slider on the site.</small>}
  </div>;
}
