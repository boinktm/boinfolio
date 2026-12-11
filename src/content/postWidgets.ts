import './postWidgets.css';

/** Show slide `index` of a carousel (wrapping around). */
function show(carousel: Element, index: number) {
  const slides = carousel.querySelectorAll('.pc-slide');
  if (!slides.length) return;
  const next = (index + slides.length) % slides.length;
  slides.forEach((slide, i) => slide.classList.toggle('is-on', i === next));
  carousel.querySelectorAll('.pc-dot').forEach((dot, i) => {
    dot.classList.toggle('is-on', i === next);
    dot.setAttribute('aria-current', i === next ? 'true' : 'false');
  });
  const count = carousel.querySelector('.pc-count');
  if (count) count.textContent = `${next + 1} / ${slides.length}`;
}

const current = (carousel: Element) => Math.max(0, [...carousel.querySelectorAll('.pc-slide')].findIndex(slide => slide.classList.contains('is-on')));

function setPosition(compare: HTMLElement, value: number) {
  compare.style.setProperty('--pos', `${Math.min(100, Math.max(0, value))}%`);
}

/**
 * Wire up the carousels and before/after sliders inside an article. Call it
 * again whenever the article's HTML changes; the returned function unhooks it.
 */
export function attachPostWidgets(host: HTMLElement | null): () => void {
  if (!host) return () => undefined;
  host.querySelectorAll<HTMLElement>('.post-compare').forEach(compare => {
    const range = compare.querySelector<HTMLInputElement>('.cmp-range');
    setPosition(compare, Number(range?.value ?? compare.dataset.start ?? 50));
  });

  const onClick = (event: MouseEvent) => {
    const button = (event.target as Element | null)?.closest('.pc-nav, .pc-dot');
    const carousel = button?.closest('.post-carousel');
    if (!button || !carousel || !host.contains(carousel)) return;
    event.preventDefault();
    if (button.classList.contains('pc-dot')) show(carousel, Number((button as HTMLElement).dataset.index ?? 0));
    else show(carousel, current(carousel) + (button.classList.contains('pc-prev') ? -1 : 1));
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const carousel = (event.target as Element | null)?.closest('.post-carousel');
    if (!carousel || !host.contains(carousel)) return;
    event.preventDefault();
    show(carousel, current(carousel) + (event.key === 'ArrowLeft' ? -1 : 1));
  };
  const onInput = (event: Event) => {
    const range = event.target as HTMLInputElement | null;
    if (!range?.classList?.contains('cmp-range')) return;
    const compare = range.closest<HTMLElement>('.post-compare');
    if (compare) setPosition(compare, Number(range.value));
  };

  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);
  host.addEventListener('input', onInput);
  return () => {
    host.removeEventListener('click', onClick);
    host.removeEventListener('keydown', onKey);
    host.removeEventListener('input', onInput);
  };
}
