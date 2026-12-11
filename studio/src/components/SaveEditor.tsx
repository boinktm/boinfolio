import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { insertBlock, lintArticle, setHeading, wrapSelection, type Edit } from '../lib/article';
import { articlePath, MEDIA_DIR, type ProjectSaveFile } from '../lib/content';
import { mediaMarkup } from '../lib/names';
import type { Studio } from '../useStudio';
import type { ComposerApi } from './Composer';
import { Preview } from './Preview';

type Layout = 'split' | 'write' | 'preview';

/** Apply an edit through the browser's editing commands so Ctrl+Z still works. */
function applyEdit(textarea: HTMLTextAreaElement, edit: Edit, fallback: (value: string) => void) {
  const old = textarea.value;
  const next = edit.value;
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start += 1;
  let tail = 0;
  while (tail < old.length - start && tail < next.length - start && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail += 1;
  textarea.focus();
  textarea.setSelectionRange(start, old.length - tail);
  const text = next.slice(start, next.length - tail);
  const ok = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
  if (!ok || textarea.value !== next) fallback(next);
  requestAnimationFrame(() => textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd));
}

export function SaveEditor({ studio, save, onApi, onPick }: {
  studio: Studio;
  save: ProjectSaveFile;
  onApi: (id: string, api: ComposerApi | null) => void;
  onPick: () => void;
}) {
  const { articles, updateArticle, media, backend, importMedia, previewUrl } = studio;
  const markdown = articles[save.id] ?? '';
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem('studio-layout') as Layout | null) ?? 'split');
  useEffect(() => localStorage.setItem('studio-layout', layout), [layout]);

  const mediaNames = useMemo(() => new Set(media.map(entry => entry.path.slice(MEDIA_DIR.length + 1))), [media]);
  const issues = useMemo(() => lintArticle(markdown, mediaNames), [markdown, mediaNames]);

  const setMarkdown = useCallback((value: string) => updateArticle(save.id, value), [updateArticle, save.id]);
  const edit = useCallback((make: (value: string, start: number, end: number) => Edit) => {
    const area = textarea.current;
    if (!area) { const value = articles[save.id] ?? ''; setMarkdown(make(value, value.length, value.length).value); return; }
    applyEdit(area, make(area.value, area.selectionStart, area.selectionEnd), setMarkdown);
  }, [setMarkdown, articles, save.id]);

  const insert = useCallback((refs: string[]) => {
    if (!refs.length) return;
    if (layout === 'preview') setLayout('split');
    const block = refs.map(mediaMarkup).join('\n\n');
    requestAnimationFrame(() => edit((value, start) => insertBlock(value, start, block)));
  }, [edit, layout]);

  useEffect(() => {
    onApi(save.id, { insert });
    return () => onApi(save.id, null);
  }, [save.id, insert, onApi]);

  function onKey(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'b') { event.preventDefault(); edit((v, s, e) => wrapSelection(v, s, e, '**', 'bold text')); }
    if (key === 'i') { event.preventDefault(); edit((v, s, e) => wrapSelection(v, s, e, '*', 'italic text')); }
    if (['1', '2', '3', '0'].includes(key) && event.altKey) {
      event.preventDefault();
      edit((v, s, e) => setHeading(v, s, e, Number(key) as 0 | 1 | 2 | 3));
    }
  }

  async function uploadMedia() {
    if (!backend?.desktop) { onPick(); return; }
    const paths = await backend.pickMediaFiles();
    if (paths?.length) insert(await importMedia(paths));
  }

  const file = articlePath(save);

  return <section className="editor">
    <div className={`workbench ${layout}`}>
      {layout !== 'preview' && <div className="write-pane hud-panel">
        <div className="format-bar" role="toolbar" aria-label="Formatting">
          <button type="button" title="Heading 1 (Ctrl+Alt+1)" onClick={() => edit((v, s, e) => setHeading(v, s, e, 1))}>H1</button>
          <button type="button" title="Heading 2 (Ctrl+Alt+2)" onClick={() => edit((v, s, e) => setHeading(v, s, e, 2))}>H2</button>
          <button type="button" title="Heading 3 (Ctrl+Alt+3)" onClick={() => edit((v, s, e) => setHeading(v, s, e, 3))}>H3</button>
          <button type="button" title="Plain paragraph (Ctrl+Alt+0)" onClick={() => edit((v, s, e) => setHeading(v, s, e, 0))}>¶</button>
          <span className="sep" />
          <button type="button" title="Bold (Ctrl+B)" onClick={() => edit((v, s, e) => wrapSelection(v, s, e, '**', 'bold text'))}><b>B</b></button>
          <button type="button" title="Italic (Ctrl+I)" onClick={() => edit((v, s, e) => wrapSelection(v, s, e, '*', 'italic text'))}><i>I</i></button>
          <span className="sep" />
          <button type="button" title="Upload images, video, audio or 3D models" onClick={() => void uploadMedia()}>⇪ Upload</button>
          <button type="button" title="Pick from the media library" onClick={onPick}>Library…</button>
          <span className="seg-spacer" />
          <div className="segmented" role="group" aria-label="Layout">
            {(['write', 'split', 'preview'] as const).map(mode => <button key={mode} type="button" aria-pressed={layout === mode} onClick={() => setLayout(mode)}>
              {mode === 'write' ? 'Write' : mode === 'split' ? 'Split' : 'Preview'}
            </button>)}
          </div>
        </div>
        <textarea
          ref={textarea}
          className="markdown"
          aria-label="Article"
          value={markdown}
          onChange={event => setMarkdown(event.target.value)}
          onKeyDown={onKey}
          spellCheck
          placeholder={'# Project Breakdown\n\nWrite about the project here.\n\nDrop images, video, audio or 3D models onto the window to add them.'}
        />
        <footer className="write-foot">
          <span>{file ?? 'No article file yet'}</span>
          <span>{markdown.length.toLocaleString()} characters</span>
        </footer>
        {issues.length > 0 && <ul className="lint" aria-label="Things the site will not show">
          {issues.slice(0, 8).map((issue, index) => <li key={index}><b>Line {issue.line}</b> {issue.message}</li>)}
          {issues.length > 8 && <li>…and {issues.length - 8} more.</li>}
        </ul>}
      </div>}
      {layout !== 'write' && <div className="preview-pane hud-panel">
        {layout === 'preview' && <div className="format-bar"><span className="seg-spacer" /><div className="segmented" role="group" aria-label="Layout">
          {(['write', 'split', 'preview'] as const).map(mode => <button key={mode} type="button" aria-pressed={layout === mode} onClick={() => setLayout(mode)}>
            {mode === 'write' ? 'Write' : mode === 'split' ? 'Split' : 'Preview'}
          </button>)}
        </div></div>}
        <Preview save={save} markdown={markdown} resolve={previewUrl} />
      </div>}
    </div>
  </section>;
}
