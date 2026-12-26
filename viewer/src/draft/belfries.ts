// GOTHIC TOWERS IN A ROUGH COPY. The map says where the towers of a great church stand, how high each stage of them is and what they end in; what makes them Gothic
// it leaves to whoever builds them: buttresses at the corners that step back as they rise, tall pointed openings in pairs with their boards inside them, a string course
// at every stage, a pierced parapet and pinnacles against the sky. (Rouen's Butter Tower was a plain cream box with gray strips laid across its windows.)
import { Mesh, BLANK, IRON, LEVEL, LOUVRE, PITCHED, TRIM, type Pt } from './houses-mesh';
import { offset, type House } from './houses-raise';
import { bodies, cross, gothic, mended } from './cathedral';
import { clock, famed, flyer, helm, helmed, type Helm } from './helms';
import { storied } from './storied';

const STONE = 19, PLASTER = new Set([10, 11, 12, 13, 14, 15, 16]);
/** What a tower of a church is told, once all of them are known: whether another stage stands on it, and what its spire is made of. */
export interface Belfry { /** the share of its top that the next stage takes up */ borne: number; /** a spire one sees the sky through */ open: '' | 'iron' | 'stone'; /** a slate cap that swings out over its eaves */ bell: boolean;
  /** a crown the town is known by (helms.ts) */ helm?: Helm; clock?: boolean; /** arches the sky might be seen through, one to a side */ airy?: boolean; /** the outline whose corners' turrets hold it up with flying arches */ struts?: number[];
  /** a black dial before its openings */ dial?: boolean; /** it belongs to a tower that goes on above it: windows with tracery, for the bells hang higher up */ glazed?: boolean; /** a spire that stands in from the wall: how wide its foot is, and whether it wears a collar of spikes */ inset?: [number, number] }

/** Where churches were built Gothic, or built on in that manner. */
const LANDS = /^(FR|BE|LU|NL|GB|IE|DE|CH|CZ|NO|DK|SE|FI|EE|LV|US|CA|AU|NZ)$/;
/** Spires of open work: latitude, longitude, stone or iron. */
/** How high their tips stand over the street, where the map stops short. */
const TIPS: readonly (readonly [number, number, number])[] = [[48.5818, 7.7511, 142]];
const OPEN: readonly (readonly [number, number, 'iron' | 'stone'])[] = [[49.4402, 1.095, 'iron'], [47.9955, 7.8529, 'stone'], [48.3985, 9.9925, 'stone'], [50.9413, 6.9583, 'stone'], [48.5818, 7.7511, 'stone'], [47.5565, 7.5925, 'stone'], [49.0195, 12.0983, 'stone'], [46.9472, 7.4511, 'stone'], [42.3407, -3.7044, 'stone']];
/** The slate country from the Eifel and the Mosel to the Sauerland and Hesse, whose church towers wear curved hoods. */
const HOODS = (lat: number, lon: number): boolean => lat > 49.4 && lat < 51.7 && lon > 5.9 && lon < 9.6;

