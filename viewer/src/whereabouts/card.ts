// THE SWEEP ON THE GRAPHICS CARD: the same sums as `sweep` in fit.ts, for thousands of spots at once. A browser without WebGPU takes fit.ts in its workers.
import { ASIDE, DIPS, FEW, LONGER, SLIT, sweepPlan, type Ground, type Outline, type Rough } from './fit';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any; // (the graphics card's own names are not among the types this project has)
/** spots at once: small enough that the page's own frames get their turn between two of them */
const LOT = 512;

const WGSL = /* wgsl */ `
const SLIT = ${SLIT};
struct Relief { x0: f32, y0: f32, w: f32, h: f32, scale: f32, at: u32, like: f32, spread: f32 } // (the last two: which lens is likely, told with the first relief)
struct All { n: u32, m: u32, cols: u32, lenses: u32, e2: f32, grid: f32, lean: f32, all: f32, trees2: f32, haze2: f32, bend: f32, level2: f32, lean2: f32, eye: f32, spots: u32, step: f32, reliefs: array<Relief, 4> }
@group(0) @binding(0) var<uniform> A: All;
@group(0) @binding(1) var<storage, read> up: array<f32>;
@group(0) @binding(2) var<storage, read> ray: array<vec2f>;      // bearing by distance: points of the first relief
@group(0) @binding(3) var<storage, read> dist: array<vec2f>;     // metres, relief
@group(0) @binding(4) var<storage, read> spot: array<vec2f>;     // points of the first relief
@group(0) @binding(5) var<storage, read> col: array<vec4f>;      // across, up, what it counts
@group(0) @binding(6) var<storage, read> lens: array<vec4f>;     // for each lens its points: (bearings aside, factor), the first of each row holds the focal length in z and in w how odd a lens that is
@group(0) @binding(7) var<storage, read_write> land: array<vec2f>; // steepness, distance
@group(0) @binding(8) var<storage, read_write> look: array<vec2f>; // the first look's misfit, lens
@group(0) @binding(9) var<storage, read_write> out: array<vec4f>;  // score, bearing, focal

fn height(r: u32, p: vec2f) -> f32 {
  let q = A.reliefs[r];
  let u = clamp(p * q.scale - vec2f(q.x0, q.y0), vec2f(0.0), vec2f(q.w - 1.0, q.h - 1.0));
  return up[q.at + u32(u.y) * u32(q.w) + u32(u.x)];
}
fn stand(p: vec2f) -> f32 {
  let q = A.reliefs[0];
  let u = clamp(p - vec2f(q.x0, q.y0) - 0.5, vec2f(0.0), vec2f(q.w - 2.0, q.h - 2.0));
  let i = floor(u); let t = u - i; let o = q.at + u32(i.y) * u32(q.w) + u32(i.x); let w = u32(q.w);
  return max(0.0, mix(mix(up[o], up[o + 1u], t.x), mix(up[o + w], up[o + w + 1u], t.x), t.y));
}
@compute @workgroup_size(60) fn horizon(@builtin(global_invocation_id) id: vec3u) {
  let s = id.y; let a = id.x;
  if (s >= A.spots || a >= A.n) { return; }
  let p = spot[s]; let eye = stand(p) + A.eye;
  var best = -1.0; var far = 0.0; var top = 0u;
  for (var k = 0u; k < A.m; k++) {
    let d = dist[k];
    let e = (height(u32(d.y), p + ray[a * A.m + k]) - eye) / d.x - d.x * A.bend;
    if (e > best) { best = e; far = d.x; top = k; }
  }
  // once more between the steps on both sides of the best one (fit.ts, horizon)
  let r = u32(dist[top].y);
  for (var i = select(1, -SLIT, top > 0u); i < select(0, SLIT, top < A.m - 1u); i++) {
    if (i == 0) { continue; }
    let k = select(top, top - 1u, i < 0); let t = f32(select(i, i + SLIT, i < 0)) / f32(SLIT);
    if (t == 0.0) { continue; }
    let q = mix(dist[k].x, dist[k + 1u].x, t);
    let e = (height(r, p + mix(ray[a * A.m + k], ray[a * A.m + k + 1u], t)) - eye) / q - q * A.bend;
    if (e > best) { best = e; far = q; }
  }
  land[s * A.n + a] = vec2f(best, far);
}
fn weight(l: vec2f, f: f32) -> f32 { // the doubt about this land, in shares of the edge's own
  let near = A.grid * 0.25 * max(0.01, l.x) / l.y;
  return 1.0 + f * f * (A.trees2 / (l.y * l.y) + A.haze2 + near * near + 1e-6) / A.e2;
}
@compute @workgroup_size(60) fn first(@builtin(global_invocation_id) id: vec3u) {
  let s = id.y; let a = id.x * 2u;
  if (s >= A.spots || a >= A.n) { return; }
  var best = vec2f(1e9, 0.0);
  for (var j = 0u; j < A.lenses; j++) {
    let row = j * A.cols; let f = lens[row].z;
    var W = 0.0; var sx = 0.0; var sy = 0.0; var xx = A.lean; var xy = 0.0; var yy = 0.0; var c = 0.0; var al = 0.0;
    for (var b = 0u; b < A.cols; b += 2u) {
      let p = col[b]; let t = lens[row + b];
      let l = land[s * A.n + (a + u32(t.x)) % A.n];
      let v = weight(l, f); let q = p.z / v; let e = l.x * t.y - p.y;
      W += q; sx += q * p.x; sy += q * e; xx += q * p.x * p.x; xy += q * p.x * e; yy += q * e * e; c += p.z * 0.5 * log(v); al += p.z;
    }
    let r = (W * xy - sx * sy) / (W * xx - sx * sx); let m = (sy - r * sx) / W;
    let v = 0.5 * f32(A.cols) * log(1.0 + max(0.0, yy - m * sy - r * xy) / (al * A.e2)) + c * f32(A.cols) / al;
    if (v < best.x) { best = vec2f(v, f32(j)); }
  }
  look[s * A.n + a] = best;
}
fn second(s: u32, a: u32, j: u32) -> f32 {
  let row = j * A.cols; let f = lens[row].z;
  var m = 0.0; var r = 0.0;
  for (var it = 0u; it < 4u; it++) {
    var W = 0.0; var sx = 0.0; var sy = 0.0; var xx = A.lean * 2.0; var xy = 0.0;
    for (var b = 0u; b < A.cols; b++) {
      let p = col[b]; let t = lens[row + b]; let l = land[s * A.n + (a + u32(t.x)) % A.n];
      let w = 1.0 / weight(l, f); let e = l.x * t.y - p.y; let d = e - m - r * p.x;
      var q = p.z * w;
      if (it > 0u) { q = q / (1.0 + d * d * w / (A.e2 * select(2.0, 8.0, it == 1u))); }
      W += q; sx += q * p.x; sy += q * e; xx += q * p.x * p.x; xy += q * p.x * e;
    }
    r = (W * xy - sx * sy) / (W * xx - sx * sx); m = (sy - r * sx) / W;
  }
  var c = 0.0;
  for (var b = 0u; b < A.cols; b++) {
    let p = col[b]; let t = lens[row + b]; let l = land[s * A.n + (a + u32(t.x)) % A.n];
    let v = weight(l, f); let d = l.x * t.y - p.y - m - r * p.x; let q = d * d / (2.0 * A.e2 * v);
    c += p.z * (q / (0.8 + q * select(0.2, 0.33, d < 0.0)) + 0.5 * log(v));
  }
  let h = m / f;
  return -40.0 * c / A.all - 0.5 * h * h / A.level2 - 0.5 * r * r / A.lean2 - lens[row].w;
}
fn third(s: u32, a: f32, f: f32) -> f32 {
  var E: array<vec2f, 48>; // what is left, and what it counts
  for (var b = 0u; b < A.cols; b++) {
    let p = col[b]; let t = p.x / f; let u = a + atan(t) / A.step + f32(A.n); let i = u32(u); let k = u - f32(i);
    let l0 = land[s * A.n + i % A.n]; let l1 = land[s * A.n + (i + 1u) % A.n]; let e = mix(l0.x, l1.x, k);
    E[b] = vec2f(e * f * sqrt(1.0 + t * t) - p.y, weight(vec2f(e, select(l1.y, l0.y, k < 0.5)), f));
  }
  var m = 0.0; var r = 0.0;
  for (var it = 0u; it < 4u; it++) {
    var W = 0.0; var sx = 0.0; var sy = 0.0; var xx = A.lean * 2.0; var xy = 0.0;
    for (var b = 0u; b < A.cols; b++) {
      let p = col[b]; let d = E[b].x - m - r * p.x;
      var q = p.z / E[b].y;
      if (it > 0u) { q = q / (1.0 + d * d / (E[b].y * A.e2 * select(2.0, 8.0, it == 1u))); }
      W += q; sx += q * p.x; sy += q * E[b].x; xx += q * p.x * p.x; xy += q * p.x * E[b].x;
    }
    r = (W * xy - sx * sy) / (W * xx - sx * sx); m = (sy - r * sx) / W;
  }
  var c = 0.0;
  for (var b = 0u; b < A.cols; b++) {
    let d = E[b].x - m - r * col[b].x; let q = d * d / (2.0 * A.e2 * E[b].y);
    c += col[b].z * (q / (0.8 + q * select(0.2, 0.33, d < 0.0)) + 0.5 * log(E[b].y));
  }
  let h = m / f; let o = log(f / A.reliefs[0].like) / A.reliefs[0].spread;
  return -40.0 * c / A.all - 0.5 * h * h / A.level2 - 0.5 * r * r / A.lean2 - select(0.0, 0.5 * o * o, A.lenses > ${FEW}u);
}
@compute @workgroup_size(16) fn best(@builtin(global_invocation_id) id: vec3u) {
  let s = id.x;
  if (s >= A.spots) { return; }
  // the lowest dips of the first look
  var top: array<vec3f, ${DIPS}>;
  for (var k = 0u; k < ${DIPS}u; k++) { top[k] = vec3f(1e9, 0.0, 0.0); }
  for (var a = 0u; a < A.n; a += 2u) {
    let v = look[s * A.n + a];
    if (v.x >= top[${DIPS - 1}].x || v.x > look[s * A.n + (a + 2u) % A.n].x || v.x > look[s * A.n + (a + A.n - 2u) % A.n].x) { continue; }
    var k = ${DIPS - 1}u;
    while (k > 0u && top[k - 1u].x > v.x) { top[k] = top[k - 1u]; k--; }
    top[k] = vec3f(v.x, f32(a), v.y);
  }
  var b = vec4f(-1e9, 0.0, 0.0, 0.0);
  for (var k = 0u; k < ${DIPS}u; k++) {
    if (top[k].x > 1e8) { break; }
    for (var u = 0u; u < 3u; u++) { for (var j = -1; j < 2; j++) {
      let q = i32(top[k].z) + j;
      if (q < 0 || q >= i32(A.lenses)) { continue; }
      let a = (u32(top[k].y) + A.n + u - 1u) % A.n; let v = second(s, a, u32(q));
      if (v > b.x) { b = vec4f(v, f32(a) * A.step, lens[u32(q) * A.cols].z, 0.0); }
    } }
  }
  // the third look: between the bearings and the lenses
  let aside = array<vec2f, 8>(${ASIDE.map((a, i) => `vec2f(${a}.0, ${LONGER[i]}.0)`).join(', ')});
  var here = vec2f(b.y / A.step, b.z);
  var wide = 0.5;
  for (var go = 0u; go < 3u; go++) {
    let at = here;
    for (var i = 0u; i < 8u; i++) {
      let t = vec2f(at.x + wide * aside[i].x, at.y * (1.0 + 0.16 * wide * aside[i].y)); let v = third(s, t.x, t.y);
      if (v > b.x) { b.x = v; here = t; }
    }
    wide = wide * 0.5;
  }
  out[s] = vec4f(b.x, here.x * A.step, here.y, 0.0);
}`;

