import { describe, expect, it } from 'vitest';
import { renderMarkdown, withBaseUrl } from './renderMarkdown';
import { driveIdFromInput, driveUrl, mediaKind, parseMediaRef, parseSiteConfig, resolveMediaUrl } from './media';

const DRIVE_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const KEY = 'AIzaSyA1234567890abcdefghijklmnopqrstu';

describe('save article markdown', () => {
  it('renders headings, images, and allowed video tags', () => {
    const html = renderMarkdown('# Project Breakdown\n\nCustom assets.\n\n![Wireframe](/content/media/wireframe.webp)\n\n<video src="/content/media/showcase.mp4"></video>');
    expect(html).toContain('<h1>Project Breakdown</h1>');
    expect(html).toContain(`<img alt="Wireframe" src="${withBaseUrl('/content/media/wireframe.webp')}" loading="lazy" />`);
    expect(html).toContain(`<video src="${withBaseUrl('/content/media/showcase.mp4')}" controls preload="metadata" playsinline></video>`);
    expect(renderMarkdown('<video src="https://evil.example/x.mp4"></video>')).toContain('evil.example');
    expect(renderMarkdown('<video src="https://evil.example/x.mp4"></video>')).not.toContain('<video src="https://evil.example');
  });

  it('prefixes stored media paths with the Vite base URL', () => {
    expect(withBaseUrl('/content/media/wireframe.webp', './')).toBe('./content/media/wireframe.webp');
    expect(withBaseUrl('/content/media/wireframe.webp', '/boinkfolio/')).toBe('/boinkfolio/content/media/wireframe.webp');
  });

  it('renders Drive media, audio and inline 3D models', () => {
    const resolve = (ref: string) => resolveMediaUrl(ref, { driveApiKey: KEY });
    const html = renderMarkdown(
      `![shot](drive:${DRIVE_ID}/shot.webp)\n\n<audio src="drive:${DRIVE_ID}/loop.wav" controls></audio>\n\n<model src="drive:${DRIVE_ID}/mac10.glb"></model>`,
      { resolve },
    );
    const url = driveUrl(DRIVE_ID, KEY).replace(/&/g, '&amp;');
    expect(html).toContain(`<img alt="shot" src="${url}"`);
    expect(html).toContain(`<audio src="${url}" controls preload="metadata"></audio>`);
    expect(html).toContain(`<div class="post-model" data-model-src="${url}" data-model-ext="glb"></div>`);
  });

  it('never lets text escape into markup', () => {
    const attacks = [
      '<img src=x onerror=alert(1)>',
      '![x" onerror="alert(1)](/content/media/a.png)',
      '![*a*](/content/media/a.png) b*',
      '<video src="/content/media/a.mp4" onplay="alert(1)"></video>',
      '<model src="javascript:alert(1)"></model>',
      '![x](drive:short)',
      '\u00000\u0000',
    ];
    const allowed = new Set(['alt', 'src', 'loading', 'controls', 'preload', 'playsinline', 'class', 'data-model-src', 'data-model-ext']);
    for (const attack of attacks) {
      const html = renderMarkdown(attack);
      expect(html).not.toMatch(/="\s*javascript:/i);
      for (const tag of html.matchAll(/<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>/gi)) {
        expect(['p', 'img', 'em', 'strong', 'video', 'audio', 'div', 'h1', 'h2', 'h3']).toContain(tag[1]);
        for (const attr of (tag[2] ?? '').matchAll(/\s+([a-z-]+)(?:="[^"]*")?/gi)) expect(allowed.has(attr[1]!)).toBe(true);
      }
      // Whatever is left after removing well-formed tags must contain no markup.
      expect(html.replace(/<\/?[a-z0-9]+(?:\s+[a-z-]+(?:="[^"]*")?)*\s*\/?>/gi, '')).not.toMatch(/[<>"]/);
    }
    expect(renderMarkdown('![*a*](/content/media/a.png) b*')).toContain('alt="*a*"');
  });
});

describe('media references', () => {
  it('parses local and Drive references', () => {
    expect(parseMediaRef('/content/media/a.png')).toEqual({ source: 'local', name: 'a.png' });
    expect(parseMediaRef('content/media/a.glb')).toEqual({ source: 'local', name: 'a.glb' });
    expect(parseMediaRef(`drive:${DRIVE_ID}/a.glb`)).toEqual({ source: 'drive', id: DRIVE_ID, name: 'a.glb' });
    expect(parseMediaRef('https://example.com/a.png')).toBeNull();
    expect(parseMediaRef('/content/media/../x')).toBeNull();
  });
  it('reads every kind of Drive link', () => {
    expect(driveIdFromInput(`https://drive.google.com/file/d/${DRIVE_ID}/view?usp=sharing`)).toBe(DRIVE_ID);
    expect(driveIdFromInput(`https://drive.google.com/open?id=${DRIVE_ID}`)).toBe(DRIVE_ID);
    expect(driveIdFromInput(`https://drive.usercontent.google.com/download?id=${DRIVE_ID}&export=view`)).toBe(DRIVE_ID);
    expect(driveIdFromInput(DRIVE_ID)).toBe(DRIVE_ID);
    expect(driveIdFromInput('hello world')).toBeNull();
  });
  it('only trusts well-formed API keys', () => {
    expect(parseSiteConfig({ driveApiKey: KEY })).toEqual({ driveApiKey: KEY });
    expect(parseSiteConfig({ driveApiKey: 'x"><script>' })).toEqual({});
    expect(driveUrl(DRIVE_ID, 'bad key')).toContain('drive.usercontent.google.com');
  });
  it('knows media kinds', () => {
    expect(mediaKind('a.GLB')).toBe('model');
    expect(mediaKind('a.flac')).toBe('audio');
    expect(mediaKind('a.mov')).toBe('video');
  });
});
