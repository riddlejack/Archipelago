// WHAT IS PHYSICALLY WRONG WITH A WORLD, read from where everything in it ended up, without a picture. Run by tests/faults.mjs in the
// page of a world that was opened on a graphics card that draws nothing (tests/mock-gpu.js), so finished worlds and rough drafts go the same way.
import type { App } from '../../src/app';
import { sketch } from './sketch';
import { lumps, Soup, type Part } from './soup';

export interface Fault { kind: string; /** east, height, south, metres from the middle of the world */ at: [number, number, number]; /** how bad, in the kind's own measure: metres mostly */ size: number; what: string; /** metres to the nearest of the first views */ from?: number; /** the triangles it is about, of the soup */ of?: Set<number> }
export interface Report { faults: Fault[]; counted: Record<string, number>; took: Record<string, number>; trouble: string[] }

const REACH = 420;
/** the kinds of ground one drives and walks on: tar, paving, gravel, cobbles, planks (plant-ground.ts) */
const LAID = new Set([3, 4, 7, 12, 15]);
const r2 = (v: number): number => Math.round(v * 100) / 100;

class Checks {
  readonly faults: Fault[] = [];
  readonly counted: Record<string, number> = {};
  soup!: Soup;
  /** what the soup's triangles of its own kind are: per house, its record */
  constructor(readonly a: App, readonly index: { house: Uint32Array | null; water: Uint32Array | null }) {}
  /** the water as it is drawn */
  sheet!: Soup;

  /** Notes a find, inside the square of ground that is told metre by metre: farther out neither the shore nor a road is known well enough. (Only its seam lies on the edge.) */
  add(kind: string, x: number, y: number, z: number, size: number, what: string, of?: Set<number>): void {
    const { cx, cz, half } = this.a.terrain.rings[0].ring;
    if (kind !== 'seam in the land' && Math.max(Math.abs(x - cx), Math.abs(z - cz)) > half - 6) return;
    this.faults.push({ kind, at: [r2(x), r2(y), r2(z)], size: r2(size), what, of });
  }
  count(k: string, n = 1): void { this.counted[k] = (this.counted[k] ?? 0) + n; }

  ground(x: number, z: number): number { return this.a.terrain.height(x, z); }
  /** the ground with what is laid on it */
  floor(x: number, z: number): number { return this.ground(x, z) + Math.max(this.a.paving.lift(x, z), this.a.paving.crown(x, z), 0); }

  /** how high the ground is drawn: under paving it is let down, so that it doesn't come through */
  shown(x: number, z: number): number {
    for (const m of this.a.terrain.all) if (m.holds(x, z)) {
      const { cx, cz, half, cell, height: { n } } = m.ring, h = m.heightTex.image.data as unknown as ArrayLike<number>, u = Math.min(n - 1.001, Math.max(0, (x - cx + half) / cell - 0.5)), v = Math.min(n - 1.001, Math.max(0, (z - cz + half) / cell - 0.5));
      const i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = j * n + i;
      return (h[k] * (1 - p) + h[k + 1] * p) * (1 - q) + (h[k + n] * (1 - p) + h[k + n + 1] * p) * q;
    }
    return this.ground(x, z);
  }

  /** is something laid here that one drives or walks on? */
  paved(x: number, z: number): boolean { const { a } = this; return LAID.has(a.terrain.classAt(x, z)) || a.paving.lift(x, z) > 0 || (a.street.roads?.decks.height(x, z) ?? null) !== null; }

  /** and is it for driving: not the pavement beside it, nor a square */
  driven(x: number, z: number): boolean {
    const { a } = this; // (a street of gravel or bare earth has no pavement: people stand and walk on it)
    return a.paving.lift(x, z) <= 0 && (a.paving.crown(x, z) > 0 || [3, 12].includes(a.terrain.classAt(x, z)));
  }

  /** the top of the water drawn here, or null */
  top(x: number, z: number): number | null {
    let y: number | null = null;
    this.sheet.plumb(x, z, (q) => { if (y === null || q > y) y = q; });
    const sea = (this.a.doc.water as { sea?: { level: number } } | undefined)?.sea;
    return y ?? (sea && (this.a.water as unknown as { owns?: unknown[] }).owns?.[0] !== 0 && this.a.water.near0?.wet(x, z) ? sea.level : null); // (0: no sea near by, only its ponds)
  }
  /** how much of it stands over a height */
  deep(x: number, z: number, y: number): number { return Math.max(0, (this.top(x, z) ?? y) - y); }

  gather(): void {
    const mesh = (this.a.water as unknown as { mesh: Float32Array | null }).mesh;
    this.sheet = new Soup(mesh && this.index.water ? [{ name: 'built', position: mesh, index: this.index.water, owner: () => 0 }] : [], REACH);
    const { a } = this, parts: Part[] = [], B = a.buildings.group.children[0] as unknown as { geometry: { attributes: Record<string, { array: ArrayLike<number> }> } } | undefined;
    if (B && this.index.house) { const w = B.geometry.attributes.wall.array; parts.push({ name: 'house', position: B.geometry.attributes.position.array, index: this.index.house, owner: (v) => w[v * 4 + 3] }); }
    a.bridges.parts.forEach((m, i) => parts.push({ name: 'built', position: m.geometry.attributes.position.array, index: m.geometry.index!.array, owner: () => -1 - i }));
    this.soup = new Soup(parts, REACH);
    this.count('triangles', this.soup.n);
  }

