// Wind on ground that was drawn once (the room, October 9: pieces are STRIPS a third of the window tall; the kept
// layers are the picture, the height, and the bare ground at half size; a strip has a canvas only near the window;
// the trail's earth is worn into the layers, see BAKE_FRAG). Each piece of the ride (_wyoming-room-ride.ts) keeps three layers as GPU
// textures on the engine's own WebGPU device: the picture, the same picture with the sage's leaves and wood hidden
// (what shows where a crown leans away), and how tall each pixel stands over the ground (metres, from two depth
// draws under the parallel lens: with the plants and without). A page-laid canvas per piece is a WebGPU canvas on
// that device; every animation frame the pieces on screen are painted again by one fragment pass each: a crown's
// pixels are carried along the wind's line on the page by their height (a foot never moves) in the island's
// own gust trains (sage/sway.ts: 14 m and 5.3 m trains riding downwind at the wind's speed, fronts bowed), plus a
// pointer's gust that springs back. The compositor still carries the canvases with the page; script only repaints
// inside them. No three in the frame loop.
//
// A displaced picture is made by looking back along the wind's line for the tallest stored pixel that lands here
// (whole pixels, so nothing is resampled and the sage keeps its 1:1 detail); where a crown has left and nothing
// arrives, the bare ground shows. The gust's phase comes from the page's place (world metres), so a gust crosses a
// seam unbroken, and a look-up that leaves the piece reads the neighbour's layers.
//
// Later light, on the same layers (not built): see the report in docs; `height` gives the shadow a crown would throw
// (march toward the sun along the page), the bare layer gives the ground it falls on.

/* eslint-disable @typescript-eslint/no-explicit-any */
const HMAX = 3; // metres the height layer holds (r8, square-root coded)
const GUSTS = 6;

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// ---- the height layer: the bare ground's depth less the planted one, along a ray pitched P below the horizon
const HEIGHT_FRAG = /* wgsl */ `
struct HU { near: f32, far: f32, mode: f32, sinP: f32, hmax: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<uniform> u: HU;
@group(0) @binding(1) var dFull: texture_depth_2d;
@group(0) @binding(2) var dBare: texture_2d<f32>;
// metres along the line of sight for a stored depth: 0 linear, 1 reversed linear, 2 logarithmic
fn dist(d: f32) -> f32 {
  if (u.mode > 1.5) { return u.near * pow(u.far / u.near, d); }
  if (u.mode > 0.5) { return u.near + (1.0 - d) * (u.far - u.near); }
  return u.near + d * (u.far - u.near);
}
fn tall(p: vec2i, s: i32) -> f32 {
  return max(textureLoad(dBare, clamp(p, vec2i(0), vec2i(textureDimensions(dFull)) - vec2i(1)), 0).r - dist(textureLoad(dFull, p, 0)), 0.0) * u.sinP;
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let m = vec2i(textureDimensions(dFull)) - vec2i(1);
  // the tallest of the pixel's four samples and of its four neighbours: the picture's antialiased rim rides with its crown
  var h = max(max(tall(p, 0), tall(p, 1)), max(tall(p, 2), tall(p, 3)));
  h = max(h, tall(clamp(p + vec2i(1, 0), vec2i(0), m), 0));
  h = max(h, tall(clamp(p - vec2i(1, 0), vec2i(0), m), 1));
  h = max(h, tall(clamp(p + vec2i(0, 1), vec2i(0), m), 2));
  h = max(h, tall(clamp(p - vec2i(0, 1), vec2i(0), m), 3));
  // under 3 cm is the ground's own depth noise and litter: still
  h = select(h, 0.0, h < 0.03);
  return vec4f(sqrt(clamp(h / u.hmax, 0.0, 1.0)), 0.0, 0.0, 1.0);
}`;

// the bare ground's distance, kept between the two depth draws (one multisampled target serves both)
const BARE_FRAG = /* wgsl */ `
struct HU { near: f32, far: f32, mode: f32, sinP: f32, hmax: f32, p0: f32, p1: f32, p2: f32 };
@group(0) @binding(0) var<uniform> u: HU;
@group(0) @binding(1) var dFull: texture_depth_2d;
fn dist(d: f32) -> f32 {
  if (u.mode > 1.5) { return u.near * pow(u.far / u.near, d); }
  if (u.mode > 0.5) { return u.near + (1.0 - d) * (u.far - u.near); }
  return u.near + d * (u.far - u.near);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  // the nearest of the four samples: a plant must stand clear of every one of them to count as tall
  let d = min(min(dist(textureLoad(dFull, p, 0)), dist(textureLoad(dFull, p, 0))), min(dist(textureLoad(dFull, p, 0)), dist(textureLoad(dFull, p, 0))));
  return vec4f(d, 0.0, 0.0, 1.0);
}`;

// the crown as one body: each plant pixel's height becomes the mean of the plant pixels round it (a Gaussian, sigma
// px, in two passes), so neighbouring leaves are carried together and the picture is not scrambled leaf by leaf;
// ground stays exactly 0 (the raw layer is the mask), so a crown's edge stays an edge
const BLUR_FRAG = /* wgsl */ `
struct BU { step: vec2f, sigma: f32, last: f32 };
@group(0) @binding(0) var<uniform> u: BU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var raw: texture_2d<f32>;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let m = vec2i(textureDimensions(src)) - vec2i(1);
  var sum = 0.0; var wsum = 0.0;
  for (var i = -7; i <= 7; i++) {
    let o = f32(i) * u.sigma * 0.36;
    let q = clamp(p + vec2i(round(u.step * o)), vec2i(0), m);
    let w = exp(-0.5 * (o * o) / (u.sigma * u.sigma));
    let t = textureLoad(src, q, 0);
    if (u.last < 0.5) { let on = step(0.001, t.r); sum += t.r * t.r * w * on; wsum += w * on; } // first pass: raw (square-root coded) in
    else { sum += t.r * w; wsum += t.g * w; }
  }
  if (u.last < 0.5) { return vec4f(sum, wsum, 0.0, 1.0); }
  let r = textureLoad(raw, p, 0).r;
  if (r <= 0.0 || wsum <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  return vec4f(max(sqrt(clamp(sum / wsum, 0.0, 1.0)), 1.0 / 255.0), 0.0, 0.0, 1.0);
}`;

