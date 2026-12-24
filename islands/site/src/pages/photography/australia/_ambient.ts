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
// - The library has no field: its ground is the plain black the passage falls to (_library-ground.ts). The lamplight
//   echo it once had here read as an orange ground with a seam above it (Jack's fourth review, which asked for black instead).
// - Banding: a faint noise tile over the field (dither).
// Debug: ?ambient=off, ?ambient=strong.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { labCss, noiseTile as tileOf, openerTint, passageAt, SAND as DUSK_SAND, type Lab as DLab } from './_library-dusk';

type Stop = [number, number, number];
interface Edges {
  photos: Record<string, { left: Stop[] }>;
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
const OPENER_DOWN = 0.5; // the opener's tints reach this share of the passage's height below the opener's foot

if (q !== 'off') {
  const strong = q === 'strong';
  const edges = JSON.parse(document.querySelector('[data-australia-edges]')?.textContent ?? '{"photos":{}}') as Edges;
  let layer: HTMLElement | null = null;
  let room: HTMLElement | null = null;
  let noise = '';
  let lastKey = '';
  // each field's own opacity (the opener's on the passage, the coast's on the day)
  const fields: { el: HTMLElement; kind: 'opener' | 'light'; last: string }[] = [];
  let lastSt: LayerState | null = null;
  const fade = (st: LayerState) => {
    const day = Math.max(0, Math.min(1, st.ground.t));
    const p = passageAt(st);
    for (const f of fields) {
      const o = (f.kind === 'opener' ? (p === null ? day : openerTint(p)) : day).toFixed(3);
      if (o !== f.last) f.el.style.opacity = f.last = o;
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
    for (const sec of room.querySelectorAll<HTMLElement>('section[data-ground="light"]')) {
      const sr = sec.getBoundingClientRect();
      const sTop = sr.top - rr.top;
      const sH = sr.height;
      // The opener is the room's first section, wherever it starts. (It was found by its top meeting the room's, and
      // the opener sits under the room's head, 54 px down at 2000 x 1200: so it took the coast's branch below, an
      // opaque sand field ending square at the opener's foot over the darkening dusk, the edge across the whole window
      // that Jack called "two distinct web pages". November 6, site-6x5.)
      const opener = sec === room.querySelector('section.visit');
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
