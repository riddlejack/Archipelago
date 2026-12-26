// PICTURES THAT TAKE LESS ROOM. Half a gigabyte of what a world asks of the graphics card is pictures of ground, rock, bark, leaves and
// cars, four bytes a pixel. They come as they are; once one is on the card with all its smaller copies, the card itself makes it slimmer:
//
// - On a computer it is packed into blocks (BC7: sixteen pixels in sixteen bytes, a quarter of the room), and is read faster too, since
//   four times as much of it fits in the card's own cache. For each block the shader below tries one line through all four channels
//   (`six`), a line through three with the fourth apart, for each of the four (`five`), and for what is opaque two lines for two groups
//   of its pixels (`one`), and keeps what comes nearest.
// - On a phone, whose tab is closed when it takes too much, the largest copy of each is let go: a quarter of the room as well. So is what
//   the page itself still holds of the picture, unless `userData.kept` says that somebody will look there again.
//
// - On a computer that has to do with less (less.ts) it is both.
//
// `?slim=off` leaves them as they come, `?slim=half` and `?slim=pack` choose.
import * as THREE from 'three/webgpu';
import { LESS, PHONE } from './less';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** pictures of so many pixels, all layers counted, or of so great a width */
const HALVED = 1e6, PACKED = 256;
/** so many rows of eight blocks by eight are packed at a time, for a picture 1,024 pixels wide: a card that is kept from everybody else for seconds is taken away from the page */
const AT_ONCE = 64;

