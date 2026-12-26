// THE PLAN OF A CHURCH: what shape.ts saw in the outline, turned into the parts a church is built of. A high vessel runs from the front to the altar, an arm may cross it,
// aisles lie lower at its sides, an apse or a straight wall ends it, towers stand where the map or the habit of the land puts them, and whatever else is within the outline
// (sacristies, cloisters, houses) is an annex. Heights come from the map's pieces, from what is told of the building, or from its width by the measure of its age and land.
// All in the church's own frame: s from the front inward, t to the right (shape.ts `to` and `from`).
import { clamp, mix, type P2 } from './work';
import type { Brief } from './brief';
import type { Site } from './site';
import { area, from, inside, near, tidy, to, type Frame, type Shape, type Tooth } from './shape';
/** The true height of a helm, in widths of its tower, from what one sees of it out of the street: its foot stands back behind the edge of the shaft and is hidden. */
export const helmed = (cap: number): number => cap * 1.08 + 0.32;
/** How its towers end, if its photograph told (eye.ts). */
const ringed = (r: ArrayLike<number>): number => { let a = 0; for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(a) / 2; };
/** How wide the greatest dome is that the map shows on a church's body (a tower's cap is no such dome), 0 without one. */
export const mapDome = (s: Site): number => s.pieces.reduce((most, p) => { if (!/^dome$/.test(p.roof ?? '')) return most; const a = ringed(p.rings[0]), d = Math.sqrt((a * 4) / Math.PI); return d > 6 && d > Math.sqrt(ringed(s.rings[0])) * 0.16 && (!p.high || p.high < d * 3.5) ? Math.max(most, d) : most; }, 0);
export const capOf = (s: Site): 'spire' | 'flat' | 'dome' | null => { const q = s.known?.says ?? []; return q.includes('pointed spires') ? 'spire' : q.includes('flat-topped towers') ? 'flat' : q.includes('domed towers') ? 'dome' : (s.known?.rises?.sure ?? 0) > 0.7 ? (s.known!.rises!.cap > 1.9 ? 'spire' : s.known!.rises!.cap < 0.3 ? 'flat' : null) : null; };
export interface PlanTower { s: number; t: number; /** half its side */ r: number; /** how high its walls go, before any spire */ shaft: number; /** the highest tip */ top: number; kind: 'west' | 'twin' | 'cross' | 'side' | 'alone'; round: boolean; roof?: string; /** the map has it, not only habit */ told: boolean }
/** A stretch of the high vessel. */
export interface Span { s0: number; s1: number; /** half its width */ n: number }
export interface Plan {
  f: Frame; S: Shape;
  /** where the front wall of the high vessel stands (behind a tower that stands before it) */ front: number;
  /** half the width of the nave, and of everything under the church's own roofs */ n: number; half: number;
  /** aisles on each side; chapels between the buttresses beyond them */ aisles: 0 | 1 | 2; chapels: boolean;
  nave: Span; choir: Span | null;
  /** the high arm: s0 to s1, reaching so far to the left and right */ arm: { s0: number; s1: number; left: number; right: number } | null;
  /** the end of the high vessel as corners in (s, t) from its left to its right; `walk` an ambulatory goes round it */ apse: { s: number; r: number; line: P2[]; round: boolean; walk: boolean } | null; /** the last s of the high vessel */ back: number;
  /** eaves over the ground: aisles, high vessel, annexes; how much its roof rises over them; the choir's eave */ low: number; high: number; annex: number; rise: number; choirHigh: number; apseHigh: number;
  /** where the bays part along the nave and along the choir */ bays: number[]; choirBays: number[]; /** the usual length of one */ bay: number;
  towers: PlanTower[];
  /** rings in x z, left to right as seen from outside: the church's low body (aisles, chapels), the whole outline without its teeth, the high parts */ body: P2[]; all: P2[]; holes: P2[][]; vessel: P2[]; cross: P2[] | null;
  /** is a lot of the outline no church */ complex: boolean; teeth: Tooth[];
  /** the highest told top of a tower or spire, if any */ told: number;
}

/** Cuts a ring by the line a·s + b·t ≤ c. */
export const cut = (r: readonly P2[], a: number, b: number, c: number): P2[] => { const o: P2[] = [], d = (p: P2): number => a * p[0] + b * p[1] - c; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], x = d(p), y = d(q); if (x <= 0) o.push(p); if (x < 0 !== y < 0 && Math.abs(x - y) > 1e-9) { const k = x / (x - y); if (k > 1e-6 && k < 1 - 1e-6) o.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } } return o; };
const mid = (v: readonly number[]): number => (v.length ? [...v].sort((a, b) => a - b)[v.length >> 1] : 0);
/** Told by a person (a round number) and not averaged by a machine. */
const told = (h: number): boolean => h > 0 && Math.abs(h * 10 - Math.round(h * 10)) < 0.02;