/** Stone that a railway and a century of coal have blackened, how much of its light is left. */
const SOOTY: readonly (readonly [number, number, number])[] = [[50.9413, 6.9583, 0.085], [48.2085, 16.3731, 0.6], [50.0909, 14.4005, 0.6]];
const soot = (la: number, lo: number): number => SOOTY.find(([a, b]) => Math.abs(a - la) < 0.0009 && Math.abs(b - lo) < 0.0014)?.[2] ?? 1;
/** The outline of such a hood: how broad, how high. */
export const HOOD: readonly Pt[] = [[1.06, 0], [0.86, 0.1], [0.74, 0.24], [0.66, 0.4], [0.5, 0.55], [0.26, 0.68], [0.15, 0.78], [0.05, 0.95], [0, 1]];
/** Tells every church tower among the houses what it is. `at` gives latitude and longitude of the middle. */
export function belfries(all: House[], cc: string, lat: number, lon: number): void {
  // (elsewhere only the few churches that are known to be Gothic, or for their towers)
  const wide = LANDS.test(cc) || (cc === 'RO' && lat > 45.3 && lat < 47.4 && lon > 23 && lon < 26.3), known = wide ? [] : [...famed(lat, lon), ...bodies(lat, lon)], ours = (h: House): boolean => wide || known.some(([x, z]) => Math.hypot(h.x - x, h.z - z) < 110);
  if (!wide && !known.length) return;
  const some = all.filter((h) => ours(h) && h.use === 'church' && !h.fort && !h.ward && h.far < 2 && h.area > 4 && h.area < 620 && h.rings.length === 1 && h.edges.length > 3 && h.edges.length < (h.area > 200 ? 64 : 34) && compact(h)), whole = all.filter((h) => ours(h) && h.use === 'church' && !h.fort && !h.ward && h.far < 2 && h.area > 2), k = 111195 * Math.cos((lat * Math.PI) / 180);
  if (some.length > 3) { const was = all.length; mended(all, whole); if (all.length < was) some.splice(0, some.length, ...some.filter((h) => all.includes(h))); }
  // the same tower told twice: once as it is, and once more as a plain shaft up to its tip or as slices of its spire (Cologne). Only the first is raised
  const twice = new Set<House>();
  for (const o of some) if (o.hung && o.roof === 'pyramidal' && o.rise > 2 * Math.sqrt(o.area)) for (const h of all) {
    if (h === o || Math.hypot(o.x - h.x, o.z - h.z) > 3 || h.area > o.area * 1.6) continue;
    const top = h.ground + h.eave, from = o.ground + o.eave;
    if (h.hung && (h.foot > from || (h.foot > o.foot - 3 && h.area < 0.2 * o.area && h.rise > 0.5 * o.rise))) twice.add(h);
    else if (!h.hung && top > from - 0.5 * (from - o.foot)) { h.eave = Math.max(3, o.foot - h.ground); h.rise = 0; h.roof = 'flat'; }
  }
  if (twice.size) all.splice(0, all.length, ...all.filter((h) => !twice.has(h)));
  const towers: House[] = [];
  for (const h of some) {
    if (twice.has(h)) continue;
    const body = h.ground + h.eave - h.foot, across = Math.sqrt(h.area);
    // (the foot of a great tower is a stage of it, however low, if others stand on it)
    const bears = h.area > 150 && some.some((o) => o !== h && o.hung && !twice.has(o) && o.area > 0.3 * h.area && Math.abs(o.foot - (h.ground + h.eave)) < 3 && Math.hypot(o.x - h.x, o.z - h.z) < 3);
    if (!bears && h.area > 330 && !(h.hung && h.foot > h.ground + 9) && !(body > 2.6 * across && h.edges.length < 13)) continue;
    if (!bears && (h.hung ? h.foot - h.ground < 9 || (body < 3 && h.rise < 2.6 * across) : body + h.rise < 16 || body < 1.7 * across)) continue;
    if (!/^(flat|hipped|pyramidal|gabled)$/.test(h.roof)) continue;
    let borne = 0;
    for (const o of some) if (o !== h && o.hung && Math.abs(o.foot - (h.ground + h.eave)) < 2.6 && Math.hypot(o.x - h.x, o.z - h.z) < across * 0.45) borne = Math.max(borne, o.area / h.area);
    const la = lat - h.z / 111195, lo = lon + h.x / k, work = OPEN.find(([a, b]) => Math.abs(a - la) < 0.0008 && Math.abs(b - lo) < 0.0012)?.[2] ?? '', steep = h.roof === 'pyramidal' && h.rise > (work ? 1.7 : 2.6) * across;
    const open = steep && (h.hung || h.rise > 25) ? work : '';
    // a stage with nothing under it that the map knows of: a tower stands on the ground (Chartres' north one hung over the roof)
    if (h.hung) {
      let under = h.base - 0.4;
      for (const o of all) if (o !== h && o.use === 'church' && Math.abs(o.x - h.x) < 90 && Math.abs(o.z - h.z) < 90 && o.foot < h.foot - 2 && within(o.rings[0], h.x, h.z)) {
        if (o.area < 3 * h.area && o.roof !== 'gabled' && Math.hypot(o.x - h.x, o.z - h.z) < 3) { o.roof = 'flat'; o.rise = 0; } // (what bears a tower ends in no point)
        under = Math.max(under, Math.min(h.foot, o.ground + o.eave + (o.hung ? 0 : o.rise)));
      }
      if (under < h.foot - 3) h.foot = under;
    }
    towers.push(h);
    const tall = h.ground + h.eave - h.foot, tip = open && across > 7 ? TIPS.find(([a, b]) => Math.abs(a - la) < 0.0008 && Math.abs(b - lo) < 0.0012)?.[2] : undefined; if (tip) h.rise = Math.max(h.rise, tip - h.eave);
    h.belfry = { borne, open, ...(open === 'stone' && h.hung && h.edges.length > 6 && tall > 24 ? { airy: true } : {}), /* (Strasbourg's octagon is four stairs and eight arches, and the sky between them) */ bell: !steep && h.roof === 'pyramidal' && borne === 0 && across > 3.4 && HOODS(la, lo) };
  }
  // a pointed roof of which nobody told how high it is, is part of the height that is told; and between the Rhine and the Baltic a church tower ends in one whatever the map leaves out
  // (Saint James's in Rothenburg stood there with the flat tops of Notre-Dame)
  for (const h of towers) if (!h.hung && h.rise < 0.5 && h.belfry!.borne === 0 && !h.belfry!.open && h.area < 200 && (h.roof === 'pyramidal' || (h.roof !== 'flat' && /^(DE|AT|CH|LI|CZ|SK|PL|DK|SE|NO|FI|EE|LV|LT|LU|SI|HU|RO)$/.test(cc)))) {
    const up = Math.min(0.4 * h.eave, 2.9 * Math.sqrt(h.area)); h.eave -= up; h.rise = up; h.roof = 'pyramidal'; if (HOODS(lat - h.z / 111195, lon + h.x / k)) h.belfry!.bell = true;
  }
  helmed(towers, some, cc, lat, lon);
  // limestone that has stood six hundred years in the rain is gray: cream is what a plastered parish church is painted, and white is no cathedral at all
  const great = towers.filter((t) => t.ground + t.eave + t.rise - t.base > 55);
  // its porches and the piers beside its doors are of its stone, and no little houses of their own
  for (const h of all) if (!h.belfry && h.area < 130 && (h.use === 'church' || h.area < 40)) {
    const t = great.find((o) => o.area > 60 && Math.hypot(o.x - h.x, o.z - h.z) < 0.5 * Math.sqrt(o.area) + (h.use === 'church' ? 26 : 5));
    if (t) { for (const i of [0, 1, 2, 3, 8, 9, 10]) h.facts[i] = t.facts[i]; h.facts[15] = 3; h.use = 'church'; h.towered = true; }
  }
  for (const h of all) if (h.use === 'church' && towers.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 110)) {
    const f = h.facts, lum = (o: number): number => 0.3 * f[o] + 0.59 * f[o + 1] + 0.11 * f[o + 2];
    if (f[3] !== STONE && PLASTER.has(f[3]) && lum(0) > 0.5 && great.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 110)) f[3] = STONE;
    if (f[3] === STONE) for (const o of [0, 8]) {
      const v = lum(o), cream = f[o] / Math.max(f[o + 2], 0.01), w = Math.min(v * 0.8, o ? 0.46 : 0.4) * soot(lat - h.z / 111195, lon + h.x / k);
      if (cream > 2.3 || v < 0.25) continue; // (red sandstone stays red)
      [1.03, 0.995, 0.9].forEach((q, i) => { f[o + i] = f[o + i] * 0.25 * (w / v) + w * q * 0.75; });
    }
  }
  for (const h of all) if (h.use === 'church' && !h.belfry && h.far < 2) {
    if (towers.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 70 && t.ground + t.eave + t.rise > h.ground + h.eave)) { h.towered = true; if (h.facts[23] > 1.5 && great.some((t) => Math.hypot(t.x - h.x, t.z - h.z) < 110)) h.facts[23] = 3; } // (and its windows are pointed like those of its towers)
    else h.hooded = HOODS(lat - h.z / 111195, lon + h.x / k);
  }
  // (a tower of forty metres on a church of two thousand square metres is a minster's: York. South of the Main and in Austria such a one is as a rule baroque, unless it ends in a steep spire)
  const flat = /^(FR|BE|LU|NL|GB|IE|US|CA|AU|NZ)$/.test(cc), minster = towers.filter((t) => { const high = t.ground + t.eave + t.rise - t.base; return !t.belfry!.clock && !t.belfry!.bell && (flat || t.belfry!.open || t.rise > 1.8 * Math.sqrt(t.area)) && (high > 55 || (high > 34 && whole.some((h) => h.area > 1500 && Math.hypot(t.x - h.x, t.z - h.z) < 80))); });
  gothic(all, minster, lat, lon, /^(FR|ES|BE)$/.test(cc), !wide || (cc === 'DE' && lat < 48.6) || (cc === 'FR' && lat < 45));
  for (const t of towers) if (minster.some((o) => o !== t && Math.hypot(o.x - t.x, o.z - t.z) < 14 && o.ground + o.eave > t.ground + t.eave + 8)) t.belfry!.glazed = true;
  storied(towers, all, cc, lat, lon);
}
function within(p: number[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) on = !on;
  return on;
}
/** As broad as it is deep, more or less. */
function compact(h: House): boolean {
  let far = 0;
  for (const e of h.edges) far = Math.max(far, Math.hypot(e.x - h.x, e.z - h.z));
  return far * far < 0.95 * h.area;
}

