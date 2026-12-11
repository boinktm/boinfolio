import { useEffect, useMemo, useState } from 'react';
// The site's own renderer, so this preview shows exactly what the live site will.
import { renderMarkdown } from '../../../src/content/renderMarkdown';
import { attachPostWidgets } from '../../../src/content/postWidgets';
import type { ProjectSaveFile } from '../lib/content';

const number = new Intl.NumberFormat('en-US');

/** Mirrors the save-information panel in the site's MemoryBrowser. */
export function Preview({ save, markdown, resolve }: {
  save: ProjectSaveFile;
  markdown: string;
  /** Turns a media reference into a URL Studio can load (the renderer escapes it). */
  resolve: (ref: string) => string | null;
}) {
  const html = useMemo(() => renderMarkdown(markdown, { resolve }), [markdown, resolve]);
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => attachPostWidgets(host), [host, html]);

  return <article className="preview-card">
    <span className="eyebrow">{save.category} / SYSTEM SAVE</span>
    <h2>{save.title || 'Untitled save'}</h2>
    {save.summary && <p className="preview-summary">{save.summary}</p>}
    {save.tags.length > 0 && <div className="tag-list">{save.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}
    <dl>
      <div><dt>Virtual size</dt><dd>{number.format(save.sizeKB)} KB</dd></div>
      <div><dt>Saved</dt><dd>{save.releaseDate}</dd></div>
      <div><dt>Icon</dt><dd>{save.iconModel}</dd></div>
    </dl>
    {markdown.trim()
      ? <div className="preview-article" ref={setHost} dangerouslySetInnerHTML={{ __html: html }} />
      : <p className="preview-empty">No article yet. Start writing on the left.</p>}
  </article>;
}
