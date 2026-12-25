// A place once it is open: seen first from straight above, exactly over its drawing on the globe, then from where one stands.
// And what a finger points at in it: which house, which tree, which street, where that is on Earth, and what the draft takes it for.
import type { App } from '../../viewer/src/app';
import type { Pose, ViewDoc } from '../../viewer/src/load';
import { spot } from '../../viewer/src/stage';
import type { Improved } from './places';
import { calm } from './dom';

const FOV = 30, D = Math.PI / 180;

/** Over the spot, north up, with the window's shorter side so many metres of ground across. */
export function overhead(app: App, metres: number, at: { lat: number; lon: number }): void {
  const w = innerWidth, h = innerHeight, { x, z } = where(app, at.lat, at.lon), high = (metres * h) / Math.min(w, h) / 2 / Math.tan((FOV / 2) * D);
  app.show!.rig.set({ position: [x, app.terrain.height(x, z) + high, z], yaw: 0, pitch: -90, roll: 0, vfov: FOV }, 'stand');
}

/** Where a finished place is seen from first: the view of the link, or its own, which is the one its picture was taken from. */
export function entrance(app: App, hash: string): boolean {
  const link = told(hash), v = app.doc.views?.[0];
  if (!link && !v) return false;
  app.show!.rig.set(link?.pose ?? app.show!.from(v!), 'stand');
  return true;
}

