// What carries the wires in each country, and how the wires hang on it.
import { both, type Kit, type Prop } from './props';
import type { Side } from './roadside-look';

const GALV = 0x8d9296, WOOD = 0x54483b, CEMENT = 0xa7a398;
export type Can = 0 | 1 | 3;
/** a side of the arm, a height, how thick, and how slack: metres of sag for each metre squared of span */
export type Line = [side: number, height: number, r: number, slack: number];
/** Heavy cable bundled at first-floor height: south-east Asia, Latin America, the cities of India. */
const SWAGS = new Set('TH VN KH LA MM PH ID IN BD NP PK LK MX GT HN SV NI DO EC PE CO VE BO BR PY HT NG GH KE'.split(' '));
/** wires run to the houses from one pole like the ribs of an umbrella, and hardly along the street */
export const UMBRELLA = new Set('GB IE IM JE GG'.split(' '));

export interface PoleLook { material: string; h: number; arms: number; /** paint at the foot */ foot: string; stobie: boolean; octagon: boolean; swags: boolean }
export function poleLook(s: Side): PoleLook {
  const { material, height, arms, notes } = s.poles, foot = s.cc === 'JP' ? 'sleeve' : s.cc === 'KR' ? 'slant' : s.cc === 'TW' ? 'slant low' : s.cc === 'ID' ? 'red/white' : /whitewash/.test(notes) ? 'white' : /banded black and white/.test(notes) ? 'black/white' : '';
  return { material, h: Math.max(7.5, Math.min(12, height)), arms, foot, stobie: /Stobie/.test(notes), octagon: /eight-sided/.test(notes) && material.startsWith('concrete'), swags: SWAGS.has(s.cc) };
}

const insulator = (k: Kit, x: number, y: number, z: number, near: boolean, pale: boolean): void => {
  k.paint(pale ? 0xc9c7bd : 0x5f4a3c, 0.3);
  if (near) k.turned([[0.022, y - 0.02], [0.05, y + 0.02], [0.026, y + 0.045], [0.052, y + 0.07], [0.026, y + 0.1], [0.036, y + 0.13], [0, y + 0.16]], x, z, 8);
  else k.box(0.05, 0.14, 0.05, x, y + 0.06, z);
};

