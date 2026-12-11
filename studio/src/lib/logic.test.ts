import { describe, expect, it } from 'vitest';
import { insertBlock, lintArticle, referencedMedia, setHeading, virtualSizeKB, wrapSelection } from './article';
import { gitBlobSha } from './backend';
import { articlePath, moveItem, parseRegistry, serializeRegistry } from './content';
import { mediaMarkup, safeMediaName, slugify, uniqueSlug } from './names';
import { acceptLocal, acceptRemote, compare, seedBase } from './sync';

describe('sync', () => {
  const base = { a: '1', b: '1', c: '1', d: '1' };
  it('sorts each path into the right kind', () => {
    const local = { a: '1', b: '2', d: '2', e: '9' };            // b edited, c deleted, d both, e added
    const remote = { a: '1', b: '1', c: '1', d: '3', f: '7' };   // d both, f incoming
    const kinds = Object.fromEntries(compare(local, remote, base).map(change => [change.path, change.kind]));
    expect(kinds).toEqual({ b: 'modified', c: 'deleted', d: 'conflict', e: 'added', f: 'incoming' });
  });
  it('treats files that differ before the first sync as conflicts, never as silent overwrites', () => {
    const local = { a: 'old' };
    const remote = { a: 'new' };
    expect(compare(local, remote, seedBase(local, remote))).toEqual([{ path: 'a', kind: 'conflict', local: 'old', remote: 'new' }]);
  });
  it('notices files deleted on GitHub', () => {
    expect(compare({ a: '1' }, {}, { a: '1' })[0]?.kind).toBe('incoming-deleted');
  });
  it('is clean after accepting either side', () => {
    const local = { a: '2', b: '1' };
    const remote = { a: '1', b: '3' };
    const b0 = { a: '1', b: '1' };
    const afterPublish = acceptLocal(b0, local, ['a']);
    const afterPull = acceptRemote(afterPublish, remote, ['b']);
    expect(compare({ a: '2', b: '3' }, { a: '2', b: '3' }, afterPull)).toEqual([]);
  });
});

describe('git blob sha', () => {
  it('matches git hash-object', async () => {
    expect(await gitBlobSha(new TextEncoder().encode('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });
});

describe('names', () => {
  it('slugs titles the way the site expects', () => {
    expect(slugify("Mac 10 - Wireframed and Spunn'd")).toBe('mac-10-wireframed-and-spunnd');
    expect(uniqueSlug('Ocean Fog', ['ocean-fog', 'ocean-fog-2'])).toBe('ocean-fog-3');
  });
  it('makes media names the site renderer accepts', () => {
    const name = safeMediaName('Screenshot 2026-09-04 (1).PNG', ['screenshot-2026-09-04-1.png']);
    expect(name).toBe('screenshot-2026-09-04-1-2.png');
    expect(/^[A-Za-z0-9._-]+$/.test(name)).toBe(true);
  });
  it('writes media markup the renderer understands', () => {
    expect(mediaMarkup('/content/media/clip.mp4')).toBe('<video src="/content/media/clip.mp4" controls></video>');
    expect(mediaMarkup('/content/media/shot-one.webp')).toBe('![shot one](/content/media/shot-one.webp)');
    expect(mediaMarkup('drive:1AbCdEfGhIjKlMnOpQrSt/loop.flac')).toBe('<audio src="drive:1AbCdEfGhIjKlMnOpQrSt/loop.flac" controls></audio>');
    expect(mediaMarkup('drive:1AbCdEfGhIjKlMnOpQrSt/mac.glb')).toBe('<model src="drive:1AbCdEfGhIjKlMnOpQrSt/mac.glb"></model>');
  });
});

describe('article', () => {
  it('sizes by text and the media it uses', () => {
    expect(virtualSizeKB('')).toBe(64);
    expect(virtualSizeKB('![a](/content/media/a.png)\n<video src="/content/media/b.mp4" controls></video>')).toBe(1376);
    expect(referencedMedia('![a](/content/media/a.png) ![b](/content/media/a.png)')).toEqual(['/content/media/a.png']);
  });
  it('flags what the site cannot show', () => {
    const issues = lintArticle('- list\n[link](https://x.y)\n![x](https://x.y/a.png)\n![ok](/content/media/missing.png)\n#### small', new Set());
    expect(issues.map(issue => issue.line)).toEqual([1, 2, 3, 4, 5]);
    expect(lintArticle('# Fine\n\n**bold** and *it*\n\n<video src="/content/media/a.mp4" controls></video>', new Set(['a.mp4']))).toEqual([]);
    expect(lintArticle('<audio src="drive:1AbCdEfGhIjKlMnOpQrSt/a.wav" controls></audio>\n<model src="drive:1AbCdEfGhIjKlMnOpQrSt/a.glb"></model>\n![x](drive:1AbCdEfGhIjKlMnOpQrSt/x.png)', new Set())).toEqual([]);
  });
  it('edits text', () => {
    expect(wrapSelection('hello world', 6, 11, '**', 'x').value).toBe('hello **world**');
    expect(setHeading('one\ntwo', 4, 4, 2).value).toBe('one\n## two');
    expect(setHeading('## one', 0, 0, 0).value).toBe('one');
    expect(insertBlock('para', 4, '![a](/content/media/a.png)').value).toBe('para\n\n![a](/content/media/a.png)\n\n');
  });
});

describe('registry', () => {
  it('round-trips the site format', () => {
    const list = [{ id: 'a', slug: 'a', title: 'A', category: 'Web', sizeKB: 64, releaseDate: '2026-01-01', iconModel: 'cube', iconColor: '#fff', summary: '', tags: [], contentFile: 'content/posts/a.md' }];
    const text = serializeRegistry(list as never);
    expect(text.endsWith('\n')).toBe(true);
    expect(parseRegistry(text)).toEqual(list);
    expect(() => parseRegistry('[{"id":1}]')).toThrow();
  });
  it('finds article files and reorders', () => {
    expect(articlePath({ contentFile: 'content/posts/a.md' })).toBe('public/content/posts/a.md');
    expect(articlePath({ contentFile: '' })).toBeNull();
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
  });
});
