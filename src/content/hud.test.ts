import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT, displayOrder, emptyHud, fontStack, groupByFolder, isEmail, parseHud, parseLinks, serializeHud, textOf, youtubeId } from './hud';
import { renderMarkdown } from './renderMarkdown';
import { youtubeEmbedUrl } from './media';

describe('youtubeId', () => {
  it.each([
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['youtube:dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('reads %s', (input, id) => expect(youtubeId(input)).toBe(id));
  it('rejects things that are not YouTube videos', () => {
    for (const input of ['', 'https://vimeo.com/12345678901', 'dQw4w9WgXc', 'javascript:alert(1)', 'https://evil.example/watch?v=dQw4w9WgXcQ']) {
      expect(youtubeId(input)).toBeNull();
    }
  });
  it('builds a muted autoplay embed on the no-cookie domain', () => {
    expect(youtubeEmbedUrl('dQw4w9WgXcQ')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?.*autoplay=1.*mute=1/);
    expect(youtubeEmbedUrl('dQw4w9WgXcQ', false)).not.toContain('autoplay');
    expect(youtubeEmbedUrl('"><script>')).toBe('');
  });
  it('renders a <youtube> block as an iframe and nothing else', () => {
    const html = renderMarkdown('<youtube id="dQw4w9WgXcQ"></youtube>');
    expect(html).toContain('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?');
    expect(renderMarkdown('<youtube id="dQw4w9WgXcQ" autoplay="0"></youtube>')).not.toContain('autoplay=1');
    expect(renderMarkdown('<youtube id="bad id here"></youtube>')).not.toContain('<iframe');
    expect(renderMarkdown('<youtube id="dQw4w9WgXcQ"></youtube>', { autoplay: false })).not.toContain('autoplay=1');
  });
});

describe('parseHud', () => {
  it('falls back to defaults for junk', () => {
    expect(parseHud(null)).toEqual(emptyHud());
    expect(parseHud({ text: 'x', fonts: 3, folders: {}, progress: 'no', globe: [] })).toEqual(emptyHud());
  });
  it('keeps valid values and drops invalid ones', () => {
    const hud = parseHud({
      text: { 'nav.works': 'PROJECTS', 'not.a.key': 'x', 'nav.about': 5 },
      fonts: { display: 'orbitron', wide: 'comic-sans', mono: 'vt323' },
      folders: ['Renders', ' renders ', 'a/b', '', 'Audio'],
      progress: [
        { id: 'one', title: 'A', progress: 150, updated: '2026-12-01', media: ['/content/media/a.png', 'youtube:dQw4w9WgXcQ', 'https://evil.example/x.png', 'javascript:alert(1)'] },
        { id: 'one', title: 'B', progress: -4, updated: 'yesterday' },
        'junk',
      ],
      globe: { model: 'https://evil.example/x.glb', spin: 99, size: 10, tilt: 'x' },
    });
    expect(hud.text).toEqual({ 'nav.works': 'PROJECTS' });
    expect(hud.fonts).toEqual({ display: 'orbitron', wide: 'michroma', mono: 'vt323' });
    expect(hud.folders).toEqual(['Renders', 'Audio']);
    expect(hud.progress.map(item => item.id)).toEqual(['one', 'one-x']);
    expect(hud.progress[0]).toMatchObject({ progress: 100, updated: '2026-12-01', media: ['/content/media/a.png', 'youtube:dQw4w9WgXcQ'] });
    expect(hud.progress[1]).toMatchObject({ progress: 0, updated: '' });
    expect(hud.globe).toEqual({ model: '', spin: 3, size: 48, tilt: 14 });
  });
  it('round-trips through serializeHud, writing only what changed', () => {
    expect(serializeHud(emptyHud())).toBe('{}\n');
    const hud = parseHud({ text: { 'brand.name': 'NOVA' }, folders: ['Renders'], globe: { model: 'drive:1AbCdEfGhIjKlMnOpQrStUvWxYz012345/orb.glb', spin: 1 } });
    const again = parseHud(JSON.parse(serializeHud(hud)));
    expect(again).toEqual(hud);
    expect(JSON.parse(serializeHud({ ...hud, text: { ...hud.text, 'nav.about': DEFAULT_TEXT['nav.about'] } })).text).toEqual({ 'brand.name': 'NOVA' });
  });
});

describe('wording helpers', () => {
  it('fills {placeholders}', () => {
    expect(textOf({ text: { 'about.stat1.value': '{count} saves' } }, 'about.stat1.value', { count: 4 })).toBe('4 saves');
  });
  it('keeps only https and mailto links', () => {
    expect(parseLinks('Insta | https://instagram.com/x\nBad | javascript:alert(1)\nMail | mailto:a@b.co\nHttp | http://x.com\njunk')).toEqual([
      { label: 'Insta', url: 'https://instagram.com/x' }, { label: 'Mail', url: 'mailto:a@b.co' },
    ]);
  });
  it('checks emails', () => {
    expect(isEmail('me@site.com')).toBe(true);
    expect(isEmail('me@site')).toBe(false);
    expect(isEmail('a"@b.co')).toBe(false);
  });
  it('makes font stacks with fallbacks', () => {
    expect(fontStack('mono', 'vt323')).toMatch(/^'VT323',/);
    expect(fontStack('wide', 'nope')).toMatch(/^'Michroma',/);
  });
});

describe('folders', () => {
  const saves = [{ id: 'a' }, { id: 'b', folder: 'renders' }, { id: 'c', folder: 'Gone' }, { id: 'd', folder: 'Audio' }];
  it('groups by the listed folders, in order, with the rest at the top level', () => {
    const groups = groupByFolder(saves, ['Audio', 'Renders', 'Empty']);
    expect(groups.map(group => [group.folder, group.items.map(item => item.id).join('')])).toEqual([
      ['Audio', 'd'], ['Renders', 'b'], ['Empty', ''], [null, 'ac'],
    ]);
    expect(displayOrder(saves, ['Audio', 'Renders']).map(item => item.id).join('')).toBe('dbac');
  });
});