/** A pointed opening on a wall: dark behind, boards in it, a moulding round it that stands out. `p` gives the place `u` along the wall and `o` before it. */
export function lancet(M: Mesh, p: (u: number, o: number) => Pt, mid: number, half: number, y0: number, y1: number, boards: boolean, fine: boolean, dark = false): void {
  const spring = y1 - 1.73 * half, n = fine ? 6 : 4, arch = (s: number, w: number): number => spring + Math.sqrt(Math.max(0, 4 * w * w - (w + Math.abs(s)) ** 2)), rim = Math.min(0.3, half * 0.32), w = half + rim;
  const strip = (a: number, b: number, lo: [number, number], hi: [number, number], o: number, kind: number): void => { const A = p(mid + a, o), B = p(mid + b, o); M.upright(A[0], A[1], B[0], B[1], lo[0], hi[0], hi[1], kind, 0, 0, lo[1]); };
  for (let i = 0; i < n; i++) {
    const a = -half + (2 * half * i) / n, b = a + (2 * half) / n;
    strip(a, b, [y0, y0], [arch(a, half), arch(b, half)], 0.02, M.glass);
    const c = -w + (2 * w * i) / n, d = c + (2 * w) / n, inner = (s: number): number => (Math.abs(s) < half ? arch(s, half) : spring);
    strip(c, d, [inner(c), inner(d)], [arch(c, w), arch(d, w)], 0.2, TRIM);
  }
  const [ux, uz] = ((): Pt => { const a = p(0, 0), b = p(1, 0); return [b[0] - a[0], b[1] - a[1]]; })();
  for (const s of [-1, 1]) { const c = p(mid + s * (half + rim / 2), 0.08); M.box(c[0], c[1], ux, uz, rim / 2, 0.12, y0 - 0.1, spring + 0.02, TRIM); }
  const sill = p(mid, 0.12); M.box(sill[0], sill[1], ux, uz, w + 0.08, 0.2, y0 - 0.32, y0, TRIM);
  if (fine && half > 0.45) { const c = p(mid, 0.07); M.box(c[0], c[1], ux, uz, 0.075, 0.06, y0, spring + half * 0.9, TRIM); } // a mullion
  if (boards) for (let y = y0 + 0.35; y < spring + half * 0.7; y += fine ? 0.62 : 1.2) strip(-half * (y > spring ? 0.72 : 1), half * (y > spring ? 0.72 : 1), [y, y], [y + 0.24, y + 0.24], 0.055, dark ? BLANK : LOUVRE); // (in a church black with soot they are as black as its walls)
}
/** A wall with one tall arch in it that is truly open: the sky shows through it and through the one across. */
function opened(M: Mesh, p: (u: number, o: number) => Pt, L: number, half: number, y: number, y0: number, y1: number, end: number): void {
  const n = 8, mid = L / 2, spring = y1 - 1.73 * half, arch = (s: number): number => spring + Math.sqrt(Math.max(0, 4 * half * half - (half + Math.abs(s)) ** 2)), deep = 0.9;
  const sheet = (u0: number, u1: number, v0: number, w0: number, v1: number, o: number, kind = BLANK): void => { const a = p(o < 0 ? u1 : u0, o), b = p(o < 0 ? u0 : u1, o); M.upright(a[0], a[1], b[0], b[1], o < 0 ? w0 : v0, v1, v1, kind, 0, 0, o < 0 ? v0 : w0); };
  for (const o of [0, -deep]) { // its outside, and its inside, which one sees through the arch across
    const k = o ? deep * 0.42 : 0;
    sheet(k, mid - half, y, y, end, o); sheet(mid + half, L - k, y, y, end, o); sheet(mid - half, mid + half, y, y, y0, o);
    for (let i = 0; i < n; i++) { const s = -half + (2 * half * i) / n, t = s + (2 * half) / n; sheet(mid + s, mid + t, arch(s), arch(t), end, o); }
  }
  const [a, b, c, d] = [p(mid - half, 0), p(mid - half, -deep), p(mid + half, -deep), p(mid + half, 0)];
  M.upright(b[0], b[1], a[0], a[1], y0, spring, spring, BLANK); M.upright(d[0], d[1], c[0], c[1], y0, spring, spring, BLANK);
  M.flat4([[a[0], y0, a[1]], [d[0], y0, d[1]], [c[0], y0, c[1]], [b[0], y0, b[1]]], 0, 1, 0, TRIM);
  for (let i = 0; i < n; i++) { const s = -half + (2 * half * i) / n, t = s + (2 * half) / n, [e, f, g, h] = [p(mid + s, 0), p(mid + t, 0), p(mid + t, -deep), p(mid + s, -deep)], l = Math.hypot(t - s, arch(t) - arch(s)), nx = (arch(t) - arch(s)) / l, ux = (d[0] - a[0]) / (2 * half), uz = (d[1] - a[1]) / (2 * half); M.flat4([[h[0], arch(s), h[1]], [g[0], arch(t), g[1]], [f[0], arch(t), f[1]], [e[0], arch(s), e[1]]], nx * ux, -(t - s) / l, nx * uz, BLANK); }
  // a moulding round it, and one slender shaft up the middle
  const [ux, uz] = [(d[0] - a[0]) / (2 * half), (d[1] - a[1]) / (2 * half)];
  for (const s of [-1, 1]) { const q = p(mid + s * (half + 0.16), 0.06); M.box(q[0], q[1], ux, uz, 0.14, 0.12, y0 - 0.2, spring, TRIM); }
  const q = p(mid, -0.4); M.box(q[0], q[1], ux, uz, 0.12, 0.12, y0, spring + half * 1.2, TRIM); const r = p(mid, -0.4); M.box(r[0], r[1], ux, uz, half, 0.1, y0 + (spring - y0) * 0.5, y0 + (spring - y0) * 0.5 + 0.3, TRIM);
}
/** Does a wall that looks this way look towards a corner of the stage below? */
const cornered = (p: number[] | undefined, h: House, nx: number, nz: number): boolean => !!p && Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2] - h.x, p[i * 2 + 1] - h.z]).some(([x, z]) => (x * nx + z * nz) / (Math.hypot(x, z) || 1) > 0.86);
/** Is this one of the four sides of a tower that look the way its longest wall runs, or across it? */
function turned(h: House, ring: number[], dx: number, dz: number): boolean {
  if (ring.length < 14) return true;
  const e = h.edges.reduce((a, b) => (b.L > a.L + 0.3 ? b : a)), c = Math.abs(e.dx * dx + e.dz * dz);
  return c < 0.2 || c > 0.98;
}
/** A pinnacle: a square shaft with a steep cap and a knob. */
export function pinnacle(M: Mesh, x: number, z: number, dx: number, dz: number, q: number, y: number, tall: number): void {
  M.box(x, z, dx, dz, q, q, y - 0.4, y + tall * 0.34, TRIM);
  M.box(x, z, dx, dz, q * 1.22, q * 1.22, y + tall * 0.34, y + tall * 0.38, TRIM);
  M.turned(x, z, [[q * 1.15 * Math.SQRT2, y + tall * 0.38], [q * 0.16, y + tall * 0.94], [q * 0.42, y + tall * 0.96], [0, y + tall]], 4, TRIM, Math.atan2(dz, dx) + Math.PI / 4);
}