/** What a link says after its #: a view, and the hour. */
export function told(hash: string): { pose: Pose; ms: number | null } | null {
  const v = new URLSearchParams(hash.replace(/^#/, '')).get('v')?.split(',').map(Number);
  if (!v || v.length < 6 || !v.every(Number.isFinite)) return null;
  return { pose: { position: [v[0], v[1], v[2]], yaw: v[3], pitch: v[4], roll: 0, vfov: v[5] }, ms: v[6] ? v[6] * 60000 : null };
}

/** Down out of the air to where one stands. */
export async function land(app: App, hash: string, work: Improved | null, photo: { /** null where the picture doesn't say where it was taken: the visitor finds the view */ pose: Pose | null; ms: number | null; vfov: number } | null = null, /** it was opened at that view already */ there = false): Promise<void> {
  const show = app.show!, link = photo?.pose ? { pose: photo.pose, ms: photo.ms } : photo ? null : told(hash);
  show.ui.show(true);
  if (link) {
    if (link.ms) show.time(link.ms);
    const [x, y, z] = link.pose.position;
    await show.rig.fly(link.pose, y - app.terrain.height(x, z) > 7 ? 'air' : 'walk', there ? 0.05 : 5);
    show.guide.start();
    return;
  }
  if (photo?.ms) show.time(photo.ms);
  let v: ViewDoc | undefined = app.doc.views?.[0];
  // a finished place knows the spot itself, and how high its ledge is; a draft is told of it by whoever made the place better
  if (work?.view && !v?.told) {
    const p = where(app, work.view.at[0], work.view.at[1]);
    if (Math.hypot(p.x, p.z) < app.doc.rings[0].half) v = { name: work.name, x: p.x, y: work.view.up === undefined ? -1e9 : app.terrain.height(p.x, p.z) + work.view.up, z: p.z, yaw: work.view.bearing ?? 0, pitch: work.view.tilt ?? 3 };
  }
  if (v) { if (!(await show.visit(v, there ? 0.05 : 6))) return; } else {
    const y = app.doc.look ?? 0, n = 130, x = -Math.sin(y * D) * n, z = Math.cos(y * D) * n;
    await show.rig.fly({ position: [x, Math.max(app.terrain.height(0, 0), app.terrain.height(x, z)) + 48, z], yaw: y, pitch: -16, roll: 0, vfov: 45 }, 'air', 5);
  }
  if (photo) await show.rig.fly({ ...show.rig.pose(), vfov: photo.vfov }, 'walk', 0.8);
  show.guide.start(photo ? 'Can you find where your photo was taken?' : '');
}

/** A spot of the Earth in the world's own meters. */
export function where(app: App, lat: number, lon: number): { x: number; z: number } {
  // the other way about, by nearing it: good to a millimetre in three steps
  let x = 0, z = 0;
  for (let i = 0; i < 6; i++) { const s = spot(app.doc.anchor, x, z); z -= (lat - s.lat) * 111132; x += (lon - s.lon) * 111320 * Math.cos(lat * D); }
  return { x, z };
}

// ---------------------------------------------------------------- pointing

export type Sort = 'house' | 'tree' | 'street' | 'ground';
export interface Thing { sort: Sort; at: [number, number, number]; lat: number; lon: number; /** in few words, for the list */ short: string; /** all the draft has decided about it, for the prompt */ long: string }
interface TreeRow { x: number; y: number; z: number; h: number; r: number; kind: number }
const trees = new WeakMap<App, Promise<Float32Array | null>>();
/** The trees out of the world's own file: six numbers each. Asked for when pointing begins, so that a click need not wait. */
export function woods(app: App): Promise<Float32Array | null> {
  let p = trees.get(app);
  if (!p) {
    const t = app.doc.trees;
    trees.set(app, (p = !t ? Promise.resolve(null) : app.src.bin(t.file).then((b) => {
      const f = new DataView(b), n = Math.min(t.count, 20000), out = new Float32Array(n * 6); // (the nearest to the middle come first)
      for (let i = 0; i < n; i++) { const o = i * 20; out.set([f.getFloat32(o, true), f.getFloat32(o + 4, true), f.getFloat32(o + 8, true), f.getUint8(o + 12) / 3, f.getUint8(o + 13) / 20, f.getUint8(o + 14)], i * 6); }
      return out;
    }).catch(() => null)));
  }
  return p;
}

type V3 = [number, number, number];

/** What lies under a point of the window. */
export async function point(app: App, px: number, py: number): Promise<Thing | null> {
  const { camera, terrain, renderer } = app, r = renderer.domElement.getBoundingClientRect();
  const to = camera.position.clone().set(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
  const o: V3 = [camera.position.x, camera.position.y, camera.position.z], d: V3 = [to.x, to.y, to.z];
  const ground = terrain.hit(camera.position, to, 6000);
  let best = ground ? ground.distanceTo(camera.position) : 6000;
  const house = houseHit(app, o, d, best);
  if (house) best = house.t;
  const tree = treeHit(await woods(app), o, d, best);
  if (tree) best = tree.t;
  if (!ground && !house && !tree) return null;
  const at: V3 = [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best];
  if (tree) return thing(app, 'tree', [tree.row.x, tree.row.y + tree.row.h * 0.6, tree.row.z], ...aboutTree(app, tree.row));
  if (house) return thing(app, 'house', at, ...aboutHouse(app, house.id), house.middle);
  const street = streetAt(app, at[0], at[2]);
  return street ? thing(app, 'street', at, ...street) : thing(app, 'ground', at, 'The ground here', `the ground, ${(at[1] + app.doc.anchor.elevation).toFixed(0)} m above the sea`);
}

function thing(app: App, sort: Sort, at: V3, short: string, long: string, middle?: [number, number]): Thing {
  const s = spot(app.doc.anchor, middle?.[0] ?? at[0], middle?.[1] ?? at[2]);
  return { sort, at, lat: s.lat, lon: s.lon, short, long };
}

function houseHit(app: App, o: V3, d: V3, far: number): { t: number; id: number; middle: [number, number] } | null {
  const b = app.buildings, S = b?.spans;
  if (!S) return null;
  const inv = d.map((v) => 1 / (v || 1e-12)), box = (lo: ArrayLike<number>, hi: ArrayLike<number>): number => {
    let a = 0, z = far;
    for (let k = 0; k < 3; k++) { const p = (lo[k] - o[k]) * inv[k], q = (hi[k] - o[k]) * inv[k]; a = Math.max(a, Math.min(p, q)); z = Math.min(z, Math.max(p, q)); }
    return a <= z ? a : -1;
  };
  let best = far, id = -1;
  for (const m of b.group.children) {
    const g = (m as unknown as { geometry?: { index: { array: ArrayLike<number> } | null; boundingBox: { min: { toArray(): number[] }; max: { toArray(): number[] } } | null; attributes: Record<string, { array: ArrayLike<number> }> } }).geometry;
    if (!g?.index || !g.boundingBox || !g.attributes.wall) continue;
    const near = box(g.boundingBox.min.toArray(), g.boundingBox.max.toArray());
    if (near < 0 || near > best) continue;
    const ix = g.index.array, P = g.attributes.position.array, W = g.attributes.wall.array;
    let own = -1, open = false;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, who = W[ix[i] * 4 + 3];
      if (who !== own) { own = who; const q = own * 8, k = box([S[q + 2], S[q + 3], S[q + 4]], [S[q + 5], S[q + 6], S[q + 7]]); open = k >= 0 && k < best; }
      if (!open) continue;
      const t = cut(o, d, P, a, ix[i + 1] * 3, ix[i + 2] * 3);
      if (t > 0.05 && t < best) { best = t; id = own; }
    }
  }
  return id < 0 ? null : { t: best, id, middle: inner(app, id, [o[0] + d[0] * best, o[2] + d[2] * best]) };
}
/** A spot surely inside a house: its middle if that is under its own roof, else just behind the wall that was hit. */
function inner(app: App, id: number, hit: [number, number]): [number, number] {
  const S = app.buildings.spans, q = id * 8, c: [number, number] = [(S[q + 2] + S[q + 5]) / 2, (S[q + 4] + S[q + 7]) / 2], l = Math.hypot(c[0] - hit[0], c[1] - hit[1]) || 1, k = Math.min(1, 2.5 / l);
  return l < 40 ? [hit[0] + (c[0] - hit[0]) * Math.max(k, 0.5), hit[1] + (c[1] - hit[1]) * Math.max(k, 0.5)] : [hit[0] + (c[0] - hit[0]) * k, hit[1] + (c[1] - hit[1]) * k];
}
function cut(o: V3, d: V3, P: ArrayLike<number>, a: number, b: number, c: number): number {
  const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[c] - P[a], fy = P[c + 1] - P[a + 1], fz = P[c + 2] - P[a + 2];
  const hx = d[1] * fz - d[2] * fy, hy = d[2] * fx - d[0] * fz, hz = d[0] * fy - d[1] * fx, k = ex * hx + ey * hy + ez * hz;
  if (Math.abs(k) < 1e-9) return -1;
  const sx = o[0] - P[a], sy = o[1] - P[a + 1], sz = o[2] - P[a + 2], u = (sx * hx + sy * hy + sz * hz) / k;
  if (u < 0 || u > 1) return -1;
  const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (d[0] * qx + d[1] * qy + d[2] * qz) / k;
  return v < 0 || u + v > 1 ? -1 : (fx * qx + fy * qy + fz * qz) / k;
}

function treeHit(T: Float32Array | null, o: V3, d: V3, far: number): { t: number; row: TreeRow } | null {
  if (!T) return null;
  let best: { t: number; row: TreeRow } | null = null, most = far;
  for (let i = 0; i < T.length; i += 6) {
    // the crown as a ball drawn out upward
    const h = T[i + 3], r = Math.max(T[i + 4], 0.5) * 0.85, up = Math.max(h * 0.38, 0.5), q: V3 = [(T[i] - o[0]) / r, (T[i + 1] + h * 0.62 - o[1]) / up, (T[i + 2] - o[2]) / r], e: V3 = [d[0] / r, d[1] / up, d[2] / r];
    const a = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, b = q[0] * e[0] + q[1] * e[1] + q[2] * e[2], c = q[0] ** 2 + q[1] ** 2 + q[2] ** 2 - 1, k = b * b - a * c;
    if (k < 0) continue;
    const t = (b - Math.sqrt(k)) / a;
    if (t > 0.5 && t < most) { most = t; best = { t, row: { x: T[i], y: T[i + 1], z: T[i + 2], h, r: T[i + 4], kind: T[i + 5] } }; }
  }
  return best;
}

const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0')).join('')}`;
const named = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

function aboutHouse(app: App, id: number): [string, string] {
  const b = app.buildings, F = b.facts, o = id * b.stride, tall = Math.max(0, F[o + 33] - F[o + 32]), stuff = (k: number): string | null => {
    const list = app.doc.facing?.list as { name?: string; sizes?: unknown[] }[] | undefined;
    let n = 1;
    for (const q of list ?? []) { const more = q.sizes?.length ?? 1; if (Math.floor(F[o + k]) >= n && Math.floor(F[o + k]) < n + more) return q.name ? named(q.name) : null; n += more; }
    return null;
  };
  let upper = -1; // (the rows count the floors above the ground floor)
  for (let i = 1; i < b.rows.length / 16; i++) if (b.rows[i * 16] === id) upper = Math.max(upper, b.rows[i * 16 + 5]);
  const wall = stuff(56), roof = stuff(62), flat = F[o + 37] > 0.5, shade = hex(F[o], F[o + 1], F[o + 2]);
  if (tall < 1.6) return ['A low step or wall', `a low piece of building ${tall.toFixed(1)} m high, ${shade}`];
  const n = upper < 0 ? Math.max(1, Math.round(tall / 3.2)) : Math.round(upper) + 1, hall = tall / n > 7; // one great room, a church or a shed: its floors say nothing
  const size = hall ? `${Math.round(tall)} m high` : `${n} floor${n > 1 ? 's' : ''}`;
  const sure = F[o + 36] > 0.9 ? 'measured' : F[o + 36] > 0.4 ? 'from the map' : 'a guess';
  return [`${hall ? 'Building' : 'House'}, ${size}${wall ? `, ${wall}` : ''}`, `a building the draft gives ${hall ? '' : `${size} and `}a height of ${tall.toFixed(1)} m (${sure}), walls ${wall ? `of ${wall}, ` : ''}${shade}, ${flat ? 'a flat roof' : 'a pitched roof'}${roof ? ` of ${roof}` : ''}`];
}
function aboutTree(app: App, t: TreeRow): [string, string] {
  const k = t.kind >= 64 ? (app.doc.trees?.library?.[t.kind - 64] as { name?: string; latin?: string } | undefined) : undefined, name = k?.name ?? 'tree';
  return [`${name.charAt(0).toUpperCase()}${name.slice(1)}, ${Math.round(t.h)} m`, `a tree the draft takes for ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}${k?.latin ? ` (${k.latin})` : ''}, ${t.h.toFixed(0)} m tall and ${(t.r * 2).toFixed(0)} m broad`];
}
function streetAt(app: App, x: number, z: number): [string, string] | null {
  let best: App['doc']['streets'][number] | null = null, far = 1;
  for (const s of app.doc.streets ?? []) for (let i = 0; i + 5 < s.p.length; i += 3) {
    const ax = s.p[i], az = s.p[i + 2], dx = s.p[i + 3] - ax, dz = s.p[i + 5] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const off = Math.hypot(x - ax - dx * t, z - az - dz * t) - s.w / 2;
    if (off < far) { far = off; best = s; }
  }
  if (!best) return null;
  const what = best.c.replace(/_/g, ' ');
  return [best.n || `A ${what} street`, `${best.n ? `${best.n}, ` : ''}a ${what} way that the draft draws ${best.w.toFixed(1)} m wide`];
}

/** Small flags that stay on what was pointed at while one moves about. */
export class Flags {
  readonly root = document.createElement('div');
  private list: { el: HTMLElement; at: V3 }[] = [];
  private run = 0;
  constructor(private readonly app: () => App | null) { this.root.className = 'flags'; }
  set(things: { at: V3 }[]): void {
    this.list = things.map((t, i) => { const el = document.createElement('i'); el.textContent = String(i + 1); return { el, at: t.at }; });
    this.root.replaceChildren(...this.list.map((f) => f.el));
    cancelAnimationFrame(this.run);
    if (things.length) this.step();
  }
  private step = (): void => {
    const a = this.app();
    if (!a) return;
    const up = a.renderer.domElement.ownerDocument.defaultView?.frameElement?.getBoundingClientRect().top ?? 0; // on a phone the picture is pushed up over the sheet
    for (const { el, at } of this.list) {
      const p = a.camera.position.clone().set(...at), ahead = p.clone().sub(a.camera.position).dot(a.camera.getWorldDirection(a.camera.position.clone()));
      p.project(a.camera);
      el.hidden = ahead < 0 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05;
      if (!el.hidden) el.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight + up}px)`;
    }
    this.run = requestAnimationFrame(this.step);
  };
}
export { calm };
