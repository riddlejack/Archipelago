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
//   - A drawing in the rail (the place drawing at its foot, _Place.astro) is treated as a block of text is, and it is
//     tall, so it takes both inks across EVERY line of the ground inside its box (the gallery's edge coming up through
//     it; the head of a track; the foot of the marble), not the first only. Glyphs can be filled with a split ground;
//     an SVG's strokes cannot, so the drawing is set down twice, one copy over the other (`data-hc-ink-layer`): the
//     first copy takes the ink of the side its top stands on, the second the other side's, and each is cut
//     (clip-path) to the bands of the box that are its side's. The cuts are the ground's own lines, on whole device
//     pixels; where one copy is cut away the other shows, so nothing is drawn twice and nothing lies behind either.
//   - The chapter card (components/room/ChapterRail.astro), while it stands above the drawing at the rail's foot, is
//     treated as the rail's text is: each of its names takes its ink from what is painted behind that name, and both
//     inks where the ground's line runs through it. It used to take the ink of the drawing's first copy, the ground
//     under the drawing's top, which a line coming up the window reaches before it reaches the card standing above
//     the drawing: for that stretch (about 120 px of scroll at 1440 by 900) the card's names stood in a dark ink on the
//     dark roof. The marked name takes the ink, the others the card's own mix of the muted ink and the ink; each tick
//     the ink of its name's middle; the card's breath of veil holds its names' side (data-names), where the card's own
//     would follow the drawing's (ChapterRail.astro, the names a room inks itself). With ?cardfill=old the card keeps
//     its box and the room's own inks.
//   - A pure function of the scroll position and of the page as laid out: the grounds answer for a place on the page
//     without their flames' flicker, so an ink never changes at rest and is the same arriving from above or below.
//   - Where no painted ground answers (the landing, the Holy Sepulchre's rows, Elsewhere, the ending) the block is
//     left to the shell's inks, as before.
//
// No layout is read while the page scrolls: the blocks' boxes are read when the rail or the page is laid out again
// (a drawing that comes or goes is such a time: its box is read, and its ink set, before the frame it first shows in).
// On a scroll frame the grounds are asked along each block's stretch of the page and a style is written only where
// an ink or a line has changed.
// Debug: ?inks=off leaves every block to the shell; window.__hcInks.state() says what each block has, and
// window.__hcInks.lum(y) what the grounds say at a page offset.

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
/** A drawing is cut along at most this many lines of the ground; a ground that crosses the mark more often inside one
 *  box is wavering about it, and the drawing takes the side most of it is on, as a block of text does. */
const MAX_CUTS = 4;
/** How far past its box a drawing's copies are kept, px (a stroke's half width, a label's overhang). */
const SPILL = 40;