export function plan(site: Site, S: Shape, b: Brief): Plan {
  const f = S.frame, L = f.L, k = site.known, m = b.manner, land = b.land, luck = b.luck, N = S.left.length, at = (s: number): number => clamp(Math.floor((s / L) * N), 0, N - 1), narrow = (s: number): number => Math.min(S.left[at(s)], S.right[at(s)]), st = S.bare.map((p) => from(f, p[0], p[1]));
  // the church's own half width; a palace or a cloister leaning on it does not count
  let half = Math.min(S.half, Math.max(L * 0.42, 5), 36); const complex = S.full < 0.6 || S.holes.length > 0 || S.half > half * 1.15 || Math.max(...S.left, ...S.right) > half * 2.1;
  // ---- the front: a tower that stands before it, or the nave's own wall
  let front = 0; while (front < L * 0.3 && !inside(S.bare, ...to(f, front + 0.15, 0))) front += 0.25;
  const towers: PlanTower[] = [], width = (s: number): number => S.left[at(s)] + S.right[at(s)];
  let porch = 0; { let e = 0; while (e < N * 0.34 && Math.max(S.left[e], S.right[e]) < half * 0.78 && S.left[e] + S.right[e] < half * 1.5) e++; porch = (e * L) / N; }
  const w0 = porch > 1.5 ? width(porch * 0.5) : 0, block = porch > 2.6 && w0 > 3 && w0 < 17 && porch / w0 > 0.55 && porch / w0 < 2.1;
  // ---- how wide the high vessel is
  const levante = land === 'levante', wide = 2 * half, single = levante ? 18 : m === 'baroque' || m === 'modern' ? 19 : /england|america|oceania|baltic|alps/.test(land) ? 13.5 : land === 'latin' || land === 'iberia' ? 15 : 14.5;
  const aisles: 0 | 1 | 2 = k?.aisles !== undefined ? (k.aisles >= 5 ? 2 : k.aisles >= 2 ? 1 : 0) : wide < single ? 0 : wide < 37 ? 1 : 2, chapels = aisles > 0 && (levante || land === 'iberia' || land === 'france') && wide > 26;
  let n = aisles === 0 ? half : aisles === 1 ? clamp(half * (chapels ? 0.42 : levante ? 0.5 : 0.48), 3, 8.4) : clamp(half * (levante ? 0.42 : 0.33), 4.5, 9.8);
  if (m === 'romanesque' && aisles) n = Math.min(n, half * 0.46);
  // from the map's pieces: where the height falls off beside the middle
  if (S.high && aisles) { const ks: number[] = []; for (let s = L * 0.2; s < L * 0.6; s += 2) { const h = S.high.at(s, 0); if (h < 6) continue; let t = 0.5; while (t < half && S.high.at(s, t) > h * 0.8 && S.high.at(s, -t) > h * 0.8) t += 0.5; if (t < half * 0.85 && t > half * 0.22) ks.push(t); } if (ks.length > 4) n = clamp(mid(ks), 2.6, 11); }
  // ---- the arms
  let arm: Plan['arm'] = null;
  if (S.arms) { const { s0, s1, left, right } = S.arms, l = Math.min(left, right), long = s1 - s0, mean = (r: Float32Array): number => { const v = [...r.slice(at(s0), at(s1) + 1)].sort((p, q) => p - q); return v[Math.floor(v.length * 0.7)] ?? 0; }, a = mean(S.left), c = mean(S.right), both = Math.min(a, c) > half * 1.08 + 0.4;
    if (both && s0 > L * 0.22 && l > n * 1.15) { const w = Math.min(long, Math.max(2 * n * 1.08, 4)), mm = long > w * 1.5 && s1 > L * 0.8 ? s0 + w / 2 : (s0 + s1) / 2, cap = Math.max(half * 1.25, Math.min(a, c) * 1.12); arm = { s0: mm - w / 2, s1: mm + w / 2, left: Math.min(a, cap), right: Math.min(c, cap) }; } }
  if (!arm && aisles && L > wide * 1.35 && wide > 19 && /gothic|romanesque|renaissance|baroque|classical/.test(m) && !levante && (land !== 'baltic' && land !== 'lowlands' || b.rank > 0.6) && luck(21) < 0.35 + b.rank * 0.6) { const c = L * (land === 'england' ? 0.56 : 0.62), l = Math.min(S.left[at(c)], S.right[at(c)], half * 1.05); arm = { s0: c - n, s1: c + n, left: l, right: l }; }
  // ---- the end
  let e = N; while (e > N * 0.5 && Math.min(S.left[e - 1], S.right[e - 1]) < half * 0.9) e--;
  let from0 = Math.min(L, (e * L) / N); if (arm && from0 < arm.s1) from0 = Math.min(L, arm.s1);
  const rest = L - from0, tail = st.filter((p) => p[0] > L - Math.max(2.5, Math.min(rest, half) * 0.95)), bent = (() => { let c = 0; for (let i = 0; i < st.length; i++) { const p = st[i], q = st[(i + 1) % st.length], d = Math.abs(q[0] - p[0]), g = Math.abs(q[1] - p[1]); if ((p[0] + q[0]) / 2 > L - half * 1.15 && d > 0.35 && g > 0.35 && d / g > 0.18 && d / g < 5.5) c++; } return c; })(), round = bent >= 2 && tail.length >= 3;
  // half width just before the last bend
  const back = (() => { let s = L; while (s > L * 0.5 && !inside(S.bare, ...to(f, s - 0.15, 0))) s -= 0.25; return s; })();
  let apse: Plan['apse'] = null, choir: Span | null = null, end = back;
  const chancel = (() => { const v: number[] = []; for (let s = from0 + rest * 0.12; s < from0 + rest * 0.6; s += 0.5) v.push(narrow(s)); return v.length ? mid(v) : narrow(Math.max(0, L - 2)); })();
  const walk = aisles > 0 && round && (rest < half * 1.6 ? half : chancel) > n * 1.45 && (half > 11 || m === 'gothic');
  const ring = (c: number, r: number, k_: number, deep = r): P2[] => Array.from({ length: k_ + 1 }, (_, i): P2 => { const a = -Math.PI / 2 + (Math.PI * i) / k_; return [c + Math.cos(a) * deep, Math.sin(a) * r]; });
  const sides = m === 'romanesque' ? 10 : m === 'gothic' ? (half > 13 ? 7 : 5) : 8;
  const nc = Math.max(1.8, Math.min(n, walk ? n : chancel));
  if (round && walk) { const gap = clamp(Math.min(half, chancel) - n, 3.5, half * 0.62), c = Math.max(arm ? arm.s1 : L * 0.5, back - gap - n); apse = { s: c, r: n, line: ring(c, n, 7), round: true, walk: true }; end = c + n; }
  else if (round) { // its wall is the outline's own
    let c = back; while (c > L * 0.5 && narrow(c) < nc * 0.93) c -= 0.25; const line = st.filter((p) => p[0] > c - 0.2 && Math.abs(p[1]) < nc * 1.04 + 0.2 && p[0] <= back + 0.6).sort((p, q) => Math.atan2(p[1], p[0] - c + nc * 0.35) - Math.atan2(q[1], q[0] - c + nc * 0.35)), deep = back - c;
    apse = deep > 0.8 ? { s: c, r: nc, line: line.length >= 3 && m !== 'romanesque' ? [[c, -nc], ...line.filter((p) => p[0] > c + 0.5), [c, nc]] : ring(c, nc, sides, deep), round: true, walk: false } : null; }
  const straight = apse ? apse.s : end; let naveEnd = arm ? arm.s1 : straight;
  if (!walk && !arm && nc < n - 0.6 && from0 < straight - 1) naveEnd = from0; else if (!walk && arm && nc < n - 0.6) naveEnd = Math.max(arm.s1, Math.min(straight, from0));
  if (straight - naveEnd > 0.6 || (arm && straight > arm.s1 + 0.6)) { const s0 = arm && nc >= n - 0.6 ? arm.s1 : naveEnd; choir = { s0, s1: straight, n: nc }; naveEnd = s0; }
  // ---- heights
  const w = 2 * n, tallness = m === 'gothic' ? (({ france: 2.75, germany: 2.35, england: 2.0, italy: 1.8, iberia: 1.9, levante: 2.0, lowlands: 2.2, baltic: 2.2 }) as Record<string, number>)[land] ?? 2.0 : m === 'romanesque' ? 1.85 : m === 'baroque' || m === 'renaissance' || m === 'classical' ? 1.75 : m === 'modern' ? 1.2 : 1.7;
  let high = aisles ? w * tallness * (b.rank < 0.35 ? 0.82 : 1) : w * clamp(1.25 - w * 0.022, 0.72, 1.15) * (m === 'gothic' && b.rank > 0.4 ? 1.3 : 1); high = clamp(high, 3.6, 44);
  const flat = levante || (land === 'italy' && false) || /arabia|maghreb/.test(land) || (m === 'modern' && luck(71) >= 0.35) || (land === 'latin' && luck(5) < 0.6);
  let pitch = flat ? 0.12 : m === 'gothic' ? (({ france: 1.25, germany: 1.35, lowlands: 1.35, baltic: 1.35, alps: 1.25, england: b.again ? 1.2 : 0.75, italy: 0.5, iberia: 0.5 }) as Record<string, number>)[land] ?? 1.1 : m === 'romanesque' ? (/italy|iberia/.test(land) ? 0.45 : 0.8) : /baltic|germany|alps|russia|england|america|oceania/.test(land) ? 0.85 : 0.5; if (!flat && b.again && m === 'gothic' && pitch < 0.9 && !/italy|iberia/.test(land)) pitch = 1.1;
  if (m === 'modern' && !flat) { const steep = luck(72) < (/seasia|africa|latin|india|oceania|iberia|italy/.test(land) ? 0.2 : 0.6); pitch = steep ? 1.15 : 0.42 + luck(73) * 0.2; high *= steep ? 0.62 : 0.85; } // (a tent in the north; a broad low gable where it is warm, and often elsewhere)
  let rise = n * pitch;
  const est = high;
  if (k?.nave && k.nave > 5) high = k.nave * 1.12;
  let tip = Math.max(0, k?.top ?? 0, k?.height ?? 0);
  if (S.high) { const v: number[] = [], a: number[] = []; for (let s = Math.max(front + 2, L * 0.15); s < L * 0.75; s += 1.5) { if (S.towers.some((q) => Math.abs(q.s - s) < q.r + 1 && Math.abs(q.t) < q.r + 1)) continue; const h = S.high.at(s, n * 0.4); if (h > 2.5) v.push(h); if (aisles) for (const t of [(n + half) / 2, -(n + half) / 2]) { const g = S.high.at(s, t); if (g > 2 && g < h * 0.92) a.push(g); } }
    if (v.length > 3) { const h = mid(v); if (h > est * 0.45 && h < est * 2.6) high = Math.max(3, h - rise * 0.35); } if (a.length > 3) (S as { low?: number }).low = mid(a); if (S.high.top > high * 1.35) tip = Math.max(tip, S.high.top); }
  else if (site.height > 3) { const h = site.height; if (told(h)) { if (h < (est + rise) * 1.55 && h > est * 0.5) { high = Math.max(3.4, flat ? h : h - rise); if (high < h * 0.55) { high = h * 0.6; rise = h - high; } } else if (h >= (est + rise) * 1.55) tip = Math.max(tip, h); } else high = clamp(est, h * 0.85, h * 1.9); }
  if (tip && tip < high + rise * 0.7) { if (!S.high && !site.height && tip > 5) { high = Math.max(high * 0.75, Math.min(high, tip - rise)); } tip = 0; }
  if (tip && !S.high && !site.height && !k?.nave) high = Math.max(high, Math.min(high * 1.6, tip * 0.33 - rise)); // (nobody sets ninety metres of tower before a village nave: Strasbourg, Ulm and Cologne keep a ridge of 0.26 to 0.39 of it)
  high = Math.min(high, 50);
  const lowTold = (S as { low?: number }).low; let low = aisles ? lowTold ?? high * (levante ? 0.66 : m === 'romanesque' ? 0.52 : land === 'germany' && m === 'gothic' && !b.again && luck(8) < 0.45 && b.rank < 0.8 ? 0.9 : aisles === 2 ? 0.5 : 0.47) : Math.min(high * 0.62, 6.5); low = clamp(low, 2.8, high - (aisles ? 0 : 0.8));
  // ---- the towers
  const add = (t: Omit<PlanTower, 'shaft' | 'top' | 'round' | 'told'> & Partial<PlanTower>): void => { towers.push({ round: false, told: false, shaft: 0, top: 0, ...t }); };
  for (const t of S.towers) { if (t.top < high * 0.9 || t.r < 1.1 || (t.top < high + rise + 1.5 && t.r > n * 0.45)) continue; const cross = Math.abs(t.t) < n * 0.4 && t.s > L * 0.3 && t.s < L * 0.9; add({ s: t.s, t: Math.abs(t.t) < 0.7 ? 0 : t.t, r: clamp(t.r, 1.3, 12), top: t.top, kind: cross ? 'cross' : t.s < L * 0.25 && Math.abs(t.t) < n * 0.45 ? 'west' : 'side', round: t.round, roof: t.roof, told: true }); }
  if (towers.length > 5) towers.splice(0, towers.length, ...towers.sort((p, q) => q.r * q.top - p.r * p.top).slice(0, 5));
  { const fr = towers.filter((t) => t.kind === 'side' && t.s < L * 0.25); if (fr.length === 2 && fr[0].t * fr[1].t < 0) for (const t of fr) t.kind = 'twin'; }
  // a separate small square house by its side, taller than it is wide: a campanile
  // (a belfry stands by itself near it; a tall narrow house in a row is none)
  const tells = (k?.says ?? []).join(' ').toLowerCase();
  for (const o of site.round) { const r: P2[] = []; for (let i = 0; i < o.p.length; i += 2) r.push([o.p[i], o.p[i + 1]]); const a = Math.abs(area(r)), h = o.h; if (a > 12 && a < 260 && h > Math.sqrt(a) * 2.2 && h > high && !/(crossing|central|front|twin) tower/.test(tells) && !site.round.some((q) => { if (q === o) return false; for (let i = 0; i < q.p.length; i += 2) if (r.some((e) => Math.hypot(e[0] - q.p[i], e[1] - q.p[i + 1]) < 0.8)) return true; return false; })) { (site as { bell?: boolean }).bell = true; } }
  const count = k?.towers ?? k?.spires, big = b.rank > 0.5, g = luck(31), says = (k?.says ?? []).join(' ').toLowerCase(); const wantCross = /crossing tower|central tower/.test(says), wantTwin = /twin|two towers|two western|two west/.test(says) || count === 2;
  // (a block before the front is its tower, unless one knows that its towers stand elsewhere, or that it has none: then it is a porch)
  const elsewhere = wantTwin || /side tower|campanile/.test(says);
  const bare = count === undefined && /simple front/.test(says) && !capOf(site) && !/tower|spire|campanile/.test(says); // (nobody tells of a tower, and its photograph shows a front without one)
  if (!towers.length && count !== 0 && !bare && !(site as { bell?: boolean }).bell) {
    const fw = Math.max(S.left[at(front + 1.5)] + S.right[at(front + 1.5)], S.left[at(front + 4)] + S.right[at(front + 4)]), westwork = fw > 2 * half * 1.12;
    if (block && !elsewhere && w0 < Math.max(9, half * (land === 'england' || land === 'germany' || land === 'alps' ? 1.1 : 0.95))) add({ s: porch / 2 - (w0 > porch ? 0 : 0), t: 0, r: Math.max(Math.min(w0, Math.max(porch, w0 * 0.8)) / 2, half * 0.3), kind: 'west', told: true });
    // a square bump on one side
    else { let best: PlanTower | null = null; for (const [side, r] of [[-1, S.left], [1, S.right]] as const) for (let i = 0; i < N; i++) { const base = half * 1.03 + 0.8; if (r[i] < base) continue; let j = i, sum = 0; while (j < N && r[j] >= base) sum += r[j++]; const len = ((j - i) * L) / N, dep = sum / (j - i) - half; if (len > 3 && len < 11 && dep > len * 0.45 && dep < len * 1.7) { const rr = Math.min(len, dep * 1.4) / 2, q: PlanTower = { s: ((i + j) / 2) * (L / N), t: side * (half + dep - rr), r: rr, shaft: 0, top: 0, kind: 'side', round: false, told: true }; if (!best || q.r > best.r) best = q; } i = j; }
      const tw = (k_: number): number => clamp(k_, 3.2, 15), corner = (side: number, r: number): void => { const x = Math.min(side < 0 ? S.left[at(front + r)] : S.right[at(front + r)], Math.max(half * 1.4, half + r)); add({ s: front + r, t: side * (Math.max(x, r * 2 + 0.5) - r), r, kind: 'twin' }); }, twins = (): void => { const r = tw(Math.min(aisles ? (Math.max(half, fw / 2) - n) * 0.98 + n * 0.12 : half * 0.52, Math.max(half, fw / 2) - n * 0.62)) / 2; corner(-1, r); corner(1, r); }, west = (): void => { const r = tw(aisles ? w * 0.86 : w * 0.72) / 2; add({ s: front + r, t: 0, r, kind: 'west' }); }, cross = (): void => { const c = arm ? (arm.s0 + arm.s1) / 2 : choir ? choir.s0 : L * 0.62; add({ s: c, t: 0, r: tw(n * 2 * 0.98) / 2, kind: 'cross' }); }, belfry = (): void => { /* slender, by the choir */ const r = clamp(half * (/campanile|side tower/.test(says) ? 0.52 : 0.4), 4.8, 9.5) / 2, side = luck(34) < 0.5 ? -1 : 1, s = Math.max(L * 0.55, Math.min(back - r * 2, straight - r)); add({ s, t: side * Math.max(n + r, Math.min(half, narrow(s)) - r), r, kind: 'side' }); }, one = (): void => { const side = luck(33) < 0.5 ? -1 : 1, r = Math.min(tw(aisles ? half - n : half * 0.6), 6 + b.rank * 5) / 2; corner(side, r); };
      const arch = k ? /abbey|monastery|cathedral|basilica/.test(k.kind) : false;
      if (best && count === 1 && !/italy|iberia|latin|levante/.test(land) && (best as PlanTower).s > L * 0.55 && (best as PlanTower).r < half * 0.4) best = null; // (a stair turret by the choir is not the one tower told of)
      if (wantTwin || (westwork && count !== 1 && !bare && b.rank > 0.25 && !levante && land !== 'italy')) twins(); else if (wantCross) cross(); else if (/front tower/.test(says)) west(); else if (/side tower|campanile/.test(says) && !(best && best.r > 1.7)) (land === 'italy' || /campanile/.test(says) ? belfry : one)(); else if (best && best.r > 1.7) towers.push(best);
      else if (count === 1) (land === 'england' && big ? cross : /germany|england|baltic|lowlands|alps|america|oceania/.test(land) ? west : one)();
      else if (m === 'modern') { if (g < 0.4) one(); }
      else if (land === 'england') { if (big && !b.again) { cross(); if (b.rank > 0.75) twins(); } else if (big) (g < 0.4 ? twins : g < 0.7 ? west : one)(); else (g < 0.72 ? west : g < 0.85 ? one : () => {})(); }
      else if (land === 'france') { if (big && wide > 17) twins(); else if (m === 'romanesque' && arm) cross(); else (g < 0.6 ? west : g < 0.8 && arm ? cross : one)(); }
      else if (land === 'iberia' || land === 'latin') { if (b.rank > 0.45 && wide > 15) (g < 0.5 ? twins : one)(); else (g < 0.6 ? one : g < 0.66 ? twins : () => {})(); }
      else if (land === 'levante') { const r = tw(half * 0.26) / 2 + 1; add({ s: L * 0.36, t: -(half * 0.98 - r), r, kind: 'side' }); }
      else if (land === 'italy') belfry();
      else if (/germany|lowlands|baltic|alps/.test(land)) { if (big && m === 'romanesque') twins(); else if (b.rank > 0.72 && g < 0.34) twins(); else west(); }
      else if (/america|oceania|africa|seasia|india|china|japan/.test(land)) { if ((arch || b.rank > 0.5) && wide > 14) (g < 0.4 ? twins : g < 0.75 ? west : one)(); else (g < 0.6 ? west : g < 0.9 ? one : () => {})(); }
      else (g < 0.7 ? west : one)();
      if (!towers.length && count === undefined && capOf(site)) (/italy|iberia|latin|balkans/.test(land) ? twins : one)(); } // (its photograph shows how its towers end: so it has some)
  }
  // an arm that is a tower's own foot is no arm
  if (arm && towers.some((t) => t.told && t.kind === 'side' && t.s > arm!.s0 - 1 && t.s < arm!.s1 + 1 && Math.abs(t.t) > half * 0.9) && !S.high) { if (choir) choir = { ...choir, s0: Math.min(choir.s0, arm.s0) === arm.s0 ? choir.s0 : choir.s0 }; arm = null; }
  // how high: each kind so many times its width, but always well over the roof it stands by; a told tip counts for the highest
  const cap = capOf(site), rises = k?.rises, seen = rises && k?.towers !== 0 && rises.sure > 0.7 && rises.free > 0.9 && rises.free < 8 && (cap === 'spire' || rises.cap < rises.free * 0.85) ? rises : null, ridge = high + rise, spired = !flat && (/france|germany|baltic|alps|lowlands|america|oceania|england|seasia|india|china|africa/.test(land));
  // (two alike against the sky: how far apart they stand, in their own widths, and how broad the front is on the map, give both their width and their place)
  { const q = towers.filter((t) => t.kind === 'twin' && !t.told), a = rises?.sure && rises.sure > 0.7 ? rises.apart ?? 0 : 0; if (q.length === 2 && a > 1.5 && a < 5) for (const t of q) { const r = clamp(S.half / (a + 1), Math.max(1.6, t.r * 0.6), t.r * 1.15), far = Math.min(r * a, S.half - r); t.s += r - t.r; t.r = r; if (far > Math.abs(t.t)) t.t = Math.sign(t.t) * far; } }
  // (a pair leaves room for the front between them)
  { const q = towers.filter((t) => t.kind === 'twin' && !t.told); if (q.length === 2) { const gap = Math.abs(q[0].t - q[1].t) - q[0].r - q[1].r, d = Math.min((Math.max(3.2, q[0].r * 1.1) - gap) / 4, q[0].r - 1.6); if (d > 0) for (const t of q) { t.r -= d; t.s -= d; t.t += Math.sign(t.t) * d; } } }
  // (a pair that nobody measured leaves the nave its room between them: each a good third of the front at most)
  if (seen) for (const t of towers) if (t.kind === 'twin' && !t.told && t.r > S.half * 0.36) { const d = t.r - Math.max(1.6, S.half * 0.36); t.r -= d; t.s -= d; t.t += Math.sign(t.t) * d; }
  towers.forEach((t) => { const wd = 2 * t.r, need = Math.max(ridge + wd * (t.kind === 'cross' ? 0.75 : 0.62), t.kind === 'side' && land === 'italy' ? ridge * 1.42 : 0), usual = wd * (t.kind === 'cross' ? 0 : land === 'italy' && t.kind === 'side' ? 5.6 : m === 'romanesque' ? 3.6 : land === 'italy' ? 5 : m === 'gothic' ? 4.3 : 4); t.shaft = Math.max(need, Math.min(usual, ridge * (t.kind === 'twin' ? 1.32 : t.kind === 'west' ? 1.5 : land === 'italy' ? 1.75 : 1.4))); if (t.kind !== 'cross' && t.kind !== 'west' && t.r < 2.6 && !t.told) t.shaft = Math.max(high + wd, Math.min(t.shaft, ridge * 1.25)); const spire = cap ? cap !== 'flat' : spired && (land === 'england' ? !(!b.again && luck(41) < 0.72) : luck(41) < (land === 'france' && t.kind === 'twin' && !b.again ? 0.35 : 0.86)); const own = t.top; t.top = t.shaft + (spire ? wd * (cap === 'dome' ? 1.25 : cap === 'spire' ? 2.2 : m === 'gothic' ? (land === 'baltic' || land === 'germany' || b.again ? 2.4 : 2) : m === 'romanesque' ? 1 : 1.2) : 0);
    if (t.told && own > ridge * 0.8) { const pointed = cap ? cap !== 'flat' : t.roof ? !/flat/.test(t.roof) : own > ridge + wd * 2.2 && spire; t.top = own; t.shaft = pointed ? Math.max(high + 1, own - Math.min(wd * 2.2, (own - high) * 0.45)) : own; }
    // (its photograph shows how far it stands over the roof, in its own widths, and how much of that is spire: looked up at, so a little more than it seems)
    else if (seen) { const over = (seen.free * 1.08 + 0.1) * wd, least = cap === 'spire' || cap === 'dome' ? 1.35 : 0, tall = clamp(mix(high, ridge, 0.7) + over, t.top * 0.8, t.top * 1.75), tip_ = cap === 'flat' ? 0 : seen.cap > 0.45 || cap ? Math.min(Math.max(helmed(seen.cap), least) * wd, over * 0.8) : 0; t.top = Math.max(tall, high + wd * 0.6 + tip_); t.shaft = t.top - tip_; } });
  // (and where one knows how high it is, the same tells how broad at most: a tower seen to be slender is not built stout)
  if (seen && tip > ridge * 1.15 && !S.high) for (const t of towers) if (!t.told && t.kind !== 'cross') { const r = clamp((tip - mix(high, ridge, 0.7)) / (seen.free * 1.08 + 0.1) / 2, t.r * 0.62, t.r), d = r - t.r; if (t.kind === 'west') t.s += d; else if (t.t) t.t -= Math.sign(t.t) * d; if (t.kind === 'twin') t.s += d; t.r = Math.max(1.6, r); }
  if (tip && towers.length) { const best = Math.max(...towers.map((t) => t.top)); if (Math.abs(best - tip) > 0.5) for (const t of towers) if (t.top > best * 0.93 || towers.length === 1) { const pointed = cap ? cap !== 'flat' : t.top > t.shaft + 1 || tip > ridge * 1.9, wd = 2 * t.r; t.top = tip; t.shaft = pointed ? clamp(tip - (seen && seen.cap > 0.45 ? Math.min(Math.max(helmed(seen.cap), cap ? 1.35 : 0.8) * wd, (tip - high) * 0.75) : clamp((tip - high) * 0.42, wd * 0.8, wd * 3)), high + 0.5, tip) : tip; } }
  // the nave starts behind a tower that stands before it
  if (porch > 1.5 && !towers.some((t) => t.kind === 'twin' && !t.told && t.s - t.r < porch - 1)) front = Math.max(front, porch); /* (between a pair the front stands with them) */ const nave: Span = { s0: front, s1: naveEnd, n };
  // a tower in the front stands a little before the wall it belongs to
  for (const t of towers) if ((t.kind === 'west' || t.kind === 'twin') && Math.abs(t.s - t.r - front) < 1) t.s = front + t.r - (t.kind === 'west' ? 0.7 : 0.45);
  // ---- the bays
  const along = S.teeth.map((t) => ({ p: from(f, t.x, t.z), n: Math.abs(t.nx * f.ax + t.nz * f.az) })).filter((t) => t.n < 0.5 && t.p[0] > front && t.p[0] < straight), gaps: number[] = []; for (const side of [-1, 1]) { const v = along.filter((t) => t.p[1] * side > 0).map((t) => t.p[0]).sort((p, q) => p - q); for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] > 2.4 && v[i] - v[i - 1] < 12) gaps.push(v[i] - v[i - 1]); }
  let bay = gaps.length > 3 ? mid(gaps) : clamp(aisles ? n * (m === 'romanesque' ? 0.85 : 0.98) : w * 0.5, 3.4, levante ? 9 : 7.6); if (k?.bays && k.bays > 2 && k.bays < 14) bay = clamp((naveEnd - front) / k.bays, 3, 10);
  const split = (a: number, c: number): number[] => { const q = Math.max(1, Math.round((c - a) / bay)); return Array.from({ length: q + 1 }, (_, i) => a + ((c - a) * i) / q); }, tw = towers.filter((t) => t.kind === 'twin' || (t.kind === 'west' && t.s > front)), after = tw.length ? Math.max(...tw.map((t) => t.s + t.r)) : front, bays = split(Math.min(after, arm ? arm.s0 - 1 : naveEnd - 1), arm ? arm.s0 : naveEnd), choirBays = choir ? split(choir.s0, choir.s1) : [];
  // ---- the rings
  let body = tidy(cut(cut(front < 4 ? cut(st, -1, 0, 0.05 - front) : st, 0, 1, half * 1.06 + 0.3), 0, -1, half * 1.06 + 0.3), 0.1).map((p) => to(f, p[0], p[1])); if (body.length < 3 || Math.abs(area(body)) < 10) body = S.bare;
  const line: P2[] = [[front, -n]]; if (choir) { line.push([choir.s0, -n]); if (choir.n < n - 0.05) line.push([choir.s0, -choir.n]); } const last = choir?.n ?? n; if (apse) line.push([apse.s, -last], ...apse.line.filter((p, i) => i > 0 && i < apse!.line.length - 1), [apse.s, last]); else line.push([straight, -last], [straight, last]); if (choir) { if (choir.n < n - 0.05) line.push([choir.s0, choir.n]); line.push([choir.s0, n]); } line.push([front, n]);
  // (this runs up the left side and back down the right: from left to right as seen from outside is the other way about)
  const vessel = tidy(line, 0.02).map((p) => to(f, p[0], p[1])), cross = arm ? ([[arm.s0, -arm.left], [arm.s1, -arm.left], [arm.s1, arm.right], [arm.s0, arm.right]] as P2[]).map((p) => to(f, p[0], p[1])) : null, way = (r: P2[]): P2[] => (area(r) > 0 ? [...r].reverse() : r);
  const choirHigh = choir && choir.n < n - 0.6 && !aisles ? high * clamp(choir.n / n + 0.12, 0.7, 1) : high, apseHigh = apse && !apse.walk && (m === 'romanesque' || m === 'byzantine') ? choirHigh * 0.82 : choirHigh;
  return { f, S, front, n, half, aisles, chapels, nave, choir, arm, apse, back: apse ? Math.max(...apse.line.map((p) => p[0])) : straight, low, high, annex: Math.min(low, high * 0.6, 8.5), rise, choirHigh, apseHigh, bays, choirBays, bay, towers, body: way(body), all: S.bare, holes: S.holes, vessel: way(vessel), cross: cross && way(cross), complex, teeth: S.teeth, told: tip };
}
/** Whether a spot lies under the high roofs, or within `d` of them. */
export const underHigh = (p: Plan, x: number, z: number, d = 0): boolean => [p.vessel, p.cross].some((r) => r && (inside(r, x, z) || (d > 0 && near(r, x, z) < d)));
export const underTower = (p: Plan, s: number, t: number, d = 0): boolean => p.towers.some((q) => Math.abs(q.s - s) < q.r + d && Math.abs(q.t - t) < q.r + d);
