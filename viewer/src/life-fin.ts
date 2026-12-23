// The body of a dolphin and its kin. It is drawn with the birds, out of the same number of points in the same order, so a school costs
// no draw of its own: the bird's bill is a beak, its arms are flippers, its fan of a tail the flukes, and its feathers are folded away.
import * as THREE from 'three/webgpu';
import type { BirdNet } from './life-bird';
import { BEAD, FAN, NAPE, SHANK, TRUNK, WINGL, WINGR } from './life-bird';
import { Flesh, ease, line, mix, tone, type Body, type C3, type Dress, type Slice } from './life-shape';

type P2 = readonly [number, number];
const V = THREE.Vector3;

/** Lengths are shares of the whole animal, beak to the notch of its flukes. */
interface Fin {
  /** the back, the belly and half the width, from the flukes (0) to the end of the melon (1) */
  top: P2[]; low: P2[]; wide: P2[]; beak: { len: number; r: number };
  /** where the back fin stands (0 flukes, 1 beak), how long at its foot, how high, how far it leans back */
  back: { at: number; foot: number; high: number; lean: number };
  hand: { at: number; len: number; wide: number }; fluke: { half: number; deep: number };
}
const DOLPHIN: Fin = {
  top: [[0, .012], [.06, .024], [.16, .046], [.30, .074], [.46, .096], [.60, .102], [.74, .094], [.86, .080], [.94, .062], [1, .022]],
  low: [[0, -.012], [.06, -.026], [.16, -.048], [.30, -.074], [.46, -.094], [.60, -.102], [.74, -.096], [.86, -.074], [.94, -.050], [1, -.026]],
  wide: [[0, .008], [.06, .012], [.16, .026], [.30, .058], [.46, .086], [.60, .096], [.74, .092], [.86, .076], [.94, .056], [1, .022]],
  beak: { len: .055, r: .021 }, back: { at: .50, foot: .125, high: .094, lean: .085 }, hand: { at: .70, len: .155, wide: .060 }, fluke: { half: .125, deep: .085 },
};
const FINS: Record<string, Fin> = {
  dolphin: DOLPHIN,
  porpoise: { ...DOLPHIN, beak: { len: .012, r: .020 }, back: { at: .46, foot: .13, high: .058, lean: .030 }, hand: { at: .72, len: .12, wide: .052 },
    top: DOLPHIN.top.map(([t, v]) => [t, v * 1.12]), low: DOLPHIN.low.map(([t, v]) => [t, v * 1.12]), wide: DOLPHIN.wide.map(([t, v]) => [t, v * 1.12]) },
  // the fin of a cow; a bull's is twice as high
  orca: { ...DOLPHIN, beak: { len: .012, r: .030 }, back: { at: .53, foot: .13, high: .150, lean: .070 }, hand: { at: .74, len: .15, wide: .095 }, fluke: { half: .14, deep: .09 },
    top: DOLPHIN.top.map(([t, v]) => [t, v * 1.16]), low: DOLPHIN.low.map(([t, v]) => [t, v * 1.16]), wide: DOLPHIN.wide.map(([t, v]) => [t, v * 1.18]) },
};
export const swims = (form: string): boolean => form in FINS;