type Sweep = (o: Outline, g: Ground, gi: number, spots: Float64Array, focals: number[], keep: number, grid: number) => Promise<Rough[]>;

/** The card made ready, or null where there is none. */
export async function card(): Promise<{ sweep: Sweep; close(): void } | null> {
  const gpu = (globalThis.navigator as N)?.gpu as N, { GPUShaderStage, GPUBufferUsage, GPUMapMode } = globalThis as N, adapter = await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  if (!adapter || adapter.limits.maxStorageBuffersPerShaderStage < 9) return null;
  const most = Math.min(adapter.limits.maxStorageBufferBindingSize, 1 << 28);
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBuffersPerShaderStage: 9, maxStorageBufferBindingSize: most, maxBufferSize: most } }).catch(() => null);
  if (!device) return null;
  const module = device.createShaderModule({ code: WGSL }), S = GPUShaderStage.COMPUTE;
  const layout = device.createBindGroupLayout({ entries: Array.from({ length: 10 }, (_, i) => ({ binding: i, visibility: S, buffer: { type: i === 0 ? 'uniform' as const : i < 7 ? 'read-only-storage' as const : 'storage' as const } })) });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const [horizon, first, best] = await Promise.all(['horizon', 'first', 'best'].map((entryPoint) => device.createComputePipelineAsync({ layout: pl, compute: { module, entryPoint } })));
  const put = (data: ArrayBufferView, usage: number) => { const b = device.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 4) * 4), usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data as unknown as BufferSource); return b; };
  const kept = new Map<Ground, N>();
  const sweep: Sweep = async (o, g, gi, spots, focals, keep, grid) => {
    const P = sweepPlan(g, o, focals), { N, R } = P, m = R.d.length, base = g.reliefs[0], STORE = GPUBufferUsage.STORAGE;
    let heights = kept.get(g);
    if (!heights) {
      heights = device.createBuffer({ size: g.reliefs.reduce((s, r) => s + r.up.byteLength, 0), usage: STORE | GPUBufferUsage.COPY_DST });
      let at = 0; for (const r of g.reliefs) { device.queue.writeBuffer(heights, at, r.up as unknown as BufferSource); at += r.up.byteLength; }
      kept.set(g, heights);
    }
    const head = new ArrayBuffer(64 + 4 * 32), u = new Uint32Array(head), f = new Float32Array(head);
    u.set([N, m, P.n, focals.length]); f.set([P.e2, grid, P.lean, P.all, P.trees * P.trees, P.haze * P.haze, P.bend, P.level * P.level, P.tilt * P.tilt, 3, 0, P.step], 4);
    // everything counted from the first relief's own corner, or 32 bits would not hold a metre
    let at = 0; g.reliefs.forEach((r, i) => { const k = r.round / base.round, o0 = 16 + i * 8; f.set([r.x0 - base.x0 * k, r.y0 - base.y0 * k, r.w, r.h, k], o0); u[o0 + 5] = at; f.set(P.like, o0 + 6); at += r.up.length; });
    const ray = new Float32Array(N * m * 2); for (let i = 0; i < N * m; i++) { ray[2 * i] = R.dx[i] * base.round; ray[2 * i + 1] = R.dy[i] * base.round; }
    const dist = new Float32Array(m * 2); for (let i = 0; i < m; i++) { dist[2 * i] = R.d[i]; dist[2 * i + 1] = R.of[i]; }
    const col = new Float32Array(P.n * 4), lens = new Float32Array(P.n * focals.length * 4);
    for (let b = 0; b < P.n; b++) col.set([P.X[b], P.Y[b], P.W[b]], b * 4);
    P.lenses.forEach(({ f: q, at: a, k, odd }, j) => { for (let b = 0; b < P.n; b++) lens.set([a[b] % N, k[b], q, odd], (j * P.n + b) * 4); });
    const near = new Float32Array(spots.length); for (let i = 0; i < spots.length; i += 2) { near[i] = spots[i] * base.round - base.x0; near[i + 1] = spots[i + 1] * base.round - base.y0; }
    const own = [put(ray, STORE), put(dist, STORE), put(col, STORE), put(lens, STORE)], work = (size: number) => device.createBuffer({ size, usage: STORE | GPUBufferUsage.COPY_SRC });
    const land = work(LOT * N * 8), look = work(LOT * N * 8), out = work(LOT * 16), rough: Rough[] = [], total = spots.length / 2, reads: Promise<void>[] = [];
    for (let q = 0; q < total; q += LOT) {
      const n = Math.min(LOT, total - q); u[14] = n;
      const uni = put(new Uint8Array(head.slice(0)), GPUBufferUsage.UNIFORM), sp = put(near.subarray(q * 2, (q + n) * 2), STORE), back = device.createBuffer({ size: n * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const group = device.createBindGroup({ layout, entries: [uni, heights, own[0], own[1], sp, own[2], own[3], land, look, out].map((buffer, binding) => ({ binding, resource: { buffer } })) });
      const enc = device.createCommandEncoder(), pass = enc.beginComputePass();
      pass.setBindGroup(0, group);
      pass.setPipeline(horizon); pass.dispatchWorkgroups(N / 60, n);
      pass.setPipeline(first); pass.dispatchWorkgroups(N / 120, n);
      pass.setPipeline(best); pass.dispatchWorkgroups(Math.ceil(n / 16));
      pass.end(); enc.copyBufferToBuffer(out, 0, back, 0, n * 16); device.queue.submit([enc.finish()]);
      reads.push(back.mapAsync(GPUMapMode.READ).then(() => {
        const r = new Float32Array(back.getMappedRange());
        for (let i = 0; i < n; i++) rough.push({ g: gi, x: spots[(q + i) * 2], y: spots[(q + i) * 2 + 1], bearing: r[i * 4 + 1], focal: r[i * 4 + 2], score: r[i * 4] });
        back.destroy(); uni.destroy(); sp.destroy();
      }));
      if (reads.length % 4 === 0) await reads[reads.length - 4];
    }
    await Promise.all(reads);
    for (const b of [...own, land, look, out]) b.destroy();
    return rough.sort((a, b) => b.score - a.score).slice(0, keep);
  };
  return { sweep, close: () => device.destroy() };
}