/** The tower, instead of the walls and the roof that a house has. Returns how high it is. */
export function belfry(M: Mesh, h: House, told: Belfry): number {
  const top = h.ground + h.eave, across = Math.sqrt(h.area), H = top - h.foot, fine = h.far === 0, turret = across < 3.6, n = h.edges.length, square = n < 6;
  const stages = turret || told.airy ? 1 : Math.max(1, Math.min(5, Math.round(H / (across * 1.25)))), step = square ? Math.min(0.32, across * 0.028) : 0.12, core = h.hung ? -Math.min(0.35, across * 0.03) : 0;
  let y = h.hung ? h.foot - 1.4 : h.foot; // (down to where the stage below ends, whatever the map leaves between them)
  for (let s = 0; s < stages; s++) {
    const out = core + (stages - 1 - s) * step, ring = offset(h.rings[0], () => out), y1 = s + 1 === stages ? top : h.foot + (H * (s + 1)) / stages, m = ring.length / 2, tall = y1 - y;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a: Pt = [ring[i * 2], ring[i * 2 + 1]], b: Pt = [ring[j * 2], ring[j * 2 + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, at = (u: number, o: number): Pt => [a[0] + dx * u - dz * o, a[1] + dz * u + dx * o];
      if (!told.airy) M.upright(a[0], a[1], b[0], b[1], y, y1, y1, BLANK);
      M.ledge(a, b, y1 - 0.42, y1 - 0.12, 0.2);
      if (fine) M.ledge(a, b, y1 - 0.58, y1 - 0.42, 0.1);
      const q = square ? Math.min(1.1, across * 0.075) + 0.2 : 0.1, clear = L - 2 * q, last = s + 1 === stages, low = !h.hung && s === 0, lights = clear > 4.6 ? 2 : clear > 1.1 ? 1 : 0;
      if (!lights || tall < 3.2 || (low && y1 - h.ground < 7)) continue;
      const solid = !h.hung && stages > 2 && s < stages * 0.4, half = Math.min(1.25, (clear / lights) * (turret ? (told.glazed ? 0.4 : 0.3) : solid ? 0.1 : told.glazed ? 0.32 : 0.22)), y2 = y1 - Math.max(0.9, tall * 0.1), y0 = told.airy ? y + tall * (tall > 24 ? 0.14 : 0.36) : Math.max(y + Math.max(1, tall * (solid ? 0.5 : last ? 0.16 : 0.24)), low ? h.ground + 5 : -1e9); // (its foot is nearly solid, with slits for the stair)
      if (y2 - y0 < 3.4 * half) continue;
      if (told.airy) { opened(M, at, L, Math.min(1.6, L * 0.3), y, y0, y2, y1); if (told.clock && !cornered(told.struts, h, -dz, dx)) clock(M, at, L / 2, y + tall * 0.22, Math.min(L * 0.46, tall * 0.1)); continue; }
      for (let c = 0; c < lights; c++) lancet(M, at, q + (clear * (c + 0.5)) / lights, half, y0, y2, !told.glazed, fine, 0.3 * h.facts[0] + 0.59 * h.facts[1] + 0.11 * h.facts[2] < 0.2);
      if (told.dial && last && turned(h, ring, dx, dz)) clock(M, (u, o) => at(u, o + 0.32), L / 2, h.foot + (top - h.foot) * 0.36, Math.min(L * 0.4, H * 0.2));
      if (last && lights > 1 && fine) for (const u of [0, 0.5, 1]) { const c = at(q + clear * u, 0.1); M.box(c[0], c[1], dx, dz, 0.13, 0.16, y0 - 0.3, y1 - 0.4, TRIM); } // thin shafts between them
    }
    if (square) for (let i = 0; i < m; i++) { // the buttresses, one on each side of every corner, and the weathering where they step back
      const o = (i + m - 1) % m, j = (i + 1) % m, x = ring[i * 2], z = ring[i * 2 + 1], q = Math.min(1.1, across * 0.075) * (1 + 0.16 * (stages - 1 - s));
      for (const [px, pz] of [[ring[j * 2], ring[j * 2 + 1]], [ring[o * 2], ring[o * 2 + 1]]] as Pt[]) {
        const L = Math.hypot(px - x, pz - z);
        if (L < 2.2 || across < 4.5) continue;
        const dx = (px - x) / L, dz = (pz - z) / L, side = px === ring[j * 2] && pz === ring[j * 2 + 1] ? 1 : -1, nx = -dz * side, nz = dx * side, c: Pt = [x + dx * q * 0.55 + nx * q * 0.45, z + dz * q * 0.55 + nz * q * 0.45];
        M.box(c[0], c[1], dx, dz, q * 0.55, q * 0.62, y, y1 - tall * 0.12, BLANK, TRIM);
        M.box(c[0] - nx * q * 0.2, c[1] - nz * q * 0.2, dx, dz, q * 0.48, q * 0.5, y1 - tall * 0.12, y1 - 0.1, BLANK, TRIM);
      }
    }
    if (s + 1 < stages) M.level([ring], y1 - 0.12, TRIM);
    y = y1;
  }
  const ring = offset(h.rings[0], () => core), m = ring.length / 2;
  M.level([ring], top, LEVEL);
  let peak = top;
  // ---- the parapet and the pinnacles; none where the next stage takes up all of the top
  if (told.borne < 0.86 && !turret && H > 3) {
    const tall = Math.min(1.5, 0.7 + across * 0.05), inner = offset(ring, () => -0.16);
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a: Pt = [inner[i * 2], inner[i * 2 + 1]], b: Pt = [inner[j * 2], inner[j * 2 + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.6) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, posts = Math.max(1, Math.round(L / (fine ? 0.62 : 1.5)));
      M.box(cx, cz, dx, dz, L / 2, 0.13, top, top + 0.22, TRIM); M.box(cx, cz, dx, dz, L / 2, 0.13, top + tall - 0.2, top + tall, TRIM);
      for (let k = 0; k < posts; k++) { const u = (L * (k + 0.5)) / posts; M.box(a[0] + dx * u, a[1] + dz * u, dx, dz, 0.11, 0.1, top + 0.2, top + tall - 0.18, TRIM); }
      if (square && L > 6 && told.borne === 0) pinnacle(M, cx, cz, dx, dz, 0.3, top + tall * 0.4, across * 0.32);
    }
    peak = top + tall;
  }
  if (!turret && H > 3) for (let i = 0; i < m; i++) { // one on every corner
    const j = (i + 1) % m, L = Math.hypot(ring[j * 2] - ring[i * 2], ring[j * 2 + 1] - ring[i * 2 + 1]) || 1, q = square ? Math.min(0.75, Math.max(0.3, across * 0.055)) : 0.24, k = 1 - (q * 0.7 * Math.SQRT2) / Math.max(1, Math.hypot(ring[i * 2] - h.x, ring[i * 2 + 1] - h.z)), tall = square ? Math.max(2.6, across * 0.44) : across * 0.34;
    if (m > 9 && i % 2) continue;
    pinnacle(M, h.x + (ring[i * 2] - h.x) * k, h.z + (ring[i * 2 + 1] - h.z) * k, (ring[j * 2] - ring[i * 2]) / L, (ring[j * 2 + 1] - ring[i * 2 + 1]) / L, q, top, tall);
    peak = Math.max(peak, top + tall);
  }
  if (told.struts) for (let i = 0; i < told.struts.length; i += 2) { // held from the corners of the stage below
    const x = h.x + (told.struts[i] - h.x) * 0.9, z = h.z + (told.struts[i + 1] - h.z) * 0.9, d = Math.hypot(x - h.x, z - h.z) || 1, dx = (x - h.x) / d, dz = (z - h.z) / d, q = across * 0.085, y = h.foot;
    M.box(x, z, dx, dz, q, q, y - 0.5, y + across * 0.62, BLANK, TRIM); pinnacle(M, x, z, dx, dz, q * 0.92, y + across * 0.62, across * 0.62);
    flyer(M, [x, y + across * 0.5, z], [h.x + dx * across * 0.5, y + across * 0.86, h.z + dz * across * 0.5], q * 0.5, 0.5);
  }
  if (told.helm) peak = Math.max(peak, helm(M, h, told.helm));
  else if (h.rise > 0.5 && h.roof === 'pyramidal') peak = Math.max(peak, spire(M, h, told, offset(h.rings[0], () => core - (turret || told.bell ? -0.15 : told.inset ? (across / 2) * (1 - told.inset[0]) : told.open ? Math.min(0.9, across * 0.09) : 0.35)), top));
  return peak;
}

/** What it ends in: a steep cap, a curved hood of slate, or a cage of ribs that the sky shows through. */
export function spire(M: Mesh, h: House, told: Belfry, ring: number[], top: number): number {
  const m = ring.length / 2, tip = top + h.rise, at = (i: number, t: number, k = 1 - t): [number, number, number] => [h.x + (ring[(i % m) * 2] - h.x) * k, top + h.rise * t, h.z + (ring[(i % m) * 2 + 1] - h.z) * k];
  const face = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], kind: number): void => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0] || c[0] - a[0], d[1] - a[1], d[2] - a[2] || c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const x = (a[0] + b[0]) / 2 - h.x, z = (a[2] + b[2]) / 2 - h.z, s = (n[0] * x + n[2] * z < 0 ? -1 : 1) / (Math.hypot(n[0], n[1], n[2]) || 1);
    M.flat4([a, b, c, d], n[0] * s, n[1] * s, n[2] * s, kind, Math.hypot(u[0], u[2]), Math.hypot(v[0], v[1], v[2]));
  };
  if (told.open) {
    const kind = told.open === 'iron' ? IRON : TRIM, rib = Math.max(0.14, Math.sqrt(h.area) * (told.open === 'iron' ? 0.022 : 0.04)), rings = Math.max(6, Math.round(h.rise / 4.6)), mid: number[] = [];
    // the levels lie closer together as it narrows
    for (let s = 0; s <= rings; s++) mid.push(0.97 * (1 - (1 - s / rings) ** 1.25));
    for (let i = 0; i < m; i++) {
      const e = at(i + 1, 0), f = at(i, 0), L = Math.hypot(e[0] - f[0], e[2] - f[2]) || 1, ux = (e[0] - f[0]) / L, uz = (e[2] - f[2]) / L;
      const bar = (a: [number, number, number], b: [number, number, number], w: number): void => { // a flat bar with a side to it, seen from within and from without
        const lx = b[0] - a[0], ly = b[1] - a[1], lz = b[2] - a[2], l = Math.hypot(lx, ly, lz) || 1, along = (lx * ux + lz * uz) / l, px = ux - along * (lx / l), py = -along * (ly / l), pz = uz - along * (lz / l), pl = Math.hypot(px, py, pz);
        const [sx, sy, sz] = pl > 0.2 ? [(px / pl) * w, (py / pl) * w, (pz / pl) * w] : [0, w, 0], q = [[a[0] - sx, a[1] - sy, a[2] - sz], [a[0] + sx, a[1] + sy, a[2] + sz], [b[0] + sx, b[1] + sy, b[2] + sz], [b[0] - sx, b[1] - sy, b[2] - sz]] as [number, number, number][];
        M.flat4(q, -uz, 0.1, ux, kind); M.flat4([q[1], q[0], q[3], q[2]], uz, 0.1, -ux, kind);
      };
      for (let s = 0; s < rings; s++) {
        const a = at(i, mid[s]), b = at(i + 1, mid[s]), c = at(i + 1, mid[s + 1]), d = at(i, mid[s + 1]), w = rib * (1 - 0.6 * mid[s]);
        bar(a, d, w * 1.5); bar(b, c, w * 1.5); bar(a, b, w);
        if (h.far === 0 && L * (1 - mid[s]) > 0.9) { const g: [number, number, number] = [(d[0] + c[0]) / 2, d[1], (d[2] + c[2]) / 2]; bar(a, g, w * 0.7); bar(b, g, w * 0.7); }
      }
    }
    M.turned(h.x, h.z, [[rib * 1.6, top + h.rise * 0.02], [rib * 1.2, top + h.rise * 0.9], [0, top + h.rise * 0.97]], 8, kind); // the stair up its middle
    if (told.open === 'stone') {
      cross(M, h.x, h.z, h.way[0], h.way[1], tip - h.rise * 0.045, Math.max(1.2, Math.sqrt(h.area) * 0.13));
      for (let i = 0; i < m; i++) for (let s = 1; s < rings * (h.far ? 1 : 2); s++) { const t = mid[rings] * (1 - (1 - s / (rings * (h.far ? 1 : 2))) ** 1.25), c = at(i, t); M.turned(c[0], c[2], [[0, c[1] - rib], [rib * 1.7, c[1] + rib * 0.6], [0, c[1] + rib * 1.8]], 4, kind); } // crockets up every rib
    }
    return tip;
  }
  const line: readonly Pt[] = told.bell ? HOOD : [[1.05, 0], [0.93, 0.05], [0, 1]]; // (a cap flares out a little over its eaves)
  for (let s = 0; s + 1 < line.length; s++) for (let i = 0; i < m; i++) face(at(i, line[s][1], line[s][0]), at(i + 1, line[s][1], line[s][0]), at(i + 1, line[s + 1][1], line[s + 1][0]), at(i, line[s + 1][1], line[s + 1][0]), PITCHED);
  if (told.inset?.[1]) for (let i = 0; i < m; i++) { // a crown of spikes half way up
    const a = at(i, 0.46, 0.8), b = at(i + 1, 0.46, 0.8), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    M.box((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (b[0] - a[0]) / l, (b[2] - a[2]) / l, l / 2, 0.16, a[1] - 0.3, a[1] + 0.35, TRIM);
    M.turned(a[0], a[2], [[0.2, a[1] + 0.3], [0.13, a[1] + 1.1], [0.24, a[1] + 1.25], [0, a[1] + 3.2]], 6, TRIM);
  }
  const l = Math.max(0.5, Math.sqrt(h.area) * 0.1), r = Math.max(0.06, l * 0.06);
  M.box(h.x, h.z, h.way[0], h.way[1], r, r, tip - 0.3, tip + l * 2, IRON); M.box(h.x, h.z, h.way[0], h.way[1], l * 0.55, r, tip + l * 1.25, tip + l * 1.25 + r * 2, IRON);
  return tip + l * 2;
}
