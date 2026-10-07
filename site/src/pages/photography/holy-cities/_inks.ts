// The rail's inks, block by block (October 7, 2026; docs/photography-run/rooms/holy-cities-decisions.md, "Why the old
// joins greyed and cut").
//
//   import './_inks';        (once, from _HolyCities.astro)
//
// The room's shell turns the rail's ink once, at one lightness, for the whole rail at the same instant, from where a
// gap of plain ground stands on the page: it does not know what is painted. Every join before this one was built
// round that turn (a veil, a grey gap, a fade). Here each block of the rail's text (the room's title, the dates, the
// caption's title, its lines) and each small label in the photographs' column takes its ink from the luminance of
// what is painted behind it: the painted grounds say what that is (_elevator.ts registerShaftGround, shaftLumAt).
//
//   - Light ink where the ground behind the block is darker than the mark at which white and black read alike
//     (luminance 0.179, where each has 4.58:1), dark ink where it is lighter. The ink is the room's own for that
//     side, moved toward white (or black) only as far as it must go to keep 4.5:1 on the lightest (or darkest) stone
//     behind the block: a line on candlelit stone is the room's soft grey, and goes to white as daylight comes up
//     under it.
//   - A block changes side once, as its own ground crosses the mark. Where the ground crosses within the block's own
//     height (Jerusalem's last ledge: the wall over it is under the mark, the stone under it over it), the block
//     takes both inks, each on its own side of that line on the page, the line riding the page under the text, as the
//     dune's crest and the wet sand's edge do in Sand to sea's rail (sand-to-sea/_ground.ts). Nothing fades through
//     a mid tone; nothing is laid behind the text.
//   - A pure function of the scroll position and of the page as laid out: the grounds answer for a place on the page
//     without their flames' flicker, so an ink never changes at rest and is the same arriving from above or below.
//   - Where no painted ground answers (the landing, the Holy Sepulchre's rows, Elsewhere, the ending) the block is
//     left to the shell's inks, as before.
//
// No layout is read while the page scrolls: the blocks' boxes are read when the rail or the page is laid out again.
// Debug: ?inks=off leaves every block to the shell; window.__hcInks.state() says what each block has.

import { shaftLumAt } from './_elevator';

/** The luminance at which white and black inks read alike. */
const MARK = 0.1791;
/** The contrast kept on the painted pixels (WCAG 2), with the stone's own variation allowed for. */
const WANT = 4.6;
/** What a ground says is taken with this much to spare either way (the grain, the dither, a canvas drawn at fewer
 *  px than the screen's). A ground whose stone varies more than that says the lightest it paints where it is under
 *  the mark and the darkest where it is over it (Jerusalem's does: _candles-ground.ts stoneInkLum). */
const OVER = 1.06;
const UNDER = 0.94;
/** The steps an ink moves toward white or black in (so a scroll rewrites a block's colour rarely). */
const STEPS = 24;

type Role = 'ink' | 'muted' | 'accent';
type Rgb = [number, number, number];
const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as Rgb;
};
/** The room's own inks (linear RGB): light as the shell's night inks (components/room/room.ts INK, INK_MUTED, and its
 *  accent on the Holy Sepulchre's black, oklch(0.86 0.03 62)); dark as this room's day inks (_HolyCities.astro). */
const LIGHT: Record<Role, Rgb> = { ink: hex('#ebe7e0'), muted: hex('#a8a39a'), accent: hex('#e0cdbe') };
const DARK: Record<Role, Rgb> = { ink: hex('#17120d'), muted: hex('#100c09'), accent: hex('#2b1d0b') };
const lumOf = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const css = (c: Rgb) =>
  `rgb(${c.map((v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055))).join(' ')})`;

/** The ink of a role on ground whose luminance runs from lo to hi (as the grounds say it), on the light or dark side. */
function inkOn(role: Role, light: boolean, lo: number, hi: number): string {
  const base = (light ? LIGHT : DARK)[role];
  const y0 = lumOf(base);
  if (light) {
    const need = WANT * (hi * OVER + 0.05) - 0.05;
    if (y0 >= need) return css(base);
    const m = Math.min(1, Math.ceil(((need - y0) / (1 - y0)) * STEPS) / STEPS);
    return css(base.map((v) => v + (1 - v) * m) as Rgb);
  }
  const need = (lo * UNDER + 0.05) / WANT - 0.05;
  if (y0 <= need) return css(base);
  const m = need <= 0 ? 1 : Math.min(1, Math.ceil((1 - need / y0) * STEPS) / STEPS);
  return css(base.map((v) => v * (1 - m)) as Rgb);
}