type Role = 'ink' | 'muted' | 'accent' | 'name';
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
/** (`name`: a chapter card's name not marked, the card's muted ink drawn 40% toward its ink; ChapterRail.astro) */
const LIGHT: Record<Role, Rgb> = { ink: hex('#ebe7e0'), muted: hex('#a8a39a'), accent: hex('#e0cdbe'), name: hex('#c3beb6') };
const DARK: Record<Role, Rgb> = { ink: hex('#17120d'), muted: hex('#100c09'), accent: hex('#2b1d0b'), name: hex('#130e0b') };
const lumOf = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** An ink as css() writes it ("rgb(r g b)") back to #rrggbb. */
const rgbHex = (c: string) => '#' + (c.match(/\d+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('');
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
  /** the height of one of its lines of text, px (0: not known) */
  lineH: number;
  /** it draws with the room's ink variables (a drawing), not with its own colour (text) */
  vars: boolean;
  /** a drawing's two copies of itself, where it has them: it can then take both inks */
  layers: [HTMLElement, HTMLElement] | null;
  /** a chapter card's name: its link, which carries the ink variables its tick is drawn with, and whose mark
   *  (aria-current) says the name's role: the ink when marked, else the card's mix */
  host?: HTMLElement;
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
/** What a drawing with two copies takes: the ink of each side, and the lines between them. */
interface Bands {
  key: string;
  light: string | null;
  dark: string | null;
  /** the side its top stands on */
  topLight: boolean;
  /** the ground's lines inside the box, px from its top, downward; the sides alternate across them */
  cuts: number[];
  side: 'light' | 'dark' | 'split';
}

/** What a block takes over the stretch of the page from y0 to y1 (document px), or null where no ground answers. */
function planFor(role: Role, y0: number, y1: number, lineH = 0): Plan | null {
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
    let line = Math.round(((a + b) / 2 - y0) * 4) / 4;
    const [lo0, hi0] = range(0, at);
    const [lo1, hi1] = range(at, ls.length);
    const up = inkOn(role, upperLight, lo0, hi0);
    const down = inkOn(role, !upperLight, lo1, hi1);
    // Where the ground has no line there (it passes the mark on a slope: a haze thinning, not a ledge), two inks in
    // one line of text would draw a line the ground does not have. The change is then made between lines of text:
    // at the nearest line's edge, so a line is all one ink and changes whole as the mark passes its middle. (Within
    // half a line of the mark the ground is within a few hundredths of it, where both inks read alike.)
    const la = shaftLumAt(y0 + line - 8), lb = shaftLumAt(y0 + line + 8);
    if (lineH > 0 && la !== null && lb !== null && Math.abs(la - lb) < 0.06) {
      line = Math.round(line / lineH) * lineH;
      if (line <= 0.5) return { key: `o|${down}`, a: down, side: upperLight ? 'dark' : 'light' };
      if (line >= y1 - y0 - 0.5) return { key: `o|${up}`, a: up, side: upperLight ? 'light' : 'dark' };
    }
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

/**
 * What a drawing takes over the stretch of the page from y0 to y1 (document px), or null where no ground answers:
 * every line at which the ground crosses the mark inside it, and one ink for all of it that stands on each side.
 * `win` is where y0 stands in the window (CSS px) and `dpr` the screen's device px to a CSS px: a line is put on a
 * whole device pixel of the screen, so neither copy is left half covering a row.
 */
function bandsFor(role: Role, y0: number, y1: number, win: number, dpr: number): Bands | null {
  const n = Math.max(2, Math.ceil((y1 - y0) / 4));
  const h = y1 - y0;
  // the light side's range of the ground, and the dark side's
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  const raw: number[] = [];
  let count = 0;
  let lightN = 0;
  let topLight = true;
  let prevY = 0;
  let prevLight = true;
  for (let k = 0; k <= n; k++) {
    const y = y0 + (h * k) / n;
    const l = shaftLumAt(y);
    if (l === null) continue;
    const light = l < MARK;
    const s = light ? 0 : 1;
    lo[s] = Math.min(lo[s], l);
    hi[s] = Math.max(hi[s], l);
    if (light) lightN++;
    if (!count) topLight = light;
    else if (light !== prevLight) {
      // the ground crosses the mark between the last place asked and this one: find the line (the grounds may step there)
      let a = prevY;
      let b = y;
      for (let i = 0; i < 6; i++) {
        const m = (a + b) / 2;
        const lm = shaftLumAt(m);
        if (lm === null) break;
        if (lm < MARK === prevLight) a = m;
        else b = m;
      }
      raw.push((a + b) / 2 - y0);
    }
    count++;
    prevY = y;
    prevLight = light;
  }
  if (!count) return null;
  // on whole device pixels; a band with no row of its own left is no band
  const cuts: number[] = [];
  let top = topLight;
  for (const r of raw) {
    const c = Math.round((Math.round((win + r) * dpr) / dpr - win) * 100) / 100;
    if (c <= 0) top = !top;
    else if (c >= h) break;
    else if (cuts.length && c <= cuts[cuts.length - 1]) cuts.pop();
    else cuts.push(c);
  }
  if (cuts.length > MAX_CUTS) {
    cuts.length = 0;
    top = lightN * 2 >= count;
  }
  if (!cuts.length) {
    // one side: the ground that is on it (where some of the ground is on the other side, as far as the mark)
    const both = lightN > 0 && lightN < count;
    const ink = top ? inkOn(role, true, Math.min(lo[0], MARK), both ? MARK : hi[0]) : inkOn(role, false, both ? MARK : lo[1], Math.max(hi[1], MARK));
    return { key: `o|${ink}`, light: top ? ink : null, dark: top ? null : ink, topLight: top, cuts, side: top ? 'light' : 'dark' };
  }
  const light = inkOn(role, true, lo[0], hi[0]);
  const dark = inkOn(role, false, lo[1], hi[1]);
  return { key: `b|${light}|${dark}|${top ? 'l' : 'd'}|${cuts.join(',')}`, light, dark, topLight: top, cuts, side: 'split' };
}

/** The part of its box a copy keeps: every second band from `first` (0: from the top band; 1: from the one under it),
 *  as one outline that runs down the left side from band to band. The box's own top and foot are kept with a spill. */
function clipOf(cuts: number[], first: 0 | 1): string {
  const edges = [`${-SPILL}px`, ...cuts.map((c) => `${c}px`), `calc(100% + ${SPILL}px)`];
  const l = `${-SPILL}px`;
  const r = `calc(100% + ${SPILL}px)`;
  const pts: string[] = [];
  for (let k = first; k + 1 < edges.length; k += 2) pts.push(`${l} ${edges[k]}`, `${r} ${edges[k]}`, `${r} ${edges[k + 1]}`, `${l} ${edges[k + 1]}`);
  return `polygon(${pts.join(',')})`;
}

/** The room's ink variables, which a drawing draws with; and all that is written on a drawing's copy. */
const VARS = ['--ink', '--ink-muted', '--accent'];
const INKS = [...VARS, 'clip-path'];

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
  const rail = room.querySelector<HTMLElement>('aside.rail');
  const column = room.querySelector<HTMLElement>('.scroll');
  /** the chapter card: inked here while it stands above the drawing (with ?cardfill=old it keeps its box's inks) */
  const card = room.querySelector<HTMLElement>('[data-chapter-rail]');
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
    const take = (el: HTMLElement, role: Role, vars: boolean, pin: boolean, host?: HTMLElement) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const copies = vars ? el.querySelectorAll<HTMLElement>(':scope > [data-hc-ink-layer]') : null;
      const layers: Block['layers'] = copies && copies.length === 2 ? [copies[0], copies[1]] : null;
      const lineH = vars ? 0 : parseFloat(getComputedStyle(el).lineHeight) || r.height;
      next.push({ el, role, vars, layers, host, lineH, pinned: pin, top: pin ? r.top : r.top + y, bottom: pin ? r.bottom : r.bottom + y, key: old.get(el) ?? '' });
    };
    // (from the whole rail: the place drawing stands in the aside, outside its pinned column; _place.ts mountPlaces)
    if (rail) for (const [sel, role, vars] of RAIL) for (const el of rail.querySelectorAll<HTMLElement>(sel)) take(el, role, vars, pinned);
    if (column) for (const el of column.querySelectorAll<HTMLElement>('.visit__label')) take(el, 'muted', false, false);
    // the chapter card's names, while the card stands above the drawing (it is held to the window: pinned)
    const drawing = next.some((b) => b.layers);
    if (card && drawing && card.dataset.fill !== 'old' && card.dataset.place === 'foot') {
      for (const a of card.querySelectorAll<HTMLElement>('.chapters__link')) {
        const label = a.querySelector<HTMLElement>('.chapters__label');
        if (label) take(label, 'name', false, true, a);
      }
    }
    // a block that is no longer shown goes back to the shell's ink
    const kept = new Set(next.map((b) => b.el));
    for (const b of blocks) if (!kept.has(b.el)) clear(b);
    blocks = next;
  };

  const clear = (b: Block) => {
    if (b.key === '') return;
    b.key = '';
    const st = b.el.style;
    b.el.classList.remove('hc-ink-split', 'hc-ink-bands');
    delete b.el.dataset.hcInk;
    for (const p of ['color', '--ink', '--ink-muted', '--accent', '--hc-ink-a', '--hc-ink-b', '--hc-ink-y']) st.removeProperty(p);
    for (const l of b.layers ?? []) for (const p of INKS) l.style.removeProperty(p);
    if (b.host) {
      for (const p of VARS) b.host.style.removeProperty(p);
      delete b.host.dataset.nameInk;
    }
  };
  /** A drawing's two copies: one ink for all of it (the first copy alone, as the drawing was), or both, each copy
   *  cut to its side's bands. */
  const paintBands = (b: Block, p: Bands) => {
    if (b.key === p.key || !b.layers) return;
    b.key = p.key;
    b.el.dataset.hcInk = p.side;
    const st = b.el.style;
    if (!p.cuts.length) {
      b.el.classList.remove('hc-ink-bands');
      for (const l of b.layers) for (const v of INKS) l.style.removeProperty(v);
      const ink = (p.topLight ? p.light : p.dark) ?? '';
      for (const v of VARS) st.setProperty(v, ink);
      return;
    }
    for (const v of VARS) st.removeProperty(v);
    b.layers.forEach((l, k) => {
      const ink = (p.topLight === (k === 0) ? p.light : p.dark) ?? '';
      for (const v of VARS) if (l.style.getPropertyValue(v) !== ink) l.style.setProperty(v, ink);
      l.style.clipPath = clipOf(p.cuts, k as 0 | 1);
    });
    b.el.classList.add('hc-ink-bands');
  };
  const paint = (b: Block, p: Plan, y0: number, y1: number) => {
    if (b.key === p.key) return;
    b.key = p.key;
    const st = b.el.style;
    b.el.dataset.hcInk = p.side;
    if (b.host) {
      // a card's name: its link's inks (its tick) are those of the name's middle; the name itself as a block of text
      const mid = p.b !== undefined && p.y !== undefined && p.y < (y1 - y0) / 2 ? p.b : p.a;
      for (const v of VARS) b.host.style.setProperty(v, mid);
      b.host.dataset.nameInk = p.side;
    }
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
      // a drawing set down once (no second copy to carry the other ink) takes one side: the one most of it stands on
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
    /** the sides of the card's names (each name's middle), which the card's veil holds (ChapterRail.astro data-names) */
    const sides = new Set<string>();
    for (const b of blocks) {
      const y0 = b.pinned ? y + b.top : b.top;
      const y1 = b.pinned ? y + b.bottom : b.bottom;
      // (a label far from the window is left as it is: it is painted when it comes near)
      if (!b.pinned && (y1 < y - vh || y0 > y + 2 * vh)) continue;
      if (b.layers) {
        const q = bandsFor(b.role, y0, y1, y0 - y, window.devicePixelRatio || 1);
        if (!q) clear(b);
        else paintBands(b, q);
        const up = q ? (q.topLight ? q.light : q.dark) : undefined;
        const down = q && q.cuts.length ? (q.topLight ? q.dark : q.light) : undefined;
        out.push({ el: b.el.className.split(' ')[0], y0: Math.round(y0), y1: Math.round(y1), side: q?.side ?? null, a: up ?? undefined, b: down ?? undefined, line: q?.cuts[0], cuts: q?.cuts });
        continue;
      }
      const role: Role = b.host ? (b.host.hasAttribute('aria-current') ? 'ink' : 'name') : b.role;
      const p = planFor(role, y0, y1, b.lineH);
      if (p && b.host) p.key += `|${role}`;
      if (!p) clear(b);
      else paint(b, p, y0, y1);
      if (p && b.host) {
        const upper = p.side === 'split' ? p.y !== undefined && p.y >= (y1 - y0) / 2 : true;
        const ink = upper ? p.a : (p.b ?? p.a);
        sides.add(lumOf(hex(rgbHex(ink))) < MARK ? 'dark' : 'light');
      }
      out.push({ el: b.el.className.split(' ')[0], y0: Math.round(y0), y1: Math.round(y1), side: p?.side ?? null, a: p?.a, b: p?.b, line: p?.y });
    }
    state = out;
    const cardTone = sides.size > 1 ? 'none' : sides.size ? [...sides][0] : undefined;
    if (card && card.dataset.names !== cardTone) {
      if (cardTone) card.dataset.names = cardTone;
      else delete card.dataset.names;
    }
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
    // a drawing comes and goes with its city's sections (it is held to the window, so nothing else in the rail moves
    // when it does): its box is read as it comes, and its ink set, before the frame it is first painted in
    const shown = new ResizeObserver(() => {
      read();
      if (queued) cancelAnimationFrame(queued);
      frame();
    });
    for (const [sel, , vars] of RAIL) if (vars) for (const el of rail?.querySelectorAll<HTMLElement>(sel) ?? []) shown.observe(el);
  }
  // the chapter card: its mark moving (a name's role), and its place changing (raised above the drawing, or lowered;
  // the ink the drawing lends it, which the card writes on itself as it is raised)
  if (card) {
    new MutationObserver(request).observe(card, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    new MutationObserver(relayout).observe(card, { attributes: true, attributeFilter: ['style', 'data-place', 'data-fill'] });
  }
  // (a ground registers when its module mounts, which may be after this: read again once the room has settled)
  window.setTimeout(relayout, 600);
  window.setTimeout(relayout, 2500);
  relayout();
  (window as unknown as { __hcInks: unknown }).__hcInks = { state: () => state, mark: MARK, relayout, lum: (docY: number) => shaftLumAt(docY) };
}

if (typeof window !== 'undefined' && new URLSearchParams(location.search).get('inks') !== 'off') {
  const room = document.querySelector<HTMLElement>('.room[data-room="holy-cities"]');
  if (room) mount(room);
}