  /** Whether a bar or a rod of a bridge runs through a box and on out of it: those are drawn by their two ends (bridges.ts, `frame`), so the soup has none of them, and the sleeve on a hanger of Tower Bridge seemed to hang on nothing. */
  private borne(box: number[]): boolean {
    for (const { mesh } of (this.a.bridges as unknown as { lots: { mesh: { geometry: { instanceCount: number; attributes: Record<string, { array: ArrayLike<number> }> } } }[] }).lots) {
      const A = mesh.geometry.attributes.ma.array, B = mesh.geometry.attributes.mb.array;
      next: for (let i = 0; i < mesh.geometry.instanceCount * 4; i += 4) {
        const r = Math.max(A[i + 3], B[i + 3]) / 2 + 0.13;
        let from = 0, to = 1, beyond = 0;
        for (let c = 0; c < 3; c++) {
          const p = A[i + c], d = B[i + c] - p, lo = box[c] - r, hi = box[c + 3] + r;
          beyond = Math.max(beyond, lo - p, p - hi, lo - p - d, p + d - hi);
          if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) continue next; continue; }
          from = Math.max(from, Math.min((lo - p) / d, (hi - p) / d)); to = Math.min(to, Math.max((lo - p) / d, (hi - p) / d));
          if (from > to) continue next;
        }
        if (beyond > 0.3) return true;
      }
    }
    return false;
  }

  /** Whether these triangles are the cloth of a flag. */
  private cloth(tris: number[]): boolean {
    if (tris.length < 40) return false;
    const { P } = this.soup, N = tris.map((t) => { const o = t * 9, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2]; return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]; });
    const big = N.reduce((a, b) => (Math.hypot(...a) > Math.hypot(...b) ? a : b)), sum = [0, 0, 0];
    let all = 0;
    for (const v of N) { const s = v[0] * big[0] + v[1] * big[1] + v[2] * big[2] < 0 ? -1 : 1; for (let i = 0; i < 3; i++) sum[i] += v[i] * s; all += Math.hypot(...v); }
    return Math.hypot(...sum) > 0.85 * all && Math.abs(sum[1]) < 0.3 * all;
  }

  /** Lumps that nothing carries, and tall ones that stand mostly over air. */
  hanging(): void {
    const afloat = (x: number, z: number): number | null => this.top(x, z); // boats are carried too
    const s = this.soup, P = s.P, { of, n } = lumps(s), box = new Float32Array(n * 6), first = new Int32Array(n + 1), held = new Uint8Array(n);
    for (let i = 0; i < n; i++) { box.fill(1e9, i * 6, i * 6 + 3); box.fill(-1e9, i * 6 + 3, i * 6 + 6); }
    for (let t = 0; t < s.n; t++) {
      const k = of[t]; first[k + 1]++;
      for (let c = 0; c < 3; c++) {
        const o = t * 9 + c * 3, x = P[o], y = P[o + 1], z = P[o + 2], b = k * 6;
        if (x < box[b]) box[b] = x; if (y < box[b + 1]) box[b + 1] = y; if (z < box[b + 2]) box[b + 2] = z;
        if (x > box[b + 3]) box[b + 3] = x; if (y > box[b + 4]) box[b + 4] = y; if (z > box[b + 5]) box[b + 5] = z;
        if (!held[k] && (y < this.floor(x, z) + 0.12 || y < (afloat(x, z) ?? -1e9) + 0.1)) held[k] = 1;
      }
    }
    for (let i = 0; i < n; i++) first[i + 1] += first[i];
    const list = new Uint32Array(s.n), next = first.slice();
    for (let t = 0; t < s.n; t++) list[next[of[t]]++] = t;
    this.count('lumps', n);
    // what each of those that don't reach the ground touches: points along its edges, a hand's breadth apart, until enough are found
    const touches: number[][] = Array.from({ length: n }, () => []);
    const probe = (k: number, most: number, enough: number): void => {
      const mine = new Set<number>([k]);
      let asked = 0;
      const ask = (x: number, y: number, z: number): boolean => { asked++; const t = s.touching(x, y, z, 0.13, (u) => !mine.has(of[u])); if (t < 0) return false; mine.add(of[t]); touches[k].push(of[t]); touches[of[t]].push(k); return held[of[t]] === 1 || mine.size > enough; };
      for (let q = first[k]; q < first[k + 1] && asked < most; q++) for (let e = 0; e < 3; e++) {
        const o = list[q] * 9, a = o + e * 3, b = o + ((e + 1) % 3) * 3, l = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), m = Math.max(1, Math.min(60, Math.ceil(l / 0.2)));
        for (let j = 0; j < m; j++) { const f = (j + 0.01) / m; if (ask(P[a] + (P[b] - P[a]) * f, P[a + 1] + (P[b + 1] - P[a + 1]) * f, P[a + 2] + (P[b + 2] - P[a + 2]) * f)) return; }
      }
    };
    const edge = REACH - 3, inside = (k: number): boolean => box[k * 6] > -edge && box[k * 6 + 3] < edge && box[k * 6 + 2] > -edge && box[k * 6 + 5] < edge;
    // a roof's ridge that runs into a tower: no edge of the tower's need come near it, so whatever is left is asked from the other side too
    const walk = (): Uint8Array => { const seen = held.slice(), way: number[] = []; for (let k = 0; k < n; k++) if (held[k] || !inside(k)) { seen[k] = 1; way.push(k); } while (way.length) for (const q of touches[way.pop()!]) if (!seen[q]) { seen[q] = 1; way.push(q); } return seen; };
    // (most hang on the first thing they touch; only those that are still loose then are asked for all they touch)
    for (let k = 0; k < n; k++) if (!held[k] && inside(k)) probe(k, 300, 2);
    const first_ = walk();
    for (let k = 0; k < n; k++) if (!first_[k]) { touches[k].length = 0; probe(k, 6000, 99); }
    const loose = walk(), where = new Set<number>(), sq = (x: number, z: number): number => Math.floor(x / 2) * 4096 + Math.floor(z / 2);
    for (let k = 0; k < n; k++) if (!loose[k]) for (let x = box[k * 6] - 0.3; x < box[k * 6 + 3] + 2.3; x += 2) for (let z = box[k * 6 + 2] - 0.3; z < box[k * 6 + 5] + 2.3; z += 2) where.add(sq(x, z));
    for (let t = 0; t < s.n; t++) for (let k0 = of[t], e = 0; e < 3; e++) {
      const o = t * 9, a = o + e * 3, b = o + ((e + 1) % 3) * 3, l = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), m = Math.min(100, Math.ceil(l / 0.2));
      if (!loose[k0] || !where.size || !m) continue;
      for (let j = 0; j <= m; j++) { const f = j / m, x = P[a] + (P[b] - P[a]) * f, z = P[a + 2] + (P[b + 2] - P[a + 2]) * f, u = where.has(sq(x, z)) ? s.touching(x, P[a + 1] + (P[b + 1] - P[a + 1]) * f, z, 0.13, (q) => !loose[of[q]]) : -1; if (u >= 0) { touches[k0].push(of[u]); touches[of[u]].push(k0); break; } }
    }
    const seen = walk();
    const seenAll = seen.slice();
    // those left, with whatever hangs on them, are one find each
    for (let k = 0; k < n; k++) if (!seen[k]) {
      const all = [k], b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; seen[k] = 1;
      for (let i = 0; i < all.length; i++) {
        for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], box[all[i] * 6 + c]); b[c + 3] = Math.max(b[c + 3], box[all[i] * 6 + c + 3]); }
        for (const q of touches[all[i]]) if (!seen[q]) { seen[q] = 1; all.push(q); }
      }
      const x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2, wide = Math.max(b[3] - b[0], b[5] - b[2]), size = Math.max(wide, b[4] - b[1]);
      let under = this.floor(x, z);
      s.plumb(x, z, (y, t) => { if (y < b[1] - 0.01 && y > under && !all.includes(of[t])) under = y; });
      const who = s.whose[list[first[k]]];
      // (what stands a finger's breadth further off than `touching` was asked for is no fault anyone sees)
      let near = false;
      for (const q of all) for (let i = first[q]; i < first[q + 1] && !near; i++) for (let c = 0; c < 3 && !near; c++) { const o = list[i] * 9 + c * 3; if (P[o + 1] < b[1] + 0.3 && s.touching(P[o], P[o + 1] - 0.05, P[o + 2], 0.29, (u) => !all.includes(of[u])) >= 0) near = true; }
      // a cap with eaves lies on walls that stand further in
      const mine = new Set(all);
      for (let i = 0; i <= 12 && !near; i++) for (let j = 0; j <= 12 && !near; j++) for (const up of [-0.2, 0.2]) if (s.touching(b[0] + ((b[3] - b[0]) * i) / 12, b[1] + up, b[2] + ((b[5] - b[2]) * j) / 12, 0.29, (u) => !mine.has(of[u])) >= 0) near = true;
      if (near) continue;
      // (a flag's cloth: sheets upon sheets that all face one way and the other. Its pole is drawn with the lamps, which are not read here)
      if (who < 0 && size < 8 && this.cloth(all.flatMap((q) => Array.from(list.subarray(first[q], first[q + 1]))))) continue;
      if (who < 0 && this.borne(b)) continue;
      // (a chimney that ends below its own house's roof is out of sight)
      if (who >= 0 && wide < 1.6 && [[x, z], [b[0], b[2]], [b[3], b[2]], [b[0], b[5]], [b[3], b[5]]].every(([u, v]) => { let lid = false; s.plumb(u, v, (y, t) => { if (y > b[4] - 0.02 && s.whose[t] === who && !mine.has(of[t])) lid = true; }); return lid; })) continue;
      if (size > 0.4) this.add('hanging', x, b[1], z, size, `${who < 0 ? 'a built part' : `a piece of house ${who}`}, ${r2(wide)} m wide and ${r2(b[4] - b[1])} m tall, hangs ${r2(b[1] - under)} m over what is below it`, new Set(all.flatMap((q) => [...list.subarray(first[q], first[q + 1])])));
    }
    // a turret or a pinnacle whose foot lies mostly over air
    for (let k = 0; k < n; k++) {
      const [x0, y0, z0, x1, y1, z1] = box.subarray(k * 6, k * 6 + 6), w = Math.max(x1 - x0, z1 - z0), h = y1 - y0;
      if (held[k] || !seenAll[k] || !inside(k) || y0 < this.floor((x0 + x1) / 2, (z0 + z1) / 2) + 3 || h < 2.5 || h < 1.2 * w || Math.min(x1 - x0, z1 - z0) < 0.7 || w > 9) continue;
      // its foot: the hull of the corners it stands on
      const C = new Map<string, [number, number]>();
      for (let q = first[k]; q < first[k + 1]; q++) for (let c = 0; c < 3; c++) { const o = list[q] * 9 + c * 3; if (P[o + 1] < y0 + 0.4) C.set(`${Math.round(P[o] * 20)},${Math.round(P[o + 2] * 20)}`, [P[o], P[o + 2]]); }
      const hull = hullOf([...C.values()]);
      if (hull.length < 3) continue;
      let on = 0, all = 0, mx = 0, mz = 0;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const x = x0 + ((i + 0.5) / 9) * (x1 - x0), z = z0 + ((j + 0.5) / 9) * (z1 - z0);
        if (!hull.every(([ax, az], e) => { const [bx, bz] = hull[(e + 1) % hull.length]; return (bx - ax) * (z - az) - (bz - az) * (x - ax) >= 0; })) continue;
        all++; mx += x; mz += z;
        let some = this.floor(x, z) > y0 - 0.6;
        s.plumb(x, z, (y, t) => { if (of[t] !== k && y > y0 - 0.8 && y < y1 - 0.3) some = true; });
        if (some) on++;
      }
      if (all < 6 || on > 0.6 * all) continue;
      // a hollow shaft carries by its walls alone, and a lantern is let into the dome whose top closes round it a little higher
      const closed = [y0 - 0.2, y0 + h * 0.08, y0 + h * 0.16, y0 + h * 0.24].some((y) => {
        let rim = 0, about = 0;
        hull.forEach(([ax, az], e) => { const [bx, bz] = hull[(e + 1) % hull.length], m = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3)); for (let q = 0; q < m; q++) { about++; if (s.touching(ax + ((bx - ax) * q) / m, y, az + ((bz - az) * q) / m, 0.29, (t) => of[t] !== k) >= 0) rim++; } });
        return rim > 0.6 * about;
      });
      if (closed) continue;
      // and a spire stands within the parapet or the walls of its tower
      let round = 0;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      for (let e = 0; e < 12; e++) { const ux = Math.cos(e * 0.5236), uz = Math.sin(e * 0.5236); let far = 0, met = false; for (const [x, z] of hull) far = Math.max(far, (x - cx) * ux + (z - cz) * uz); for (let d = 0; d < 1.8 && !met; d += 0.45) met = s.touching(cx + ux * (far + d), y0 - 0.25, cz + uz * (far + d), 0.29, (t) => of[t] !== k) >= 0; if (met) round++; }
      if (round >= 9) continue;
      // one that has walls in it or against it halfway up is an oriel, and meant so
      mx /= all; mz /= all;
      let leans = false;
      for (let i = 0; i < 9 && !leans; i++) for (let j = 0; j < 9 && !leans; j++) leans = s.touching(x0 - 0.2 + (i / 8) * (x1 - x0 + 0.4), y0 + h * 0.6, z0 - 0.2 + (j / 8) * (z1 - z0 + 0.4), 0.29, (t) => of[t] !== k) >= 0;
      if (!leans) this.add('overhanging', mx, y0, mz, w, `a tower or pinnacle ${r2(w)} m wide and ${r2(h)} m tall on house ${s.whose[list[first[k]]]} stands on something for only ${Math.round((100 * on) / all)}% of its foot`, new Set(list.subarray(first[k], first[k + 1])));
    }
  }

  /** Houses in the water, and houses that the ground has swallowed or let go. */
  /** a house has walls and a roof (photocopy/buildings.py, WALL and PITCHED); quays, steps and jetties are filed among them too */
  home(i: number): boolean {
    const S = this.a.buildings.spans!, nk = (this.a.buildings.group.children[0] as unknown as { geometry: { attributes: Record<string, { array: ArrayLike<number> }> } }).geometry.attributes.nk.array, ix = this.index.house!;
    for (let k = S[i * 8]; k < S[i * 8] + S[i * 8 + 1]; k += 3) if (nk[ix[k] * 4 + 3] < 2) return true;
    return false;
  }
  houses(): void {
    const { a } = this, b = a.buildings, S = b.spans, F = b.facts, P = (b.group.children[0] as unknown as { geometry: { attributes: Record<string, { array: ArrayLike<number> }> } } | undefined)?.geometry.attributes.position.array, ix = this.index.house;
    if (!P || !ix || !S) return;
    for (let i = 0; i < S.length / 8; i++) {
      const o = i * 8, cx = (S[o + 2] + S[o + 5]) / 2, cz = (S[o + 4] + S[o + 7]) / 2, wide = Math.max(S[o + 5] - S[o + 2], S[o + 7] - S[o + 4]);
      if (Math.abs(cx) > REACH || Math.abs(cz) > REACH || wide < 3) continue;
      const door = F[i * b.stride + 32], top = F[i * b.stride + 33], base = F[i * b.stride + 34];
      if (top - door < 1.8 || !(top - door < 900) || !this.home(i)) continue;
      // the corners its walls stand on
      const feet = new Map<string, [number, number, number]>(), nk = (b.group.children[0] as unknown as { geometry: { attributes: Record<string, { array: ArrayLike<number> }> } }).geometry.attributes.nk.array;
      for (let k = S[o]; k < S[o] + S[o + 1]; k++) { const v = ix[k] * 3, y = P[v + 1]; if (nk[ix[k] * 4 + 3] === 0 && y < door + 1.2) { const q = `${Math.round(P[v] * 2)},${Math.round(P[v + 2] * 2)}`, was = feet.get(q); if (!was || y < was[1]) feet.set(q, [P[v], y, P[v + 2]]); } }
      if (feet.size < 3) continue;
      this.count('houses');
      let wet = 0, drowned = 0, deep = 0, lowest = 1e9, highest = -1e9, air = 0, gap = 0;
      for (const [x, y, z] of feet.values()) {
        const l = Math.hypot(x - cx, z - cz) || 1, ux = x + ((x - cx) / l) * 0.7, uz = z + ((z - cz) / l) * 0.7, g = this.floor(ux, uz), d = this.deep(x, z, door), bed = this.deep(x, z, this.ground(x, z));
        lowest = Math.min(lowest, g); highest = Math.max(highest, g);
        if (d > 0.25) { drowned++; deep = Math.max(deep, d); }
        if (bed > 0.6) wet++;
        // (a bay window ends over the street and hangs from the wall a metre behind it)
        if (y > this.ground(x, z) + 0.45 && this.soup.touching(x, y - 0.42, z, 0.29) < 0 && ![0.5, 0.95, 1.4].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => this.soup.touching(x + Math.cos(k * 0.785) * r, y - 0.7, z + Math.sin(k * 0.785) * r, 0.29) >= 0))) { air++; gap = Math.max(gap, y - this.ground(x, z)); }
      }
      const n = feet.size, is = `house ${i}, ${r2(wide)} m wide, ${r2(top - door)} m tall`;
      if (drowned > 0.35 * n) this.add('house under water', cx, door, cz, deep, `${is}: the water stands ${r2(deep)} m over its ground floor`);
      else if (wet > 0.6 * n) this.add('house in open water', cx, door, cz, wide, `${is}: ${Math.round((100 * wet) / n)}% of its walls stand in water, its floor ${r2(door - (this.top(cx, cz) ?? door))} m over it`);
      if (lowest > door + 1.0) this.add('house sunk', cx, door, cz, lowest - door, `${is}: the ground round it lies ${r2(lowest - door)} to ${r2(highest - door)} m over its ground floor`);
      if (air > 0.3 * n && gap > 0.4) this.add('house in the air', cx, base, cz, gap, `${is}: ${Math.round((100 * air) / n)}% of its walls end up to ${r2(gap)} m over the ground`);
    }
  }

  /** Houses one looks down into: where the outline says there is a house, and nothing covers it. */
  roofs(): void {
    const plan = this.a.street.plan, step = 0.7, n = Math.ceil((2 * REACH) / step), open = new Uint8Array(n * n);
    if (!plan) return;
    const at = (i: number): number => (i + 0.5) * step - REACH;
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
      const x = at(i), z = at(j);
      if (!plan.solid(x, z) || ![[0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6]].every(([u, v]) => plan.solid(x + u, z + v))) continue;
      const tall = plan.top(x, z), g = this.ground(x, z);
      if (!(tall > g + 2.5 && tall < 900)) continue;
      let lid = false;
      this.soup.plumb(x, z, (y) => { if (y > g + 1.6) lid = true; });
      this.count('m2 of roof', step * step);
      if (!lid) open[j * n + i] = 1;
    }
    for (let o = 0; o < n * n; o++) if (open[o] === 1) {
      const all = [o]; open[o] = 2;
      for (let q = 0; q < all.length; q++) for (const e of [all[q] - 1, all[q] + 1, all[q] - n, all[q] + n]) if (open[e] === 1) { open[e] = 2; all.push(e); }
      // (the crack between two houses that stand a step apart is none: a hole is three of these steps broad somewhere)
      const area = all.length * step * step, has = new Set(all), mid = all.find((e) => [e - 1, e + 1, e - n, e + n, e - n - 1, e - n + 1, e + n - 1, e + n + 1].every((f) => has.has(f)));
      if (mid === undefined) continue;
      const x = at(mid % n), z = at((mid / n) | 0);
      this.add('hole in a roof', x, plan.top(x, z), z, area, `${r2(area)} m2 of a house have no roof over them`);
    }
  }

  /** Water that stands higher than the open ground beside it: a sheet that hangs over its bank. */
  brims(): void {
    for (let x = -REACH + 5; x < REACH - 4; x += 2) for (let z = -REACH + 5; z < REACH - 4; z += 2) { // (past that no sheet was looked at)
      const y = this.top(x, z);
      if (y === null) continue;
      this.count('m2 of water', 4);
      for (const [u, v] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const X = x + u, Z = z + v, g = this.ground(X, Z);
        if (g > y - 0.5 || this.top(X, Z) !== null) continue;
        if ([1, 2, 3].some((q) => this.ground(X + u * q, Z + v * q) > y)) continue; // the shore itself, a step further on: rock falls off steeply under the edge
        let held = false; // a dam, a quay or a weir may hold it
        for (let q = 0; q <= 8 && !held; q++) if (this.soup.touching(x + (u * q) / 8, y - 0.2, z + (v * q) / 8, 0.25) >= 0) held = true;
        this.soup.plumb(X, Z, (q) => { if (q > g + 0.1) held = true; });
        if (!held) this.add('water over its bank', X, y, Z, y - g, `the water ends ${r2(y - g)} m over the ground beside it`);
      }
    }
  }

  /** Whether a house stands over this spot, higher than a man: a garden's wall and one that holds up a street do not. */
  housed(x: number, z: number): boolean {
    const g = this.ground(x, z);
    let over = false;
    this.soup.plumb(x, z, (q, t) => { if (this.soup.whose[t] >= 0 && q > g + 2.2) over = true; });
    return over;
  }

  trees(): void {
    const { a } = this, T = a.trees, d = T.data, plan = a.street.plan, roads = a.street.roads;
    if (!d) return;
    const big: number[] = [];
    for (let i = 0; i < d.length; i += 12) {
      const x = d[i], y = d[i + 1], z = d[i + 2], tall = d[i + 3] - T.sunk[i / 12], foot = y + T.sunk[i / 12];
      if (Math.abs(x) > REACH || Math.abs(z) > REACH || !(tall >= 2.5)) continue;
      this.count('trees'); big.push(i);
      const g = this.ground(x, z), slope = Math.max(Math.abs(this.ground(x + 1, z) - this.ground(x - 1, z)), Math.abs(this.ground(x, z + 1) - this.ground(x, z - 1))) / 2, is = `a tree ${r2(tall)} m tall`;
      // (those that hold on in a cliff or on an arch stand on its own mesh)
      if (!(T as unknown as { held: Uint8Array }).held[i / 12] && Math.abs(foot - g) > 0.5 + slope * 1.5) this.add(foot > g ? 'tree in the air' : 'tree sunk', x, foot, z, Math.abs(foot - g), `${is} stands ${r2(foot - g)} m over the ground`);
      let roof = 0;
      if (plan?.solid(x, z)) this.soup.plumb(x, z, (q, t) => { if (this.soup.whose[t] >= 0 && q > g + 2.2) roof = Math.max(roof, q); });
      // (a wall that holds up a path belongs to the houses' mesh too, and is no thicker than an arm is long: a house goes on over a step to three sides)
      if (roof && foot < roof - 1 && [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].filter(([u, v]) => this.housed(x + u, z + v)).length > 2) this.add('tree through a house', x, y, z, tall, `${is} grows inside a house ${r2(roof - g)} m tall`);
      // (a planter or a bench round the trunk is no wall)
      else if (this.soup.touching(x, g + 0.7, z, 0.12) >= 0 && this.soup.touching(x, g + 1.3, z, 0.12) >= 0) this.add('tree in a wall', x, y, z, tall, `the trunk of ${is} stands in a wall`);
      else {
        let by = 0; // a house's: along a garden's fence trees do grow
        for (let k = 0; k < 8 && !by; k++) if (this.soup.touching(x + Math.cos(k * 0.785) * 0.3, g + 0.8, z + Math.sin(k * 0.785) * 0.3, 0.22, (t) => this.soup.whose[t] >= 0) >= 0 && [1, 1.8].some((q) => this.housed(x + Math.cos(k * 0.785) * q, z + Math.sin(k * 0.785) * q))) by = 1;
        if (by) this.add('tree against a wall', x, y, z, tall, `the trunk of ${is} stands less than half a metre from a house`);
      }
      const w = this.deep(x, z, g);
      if (w > 0.7) this.add('tree in water', x, y, z, w, `${is} stands in ${r2(w)} m of water`);
      const r = roads?.beside(x, z, 9);
      if (r && !r.road.deck && r.d < r.road.w / 2 - 0.3 && r.road.rank > 0 && this.driven(x, z) && (r.road.c !== 'living_street' || r.d < 0.9)) this.add('tree in the road', x, y, z, r.road.w / 2 - r.d, `${is} stands ${r2(r.road.w / 2 - r.d)} m inside ${r.road.c} ${r.road.name ?? ''}`);
    }
  }

  /** Roads and paths: under water, up a wall, through a house, and ending a step short of the next. */
  roads(): void {
    const { a } = this, plan = a.street.plan, ends: { x: number; z: number; y: number; s: number }[] = [], S = a.doc.streets, inb = (x: number, z: number): boolean => Math.abs(x) < REACH && Math.abs(z) < REACH;
    const cells = new Map<string, number[]>(), cell = (x: number, z: number): string => `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
    S.forEach((s, i) => {
      const p = s.p, n = p.length;
      ends.push({ x: p[0], y: p[1], z: p[2], s: i }, { x: p[n - 3], y: p[n - 2], z: p[n - 1], s: i });
      let wet = 0, deep = 0, wx = 0, wz = 0, wy = 0, through = 0, tx = 0, tz = 0, was: number | null = null, jump = 0, jx = 0, jz = 0;
      const drives = !/unknown|steps|footway|path|pedestrian|cycleway|track|bridleway|corridor|sidewalk|crosswalk/.test(s.c);
      for (let k = 0; k + 5 < n; k += 3) {
        const l = Math.hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]), m = Math.max(1, Math.ceil(l));
        for (let j = 0; j < m; j++) {
          const f = j / m, x = p[k] + (p[k + 3] - p[k]) * f, z = p[k + 2] + (p[k + 5] - p[k + 2]) * f;
          if (!inb(x, z)) { was = null; continue; }
          const q = cell(x, z), c = cells.get(q); if (!c) cells.set(q, [i]); else if (c[c.length - 1] !== i) c.push(i);
          this.count('metres of road', l / m);
          if (s.b) { was = null; continue; }
          const own = p[k + 1] + (p[k + 4] - p[k + 1]) * f, deck = (a.street as unknown as { decks: { height(x: number, z: number, kerb: boolean, by: number): number | null } | null }).decks?.height(x, z, false, own) ?? null; // (the map may end a bridge a few metres before its deck does)
          let g = deck !== null && Math.abs(deck - own) < 0.6 ? deck : this.floor(x, z), d = this.deep(x, z, g);
          // (behind a quay's wall the ground is dug away under the flagstones, which are part of the wall: one walks on those)
          // (of several, on what is as high as the last step was: a walk along the brink was sent down the wall's own leaning face)
          if (d > 0.3) { const last = was; let stone = Infinity, by = Infinity; this.soup.plumb(x, z, (y) => { const off = last === null ? y : Math.abs(y - last); if (y > g + d && y < g + d + 9 && off < by) { stone = y; by = off; } }); if (stone < Infinity) { g = stone; d = 0; } }
          if (d > 0.3) { wet += l / m; if (d > deep) { deep = d; wx = x; wz = z; wy = g; } }
          if (plan?.solid(x, z) && plan.top(x, z) > g + 2.2) { through += l / m; tx = x; tz = z; }
          // (off a quay into the water, in at a door or up a bank of grass where no path is drawn nobody meets a step in the way)
          if (d > 0.05 || plan?.solid(x, z) || !(drives || this.paved(x, z) || [0, 5].includes(this.a.terrain.classAt(x, z)))) { was = null; continue; }
          if (was !== null && Math.abs(g - was) > Math.max(jump, 0.4)) {
            // (a bridge's end or a stair's landing may reach a step past where the map ends it: one walks on over that)
            const h: number = Math.max(g, was);
            let kept = false;
            this.soup.plumb(x, z, (y) => { if (Math.abs(y - h) < 0.4) kept = true; });
            if (kept) { was = h; continue; }
            jump = Math.abs(g - was); jx = x; jz = z;
          }
          was = g;
        }
      }
      const is = `${s.c} ${s.n ?? ''}`.trim();
      // (a drive or a yard's lane may well end in a building: a garage, a loading dock, a passage)
      if (wet > 3) this.add('road under water', wx, wy, wz, deep, `${r2(wet)} m of ${is} run up to ${r2(deep)} m under water`);
      if (through > 4 && drives && !/^service/.test(s.c)) this.add('road through a house', tx, this.ground(tx, tz), tz, through, `${r2(through)} m of ${is} run through houses`);
      if (jump > (drives ? 0.45 : 1.1) && s.c !== 'steps') this.add('step in a road', jx, this.ground(jx, jz), jz, jump, `${is} goes ${r2(jump)} m up or down within a metre`);
    });
    void ends;
  }

  /** Paths and roads as they are drawn: a stretch where nothing is drawn between two where it is, is a path that breaks off. */
  breaks(): void {
    const { a } = this, plan = a.street.plan;
    const drawn = (x: number, z: number): boolean => this.paved(x, z);
    for (const s of a.doc.streets) {
      const p = s.p, L: { x: number; z: number; on: boolean; s: number }[] = [];
      // (a farm track or a drive has grass between the wheels: earth or gravel where they run is all there is of it)
      const wheels = /^(track|service|unclassified)/.test(s.c);
      let far = 0;
      for (let k = 0; k + 5 < p.length; k += 3) {
        const dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], l = Math.hypot(dx, dz), m = Math.max(1, Math.ceil(l * 2));
        for (let j = 0; j < m; j++) {
          const x = p[k] + (dx * j) / m, z = p[k + 2] + (dz * j) / m;
          // a third of its width to either side counts too: the line in the map need not run down the middle
          const w = Math.min(1.2, (s.w ?? 2) / 3), nx = -dz / (l || 1), nz = dx / (l || 1);
          L.push({ x, z, s: far + (l * j) / m, on: drawn(x, z) || [0, 5].includes(a.terrain.classAt(x, z)) /* (a trodden line of bare earth) */ || [w, -w].some((e) => drawn(x + nx * e, z + nz * e) || (wheels && [0, 5, 7].includes(a.terrain.classAt(x + nx * e, z + nz * e)))) });
        }
        far += l;
      }
      for (let i = 1; i < L.length; i++) if (!L[i].on && L[i - 1].on) {
        let j = i; while (j < L.length && !L[j].on) j++;
        if (j === L.length) break;
        let after = j; while (after < L.length && L[after].on) after++;
        let before = i - 1; while (before > 0 && L[before - 1].on) before--;
        const long = L[j].s - L[i - 1].s, m = L[(i + j) >> 1];
        // (a footway in the map often runs a step beside the pavement that stands for it here: one that can be walked round the gap is whole)
        const by = (q: { x: number; z: number }): boolean => [1.5, 3].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((e) => drawn(q.x + Math.cos(e * 0.785) * r, q.z + Math.sin(e * 0.785) * r)));
        if (L.slice(i, j).every(by)) { i = j; continue; }
        if (long > 1.2 && long < 60 && L[after - 1].s - L[j].s > 3 && L[i - 1].s - L[before].s > 3 && Math.abs(m.x) < REACH && Math.abs(m.z) < REACH && !s.b && !plan?.solid(m.x, m.z) && this.deep(m.x, m.z, this.ground(m.x, m.z)) < 0.1) this.add('path breaks off', m.x, this.ground(m.x, m.z), m.z, long, `nothing is drawn for ${r2(long)} m in the middle of ${s.c} ${s.n ?? ''}`);
        i = j;
      }
      // a street that is in the map and not on the ground (one of bare earth or sand is there)
      const bare = (q: { x: number; z: number; on: boolean }): boolean => q.on || [0, 5].includes(a.terrain.classAt(q.x, q.z));
      if (/^(motorway|trunk|primary|secondary|tertiary|residential|living_street|unclassified|service)/.test(s.c) && !s.b) for (let i = 0; i < L.length; i++) if (!bare(L[i])) {
        let j = i; while (j < L.length && !bare(L[j])) j++;
        const long = L[j - 1].s - L[i].s, m = L[(i + j) >> 1];
        if (long > 15 && Math.abs(m.x) < REACH && Math.abs(m.z) < REACH && !plan?.solid(m.x, m.z)) this.add('street not drawn', m.x, this.ground(m.x, m.z), m.z, long, `nothing is drawn of ${r2(long)} m of ${s.c} ${s.n ?? ''}`);
        i = j;
      }
      // and one whose side jumps in or out from one metre to the next: half of it is missing
      if (!/foot|path|cycle|track|pedes/.test(s.c)) continue;
      // (where another way comes in, or runs beside it, its side is that one's)
      // (its own other leg too, in a hairpin)
      const meets = (x: number, z: number, along: number): boolean => a.doc.streets!.some((o) => {
        const p = o.p, near = (o === s ? 1.5 : 3) + (o.w ?? 2) / 2; let far = 0;
        for (let i = 0; i + 5 < p.length; i += 3) {
          const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz), f = Math.max(0, Math.min(1, ((x - p[i]) * dx + (z - p[i + 2]) * dz) / (l * l || 1)));
          if (Math.hypot(p[i] + dx * f - x, p[i + 2] + dz * f - z) < near && (o !== s || Math.abs(far + l * f - along) > 2 * near)) return true;
          far += l;
        }
        return false;
      });
      let was: [number, number] | null = null;
      for (let i = 1; i + 1 < L.length; i += 2) {
        const m = L[i], dx = L[i + 1].x - L[i - 1].x, dz = L[i + 1].z - L[i - 1].z, l = Math.hypot(dx, dz) || 1, f = L[Math.max(0, i - 6)], t = L[Math.min(L.length - 1, i + 6)], nx = -dz / l, nz = dx / l, reach = Math.max(1.5, (s.w ?? 2) * 0.9);
        if (Math.abs(m.x) > REACH || Math.abs(m.z) > REACH || !LAID.has(a.terrain.classAt(m.x, m.z)) || a.paving.lift(m.x, m.z) > 0 || (m.x - f.x) * (t.x - m.x) + (m.z - f.z) * (t.z - m.z) < 0.8 * Math.hypot(m.x - f.x, m.z - f.z) * Math.hypot(t.x - m.x, t.z - m.z)) { was = null; continue; } // (and in the corner of a sharp bend its breadth is not measured across)
        // (grass grows between the wheels' tracks; and what is laid otherwise beside it is a yard, no part of it)
        const own = a.terrain.classAt(m.x, m.z), edge = (g: number): number => { let last = 0; for (let u = 0; u < reach + 1.5 && u - last < (/track|path|bridleway/.test(s.c) ? 1.3 : 0.3); u += 0.25) if (a.terrain.classAt(m.x + nx * u * g, m.z + nz * u * g) === own) last = u; return last; }, now: [number, number] = [edge(1), edge(-1)];
        if (was && Math.max(...now, ...was) < reach + 1) for (const k of [0, 1]) if (Math.abs(now[k] - was[k]) >= 1.25 && !meets(m.x, m.z, m.s)) this.add('path loses its side', m.x, this.ground(m.x, m.z), m.z, Math.abs(now[k] - was[k]), `the side of ${s.c} ${s.n ?? ''} jumps ${r2(Math.abs(now[k] - was[k]))} m within a metre`);
        was = now;
      }
    }
  }

  /** What is laid on the ground: over it, tilted, with the ground coming through, and kerbs that wave. */
  async paving(): Promise<void> {
    const { a } = this;
    type M = { geometry: { attributes: Record<string, { array: ArrayLike<number> }>; index: { array: ArrayLike<number> } } };
    // finds are gathered in squares of four metres, by how much of the paving is wrong there
    const spots = new Map<string, { kind: string; x: number; y: number; z: number; worst: number; area: number; hill: number; lo: number; hi: number }>();
    const note = (kind: string, x: number, y: number, z: number, much: number, area: number, hill = 0, lo = y, hi = y): void => {
      const k = `${kind},${Math.floor(x / 4)},${Math.floor(z / 4)}`, q = spots.get(k);
      if (!q) spots.set(k, { kind, x, y, z, worst: much, area, hill, lo, hi }); else { q.area += area; q.lo = Math.min(q.lo, lo); q.hi = Math.max(q.hi, hi); if (much > q.worst) Object.assign(q, { x, y, z, worst: much, hill }); }
    };
    const lidded = (x: number, y: number, z: number): boolean => { let lid = false; this.soup.plumb(x, z, (q) => { if (q > y && q < y + 1.2) lid = true; }); return lid; };
    for (const m of a.paving.group.children as unknown as M[]) {
      const G = m.geometry.attributes, P = G.position.array, ix = m.geometry.index.array, what = G.who ? 'road' : G.grid ? 'pavement' : 'paint';
      if (what === 'paint') continue;
      for (let t = 0; t < ix.length; t += 3) {
        const o = ix[t] * 3, p = ix[t + 1] * 3, q = ix[t + 2] * 3, x = (P[o] + P[p] + P[q]) / 3, y = (P[o + 1] + P[p + 1] + P[q + 1]) / 3, z = (P[o + 2] + P[p + 2] + P[q + 2]) / 3;
        if (Math.abs(x) > REACH || Math.abs(z) > REACH) continue;
        const ux = P[p] - P[o], uy = P[p + 1] - P[o + 1], uz = P[p + 2] - P[o + 2], vx = P[q] - P[o], vy = P[q + 1] - P[o + 1], vz = P[q + 2] - P[o + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, flat = Math.abs(ny) / 2, tilt = Math.hypot(nx, nz) / Math.max(1e-6, Math.abs(ny));
        if (tilt > 1.6 || flat < 0.004 || (G.who && G.who.array[ix[t] * 4 + 3] >= 2)) continue; // (a kerb's face, a sliver, or a bridge)
        this.count(`m2 of ${what}`, flat);
        const up = y - this.ground(x, z), deck = a.street.roads?.decks.height(x, z) ?? null;
        if (deck !== null && Math.abs(deck - y) < 0.6) continue;
        if (this.deep(x, z, y) > 0.2) { note(`${what} under water`, x, y, z, this.deep(x, z, y), flat); continue; }
        if (up > 0.5) note(`${what} in the air`, x, y, z, up, flat);
        const through = this.shown(x, z) - y;
        if (through > 0.02) note('ground comes through', x, y, z, through, flat);
        if (tilt > 0.3 && !a.street.plan?.solid(x, z) && !lidded(x, y, z) /* (what runs on under a house, or under the shelf of a wall, nobody sees) */) { const hill = Math.hypot(this.ground(x + 4, z) - this.ground(x - 4, z), this.ground(x, z + 4) - this.ground(x, z - 4)) / 8; if (tilt > hill + 0.6) note(`${what} tilts`, x, y, z, tilt, flat, hill, Math.min(P[o + 1], P[p + 1], P[q + 1]), Math.max(P[o + 1], P[p + 1], P[q + 1])); }
      }
    }
    // (what leans no farther up than a kerb is high is one more kerb to whoever walks there)
    for (const q of spots.values()) if (q.area > 0.35 && !(/ tilts/.test(q.kind) && q.hi - q.lo < 0.25)) {
      const n = r2(q.area);
      this.add(q.kind, q.x, q.y, q.z, q.worst, / tilts/.test(q.kind) ? `${n} m2 lean up to ${Math.round(q.worst * 100)}%, ${r2(q.hi - q.lo)} m high, where the ground lies at ${Math.round(q.hill * 100)}%` : /air/.test(q.kind) ? `${n} m2 lie up to ${r2(q.worst)} m over the ground` : /water/.test(q.kind) ? `${n} m2 lie up to ${r2(q.worst)} m under water` : `the ground stands up to ${r2(q.worst)} m over ${n} m2 of what is laid on it`);
    }
    // kerbs: mostly straight or in one long bend; those that go to and fro, or up and down, look melted
    const d = a.doc.paving as { points: number; kerbs: string; runs: number[][] } | undefined;
    if (!d?.points || !d.runs?.length) return;
    const K = new Float32Array(await a.src.bin(d.kerbs)), of = K.length / d.points;
    for (const [from, n] of d.runs) {
      const L: { x: number; z: number; y: number; s: number }[] = [];
      let s = 0;
      for (let i = from; i < from + n; i++) { const x = K[i * of], z = K[i * of + 1], w = L[L.length - 1]; if (w) s += Math.hypot(x - w.x, z - w.z); L.push({ x, z, y: this.ground(x, z), s }); }
      if (s < 6 || Math.abs(L[0].x) > REACH || Math.abs(L[0].z) > REACH) continue;
      this.count('metres of kerb', s);
      const at = (u: number): { x: number; y: number; z: number } => { let i = 1; while (i < L.length - 1 && L[i].s < u) i++; const p = L[i - 1], q = L[i], f = q.s > p.s ? (u - p.s) / (q.s - p.s) : 0; return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, z: p.z + (q.z - p.z) * f }; };
      const Q = Array.from({ length: Math.floor(s / 0.5) + 1 }, (_, i) => at(i * 0.5));
      for (let i = 0; i + 16 < Q.length; i += 8) { // eight metres at a time, against the curve that fits them best
        const w = Q.slice(i, i + 17), p = w[0], q = w[16], l = Math.hypot(q.x - p.x, q.z - p.z);
        if (l < 5.5) continue; // (round a corner)
        // (the same lists tell where a pavement ends at a wall or a lawn, which nobody sees as a line)
        if (![0, 1, 2, 3, 4, 5, 6, 7].some((k) => { const u = w[8].x + Math.cos(k * 0.785) * 0.7, v = w[8].z + Math.sin(k * 0.785) * 0.7; return a.paving.crown(u, v) > 0 || a.terrain.classAt(u, v) === 3; })) continue;
        // (a lane paved from wall to wall ends under the walls, and jumps where a house stands farther back)
        if (K[from * of + 5] < 0.05 && w.filter((k) => [0, 1, 2, 3].some((e) => a.street.plan?.solid(k.x + Math.cos(e * 1.57) * 0.45, k.z + Math.sin(e * 1.57) * 0.45))).length > 3) continue;
        const side = w.map((k) => ((k.x - p.x) * (q.z - p.z) - (k.z - p.z) * (q.x - p.x)) / l), off = (v: number[], least: number): { most: number; turns: number } => {
          // take away the best line and arc
          const T = v.map((_, k) => (k - 8) / 8), m = v.length, S = [0, 1, 2, 3, 4].map((e) => T.reduce((c, t) => c + t ** e, 0)), B = [0, 1, 2].map((e) => v.reduce((c, y, k) => c + y * T[k] ** e, 0)), D = S[2] * S[0] - S[1] ** 2;
          const c = (B[2] * m - S[2] * B[0]) / (S[4] * m - S[2] ** 2), b = B[1] / S[2], c0 = (B[0] - c * S[2]) / m; void D;
          let most = 0, turns = 0, was = 0;
          v.forEach((y, k) => { const e = y - c0 - b * T[k] - c * T[k] ** 2; most = Math.max(most, Math.abs(e)); if (Math.abs(e) > least) { const g = Math.sign(e); if (was && g !== was) turns++; was = g; } });
          return { most, turns };
        };
        // how much it turns one way and back again, a metre at a time: a corner turns too, but one way only
        // (to one side and back it goes where a street narrows, and round the nose of an island; a wave turns once more)
        let sum = 0, all = 0, back = 0, last = 0;
        for (let k = 2; k + 2 < w.length; k += 2) { const e = Math.atan2(w[k + 2].z - w[k].z, w[k + 2].x - w[k].x) - Math.atan2(w[k].z - w[k - 2].z, w[k].x - w[k - 2].x), t = Math.atan2(Math.sin(e), Math.cos(e)); sum += t; all += Math.abs(t); if (Math.abs(t) > 0.1) { if (last && Math.sign(t) !== last) back++; last = Math.sign(t); } }
        const fro = all - Math.abs(sum), h = off(side, 0.08), v = off(w.map((k) => k.y), 0.04), c = w[8];
        if (h.most > 0.12 && h.turns >= 2 && fro > 0.6 && (back > 1 || h.most > 0.6) && !this.ending(c.x, c.z)) this.add('kerb waves', c.x, c.y, c.z, h.most, `eight metres of kerb turn ${Math.round((fro * 180) / Math.PI)} degrees to and fro, up to ${r2(h.most)} m off a true line`);
        if (l >= 7.5 && v.most > 0.09 && v.turns >= 2) this.add('kerb goes up and down', c.x, c.y, c.z, v.most, `eight metres of kerb go up and down ${v.turns} times, up to ${r2(v.most)} m off a true line`);
      }
    }
  }

  /** People, cars and beasts: sunk, afloat, in walls, in the water, in each other. */
  /** Whether a street that leads on to nothing stops here: its kerb goes round three corners close together. */
  private ending(x: number, z: number): boolean {
    this.stops ??= (() => {
      const all: [number, number, number][] = [], n = new Map<string, number>(), key = (u: number, v: number): string => `${Math.round(u)},${Math.round(v)}`;
      for (const s of this.a.doc.streets ?? []) for (let i = 0; i + 2 < s.p.length; i += 3) n.set(key(s.p[i], s.p[i + 2]), (n.get(key(s.p[i], s.p[i + 2])) ?? 0) + 1);
      for (const s of this.a.doc.streets ?? []) for (const i of [0, s.p.length - 3]) if (n.get(key(s.p[i], s.p[i + 2])) === 1) all.push([s.p[i], s.p[i + 2], (s.w ?? 6) / 2 + 3]);
      return all;
    })();
    return this.stops.some(([u, v, r]) => Math.hypot(u - x, v - z) < r);
  }
  private stops: [number, number, number][] | null = null;

  async goers(): Promise<void> {
    const { a } = this, plan = a.street.plan, roads = a.street.roads, seen = new Set<string>();
    const under = (x: number, y: number, z: number): number => { // what lies nearest to a height, of all that one can stand on
      let best = this.floor(x, z); const d = roads?.decks.height(x, z, true, y) ?? null;
      if (d !== null && Math.abs(d - y) < Math.abs(best - y)) best = d;
      this.soup.plumb(x, z, (q) => { if (Math.abs(q - y) < Math.abs(best - y)) best = q; });
      return best;
    };
    const views = (a.doc.views ?? []).slice(0, 3).map((v) => ({ x: v.x, z: v.z, yaw: v.yaw }));
    if (!views.length) views.push({ x: 0, z: 0, yaw: 0 });
    for (const v of views) for (const q of [0, 180]) {
      const c = a.camera, w = ((v.yaw + q) * Math.PI) / 180;
      c.position.set(v.x, this.floor(v.x, v.z) + 1.65, v.z);
      c.lookAt(v.x + Math.sin(w) * 10, c.position.y, v.z - Math.cos(w) * 10);
      c.updateMatrixWorld();
      await new Promise((f) => requestAnimationFrame(f)); a.draw();
      for (const p of a.street.about) {
        const id = `${p.seed},${Math.round(p.x)},${Math.round(p.z)}`;
        if (seen.has(id) || a.street.trams?.spots.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 5.5)) continue; // (or rides on the running board of a cable car)
        seen.add(id); this.count('people');
        const g = under(p.x, p.y, p.z), off = p.y - g, act = p.act ?? 'walk', d = this.deep(p.x, p.z, p.y);
        if (off > 0.12 && d === 0 && (this.top(p.x, p.z) ?? -1e9) > p.y - 2.2 && this.deep(p.x, p.z, g) > 0.3) continue; // (sits in a boat)
        if (Math.abs(off) > (/scooter|cycl|bike|pillion/.test(act) || act === 'sitDangle' /* (its soles hang that far over where it is reckoned from, and a child's on a grown-up's seat over the floor) */ ? 0.35 : 0.12)) /* (a rider is as high as the wheels are, as a car is) */ this.add(off > 0 ? 'person in the air' : 'person sunk', p.x, p.y, p.z, Math.abs(off), `somebody (${act}) stands ${r2(off)} m over the floor`);
        if (d > 0.3 && p.y > -1000 /* (who is put away for a while) */ && !/swim|wade|boat|row|paddle|kayak/.test(act)) this.add('person in water', p.x, p.y, p.z, d, `somebody (${act}) stands in ${r2(d)} m of water`);
        if (plan && [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]].every(([u, v]) => plan.solid(p.x + u, p.z + v)) && plan.top(p.x, p.z) > p.y + 2 && Math.abs(off) < 0.5) this.add('person in a wall', p.x, p.y, p.z, 1, `somebody (${act}) stands in a wall`);
        const r = p.speed < 0.2 && !/^sit|cycle|motor|scoot/.test(act) ? roads?.beside(p.x, p.z, 9) : null;
        if (act !== 'pillion' && r && r.road.rank > 1 && r.d < r.road.w / 2 - 0.9 && !r.road.deck && r.road.c !== 'living_street' && this.driven(p.x, p.z)) this.add('person stands in the road', p.x, p.y, p.z, r.road.w / 2 - r.d, `somebody (${act}) stands ${r2(r.road.w / 2 - r.d)} m inside ${r.road.c} ${r.road.name ?? ''}`);
      }
    }
    for (const c of a.street.parked) {
      if (Math.abs(c.x) > REACH || Math.abs(c.z) > REACH) continue;
      this.count('parked cars');
      const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), off = c.y - under(c.x, c.y, c.z);
      if (Math.abs(off) > 0.35) this.add(off > 0 ? 'car in the air' : 'car sunk', c.x, c.y, c.z, Math.abs(off), `a parked ${c.kind} is ${r2(off)} m over the ground at its middle`);
      const d = this.deep(c.x, c.z, c.y);
      if (d > 0.2) this.add('car in water', c.x, c.y, c.z, d, `a parked ${c.kind} stands in ${r2(d)} m of water`);
      let hit = 0;
      for (const f of [-1.7, -0.6, 0.6, 1.7]) for (const s of [-0.6, 0.6]) if (this.soup.touching(c.x + sx * f + sz * s, c.y + 0.75, c.z + sz * f - sx * s, 0.12) >= 0) hit++;
      if (hit) this.add('car in a wall', c.x, c.y, c.z, hit, `a parked ${c.kind} stands ${hit > 2 ? 'deep ' : ''}in a wall`);
    }
    const P = [...a.street.parked].filter((c) => Math.abs(c.x) < REACH && Math.abs(c.z) < REACH);
    P.sort((p, q) => p.x - q.x);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length && P[j].x - P[i].x < 1.5; j++) if (Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z) < 1.5 && Math.abs(P[j].y - P[i].y) < 1.2 && !/bike|scooter|motor|moped/.test(P[i].kind + P[j].kind)) this.add('cars in each other', P[i].x, P[i].y, P[i].z, 1, `a ${P[i].kind} and a ${P[j].kind} stand ${r2(Math.hypot(P[j].x - P[i].x, P[j].z - P[i].z))} m apart`);
    for (const q of a.life?.roll ?? []) {
      const [x, y, z] = q.at;
      if (Math.abs(x) > REACH || Math.abs(z) > REACH || !/foot|ground|graz|stand/.test(q.how)) continue;
      this.count('animals');
      const off = y - under(x, y, z), d = this.deep(x, z, y);
      if (Math.abs(off) > 0.25) this.add(off > 0 ? 'animal in the air' : 'animal sunk', x, y, z, Math.abs(off), `${q.name} (${q.how}) is ${r2(off)} m over the ground`);
      if (d > 0.5) this.add('animal in water', x, y, z, d, `${q.name} (${q.how}) stands in ${r2(d)} m of water`);
    }
  }

  /** Where a visitor is set down: in a wall, in a crown, in the ground, or before something that fills the picture. */
  views(): void {
    const { a } = this;
    (a.doc.views ?? []).slice(0, 4).forEach((v, i) => {
      this.count('views');
      const g = this.floor(v.x, v.z), y = Math.max(v.y, g + 1.6), w = (v.yaw * Math.PI) / 180, ux = Math.sin(w), uz = -Math.cos(w), is = `view ${i + 1} (${v.name})`;
      if (this.soup.touching(v.x, y, v.z, 0.15) >= 0) this.add('view in a wall', v.x, y, v.z, 1, `${is} opens in a wall`);
      const d = this.deep(v.x, v.z, g); let deck = false;
      this.soup.plumb(v.x, v.z, (q) => { if (q > g + 0.3 && q < y) deck = true; });
      if (d > 0.4 && !deck && a.street.over({ x: v.x, y, z: v.z } as never) > 2.4) this.add('view over water', v.x, y, v.z, d, `${is} stands over ${r2(d)} m of water`);
      for (let s = 0.5; s < 3; s += 0.25) if (this.soup.touching(v.x + ux * s, y, v.z + uz * s, 0.13) >= 0) { this.add('view against a wall', v.x, y, v.z, s, `${is} has a wall ${r2(s)} m before it`); break; }
      for (let s = 1; s < 7; s += 0.5) if (this.ground(v.x + ux * s, v.z + uz * s) > y + 0.3) { this.add('view against the ground', v.x, y, v.z, s, `${is} has the ground ${r2(s)} m before it`); break; }
    });
  }

  /** Scraps of tar that lie by themselves in the stones of a square or a lane: a black patch no street leads to. */
  scraps(): void {
    const { a } = this, plan = a.street.roads?.built, C = 0.5, n = Math.round((2 * REACH) / C), of = new Uint8Array(n * n), at = (i: number): number => (i + 0.5) * C - REACH, lot: number[] = [];
    // 1 tar, 2 stones, 0 whatever else; 3 tar that has been looked at
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = a.terrain.classAt(at(i), at(j)); of[j * n + i] = c === 3 ? 1 : c === 4 || c === 12 ? 2 : 0; }
    for (let q = 0; q < of.length; q++) if (of[q] === 1) {
      lot.length = 0; lot.push(q); of[q] = 3;
      let edge = 0, stones = 0, x = 0, z = 0;
      for (let k = 0; k < lot.length; k++) {
        const o = lot[k], i = o % n, j = (o - i) / n;
        x += at(i); z += at(j);
        for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (i + u < 0 || j + v < 0 || i + u >= n || j + v >= n) { edge += 1e6; continue; } // (it goes on where nobody looks)
          const w = (j + v) * n + i + u;
          if (of[w] === 1) { of[w] = 3; lot.push(w); } else if (of[w] !== 3) { edge++; if (of[w] === 2) stones++; }
        }
      }
      const m2 = lot.length * C * C;
      x /= lot.length; z /= lot.length;
      if (m2 >= 1.5 && m2 < 40 && stones > 0.85 * edge && !plan?.solid(x, z) && a.paving.lift(x, z) <= 0) this.add('scrap of tar', x, this.floor(x, z), z, m2, `${r2(m2)} m2 of tar lie alone among paving stones`);
    }
  }

  /** Teeth of ground at the foot of a wall. The land is told metre by metre, so a bank behind a wall that runs across its squares comes down in points: where the wall stands too near, they come out in front of it. */
  teeth(): void {
    const { P, n, whose } = this.soup, by = new Map<string, Map<number, { x: number; y: number; z: number; at: number; top: number; u: number; v: number }>>();
    for (let t = 0; t < n; t++) {
      if (whose[t] >= 0) continue;
      const o = t * 9, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by_ = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      const nx = ay * bz - az * by_, ny = az * bx - ax * bz, nz = ax * by_ - ay * bx, flat = Math.hypot(nx, nz);
      if (Math.abs(ny) > 0.8 * flat || flat < 0.5) continue;
      // where the ground comes out through it: the highest spot of each hand's breadth of it that lies in the ground. (Looked at upright strip by upright strip, and in each only as far up as there can be
      // ground: a tower's wall has a million such spots, and Chicago's took longer than all other checks together)
      const u = nx / flat, v = nz / flat, turn = Math.round(Math.atan2(v, u) * 2.55) / 2.55, cu = Math.cos(turn), cv = Math.sin(turn);
      const c = [0, 3, 6].map((k) => { const x = P[o + k], z = P[o + k + 2]; return { x, y: P[o + k + 1], z, s: x * v - z * u }; }).sort((p, q) => p.s - q.s), wide = c[2].s - c[0].s, m = Math.max(1, Math.ceil(wide / 0.2));
      const on = (p: typeof c[0], q: typeof c[0], s: number): typeof c[0] => { const k = q.s - p.s < 1e-6 ? 0 : Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s))); return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k, s }; };
      for (let e = 0; e <= m; e++) {
        const s = c[0].s + (wide * e) / m, one = on(c[0], c[2], s), two = s < c[1].s ? on(c[0], c[1], s) : on(c[1], c[2], s), [low, up] = one.y < two.y ? [one, two] : [two, one], tall = up.y - low.y, f = Math.max(1, Math.ceil(tall / 0.05));
        const land = (k: number): number => { const x = low.x + (up.x - low.x) * k, z = low.z + (up.z - low.z) * k; return Math.max(this.shown(x + u * 0.06, z + v * 0.06), this.top(x, z) ?? -1e9); }, most = Math.max(land(0), land(0.5), land(1)) + 1.5;
        for (let i = 0; i <= f; i++) {
          const k = i / f, x = low.x + (up.x - low.x) * k, y = low.y + tall * k, z = low.z + (up.z - low.z) * k;
          if (i && y > most) break;
          const room = `${Math.floor(x / 10)},${Math.floor(z / 10)},${turn.toFixed(1)},${Math.round((x * cu + z * cv) / 1.6)}`, at = x * cv - z * cu, slot = Math.round(at / 0.4), g = land(k) >= y ? y : -1e9;
          let l = by.get(room);
          if (!l) by.set(room, (l = new Map()));
          const q = l.get(slot);
          if (!q) l.set(slot, { x, y: g, z, at, top: up.y, u, v }); else { if (g > q.y) { q.y = g; q.x = x; q.z = z; } if (up.y > q.top) q.top = up.y; }
        }
      }
    }
    // how often it goes up and down again along ten metres, beside what the wall's foot climbs: a bank that leans against one does not
    type Slot = { x: number; y: number; z: number; at: number; top: number; u: number; v: number };
    const bitten = (l: Slot[]): { turns: number; each: number; high: Slot; long: number } | null => {
      const m = l.length, ma = l.reduce((a, q) => a + q.at, 0) / m, my = l.reduce((a, q) => a + q.y, 0) / m, k = l.reduce((a, q) => a + (q.at - ma) * (q.y - my), 0) / (l.reduce((a, q) => a + (q.at - ma) ** 2, 0) || 1), r = l.map((q) => q.y - my - k * (q.at - ma));
      let turns = 0, dir = 0, last = r[0], high = -1, sum = 0;
      for (let i = 1; i < m; i++) {
        if (dir >= 0 && r[i] > last || dir <= 0 && r[i] < last) { if (dir) { last = r[i]; if (dir > 0 && (high < 0 || r[i] > r[high])) high = i; } else if (Math.abs(r[i] - last) > 0.3) { dir = Math.sign(r[i] - last); last = r[i]; if (dir > 0) high = i; } } else if (Math.abs(r[i] - last) > 0.3) { sum += Math.abs(r[i] - last); turns++; dir = -dir; last = r[i]; }
      }
      return turns >= 5 && high >= 0 ? { turns, each: sum / turns, high: l[high], long: l[m - 1].at - l[0].at } : null;
    };
    for (const slots of by.values()) {
      const l = [...slots.values()].filter((q) => q.y > -1e8 && q.top - q.y > 0.3).sort((a, b) => a.at - b.at);
      if (l.length < 10 || !bitten(l)) continue;
      // (paving that belongs to the wall hides them: behind the parapet of a quay the ground falls to the river's bed under the flagstones already)
      const brow = Math.max(...l.map((q) => q.y)) + 0.6, f = bitten(l.map((q) => { const x = q.x + q.u * 0.06, z = q.z + q.v * 0.06; let y = 1e9; this.soup.plumb(x, z, (e) => { if (e > q.y - 0.02 && e < brow && e < y) y = e; }); return y < 1e8 ? { ...q, y } : q; }));
      if (f) this.add('teeth before a wall', f.high.x, f.high.y, f.high.z, f.each, `along ${r2(f.long)} m of a wall the ground before its foot goes up and down ${f.turns} times, ${r2(f.each)} m each`);
    }
  }

  /** The land itself: spikes, pits, and steps where two sheets of it meet. */
  land(): void {
    const { a } = this, r = a.terrain.rings[0], h = r.h, n = r.ring.height.n, c = r.ring.cell, x0 = r.ring.cx - r.ring.half + c / 2, z0 = r.ring.cz - r.ring.half + c / 2, k = Math.max(1, Math.round(2 / c));
    const sinks = new Set<string>();
    for (let j = 2 * k; j < n - 2 * k; j++) for (let i = 2 * k; i < n - 2 * k; i++) {
      const x = x0 + i * c, z = z0 + j * c;
      if (Math.abs(x) > REACH || Math.abs(z) > REACH) continue;
      const y = h[j * n + i];
      let low = 1e9, high = -1e9;
      for (const [u, v] of [[k, 0], [-k, 0], [0, k], [0, -k], [k, k], [-k, -k], [k, -k], [-k, k]]) { const q = h[(j + v) * n + i + u]; low = Math.min(low, q); high = Math.max(high, q); }
      // (and all the way round: a brook three steps wide between its walls slips between eight looks)
      if (y > high + 2.2 || y < low - 2.2) for (let e = -k; e <= k; e++) for (const [u, v] of [[e, k], [e, -k], [k, e], [-k, e]]) { const q = h[(j + v) * n + i + u]; low = Math.min(low, q); high = Math.max(high, q); }
      const off = y > high ? y - high : y < low ? y - low : 0;
      // (under the slabs of a quay nobody sees one)
      let lid = false;
      if (off < -2.2) this.soup.plumb(x, z, (q) => { if (q > y - off - 1 && q < y - off + 1.5) lid = true; });
      if (Math.abs(off) > 2.2 && !lid) { const q = `${Math.round(x / 6)},${Math.round(z / 6)}`; if (!sinks.has(q)) { sinks.add(q); this.add(off > 0 ? 'spike in the land' : 'pit in the land', x, y, z, Math.abs(off), `the ground stands ${r2(off)} m from all that is two metres round it`); } }
    }
    const next = a.terrain.rings[1], beyond = (x: number, z: number): number => (a.terrain.all.find((m) => (m as unknown) !== r && m.holds(x, z)) ?? next).height(x, z), half = r.ring.half - c * 1.5;
    if (next) for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let worst = 0, wx = 0, wz = 0, m = 0;
      for (let s = -half + 4; s < half - 4; s += 4) {
        const x = r.ring.cx + ux * half + uz * s, z = r.ring.cz + uz * half + ux * s, d = r.height(x, z) - beyond(x + ux * 2 * c, z + uz * 2 * c), hill = Math.max(Math.abs(next.height(x + 8, z) - next.height(x - 8, z)), Math.abs(next.height(x, z + 8) - next.height(x, z - 8))) / 16;
        const off = Math.abs(d) - hill * 6;
        if (this.deep(x, z, r.height(x, z)) > 0.5) continue;
        if (off > 1.5) m += 4;
        if (off > worst) { worst = off; wx = x; wz = z; }
      }
      if (m > 12) this.add('seam in the land', wx, r.height(wx, wz), wz, worst, `along ${m} m of the near ground's edge it stands up to ${r2(worst)} m off the ground beyond`);
    }
  }
}

