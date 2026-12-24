// Before and after: the pictures that a place was judged by, with the lamp between them to be pulled across.
import { el, icon } from './dom';

const there = (src: string): Promise<HTMLImageElement | null> => new Promise((f) => { const i = new Image(); i.onload = () => f(i); i.onerror = () => f(null); i.src = src; });

/** The pairs that lie beside a place (before-1.jpg, after-1.jpg, …), as many as the list of finished worlds says there are. */
export async function pairs(id: string, many: number): Promise<[HTMLImageElement, HTMLImageElement][]> {
  const out: [HTMLImageElement, HTMLImageElement][] = [], base = `./earth/${id.split('/').map(encodeURIComponent).join('/')}/`;
  for (let n = 1; n <= Math.min(many, 6); n++) {
    const [a, b] = await Promise.all([there(`${base}before-${n}.jpg`), there(`${base}after-${n}.jpg`)]);
    if (!a || !b) break;
    out.push([a, b]);
  }
  return out;
}

export function compare(name: string, by: string[], all: [HTMLImageElement, HTMLImageElement][]): void {
  let at = 0;
  const box = el('div', { class: 'pair' }), from = document.activeElement as HTMLElement | null;
  const slider = el('input', { type: 'range', min: '0', max: '100', step: '0.5', value: '50', 'aria-label': 'Slide between before and after', oninput: () => box.style.setProperty('--at', `${slider.value}%`) });
  const put = () => { const [a, b] = all[at]; a.alt = `${name} before`; b.alt = `${name} after`; box.style.setProperty('--at', '50%'); slider.value = '50'; box.style.aspectRatio = `${a.naturalWidth} / ${a.naturalHeight}`; box.replaceChildren(a, b, el('i', { 'aria-hidden': 'true' }), el('span', {}, 'Before'), el('span', {}, 'After'), slider); count.textContent = all.length > 1 ? `${at + 1} of ${all.length}` : ''; };
  const count = el('span', {}), dialog = el('dialog', { class: 'compare', 'aria-label': `${name}, before and after` },
    el('header', {}, el('h2', {}, name), el('p', {}, by.length ? `Made better by ${by.join(', ')}` : ''), el('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('shut'))), box,
    el('footer', {}, count, all.length > 1 && el('button', { type: 'button', class: 'word', onclick: () => { at = (at + 1) % all.length; put(); } }, 'Next view')));
  dialog.addEventListener('close', () => { dialog.remove(); from?.focus?.(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  put();
  document.body.append(dialog);
  dialog.showModal();
}