const WIND_FRAG = /* wgsl */ `
struct U {
  origin: vec2f,   // this piece's top left on the page, device px
  size: vec2f,     // the piece, device px
  band: vec2f,     // rows of the piece to paint with wind (the window and a margin); the rest is the still picture
  time: f32, amp: f32,
  dir: vec2f,      // the wind's direction of travel: east, north
  speed: f32, pxm: f32,   // m/s; device px a metre
  sinP: f32, cosP: f32, v0: f32, gain: f32,
  shimmer: f32, marks: f32, dpr: f32, show: f32,
  hover: vec4f,    // metres of lean at 1 m, radius m, front's speed m/s, -
  gusts: array<vec4f, ${GUSTS}>, // page x, y (device px), start time, strength 0..1
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var col: texture_2d<f32>;
@group(0) @binding(2) var bare: texture_2d<f32>;
@group(0) @binding(3) var hgt: texture_2d<f32>;
@group(0) @binding(4) var colUp: texture_2d<f32>;
@group(0) @binding(5) var hgtUp: texture_2d<f32>;
@group(0) @binding(6) var colDn: texture_2d<f32>;
@group(0) @binding(7) var hgtDn: texture_2d<f32>;

const HMAX: f32 = ${HMAX}.0;
const HTOP: f32 = 1.2; // metres: taller than this leans no further (trees are not in the layer; this bounds the search)

fn tallAt(s: vec2i) -> f32 {
  let H = i32(u.size.y);
  let x = clamp(s.x, 0, i32(u.size.x) - 1);
  var v: f32;
  if (s.y < 0) { v = textureLoad(hgtUp, vec2i(x, max(s.y + H, 0)), 0).r; }
  else if (s.y >= H) { v = textureLoad(hgtDn, vec2i(x, min(s.y - H, H - 1)), 0).r; }
  else { v = textureLoad(hgt, vec2i(x, s.y), 0).r; }
  return v * v * HMAX;
}
fn colAt(s: vec2i) -> vec3f {
  let H = i32(u.size.y);
  let x = clamp(s.x, 0, i32(u.size.x) - 1);
  if (s.y < 0) { return textureLoad(colUp, vec2i(x, max(s.y + H, 0)), 0).rgb; }
  if (s.y >= H) { return textureLoad(colDn, vec2i(x, min(s.y - H, H - 1)), 0).rgb; }
  return textureLoad(col, vec2i(x, s.y), 0).rgb;
}
// how far a point h metres up is carried, for 1 at a metre: the island's top moves with the plant's height; a foot never moves
fn reach(h: f32) -> f32 { return min(h, HTOP) * smoothstep(0.0, 0.3, h); }
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }

// metres a point 1 m up its plant is carried along the wind, about where the still picture has it (sway.ts's trains
// with their mean taken out: the picture was drawn already leaning)
fn field(G: vec2f) -> f32 {
  let north = G.x / u.pxm;
  let east = (G.y / u.pxm + u.v0) / u.sinP;
  let along = east * u.dir.x + north * u.dir.y;
  let across = north * u.dir.x - east * u.dir.y;
  let bow = sin(across * 0.31) * 1.3 + sin(across * 0.83 + 1.7) * 0.5;
  let gust = sin((along - u.time * u.speed) * (6.2832 / 14.0) + bow) * 0.5;
  let second = sin((along - u.time * u.speed * 1.25) * (6.2832 / 5.3) + bow * 1.7) * 0.3;
  var g = (gust * 0.6 + second) * u.speed * u.speed * 0.0026 * u.gain;
  for (var i = 0; i < ${GUSTS}; i++) {
    let q = u.gusts[i];
    if (q.w <= 0.0) { continue; }
    let dm = distance(G, q.xy) / u.pxm;
    let tt = u.time - q.z - dm / u.hover.z;
    if (tt <= 0.0 || tt > 2.5 || dm > u.hover.y * 3.0) { continue; }
    // a push and a spring back: out in a fifth of a second, home through a small rebound, still by about a second
    let spring = exp(-tt * 3.4) * sin(tt * 7.2) * 1.9;
    g += u.hover.x * q.w * exp(-dm * dm / (2.0 * u.hover.y * u.hover.y)) * spring;
  }
  return g * u.amp;
}

@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let G = vec2f(p) + vec2f(0.5) + u.origin;
  if (u.marks > 0.5) {
    let c = G / u.dpr;
    let my = (c.y - 100.0) - floor((c.y - 100.0) / 200.0) * 200.0;
    if (c.x >= 300.0 && c.x < 308.0 && my >= 0.0 && my < 8.0 && c.y >= 100.0) { return vec4f(1.0, 0.0, 1.0, 1.0); }
  }
  if (pos.y < u.band.x || pos.y >= u.band.y) { return vec4f(textureLoad(col, p, 0).rgb, 1.0); }
  if (u.show > 0.5) {
    let h = tallAt(p);
    if (u.show < 1.5) { return vec4f(vec3f(h / 1.5), 1.0); }
    if (u.show < 2.5) { return vec4f(textureLoad(bare, p / 2, 0).rgb, 1.0); }
    let gg = field(G) * 20.0;
    return vec4f(max(gg, 0.0), abs(gg) * 0.3, max(-gg, 0.0), 1.0);
  }
  // the wind's line on the page: north is page right, east is page down foreshortened by the pitch
  let line = vec2f(u.dir.y, u.dir.x * u.sinP);
  let ll = max(length(line), 1e-4);
  let k = field(G) * u.pxm * ll; // device px a point 1 m up moves along the line, signed
  let ak = abs(k);
  let stepv = line / ll * sign(k);
  let J = min(i32(ceil(ak * HTOP)), 12);
  var bestH = -1.0; var bestS = p;
  var nearE = 1e9; var nearH = 0.0; var nearS = p;
  for (var j = 0; j <= J; j++) {
    let s = p - vec2i(round(stepv * f32(j)));
    let h = tallAt(s);
    let e = abs(ak * reach(h) - f32(j));
    if (e <= 0.6 && h > bestH) { bestH = h; bestS = s; }
    if (e < nearE) { nearE = e; nearH = h; nearS = s; }
  }
  var rgb: vec3f;
  if (bestH < 0.0) {
    if (nearE <= 1.5) { bestH = nearH; bestS = nearS; rgb = colAt(bestS); }
    else { bestH = 0.0; rgb = textureLoad(bare, p / 2, 0).rgb; }
  } else { rgb = colAt(bestS); }
  // leaves turning: a small flicker of light that rides with the leaf, more in a gust
  if (u.shimmer > 0.0 && bestH > 0.05) {
    let cell = floor((vec2f(bestS) + u.origin) / 3.0);
    let r = hash(cell);
    let tremble = sin(u.time * (5.5 + r * 3.0) + hash(cell + 7.3) * 6.2832);
    let m = clamp(bestH * 2.5, 0.0, 1.0) * (0.35 + min(ak * 0.25, 0.65)) * u.amp;
    rgb *= 1.0 + u.shimmer * tremble * m;
  }
  return vec4f(rgb, 1.0);
}`;
// ---- the bake (the room, October 9): a strip's kept layers from the scratch ones. Off the trail it is a copy.
// THE TRAIL (fourth builder, October 9): one worn band about 3 m wide under the rail's words. The plants that would
// reach the words are not in the pictures at all (the room takes them out of the sage's own instances before the
// strip is drawn, so their shade goes with them and every neighbour is whole); here only the EARTH is worn, on ground
// pixels (height 0: a neighbour's crown overhangs the shoulder untouched), from the page's place in world metres so
// strips meet without a seam and nothing repeats. It must carry the rail's dark ink at 4.5:1, so its tone is held
// even: pale sunlit dust (u.pale, one lightness) that keeps a share of the ground's own light, never a deep shade;
// two lanes a little more worn where horses go in file; hoof prints at 1:1 of four kinds (the whole shoe, the toe
// alone, a pressed oval, a slid double), old and new, either way along the track; small stones; dry
// straw tufts, most by the shoulders; a shoulder that crumbles into the bench in patches.
// TRACK: one texel a row of the strip: r its left edge, g its right edge (device px across the page), b how much of
// the track is there (0 to 1: its start).
const BAKE_FRAG = /* wgsl */ `
struct B { origin: vec2f, pxm: f32, sinP: f32, v0: f32, trail: f32, lumRef: f32, prints: f32, pale: vec4f, sun: vec4f };
@group(0) @binding(0) var<uniform> u: B;
@group(0) @binding(1) var col: texture_2d<f32>;
@group(0) @binding(2) var bareF: texture_2d<f32>;
@group(0) @binding(3) var hgt: texture_2d<f32>;
@group(0) @binding(4) var track: texture_2d<f32>;
fn h1(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn h2(p: vec2f) -> vec2f { return fract(sin(vec2f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)))) * 43758.5453); }
fn vn(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2f(1.0, 0.0)), w.x), mix(h1(i + vec2f(0.0, 1.0)), h1(i + vec2f(1.0, 1.0)), w.x), w.y);
}
fn fbm(p: vec2f) -> f32 { return vn(p) * 0.5 + vn(p * 2.03 + vec2f(17.0, 5.0)) * 0.3 + vn(p * 4.1 + vec2f(3.0, 41.0)) * 0.2; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }
fn trackAt(row: i32) -> vec3f { return textureLoad(track, vec2i(0, clamp(row, 0, i32(textureDimensions(track).y) - 1)), 0).rgb; }
// one set of hoof prints: a grid of cell metres, a print in a share dens of its squares, turned along the track
// (either way: horses go out and come home), each of one of four kinds by its own draw.
// x: how dark (the pressed rim, the wall away from the sun darker), y: how light (the lip the sun catches).
fn prints(m: vec2f, cell: f32, dens: f32, ang: f32, seed: f32) -> vec2f {
  let g = m / cell; let c0 = floor(g);
  var o = vec2f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2f(f32(i), f32(j));
    let r = h2(c + vec2f(seed, seed * 1.7));
    if (r.x > dens) { continue; }
    let r2 = h2(c + vec2f(seed + 31.0, 7.0));
    let r3 = h2(c + vec2f(seed * 0.3 + 3.0, 91.0));
    let ctr = (c + vec2f(0.5) + (r2 - vec2f(0.5)) * 0.9) * cell;
    let R = 0.04 + 0.034 * r.y;
    var a = ang + (h1(c + vec2f(5.0, seed)) - 0.5) * 1.1;
    if (r2.x > 0.5) { a += 3.14159; }
    let d = (m - ctr) / R;
    var q = vec2f(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); // q.y along the horse's way
    q.x *= 0.85 + 0.4 * r3.x; // narrow and round hooves
    if (dot(q, q) > 4.0) { continue; }
    let wob = (vn(m * 83.0 + c) - 0.5) * 0.26; // a print in dust is never a clean ring
    let l = length(q) + wob;
    let side = dot(d / max(length(d), 1e-3), u.sun.xy); // +1: the wall the sun does not reach
    let fresh = 0.25 + 0.75 * r2.y * sqrt(r2.y); // most are old and nearly gone
    let kind = r3.y;
    var dark = 0.0; var lite = 0.0;
    if (kind < 0.42) {
      // the whole shoe: a ring open at the heel, the sole faintly pressed
      let ring = smoothstep(0.42, 0.1, abs(l - 0.78)) * smoothstep(-0.35, 0.45, q.y);
      dark = ring * (0.6 + 0.4 * side) + 0.22 * smoothstep(0.8, 0.3, l) * smoothstep(-0.8, 0.0, q.y);
      lite = smoothstep(0.3, 0.05, abs(l - 1.12)) * smoothstep(-0.2, 0.6, -side) * smoothstep(-0.35, 0.45, q.y);
    } else if (kind < 0.66) {
      // the toe alone: a short arc where the hoof dug in and rolled off
      let arc = smoothstep(0.34, 0.08, abs(l - 0.8)) * smoothstep(0.25, 0.75, q.y / max(l, 0.2));
      dark = arc * (0.7 + 0.3 * side);
      lite = 0.6 * smoothstep(0.26, 0.05, abs(l - 1.1)) * smoothstep(0.4, 0.8, q.y / max(l, 0.2)) * smoothstep(-0.2, 0.6, -side);
    } else if (kind < 0.86) {
      // an old print: a soft pressed oval with no rim left
      dark = 0.55 * smoothstep(1.05, 0.35, length(q * vec2f(1.0, 0.82)) + wob);
    } else {
      // a slid step: the shoe twice, a third of its length apart
      let q2 = q - vec2f(0.12, 0.62);
      let l2 = length(q2) + wob;
      dark = max(smoothstep(0.4, 0.1, abs(l - 0.78)) * smoothstep(-0.35, 0.45, q.y), 0.7 * smoothstep(0.4, 0.1, abs(l2 - 0.78)) * smoothstep(-0.35, 0.45, q2.y)) * (0.6 + 0.4 * side);
      dark = max(dark, 0.3 * smoothstep(0.5, 0.1, abs(q.x)) * smoothstep(0.0, 0.3, q.y) * smoothstep(1.5, 0.9, q.y));
    }
    o.x = max(o.x, fresh * dark);
    o.y = max(o.y, fresh * lite);
  } }
  return o;
}
// dry straw tufts: x how much straw at m, y the small dark at a tuft's foot. near: 0 in the track's middle, 1 at a shoulder
fn tufts(m: vec2f, near: f32) -> vec2f {
  let cell = 0.31; let c0 = floor(m / cell);
  var o = vec2f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = c0 + vec2f(f32(i), f32(j));
    let r = h2(c + vec2f(61.0, 17.0));
    if (r.x > 0.012 + 0.5 * near * near * near) { continue; }
    let ctr = (c + vec2f(0.5) + (h2(c + vec2f(4.0, 29.0)) - vec2f(0.5)) * 0.9) * cell;
    let d = m - ctr; let rad = length(d);
    let R = 0.05 + 0.1 * r.y;
    if (rad > R) { continue; }
    let ang = atan2(d.y, d.x);
    let K = 5.0 + floor(r.y * 7.0);
    let sp = ang * K / 6.2832 + r.x * 40.0;
    let id = floor(sp);
    let len = R * (0.45 + 0.55 * h1(vec2f(id, c.x + c.y * 7.0)));
    let across = abs(fract(sp) - 0.5) * rad * 6.2832 / K; // metres off the blade's line
    let fan = smoothstep(-0.2, 0.7, cos(ang - r.x * 80.0)); // blades lean one way from the foot
    let blade = smoothstep(0.006, 0.002, across) * smoothstep(len, len * 0.6, rad) * smoothstep(0.004, 0.012, rad) * fan;
    o.x = max(o.x, blade * (0.5 + 0.5 * h1(vec2f(id + 3.0, c.y))));
    o.y = max(o.y, smoothstep(0.02, 0.006, rad));
  } }
  return o;
}
// the ground at G (device px on the page), base: what was drawn there with no trail
// (r10-wypolish) the trail's share at the last ground() (0 off it), for the sketch's offsets: they are the ground's,
// not the trail's, whose dust is the measured pale
var<private> gT: f32;
fn ground(base: vec3f, G: vec2f, row: i32) -> vec3f {
  gT = 0.0;
  let tr = trackAt(row);
  if (tr.b <= 0.004) { return base; }
  let wide = (tr.g - tr.r) / u.pxm;
  let dOut = max(tr.r - G.x, G.x - tr.g) / u.pxm; // metres outside the band (inside: negative)
  if (dOut > 0.6) { return base; }
  let m = vec2f(G.x / u.pxm, (G.y / u.pxm + u.v0) / u.sinP); // metres: north, east
  // the shoulder: the edge wanders (half-metre and hand-sized), and breaks into patches of worn and unworn ground.
  // 0.19 m inside the edge the earth is all dust whatever the noise draws (the words stand further in than that)
  // (outside it the dust thins over a third of a metre: scuffed earth among the first plants, not a painted edge)
  let e = dOut + 0.16 * (fbm(m * 1.7) - 0.5) + 0.1 * (fbm(m * 6.3 + vec2f(9.0, 2.0)) - 0.5);
  var t = 1.0 - smoothstep(-0.06, 0.34, e);
  // (r10-wypolish) fine: 1 for a strip; 0 for the sketch (u.sun.z = 1), whose 2 cm pixels cannot hold the hand-sized noise
  let fine = 1.0 - u.sun.z;
  t = mix(t, smoothstep(0.25, 0.75, t + ((vn(m * 23.0) - 0.5) * 0.9 * fine + (vn(m * 61.0) - 0.5) * 0.4 * fine + (fbm(m * 3.1 + vec2f(2.0, 50.0)) - 0.5) * 0.8) * (1.0 - t) * 2.2), 0.8);
  t *= tr.b;
  if (t <= 0.002) { return base; }
  // the ground's own light: a share of its grain and of any shade on it, never deep (a tree's shadow thins on dust)
  let r = clamp(lum(base) / u.lumRef, 0.3, 1.25);
  let light = clamp(mix(1.0, r / 0.72, 0.3), 0.88, 1.07);
  let near = smoothstep(-0.9, -0.1, dOut); // 0 in the middle, 1 at a shoulder
  var dust = u.pale.rgb;
  // two lanes a little more worn (paler), each wandering on its own
  let ax = (G.x - tr.r) / u.pxm;
  let la = ax - wide * (0.34 + 0.05 * sin(m.y / 7.3 + 1.0) + 0.03 * sin(m.y / 2.9));
  let lb = ax - wide * (0.68 + 0.05 * sin(m.y / 5.1 + 2.6) + 0.025 * sin(m.y / 3.7 + 0.8));
  let lane = max(exp(-la * la / 0.07), exp(-lb * lb / 0.07));
  dust *= 1.0 + 0.045 * lane - 0.03 * near;
  dust *= 1.0 + 0.09 * (fbm(m * 0.83 + vec2f(40.0, 13.0)) - 0.5) + 0.08 * (fbm(m * 5.1) - 0.5) + (0.06 * (h1(floor(m * 97.0)) - 0.5) + 0.04 * (h1(floor(m * 211.0) + vec2f(3.0, 9.0)) - 0.5)) * fine;
  // a little warmer and darker where the dust is thin (damp earth under the powder), in long patches
  let thin = smoothstep(0.55, 0.8, fbm(vec2f(m.x * 2.3, m.y * 0.9) + vec2f(71.0, 5.0)));
  dust = mix(dust, dust * vec3f(0.96, 0.93, 0.89), thin * 0.6);
  if (u.prints > 0.5) {
    let ang = 0.0; // the track runs straight down the page
    let dens = (0.14 + 0.5 * lane) * (1.0 - 0.6 * near);
    let p1 = prints(m, 0.19, dens, ang, 1.0);
    let p2 = prints(m + vec2f(0.37, 0.11), 0.27, dens * 0.8, ang, 47.0);
    let pd = max(p1.x, p2.x * 0.8); let pl = max(p1.y, p2.y * 0.8);
    dust *= (1.0 - 0.2 * pd + 0.08 * pl) * (1.0 + 0.07 * (fbm(m * 13.0 + vec2f(5.0, 88.0)) - 0.5));
    // small stones with their own shade (the drag scuffs are out: a dash ending at a print read as a written note)
    let st = floor(m / 0.085); let str = h2(st + vec2f(19.0, 3.0));
    if (str.x < 0.1 + 0.14 * near) {
      let sd = (fract(m / 0.085) - vec2f(0.5) - (h2(st + vec2f(8.0, 55.0)) - vec2f(0.5)) * 0.6) * 0.085;
      let rad = 0.006 + 0.016 * str.y * str.y;
      dust *= 1.0 - 0.14 * smoothstep(rad * 1.2, rad * 0.3, length(sd + u.sun.xy * rad * 0.9));
      dust = mix(dust, u.pale.rgb * (0.9 + 0.22 * h1(st)), smoothstep(rad, rad * 0.6, length(sd)));
    }
    let tf = tufts(m, near);
    dust = mix(dust * (1.0 - 0.1 * tf.y * near), u.pale.rgb * vec3f(1.08, 1.06, 0.94), tf.x * 0.6);
  }
  gT = t;
  return mix(base, dust * light, t);
}
struct Out { @location(0) c: vec4f, @location(1) h: vec4f };
@fragment fn f(@builtin(position) pos: vec4f) -> Out {
  let p = vec2i(pos.xy);
  let hr = textureLoad(hgt, p, 0).r;
  var o: Out;
  o.c = vec4f(textureLoad(col, p, 0).rgb, 1.0); o.h = vec4f(hr, 0.0, 0.0, 1.0);
  if (u.trail < 0.5 || hr > 0.0) { return o; }
  o.c = vec4f(ground(o.c.rgb, pos.xy + u.origin, p.y), 1.0);
  return o;
}
// (r10-wypolish) THE SKETCH'S PAINT: one sketch block's picture (the engine's, at the sketch's pixels) made to stand in
// for the strips it lies under: a small colour offset (the strips' fine grain, stones and litter each carry a little
// sky-lit shade that the sketch's coarse pixels average away, so its ground came out yellower; measured at 1:1 against
// the strips at four stops), the trail's dust by the bake's own ground() (the same metres, the same noise, on this
// GPU; prints, stones and tufts are left out, they are under a sketch pixel), on ground only (the mask's red: a crown,
// from the sage's own records), and the evening as the night pass has it (_wyoming-room-night.ts LIGHT_FRAG, the
// sunset hold), its low sun's long shade from the mask's green (the crowns' shades, drawn from the same records).
struct SK { off: vec4f, offC: vec4f, stops: vec4f, stopE: f32, full: f32, evOn: f32, dbg: f32 };
@group(0) @binding(5) var<uniform> sk: SK;
fn skStage(y: f32) -> f32 {
  let a = sk.stops;
  if (y <= a.x) { return 0.0; }
  if (y < a.y) { return (y - a.x) / (a.y - a.x); }
  if (y < a.z) { return 1.0 + (y - a.y) / (a.z - a.y); }
  if (sk.full < 0.5) { return 2.0; }
  if (y < a.w) { return 2.0 + (y - a.z) / (a.w - a.z); }
  if (y < sk.stopE) { return 3.0 + (y - a.w) / (sk.stopE - a.w); }
  return 4.0;
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let mk = textureLoad(hgt, p, 0);
  if (sk.dbg > 0.5) { return vec4f(mk.r, mk.g, 0.0, 1.0); }
  // the offset: the ground's (off) and a crown's (offC)
  let raw = textureLoad(col, p, 0).rgb;
  let o3 = mix(sk.off.rgb, sk.offC.rgb, mk.r);
  var c = clamp(raw + o3, vec3f(0.0), vec3f(1.0));
  if (u.trail > 0.5 && mk.r < 0.999) { let tr = ground(raw, pos.xy + u.origin, p.y); c = mix(clamp(tr + o3 * (1.0 - gT), vec3f(0.0), vec3f(1.0)), c, mk.r); }
  if (sk.evOn > 0.5) {
    let s = skStage(pos.y + u.origin.y);
    if (s > 0.0) {
      let c0 = vec3f(1.0); let c1 = vec3f(1.05, 0.9, 0.7); let c2 = vec3f(0.74, 0.57, 0.52); let c3 = vec3f(0.36, 0.42, 0.57); let c4 = vec3f(0.2, 0.265, 0.41);
      var M = mix(c0, c1, clamp(s, 0.0, 1.0));
      M = mix(M, c2, clamp(s - 1.0, 0.0, 1.0));
      M = mix(M, c3, clamp(s - 2.0, 0.0, 1.0));
      M = mix(M, c4, clamp(s - 3.0, 0.0, 1.0));
      var sunK = smoothstep(0.1, 1.0, s) * (1.0 - smoothstep(1.35, 2.0, s));
      var shadeC = vec3f(0.5, 0.56, 0.74);
      if (sk.full < 0.5) {
        let k2 = clamp(s - 1.0, 0.0, 1.0);
        M = mix(mix(c0, c1, clamp(s, 0.0, 1.0)), vec3f(1.04, 0.76, 0.5), k2);
        sunK = smoothstep(0.1, 1.0, s);
        shadeC = mix(vec3f(0.7, 0.7, 0.8), vec3f(0.72, 0.66, 0.76), k2);
      }
      let b = mk.g;
      M *= mix(vec3f(1.0), shadeC, b * sunK) * (1.0 + 0.08 * (1.0 - b) * sunK);
      c = clamp(c * M, vec3f(0.0), vec3f(1.0));
    }
  }
  return vec4f(c, 1.0);
}
// the bare ground kept for the wind (what shows where a crown leans away), half the pixels each way
@fragment fn fh(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy) * 2;
  let b = textureLoad(bareF, p, 0).rgb;
  if (u.trail < 0.5) { return vec4f(b, 1.0); }
  return vec4f(ground(b, vec2f(p) + vec2f(0.5) + u.origin, p.y), 1.0);
}`;

