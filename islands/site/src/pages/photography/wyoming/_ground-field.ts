// The Wyoming room's living ground (Jack, October 5, evening: the ground was too plain; he asked for a gradient that gently follows the photograph's strongest colors). Behind the rail and in the margins
// and gutters of the day part (the opener, #ride, #water), the pale ground takes, softly, the colours of the
// photographs beside it at the height where they occur: the sky's blue beside the top of a frame, the sage's
// grey-green or the rabbitbrush's yellow further down, the pond's green by the water. It follows the Australia room's
// light sections (australia/_ambient.ts) and the Sand to sea room's ground (sand-to-sea/_ground.ts), at their strength:
//
// - The colours: _edges.py reads each photograph's 480 px rendition across its whole width (a row's frames sit side by
//   side with ground between them), blurred heavily down its height, twelve OKLCH stops (_edges.json). Each stop is
//   pulled toward the room's day ground (_day-ground.ts): a third of the photograph's lightness kept, chroma at
//   60% and at most 0.05, the hue kept; a nearly grey photograph keeps the ground's own hue. Lightness is held between
//   L_MIN and L_MAX, so the day inks stay readable and the ground never competes with a photograph.
// - One continuous field over the whole run of day sections, the full width of the page (rail and column alike, so
//   the two sides of the rail's edge are always the same colour, and no seam where one part meets the next). The
//   colour at each height is a Gaussian-weighted mean, in OKLab, of the photographs' colours (a row counts as the
//   width-weighted mean of its frames; each source's weight falls off with the distance from its top and bottom,
//   sigma SIGMA px); its strength fades smoothly to the plain ground where no photograph is near, and it fades to
//   transparent over END_RAMP px at the foot of #water, so whatever the ground under it its foot leaves no edge.
//   Sampled every STEP px, drawn as gradients interpolated in OKLab in CHUNK px pieces with the same colour at each
//   join, and a faint noise tile against banding. Measured on layout changes only, never on scroll; it scrolls with
//   the page.
// - The world (_world.ts, October 7) stands under the page from the pen strip's foot to the top of #water: the field
//   leaves it that stretch, easing to nothing over END_RAMP above it and coming back over END_RAMP below it (the
//   world's mist is whole, and the room's plain ground's colour, at both of those edges).
// - The hand-over to the evening (_room.ts DUSK, ground.ts Dusk): the field is whole while the ground is day, and it
//   goes in the first FIELD_OUT of the dusk's stretch, while the ground's darkening is still easing in, so the tints
//   drain as the light starts to go, one change and not two; past that the ground alone carries the dusk. Its
//   opacity is a function of the dusk's progress, which is a function of the scroll position alone.
// Debug: ?field=off (the plain ground), ?field=strong (the stops at twice the chroma, for seeing where they fall).
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import edgesDoc from './_edges.json';
import { DAY_GROUND } from './_day-ground';

type Lab = [number, number, number];
type Lch = [number, number, number];

const SIGMA = 260; // px: how far a photograph's colours reach above and below it
const STEP = 12; // px between gradient stops
const CHUNK = 2400; // px: the height of one gradient piece
const END_RAMP = 360; // px: the foot of the day part eases to the plain ground
const FIELD_OUT = 0.12; // the share of the dusk's stretch over which the field goes (ground.ts DUSK_SHOULDER)
/** the share of the photograph's own lightness kept, its chroma's share and cap: the strength of the field */
export const FIELD = { lShare: 0.33, cShare: 0.6, cMax: 0.05, lMin: 0.865, lMax: 0.965 } as const;

const edges = (edgesDoc as unknown as { photos: Record<string, { all: Lch[] }> }).photos;
const toLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const css = ([l, a, b]: Lab, alpha = 1) => `oklab(${l.toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)}${alpha < 1 ? ` / ${alpha.toFixed(3)}` : ''})`;

/** The room's day ground as OKLCH: the lightness and hue _room.ts gives it, at its chroma cap. */
const GROUND: Lch = [DAY_GROUND.l, DAY_GROUND.maxC, DAY_GROUND.h];
const GROUND_LAB = toLab(GROUND);

