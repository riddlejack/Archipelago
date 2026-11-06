// The Sand to sea room's living ground, and the inks on it (registered on the room's layer hook,
// components/room/layers.ts). Three grounds, each sampled from the room's own photographs:
// - night blue under the opener (the lighthouse's sea and sky, oklch 0.24 0.046 247, taken darker and a little violet
//   so the night reads apart from the sea);
// - warm sand through the desert and the Atlas (the sand of DSC_5104 and DSC_5106, oklch 0.71 0.10 72, taken pale);
// - deep sea blue from Mallorca on (the sea of DSC_6059 and DSC_6232, oklch 0.29 0.077 255 and 0.21 0.046 241).
// Within each, the ground at every height takes the colours of the photographs beside it (the left-edge colours of
// _edges.json, pulled toward the ground: pale on the sand, deep on the dark grounds), a Gaussian-weighted mean in
// OKLab (sigma SIGMA px) whose strength falls to the plain ground away from any photograph, as the Australia room's
// light sections do (its _ambient.ts). One continuous field the full width of the page, rail and column alike, sampled
// every STEP px and drawn as gradients in chunks; measured on layout changes, never on scroll; it scrolls with the page.
//
// The slots (_room.ts SLOTS) are plain blends between their neighbours until the passages replace them (the night
// sky has: its colours down the slot are _night-sky-field.ts's, between the same two neighbours); the dunes blend
// the sand above to the sand below; the greening holds what its drawn passage paints under the rail (_greening-field.ts:
// sand, then wet sand from one drawn edge, the darker grass, then deep water), between the Atlas's own sand (the passage's
// first sand is that colour: data-sts-from on its gap) and Mallorca's own sea, which the passage fades out to at its foot. The room's own ground (ground.ts) is told the same turning points (data-swap on the gaps), so
// its inks flip there and nowhere else.
//
// Inks: every text block gets the ink computed from the ground actually behind it (WCAG contrast of the muted ink,
// worst case over its height): the sections and the slots' texts once per layout, the rail's blocks every frame from
// the field at their place on the screen. Where neither the light nor the dark inks reach 4.5:1 (inside a slot's turn
// only) the block takes white or near-black. No halo, no scrim.
// The chapter card's names over the dune scene (components/room/ChapterRail.astro, the names a room inks itself): the
// card stands at the window's foot, where the scene's shadowed crest and its sand come up behind it while the room's
// inks are still the sand's, so the names take near-black or white by what is painted behind them (the photograph's own
// pixels under the scene's feathers, _dunes.ts): the card as a whole the one that reads better on the marked name, and
// a name that ink cannot carry (under NAME_FLOOR) the other (white on the shadowed crest while the others stand on the
// sand), so the names change ink together, not one by one across the sand; the marked name in full, the others drawn
// toward the ground only as far as NAME_MIN. Elsewhere the card keeps the room's inks.
// Also: the greening instrument's stop for the part of the room across the middle of the screen.
// Debug: ?ground=off (no field: the room's own ambient), ?ground=flat (the three grounds without the photographs' colours).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import edgesDoc from './_edges.json';
import { FOOT_VH as NIGHT_FOOT_VH, backCrest, fieldLab, frontCrest, nightGeom, publishNightEnds, type NightGeom } from './_night-sky-field';
import { SCREENS as GREEN_SCREENS, WET_REACH, WET_U, greeningLab, wetEdgeU } from './_greening-field';
import { GROUND_FROM as DUNES_GROUND_FROM, LEAD as DUNES_LEAD, dunesCardRange, dunesLab, dunesRailInk } from './_dunes-field';
import { DEEP, deepAt, deepOn, desertPhotos, rowSpans } from './_desert-field';
import { railStick, type RailStick } from './_rail-stick';
import { MARKS as GREEN_MARKS, heldU, insertOf } from '../../lab/_sand-to-sea-greening';
import { seaField } from './_sea-field';

type Lab = [number, number, number];
type Lch = [number, number, number];

const q = new URLSearchParams(location.search).get('ground') ?? '';
const STEP = 8;
const SIGMA = 260;
const CHUNK = 2400;
const STOP_PX = 16;

const NIGHT: Lch = [0.175, 0.042, 262];
// The room's sand beside the photographs (Jack, November 6, of the side sand: "the sand here is too light. It's not
// yellow enough"; his bar is his own dune photographs, DSC_5104 and DSC_5106, lit faces oklch 0.70-0.74 0.10 69-72).
// ?sidesand=honey (the default since November 6, Jack's pick): nearer the photographs' own lit sand;
// ?sidesand=gold: a lit dune's yellow taken a little light, so the photographs keep a quieter ground;
// ?sidesand=pale: as before (0.865 0.05 72, near white).
// lo/hi: the lightness a photograph's edge may pull the ground to; c: its most chroma; keep: how much of the sand's
// own hue stays under a photograph's edge colour (so the sand stays yellow beside a pale sky).
const SIDE_SANDS = {
  gold: { g: [0.8, 0.085, 78] as Lch, lo: 0.77, hi: 0.85, c: 0.095, keep: 0.6 },
  honey: { g: [0.75, 0.1, 74] as Lch, lo: 0.72, hi: 0.8, c: 0.105, keep: 0.65 },
  pale: { g: [0.865, 0.05, 72] as Lch, lo: 0.85, hi: 0.935, c: 0.065, keep: 0 },
};
const sideKey = new URLSearchParams(location.search).get('sidesand');
const SIDE = SIDE_SANDS[sideKey === 'gold' || sideKey === 'pale' ? sideKey : 'honey'];
const SAND: Lch = SIDE.g;
const SEA: Lch = [0.255, 0.068, 247];

const toLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const band = (x: number, a: number, b: number) => smooth((x - a) / (b - a));
const mixLab = (p: Lab, r: Lab, t: number): Lab => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t];
const css = ([l, a, b]: Lab) => `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`;

/** A photograph's edge colour as a tint of the ground it sits on. */
function tint([l, c, h]: Lch, ground: Lch): Lab {
  const g = toLab(ground);
  const light = ground[0] > 0.6;
  const L = light ? clamp(ground[0] + (l - ground[0]) * 0.35, SIDE.lo, SIDE.hi) : clamp(ground[0] + (l - ground[0]) * 0.22, 0.13, 0.3);
  const C = Math.min(light ? SIDE.c : 0.08, c * (light ? 0.7 : 0.8));
  // a nearly grey photograph keeps the ground's own hue rather than an arbitrary one
  const w = Math.min(1, c / 0.03) * (light ? 1 - SIDE.keep : 1);
  return [L, C * Math.cos((h * Math.PI) / 180) * w + g[1] * (1 - w), C * Math.sin((h * Math.PI) / 180) * w + g[2] * (1 - w)];
}

// --- colour arithmetic for the inks ----------------------------------------------------------------------------
function labToLin([L, a, b]: Lab): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, 0, 1),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, 0, 1),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s, 0, 1),
  ];
}
const lumLab = (c: Lab) => {
  const [r, g, b] = labToLin(c);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const lumHex = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The contrast a chapter card's name not marked keeps over the dune scene (3:1 is the floor; the photograph's
 *  luminance is read from a small copy of it, so a little is kept in hand). */