export interface WindOptions {
  device: any; // GPUDevice (the engine's)
  /** strip size, device px; the window's height, CSS px */
  width: number; height: number; winH: number;
  /** device px a metre; device px a CSS px */
  pxm: number; dpr: number;
  sinP: number; cosP: number; v0: number;
  /** m/s and the compass bearing the wind blows FROM */
  wind: { speed: number; fromDeg: number };
  gain: number; shimmer: number; marks: boolean; margin: number;
  /** px (device): the height layer's smoothing within a plant; 0 keeps each pixel's own height */
  smooth: number;
  hover: { lean: number; radius: number; front: number };
}
/** the track for one strip: `rows` holds 4 floats a device row (its left and right edges in device px, how much of it is there 0..1, one spare); the dust's colour; the
 *  bench's bare ground's luminance in the sun (the dust keeps the ground's light against it); the sun's way on the ground (north, east) */
export interface TrailMap { rows: Float32Array; pale: [number, number, number]; lumRef: number; sun: [number, number]; prints: boolean }
/** (r10-wypolish) one sketch block's paint (BAKE_FRAG fs): the block's top on the page and the device px a metre, both
 *  at the sketch's pixels; the trail as for a strip (rows: 4 floats a sketch row), or none; the mask (RGBA, w x h: red a
 *  crown, green the low sun's long shade); the colour offset (0..1 units); the evening's stops (sketch device px down
 *  the page) and whether the page runs on to the night */