interface Block {
  el: HTMLElement;
  role: Role;
  /** its box: window px while the rail is pinned (`pinned`), else document px */
  top: number;
  bottom: number;
  pinned: boolean;
  /** it draws with the room's ink variables (a drawing), not with its own colour (text) */
  vars: boolean;
  key: string;
}
interface Plan {
  key: string;
  /** one ink, or two with the line between them (px from the block's top) */
  a: string;
  b?: string;
  y?: number;
  side: 'light' | 'dark' | 'split';
}

/** What a block takes over the stretch of the page from y0 to y1 (document px), or null where no ground answers. */
function planFor(role: Role, y0: number, y1: number): Plan | null {
  const n = Math.max(2, Math.ceil((y1 - y0) / 4));
  const ys: number[] = [];
  const ls: number[] = [];
  for (let k = 0; k <= n; k++) {
    const y = y0 + ((y1 - y0) * k) / n;
    const l = shaftLumAt(y);
    if (l === null) continue;
    ys.push(y);
    ls.push(l);
  }
  if (!ls.length) return null;
  let turns = 0;
  let at = -1;
  for (let k = 1; k < ls.length; k++)
    if (ls[k] < MARK !== ls[k - 1] < MARK) {
      turns++;
      at = k;
    }
  const range = (from: number, to: number) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = from; k < to; k++) {
      lo = Math.min(lo, ls[k]);
      hi = Math.max(hi, ls[k]);
    }
    return [lo, hi];
  };
  if (turns === 1) {
    // the ground crosses the mark once within the block: find the line (the grounds may step there) and take both inks
    let a = ys[at - 1];
    let b = ys[at];
    const upperLight = ls[at - 1] < MARK;
    for (let i = 0; i < 6; i++) {
      const m = (a + b) / 2;
      const l = shaftLumAt(m);
      if (l === null) break;
      if (l < MARK === upperLight) a = m;
      else b = m;
    }
    const line = Math.round(((a + b) / 2 - y0) * 4) / 4;
    const [lo0, hi0] = range(0, at);
    const [lo1, hi1] = range(at, ls.length);
    const up = inkOn(role, upperLight, lo0, hi0);
    const down = inkOn(role, !upperLight, lo1, hi1);
    return { key: `s|${up}|${down}|${line}`, a: up, b: down, y: line, side: 'split' };
  }
  // one side (or, where a ground wavers about the mark, the side most of the block is on)
  let lightN = 0;
  for (const l of ls) if (l < MARK) lightN++;
  const light = lightN * 2 >= ls.length;
  const [lo, hi] = range(0, ls.length);
  const ink = inkOn(role, light, light ? lo : Math.max(lo, MARK), light ? Math.min(hi, MARK) : hi);
  return { key: `o|${ink}`, a: ink, side: light ? 'light' : 'dark' };
}

const STYLE = `
.hc-ink-split{background-image:linear-gradient(to bottom,var(--hc-ink-a) 0,var(--hc-ink-a) var(--hc-ink-y),var(--hc-ink-b) var(--hc-ink-y),var(--hc-ink-b) 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
`;

