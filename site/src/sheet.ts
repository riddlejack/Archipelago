// The front page as the sheet of paper it is: a name that wears out as one copies the copy, and strips along the foot to tear off.
import { STRIPS, type Spot } from './places';
import { calm, el } from './dom';

/** The name. Every press copies the copy once more, and it comes out a little worse, until somebody puts in the original again. */
export function wordmark(): HTMLElement {
  let n = 0;
  const f = document.getElementById('toner')!, part = (t: string) => f.getElementsByTagName(t)[0], b = el('button', { type: 'button', title: 'Copy the copy', 'aria-label': 'Photocopy', onclick: () => { n = (n + 1) % 9; wear(); } }, 'Photocopy');
  const wear = (): void => {
    part('feTurbulence').setAttribute('seed', String(4 + n * 3));
    part('feDisplacementMap').setAttribute('scale', String(2.2 + n * n * 0.42));
    part('feGaussianBlur').setAttribute('stdDeviation', String(0.35 + n * 0.16));
    part('feColorMatrix').setAttribute('values', `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -15 0 0 ${(11.2 - n * 0.42).toFixed(2)}`);
    if (!calm) b.animate([{ clipPath: 'inset(0 100% 0 -2%)' }, { clipPath: 'inset(0 -2% 0 -2%)' }], { duration: 420, easing: 'cubic-bezier(.45,.05,.4,1)' });
  };
  return b;
}

const TAKEN = 'photocopy:strips';
/** The strips. One that has been taken is gone for as long as the tab is open; two were gone already. */
export function strips(on: { go(s: Spot): void; look(s: Spot | null): void; mine(): void }): HTMLElement & { hang(l: Spot[]): void } {
  const read = (): string[] => { try { return JSON.parse(sessionStorage.getItem(TAKEN) ?? 'null') as string[] ?? ['Petra', 'Bruges']; } catch { return []; } };
  let gone = read(), turn = 0, hung = STRIPS;
  const list = el('ul', { class: 'tabs', 'aria-label': 'Places to try' });
  const strip = (name: string, take: () => void, s: Spot | null): HTMLElement => {
    const li = el('li');
    if (gone.includes(name)) { li.append(el('div', { class: 'torn' })); return li; }
    const b = el('button', { type: 'button' }, el('span', {}, name));
    const soon = (to: Spot | null) => { clearTimeout(turn); turn = window.setTimeout(() => on.look(to), to ? 180 : 500); };
    if (s) { b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') soon(s); }); b.addEventListener('pointerleave', () => soon(null)); b.addEventListener('focus', () => { if (b.matches(':focus-visible')) soon(s); }); }
    b.addEventListener('click', () => {
      clearTimeout(turn);
      if (!s) return take();
      gone = gone.length + 1 >= hung.length ? [] : [...gone, name];
      try { sessionStorage.setItem(TAKEN, JSON.stringify(gone)); } catch { /* it grows back, then */ }
      li.prepend(el('div', { class: 'torn' }));
      void b.animate([{ transform: 'none' }, { transform: 'translateY(9px) rotate(1.5deg)', offset: 0.3 }, { transform: 'translate(14px, 190px) rotate(13deg)' }], { duration: calm ? 1 : 420, easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' }).finished.then(() => { b.remove(); if (!gone.length) draw(); });
      take();
    });
    li.append(b);
    return li;
  };
  const draw = (): void => { list.replaceChildren(strip('Where I am now', on.mine, null), ...hung.map((s) => strip(s.name, () => on.go(s), s))); };
  draw();
  return Object.assign(list, { hang(l: Spot[]): void { if (l.map((s) => s.name).join() !== hung.map((s) => s.name).join()) { hung = l; draw(); } } });
}
