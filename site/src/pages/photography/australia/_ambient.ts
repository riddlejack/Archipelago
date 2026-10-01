// The living ground of the light sections (the opener and the coast; Jack's review, October 1, 2026: a ground that follows the nearby colours, not a single one). Behind the rail and in the margins, the sand
// ground takes, pale and soft, the colours of the photograph beside it at the height where they occur: sky blue
// beside the top of the opener, its sea, surf and sand further down.
//
// - The colours: pipeline/edge_colours.py reads a fifth of each photograph's width at its left side, averages it
//   across, blurs it heavily down its height and keeps twelve stops (edges.json). Here each stop is pulled toward the
//   sand ground: lightness two thirds of the way to the sand's, chroma at 60% and capped, the hue kept, so the
//   day inks stay above 4.5:1 and the ground never competes with the photograph.
// - The layout: one band per photograph, row or flipbook in a light section (its leftmost photograph's colours),
//   page-anchored in the room behind the rail and the column, as tall as the frame and feathered 140 px into its
//   neighbours above and below; it runs to the page's left edge. Measured on layout changes only, never on scroll,
//   so nothing flickers: the bands scroll with the page natively.
// - Order: under everything in the column, the coast's sand layer (grain, ripples, casts, shadows) included.
// - Hand-overs: no band reaches the coast section's top (the water's foot ends on the plain sand ground there) or its
//   bottom (the fog); the layer's opacity is the ground's share of day, so it is gone wherever the ground is dark
//   (the cut into the library, the fog, the mountains).
// - Banding: each band carries a faint noise tile (dither).
// Debug: ?ambient=off, ?ambient=strong (the colours pulled half as far toward the sand). Still by nature.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';

type Stop = [number, number, number];
interface Edges {
  photos: Record<string, { left: Stop[]; right: Stop[] }>;
}

const q = new URLSearchParams(location.search).get('ambient') ?? '';
const SAND: Stop = [0.9002, 0.0355, 72.87];
const FEATHER = 140;

function pale([l, c, h]: Stop, strong: boolean): string {
  const k = strong ? 0.55 : 0.33; // the share of the photograph's own lightness kept
  const L = Math.min(0.965, Math.max(0.84, SAND[0] + (l - SAND[0]) * k));
  const C = Math.min(strong ? 0.08 : 0.05, c * (strong ? 0.9 : 0.6));
  // where the photograph is nearly grey, keep the sand's own warmth rather than a random hue
  const w = Math.min(1, c / 0.03);
  const a = C * Math.cos((h * Math.PI) / 180) * w + SAND[1] * Math.cos((SAND[2] * Math.PI) / 180) * (1 - w) * 0.8;
  const b = C * Math.sin((h * Math.PI) / 180) * w + SAND[1] * Math.sin((SAND[2] * Math.PI) / 180) * (1 - w) * 0.8;
  const cc = Math.hypot(a, b);
  const hh = (((Math.atan2(b, a) * 180) / Math.PI) % 360 + 360) % 360;
  return `oklch(${L.toFixed(4)} ${cc.toFixed(4)} ${hh.toFixed(1)})`;
}