/** Its arms lie across the line, so along z; its broad face looks up and down the line. */
export const pole = (s: Side, can: Can): Prop => {
  const p = poleLook(s), { h, material } = p, wood = material === 'wood', steel = material.startsWith('steel'), seg = p.octagon ? 8 : 12;
  return both((k, near) => {
    const n = near ? seg : 5, r0 = wood ? 0.155 : steel ? 0.12 : material === 'concrete_round' ? (p.octagon ? 0.17 : 0.18) : 0.15, r1 = r0 * (wood ? 0.68 : 0.58);
    const at = (y: number): number => (steel ? r0 * (y < h * 0.45 ? 1 : y < h * 0.76 ? 0.8 : 0.6) : r0 + ((r1 - r0) * y) / h); // steel comes in three lengths, each let into the one below
    if (p.stobie) { // two steel channels with a slab of concrete between, narrow along the line
      k.paint(0xb3aea2, 0.9).taper(0.13, 0.42, 0.13, 0.2, 0, h).paint(0x8b8f8e, 0.6, 0.4);
      for (const z of [-1, 1]) k.leg(0.17, 0.045, h, 0.215 * z, 0.105 * z);
    } else if (material === 'steel_lattice') {
      const w = (y: number): number => 0.2 - (0.1 * y) / h;
      k.paint(GALV, 0.5, 0.6);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.bar([[x * w(0), 0, z * w(0)], [x * w(h / 2), h / 2, z * w(h / 2)], [x * w(h), h, z * w(h)]], 0.024, 0.02, near ? 4 : 3);
      const m = near ? 14 : 5;
      for (let i = 0; i < m; i++) for (let f = 0; f < 4; f++) {
        const y0 = (i * h) / m, y1 = ((i + 1) * h) / m, u = i % 2 ? 1 : -1, a = w(y0), b = w(y1);
        if (f < 2) k.bar([[-u * a, y0, f ? a : -a], [u * b, y1, f ? b : -b]], 0.011, 0.011, 3); else k.bar([[f > 2 ? a : -a, y0, -u * a], [f > 2 ? b : -b, y1, u * b]], 0.011, 0.011, 3);
      }
    } else if (material === 'concrete_holed' && near) { // a ladder: two legs and what joins them
      k.paint(CEMENT, 0.92);
      for (const z of [-1, 1]) k.leg(0.16, 0.075, h, 0.155 * z, 0.075 * z);
      const m = Math.round(h / 0.62);
      for (let i = 0; i <= m; i++) { const y = (i / m) * (h - 0.24) + 0.12; k.box(0.12, 0.17, 0.31 - (0.16 * y) / h, 0, y, 0); }
      k.box(0.14, 1.5, 0.22, 0, h - 0.75, 0);
    } else if (material === 'concrete_square' || material === 'concrete_holed') {
      k.paint(CEMENT, 0.92).taper(0.2, 0.3, 0.13, 0.17, 0, h);
      if (near) { // blind steps let into the broad faces, or a channel all the way up
        const tee = s.cc === 'BR' || s.cc === 'PY' || s.cc === 'UY', step = tee ? 0.5 : 0.62;
        for (let y = 0.55; y < h - 1.4; y += step) { const w = 0.1 - (0.035 * y) / h, d = 0.17 - (0.07 * y) / h, x = 0.1 - (0.035 * y) / h; if (tee && y > h * 0.62) k.paint(0x3c3a35, 0.95).tile(0.026, 0.026, x + 0.0013, y, 0, Math.PI / 2).tile(0.026, 0.026, -x - 0.0013, y, 0, -Math.PI / 2); else k.paint(0x77736a, 0.95).tile(d, step * 0.6, x + 0.0016, y, 0, Math.PI / 2).tile(d, step * 0.6, -x - 0.0016, y, 0, -Math.PI / 2).paint(0x8f8b80, 0.95).box(w * 0.2, 0.03, d, x, y - step * 0.3, 0).box(w * 0.2, 0.03, d, -x, y - step * 0.3, 0); }
      }
    } else if (steel) {
      k.paint(s.cc === 'ID' ? 0x3f4448 : 0x7b8185, 0.5, 0.5);
      for (const [a, b, r] of [[0, 0.45, 1], [0.45, 0.76, 0.8], [0.76, 1, 0.6]]) k.bar([[0, h * a, 0], [0, h * b + 0.02, 0]], r0 * r, r0 * r, n);
    } else {
      k.paint(wood ? WOOD : CEMENT, 0.92).bar([[0, 0, 0], [0, h / 2, 0], [0, h, 0]], r0, r1, n);
      if (near && wood) { // cracks along the grain, a number, a ground wire in its strip
        k.paint(0x2f2821, 0.95); for (let i = 0; i < 9; i++) { const a = i * 2.4, y = 0.9 + ((i * 1.37) % 1) * 3.6; k.tile(0.006, 0.9 + (i % 3) * 0.5, Math.sin(a) * (at(y) + 0.0015), y, Math.cos(a) * (at(y) + 0.0015), a); }
        k.paint(0x8a7d6b, 0.9).box(0.03, 2.4, 0.014, 0.0, 1.25, at(1.2) + 0.004).paint(0xb9bcb8, 0.4, 0.6).tile(0.05, 0.09, Math.sin(0.7) * (at(1.8) + 0.004), 1.8, Math.cos(0.7) * (at(1.8) + 0.004), 0.7).paint(0xd8b51d, 0.5).tile(0.035, 0.05, Math.sin(0.7) * (at(1.6) + 0.004), 1.62, Math.cos(0.7) * (at(1.6) + 0.004), 0.7);
        k.paint(WOOD, 0.92).turned([[r1, h - 0.01], [0, h + 0.03]], 0, 0, seg);
      }
      if (near && material === 'concrete_round' && !p.octagon) { // bolts to climb by, from above a child's reach
        k.paint(0x6f7476, 0.5, 0.6); for (let y = 2.2, i = 0; y < h - 1.2; y += 0.45, i++) { const a = i % 2 ? 0.6 : 0.6 + Math.PI, r = at(y); k.bar([[Math.cos(a) * r * 0.9, y, Math.sin(a) * r * 0.9], [Math.cos(a) * (r + 0.13), y, Math.sin(a) * (r + 0.13)]], 0.009, 0.009, 5); }
        for (const y of [2.6, 5.2, 6.1]) k.paint(0x8f9497, 0.4, 0.7).turned([[at(y) + 0.003, y - 0.025], [at(y) + 0.003, y + 0.025]], 0, 0, seg);
      }
    }
    foot(k, p, near, at);
    // the arms, their braces and what the wires sit on
    const zs = armSpots(p);
    for (let a = 0; a < p.arms; a++) {
      const y = h - 0.35 - a * (s.cc === 'JP' || s.cc === 'KR' ? 0.95 : 0.8), long = zs[zs.length - 1] * 2 + 0.2;
      if (wood) k.paint(0x4c4136, 0.9).box(0.09, 0.115, long, r1 + 0.05, y, 0); else k.paint(material.startsWith('concrete') && (s.cc === 'BR' || s.cc === 'MX' || s.cc === 'AR') ? CEMENT : GALV, 0.6, 0.3).box(0.075, 0.075, long, r1 + 0.04, y, 0);
      if (near) { k.paint(GALV, 0.5, 0.6); for (const z of [-1, 1]) k.bar([[r1 + 0.09, y - 0.02, z * long * 0.32], [r1 + 0.03, y - 0.62, z * 0.03]], 0.014, 0.014, 4); }
      for (const z of a ? [zs[0], zs[zs.length - 1]].flatMap((q) => (q ? [q, -q] : [0])) : zs.length > 2 ? zs.flatMap((q) => [q, -q]) : [-zs[1], zs[0], zs[1]]) if (near || Math.abs(z) > 0.7) insulator(k, r1 + 0.05, y + 0.06, z, near, s.cc !== 'US' && s.cc !== 'CA');
    }
    if (near && p.arms === 0) for (const y of [h - 0.25, h - 0.5]) k.paint(0x6b6f70, 0.5, 0.5).box(0.05, 0.05, at(y) * 2 + 0.14, 0, y, 0);
    if (near) { k.paint(0x22262a, 0.6).box(0.15, 0.26, 0.09, 0.02, 5.7, -at(5.7) - 0.05); if (p.swags) k.box(0.2, 0.34, 0.14, 0, 5.1, at(5.1) + 0.08).box(0.13, 0.2, 0.09, 0.07, 4.5, at(4.5) + 0.05); }
    // transformers: one can on the road's side, or three round the pole
    const y = h - 2.2 - Math.max(0, p.arms - 1) * 0.5, m = near ? 16 : 7;
    for (let i = 0; i < can; i++) {
      const a = can === 1 ? Math.PI : Math.PI / 2 + (i - 1) * 1.25, x = Math.cos(a) * (at(y) + 0.27), z = Math.sin(a) * (at(y) + 0.27), R = can === 1 ? 0.235 : 0.21, t = 0.42;
      k.paint(s.cc === 'JP' ? 0xb9bcb6 : 0x8b9296, 0.5, 0.3).turned([[0, y - t], [R * 0.95, y - t], [R, y - t + 0.04], [R, y + t - 0.06], [R * 1.05, y + t - 0.05], [R * 1.05, y + t], [R * 0.5, y + t + 0.05], [0, y + t + 0.06]], x, z, m);
      if (near) { k.paint(0x6d4a38, 0.3).turned([[0.03, y + t], [0.05, y + t + 0.05], [0.028, y + t + 0.08], [0.05, y + t + 0.12], [0.025, y + t + 0.2], [0, y + t + 0.22]], x, z, 8); k.paint(GALV, 0.5, 0.5).box(0.1, 0.05, 0.1, x * 0.6, y + 0.25, z * 0.6).box(0.1, 0.05, 0.1, x * 0.6, y - 0.25, z * 0.6); for (let j = 0; j < 8; j++) { const b = a + (j - 3.5) * 0.24; k.paint(0x7f868a, 0.5, 0.3).box(0.012, 0.6, 0.05, x + Math.cos(b) * (R + 0.02), y - 0.02, z + Math.sin(b) * (R + 0.02), 0, -b + Math.PI / 2); } }
    }
  }, 40, 380, h / 2, h / 2 + 0.4);
};
/** how far out along an arm the wires sit */
const armSpots = (p: PoleLook): number[] => (p.arms === 0 ? [0] : p.material === 'wood' ? [0.42, 1.08] : [0.35, 0.8]);