const PACK = /* wgsl */`
struct Ask { level: u32, layer: u32, across: u32, srgb: u32, down: u32 }
@group(0) @binding(0) var pic: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> into: array<vec4u>;
@group(0) @binding(2) var<uniform> ask: Ask;
const W4 = array<f32, 16>(0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64.);
const W2 = array<f32, 4>(0., 21., 43., 64.);
var<private> px: array<vec4f, 16>;
var<private> out: vec4u;
var<private> at: u32;

fn put(v: u32, n: u32) {
  let w = at >> 5u; let b = at & 31u;
  out[w] |= v << b;
  if (b + n > 32u) { out[w + 1u] |= v >> (32u - b); }
  at += n;
}
struct Line { a: vec4f, b: vec4f }
// the line that runs through the most of them, in the channels that m leaves
fn line(m: vec4f) -> Line {
  var mid = vec4f(0.); var lo = vec4f(255.); var hi = vec4f(0.);
  for (var i = 0u; i < 16u; i++) { mid += px[i] * m; lo = min(lo, px[i] * m); hi = max(hi, px[i] * m); }
  mid /= 16.;
  var c0 = vec4f(0.); var c1 = vec4f(0.); var c2 = vec4f(0.); var c3 = vec4f(0.);
  for (var i = 0u; i < 16u; i++) { let d = px[i] * m - mid; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; c3 += d * d.w; }
  let C = mat4x4f(c0, c1, c2, c3);
  var way = hi - lo;
  let most = max(max(c0.x, c1.y), max(c2.z, c3.w));
  // begin with the channel that changes most, and how the others go with it
  if (most == c0.x) { way = c0; } else if (most == c1.y) { way = c1; } else if (most == c2.z) { way = c2; } else { way = c3; }
  for (var k = 0; k < 6; k++) { let v = C * way; let l = max(max(abs(v.x), abs(v.y)), max(abs(v.z), abs(v.w))); if (l < 1e-6) { break; } way = v / l; }
  let l2 = dot(way, way);
  if (most < 1e-3 || l2 < 1e-9) { return Line(mid, mid); }
  var t0 = 1e9; var t1 = -1e9;
  for (var i = 0u; i < 16u; i++) { let t = dot(px[i] * m - mid, way) / l2; t0 = min(t0, t); t1 = max(t1, t); }
  return Line(clamp(mid + way * t0, vec4f(0.), vec4f(255.)), clamp(mid + way * t1, vec4f(0.), vec4f(255.)));
}
// the two ends that fit best, once it is known where on the line each pixel lies
fn fit(m: vec4f, w: ptr<function, array<f32, 16>>, was: Line) -> Line {
  var aa = 0.; var ab = 0.; var bb = 0.; var x = vec4f(0.); var y = vec4f(0.);
  for (var i = 0u; i < 16u; i++) { let v = (*w)[i] / 64.; let u = 1. - v; aa += u * u; ab += u * v; bb += v * v; x += px[i] * m * u; y += px[i] * m * v; }
  let d = aa * bb - ab * ab;
  if (abs(d) < 1e-3) { return was; }
  return Line(clamp((x * bb - y * ab) / d, vec4f(0.), vec4f(255.)), clamp((y * aa - x * ab) / d, vec4f(0.), vec4f(255.)));
}
fn between(a: vec4f, b: vec4f, w: f32) -> vec4f { return floor((a * (64. - w) + b * w + 32.) / 64.); }

// one line, four channels: 7 bits each and one shared, 16 steps
fn ends6(v: vec4f) -> vec4f {
  let p0 = clamp(round(v / 2.), vec4f(0.), vec4f(127.)) * 2.; let p1 = clamp(round((v - 1.) / 2.), vec4f(0.), vec4f(127.)) * 2. + 1.;
  let d0 = p0 - v; let d1 = p1 - v;
  if (v.w > 254.5) { return p1; } // what is opaque stays so
  return select(p1, p0, dot(d0, d0) <= dot(d1, d1));
}
struct Six { a: vec4f, b: vec4f, i: array<u32, 16>, e: f32 }
fn steps6(l: Line) -> Six {
  var s: Six; s.a = ends6(l.a); s.b = ends6(l.b); s.e = 0.;
  let d = s.b - s.a; let l2 = max(dot(d, d), 1e-6);
  for (var i = 0u; i < 16u; i++) {
    let t = i32(clamp(round(dot(px[i] - s.a, d) / l2 * 15.), 0., 15.));
    var best = 1e12;
    for (var k = max(t - 1, 0); k <= min(t + 1, 15); k++) { let q = between(s.a, s.b, W4[k]) - px[i]; let e = dot(q, q); if (e < best) { best = e; s.i[i] = u32(k); } }
    s.e += best;
  }
  return s;
}
fn six() -> Six {
  let l = line(vec4f(1.)); var s = steps6(l);
  for (var k = 0; k < 2; k++) {
    var w: array<f32, 16>; for (var i = 0u; i < 16u; i++) { w[i] = W4[s.i[i]]; }
    let n = steps6(fit(vec4f(1.), &w, l));
    if (n.e < s.e) { s = n; } else { break; }
  }
  return s;
}
fn put6(s0: Six) {
  var s = s0;
  if (s.i[0] > 7u) { let a = s.a; s.a = s.b; s.b = a; for (var i = 0u; i < 16u; i++) { s.i[i] = 15u - s.i[i]; } }
  let a = vec4u(s.a); let b = vec4u(s.b);
  put(64u, 7u);
  for (var c = 0u; c < 4u; c++) { put(a[c] >> 1u, 7u); put(b[c] >> 1u, 7u); }
  put(a.x & 1u, 1u); put(b.x & 1u, 1u);
  put(s.i[0], 3u); for (var i = 1u; i < 16u; i++) { put(s.i[i], 4u); }
}

// three channels on a line of four steps, the fourth on one of its own
fn wide7(v: vec4f) -> vec4f { let q = clamp(round(v * 127. / 255.), vec4f(0.), vec4f(127.)); return q * 2. + floor(q / 64.); }
struct Five { a: vec4f, b: vec4f, i: array<u32, 16>, j: array<u32, 16>, e: f32 }
fn steps5(l: Line, lo: f32, hi: f32) -> Five {
  var s: Five; s.a = vec4f(wide7(l.a).xyz, round(lo)); s.b = vec4f(wide7(l.b).xyz, round(hi)); s.e = 0.;
  let d = s.b.xyz - s.a.xyz; let l2 = max(dot(d, d), 1e-6); let wide = max(s.b.w - s.a.w, 1e-6);
  for (var i = 0u; i < 16u; i++) {
    s.i[i] = u32(clamp(round(dot(px[i].xyz - s.a.xyz, d) / l2 * 3.), 0., 3.)); s.j[i] = u32(clamp(round((px[i].w - s.a.w) / wide * 3.), 0., 3.));
    let q = vec4f(between(s.a, s.b, W2[s.i[i]]).xyz, between(s.a, s.b, W2[s.j[i]]).w) - px[i];
    s.e += dot(q, q);
  }
  return s;
}
fn turned(v: vec4f, r: u32) -> vec4f { if (r == 1u) { return v.wyzx; } if (r == 2u) { return v.xwzy; } if (r == 3u) { return v.xywz; } return v; }
fn five() -> Five {
  let m = vec4f(1., 1., 1., 0.); let l = line(m); var lo = 255.; var hi = 0.;
  for (var i = 0u; i < 16u; i++) { lo = min(lo, px[i].w); hi = max(hi, px[i].w); }
  var s = steps5(l, lo, hi);
  var w: array<f32, 16>; for (var i = 0u; i < 16u; i++) { w[i] = W2[s.i[i]]; }
  let f = fit(m, &w, l);
  // and the fourth's own two ends
  var aa = 0.; var ab = 0.; var bb = 0.; var x = 0.; var y = 0.;
  for (var i = 0u; i < 16u; i++) { let v = W2[s.j[i]] / 64.; let u = 1. - v; aa += u * u; ab += u * v; bb += v * v; x += px[i].w * u; y += px[i].w * v; }
  let d = aa * bb - ab * ab; var p = lo; var q = hi;
  if (d > 1e-3) { p = clamp((x * bb - y * ab) / d, 0., 255.); q = clamp((y * aa - x * ab) / d, 0., 255.); }
  let n = steps5(f, p, q);
  if (n.e < s.e) { s = n; }
  return s;
}
fn put5(s0: Five, r: u32) {
  var s = s0;
  if (s.i[0] > 1u) { let a = s.a; s.a = vec4f(s.b.xyz, a.w); s.b = vec4f(a.xyz, s.b.w); for (var i = 0u; i < 16u; i++) { s.i[i] = 3u - s.i[i]; } }
  if (s.j[0] > 1u) { let a = s.a.w; s.a.w = s.b.w; s.b.w = a; for (var i = 0u; i < 16u; i++) { s.j[i] = 3u - s.j[i]; } }
  let a = vec4u(s.a); let b = vec4u(s.b);
  put(32u, 6u); put(r, 2u);
  for (var c = 0u; c < 3u; c++) { put(a[c] >> 1u, 7u); put(b[c] >> 1u, 7u); }
  put(a.w, 8u); put(b.w, 8u);
  put(s.i[0], 1u); for (var i = 1u; i < 16u; i++) { put(s.i[i], 2u); }
  put(s.j[0], 1u); for (var i = 1u; i < 16u; i++) { put(s.j[i], 2u); }
}

// opaque, three channels: two groups of pixels, each on a line of its own of eight steps, 6 bits a channel and one shared
const W3 = array<f32, 8>(0., 9., 18., 27., 37., 46., 55., 64.);
const GROUPS = array<u32, 64>(0xcccc, 0x8888, 0xeeee, 0xecc8, 0xc880, 0xfeec, 0xfec8, 0xec80, 0xc800, 0xffec, 0xfe80, 0xe800, 0xffe8, 0xff00, 0xfff0, 0xf000,
  0xf710, 0x008e, 0x7100, 0x08ce, 0x008c, 0x7310, 0x3100, 0x8cce, 0x088c, 0x3110, 0x6666, 0x366c, 0x17e8, 0x0ff0, 0x718e, 0x399c,
  0xaaaa, 0xf0f0, 0x5a5a, 0x33cc, 0x3c3c, 0x55aa, 0x9696, 0xa55a, 0x73ce, 0x13c8, 0x324c, 0x3bdc, 0x6996, 0xc33c, 0x9966, 0x0660,
  0x0272, 0x04e4, 0x4e40, 0x2720, 0xc936, 0x936c, 0x39c6, 0x639c, 0x9336, 0x9cc6, 0x817e, 0xe718, 0xccf0, 0x0fcc, 0x7744, 0xee22);
const LEAD = array<u32, 64>(15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 2, 8, 2, 2, 8, 8, 15, 2, 8, 2, 2, 8, 8, 2, 2,
  15, 15, 6, 8, 2, 8, 15, 15, 2, 8, 2, 2, 2, 15, 15, 6, 6, 2, 6, 8, 15, 15, 2, 2, 15, 15, 15, 15, 15, 2, 2, 15);
struct Way { mid: vec3f, way: vec3f, off: f32 }
// the line of the pixels in a mask, and how far off it they lie in all
fn along(mask: u32) -> Way {
  var n = 0.; var mid = vec3f(0.);
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { n += 1.; mid += px[i].xyz; } }
  mid /= max(n, 1.);
  var c0 = vec3f(0.); var c1 = vec3f(0.); var c2 = vec3f(0.);
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let d = px[i].xyz - mid; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; } }
  let C = mat3x3f(c0, c1, c2); let most = max(c0.x, max(c1.y, c2.z));
  var way = select(select(c2, c1, most == c1.y), c0, most == c0.x);
  if (most < 1e-3) { return Way(mid, vec3f(0.), 0.); }
  for (var k = 0; k < 4; k++) { let v = C * way; way = v / max(max(abs(v.x), max(abs(v.y), abs(v.z))), 1e-6); }
  way = normalize(way);
  return Way(mid, way, max(c0.x + c1.y + c2.z - dot(way, C * way), 0.));
}
struct Half { a: vec3u, b: vec3u, p: u32, e: f32 }
fn full(c: vec3u, p: u32) -> vec3f { let v = (c << vec3u(1u)) | vec3u(p); return vec3f((v << vec3u(1u)) | (v >> vec3u(6u))); }
fn to6(v: vec3f, p: u32) -> vec3u { return vec3u(clamp(round((v * 127. / 255. - f32(p)) / 2.), vec3f(0.), vec3f(63.))); }
var<private> steps: array<u32, 16>;
fn half(mask: u32, a: vec3f, b: vec3f) -> Half {
  var best = Half(vec3u(0u), vec3u(0u), 0u, 1e12);
  var was = steps;
  for (var p = 0u; p < 2u; p++) {
    let qa = to6(a, p); let qb = to6(b, p); let A = full(qa, p); let B = full(qb, p); let d = B - A; let l2 = max(dot(d, d), 1e-6); var e = 0.; var now = was;
    for (var i = 0u; i < 16u; i++) {
      if (((mask >> i) & 1u) == 0u) { continue; }
      let t = u32(clamp(round(dot(px[i].xyz - A, d) / l2 * 7.), 0., 7.)); let q = floor((A * (64. - W3[t]) + B * W3[t] + 32.) / 64.) - px[i].xyz;
      e += dot(q, q); now[i] = t;
    }
    if (e < best.e) { best = Half(qa, qb, p, e); steps = now; }
  }
  return best;
}
fn best(mask: u32) -> Half {
  let l = along(mask); var t0 = 1e9; var t1 = -1e9;
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let t = dot(px[i].xyz - l.mid, l.way); t0 = min(t0, t); t1 = max(t1, t); } }
  let a = clamp(l.mid + l.way * t0, vec3f(0.), vec3f(255.)); let b = clamp(l.mid + l.way * t1, vec3f(0.), vec3f(255.));
  var h = half(mask, a, b); let kept = steps;
  var aa = 0.; var ab = 0.; var bb = 0.; var x = vec3f(0.); var y = vec3f(0.);
  for (var i = 0u; i < 16u; i++) { if (((mask >> i) & 1u) == 1u) { let v = W3[steps[i]] / 64.; let u = 1. - v; aa += u * u; ab += u * v; bb += v * v; x += px[i].xyz * u; y += px[i].xyz * v; } }
  let d = aa * bb - ab * ab;
  if (abs(d) > 1e-3) {
    let n = half(mask, clamp((x * bb - y * ab) / d, vec3f(0.), vec3f(255.)), clamp((y * aa - x * ab) / d, vec3f(0.), vec3f(255.)));
    if (n.e < h.e) { h = n; } else { steps = kept; }
  }
  return h;
}
struct One { g: u32, a: Half, b: Half, i: array<u32, 16>, e: f32 }
fn one() -> One {
  var o: One; o.e = 1e12; var off: array<f32, 64>;
  for (var g = 0u; g < 64u; g++) { off[g] = along(GROUPS[g] ^ 0xffffu).off + along(GROUPS[g]).off; }
  for (var k = 0; k < 4; k++) {
    var g = 0u; for (var j = 1u; j < 64u; j++) { if (off[j] < off[g]) { g = j; } }
    off[g] = 1e12;
    let a = best(GROUPS[g] ^ 0xffffu); let b = best(GROUPS[g]);
    if (a.e + b.e < o.e) { o.g = g; o.a = a; o.b = b; o.i = steps; o.e = a.e + b.e; }
  }
  return o;
}
fn put1(s: One) {
  var a = s.a; var b = s.b; let lead = LEAD[s.g]; let ta = s.i[0] > 3u; let tb = s.i[lead] > 3u;
  if (ta) { let t = a.a; a.a = a.b; a.b = t; }
  if (tb) { let t = b.a; b.a = b.b; b.b = t; }
  put(2u, 2u); put(s.g, 6u);
  for (var c = 0u; c < 3u; c++) { put(a.a[c], 6u); put(a.b[c], 6u); put(b.a[c], 6u); put(b.b[c], 6u); }
  put(a.p, 1u); put(b.p, 1u);
  for (var i = 0u; i < 16u; i++) {
    let second = ((GROUPS[s.g] >> i) & 1u) == 1u; let v = select(s.i[i], 7u - s.i[i], select(ta, tb, second));
    put(v, select(3u, 2u, i == 0u || i == lead));
  }
}

@compute @workgroup_size(8, 8) fn pack(@builtin(global_invocation_id) now: vec3u) {
  let id = now + vec3u(0u, ask.down, 0u);
  let size = textureDimensions(pic, ask.level); let blocks = (size + 3u) / 4u;
  if (any(id.xy >= blocks)) { return; }
  var was: array<vec4f, 16>;
  for (var i = 0u; i < 16u; i++) {
    var v = textureLoad(pic, min(id.xy * 4u + vec2u(i & 3u, i >> 2u), size - 1u), ask.layer, ask.level);
    if (ask.srgb == 1u) { v = vec4f(select(1.055 * pow(v.rgb, vec3f(1. / 2.4)) - 0.055, v.rgb * 12.92, v.rgb <= vec3f(0.0031308)), v.a); }
    was[i] = round(v * 255.);
  }
  px = was;
  let s = six(); var f: Five; f.e = 1e12; var r = 0u;
  if (s.e > 64.) { for (var k = 0u; k < 4u; k++) { for (var i = 0u; i < 16u; i++) { px[i] = turned(was[i], k); } let n = five(); if (n.e < f.e) { f = n; r = k; } } }
  px = was;
  var o: One; o.e = 1e12; var clear = false;
  for (var i = 0u; i < 16u; i++) { clear = clear || was[i].w < 254.5; }
  if (!clear && min(s.e, f.e) > 200.) { o = one(); }
  if (o.e < min(s.e, f.e)) { put1(o); } else if (s.e <= f.e) { put6(s); } else { put5(f, r); }
  into[id.y * ask.across + id.x] = out;
}`;

