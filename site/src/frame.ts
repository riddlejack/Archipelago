// Where a photo is laid on the glass. Until somebody does, an example lies in it: a print of 1942, and under the lamp the same view as a copy of the place.
import { calm, el } from './dom';
import copy from './example/copy.webp?url';
import print from './example/photo.webp?url';

export class Frame {
  private readonly under = el('img', { src: print, alt: '', draggable: 'false' });
  private readonly over = el('img', { src: copy, alt: '', draggable: 'false' });
  private readonly held = el('div', {}, this.over);
  private readonly sheet = el('div', { class: 'sheet-over' }, this.held);
  private readonly whose = el('small', {}, 'Ansel Adams, 1942');
  /** the picture; a press on it is as good as one on the button */
  readonly root: HTMLElement;

  /** The example's own place is among the finished ones: it can be stepped into right away, or (`outside`) looked at from where the photo was taken. */
  offer(go: () => void, outside = false): void {
    this.whose.replaceChildren('Ansel Adams, 1942. ', el('button', { type: 'button', class: 'word', onclick: (e: Event) => { e.stopPropagation(); go(); } }, outside ? 'See this one in 3D' : 'Step into this one'));
  }
  constructor(pick: () => void) {
    this.root = el('div', { class: 'frame', onclick: pick }, this.under, this.sheet, this.whose);
    // under a finger or a pointer the lamp goes where that is; let go, it wanders on by itself
    const at = (e: PointerEvent): void => {
      if (this.root.hasAttribute('data-own')) return;
      const r = this.root.getBoundingClientRect(), v = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      this.root.setAttribute('data-held', '');
      this.sheet.style.transform = `translateX(${(v - 1) * 100}%)`;
      this.held.style.transform = `translateX(${(1 - v) * 100}%)`;
    };
    this.root.addEventListener('pointermove', at);
    this.root.addEventListener('pointerleave', () => { if (calm) return; this.root.removeAttribute('data-held'); this.sheet.style.transform = this.held.style.transform = ''; });
  }
  private line: SVGSVGElement | null = null;
  /** The edge of the sky is drawn on the photo from left to right: the line it will be known by. `edge`: column by column, as shares of its height. */
  trace(edge: number[]): void {
    this.line?.remove();
    const NS = 'http://www.w3.org/2000/svg', svg = (this.line = document.createElementNS(NS, 'svg')), step = Math.max(1, Math.floor(edge.length / 300));
    let d = '', on = false;
    for (let i = 0; i < edge.length; i += step) { const y = edge[i], is = y > 0.004 && y < 0.996; if (is) d += `${on ? 'L' : 'M'}${((1000 * i) / edge.length).toFixed(1)} ${(1000 * y).toFixed(1)}`; on = is; }
    if (!d) return;
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.setAttribute('viewBox', '0 0 1000 1000');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(path);
    this.root.append(svg);
    if (!calm) svg.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 1400, easing: 'cubic-bezier(.3,0,.2,1)' });
  }
  /** Somebody's own photo, or the example again. */
  show(url: string | null): void {
    this.line?.remove();
    this.line = null;
    this.root.toggleAttribute('data-own', !!url);
    this.under.onload = () => dispatchEvent(new Event('resize')); // (what is under it moves)
    this.under.src = url ?? print;
    this.under.alt = url ? 'Your photo' : '';
    this.under.onerror = url ? () => { this.under.removeAttribute('src'); } : null; // (not every browser can show every kind)
  }
}