function foot(k: Kit, p: PoleLook, near: boolean, at: (y: number) => number): void {
  const n = near ? 18 : 6, sq = p.material.startsWith('concrete_s') || p.material === 'concrete_holed', wrap = (y0: number, y1: number, hex: number): void => { k.paint(hex, 0.55); if (sq) k.taper(0.21, 0.31, 0.205, 0.305, y0, y1); else k.bar([[0, y0, 0], [0, y1, 0]], at(y0) + 0.004, at(y1) + 0.004, n); };
  if (p.foot === 'white') wrap(0.002, 1.1, 0xcfcdc4);
  if (p.foot.includes('/')) { const [a, b] = p.foot === 'red/white' ? [0xa8201e, 0xd8d7d0] : [0x17181a, 0xd8d7d0]; for (let i = 0; i < 5; i++) wrap(0.002 + i * 0.3, 0.3 + i * 0.3, i % 2 ? b : a); }
  if (!/sleeve|slant/.test(p.foot)) return;
  // slanting stripes, black on yellow: right down to the ground, or stopping short of it
  const y0 = p.foot === 'slant low' ? 0.02 : p.foot === 'slant' ? 0.45 : 0.55, y1 = p.foot === 'sleeve' ? 1.75 : 2.0;
  wrap(y0, y1, 0xd9ab14);
  if (!near) { for (let y = y0 + 0.1; y < y1 - 0.1; y += 0.3) wrap(y, y + 0.13, 0x17181a); return; }
  k.paint(0x17181a, 0.55);
  k.spiral((y) => at(y) + 0.0055, y0, y1, 0.115, 0.27);
}