const NAME_MIN = 4.5;
/** Under this (on the photograph as _dunes.ts reads it), a name not marked leaves the card's ink for the other. */
const NAME_FLOOR = 3.4;
/** A colour between two (#rrggbb) at t, mixed in linear light, as #rrggbb. */
const mixLin = (a: string, b: string, t: number) => {
  const lin = (h: string) => [0, 2, 4].map((i) => {
    const s = parseInt(h.slice(1 + i, 3 + i), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const [p, r] = [lin(a), lin(b)];
  return '#' + p.map((v, i) => {
    const x = v + (r[i] - v) * t;
    const s = x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255).toString(16).padStart(2, '0');
  }).join('');
};
/** The ink of a card's name not marked: `full` (white or near-black) drawn toward `toward` as far as it can go and
 *  still keep NAME_MIN on the ground's extreme `edge` (luminance), in steps of an eighth (so a scroll rewrites it rarely). */
const nameInk = (full: string, toward: string, edge: number) => {
  let best = full;
  for (let k = 1; k <= 8; k++) {
    const c = mixLin(full, toward, k / 8);
    if (ratio(lumHex(c), edge) < NAME_MIN) break;
    best = c;
  }
  return best;
};

interface InkSet {
  key: string;
  ink: string;
  muted: string;
  accent: string;
}

if (q !== 'off') {
  const edges = (edgesDoc as unknown as { photos: Record<string, { left: Lch[] }> }).photos;
  const payload = JSON.parse(document.querySelector('[data-room="sand-to-sea"] [data-room-payload]')?.textContent ?? '{}');
  const gp = payload.grounds ?? { dayInk: '#3a2f22', dayInkMuted: '#5f5140', dayAccent: '#6b4a10' };
  const LIGHT: InkSet = { key: 'light', ink: '#ebe7e0', muted: '#a8a39a', accent: '' };
  const DARK: InkSet = { key: 'dark', ink: gp.dayInk, muted: gp.dayInkMuted, accent: gp.dayAccent };
  const WHITE: InkSet = { key: 'white', ink: '#ffffff', muted: '#ffffff', accent: '#ffffff' };
  const BLACK: InkSet = { key: 'black', ink: '#141210', muted: '#141210', accent: '#141210' };
  const lum = { light: lumHex(LIGHT.muted), dark: lumHex(DARK.muted), white: 1, black: lumHex(BLACK.muted) };

  let room: HTMLElement | null = null;
  let layer: HTMLElement | null = null;
  let field: Float32Array = new Float32Array(0);
  let roomTop = 0;
  let lastKey = '';
  let noise = '';
  // rail blocks: their place on the screen (sticky) or on the page (a phone), read on layout changes
  let rail: { el: HTMLElement; top: number; bottom: number; left: number; sticky: boolean; key: string; wet?: boolean; now?: boolean; under?: boolean }[] = [];
  // the sticky rail's blocks are measured where they stood at the layout; this moves them to where they are (_rail-stick.ts)
  let railAt: RailStick = () => 0;
  // The greening's wet edge under the rail (one change of ink): the sand is light above it and the wet ground dark
  // below it (the passage draws the edge as one line there, _greening-field.ts wetEdgeU), so a block it is crossing
  // takes both inks, each on its own side of the line. `top`..`bot`: the edge's reach under the rail, page y.
  let wetEdge: { top: number; bot: number; h: number } | null = null;
  // the greening's marks down the passage (page y), and the instrument's bars that fill as each is reached
  let green: { top: number; unit: number; ins: [number, number]; bars: { el: HTMLElement; u: number; g: string }[] } | null = null;
  // The night sky's dawn under the rail (one change of ink, at the dunes' crest): the sky stays dark down to the crest
  // (_night-sky-field.ts), the dunes are light from it, so the rail's ink is light above the crest and dark under it.
  // A block the crest is crossing takes both, each on its own side of the crest's line (the crest drawn as the text's
  // own fill, split below); above it the light inks go to white as the sky lightens, under it near-black goes to the
  // day inks as the sand pales. `top`..`bot`: the crest's reach under the rail, page y.
  let dawn: { g: NightGeom; top: number; bot: number; from: number; h: number } | null = null;
  // the greening's title: on the page it takes its place's ink (below); while it is held in the window (after a fling,
  // or at rest in the passage: _greening.ts) it takes the ink of the ground behind it there
  let gTitle: { el: HTMLElement; top: number; h: number; home: InkSet; was: boolean } | null = null;
  // the chapter card and its names: their boxes in the window (the card is held to it), read on layout changes
  let card: HTMLElement | null = null;
  let names: { a: HTMLElement; top: number; bottom: number; left: number; right: number; key: string }[] = [];
  const heldInk = (y: number) => {
    if (!gTitle) return;
    const held = gTitle.el.classList.contains('is-held');
    if (held) paint(gTitle.el, inkFor(y + gTitle.top, y + gTitle.top + gTitle.h));
    else if (gTitle.was) paint(gTitle.el, gTitle.home);
    gTitle.was = held;
  };
  let stops: { y: number; id: string }[] = [];
  let greening: HTMLElement | null = null;
  let lastStop = '';

  const at = (y: number): Lab => {
    const n = field.length / 3;
    if (!n) return toLab(NIGHT);
    const i = clamp(Math.round((y - roomTop) / STEP), 0, n - 1);
    return [field[i * 3], field[i * 3 + 1], field[i * 3 + 2]];
  };
  /** the ink set that reads best over the ground from document y0 to y1 (worst case), and its hue */
  const inkFor = (y0: number, y1: number): InkSet => {
    let minL = Infinity;
    let maxL = -Infinity;
    let a = 0;
    let b = 0;
    const n = Math.max(2, Math.ceil((y1 - y0) / 24));
    for (let k = 0; k <= n; k++) {
      const c = at(y0 + ((y1 - y0) * k) / n);
      const l = lumLab(c);
      minL = Math.min(minL, l);
      maxL = Math.max(maxL, l);
      a += c[1];
      b += c[2];
    }
    const worst = (inkLum: number) => Math.min(ratio(inkLum, minL), ratio(inkLum, maxL));
    const light = worst(lum.light);
    const dark = worst(lum.dark);
    // a margin over 4.5: the painted gradient and its grain differ a little from the sampled field
    if (Math.max(light, dark) >= 5) {
      if (light >= dark) {
        const h = (Math.atan2(b, a) * 180) / Math.PI;
        // the accent takes the ground's hue, in steps of 15 degrees (so a scroll rewrites it rarely)
        return { ...LIGHT, accent: `oklch(0.86 0.06 ${(Math.round(((h + 360) % 360) / 15) * 15) % 360})` };
      }
      return DARK;
    }
    return worst(lum.white) >= worst(lum.black) ? WHITE : BLACK;
  };
  const paint = (el: HTMLElement, s: InkSet) => {
    const key = s.key + s.accent;
    if (el.dataset.stsInkSet === key) return;
    el.dataset.stsInkSet = key;
    el.style.setProperty('--ink', s.ink);
    el.style.setProperty('--ink-muted', s.muted);
    el.style.setProperty('--accent', s.accent);
    el.style.color = s.ink;
  };

  const measure = (force = false) => {
    if (!room || !layer) return;
    const rr = room.getBoundingClientRect();
    const Y = window.scrollY;
    const key = `${Math.round(rr.width)}x${Math.round(rr.height)}x${window.innerHeight}`;
    if (key === lastKey && !force) return;
    lastKey = key;
    roomTop = rr.top + Y;
    const H = rr.height;
    const doc = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { top: r.top + Y, bottom: r.bottom + Y };
    };
    const sec = (id: string) => room!.querySelector<HTMLElement>(`section#${id}`);
    const gapBefore = (id: string) => {
      const s = sec(id)?.previousElementSibling;
      return s?.matches('.ground-gap') ? (s as HTMLElement) : null;
    };
    const nightGap = gapBefore('morocco');
    const greenGap = gapBefore('mallorca');
    const dunes = room.querySelector('[data-sts-slot="dunes"]');
    const ng = nightGap ? doc(nightGap) : null;
    const gg = greenGap ? doc(greenGap) : null;
    const du = dunes ? doc(dunes) : null;
    const story = room.querySelector('#story-star-trail');
    const st = story ? doc(story) : null;

    // the photographs of each section, each with its tinted colours down its height
    interface Src { top: number; bot: number; cols: Lab[] }
    const sections: { top: number; bottom: number; ground: Lch; srcs: Src[] }[] = [];
    for (const s of room.querySelectorAll<HTMLElement>('section[data-visit]')) {
      const box = doc(s);
      const ground = s.id === 'opener' ? NIGHT : s.dataset.ground === 'light' ? SAND : SEA;
      const srcs: Src[] = [];
      if (q !== 'flat')
        for (const b of s.querySelectorAll<HTMLElement>(':scope > :is(.photo, .row, .row-wrap, .sts-stack)')) {
          const figs = [...b.querySelectorAll<HTMLElement>('[data-photo], [data-sts-stack]')];
          let w = 0;
          const acc: Lab[] = [];
          for (const f of figs) {
            const id = f.dataset.photo ?? (f.dataset.stsStack !== undefined ? f.dataset.roomPhoto : undefined) ?? '';
            const e = edges[id]?.left;
            if (!e) continue;
            const ww = f.getBoundingClientRect().width;
            e.forEach((c, i) => {
              const t = tint(c, ground);
              acc[i] = acc[i] ? [acc[i][0] + t[0] * ww, acc[i][1] + t[1] * ww, acc[i][2] + t[2] * ww] : [t[0] * ww, t[1] * ww, t[2] * ww];
            });
            w += ww;
          }
          if (!w) continue;
          const r = doc(b);
          if (r.bottom - r.top < 4) continue;
          srcs.push({ top: r.top, bot: r.bottom, cols: acc.map((c) => [c[0] / w, c[1] / w, c[2] / w] as Lab) });
        }
      sections.push({ top: box.top, bottom: box.bottom, ground, srcs });
    }
    const colAt = (s: Src, y: number): Lab => {
      const t = clamp((y - s.top) / (s.bot - s.top), 0, 1) * s.cols.length - 0.5;
      const i = clamp(Math.floor(t), 0, s.cols.length - 1);
      const j = Math.min(s.cols.length - 1, i + 1);
      return mixLab(s.cols[i], s.cols[j], clamp(t - i, 0, 1));
    };
    // Mallorca, Cinque Terre and the colophon: the living sea's own ground under the rail (_sea-field.ts)
    const sea = q === 'flat' ? null : seaField(room);
    // the desert's deep sand (_desert-field.ts): DSC_5106's colour where the sand stands alone, from the night sky's
    // horizon to where the dune scene takes the window, by the distance from the rows of photographs (as the sand
    // canvas has it, _sand.ts)
    const moroccoSec = sec('morocco');
    const vh = window.innerHeight;
    const deep = deepOn() && q !== 'flat' && moroccoSec && ng && du
      ? { spans: rowSpans(desertPhotos(moroccoSec)), top: ng.bottom - NIGHT_FOOT_VH * vh, bottom: du.top + (DUNES_LEAD - 0.01) * vh }
      : null;
    const deepLab = toLab(DEEP);
    const plain = (y: number): Lab => {
      const c = plainPale(y);
      const d = deep ? deepAt(y, deep.spans, deep.top, deep.bottom, vh) : 0;
      return d > 0 ? mixLab(c, deepLab, d) : c;
    };
    const plainPale = (y: number): Lab => {
      const sv = sea?.(y);
      if (sv) return sv;
      const s = sections.find((x) => y >= x.top && y < x.bottom) ?? (y < (sections[0]?.top ?? 0) ? sections[0] : sections[sections.length - 1]);
      const base = toLab(s?.ground ?? NIGHT);
      // every section on the same ground is one field (Mallorca, Cinque Terre and the colophon on the sea), so a
      // section's edge is no edge in the colour
      const srcs = sections.filter((x) => x.ground === s?.ground).flatMap((x) => x.srcs);
      if (!srcs.length) return base;
      let wsum = 0;
      let near = 0;
      const acc: Lab = [0, 0, 0];
      for (const src of srcs) {
        const d = y < src.top ? src.top - y : y > src.bot ? y - src.bot : 0;
        if (d > SIGMA * 4) continue;
        const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
        const c = colAt(src, y);
        acc[0] += w * c[0];
        acc[1] += w * c[1];
        acc[2] += w * c[2];
        wsum += w;
        near = Math.max(near, w);
      }
      if (wsum < 1e-6) return base;
      return mixLab(base, [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum], smooth(near * 1.15));
    };

    // the slots: [top, bottom, profile]
    const slots: { top: number; bottom: number; k: (t: number) => number; night?: boolean; col?: (y: number, from: Lab, to: Lab) => Lab }[] = [];
    const nightOpen = room.querySelector('[data-sts-night-open]');
    if (ng && st && nightOpen) {
      // the night sky (_night-sky-field.ts): the opener's blue hour deepening to the night, the dawn at the foot and
      // the dunes' sand under its horizon, turning into the desert's sand; the drawn sky (_night-sky.ts) reads the
      // same ends from here
      const g = nightGeom(ng.top, ng.bottom, st.top, doc(nightOpen).top, window.innerHeight);
      slots.push({ top: ng.top, bottom: ng.bottom, k: () => 0, night: true, col: (y, from, to) => fieldLab(y, g, from, to) });
      // the room's own ground turns at the dunes' crest, where the rail's ink does
      nightGap!.dataset.swap = ((g.horizon - 0.08 * g.vh - ng.top) / (ng.bottom - ng.top) - 0.03).toFixed(3);
      dawn = { g, top: 0, bot: 0, from: g.horizon - 1.2 * g.vh, h: 0 };
    } else if (ng) {
      // night until a little under the star-trail story, then the dawn to the sand
      const a = st ? clamp((st.bottom - ng.top) / (ng.bottom - ng.top) + 0.05, 0.5, 0.85) : 0.7;
      slots.push({ top: ng.top, bottom: ng.bottom, k: (t) => band(t, a, 0.97) });
      nightGap!.dataset.swap = ((a + 0.97) / 2 - 0.03).toFixed(3);
    }
    // the dunes (_dunes-field.ts): the sand turning to the photograph's sky tone above the scene, the Atlas's sand at its foot
    // (the ground begins to turn DUNES_GROUND_FROM screens above the slot's top, beside DSC_5106: the scene comes up from behind it)
    if (du) slots.push({ top: du.top + DUNES_GROUND_FROM * window.innerHeight, bottom: du.bottom, k: () => 0, col: (y, from, to) => dunesLab(y, du.top, du.bottom, window.innerHeight, from, to) });
    if (gg) {
      // the greening (_greening-field.ts): the passage's ground under the rail, from this sand to this sea; the
      // room's own ground turns at the wet edge, where the rail's ink does
      // (beside the Barcelona rows the page inserts a stretch into the passage, _greening.ts: a screen is the passage's
      // height without it, and the ground there stands as at its top)
      const insert = insertOf(greenGap!.querySelector('.sts-pass--greening'));
      const ins: [number, number] = [insert.from, insert.len];
      const unit = (gg.bottom - gg.top - insert.px) / GREEN_SCREENS;
      slots.push({ top: gg.top, bottom: gg.bottom, k: () => 0, col: (y, from, to) => greeningLab(heldU((y - gg.top) / unit, ins), from, to) });
      greenGap!.dataset.swap = (((WET_U - 0.03 * GREEN_SCREENS) * unit) / (gg.bottom - gg.top)).toFixed(3);
      green = { top: gg.top, unit, ins, bars: [] };
    }

    const n = Math.ceil(H / STEP) + 1;
    field = new Float32Array(n * 3);
    const slotAt = (y: number) => slots.find((s) => y >= s.top && y < s.bottom);
    const ends = new Map(slots.map((s) => [s, [plain(s.top - 1), plain(s.bottom + 1)] as [Lab, Lab]]));
    for (const s of slots) if (s.col && s.night) publishNightEnds(...ends.get(s)!);
    // the greening: the room's ground at its slot's top, as painted (sRGB under the grain tile), for the passage's first sand
    if (gg && greenGap) {
      const gs = slots.find((x) => x.top === gg.top && x.col && !x.night);
      if (gs) {
        const enc = (v: number) => ((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 250 + 2.5) / 255;
        greenGap.dataset.stsFrom = labToLin(ends.get(gs)![0]).map((v) => enc(v).toFixed(4)).join(',');
      }
    }
    for (let i = 0; i < n; i++) {
      const y = roomTop + i * STEP;
      const s = slotAt(y);
      const c = s ? (s.col ? s.col(y, ...ends.get(s)!) : mixLab(ends.get(s)![0], ends.get(s)![1], s.k((y - s.top) / (s.bottom - s.top)))) : plain(y);
      field[i * 3] = c[0];
      field[i * 3 + 1] = c[1];
      field[i * 3 + 2] = c[2];
    }

    // the field, in chunks of gradients that overlap by a pixel
    layer.textContent = '';
    for (let y0 = 0; y0 < H; y0 += CHUNK) {
      const h = Math.min(CHUNK, H - y0);
      const parts: string[] = [];
      for (let y = 0; y <= h + STOP_PX; y += STOP_PX) {
        const yy = Math.min(y, h + 1);
        parts.push(`${css(at(roomTop + y0 + yy))} ${(yy + 1).toFixed(0)}px`);
      }
      const d = document.createElement('div');
      d.className = 'sts-ground__chunk';
      d.style.top = `${y0 - 1}px`;
      d.style.height = `${h + 2}px`;
      d.style.backgroundImage = `url(${noise}), linear-gradient(in oklab to bottom, ${parts.join(', ')})`;
      layer.appendChild(d);
    }
    layer.style.height = `${H}px`;

    // inks in the column: each section, and each text the slots hold, from the ground behind it
    for (const s of room.querySelectorAll<HTMLElement>('section[data-visit]')) {
      const r = doc(s);
      // a section's ink is its own ground's: read inside it, clear of its edges' hand-overs (and of the desert's deep
      // sand at the head of #morocco: its labels there take the ink of the ground behind them, below)
      let top = r.top + 40;
      if (deep) while (top < r.bottom - 41 && deepAt(top, deep.spans, deep.top, deep.bottom, vh) > 0.02) top += STEP;
      paint(s, inkFor(top, Math.max(top + 1, r.bottom - 40)));
      if (deep && top > r.top + 40)
        for (const el of s.querySelectorAll<HTMLElement>(':scope > .visit__label')) {
          const b = doc(el);
          if (b.top < top) paint(el, inkFor(b.top, b.bottom));
        }
    }
    for (const el of room.querySelectorAll<HTMLElement>('.scroll [data-sts-ink]')) {
      if (el.closest('section[data-visit]') && !el.closest('.sts-pass')) continue; // takes its section's
      if (el.classList.contains('is-held')) continue; // out of its place: frame() inks it
      const r = doc(el);
      if (r.bottom <= r.top) continue;
      const s = inkFor(r.top, r.bottom);
      paint(el, s);
      if (el.matches('[data-sts-greening-title]')) {
        if (!gTitle) new MutationObserver(() => heldInk(lastSt?.scrollY ?? window.scrollY)).observe(el, { attributes: true, attributeFilter: ['class'] });
        gTitle = { el, top: 0.16 * window.innerHeight, h: r.bottom - r.top, home: s, was: false };
      }
    }
    // the rail's blocks
    const desk = window.matchMedia('(min-width: 960px)').matches;
    // the chapter card's names (the card is shown only on a wide window: ChapterRail.astro)
    for (const n of names) clearName(n);
    card = room.querySelector<HTMLElement>('[data-chapter-rail]');
    names = [];
    if (card && desk && card.dataset.fill !== 'old') {
      for (const a of card.querySelectorAll<HTMLElement>('.chapters__link')) {
        const r = (a.querySelector<HTMLElement>('.chapters__label') ?? a).getBoundingClientRect();
        if (r.height > 0) names.push({ a, top: r.top, bottom: r.bottom, left: r.left, right: r.right, key: '' });
      }
    }
    // (November 6) the way out (.rail__out: his name and the way back) is one of the blocks: left to the rail's own
    // ink it stayed the sand's dark under the dawn's purple sky (laptop 4300), where the title beside it went white
    const railEls = [...room.querySelectorAll<HTMLElement>('.rail .rail__out, .rail .rail__title, .rail .rail__now, .rail [data-sts-ink]')];
    rail = railEls.map((el) => {
      const r = el.getBoundingClientRect();
      // (November 3) the block starts over with no key and no wet edge, so it starts with none of the classes they
      // set: a crest's or a wet edge's split kept from before a resize was never taken off (frame() removes only what
      // its block says it set), and the line kept a transparent fill over a stale picture far from any edge
      el.classList.remove('sts-under', 'sts-split', 'sts-gsplit');
      return { el, top: desk ? r.top : r.top + Y, bottom: desk ? r.bottom : r.bottom + Y, left: r.left, sticky: desk, key: '', now: el.matches('.rail__now') };
    });
    if (!(ng && st && nightOpen)) dawn = null;
    railAt = desk ? railStick(room) : () => 0;
    if (dawn && desk && rail.length) splitImage(dawn, Math.ceil(Math.max(...railEls.map((el) => el.getBoundingClientRect().right))) + 8);
    else dawn = null;
    // the greening's stop by the part of the room across the middle of the screen
    greening = room.querySelector('[data-sts-greening]');
    const atlas = [...room.querySelectorAll<HTMLElement>('#morocco > .visit__label--sub')][0];
    const marks: [Element | null, string][] = [
      [sec('opener'), 'formentor'],
      [nightGap, 'dunes'],
      [atlas ?? null, 'atlas'],
      [greenGap, 'barcelona'],
      [sec('mallorca'), 'formentor'],
      [sec('cinque-terre'), 'monterosso'],
    ];
    stops = marks.filter(([el]) => el).map(([el, id]) => ({ y: doc(el!).top, id }));
    // through the greening: each place's stop from where the passage passes its mark (Barcelona, the row, before them)
    // (the rail's instrument left on October 5: `greening` is then null, the bars none, and only the wet edge remains)
    if (green) {
      const ids = ['dunes', 'atlas', 'formentor', 'monterosso'];
      const at = stops.findIndex((s) => s.id === 'barcelona');
      const G = green;
      if (at >= 0) stops.splice(at + 1, 0, ...GREEN_MARKS.map((m, i) => ({ y: G.top + (m.u + (G.ins[1] > 0 && m.u > G.ins[0] ? G.ins[1] : 0)) * G.unit, id: ids[i] })));
      G.bars = GREEN_MARKS.flatMap((m, i) => {
        const el = greening?.querySelector<HTMLElement>(`li[data-stop="${ids[i]}"]`);
        return el ? [{ el, u: m.u, g: '' }] : [];
      });
      // the wet edge under the rail, as a picture for the text it crosses
      wetEdge = null;
      if (desk && rail.length && q !== 'flat') wetSplit(G, Math.ceil(Math.max(...railEls.map((el) => el.getBoundingClientRect().right))) + 8);
    } else {
      green = null;
      wetEdge = null;
    }
    lastStop = '';
  };

  const clearName = (n: (typeof names)[number]) => {
    if (!n.key) return;
    n.key = '';
    for (const v of ['--ink', '--ink-muted', '--accent']) n.a.style.removeProperty(v);
    delete n.a.dataset.nameInk;
  };
  /** The card's names over the dune scene, each by the photograph behind it; elsewhere the room's inks. */
  /** the card's dark ink over the scene: black itself, not the rail's near-black. On the sand's middle tones (luminance
   *  about 0.2) near-black and white both fall to 4.3:1; black keeps 4.6. */
  const CARD_BLACK = '#000000';
  const cardInks = (y: number) => {
    if (!card) return;
    const kBlack = lumHex(CARD_BLACK);
    // what is behind each name, and how each ink reads on it (near-black on the darkest, white on the lightest)
    const behind = names.map((n) => {
      const range = dunesCardRange(n.top, n.bottom, n.left, n.right, y);
      const marked = n.a.hasAttribute('aria-current');
      return range ? { n, lo: range[0], hi: range[1], black: ratio(kBlack, range[0]), white: ratio(1, range[1]), need: marked ? 4.5 : NAME_FLOOR, marked } : { n, lo: 0, hi: 0, black: 0, white: 0, need: 0, marked };
    });
    const over = behind.filter((b) => b.need > 0);
    // the card's ink, which each name takes unless it cannot read there: the one that reads better on the marked name
    // (or, with none marked over the scene, on the worst name). A function of the scroll position alone, so the card
    // is the same arriving from above or below.
    const by = over.some((b) => b.marked) ? over.filter((b) => b.marked) : over;
    const worst = (k: 'black' | 'white') => Math.min(...by.map((b) => b[k] / b.need));
    const cardInk: 'black' | 'white' = !over.length ? (room?.dataset.ink === 'day' ? 'black' : 'white') : worst('white') > worst('black') ? 'white' : 'black';
    const sides = new Set<string>();
    for (const b of behind) {
      if (!b.need) {
        clearName(b.n);
        sides.add(room?.dataset.ink === 'day' ? 'dark' : 'light');
        continue;
      }
      // a name the card's ink cannot carry (under NAME_FLOOR, or the marked one under 4.5) takes the other where the
      // other does better: the shadowed crest under one name while the rest stand on the sand
      const other = cardInk === 'black' ? 'white' : 'black';
      const dk = b[cardInk] < b.need && b[other] > b[cardInk] ? other : cardInk;
      sides.add(dk === 'black' ? 'dark' : 'light');
      const full = dk === 'black' ? CARD_BLACK : WHITE.ink;
      const ink = b.marked ? full : dk === 'black' ? nameInk(full, /^#[0-9a-f]{6}$/i.test(DARK.muted) ? DARK.muted : '#5f5140', b.lo) : nameInk(full, LIGHT.muted, b.hi);
      if (ink === b.n.key) continue;
      b.n.key = ink;
      for (const v of ['--ink', '--ink-muted', '--accent']) b.n.a.style.setProperty(v, ink);
      b.n.a.dataset.nameInk = dk;
    }
    const names_ = over.length ? (sides.size > 1 ? 'none' : [...sides][0]) : undefined;
    if (card.dataset.names !== names_) {
      if (names_) card.dataset.names = names_;
      else delete card.dataset.names;
    }
  };

  const frame = (st: LayerState) => {
    if (!room) return;
    const y = st.scrollY;
    cardInks(y);
    const sh = railAt(y);
    for (const b of rail) {
      // a sticky block's window box at this scroll (bt..bb); a block in the page keeps its page box
      const bt = b.sticky ? b.top + sh : b.top;
      const bb = b.sticky ? b.bottom + sh : b.bottom;
      const s0 = b.sticky ? (dawn && y + bb > dawn.from && y + bt < dawn.g.gapBot ? dawnInk(b, y + bt, y + bb, y, bt) : inkFor(y + bt, y + bb)) : inkFor(b.top, b.bottom);
      // over the dune scene (pinned under the rail): the ink from the photograph's pixels behind the block (_dunes.ts)
      const dk = b.sticky ? dunesRailInk(bt, bb, b.left, y) : null;
      const s = dk === 'black' ? BLACK : dk === 'white' ? WHITE : s0;
      // the caption clears in a passage: once the dune scene has come up under its place it is not shown (the scene's
      // crest crosses it there, sky above and shaded sand below: no one ink reads on both)
      if (b.now && !!dk !== !!b.under) {
        b.under = !!dk;
        b.el.classList.toggle('sts-under', !!dk);
      }
      if (b.key && s.key !== 'split') {
        b.key = '';
        b.el.classList.remove('sts-split');
      }
      // the greening's wet edge crossing the block: black over the line, white under it
      const w = !!wetEdge && b.sticky && y + bb > wetEdge.top && y + bt < wetEdge.bot;
      if (w !== !!b.wet) {
        b.wet = w;
        b.el.classList.toggle('sts-gsplit', w);
        if (w) b.el.style.setProperty('--sts-sx', `${-b.left}px`);
      }
      if (w) {
        const sy = wetEdge!.top - y - bt;
        b.el.style.setProperty('--sts-sy', `${sy}px`);
        b.el.style.setProperty('--sts-sg', `${sy + 1}px`);
        paint(b.el, (y + bt + y + bb) / 2 < (wetEdge!.top + wetEdge!.bot) / 2 ? { ...BLACK, key: 'gsplit-b' } : { ...WHITE, key: 'gsplit-w' });
      } else paint(b.el, s);
    }
    heldInk(y);
    // the instrument through the greening: the bars empty over the dry sand and fill again as each mark is reached
    if (green) {
      const um = heldU((y + st.vh / 2 - green.top) / green.unit, green.ins);
      const inside = um > 0 && um < GREEN_SCREENS;
      const dry = 1 - band(um, 0.1, 0.7);
      for (const b of green.bars) {
        const g = inside ? Math.max(dry, band(um, b.u - 0.45, b.u)).toFixed(2) : '1.00';
        if (g !== b.g) {
          b.g = g;
          b.el.style.setProperty('--g', g);
        }
      }
    }
    if (greening && stops.length) {
      const mid = y + st.vh / 2;
      let id = stops[0].id;
      for (const s of stops) if (mid >= s.y) id = s.id;
      if (id !== lastStop) {
        lastStop = id;
        greening.dataset.stop = id;
      }
    }
  };

  /** The dunes' crest under the rail as a picture: white over it, near-black under it (the fill of a block's text
   *  while the crest crosses it). The crest is the drawn dunes' own (_night-sky-field.ts), so the edges agree. */
  const splitImage = (d: NonNullable<typeof dawn>, w: number) => {
    const vw = document.documentElement.clientWidth;
    const crest = (x: number) => Math.max(frontCrest(x / vw), backCrest(x / vw)) * d.g.vh;
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = 0; x <= w; x += 2) {
      lo = Math.min(lo, crest(x));
      hi = Math.max(hi, crest(x));
    }
    d.top = Math.floor(d.g.horizon - hi) - 2;
    d.bot = Math.ceil(d.g.horizon - lo) + 2;
    d.h = d.bot - d.top;
    const c = document.createElement('canvas');
    c.width = w * 2;
    c.height = d.h * 2;
    const g = c.getContext('2d');
    if (!g || !room) return;
    g.fillStyle = WHITE.ink;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = BLACK.ink;
    g.beginPath();
    g.moveTo(0, c.height);
    for (let x = 0; x <= w; x++) g.lineTo(x * 2, (d.g.horizon - crest(x) - d.top) * 2);
    g.lineTo(c.width, c.height);
    g.closePath();
    g.fill();
    room.style.setProperty('--sts-split-img', `url(${c.toDataURL('image/png')})`);
    room.style.setProperty('--sts-split-size', `${w}px ${d.h}px`);
  };
  /** The greening's wet edge under the rail as a picture: near-black over it, white under it. */
  const wetSplit = (G: NonNullable<typeof green>, w: number) => {
    const top = Math.floor(G.top + (WET_U - WET_REACH) * G.unit) - 2;
    const bot = Math.ceil(G.top + (WET_U + WET_REACH) * G.unit) + 2;
    const h = bot - top;
    const c = document.createElement('canvas');
    c.width = w * 2;
    c.height = h * 2;
    const g = c.getContext('2d');
    if (!g || !room) return;
    g.fillStyle = BLACK.ink;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = WHITE.ink;
    g.beginPath();
    g.moveTo(0, c.height);
    for (let x = 0; x <= w; x++) g.lineTo(x * 2, (G.top + wetEdgeU(x) * G.unit - top) * 2);
    g.lineTo(c.width, c.height);
    g.closePath();
    g.fill();
    room.style.setProperty('--sts-gsplit-img', `url(${c.toDataURL('image/png')})`);
    room.style.setProperty('--sts-gsplit-size', `${w}px ${h}px`);
    wetEdge = { top, bot, h };
  };
  const hexMix = (a: string, b: string, t: number) => `color-mix(in oklab, ${a}, ${b} ${Math.round(t * 16) * 6.25}%)`;
  /** A rail block's ink through the night sky's dawn (page y0..y1 behind it). */
  const dawnInk = (b: (typeof rail)[number], y0: number, y1: number, scrollY: number, bt: number): InkSet => {
    const d = dawn!;
    if (y1 <= d.top) {
      // on the sky: the light inks, going to white as it lightens
      let L = 0;
      for (let yy = y0; yy <= y1; yy += 12) L = Math.max(L, at(yy)[0]);
      L = Math.max(L, at(y1)[0]);
      const t = smooth((L - 0.2) / 0.14);
      if (t <= 0) return inkFor(y0, y1);
      const k = Math.round(t * 16);
      return { key: `sky${k}`, ink: hexMix(LIGHT.ink, '#ffffff', t), muted: hexMix(LIGHT.muted, '#ffffff', t), accent: hexMix('oklch(0.86 0.06 285)', '#ffffff', t) };
    }
    if (y0 >= d.bot) {
      // on the dunes and the sand: near-black, going to the day inks as the sand pales
      let L = 1;
      for (let yy = y0; yy <= y1 + 11; yy += 12) L = Math.min(L, yy < d.g.horizon ? 0 : at(Math.min(yy, y1))[0]);
      const t = smooth((L - 0.72) / 0.13);
      if (t >= 1) return DARK;
      const k = Math.round(t * 16);
      return { key: `sand${k}`, ink: hexMix(BLACK.ink, DARK.ink, t), muted: hexMix(BLACK.ink, DARK.muted, t), accent: hexMix(BLACK.ink, DARK.accent, t) };
    }
    // the crest is crossing the block: its text is filled with the crest's picture, white over the crest and
    // near-black under it; what is not text (the bars) takes the side most of the block is on
    const el = b.el;
    if (!b.key) {
      b.key = 'split';
      el.classList.add('sts-split');
      el.style.setProperty('--sts-sx', `${-b.left}px`);
    }
    const sy = d.top - scrollY - bt;
    el.style.setProperty('--sts-sy', `${sy}px`);
    el.style.setProperty('--sts-sg', `${sy + d.h - 1}px`);
    return (y0 + y1) / 2 < (d.top + d.bot) / 2 ? { ...WHITE, key: 'split' } : { ...BLACK, key: 'split' };
  };

  const noiseTile = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    if (!g) return '';
    const im = g.createImageData(96, 96);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 5;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL('image/png');
  };

  let lastSt: LayerState | null = null;
  registerRoomLayer('sand-to-sea', {
    mount(hosts: LayerHosts, st: LayerState) {
      room = hosts.room;
      noise = noiseTile();
      if (!document.getElementById('sts-ground-style')) {
        const s = document.createElement('style');
        s.id = 'sts-ground-style';
        s.textContent = `
.sts-ground{position:absolute;left:0;right:0;top:0;z-index:0;pointer-events:none}
.sts-ground__chunk{position:absolute;left:0;right:0;background-repeat:repeat,no-repeat;background-size:96px 96px,100% 100%}
.room[data-room='sand-to-sea'] .rail .rail__now.sts-under{visibility:hidden}
.room[data-room='sand-to-sea'] .rail .sts-gsplit{-webkit-text-fill-color:transparent;-webkit-background-clip:text;background-clip:text;background-repeat:no-repeat;background-image:var(--sts-gsplit-img),linear-gradient(to bottom,#141210 var(--sts-sg),#ffffff var(--sts-sg));background-position:var(--sts-sx) var(--sts-sy),0 0;background-size:var(--sts-gsplit-size),100% 100%}
.room[data-room='sand-to-sea'] .rail .sts-split{-webkit-text-fill-color:transparent;-webkit-background-clip:text;background-clip:text;background-repeat:no-repeat;background-image:var(--sts-split-img),linear-gradient(to bottom,#ffffff var(--sts-sg),#141210 var(--sts-sg));background-position:var(--sts-sx) var(--sts-sy),0 0;background-size:var(--sts-split-size),100% 100%}
`;
        document.head.appendChild(s);
      }
      layer = document.createElement('div');
      layer.className = 'sts-ground';
      layer.setAttribute('aria-hidden', 'true');
      const rise = room.querySelector('.room-rise');
      if (rise) rise.after(layer);
      else room.prepend(layer);
      room.dataset.stsGround = q || 'on';
      measure(true);
      lastSt = st;
      frame(st);
      // the card's mark moving: a name's ink (marked or not) follows at once, not on the next scroll
      const nav = room.querySelector('[data-chapter-rail]');
      if (nav) new MutationObserver(() => cardInks(window.scrollY)).observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
      const again = () =>
        requestAnimationFrame(() => {
          measure();
          if (lastSt) frame(lastSt);
        });
      if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
      window.addEventListener('load', () => requestAnimationFrame(() => (measure(true), lastSt && frame(lastSt))));
    },
    frame(st: LayerState) {
      lastSt = st;
      frame(st);
    },
  });
}
