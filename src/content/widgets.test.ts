import { describe, expect, it } from 'vitest';
import { parseWidgetLine, widgetHtml, widgetLine } from './widgets';
import { renderMarkdown } from './renderMarkdown';

const A = '/content/media/a.png';
const B = '/content/media/b.webp';
const D = 'drive:1AbCdEfGhIjKlMnOpQrStUvWxYz012345/c.jpg';
const resolve = (ref: string) => `https://x.test/${ref.replace(/[^a-z0-9.]/gi, '')}`;

describe('carousel', () => {
  it('parses, keeping only picture references', () => {
    expect(parseWidgetLine(`<carousel src="${A} ${D} /content/media/song.mp3 javascript:alert(1) ${B}"></carousel>`))
      .toEqual({ kind: 'carousel', refs: [A, D, B], hidden: false });
    expect(parseWidgetLine('<carousel src="javascript:alert(1)"></carousel>')).toBeNull();
    expect(parseWidgetLine(`<carousel src="${A}" hidden="1"></carousel>`)).toMatchObject({ hidden: true });
  });
  it('round-trips', () => {
    const line = `<carousel src="${A} ${B}" hidden="1"></carousel>`;
    expect(widgetLine(parseWidgetLine(line)!)).toBe(line);
  });
  it('renders slides with back/forward buttons, and nothing when hidden', () => {
    const html = renderMarkdown(`<carousel src="${A} ${B}"></carousel>`, { resolve });
    expect(html).toContain('class="post-carousel"');
    expect(html.match(/class="pc-slide/g)).toHaveLength(2);
    expect(html).toContain('pc-prev');
    expect(html).toContain('1 / 2');
    expect(renderMarkdown(`<carousel src="${A}"></carousel>`, { resolve })).not.toContain('pc-prev');
    expect(renderMarkdown(`<carousel src="${A} ${B}" hidden="1"></carousel>`, { resolve })).toBe('');
  });
});

describe('before / after', () => {
  it('parses and clamps', () => {
    expect(parseWidgetLine(`<compare before="${A}" after="${B}" start="140" before-label="Raw" after-label="Graded"></compare>`))
      .toEqual({ kind: 'compare', before: A, after: B, start: 100, beforeLabel: 'Raw', afterLabel: 'Graded', hidden: false });
    expect(parseWidgetLine(`<compare before="${A}"></compare>`)).toBeNull();
    expect(parseWidgetLine(`<compare before="${A}" after="https://evil.test/x.png"></compare>`)).toBeNull();
  });
  it('round-trips, writing only what is not default', () => {
    expect(widgetLine({ kind: 'compare', before: A, after: B, start: 50, beforeLabel: '', afterLabel: '', hidden: false }))
      .toBe(`<compare before="${A}" after="${B}"></compare>`);
    const line = `<compare before="${A}" after="${B}" start="30" before-label="Raw" after-label="Final" hidden="1"></compare>`;
    expect(widgetLine(parseWidgetLine(line)!)).toBe(line);
  });
  it('renders a slider with escaped labels', () => {
    const html = widgetHtml({ kind: 'compare', before: A, after: B, start: 30, beforeLabel: 'Raw & cut', afterLabel: '', hidden: false }, resolve);
    expect(html).toContain('class="cmp-range" type="range" min="0" max="100" value="30"');
    expect(html).toContain('Raw &amp; cut');
    expect(html).toContain('>AFTER<');
    expect(html).not.toContain('style=');
  });
  it('strips quotes and brackets from labels', () => {
    const line = widgetLine({ kind: 'compare', before: A, after: B, start: 50, beforeLabel: '"><script>', afterLabel: '', hidden: false });
    expect(line).not.toMatch(/<script|"">/);
    expect(parseWidgetLine(line)).not.toBeNull();
  });
});