/** Its wires, from the top down. */
export function strings(s: Side): Line[] {
  const p = poleLook(s), { h } = p, top = h - 0.35 + 0.2, zs = armSpots(p), out: Line[] = [], bare = p.material === 'wood' ? 0.0065 : 0.006;
  if (p.arms) out.push([-zs[1], top, bare, 0.00045], [zs[0], top, bare, 0.00045], [zs[1], top, bare, 0.00045]);
  if (p.arms > 1) out.push([-zs[1], top - 0.9, bare, 0.0005], [zs[1], top - 0.9, bare, 0.0005]);
  if (s.american) out.push([0.14, h - 3.1, 0.011, 0.0006], [-0.14, h - 4.6, 0.013, 0.0007], [0.15, h - 5.0, 0.026, 0.0006], [-0.15, h - 5.35, 0.019, 0.0008]);
  else if (s.cc === 'JP' || s.cc === 'KR' || s.cc === 'TW') { out.push([0.25, h - 2.6, 0.012, 0.0006], [-0.25, h - 2.75, 0.012, 0.0007], [0.2, h - 3.1, 0.014, 0.0007]); for (let i = 0; i < 5; i++) out.push([(i % 2 ? -1 : 1) * 0.21, 6.5 - i * 0.24, [0.013, 0.022, 0.03, 0.016, 0.024][i], 0.0006 + i * 0.0002]); }
  else if (p.swags) { out.push([0.16, h - 2.0, 0.02, 0.0009]); /* many thin ones, each let down as far as it liked, and two bundles of them */ for (let i = 0; i < 14; i++) out.push([[0.2, -0.17, 0.24, -0.2, 0.18, 0.25, -0.16][i % 7] * (1 - i * 0.012), 6.2 - i * 0.075, [0.006, 0.019, 0.005, 0.009, 0.005, 0.007, 0.006, 0.022, 0.005, 0.008, 0.006, 0.005, 0.01, 0.005][i], 0.001 + [0, 6, 2, 9, 4, 14, 7, 5, 11, 1, 18, 8, 3, 21][i] * 0.0001]); }
  else if (p.arms) out.push([0.15, h - 1.9, 0.019, 0.0009], [-0.15, h - 3.0, 0.014, 0.0009]);
  else if (!UMBRELLA.has(s.cc)) out.push([0.1, h - 0.25, 0.012, 0.0008], [-0.1, h - 0.5, 0.009, 0.0008]);
  return out;
}
/** how high the line to a house leaves the pole */
export const leaves = (s: Side): number => { const h = poleLook(s).h; return UMBRELLA.has(s.cc) ? h - 0.35 : s.american ? h - 3.1 : Math.min(h - 1.9, 7.6); };
