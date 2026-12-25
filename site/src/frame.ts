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
  /** Somebody's own photo, or the example again. */
  show(url: string | null): void {
    this.root.toggleAttribute('data-own', !!url);
    this.under.onload = () => dispatchEvent(new Event('resize')); // (what is under it moves)
    this.under.src = url ?? print;
    this.under.alt = url ? 'Your photo' : '';
    this.under.onerror = url ? () => { this.under.removeAttribute('src'); } : null; // (not every browser can show every kind)
  }
}