export function growFin(form: string, c: Dress, net: BirdNet): Body {
  const F = FINS[form], f = new Flesh(), top = line(F.top), low = line(F.low), wide = line(F.wide), long = 1 - F.beak.len;
  const across = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1)), X = (t: number) => -.5 + t * long;

  // the trunk, rings closest where the head rounds off and where the tail grows thin
  const spots = across(net.trunk[0]).map((q) => .5 - .5 * Math.cos(Math.PI * q)), T = spots.map((t): Slice => ({ x: X(t), y: 0, a: 0, w: wide(t), up: top(t), dn: -low(t) }));
  const end = (s: Slice, d: number): Slice => ({ ...s, x: s.x + d, w: .001, up: .001, dn: .001 });
  f.loft([end(T[0], -.004), ...T, end(T[T.length - 1], .006)], net.trunk[1], TRUNK, 1);
  // (what is a bird's neck keeps that name here: which piece a point belongs to is told once for all that are drawn together)
  for (const p of f.pts) { if (p.t > .55) p.part = NAPE; p.t = Math.min(1, Math.max(0, (p.p.x + .5) / long)); }

  // the beak: two lips, the lower one a little longer
  f.loft(across(net.bill[0]).map((t): Slice => ({ x: .5 - F.beak.len - .022 + (F.beak.len + .022) * t, y: -.006 - .004 * t, a: 0, w: F.beak.r * mix(1.15, .55, t ** 1.5) * (t > .99 ? .3 : 1), up: F.beak.r * mix(.9, .42, t) * (t > .99 ? .3 : 1), dn: F.beak.r * mix(1, .55, t) * (t > .99 ? .3 : 1) })), net.bill[1], NAPE, 1, 9);

  if (net.bead) for (const s of [-1, 1]) {
    const t = .925, r = .0065, z = s * wide(t) * .93;
    f.tube([-1, -.3, .5, 1].map((k) => new V(X(t), -.008, z + s * r * .5 * k)), (q) => r * Math.sqrt(Math.max(.001, 1 - (q * 2 - 1) ** 2)), 6, BEAD, s);
  }

  // flukes, lying flat: swept back to two points with a notch between
  f.sheet(net.fan[0], net.fan[1], (r, q) => {
    const k = q * 2 - 1, u = Math.abs(k), lead = -.5 + .030 - F.fluke.deep * .95 * u ** 1.35, chord = F.fluke.deep * (.95 * (1 - u) ** .55 + .06) * (u < .02 ? .72 : 1);
    return [lead - chord * r, .004 * (1 - u), k * F.fluke.half];
  }, FAN);
  for (const p of f.pts) if (p.part === FAN) p.n.set(0, 1, 0);

  const B = F.back, foot = new V(X(B.at), 0, 0), fin = (r: number, q: number, z: number): readonly [number, number, number] => {
    // r up from the back, q from the front edge to the rear: a sickle, its rear edge hollow
    const lead = foot.x + B.foot * .5 - (B.foot * .55 + B.lean) * r ** 1.25, chord = B.foot * ((1 - r) ** .80 * .94 + .05), x = lead - chord * q - B.lean * .30 * Math.sin(Math.PI * r) * -q;
    return [x, top((x + .5) / long) * (1 - r) * .90 + (top(B.at) + B.high) * r, z];
  };
  const [rows, seg] = net.arm;
  for (const s of [-1, 1]) {
    const part = s < 0 ? WINGL : WINGR, H = F.hand, hx = X(H.at), hy = low(H.at) * .52, hz = wide(H.at) * .84;
    f.loft(across(rows + 1).map((t): Slice => {
      // out, down and back from the shoulder, narrowing to a rounded point
      const w = H.wide * .5 * Math.sin(Math.PI * Math.min(.97, .30 + .68 * t)) ** .8;
      return { x: hx - H.len * (.62 * t + .20 * t * t), y: hy - H.len * .52 * t, z: s * (hz + H.len * .50 * t), a: Math.PI / 2 + .55, w: .0085 * (1 - t * .7), up: w, dn: w };
    }), seg, part, 1, s);
    // the first two feathers a side make the back fin's two faces; the rest are folded away inside it
    for (let i = 0; i < net.quills; i++) {
      const from = f.pts.length, half = i < 2;
      f.sheet(net.rows, 1, (r, q) => (half ? fin(r, (i + q) / 2, s * .010 * (1 - r) * (i + q > 0 && i + q < 2 ? 1 : 0)) : [foot.x, 0, 0]), part, s);
      for (let k = from; k < f.pts.length; k++) { const p = f.pts[k]; p.side = 2 + p.t; p.n.set(((i + p.v) / 2 - .5) * -.9, .12, s).normalize(); }
    }
  }
  for (const s of [-1, 1]) {
    f.tube(Array.from({ length: 6 }, () => new V(foot.x, 0, 0)), () => 0, net.shank, SHANK, s);
    for (let i = 0; i < net.toes; i++) f.sheet(1, 1, () => [foot.x, 0, 0], SHANK, s);
  }
  paint(f, c, form, { top, low });
  return { flesh: f, facts: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

function paint(f: Flesh, c: Dress, form: string, o: { top: (t: number) => number; low: (t: number) => number }): void {
  const back = c.back, belly = c.belly ?? back, side = c.breast ?? belly, dark: C3 = [.006, .006, .007], bull = form === 'orca';
  for (const p of f.pts) {
    let k: C3 = back;
    if (p.part === TRUNK || (p.part === NAPE && p.side !== 9)) {
      const t = p.t, v = (p.p.y - o.low(t)) / Math.max(.004, o.top(t) - o.low(t));
      if (bull) {
        // black, with a white chin and belly, a patch behind the eye and a grey saddle behind the fin
        k = tone(back, belly, Math.max(ease(.20, .14, v) * ease(.22, .30, t), ease(.42, .34, v) * ease(.88, .94, t), ease(.045, .030, Math.abs(t - .36)) * ease(.55, .45, v) * ease(.1, .2, v)));
        k = tone(k, c.mask ?? belly, ease(1, .6, ((t - .875) / .052) ** 2 + ((v - .60) / .13) ** 2));
        k = tone(k, [.13, .13, .14], ease(1, .5, ((t - .40) / .07) ** 2 + ((v - 1) / .30) ** 2));
      } else {
        // a cape that dips under the fin, grey flanks, a pale belly
        const dip = .62 - .16 * Math.exp(-(((t - .52) / .16) ** 2));
        k = tone(belly, side, ease(.20, .36, v));
        k = tone(k, back, ease(dip - .10, dip + .10, v));
        k = tone(k, back, ease(.16, .04, t));
      }
    } else if (p.part === NAPE) k = tone(back, belly, p.v < 0 ? .55 : 0); else if (p.part === BEAD) k = dark; else k = c.wing ?? back;
    p.colour = k; p.occ = 1; p.mark = p.part === BEAD ? -2 : -5; // -5: wet skin
  }
}
