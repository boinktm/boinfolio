import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../src/content/renderMarkdown';
import { fromMarkdown, makeBlock, moveBlock, refsIn, toMarkdown } from './blocks';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const SAMPLES = [
  '',
  'Animation rendered in Blender 5.2 Cycles\n\nPost FX and Assembly in DaVinci Resolve 21\n\n![screenshot 2026 09 04 212903](/content/media/screenshot-2026-09-04-212903.webp)\n\n\n',
  '# Title\nline one\nline two with **bold** and *it*\n\n## Sub\n\n<video src="/content/media/a.mp4" controls></video>\nafter video',
  `### Small\n![a](drive:${ID}/a.png) text beside\n\n<audio src="drive:${ID}/loop.wav" controls></audio>\n<model src="drive:${ID}/mac.glb"></model>\n\n#### not a heading\n- not a list`,
  '![one](/content/media/a.png)\n![two](/content/media/b.png)',
  '   \n\n#heading without space\n\n# \n',
];

describe('blocks', () => {
  it('round-trips without changing what the site shows', () => {
    for (const markdown of SAMPLES) {
      // Empty headings show nothing on the site, so dropping them is the only allowed difference.
      expect(renderMarkdown(toMarkdown(fromMarkdown(markdown)))).toBe(renderMarkdown(markdown).replace(/<h([1-3])><\/h\1>/g, ''));
    }
  });
  it('splits articles into the blocks a person would expect', () => {
    const types = fromMarkdown(SAMPLES[2]!).map(block => block.type);
    expect(types).toEqual(['heading', 'text', 'heading', 'video', 'text']);
    expect(fromMarkdown(SAMPLES[1]!).map(block => block.type)).toEqual(['text', 'text', 'image']);
    expect(fromMarkdown(SAMPLES[3]!).map(block => block.type)).toEqual(['heading', 'text', 'audio', 'model', 'text']);
  });
  it('writes new media blocks the renderer understands, and skips empty placeholders', () => {
    const blocks = [makeBlock('heading'), makeBlock('image', `drive:${ID}/hero-shot.webp`), makeBlock('model'), makeBlock('audio', '/content/media/x.mp3')];
    expect(toMarkdown(blocks)).toBe(`![hero shot](drive:${ID}/hero-shot.webp)\n\n<audio src="/content/media/x.mp3" controls></audio>\n`);
  });
  it('keeps a text block one paragraph even if it gains blank lines', () => {
    expect(toMarkdown([{ id: 'a', type: 'text', text: 'one\n\n\ntwo' }])).toBe('one\ntwo\n');
  });
  it('moves blocks', () => {
    const blocks = fromMarkdown('# a\n\nb\n\nc');
    const [a, b, c] = blocks.map(block => block.id);
    expect(moveBlock(blocks, a!, 3).map(block => block.id)).toEqual([b, c, a]);
    expect(moveBlock(blocks, c!, 0).map(block => block.id)).toEqual([c, a, b]);
    expect(moveBlock(blocks, b!, 1).map(block => block.id)).toEqual([a, b, c]);
  });
  it('finds every media reference', () => {
    expect(refsIn(SAMPLES[3]!)).toEqual([`drive:${ID}/a.png`, `drive:${ID}/loop.wav`, `drive:${ID}/mac.glb`]);
  });
});

import { libraryItems, mergeDrive, parseLibrary, replaceRef, safeDriveName, serializeLibrary } from './library';

describe('library', () => {
  it('round-trips and drops anything unsafe', () => {
    const items = [{ id: '1AbCdEfGhIjKlMnOpQrSt', name: 'mac.glb', size: 10, createdTime: '2026-12-01' }];
    expect(parseLibrary(serializeLibrary(items))).toEqual(items);
    expect(parseLibrary('{"drive":[{"id":"x"},{"id":"1AbCdEfGhIjKlMnOpQrSt","name":"../../evil\\"name.png","size":1}]}')).toEqual([
      { id: '1AbCdEfGhIjKlMnOpQrSt', name: 'evil-name.png', size: 1 },
    ]);
  });
  it('names Drive files safely', () => {
    expect(safeDriveName('My Render (final).MP4')).toBe('My-Render-final.mp4');
  });
  it('merges and lists both sources', () => {
    const merged = mergeDrive([{ id: '1AbCdEfGhIjKlMnOpQrSt', name: 'a.png', size: 1, createdTime: '1' }], [{ id: '2AbCdEfGhIjKlMnOpQrSt', name: 'b.wav', size: 2, createdTime: '2' }]);
    expect(merged.map(item => item.name)).toEqual(['b.wav', 'a.png']);
    const list = libraryItems([{ path: 'public/content/media/c.mp4', size: 3, sha: 's', absolute: 'c' }], merged);
    expect(list.map(item => [item.source, item.kind, item.ref])).toEqual([
      ['drive', 'audio', 'drive:2AbCdEfGhIjKlMnOpQrSt/b.wav'], ['drive', 'image', 'drive:1AbCdEfGhIjKlMnOpQrSt/a.png'], ['local', 'video', '/content/media/c.mp4'],
    ]);
  });
  it('rewrites references when a file moves to Drive', () => {
    expect(replaceRef('![a](/content/media/a.png) ![b](/content/media/a.png)', '/content/media/a.png', 'drive:1AbCdEfGhIjKlMnOpQrSt/a.png'))
      .toBe('![a](drive:1AbCdEfGhIjKlMnOpQrSt/a.png) ![b](drive:1AbCdEfGhIjKlMnOpQrSt/a.png)');
  });
});

describe('youtube blocks', () => {
  it('round-trips a YouTube player and its autoplay flag', () => {
    const md = 'Intro\n\n<youtube id="dQw4w9WgXcQ"></youtube>\n\n<youtube id="abcdefghijk" autoplay="0"></youtube>\n';
    const blocks = fromMarkdown(md);
    expect(blocks.map(block => block.type)).toEqual(['text', 'youtube', 'youtube']);
    expect(blocks[2]).toMatchObject({ videoId: 'abcdefghijk', autoplay: false });
    expect(toMarkdown(blocks)).toBe(md);
  });
  it('leaves out a player with no video yet', () => {
    expect(toMarkdown([makeBlock('youtube')])).toBe('');
    expect(toMarkdown([makeBlock('youtube', 'https://youtu.be/dQw4w9WgXcQ')])).toBe('<youtube id="dQw4w9WgXcQ"></youtube>\n');
  });
});

describe('carousel and before/after blocks', () => {
  const A = '/content/media/a.png';
  const B = '/content/media/b.png';
  it('round-trip through the editor', () => {
    const md = `Intro\n\n<carousel src="${A} ${B}"></carousel>\n\n<compare before="${A}" after="${B}" start="25" hidden="1"></compare>\n`;
    const blocks = fromMarkdown(md);
    expect(blocks.map(block => block.type)).toEqual(['text', 'carousel', 'compare']);
    expect(blocks[2]).toMatchObject({ type: 'compare', start: 25, hidden: true });
    expect(toMarkdown(blocks)).toBe(md);
  });
  it('leaves unfinished ones out of the article', () => {
    expect(toMarkdown([makeBlock('carousel'), makeBlock('compare', A)])).toBe('');
    expect(toMarkdown([makeBlock('carousel', A)])).toBe(`<carousel src="${A}"></carousel>\n`);
  });
});