/** The hull of some points, counterclockwise with z down. */
function hullOf(p: [number, number][]): [number, number][] {
  const q = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (l: [number, number][]): [number, number][] => { const o: [number, number][] = []; for (const c of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (c[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (c[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(q), ...half(q.reverse())];
}

/** Finds of one kind that lie together are one, told by the worst of them. */
function gathered(all: Fault[], within = 6): Fault[] {
  const by = new Map<string, Fault[]>();
  for (const f of [...all].sort((p, q) => q.size - p.size)) {
    const l = by.get(f.kind) ?? by.set(f.kind, []).get(f.kind)!;
    if (!l.some((q) => Math.hypot(q.at[0] - f.at[0], q.at[2] - f.at[2]) < within)) l.push(f);
  }
  return [...by.values()].flat();
}

export async function check(a: App, only: string[] = []): Promise<Report> {
  const took: Record<string, number> = {}, trouble: string[] = [], b = a.doc.buildings, w = a.doc.water as { index?: string } | undefined;
  const c = new Checks(a, { house: b?.rows ? new Uint32Array(await a.src.bin(b.index)) : null, water: w?.index ? new Uint32Array(await a.src.bin(w.index)) : null });
  for (const k of ['gather', 'hanging', 'houses', 'roofs', 'brims', 'trees', 'roads', 'breaks', 'paving', 'scraps', 'teeth', 'land', 'views', 'goers'] as const) {
    if (only.length && k !== 'gather' && !only.includes(k)) continue;
    const t = performance.now();
    try { await c[k](); } catch (e) { trouble.push(`${k}: ${e instanceof Error ? e.stack?.slice(0, 400) : e}`); }
    took[k] = Math.round(performance.now() - t);
  }
  const views = (a.doc.views ?? []).slice(0, 4);
  const faults = gathered(c.faults);
  last = c; Object.assign(globalThis, { photocopyLast: c, photocopyLumps: lumps });
  for (const f of faults) f.from = Math.round(Math.min(...(views.length ? views : [{ x: 0, z: 0 }]).map((v) => Math.hypot(v.x - f.at[0], v.z - f.at[2]))));
  for (const k of Object.keys(c.counted)) c.counted[k] = Math.round(c.counted[k]);
  return { faults, counted: c.counted, took, trouble };
}
let last: Checks | null = null;
/** Pictures of the finds that `which` picks out of the last check. */
export function sketches(a: App, faults: Fault[], which: number[]): string[] { return which.map((i) => sketch(a, last!.soup, faults[i], (x, z) => last!.floor(x, z), (x, z) => last!.shown(x, z), (x, z) => last!.top(x, z))); }
Object.assign(globalThis, { photocopyFaults: check, photocopySketches: sketches });