function mount(room: HTMLElement): void {
  if (!document.querySelector('style[data-hc-inks]')) {
    const st = document.createElement('style');
    st.dataset.hcInks = '';
    st.textContent = STYLE;
    document.head.appendChild(st);
  }
  const desk = window.matchMedia('(min-width: 960px)');
  const railInner = room.querySelector<HTMLElement>('.rail__inner');
  const column = room.querySelector<HTMLElement>('.scroll');
  /** The rail's blocks and the column's labels, by what ink each is drawn in. */
  const RAIL: [string, Role, boolean][] = [
    ['.rail__title', 'ink', false],
    ['.rail__alt', 'muted', false],
    ['[data-hc-when]', 'muted', false],
    ['.hc-place', 'ink', true],
    ['.now__title', 'accent', false],
    ['.now__sig', 'muted', false],
    ['.now__exp', 'muted', false],
    ['.hc-standin', 'muted', false],
  ];
  let blocks: Block[] = [];
  let state: Record<string, unknown>[] = [];

  const read = () => {
    const y = window.scrollY;
    const pinned = desk.matches;
    const old = new Map(blocks.map((b) => [b.el, b.key]));
    const next: Block[] = [];
    const take = (el: HTMLElement, role: Role, vars: boolean, pin: boolean) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      next.push({ el, role, vars, pinned: pin, top: pin ? r.top : r.top + y, bottom: pin ? r.bottom : r.bottom + y, key: old.get(el) ?? '' });
    };
    if (railInner) for (const [sel, role, vars] of RAIL) for (const el of railInner.querySelectorAll<HTMLElement>(sel)) take(el, role, vars, pinned);
    if (column) for (const el of column.querySelectorAll<HTMLElement>('.visit__label')) take(el, 'muted', false, false);
    // a block that is no longer shown goes back to the shell's ink
    const kept = new Set(next.map((b) => b.el));
    for (const b of blocks) if (!kept.has(b.el)) clear(b);
    blocks = next;
  };

  const clear = (b: Block) => {
    if (b.key === '') return;
    b.key = '';
    const st = b.el.style;
    b.el.classList.remove('hc-ink-split');
    delete b.el.dataset.hcInk;
    for (const p of ['color', '--ink', '--ink-muted', '--accent', '--hc-ink-a', '--hc-ink-b', '--hc-ink-y']) st.removeProperty(p);
  };
  const paint = (b: Block, p: Plan, y0: number, y1: number) => {
    if (b.key === p.key) return;
    b.key = p.key;
    const st = b.el.style;
    b.el.dataset.hcInk = p.side;
    if (p.b !== undefined && !b.vars) {
      st.setProperty('--hc-ink-a', p.a);
      st.setProperty('--hc-ink-b', p.b);
      st.setProperty('--hc-ink-y', `${p.y}px`);
      st.color = p.b;
      b.el.classList.add('hc-ink-split');
      return;
    }
    b.el.classList.remove('hc-ink-split');
    if (b.vars) {
      // a drawing takes one side: the one most of it stands on
      const mid = p.b !== undefined && p.y !== undefined && p.y < (y1 - y0) / 2 ? p.b : p.a;
      st.setProperty('--ink', mid);
      st.setProperty('--ink-muted', mid);
      st.setProperty('--accent', mid);
      return;
    }
    st.color = p.a;
  };

  let queued = 0;
  const frame = () => {
    queued = 0;
    const y = window.scrollY;
    const vh = window.innerHeight;
    const out: Record<string, unknown>[] = [];
    for (const b of blocks) {
      const y0 = b.pinned ? y + b.top : b.top;
      const y1 = b.pinned ? y + b.bottom : b.bottom;
      // (a label far from the window is left as it is: it is painted when it comes near)
      if (!b.pinned && (y1 < y - vh || y0 > y + 2 * vh)) continue;
      const p = planFor(b.role, y0, y1);
      if (!p) clear(b);
      else paint(b, p, y0, y1);
      out.push({ el: b.el.className.split(' ')[0], y0: Math.round(y0), y1: Math.round(y1), side: p?.side ?? null, a: p?.a, b: p?.b, line: p?.y });
    }
    state = out;
  };
  const request = () => {
    if (!queued) queued = requestAnimationFrame(frame);
  };
  let reading = 0;
  const relayout = () => {
    if (reading) return;
    reading = requestAnimationFrame(() => {
      reading = 0;
      read();
      request();
    });
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', relayout, { passive: true });
  window.addEventListener('load', relayout);
  desk.addEventListener('change', relayout);
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(relayout);
    if (railInner) ro.observe(railInner);
    if (column) ro.observe(column);
    // the caption's lines wrap as its words change: its blocks' boxes move
    for (const el of railInner?.querySelectorAll<HTMLElement>('.rail__now, .rail__now > *, .rail__instrument') ?? []) ro.observe(el);
  }
  // (a ground registers when its module mounts, which may be after this: read again once the room has settled)
  window.setTimeout(relayout, 600);
  window.setTimeout(relayout, 2500);
  relayout();
  (window as unknown as { __hcInks: unknown }).__hcInks = { state: () => state, mark: MARK, relayout };
}

if (typeof window !== 'undefined' && new URLSearchParams(location.search).get('inks') !== 'off') {
  const room = document.querySelector<HTMLElement>('.room[data-room="holy-cities"]');
  if (room) mount(room);
}
