// The living ground of the light sections (the opener and the coast; Jack's review, October 1, 2026: a ground that follows the nearby colours, not a single one). Behind the rail and in the margins, the sand
// ground takes, pale and soft, the colours of the photograph beside it at the height where they occur: sky blue
// beside the top of the opener, its sea, surf and sand further down.
//
// - The colours: pipeline/edge_colours.py reads a fifth of each photograph's width at its left side, averages it
//   across, blurs it heavily down its height and keeps twelve stops (edges.json). Each stop is pulled toward the sand
//   ground (lightness two thirds of the way, chroma at 60% and capped, hue kept), so the day inks stay above 4.5:1 and
//   the ground never competes with the photograph.
// - One continuous field per light section, the full width of the page (rail and column alike, so the two sides of
//   the rail's edge are always the same colour). Down the section, the colour at each height is a Gaussian-weighted
//   mean, in OKLab, of the photographs' colours (each photograph, row or flipbook counts by its leftmost frame; its
//   weight falls off with the distance from its top and bottom, sigma 260 px), and its strength fades smoothly to
//   plain sand where no photograph is near. Sampled every 12 px and drawn as one gradient interpolated in OKLab: no
//   band edges, no corners in the ramp. Measured on layout changes only, never on scroll; it scrolls with the page.
// - Order: under everything in the column. The coast's own group casts (turquoise, olive) are switched off while this
//   runs: they started at the column's edge and so drew a seam against the rail; the ripples and shadows stay.
// - Hand-overs: zero at the coast's top (the water's foot is plain sand) and at its foot (the fog); the opacity is the
//   ground's share of day, so it is gone wherever the ground is dark.
// - The opener (October 1, third review: the opener and the passage below it read as two pages): its field is a
//   translucent tint over the one ground _library-ground.ts paints (_library-dusk.ts), not an opaque copy of the sand.
//   Its strength eases to zero down the space under the photograph and on into the passage's upper half, so it has
//   no edge anywhere, and it fades as the dusk comes (openerTint, on the passage's progress), before the ground under
//   it has darkened.
// - The library (the same review: the same treatment for the black ground beside the library): on the reading room's
//   blue-black, the photographs' lamplight, very dark (lamplight() in _library-dusk.ts: lightness at most 0.25, the
//   rail's muted ink above 6:1): the colours down each row's left edge on the rail's side, its right edge's on the
//   right, the lit edges glowing more than the dark ones, Gaussian-weighted down the page as above, rising from
//   nothing in the passage's lower part and gone before the drawn plan. Only under the night inks.
// - Banding: a faint noise tile over the field (dither).
// Debug: ?ambient=off, ?ambient=strong.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { lamplight, labCss, noiseTile as tileOf, openerTint, passageAt, SAND as DUSK_SAND, type Lab as DLab } from './_library-dusk';

type Stop = [number, number, number];
interface Edges {
  photos: Record<string, { left: Stop[]; right?: Stop[] }>;
}
type Lab = [number, number, number];

const q = new URLSearchParams(location.search).get('ambient') ?? '';
const SAND: Stop = DUSK_SAND; // the room's day ground, from the one place the passage's colours come from
const SIGMA = 260; // px: how far a photograph's colours reach above and below it
const STEP = 12; // px between gradient stops
const END_RAMP = 320; // px: the coast's top and foot ease from plain sand

const toLab = ([l, c, h]: Stop): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const SAND_LAB = toLab(SAND);

function pale([l, c, h]: Stop, strong: boolean): Lab {
  const k = strong ? 0.55 : 0.33; // the share of the photograph's own lightness kept
  const L = Math.min(0.965, Math.max(0.84, SAND[0] + (l - SAND[0]) * k));
  const C = Math.min(strong ? 0.08 : 0.05, c * (strong ? 0.9 : 0.6));
  // where the photograph is nearly grey, keep the sand's own warmth rather than an arbitrary hue
  const w = Math.min(1, c / 0.03);
  const a = C * Math.cos((h * Math.PI) / 180) * w + SAND_LAB[1] * 0.8 * (1 - w);
  const b = C * Math.sin((h * Math.PI) / 180) * w + SAND_LAB[2] * 0.8 * (1 - w);
  return [L, a, b];
}
const css = ([l, a, b]: Lab) => `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`;
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

