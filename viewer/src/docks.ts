// Shared bicycles: the stations the map has (photocopy/docks.py), set out as such cities do. One mapped in the parking lane takes
// the place of the cars there, wheels to the traffic and saddles to the pavement; one on the pavement stands along its kerb.
import * as THREE from 'three/webgpu';
import { attribute, float, length, mix, smoothstep, texture, uv, varying, vec2, vec3 } from 'three/tsl';
import { solid } from './casters';
import type { WorldDoc } from './load';
import type { Slot } from './parking';
import { GLOW, both, type Kit, type Prop, type V3 } from './props';
import { along, hash, nearestOn, type Road, type Roads } from './roads';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** What the map says of one: whose, how many docks, how long it is and which way it lies. */
export interface Hired { name: string; n?: number; lies?: [number, number] }
/** From dock to dock, and the room for the post with the map. */
export const PITCH = 0.76, POST = 1.4;

/** What each city's are painted, from the year they came. No name is ever written on them. */
const PAINT: [RegExp, number, number][] = [
  [/citi ?bike/i, 0x0b3780, 2013], [/bay wheels|gobike/i, 0x24282d, 2013], [/divvy/i, 0x4fb0d9, 2013], [/capital bike/i, 0xc3151f, 2010], [/blue ?bikes|hubway/i, 0x0b5cad, 2011],
  [/metro bike/i, 0x1b1d1f, 2016], [/indego/i, 0x0f6fc0, 2015], [/biketown/i, 0xe9641c, 2016], [/bixi/i, 0x34393d, 2009], [/bike share toronto/i, 0x1c1e20, 2011],
  [/v[eé]lib/i, 0x79b233, 2007], [/v[eé]lo'?v/i, 0xbb1e28, 2005], [/santander|barclays|london cycle/i, 0xc8101c, 2010], [/^bicing/i, 0xcf2027, 2007], [/bicimad/i, 0xe9ebea, 2014],
  [/villo/i, 0xe9bd0c, 2009], [/dublin ?bikes/i, 0x1f4279, 2009], [/ecobici/i, 0xc4202a, 2010], [/you ?bike/i, 0xef9c12, 2009], [/ita[uú]|tembici/i, 0xe9641c, 2012],
  [/bike ?mi\b/i, 0xe6b90f, 2008], [/stadtrad/i, 0xb5161c, 2009], [/oslo bysykkel/i, 0x1450a0, 2002], [/helsinki|city ?bikes/i, 0xeec011, 2016], [/valenbisi|sevici/i, 0xc3202a, 2007],
];
const OTHERS = [0x1c1e20, 0x2f6b4a, 0x1f4f8d, 0xb3262a, 0xd9dbd8, 0xd98a1c];
export function paintOf(name: string): { hue: number; since: number } {
  const p = PAINT.find(([k]) => k.test(name));
  return p ? { hue: p[1], since: p[2] } : { hue: OTHERS[Math.floor(hash([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7), 480) * OTHERS.length)], since: 2008 };
}

/** A station beside a road: from where to where along it, on which side, and whether it stands in the parking lane. */
export interface Station { x: number; /** the ground at its spot, as the survey has it */ y: number; z: number; n: number; hue: number; id: number; lies: number | null; by: { road: Road; side: 1 | -1; from: number; to: number; lane: boolean } | null }

/** Where they stand, and which parked cars give way to them. */
export function stations(doc: WorldDoc, roads: Roads, slots: Slot[]): { list: Station[]; gone: Set<Slot> } {
  const list: Station[] = [], gone = new Set<Slot>(), year = +doc.time.utc.slice(0, 4);
  doc.things.forEach(([k, x, y, z, how], id) => {
    if (k !== 'docks') return;
    const told = how as unknown as Hired, { hue, since } = paintOf(told.name);
    if (year < since) return;
    let n = told.n ?? (told.lies ? Math.max(5, Math.round((told.lies[0] - POST) / PITCH)) : 19);
    const at: Station = { x, y, z, n, hue, id, lies: told.lies?.[1] ?? null, by: null }, b = roads.beside(x, z, 14);
    list.push(at);
    if (b?.road.deck && at.lies === null) { // beside a bridge's ramp, on the street under it: along the ramp, with the wheels to its wall
      const p = along(b.road.line, b.s, { x: 0, z: 0, dx: 0, dz: 0 }), off = (x - p.x) * p.dz - (z - p.z) * p.dx, w = off > 0 ? -1 : 1; // (the row's front looks along (sin yaw, cos yaw))
      at.lies = Math.atan2(w * p.dz, -w * p.dx) + Math.PI / 2;
    }
    if (!b || b.d > b.road.w / 2 + 6 || b.road.deck) return;
    const { road, side } = b, long = n * PITCH + POST;
    // runs of the parking lane, end to end, where nothing else keeps the kerb
    const kept = slots.filter((s) => s.road === road && s.how === 'park' && (s.side ? 1 : -1) === side && !gone.has(s)).map((s) => ({ slot: s, m: nearestOn(road.line, s.x, s.z).s })).sort((p, q) => p.m - q.m);
    const runs: { from: number; to: number }[] = [];
    for (const { slot, m } of kept) { const a = m - slot.len / 2 - 0.3, e = m + slot.len / 2 + 0.3, l = runs[runs.length - 1]; if (l && a - l.to < 1.6) l.to = e; else runs.push({ from: a, to: e }); }
    const fit = (r: { from: number; to: number }): { from: number; to: number; cost: number } => { const L = Math.min(long, r.to - r.from), from = Math.max(r.from, Math.min(r.to - L, b.s - L / 2)); return { from, to: from + L, cost: Math.abs(from + L / 2 - b.s) + (long - L) * 1.2 }; };
    const best = runs.map(fit).sort((p, q) => p.cost - q.cost)[0];
    // it is mapped to a metre or two: over the kerb by more than that, and it is on the pavement; a pavement with no room for it sends it down
    const lane = b.d < road.w / 2 + 0.5 || road.walls - road.w / 2 < 3.4;
    if (lane && best && best.cost < 26 && best.to - best.from > 5 * PITCH + POST) {
      n = at.n = Math.min(n, Math.floor((best.to - best.from - POST) / PITCH + 0.01));
      at.by = { road, side, from: best.from, to: best.from + n * PITCH + POST, lane: true };
      for (const { slot, m } of kept) if (m + slot.len / 2 > at.by.from - 0.4 && m - slot.len / 2 < at.by.to + 0.4) gone.add(slot);
    } else at.by = { road, side, from: b.s - long / 2, to: b.s + long / 2, lane: false };
  });
  return { list, gone };
}

const STEEL = 0x74787a, DARK = 0x2f3337;
/** The board, in the post's own metres. */
const BOARD = { x: 0.22, y: 1.3, w: 0.8, h: 1.12 };
/** One dock on its length of plate. The road is at +z; the wheel comes in from the other side. */
export const dock = (): Prop => both((k, near) => {
  k.paint(STEEL, 0.55, 0.6).box(PITCH + 0.004, 0.035, 0.56, 0, 0.018, 0);
  k.paint(DARK, 0.42, 0.25);
  if (!near) { k.taper(0.24, 0.3, 0.2, 0.17, 0.03, 0.82, 0, 0.05); return; }
  k.loft([[0.03, 0.06, 0.125, 0.17], [0.2, 0.055, 0.115, 0.15], [0.5, 0.03, 0.105, 0.12], [0.72, 0, 0.115, 0.115], [0.82, -0.04, 0.12, 0.1], [0.865, -0.08, 0.1, 0.06]], 12, 3.4);
  k.paint(0x050607, 0.7).box(0.05, 0.3, 0.05, 0, 0.62, -0.105); // the mouth
  k.paint(0xb9bdbf, 0.35, 0.5).box(0.2, 0.02, 0.012, 0, 0.42, -0.106).paint(0xdfe2e2, 0.5).box(0.13, 0.09, 0.006, 0, 0.845, 0.028, -0.72);
  k.paint(0x4c5052, 0.6, 0.5); for (const x of [-0.3, 0.3]) for (const z of [-0.2, 0.2]) k.box(0.05, 0.012, 0.05, x, 0.04, z);
}, 24, 130, 0.45, 0.6);

const wheels = (k: Kit, near: boolean): void => {
  k.paint(0x0e0f10, 0.85);
  for (const z of [-0.53, 0.53]) k.ring(0.318, 0.026, 0, 0.344, z, near ? 22 : 9, Math.PI * 2, Math.PI / 2, near ? 6 : 3);
  if (!near) return;
  k.paint(0xa3a8aa, 0.35, 0.7);
  for (const z of [-0.53, 0.53]) { k.bar([[-0.05, 0.344, z], [0.05, 0.344, z]], 0.032, 0.032, 7); for (let i = 0; i < 7; i++) k.box(0.003, 0.62, 0.003, i % 2 ? 0.012 : -0.012, 0.344, z, (i / 7) * Math.PI); }
};
/** A heavy one that anybody can step through, along z: mudguards, skirt, basket and a wide saddle. The frame takes the instance's colour. */
export const hire = (): Prop => both((k, near) => {
  wheels(k, near);
  const s = near ? 7 : 3, B: V3 = [0, 0.3, -0.06], H: V3 = [0, 0.74, 0.37], R: V3 = [0, 0.344, -0.53], F: V3 = [0, 0.344, 0.53], T: V3 = [0, 0.66, -0.19];
  k.paint(0xffffff, 0.32, 0.12, GLOW.tint);
  // the one great beam, down from the head and back to the cranks
  k.bar(near ? [H, [0, 0.6, 0.3], [0, 0.43, 0.17], [0, 0.33, 0.04], B] : [H, [0, 0.42, 0.16], B], 0.036, 0.042, s).bar([B, T], 0.028, 0.026, s).bar([T, R], 0.014, 0.014, s).bar([B, R], 0.018, 0.018, s).bar([[0, 0.86, 0.33], H, F], 0.026, 0.018, s);
  // mudguards: the back one goes far down
  const guard = (z: number, from: number, to: number, n: number): void => { for (let i = 0; i < n; i++) { const a = from + ((i + 0.5) / n) * (to - from); k.box(0.066, 0.008, (Math.abs(to - from) / n) * 0.375, 0, 0.344 + Math.cos(a) * 0.362, z + Math.sin(a) * 0.362, a); } };
  guard(-0.53, -1.95, 0.75, near ? 9 : 4); guard(0.53, -0.8, 1.15, near ? 7 : 3);
  // and a skirt over the wheel, that keeps coats out of the spokes
  for (const x of [-0.036, 0.036]) k.taper(0.004, 0.5, 0.004, 0.24, 0.36, 0.69, x, -0.51);
  k.paint(0x131416, 0.65).bar([T, [0, 0.9, -0.265]], 0.015, 0.015, near ? 6 : 3).loft([[0.925, -0.4, 0.09, 0.035], [0.935, -0.3, 0.095, 0.04], [0.93, -0.2, 0.05, 0.035], [0.92, -0.11, 0.022, 0.025]], near ? 9 : 5);
  k.bar(near ? [[-0.3, 1.03, 0.13], [-0.2, 1.05, 0.25], [-0.06, 1.0, 0.33], [0.06, 1.0, 0.33], [0.2, 1.05, 0.25], [0.3, 1.03, 0.13]] : [[-0.3, 1.03, 0.13], [0, 1.03, 0.32], [0.3, 1.03, 0.13]], 0.016, 0.016, near ? 6 : 3).bar([[0, 0.84, 0.335], [0, 1.0, 0.32]], 0.02, 0.02, near ? 6 : 3);
  // the carrier before the bars
  k.paint(0x2b2e31, 0.5, 0.3);
  if (near) { k.box(0.3, 0.02, 0.22, 0, 0.8, 0.5).box(0.32, 0.17, 0.014, 0, 0.88, 0.41); for (const x of [-0.155, 0.155]) k.bar([[x, 0.8, 0.6], [x, 0.89, 0.6], [x, 0.95, 0.42]], 0.008, 0.008, 4); k.bar([[-0.155, 0.89, 0.6], [0.155, 0.89, 0.6]], 0.008, 0.008, 4); }
  else k.box(0.31, 0.13, 0.2, 0, 0.86, 0.5);
  if (!near) return;
  k.paint(0x17181a, 0.6).box(0.03, 0.1, 0.42, 0.055, 0.31, -0.27, 0.05); // over the chain
  k.bar([[0.09, 0.3, -0.06], [0.1, 0.17, 0.05]], 0.011, 0.011, 4).bar([[-0.09, 0.3, -0.06], [-0.1, 0.43, -0.17]], 0.011, 0.011, 4).box(0.1, 0.022, 0.07, 0.15, 0.165, 0.055).box(0.1, 0.022, 0.07, -0.15, 0.435, -0.175);
  k.paint(0xf1f3ee, 0.2).box(0.05, 0.035, 0.03, 0, 0.8, 0.625).paint(0xa3141a, 0.25).box(0.05, 0.045, 0.02, 0, 0.62, -0.79, -0.6);
}, 24, 130, 0.5, 1);

/** Its post: a sun panel over a screen to pay at, and a tall board for the map (`boards`). The boards look along x. */
export const kiosk = (): Prop => both((k, near) => {
  k.paint(STEEL, 0.55, 0.6).box(POST, 0.035, 0.56, 0, 0.018, 0);
  k.paint(DARK, 0.4, 0.3).box(0.3, 1.45, 0.34, -0.42, 0.76, 0).box(0.09, 3.1, 0.09, -0.42, 1.6, 0).box(BOARD.w + 0.1, 0.07, 0.1, BOARD.x, BOARD.y - BOARD.h / 2 - 0.035, 0).box(BOARD.w + 0.1, 0.05, 0.1, BOARD.x, BOARD.y + BOARD.h / 2 + 0.225, 0);
  for (const s of [-1, 1]) k.box(0.05, BOARD.y + BOARD.h / 2 + 0.25, 0.1, BOARD.x + s * (BOARD.w / 2 + 0.025), (BOARD.y + BOARD.h / 2 + 0.25) / 2, 0);
  k.paint(0x9aa0a2, 0.6).box(BOARD.w, BOARD.h + 0.2, 0.05, BOARD.x, BOARD.y + 0.1, 0);
  k.paint(0xffffff, 0.35, 0, GLOW.tint).box(BOARD.w, 0.2, 0.066, BOARD.x, BOARD.y + BOARD.h / 2 + 0.1, 0);
  k.paint(0x10203a, 0.12, 0.3).box(0.62, 0.03, 0.86, -0.42, 3.16, 0, 0.35).paint(0xb9bdbf, 0.4, 0.6).box(0.65, 0.02, 0.89, -0.42, 3.145, 0, 0.35);
  if (near) for (const s of [-1, 1]) k.paint(0x0b1420, 0.08).box(0.2, 0.15, 0.01, -0.42, 1.28, s * 0.172).paint(0x3a3f43, 0.5).box(0.12, 0.09, 0.012, -0.42, 1.07, s * 0.172).paint(0xffffff, 0.35, 0, GLOW.tint).box(0.302, 0.12, 0.342, -0.42, 0.62, 0);
}, 40, 170, 1.5, 1.8);

/** A white post of rubber where the lane begins, that gives way when it is driven over. */
export const wand = (): Prop => both((k, near) => {
  k.paint(0x1a1b1c, 0.8).turned([[0.1, 0], [0.1, 0.03], [0.05, 0.05]], 0, 0, near ? 10 : 5).paint(0xe6e6e1, 0.55).turned([[0.036, 0.03], [0.036, 0.9], [0, 0.915]], 0, 0, near ? 10 : 5);
  k.paint(0xf6f6f2, 0.25, 0.2).turned([[0.038, 0.68], [0.038, 0.75]], 0, 0, near ? 10 : 5).turned([[0.038, 0.79], [0.038, 0.86]], 0, 0, near ? 10 : 5);
}, 30, 140, 0.45, 0.5);

export interface Post { x: number; y: number; z: number; yaw: number }
/** metres of the town across a board, and the whole sheet it is cut from */
const ACROSS = 400, SHEET = 2048, LETTER = 7.5;
const WIDE: Record<string, number> = { motorway: 13, trunk: 13, primary: 12, secondary: 10.5, tertiary: 10 };

/** The maps on the boards: this very town, drawn when somebody first comes near enough to look. */
export class Maps {
  readonly mesh: THREE.Mesh;
  private readonly tex: THREE.CanvasTexture;
  private readonly cv = new OffscreenCanvas(4, 4);
  private drawn = false;

  constructor(private readonly doc: WorldDoc, private readonly posts: Post[], private readonly solidAt: (x: number, z: number) => boolean) {
    const p: number[] = [], n: number[] = [], t: number[] = [], own: number[] = [], ix: number[] = [], ring = doc.rings[0], tall = (ACROSS * BOARD.h) / BOARD.w;
    for (const q of posts) for (const s of [1, -1]) {
      // near the edge of what is known the board shows more of the other side, and the spot stands off its middle
      const c = Math.cos(q.yaw), e = Math.sin(q.yaw), b = p.length / 3, held = (v: number, mid: number, wide: number): number => Math.max(mid - ring.half + wide / 2, Math.min(mid + ring.half - wide / 2, v)), mx = held(q.x, ring.cx, ACROSS), mz = held(q.z, ring.cz, tall);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = BOARD.x + (u * s * BOARD.w) / 2, z = s * 0.027;
        p.push(q.x + x * c + z * e, q.y + BOARD.y + (v * BOARD.h) / 2, q.z + z * c - x * e); n.push(s * e, 0, s * c);
        t.push((mx + (u * ACROSS) / 2 - ring.cx) / (2 * ring.half) + 0.5, 0.5 - (mz - (v * tall) / 2 - ring.cz) / (2 * ring.half)); own.push(mx - q.x + (u * ACROSS) / 2, q.z - mz + (v * tall) / 2);
      }
      ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setAttribute('off', new THREE.Float32BufferAttribute(own, 2)); g.setIndex(ix);
    this.tex = new THREE.CanvasTexture(this.cv as unknown as HTMLCanvasElement);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    const m = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.18 }));
    const off = varying(attribute('off', 'vec2')) as N, r = length(off) as N, foot = length(vec2(off.x.dFdx(), off.x.dFdy())).max(0.4) as N;
    // where one is: a red spot in a white ring, and how far five minutes on foot are
    const spot = smoothstep(foot, 0, r.sub(11)), dot = smoothstep(foot, 0, r.sub(8)), walk = smoothstep(foot.add(0.8), 0, r.sub(180).abs());
    m.colorNode = mix(mix(mix((texture(this.tex, uv()) as N).rgb, vec3(0.1, 0.16, 0.3), walk.mul(0.55)), vec3(0.9), spot), vec3(0.72, 0.03, 0.03), dot).mul(float(0.86));
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'station maps'; this.mesh.receiveShadow = true; this.mesh.visible = false; this.mesh.frustumCulled = false;
  }

  near(e: THREE.Vector3): void {
    const close = this.posts.some((q) => Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) < 90);
    if (close && !this.drawn) { this.drawn = true; this.draw(); this.tex.dispose(); this.tex.needsUpdate = true; }
    this.mesh.visible = close;
  }

  private draw(): void {
    const ring = this.doc.rings[0], k = SHEET / (2 * ring.half), half = SHEET / 2, cv = this.cv;
    cv.width = cv.height = SHEET;
    const g = cv.getContext('2d')!, low = new OffscreenCanvas(half, half), l = low.getContext('2d')!, px = l.createImageData(half, half);
    for (let j = 0, i = 0; j < half; j++) for (let a = 0; a < half; a++, i += 4) {
      const on = this.solidAt(ring.cx + ((a + 0.5) / half - 0.5) * 2 * ring.half, ring.cz + ((j + 0.5) / half - 0.5) * 2 * ring.half);
      px.data[i] = on ? 214 : 236; px.data[i + 1] = on ? 209 : 233; px.data[i + 2] = on ? 200 : 225; px.data[i + 3] = 255;
    }
    l.putImageData(px, 0, 0);
    g.drawImage(low, 0, 0, SHEET, SHEET);
    g.setTransform(k, 0, 0, k, SHEET / 2 - ring.cx * k, SHEET / 2 - ring.cz * k);
    g.lineCap = g.lineJoin = 'round';
    const streets = this.doc.streets.filter((s) => s.w >= 2.6 && !/^(footway|steps|path|pedestrian|cycleway|corridor)$/.test(s.c)).map((s) => ({ s, wide: WIDE[s.c] ?? 9 })).sort((a, b) => a.wide - b.wide);
    for (const [colour, more] of [['#a9a69c', 1.6], ['#ffffff', 0]] as const) for (const { s, wide } of streets) {
      g.strokeStyle = colour; g.lineWidth = wide + more; g.beginPath();
      for (let i = 0; i < s.p.length; i += 3) if (i) g.lineTo(s.p[i], s.p[i + 2]); else g.moveTo(s.p[i], s.p[i + 2]);
      g.stroke();
    }
    // each name along its street, where that runs straight for as long as the name is, and not too near itself or another
    const said: [string, number, number][] = [];
    g.fillStyle = '#33383e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${LETTER}px "Libre Franklin", system-ui, "Helvetica Neue", Arial, sans-serif`;
    for (const { s } of [...streets].reverse()) {
      if (!s.n) continue;
      const far = [0], n = s.p.length / 3, long = g.measureText(s.n).width + 8;
      for (let i = 1; i < n; i++) far.push(far[i - 1] + Math.hypot(s.p[i * 3] - s.p[i * 3 - 3], s.p[i * 3 + 2] - s.p[i * 3 - 1]));
      const at = (d: number): [number, number] => { let i = 1; while (i < n - 1 && far[i] < d) i++; const t = (d - far[i - 1]) / (far[i] - far[i - 1] || 1); return [s.p[i * 3 - 3] + (s.p[i * 3] - s.p[i * 3 - 3]) * t, s.p[i * 3 - 1] + (s.p[i * 3 + 2] - s.p[i * 3 - 1]) * t]; };
      for (let d = long / 2; d <= far[n - 1] - long / 2; d += 12) {
        const [x0, z0] = at(d - long / 2), [x1, z1] = at(d + long / 2), x = (x0 + x1) / 2, z = (z0 + z1) / 2, turn = Math.atan2(z1 - z0, x1 - x0);
        if (Math.hypot(x1 - x0, z1 - z0) < long * 0.995 || said.some(([m, u, v]) => Math.hypot(x - u, z - v) < (m === s.n ? 170 : 26))) continue;
        said.push([s.n, x, z]);
        g.save(); g.translate(x, z); g.rotate(Math.cos(turn) < -0.01 ? turn + Math.PI : turn); g.fillText(s.n, 0, 0.3); g.restore();
      }
    }
  }
}