function noiseTile(): string {
  const n = 96;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
    im.data[i * 4 + 3] = 5 + Math.floor(Math.random() * 4);
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

if (q !== 'off') {
  const strong = q === 'strong';
  const edges = JSON.parse(document.querySelector('[data-australia-edges]')?.textContent ?? '{"photos":{}}') as Edges;
  let layer: HTMLElement | null = null;
  let room: HTMLElement | null = null;
  let noise = '';
  let lastKey = '';
  let lastOpacity = '';

  const measure = () => {
    if (!layer || !room) return;
    const rr = room.getBoundingClientRect();
    const key = `${Math.round(rr.width)}x${Math.round(rr.height)}`;
    if (key === lastKey) return;
    lastKey = key;
    layer.textContent = '';
    for (const sec of room.querySelectorAll<HTMLElement>('section[data-ground="light"]')) {
      const sr = sec.getBoundingClientRect();
      const sTop = sr.top - rr.top;
      const sBot = sr.bottom - rr.top;
      // the coast's top and foot stay plain sand (the water's foot above it, the fog below); the opener starts at the page top
      const limTop = sTop === 0 ? 0 : sTop + 24;
      const limBot = sBot - 24;
      const items = [...sec.querySelectorAll<HTMLElement>(':scope > :is(.photo, .row, .row-wrap, .flip)')];
      for (const el of items) {
        const fig = el.matches('.flip, [data-photo]') ? el : el.querySelector<HTMLElement>('[data-photo]');
        const id = fig?.dataset.photo ?? fig?.dataset.roomPhoto ?? '';
        const stops = edges.photos[id]?.left;
        if (!stops) continue;
        const box = (el.matches('.photo') ? el.querySelector('.photo__stage') : el.matches('.flip') ? el.querySelector('.flip__stage') : el)?.getBoundingClientRect();
        if (!box) continue;
        const top = box.top - rr.top;
        const bot = box.bottom - rr.top;
        const fT = Math.max(0, Math.min(FEATHER, top - limTop));
        const fB = Math.max(0, Math.min(FEATHER, limBot - bot));
        const y0 = top - fT;
        const h = bot + fB - y0;
        if (h <= 0) continue;
        const pct = (y: number) => `${(((y - y0) / h) * 100).toFixed(2)}%`;
        // the photograph's stops at their own heights; the first and last held out through the feathers
        const grad = stops.map((s, i) => `${pale(s, strong)} ${pct(top + ((i + 0.5) / stops.length) * (bot - top))}`);
        const band = document.createElement('div');
        band.className = 'au-amb__band';
        band.style.top = `${y0.toFixed(1)}px`;
        band.style.height = `${h.toFixed(1)}px`;
        band.style.backgroundImage = `url(${noise}), linear-gradient(to bottom, ${pale(stops[0], strong)} 0%, ${grad.join(', ')}, ${pale(stops[stops.length - 1], strong)} 100%)`;
        const m = `linear-gradient(to bottom, transparent 0, #000 ${fT}px, #000 calc(100% - ${fB}px), transparent 100%)`;
        band.style.maskImage = m;
        band.style.setProperty('-webkit-mask-image', m);
        band.dataset.photo = id;
        layer.appendChild(band);
      }
    }
  };

  registerRoomLayer('australia', {
    mount(hosts: LayerHosts) {
      room = hosts.room;
      noise = noiseTile();
      if (!document.getElementById('au-amb-style')) {
        const s = document.createElement('style');
        s.id = 'au-amb-style';
        s.textContent = `
.au-amb{position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;opacity:0}
.au-amb__band{position:absolute;left:0;right:0;background-repeat:repeat,no-repeat;background-size:96px 96px,100% 100%}
`;
        document.head.appendChild(s);
      }
      layer = document.createElement('div');
      layer.className = 'au-amb';
      layer.setAttribute('aria-hidden', 'true');
      layer.dataset.ambient = strong ? 'strong' : 'on';
      const rise = room.querySelector('.room-rise');
      if (rise) rise.after(layer);
      else room.prepend(layer);
      // the first appearance fades in (the layer loads after first paint); later changes follow the ground at once
      layer.style.transition = 'opacity 700ms ease';
      setTimeout(() => layer && (layer.style.transition = ''), 900);
      measure();
      if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(measure)).observe(room);
    },
    frame(st: LayerState) {
      if (!layer) return;
      // gone wherever the ground is dark; whole wherever it is the sand
      const o = Math.max(0, Math.min(1, st.ground.t)).toFixed(3);
      if (o !== lastOpacity) {
        lastOpacity = o;
        layer.style.opacity = o;
      }
    },
  });
}