let painted: (t: THREE.Texture) => void = () => undefined;
/** A target that is painted for good, and will only be looked at from here on: it can be packed too. */
export const finished = (t: THREE.Texture): void => painted(t);

export function slim(renderer: THREE.WebGPURenderer): void {
  const q = new URLSearchParams(location.search), b = renderer.backend as N, device = b.device as N, utils = b.textureUtils;
  if (!b.isWebGPUBackend || !utils || q.has('take')) return;
  // a card that is no card at all, but a program, would be at it for minutes
  const soft = /swiftshader|llvmpipe|software/i.test(`${device.adapterInfo?.architecture} ${device.adapterInfo?.description}`);
  const how = q.get('slim') ?? (soft ? 'off' : PHONE ? 'half' : device.features.has('texture-compression-bc') ? 'pack' : 'off');
  if (how !== 'half' && how !== 'pack') return;
  /** how often each was filled anew: what changes again and again, as the telephone on a rider's handlebar does several times a second, is left as it comes */
  const anew = new WeakMap<THREE.Texture, number>();
  const plain = new WeakMap<THREE.Texture, N>(), able = (t: N): boolean => {
    const { width: w, height: h } = b.get(t).texture ?? {};
    return !!w && t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType && (!t.isRenderTargetTexture || t === done) && !t.isStorageTexture && !t.isFramebufferTexture && !t.isCubeTexture && !t.isData3DTexture && !t.isVideoTexture
      && b.get(t).texture.mipLevelCount > 2 && (how === 'half' ? w * h * b.get(t).texture.depthOrArrayLayers >= HALVED && Math.min(w, h) >= 256 : Math.max(w, h) >= PACKED && w % 4 === 0 && h % 4 === 0);
  };
  let pipe: N = null, n = 0, done: N = null;

  const halve = (from: N, d: N): N => {
    const to = device.createTexture({ ...d, label: d.label, size: { width: from.width >> 1 || 1, height: from.height >> 1 || 1, depthOrArrayLayers: from.depthOrArrayLayers }, mipLevelCount: from.mipLevelCount - 1 }), e = device.createCommandEncoder();
    for (let m = 1; m < from.mipLevelCount; m++) e.copyTextureToTexture({ texture: from, mipLevel: m }, { texture: to, mipLevel: m - 1 }, [Math.max(1, from.width >> m), Math.max(1, from.height >> m), from.depthOrArrayLayers]);
    device.queue.submit([e.finish()]);
    return to;
  };
  const pack = (from: N, d: N): N => {
    const srgb = d.format.endsWith('-srgb'), layers = from.depthOrArrayLayers, { GPUBufferUsage: B, GPUTextureUsage: T } = globalThis as N;
    pipe ??= device.createComputePipeline({ label: 'pack', layout: 'auto', compute: { module: device.createShaderModule({ code: PACK }), entryPoint: 'pack' } });
    const to = device.createTexture({ label: d.label, size: { width: from.width, height: from.height, depthOrArrayLayers: layers }, mipLevelCount: from.mipLevelCount, format: srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', usage: T.TEXTURE_BINDING | T.COPY_DST | T.COPY_SRC });
    // a row of blocks begins at a multiple of 256 bytes
    const wide = (m: number) => Math.ceil(Math.ceil(Math.max(1, from.width >> m) / 4) / 16) * 16, high = (m: number) => Math.ceil(Math.max(1, from.height >> m) / 4);
    const room = device.createBuffer({ size: wide(0) * high(0) * 16, usage: B.STORAGE | B.COPY_SRC }), asks: N[] = [], view = from.createView({ dimension: '2d-array' });
    for (let l = 0; l < layers; l++) {
      let e = device.createCommandEncoder(), load = 0;
      for (let m = 0; m < from.mipLevelCount; m++) {
        const across = Math.ceil(Math.max(1, from.width >> m) / 32), rows = Math.ceil(Math.max(1, from.height >> m) / 32), most = Math.max(1, Math.floor((AT_ONCE * 32) / across));
        for (let r = 0; r < rows; r += most) {
          const now = Math.min(most, rows - r);
          if (load && load + now * across > AT_ONCE * 32) { device.queue.submit([e.finish()]); e = device.createCommandEncoder(); load = 0; }
          load += now * across;
          const ask = device.createBuffer({ size: 32, usage: B.UNIFORM | B.COPY_DST, mappedAtCreation: true });
          new Uint32Array(ask.getMappedRange()).set([m, l, wide(m), srgb ? 1 : 0, r * 8]);
          ask.unmap();
          asks.push(ask);
          const p = e.beginComputePass();
          p.setPipeline(pipe);
          p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }, { binding: 1, resource: { buffer: room } }, { binding: 2, resource: { buffer: ask } }] }));
          p.dispatchWorkgroups(across, now);
          p.end();
        }
        e.copyBufferToTexture({ buffer: room, bytesPerRow: wide(m) * 16, rowsPerImage: high(m) }, { texture: to, mipLevel: m, origin: [0, 0, l] }, [Math.ceil(Math.max(1, from.width >> m) / 4) * 4, high(m) * 4, 1]);
      }
      device.queue.submit([e.finish()]);
    }
    room.destroy();
    for (const a of asks) a.destroy();
    return to;
  };
  /** put another picture in its place, and have whoever holds the old one look again */
  const swap = (t: N, to: N): void => {
    const d = b.get(t);
    for (const k of Object.keys(d)) if (k.startsWith('view-')) delete d[k];
    d.texture = to;
    (renderer as N)._textures.get(t).generation = -++n;
  };
  const slimmer = (t: N): void => {
    if (!able(t) || (anew.get(t) ?? 0) > 2) return;
    const d = b.get(t), from = d.texture, desc = d.textureDescriptorGPU;
    if (how === 'half') swap(t, halve(from, desc));
    else {
      const { width: w, height: h, depthOrArrayLayers: l } = from, small = LESS && w * h * l >= HALVED && Math.min(w, h) >= 256 && w % 8 === 0 && h % 8 === 0 ? halve(from, desc) : null;
      swap(t, pack(small ?? from, desc));
      small?.destroy();
    }
    from.destroy();
    if (t === done) return;
    plain.set(t, desc);
    const im = t.image;
    if (how !== 'half' || t.userData.kept) return;
    t.source.data = { width: im.width, height: im.height, depth: im.depth ?? 1, data: null };
    t.mipmaps.length = 0;
    im.close?.();
  };

  const update = b.updateTexture, mips = b.generateMipmaps;
  b.updateTexture = function (t: N, o: N) {
    const d = plain.get(t);
    // it is filled anew: that wants the whole of it again
    if (d) { const old = b.get(t).texture; anew.set(t, (anew.get(t) ?? 0) + 1); plain.delete(t); swap(t, device.createTexture(d)); setTimeout(() => old.destroy()); }
    update.call(this, t, o);
    if (t.mipmaps?.length) slimmer(t);
  };
  b.generateMipmaps = function (t: N) { mips.call(this, t); slimmer(t); };
  painted = (t) => { if (how === 'pack') { done = t; slimmer(t); done = null; } };
}