/** A photograph's colour at one height, as a pale tint of the day ground. */
function pale([l, c, h]: Lch, strong: boolean): Lab {
  const L = clamp(GROUND[0] + (l - GROUND[0]) * FIELD.lShare, FIELD.lMin, FIELD.lMax);
  const C = Math.min(FIELD.cMax * (strong ? 2 : 1), c * FIELD.cShare * (strong ? 2 : 1));
  const w = Math.min(1, c / 0.03); // nearly grey: the ground's own hue
  return [L, C * Math.cos((h * Math.PI) / 180) * w + GROUND_LAB[1] * (1 - w), C * Math.sin((h * Math.PI) / 180) * w + GROUND_LAB[2] * (1 - w)];
}

let tile = '';
function noiseTile(): string {
  if (tile) return tile;
  const n = 96;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const im = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v;
    im.data[i * 4 + 3] = 3 + Math.floor(Math.random() * 3);
  }
  g.putImageData(im, 0, 0);
  return (tile = c.toDataURL('image/png'));
}

interface Src {
  top: number;
  bot: number;
  /** the source's pale colours down its height */
  cols: Lab[];
}

export function mountGroundField(roomId: string): void {
  const q = new URLSearchParams(location.search).get('field') ?? '';
  if (q === 'off') return;
  const strong = q === 'strong';
  const worldOn = new URLSearchParams(location.search).get('world') !== 'off';
  let layer: HTMLElement | null = null;
  let room: HTMLElement | null = null;
  let lastKey = '';
  let lastOpacity = '';

  // The sources of one section: its full-width photographs and its rows (a row's frames mixed by width).
  const sourcesOf = (sec: HTMLElement, originY: number): Src[] => {
    const out: Src[] = [];
    for (const el of sec.querySelectorAll<HTMLElement>(':scope > :is(.photo, .row, .row-wrap)')) {
      const figs = el.matches('.photo') ? [el] : [...el.querySelectorAll<HTMLElement>('figure[data-photo]')];
      const parts = figs
        .map((f) => ({ stops: edges[f.dataset.photo ?? '']?.all, w: (f.querySelector('.photo__stage') ?? f).getBoundingClientRect().width }))
        .filter((x): x is { stops: Lch[]; w: number } => !!x.stops && x.w > 0);
      const box = (el.matches('.photo') ? el.querySelector('.photo__stage') : el)?.getBoundingClientRect();
      if (!parts.length || !box || box.height < 4) continue;
      const wsum = parts.reduce((a, x) => a + x.w, 0);
      const n = parts[0].stops.length;
      const cols: Lab[] = [];
      for (let i = 0; i < n; i++) {
        const acc: Lab = [0, 0, 0];
        for (const p of parts) {
          const c = pale(p.stops[i], strong);
          for (let k = 0; k < 3; k++) acc[k] += (c[k] * p.w) / wsum;
        }
        cols.push(acc);
      }
      out.push({ top: box.top - originY, bot: box.bottom - originY, cols });
    }
    return out;
  };

  const at = (s: Src, y: number): Lab => {
    const t = clamp((y - s.top) / (s.bot - s.top), 0, 1) * s.cols.length - 0.5;
    const i = clamp(Math.floor(t), 0, s.cols.length - 1);
    const j = Math.min(s.cols.length - 1, i + 1);
    const f = clamp(t - i, 0, 1);
    return [0, 1, 2].map((k) => s.cols[i][k] + (s.cols[j][k] - s.cols[i][k]) * f) as Lab;
  };

  const measure = () => {
    if (!layer || !room) return;
    const rr = room.getBoundingClientRect();
    const key = `${Math.round(rr.width)}x${Math.round(rr.height)}`;
    if (key === lastKey) return;
    lastKey = key;
    // the run of day sections from the top of the room (the opener, #ride, #water)
    const secs: HTMLElement[] = [];
    for (const s of room.querySelectorAll<HTMLElement>('.scroll > :is(section.visit, .ground-gap)')) {
      if (s.matches('section.visit[data-ground="light"]')) secs.push(s);
      else if (secs.length) break;
    }
    layer.textContent = '';
    if (!secs.length) return;
    const top = secs[0].getBoundingClientRect().top - rr.top;
    const fH = secs[secs.length - 1].getBoundingClientRect().bottom - rr.top - top;
    const srcs = secs.flatMap((s) => sourcesOf(s, rr.top + top));
    if (!srcs.length) return;
    // the stretch left to the world, in the field's own px: none of the field in it, eased either side of it
    const strip = worldOn ? room.querySelector('[data-slot="range"]') : null;
    const water = worldOn ? room.querySelector('section#water') : null;
    const hole = strip && water ? [strip.getBoundingClientRect().bottom - rr.top - top, water.getBoundingClientRect().top - rr.top - top] : null;
    const kept = (y: number) => (!hole ? 1 : y <= hole[0] ? smooth((hole[0] - y) / END_RAMP) : y >= hole[1] ? smooth((y - hole[1]) / END_RAMP) : 0);
    const colourAt = (y: number): Lab => {
      if (y > fH - 24) return GROUND_LAB;
      let wsum = 0;
      let near = 0;
      const acc: Lab = [0, 0, 0];
      for (const s of srcs) {
        const d = y < s.top ? s.top - y : y > s.bot ? y - s.bot : 0;
        if (d > SIGMA * 4) continue;
        const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
        const c = at(s, y);
        acc[0] += w * c[0];
        acc[1] += w * c[1];
        acc[2] += w * c[2];
        wsum += w;
        near = Math.max(near, w);
      }
      if (wsum < 1e-6) return GROUND_LAB;
      // full beside a photograph, easing to the plain ground far from any
      const k = smooth(near * 1.15);
      return [0, 1, 2].map((i) => GROUND_LAB[i] + (acc[i] / wsum - GROUND_LAB[i]) * k) as Lab;
    };
    const noise = noiseTile();
    for (let y0 = 0; y0 < fH; y0 += CHUNK) {
      const h = Math.min(CHUNK, fH - y0);
      if (hole && y0 >= hole[0] && y0 + h <= hole[1]) continue;
      const stops: string[] = [];
      for (let y = 0; y <= h + STEP - 1; y += STEP) {
        const yy = Math.min(y, h);
        // at the day part's foot, to transparent
        stops.push(`${css(colourAt(y0 + yy), smooth((fH - 24 - (y0 + yy)) / END_RAMP) * kept(y0 + yy))} ${((yy / h) * 100).toFixed(3)}%`);
        if (yy === h) break;
      }
      const piece = document.createElement('div');
      piece.className = 'wy-field__piece';
      piece.style.top = `${(top + y0).toFixed(1)}px`;
      piece.style.height = `${h.toFixed(1)}px`;
      piece.style.backgroundImage = `url(${noise}), linear-gradient(in oklab to bottom, ${stops.join(', ')})`;
      layer.appendChild(piece);
    }
  };

  registerRoomLayer(roomId, {
    mount(hosts: LayerHosts, st: LayerState) {
      room = hosts.room;
      if (!document.getElementById('wy-field-style')) {
        const s = document.createElement('style');
        s.id = 'wy-field-style';
        s.textContent = `
.wy-field{position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none}
.wy-field__piece{position:absolute;left:0;right:0;background-repeat:repeat,no-repeat;background-size:96px 96px,100% 100%}
`;
        document.head.appendChild(s);
      }
      layer = document.createElement('div');
      layer.className = 'wy-field';
      layer.setAttribute('aria-hidden', 'true');
      layer.dataset.field = strong ? 'strong' : 'on';
      const rise = room.querySelector('.room-rise');
      if (rise) rise.after(layer);
      else room.prepend(layer);
      measure();
      // the field arrives after first paint (it is measured from the laid-out page): it fades in once, then follows
      // the ground at once
      layer.style.opacity = '0';
      layer.style.transition = 'opacity 700ms ease';
      requestAnimationFrame(() => this.frame(st));
      setTimeout(() => layer && (layer.style.transition = ''), 900);
      if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(measure)).observe(room);
    },
    frame(st: LayerState) {
      if (!layer) return;
      // whole by day, gone over the first FIELD_OUT of the dusk, none by night
      const g = st.ground;
      const o = (g.phase === 'dusk' ? 1 - smooth((g.gap ?? 0) / FIELD_OUT) : g.phase === 'day' ? 1 : clamp(g.t, 0, 1)).toFixed(3);
      if (o !== lastOpacity) layer.style.opacity = lastOpacity = o;
    },
  });
}