export interface SketchPaint { originY: number; pxm: number; trail: TrailMap | null; mask: Uint8ClampedArray; off: [number, number, number]; offC: [number, number, number]; ev: { stops: number[]; full: boolean } | null; debug?: boolean }
interface Layers { k: number; canvas: HTMLCanvasElement; ctx: any | null; col: any | null; bare: any | null; hgt: any | null; ubuf: any; bind: any | null; readyAt: number; stale: boolean }

export function createWind(o: WindOptions) {
  const dev = o.device;
  const g = (globalThis as any);
  const TU = g.GPUTextureUsage, BU = g.GPUBufferUsage;
  const format: string = (navigator as any).gpu.getPreferredCanvasFormat();
  const W = o.width, H = o.height, W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2);
  const mod = (code: string): any => dev.createShaderModule({ code });
  const vert = mod(VERT);
  const pipe = (code: any, entry: string, fmts: string[]): any => dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: code, entryPoint: entry, targets: fmts.map((format) => ({ format })) }, primitive: { topology: 'triangle-list' } });
  const windPipe = pipe(mod(WIND_FRAG), 'f', [format]);
  const heightPipe = pipe(mod(HEIGHT_FRAG), 'f', ['r8unorm']);
  const barePipe = pipe(mod(BARE_FRAG), 'f', ['r32float']);
  const blurMod = mod(BLUR_FRAG), bakeMod = mod(BAKE_FRAG);
  const blurA = pipe(blurMod, 'f', ['rg16float']), blurB = pipe(blurMod, 'f', ['r8unorm']);
  const bakePipe = pipe(bakeMod, 'f', ['rgba8unorm', 'r8unorm']), bakeHalf = pipe(bakeMod, 'fh', ['rgba8unorm']);
  const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const bbufA = dev.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST }), bbufB = dev.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  // every texture made here is counted (bytes), so the room can say what it holds
  const BPP: Record<string, number> = { rgba8unorm: 4, r8unorm: 1, r32float: 4, rg16float: 4, rgba32float: 16 };
  let bytes = 0;
  const sizes = new WeakMap<object, number>();
  const tex = (fmt: string, w = W, h = H): any => { const t = dev.createTexture({ size: [w, h], format: fmt, usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT }); sizes.set(t, w * h * BPP[fmt]); bytes += w * h * BPP[fmt]; return t; };
  const kill = (t: any): null => { if (t) { bytes -= sizes.get(t) ?? 0; t.destroy(); } return null; };
  const none = tex('rgba8unorm', 1, 1), noneH = tex('r8unorm', 1, 1); // stand-ins: a strip with no neighbour
  const hbuf = dev.createBuffer({ size: 32, usage: BU.UNIFORM | BU.COPY_DST });
  const kbuf = dev.createBuffer({ size: 64, usage: BU.UNIFORM | BU.COPY_DST });
  const noTrack = dev.createTexture({ size: [1, 1], format: 'rgba32float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  let trackTex: any = null;
  const from = (o.wind.fromDeg * Math.PI) / 180;
  const dirE = -Math.sin(from), dirN = -Math.cos(from);
  const UN = 20 + 4 + GUSTS * 4;
  const data = new Float32Array(UN);
  const gusts: { x: number; y: number; t: number; s: number }[] = [];
  const pieces = new Map<number, Layers>();
  const t00 = performance.now();
  let frozen: number | null = null;
  let show = 0;
  const now = (): number => frozen ?? (performance.now() - t00) / 1000;
  /** amp: the whole wind's share (the room holds it at 0 until the page is let go, then eases it in) */
  const live = { gain: o.gain, shimmer: o.shimmer, on: true, amp: 1 };

  // ---- the scratch layers one strip is made in (freed when the ride rests)
  const S: Record<string, any> = {};
  const scratch = (name: string, fmt: string): any => (S[name] ??= tex(fmt));
  const freeScratch = (): void => { for (const k of Object.keys(S)) { kill(S[k]); delete S[k]; } };
  const copyFrom = (source: HTMLCanvasElement, into: any): void => { dev.queue.copyExternalImageToTexture({ source }, { texture: into }, [W, H]); };
  /** The engine's canvas, just drawn (same task): the picture, the picture without plants, and without their shade too. */
  const setColour = (source: HTMLCanvasElement): void => copyFrom(source, scratch('col', 'rgba8unorm'));
  const setBare = (source: HTMLCanvasElement): void => copyFrom(source, scratch('bare', 'rgba8unorm'));
  const quad = (p: any, bind: any, targets: any[]): void => {
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: targets.map((t) => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] })) });
    pass.setPipeline(p); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };
  const bg = (p: any, entries: any[]): any => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: entries.map((resource, binding) => ({ binding, resource })) });
  /** The height layer from two draws' depth (GPUTexture, one sample): first the scene without the plants
   *  (setBareDepth), then with them (setHeight). mode: 0 linear depth, 1 reversed, 2 logarithmic. */
  const setBareDepth = (depth: any, near: number, far: number, mode: 0 | 1 | 2): void => {
    dev.queue.writeBuffer(hbuf, 0, new Float32Array([near, far, mode, o.sinP, HMAX, 0, 0, 0]));
    quad(barePipe, bg(barePipe, [{ buffer: hbuf }, depth.createView()]), [scratch('dist', 'r32float')]);
  };
  const setHeight = (depth: any, near: number, far: number, mode: 0 | 1 | 2): void => {
    dev.queue.writeBuffer(hbuf, 0, new Float32Array([near, far, mode, o.sinP, HMAX, 0, 0, 0]));
    const sigma = o.smooth, raw = scratch('raw', 'r8unorm'), out = scratch('hgt', 'r8unorm');
    quad(heightPipe, bg(heightPipe, [{ buffer: hbuf }, depth.createView(), S.dist.createView()]), [sigma > 0 ? raw : out]);
    if (sigma > 0) {
      const blurT = scratch('blur', 'rg16float');
      dev.queue.writeBuffer(bbufA, 0, new Float32Array([1, 0, sigma, 0]));
      dev.queue.writeBuffer(bbufB, 0, new Float32Array([0, 1, sigma, 1]));
      quad(blurA, bg(blurA, [{ buffer: bbufA }, raw.createView(), raw.createView()]), [blurT]);
      quad(blurB, bg(blurB, [{ buffer: bbufB }, blurT.createView(), raw.createView()]), [out]);
    }
  };
  const attach = (k: number, canvas: HTMLCanvasElement): Layers => {
    let L = pieces.get(k);
    if (L) return L;
    L = { k, canvas, ctx: null, col: null, bare: null, hgt: null, ubuf: dev.createBuffer({ size: UN * 4, usage: BU.UNIFORM | BU.COPY_DST }), bind: null, readyAt: 0, stale: true };
    pieces.set(k, L);
    return L;
  };
  /** The strip's kept layers from the scratch ones (the picture, the height, the bare ground at half size). */
  const bake = (k: number, canvas: HTMLCanvasElement, trail: TrailMap | null): void => {
    const L = attach(k, canvas);
    L.col ??= tex('rgba8unorm'); L.hgt ??= tex('r8unorm'); L.bare ??= tex('rgba8unorm', W2, H2);
    let map = noTrack;
    if (trail) {
      trackTex ??= dev.createTexture({ size: [1, H], format: 'rgba32float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
      dev.queue.writeTexture({ texture: trackTex }, trail.rows, { bytesPerRow: 16 }, [1, H]);
      map = trackTex;
    }
    dev.queue.writeBuffer(kbuf, 0, new Float32Array([0, k * H, o.pxm, o.sinP, o.v0, trail ? 1 : 0, trail?.lumRef ?? 1, trail?.prints ? 1 : 0, ...(trail?.pale ?? [0, 0, 0]), 1, ...(trail?.sun ?? [0, 0]), 0, 0]));
    const ent = (p: any, bindings: number[]): any => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bindings.map((binding) => ({ binding, resource: [{ buffer: kbuf }, S.col.createView(), S.bare.createView(), S.hgt.createView(), map.createView()][binding] })) });
    quad(bakePipe, ent(bakePipe, [0, 1, 3, 4]), [L.col, L.hgt]);
    quad(bakeHalf, ent(bakeHalf, [0, 2, 4]), [L.bare]);
    L.readyAt = now();
    L.stale = true;
    for (const n of [k - 1, k + 1]) { const q = pieces.get(n); if (q) q.stale = true; }
  };
  // ---- (r10-wypolish) the sketch's paint: a block's picture (the engine's canvas at the sketch's size) in, painted on
  // a scratch WebGPU canvas the room copies from in the same task
  // (compiled ahead, off the main thread, so the first block does not wait on it: warmSketch())
  let skWarm: Promise<void> | null = null;
  const warmSketch = (): void => {
    if (skPipe || skWarm || !dev.createRenderPipelineAsync) return;
    skWarm = dev.createRenderPipelineAsync({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: bakeMod, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } })
      .then((p: any) => { skPipe ??= p; }).catch(() => { /* made on first use */ });
  };
  let skPipe: any = null, skOut: { canvas: HTMLCanvasElement; ctx: any; w: number; h: number } | null = null;
  const skTex: Record<string, any> = {};
  const skU = dev.createBuffer({ size: 64, usage: BU.UNIFORM | BU.COPY_DST }), skK = dev.createBuffer({ size: 64, usage: BU.UNIFORM | BU.COPY_DST });
  const sketchPaint = (src: HTMLCanvasElement, w: number, h: number, sp: SketchPaint): HTMLCanvasElement => {
    skPipe ??= pipe(bakeMod, 'fs', [format]);
    if (!skOut || skOut.w !== w || skOut.h !== h) {
      for (const k of Object.keys(skTex)) { kill(skTex[k]); delete skTex[k]; }
      skTex.col = tex('rgba8unorm', w, h); skTex.mask = tex('rgba8unorm', w, h);
      skTex.track = dev.createTexture({ size: [1, h], format: 'rgba32float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
      if (skOut) { try { skOut.ctx.unconfigure(); } catch { /* gone */ } }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = (canvas as any).getContext('webgpu');
      ctx.configure({ device: dev, format, alphaMode: 'opaque' });
      skOut = { canvas, ctx, w, h };
    }
    dev.queue.copyExternalImageToTexture({ source: src }, { texture: skTex.col }, [w, h]);
    dev.queue.writeTexture({ texture: skTex.mask }, sp.mask, { bytesPerRow: w * 4 }, [w, h]);
    const tr = sp.trail;
    if (tr) dev.queue.writeTexture({ texture: skTex.track }, tr.rows, { bytesPerRow: 16 }, [1, h]);
    dev.queue.writeBuffer(skK, 0, new Float32Array([0, sp.originY, sp.pxm, o.sinP, o.v0, tr ? 1 : 0, tr?.lumRef ?? 1, 0, ...(tr?.pale ?? [0, 0, 0]), 1, ...(tr?.sun ?? [0, 0]), 1, 0]));
    const ev = sp.ev, st = ev?.stops ?? [0, 0, 0, 0, 0];
    dev.queue.writeBuffer(skU, 0, new Float32Array([...sp.off, 0, ...sp.offC, 0, st[0], st[1], st[2], st[3], st[4], ev?.full ? 1 : 0, ev ? 1 : 0, sp.debug ? 1 : 0]));
    const bind = dev.createBindGroup({ layout: skPipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: skK } }, { binding: 1, resource: skTex.col.createView() }, { binding: 3, resource: skTex.mask.createView() },
      { binding: 4, resource: skTex.track.createView() }, { binding: 5, resource: { buffer: skU } },
    ] });
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: skOut.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(skPipe); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
    return skOut.canvas;
  };
  const unconfigure = (L: Layers): void => { if (L.ctx) { try { L.ctx.unconfigure(); } catch { /* gone */ } L.ctx = null; L.canvas.width = 0; L.canvas.height = 0; } };
  const drop = (k: number): void => {
    const L = pieces.get(k);
    if (!L) return;
    pieces.delete(k);
    unconfigure(L);
    kill(L.col); kill(L.bare); kill(L.hgt); L.ubuf.destroy();
    for (const n of [k - 1, k + 1]) { const q = pieces.get(n); if (q) q.stale = true; }
  };

  const bindFor = (L: Layers): any => {
    const up = pieces.get(L.k - 1), dn = pieces.get(L.k + 1);
    const full = (q: Layers | undefined): q is Layers => !!q && !!q.hgt;
    if (L.stale || !L.bind) {
      const v = (t: any): any => t.createView();
      L.bind = dev.createBindGroup({ layout: windPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: L.ubuf } },
        { binding: 1, resource: v(L.col) }, { binding: 2, resource: v(L.bare) }, { binding: 3, resource: v(L.hgt) },
        // a neighbour not yet made stands in as this strip's own edge rows (flat ground would tear a crown at the seam)
        { binding: 4, resource: v(full(up) ? up.col : none) }, { binding: 5, resource: v(full(up) ? up.hgt : noneH) },
        { binding: 6, resource: v(full(dn) ? dn.col : none) }, { binding: 7, resource: v(full(dn) ? dn.hgt : noneH) },
      ] });
      L.stale = false;
    }
    return L.bind;
  };
  const paintWind = (L: Layers, t: number, band: [number, number] = [0, H]): void => {
    if (!L.col) return;
    if (!L.ctx) {
      L.canvas.width = W; L.canvas.height = H;
      L.ctx = (L.canvas as any).getContext('webgpu');
      L.ctx.configure({ device: dev, format, alphaMode: 'opaque' });
    }
    const d = data;
    const ramp = live.on ? Math.min(1, Math.max(0, (t - L.readyAt) / 0.6)) : 0;
    d[0] = 0; d[1] = L.k * H; d[2] = W; d[3] = H; d[4] = band[0]; d[5] = band[1];
    d[6] = t; d[7] = (frozen !== null && live.on ? 1 : ramp * ramp * (3 - 2 * ramp)) * live.amp;
    d[8] = dirE; d[9] = dirN; d[10] = o.wind.speed; d[11] = o.pxm;
    d[12] = o.sinP; d[13] = o.cosP; d[14] = o.v0; d[15] = live.gain;
    d[16] = live.shimmer; d[17] = o.marks ? 1 : 0; d[18] = o.dpr; d[19] = show;
    d[20] = o.hover.lean; d[21] = o.hover.radius; d[22] = o.hover.front; d[23] = 0;
    for (let i = 0; i < GUSTS; i++) { const q = gusts[i]; const j = 24 + i * 4; if (q) { d[j] = q.x; d[j + 1] = q.y; d[j + 2] = q.t; d[j + 3] = q.s; } else d[j + 3] = 0; }
    dev.queue.writeBuffer(L.ubuf, 0, d);
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: L.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(windPipe); pass.setBindGroup(0, bindFor(L)); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };
  /** A strip with another module's picture over the wind's on the same canvas texture, in the same frame (the river:
   *  _wyoming-room-river.ts, hosted). `whole(k)`: that picture is the whole strip, so the wind's pass is left out. */
  let over: { has: (k: number) => boolean; whole: (k: number) => boolean; paint: (k: number, view: any, load: boolean) => void } | null = null;
  let after: ((k: number, tex: any) => void) | null = null;
  const paint = (L: Layers, t: number, band: [number, number] = [0, H]): void => {
    if (!L.col) return;
    const ov = over && over.has(L.k) ? over : null, whole = !!ov && ov.whole(L.k);
    if (!whole) paintWind(L, t, band);
    else if (!L.ctx) { L.canvas.width = W; L.canvas.height = H; L.ctx = (L.canvas as any).getContext('webgpu'); L.ctx.configure({ device: dev, format, alphaMode: 'opaque' }); }
    if (ov) ov.paint(L.k, L.ctx.getCurrentTexture().createView(), !whole);
    // (the evening and the fire, _wyoming-room-night.ts: one more pass over the same canvas texture)
    if (after) after(L.k, L.ctx.getCurrentTexture());
  };

  // ---- the frame loop: only strips in the window (and a margin) have a canvas of their own and are painted
  const stat = { frames: 0, scriptMs: 0, worstMs: 0, painted: 0, last: 0, skipped: 0 };
  let running = true;
  const visible = (): { L: Layers; band: [number, number] }[] => {
    const m = HALF && period < 11.1 ? 2 * o.margin : o.margin;
    const y0 = (window.scrollY - m) * o.dpr, y1 = (window.scrollY + o.winH + m) * o.dpr;
    const out: { L: Layers; band: [number, number] }[] = [];
    for (const L of pieces.values()) {
      const top = L.k * H;
      if (!L.col) continue;
      if (top + H <= y0 || top >= y1) { unconfigure(L); continue; }
      out.push({ L, band: [Math.max(0, y0 - top), Math.min(H, y1 - top)] });
    }
    return out;
  };
  // (wyriver, October 29; Jack: the river's water a touch sluggish) A CLEAN 60 ON A FAST DISPLAY. The
  // strips in the window are painted every animation frame: the wind, the river over its strips and the evening, each
  // a full-strip pass, some 9.6 MP a frame at 2000 x 1200 at 2. On a display faster than 90 Hz (his is 120) that is
  // twice the GPU work for no more motion than the clock gives: so there they are painted on every second frame, a
  // clean 60, as the room's move is (_wyoming-room.ts, HALF_RATE). The page still scrolls at the display's rate (the
  // compositor carries the canvases); the margin painted round the window is doubled to cover the frame between.
  // ?windRate=full: every frame.
  const HALF = !/[?&]windRate=full\b/.test(location.search);
  const dts: number[] = [];
  let lastRaf = 0, lastPaint = 0, period = 1000 / 60;
  const frame = (now0: number): void => {
    if (!running) return;
    if (lastRaf) { dts.push(now0 - lastRaf); if (dts.length > 24) dts.shift(); if (dts.length >= 8) period = [...dts].sort((x, y) => x - y)[dts.length >> 1]; }
    lastRaf = now0;
    if (HALF && period < 11.1 && lastPaint && now0 - lastPaint < period * 1.5) { stat.skipped++; requestAnimationFrame(frame); return; }
    lastPaint = now0;
    const a0 = performance.now();
    const t = now();
    while (gusts.length && t - gusts[0].t > 3) gusts.shift();
    const vis = visible();
    for (const { L } of vis) paint(L, t);
    const ms = performance.now() - a0;
    stat.frames++; stat.scriptMs += ms; stat.last = ms; stat.painted = vis.length;
    if (ms > stat.worstMs) stat.worstMs = ms;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // ---- the pointer's gust: over open ground only (never over a photograph's box), one as the pointer arrives and
  // another each 90 px it travels, a few alive at once
  let lastX = -1e9, lastY = -1e9, lastT = -1e9;
  const gustAt = (pageX: number, pageY: number, s = 1): void => {
    gusts.push({ x: pageX * o.dpr, y: pageY * o.dpr, t: now(), s });
    while (gusts.length > GUSTS) gusts.shift();
  };
  const onMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || live.amp <= 0) return;
    const el = e.target as Element | null;
    if (el && el.closest && el.closest('.ph, [data-wind-none]')) { lastX = -1e9; return; }
    const d = Math.hypot(e.pageX - lastX, e.pageY - lastY), t = now();
    if (d < 90 || t - lastT < 0.12) return;
    lastX = e.pageX; lastY = e.pageY; lastT = t;
    gustAt(e.pageX, e.pageY, d > 1e6 ? 1 : 0.8);
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  return {
    attach, setColour, setBare, setBareDepth, setHeight, bake, drop, freeScratch, gustAt, live, stat, pieces, sketchPaint, warmSketch,
    /** bytes of GPU texture this module holds: the strips' kept layers, the scratch, and the strips' canvases (reckoned at two buffers each) */
    mem: (): { layers: number; scratch: number; canvases: number; configured: number } => {
      let sc = 0; for (const k of Object.keys(S)) sc += sizes.get(S[k]) ?? 0;
      let n = 0; for (const L of pieces.values()) if (L.ctx) n++;
      return { layers: bytes - sc, scratch: sc, canvases: n * W * H * 4 * 2, configured: n };
    },
    setOver: (v: typeof over): void => { over = v; },
    setAfter: (f: typeof after): void => { after = f; },
    /** strip k painted now (its canvas made if it has none): for a reading of the painted pixels in the same task */
    paintNow: (k: number): HTMLCanvasElement | null => { const L = pieces.get(k); if (!L || !L.col) return null; paint(L, now()); return L.canvas; },
    /** strip k's kept picture, still (no wind, nothing over it), on its own canvas now: a source for another module in the same task */
    stillNow: (k: number): HTMLCanvasElement | null => { const L = pieces.get(k); if (!L || !L.col) return null; paintWind(L, now(), [0, 0]); return L.canvas; },
    gustCount: (): number => gusts.length,
    freeze: (t: number | null): void => { frozen = t; },
    show: (n: number): void => { show = n; },
    now,
    /** ms of GPU a wind frame costs: the window's strips painted n times in one frame, timed to the GPU's end, against once. */
    bench: async (n = 8, rounds = 6): Promise<{ one: number; many: number; perPassMs: number; pieces: number }> => {
      const run = async (m: number): Promise<number> => {
        let best = 1e9;
        for (let r = 0; r < rounds; r++) {
          await new Promise((res) => requestAnimationFrame(() => res(null)));
          await dev.queue.onSubmittedWorkDone();
          const a0 = performance.now();
          const t = now();
          for (let i = 0; i < m; i++) for (const { L } of visible()) paint(L, t + i * 0.01);
          await dev.queue.onSubmittedWorkDone();
          best = Math.min(best, performance.now() - a0);
        }
        return best;
      };
      const one = await run(1), many = await run(n);
      return { one, many, perPassMs: (many - one) / (n - 1), pieces: visible().length };
    },
    stop: (): void => { running = false; window.removeEventListener('pointermove', onMove); },
  };
}
export type Wind = ReturnType<typeof createWind>;