const noiseTile = tileOf;
const LIB_UP = 0.3; // the library's lamplight begins this share of the passage's height above the library's top
const OPENER_DOWN = 0.5; // the opener's tints reach this share of the passage's height below the opener's foot

if (q !== 'off') {
  const strong = q === 'strong';
  const edges = JSON.parse(document.querySelector('[data-australia-edges]')?.textContent ?? '{"photos":{}}') as Edges;
  let layer: HTMLElement | null = null;
  let room: HTMLElement | null = null;
  let noise = '';
  let lastKey = '';
  // each field's own opacity (the opener's on the passage, the coast's on the day, the library's on the night)
  const fields: { el: HTMLElement; kind: 'opener' | 'light' | 'library'; last: string }[] = [];
  let lastSt: LayerState | null = null;
  const fade = (st: LayerState) => {
    const day = Math.max(0, Math.min(1, st.ground.t));
    const p = passageAt(st);
    for (const f of fields) {
      const o = (f.kind === 'opener' ? (p === null ? day : openerTint(p)) : f.kind === 'light' ? day : 1 - day).toFixed(3);
      if (o !== f.last) f.el.style.opacity = f.last = o;
    }
  };
  /** the photographs of a section, each with its stops down its left edge (its leftmost frame) and its right */
  const sourcesOf = (sec: HTMLElement, sr: DOMRect) => {
    const out: { top: number; bot: number; left: Stop[]; right: Stop[] }[] = [];
    for (const el of sec.querySelectorAll<HTMLElement>(':scope > :is(.photo, .row, .row-wrap, .flip)')) {
      const box = (el.matches('.photo') ? el.querySelector('.photo__stage') : el.matches('.flip') ? el.querySelector('.flip__stage') : el)?.getBoundingClientRect();
      if (!box || box.height < 4) continue;
      const figs = el.matches('.flip, [data-photo]') ? [el] : [...el.querySelectorAll<HTMLElement>('[data-photo], [data-room-photo]')];
      const withEdges = figs
        .map((f) => ({ id: f.dataset.photo ?? f.dataset.roomPhoto ?? '', x: f.getBoundingClientRect().left }))
        .filter((f) => edges.photos[f.id])
        .sort((a, b) => a.x - b.x);
      if (!withEdges.length) continue;
      const l = edges.photos[withEdges[0].id];
      const r = edges.photos[withEdges[withEdges.length - 1].id];
      out.push({ top: box.top - sr.top, bot: box.bottom - sr.top, left: l.left, right: r.right ?? r.left });
    }
    return out;
  };
  /** the library's lamplight: two fields (left edges, masked toward the rail's side; right edges under it) */
  const library = (sec: HTMLElement, rr: DOMRect) => {
    const sr = sec.getBoundingClientRect();
    const gap = sec.previousElementSibling?.matches('.ground-gap') ? sec.previousElementSibling.getBoundingClientRect().height : 0;
    const up = Math.max(120, gap * LIB_UP);
    const srcs = sourcesOf(sec, sr);
    if (!srcs.length) return;
    // gone before the drawn plan (it has its own light), else at the section's foot
    const plan = sec.querySelector<HTMLElement>('[data-au-slot="library-plan"]');
    const lastBot = Math.max(...srcs.map((x) => x.bot));
    const end = plan ? Math.max(lastBot + 40, plan.getBoundingClientRect().top - sr.top) : sr.height;
    const top = -up;
    const H = end - top;
    const colL = Math.max(0, sr.left - rr.left);
    const W = rr.width;
    for (const side of ['right', 'left'] as const) {
      const lit = srcs.map((s) => ({ top: s.top, bot: s.bot, cols: s[side].map((c) => lamplight(c)) }));
      const stops: string[] = [];
      for (let y = top; y <= end + STEP; y += STEP) {
        const yy = Math.min(y, end);
        let wsum = 0;
        let near = 0;
        const acc: DLab = [0, 0, 0];
        let glow = 0;
        for (const s of lit) {
          const d = yy < s.top ? s.top - yy : yy > s.bot ? yy - s.bot : 0;
          const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
          const t = Math.min(1, Math.max(0, (yy - s.top) / (s.bot - s.top))) * s.cols.length - 0.5;
          const i = Math.max(0, Math.min(s.cols.length - 1, Math.floor(t)));
          const j = Math.min(s.cols.length - 1, i + 1);
          const f = Math.min(1, Math.max(0, t - i));
          for (let k = 0; k < 3; k++) acc[k] += w * (s.cols[i].lab[k] + (s.cols[j].lab[k] - s.cols[i].lab[k]) * f);
          glow += w * (s.cols[i].glow + (s.cols[j].glow - s.cols[i].glow) * f);
          wsum += w;
          near = Math.max(near, w);
        }
        if (wsum < 1e-6) {
          stops.push(`transparent ${(((yy - top) / H) * 100).toFixed(3)}%`);
          continue;
        }
        const col: DLab = [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum];
        // rising from nothing in the passage, full beside the photographs, nothing at the end
        const a = smooth(near * 1.15) * (glow / wsum) * smooth((yy - top) / up) * smooth((end - yy) / Math.max(80, end - lastBot));
        stops.push(`${labCss(col, a)} ${(((yy - top) / H) * 100).toFixed(3)}%`);
      }
      const field = document.createElement('div');
      field.className = 'au-amb__field';
      field.style.top = `${(sr.top - rr.top + top).toFixed(1)}px`;
      field.style.height = `${H.toFixed(1)}px`;
      field.style.backgroundImage = `url(${noise}), linear-gradient(in oklab to bottom, ${stops.join(', ')})`;
      if (side === 'left') {
        // the left edges' light on the rail's side and the column's left, giving way smoothly to the right edges'
        const x0 = ((colL + 24) / W) * 100;
        const m = [0, 0.25, 0.5, 0.75, 1].map((u) => `rgb(0 0 0 / ${(1 - smooth(u)).toFixed(3)}) ${(x0 + (100 - x0) * u).toFixed(2)}%`);
        const mask = `linear-gradient(to right, #000 0%, #000 ${x0.toFixed(2)}%, ${m.join(', ')})`;
        field.style.maskImage = mask;
        field.style.setProperty('-webkit-mask-image', mask);
      }
      field.dataset.section = sec.id;
      layer!.appendChild(field);
      fields.push({ el: field, kind: 'library', last: '' });
    }
  };

  const measure = () => {
    if (!layer || !room) return;
    const rr = room.getBoundingClientRect();
    const key = `${Math.round(rr.width)}x${Math.round(rr.height)}`;
    if (key === lastKey) return;
    lastKey = key;
    layer.textContent = '';
    fields.length = 0;
    const lib = room.querySelector<HTMLElement>('section#library');
    if (lib) library(lib, rr);
    for (const sec of room.querySelectorAll<HTMLElement>('section[data-ground="light"]')) {
      const sr = sec.getBoundingClientRect();
      const sTop = sr.top - rr.top;
      const sH = sr.height;
      const opener = sTop < 1;
      // the photographs of the section, each with its pale colours down its height (section coordinates)
      const sources: { top: number; bot: number; cols: Lab[] }[] = [];
      for (const el of sec.querySelectorAll<HTMLElement>(':scope > :is(.photo, .row, .row-wrap, .flip)')) {
        const fig = el.matches('.flip, [data-photo]') ? el : el.querySelector<HTMLElement>('[data-photo]');
        const id = fig?.dataset.photo ?? fig?.dataset.roomPhoto ?? '';
        const stops = edges.photos[id]?.left;
        const box = (el.matches('.photo') ? el.querySelector('.photo__stage') : el.matches('.flip') ? el.querySelector('.flip__stage') : el)?.getBoundingClientRect();
        if (!stops || !box || box.height < 4) continue;
        sources.push({ top: box.top - sr.top, bot: box.bottom - sr.top, cols: stops.map((s) => pale(s, strong)) });
      }
      if (!sources.length) continue;
      const lastBot = Math.max(...sources.map((x) => x.bot));
      // the opener's tints run on into the passage below it, easing to nothing there (a translucent tint over the one
      // ground, so there is no edge to find)
      const down = opener && sec.nextElementSibling?.matches('.ground-gap') ? sec.nextElementSibling.getBoundingClientRect().height * OPENER_DOWN : 0;
      const fH = sH + down;
      const at = (s: (typeof sources)[number], y: number): Lab => {
        const t = Math.min(1, Math.max(0, (y - s.top) / (s.bot - s.top))) * s.cols.length - 0.5;
        const i = Math.max(0, Math.min(s.cols.length - 1, Math.floor(t)));
        const j = Math.min(s.cols.length - 1, i + 1);
        const f = Math.min(1, Math.max(0, t - i));
        return [0, 1, 2].map((k) => s.cols[i][k] + (s.cols[j][k] - s.cols[i][k]) * f) as Lab;
      };
      const stopsCss: string[] = [];
      for (let y = 0; y <= fH + STEP; y += STEP) {
        const yy = Math.min(y, fH);
        let wsum = 0;
        let near = 0;
        const acc: Lab = [0, 0, 0];
        for (const s of sources) {
          const d = yy < s.top ? s.top - yy : yy > s.bot ? yy - s.bot : 0;
          const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
          const c = at(s, yy);
          acc[0] += w * c[0];
          acc[1] += w * c[1];
          acc[2] += w * c[2];
          wsum += w;
          near = Math.max(near, w);
        }
        const mean: Lab = wsum > 1e-6 ? [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum] : SAND_LAB;
        // strength: full beside a photograph, easing to plain sand far from any, and at the coast's top and foot
        let k = smooth(near * 1.15);
        // The coast eases from plain sand at its top and back to it at its foot; the opener starts at the page top
        // with its colours and eases to plain sand over the space under its photograph (then the cut to black).
        if (!opener) {
          k *= smooth((yy - 24) / END_RAMP) * smooth((sH - 24 - yy) / END_RAMP);
          const col: Lab = [0, 1, 2].map((i) => SAND_LAB[i] + (mean[i] - SAND_LAB[i]) * k) as Lab;
          stopsCss.push(`${css(col)} ${((yy / fH) * 100).toFixed(3)}%`);
        } else {
          // the photograph's colours at strength k over the ground (k reaches zero at the field's foot)
          k *= smooth((fH - yy) / Math.max(80, fH - lastBot));
          stopsCss.push(`${labCss(mean as DLab, k)} ${((yy / fH) * 100).toFixed(3)}%`);
        }
      }
      const field = document.createElement('div');
      field.className = 'au-amb__field';
      field.style.top = `${sTop.toFixed(1)}px`;
      field.style.height = `${fH.toFixed(1)}px`;
      field.style.backgroundImage = `url(${noise}), linear-gradient(in oklab to bottom, ${stopsCss.join(', ')})`;
      field.dataset.section = sec.id;
      layer.appendChild(field);
      fields.push({ el: field, kind: opener ? 'opener' : 'light', last: '' });
    }
    if (lastSt) fade(lastSt);
  };

  registerRoomLayer('australia', {
    mount(hosts: LayerHosts) {
      room = hosts.room;
      noise = noiseTile();
      if (!document.getElementById('au-amb-style')) {
        const s = document.createElement('style');
        s.id = 'au-amb-style';
        s.textContent = `
.au-amb{position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none}
.au-amb__field{position:absolute;left:0;right:0;background-repeat:repeat,no-repeat;background-size:96px 96px,100% 100%}
.room[data-ambient-ground] .au-sand__tints{display:none}
`;
        document.head.appendChild(s);
      }
      layer = document.createElement('div');
      layer.className = 'au-amb';
      layer.setAttribute('aria-hidden', 'true');
      layer.dataset.ambient = strong ? 'strong' : 'on';
      room.dataset.ambientGround = '';
      const rise = room.querySelector('.room-rise');
      if (rise) rise.after(layer);
      else room.prepend(layer);
      // the first appearance fades in (the layer loads after first paint); later changes follow the ground at once
      layer.style.opacity = '0';
      layer.style.transition = 'opacity 700ms ease';
      requestAnimationFrame(() => layer && (layer.style.opacity = '1'));
      setTimeout(() => layer && (layer.style.transition = ''), 900);
      measure();
      if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(measure)).observe(room);
    },
    frame(st: LayerState) {
      lastSt = st;
      if (!layer) return;
      fade(st);
    },
  });
}
