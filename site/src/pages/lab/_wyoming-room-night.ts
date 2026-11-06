// The Wyoming room's evening, night and fire (October 9, 2026; a first rough version for his scroll).
//
// The ground is drawn once in daylight (_wyoming-room.ts) and repainted inside its page-laid strips every frame by the
// wind (_wyoming-room-wind.ts). This is a second pass over the same canvas texture, straight after the wind's (the
// wind's `setAfter`), on the strips the evening or the fire reaches; a strip that is all day is not touched. Nothing
// here moves a picture: script only repaints inside canvases the page carries.
//
// ONE MULTIPLY (blend 2 x src x dst, so a pixel can be darkened to nothing or lit to twice the day picture) from the
// strip's HEIGHT layer (the wind's, metres over the ground per pixel):
//   the day's light by the page's place: day, the low sun, sunset, blue dusk, night under the moon (five stops, page
//     px, given by the page: setEvening);
//   the low sun's long shade and then the moon's: a march over the height layer toward the light, in the oblique
//     picture (a point h up stands h cosP up the page), so a crown shades the ground behind it and its own far side;
//   the fire: a warm pool by distance from the flame (in metres, in three dimensions), the same march toward the
//     flame (a crown's near side catches it, its far side and the ground behind it stay dark), on a flicker that is a
//     sum of unlike sines and a noise (no period a viewer could find); a ring of stones and the charred bed.
// ONE ADD, in a box round the fire only: the ember bed, the flames, sparks rising (up the page is up, at 45 degrees),
// a little smoke leaning down the wind. A pointer over the fire stokes it a little, a click more, for a moment.
//
// THE RECORD (computed, pipeline/.venv astronomy-engine, 43.80 N 110.56 W, 2,070 m, 10 August 2025, MDT):
//   the sun at 7:30 pm: azimuth 281.5, 10.1 degrees up (the low sun's shade here); sunset 8:32 pm at azimuth 292.1;
//   the moon rose 9:27 pm at azimuth 100.9; at 11:00 pm azimuth 116.9, 14.9 degrees up, 95.7% lit (the night's shade).
// The page's right is north and down the page is east (the lens looks due west).
//
// (tenth builder, his third scroll) THE PAGE HAS NO NIGHT NOW: the light stops at sunset and holds to the foot, the
// fire burning in it. The night's stops and its moon are kept behind ?night=full (the page sets Evening.full).
//
// Switches: ?night=0 (the pass off) ?night=full (the evening on to the night) ?fireSun=0.5 (the fire's pool in the sunset) ?nightAt=0..4 (every strip at one stage: 0 day 1 low sun 2 sunset 3 dusk 4 night)
// ?fire=0 ?fireX= ?fireY= (its place, page CSS px) ?fireT= (its clock held) ?stoke=0..1 (held) ?clear=2.4 (the clearing, m)

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Evening {
  /** page y (CSS px) of the five stops: still day; the low sun; sunset; blue dusk; night */
  stops: [number, number, number, number, number];
  /** the fire's foot on the page (CSS px), or none */
  fire: { x: number; y: number } | null;
  /** true: the whole evening to the night under the moon (as first built; the page's ?night=full). Otherwise the
   *  light stops at sunset (the third stop) and holds: none of his photographs is a night one */
  full?: boolean;
  /** (site-u2c, November 6, 2026) a stretch of the page (CSS px, top and foot) where the evening is held at `stage`
   *  at most (2 sunset, 1.5 half way to it from the low sun, 1 the low sun), reached over `ramp` px either side of
   *  each end; the page lays it over the fire's rows of photographs (_page.ts, ?wysun=) */
  cap?: { y0: number; y1: number; stage: number; ramp: number } | null;
}
let evening: Evening | null = null;
/** The page says where the evening falls and where the fire stands (before the room starts). */
export const setEvening = (e: Evening | null): void => { evening = e; };
export const getEvening = (): Evening | null => evening;

const RAD = Math.PI / 180;
export const SUN = { az: 281.5, alt: 10.1 };
const MOON = { az: 116.9, alt: 14.9 };

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = /* wgsl */ `
struct U {
  origin: vec2f, size: vec2f,
  stopsA: vec4f,            // day, low sun, sunset, dusk (device px down the page)
  stopE: f32, time: f32, pxm: f32, sinP: f32,
  cosP: f32, flick: f32, stoke: f32, fireOn: f32,
  fire: vec4f,              // x, y (device px on the page), r0 m, reach m
  sun: vec4f,               // toward the sun on the ground: north, east; tan of its height; -
  moon: vec4f,              // the same for the moon; w: its shade's strength
  force: f32, wob: f32, p1: f32, p2: f32,
  cap: vec4f,               // (site-u2c) the held stretch: top, foot (device px), the stage held at, the ramp
};
@group(0) @binding(0) var<uniform> u: U;
// (site-u2c) the evening held at u.cap.z at most over the page's stretch u.cap.x to u.cap.y (ramped over u.cap.w)
fn capped(y: f32, s: f32) -> f32 {
  if (u.cap.w <= 0.0) { return s; }
  let inside = smoothstep(u.cap.x - u.cap.w, u.cap.x + u.cap.w, y) * (1.0 - smoothstep(u.cap.y - u.cap.w, u.cap.y + u.cap.w, y));
  return mix(s, min(s, u.cap.z), inside);
}
fn h1(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vn(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2f(1.0, 0.0)), w.x), mix(h1(i + vec2f(0.0, 1.0)), h1(i + vec2f(1.0, 1.0)), w.x), w.y);
}
fn fbm(p: vec2f) -> f32 { return vn(p) * 0.5 + vn(p * 2.03 + vec2f(17.0, 5.0)) * 0.3 + vn(p * 4.1 + vec2f(3.0, 41.0)) * 0.2; }
`;

const BAKE_FRAG = COMMON + /* wgsl */ `
@group(0) @binding(1) var hgt: texture_2d<f32>;
@group(0) @binding(2) var hgtUp: texture_2d<f32>;
@group(0) @binding(3) var hgtDn: texture_2d<f32>;
const HMAX: f32 = 3.0;
fn rd(t: texture_2d<f32>, x: i32, y: i32) -> f32 {
  let d = vec2i(textureDimensions(t));
  if (d.y < 2) { return 0.0; }
  return textureLoad(t, vec2i(clamp(x, 0, d.x - 1), clamp(y, 0, d.y - 1)), 0).r;
}
fn tall(s: vec2i) -> f32 {
  let H = i32(u.size.y);
  var v: f32;
  if (s.y < 0) { v = rd(hgtUp, s.x, s.y + H); }
  else if (s.y >= H) { v = rd(hgtDn, s.x, s.y - H); }
  else { v = rd(hgt, s.x, s.y); }
  return v * v * HMAX;
}
// how much of the way from p (standing hp up) toward a light is blocked: L the way on the ground (north, east), the
// ray rising tanE a metre (reach: metres marched at most).
// (wy-fire, November 6; the proxy at 1:1: "ragged stair-stepped sunset shade on bare ground, shade with no plant
// beside it") The march was eight looks at 0.11 m and each 1.85 times the last (0.2, 0.38, 0.7, 1.3, 2.4, 4.4 m), so
// past a metre and a half it stepped over a crown: a ground point was shaded only where one look fell inside a crown,
// and every crown threw a train of copies of its own outline, 1.3, 2.4 and 4.4 m off, apart from it and from each
// other. Now the looks are a step apart that grows with the way (a + b d: 9 cm at the foot, 0.4 m at 7 m), never wider
// than the crowns tall enough to block the ray there (a crown is about as wide as it is tall, and at d it must stand
// d tanE high), so a shade runs unbroken from its plant to its tip; the steps' start is set by a 2 x 2 order on the
// bake's pixels (no grain, no banding the upsample can see). Two lines a little either side of the ray, parting as
// they go, are averaged: the shade's edge softens with its length, as a low sun's does through a porous crown, and its
// last third is lighter.
fn shade(p: vec2f, hp: f32, L: vec2f, tanE: f32, reach: f32, sa: f32, sb: f32) -> f32 {
  let t = vec2u(vec2i(p * 0.5)) & vec2u(1u);
  let j = (f32(t.x * 2u + (t.y ^ t.x)) + 0.5) * 0.25;
  let side = vec2f(-L.y, L.x * u.sinP); // a ground metre across the light's way, on the page
  var oA = 0.0; var oB = 0.0;
  var d = 0.06 + j * sa;
  for (var i = 0; i < 64; i++) {
    if (d > reach) { break; }
    let z = hp + d * tanE;
    let w = 0.02 + 0.016 * d;
    let c = p + vec2f(L.x * d, L.y * d * u.sinP - d * tanE * u.cosP) * u.pxm;
    let fade = 1.0 - 0.38 * smoothstep(0.4 * reach, reach, d);
    let hA = tall(vec2i(c + side * (w * u.pxm)));
    let hB = tall(vec2i(c - side * (w * u.pxm)));
    oA = max(oA, smoothstep(z + 0.02, z + 0.12, hA) * (1.0 - smoothstep(z + 0.8, z + 1.3, hA)) * fade);
    oB = max(oB, smoothstep(z + 0.02, z + 0.12, hB) * (1.0 - smoothstep(z + 0.8, z + 1.3, hB)) * fade);
    d += sa + sb * d;
  }
  return 0.5 * (oA + oB);
}
// THE RING'S STONES (wy-fire; the proxy: "stones that read as hollows"). Each was a dark disc on the ground with a
// darker rim and the fire on its inner side: a hole. Now each is a rounded stone, half an ellipsoid on the ground,
// found where the pixel's line of sight meets it (the parallel lens, pitched P: from the ground point the sight runs
// up toward the eye, east and up), lit as the ground is (the low sun, its long light from up the page, and the sky):
// its top and its sun side light, the side the lens sees (east, away from the sun) dark, and its own shade thrown on
// the ground beyond it. gp: the pixel's ground point and c the stone's middle (north, east, metres from the fire's
// foot); ax: its half sizes (north, east, up). Returns (cover 0..1, its light against the bare ground's, the fire on it, -)
fn stone(gp: vec2f, c: vec2f, ax: vec3f, sun: vec3f, toFire: bool) -> vec4f {
  let r0 = vec3f(gp.x - c.x, gp.y - c.y, 0.0);
  let dv = vec3f(0.0, u.cosP, u.sinP); // the sight, from the ground toward the eye
  let ia = 1.0 / (ax * ax);
  let A = dot(dv * dv, ia); let B = 2.0 * dot(r0 * dv, ia); let C = dot(r0 * r0, ia) - 1.0;
  let disc = B * B - 4.0 * A * C;
  if (disc <= 0.0) { return vec4f(0.0); }
  let s = (-B + sqrt(disc)) / (2.0 * A); // the nearer meeting, toward the eye
  if (s < 0.0) { return vec4f(0.0); }
  let P = r0 + dv * s;
  let n = normalize(P * ia);
  // the edge's antialiasing: how far inside the outline (the discriminant's root, in metres along the sight)
  let cover = smoothstep(0.0, 0.012, sqrt(disc) / (2.0 * A));
  let sunL = max(dot(n, sun), 0.0) / max(sun.z, 0.05);
  let sky = 0.55 + 0.45 * n.z;
  let lit = (0.36 * min(sunL, 3.0) + 0.64 * sky) * (0.78 + 0.5 * h1(c * 17.0)); // river stones: some pale, some dark
  var fireF = 0.0;
  if (toFire) { fireF = max(dot(n, normalize(vec3f(-(c.x + P.x), -(c.y + P.y), 0.45 - P.z))), 0.0); }
  return vec4f(cover, lit, fireF, 0.0);
}
// the stone's shade on the ground: does the way from ground point gp toward the sun pass through it
fn stoneShade(gp: vec2f, c: vec2f, ax: vec3f, sun: vec3f) -> f32 {
  let r0 = vec3f(gp.x - c.x, gp.y - c.y, 0.0);
  let ia = 1.0 / (ax * ax);
  let A = dot(sun * sun, ia); let B = 2.0 * dot(r0 * sun, ia); let C = dot(r0 * r0, ia) - 1.0;
  let disc = B * B - 4.0 * A * C;
  if (disc <= 0.0 || (-B + sqrt(disc)) < 0.0) { return 0.0; }
  return smoothstep(0.0, 0.03, sqrt(disc) / (2.0 * A));
}
fn stage0(y: f32) -> f32 {
  if (u.force >= 0.0) { return u.force; }
  let a = u.stopsA;
  if (y <= a.x) { return 0.0; }
  if (y < a.y) { return (y - a.x) / (a.y - a.x); }
  if (y < a.z) { return 1.0 + (y - a.y) / (a.z - a.y); }
  if (u.p1 > 0.5) { return 2.0; } // no night on the page: the sunset holds to the foot
  if (y < a.w) { return 2.0 + (y - a.z) / (a.w - a.z); }
  if (y < u.stopE) { return 3.0 + (y - a.w) / (u.stopE - a.w); }
  return 4.0;
}
fn stage(y: f32) -> f32 { return capped(y, stage0(y)); }
// THE BAKE (once a strip, and again when a neighbour arrives; half the pixels each way): what does not change with
// the clock. r: how much of the low sun's or the moon's light is blocked; g: the fire's light with no flicker (its
// fall with distance, what blocks it, how the surface faces it), square-root coded; b: the charred bed and the
// stones' dark sides (a multiplier); a: the stones' lit faces.
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy * 2.0;
  let G = p + u.origin;
  let s = stage(G.y);
  let hp = tall(vec2i(p));
  // b: a multiplier on the day picture, coded at half (0.5 none), so a stone's lit top can be lighter than the ground
  var o = vec4f(0.0, 0.0, 0.5, 0.0);
  var tanE = 0.5;
  if (s > 0.05 && s < 2.05) {
    tanE = mix(0.5, u.sun.z, clamp(s, 0.0, 1.0)) * (1.0 - mix(0.6, 0.1, step(0.5, u.p1)) * clamp(s - 1.0, 0.0, 1.0));
    o.r = shade(p, hp, u.sun.xy, tanE, 7.0, 0.08, 0.05);
  } else if (s > 3.05) {
    o.r = shade(p, hp, u.moon.xy, u.moon.z, 5.0, 0.08, 0.05);
  }
  if (u.fireOn > 0.5) {
    let dn = (G.x - u.fire.x) / u.pxm;
    let de = ((G.y - u.fire.y) / u.pxm + hp * u.cosP) / u.sinP;
    let dg = sqrt(dn * dn + de * de);
    if (dg < u.fire.w) {
      let FH = 0.45;
      let dist = sqrt(dg * dg + (hp - FH) * (hp - FH));
      var I = 1.0 / (1.0 + dist * dist / (u.fire.z * u.fire.z)) * (1.0 - smoothstep(0.55 * u.fire.w, u.fire.w, dg));
      var occ = 0.0;
      if (dg > 0.9 && I > 0.004) { occ = shade(p, hp, -vec2f(dn, de) / dg, (FH - hp) / dg, dg - 0.7, 0.12, 0.08); }
      // ground lit at a low angle takes less than a crown that faces the flame
      let face = mix(clamp(0.35 + FH / max(dist, 0.3), 0.0, 1.0), 1.0, smoothstep(0.05, 0.4, hp));
      o.g = sqrt(clamp(I * (1.0 - 0.93 * occ) * face, 0.0, 1.0));
      let ring = 0.66;
      if (dg < 2.2 && hp < 0.05) {
        var mul = mix(1.0, 0.35, (1.0 - smoothstep(0.35, ring, dg)) * 0.8);
        let sun3 = normalize(vec3f(u.sun.xy, tanE));
        let gp = vec2f(dn, de);
        var thrown = 0.0; var on = 0.0;
        for (var i = 0; i < 11; i++) {
          let a = f32(i) * 0.5712 + 0.3 * h1(vec2f(f32(i), 3.0));
          let rr = ring * (0.94 + 0.14 * h1(vec2f(f32(i), 9.0)));
          let c = vec2f(cos(a), sin(a)) * rr;
          let sz = 0.1 + 0.06 * h1(vec2f(f32(i), 5.0));
          let ax = vec3f(sz, sz * 0.8, sz * (0.55 + 0.25 * h1(vec2f(f32(i), 7.0))));
          if (length(gp - c) > 1.4) { continue; }
          thrown = max(thrown, stoneShade(gp, c, ax, sun3));
          let st = stone(gp, c, ax, sun3, true);
          if (st.x > 0.0) {
            // the stone's grey under the ground's tan: a little lighter than the earth where the sun or the sky finds it
            mul = mix(mul, 0.92 * st.y, st.x);
            o.a = max(o.a, st.x * st.z * 0.6);
            on = max(on, st.x);
          }
        }
        o.b = clamp(mul, 0.0, 1.98) * 0.5;
        o.r = max(o.r, thrown * (1.0 - on));
      }
    }
  }
  return o;
}`;

// THE LIGHT (every frame, full size): the day's light by the page's place, the baked shade and fire under the clock.
const LIGHT_FRAG = COMMON + /* wgsl */ `
@group(0) @binding(1) var baked: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
fn stage0(y: f32) -> f32 {
  if (u.force >= 0.0) { return u.force; }
  let a = u.stopsA;
  if (y <= a.x) { return 0.0; }
  if (y < a.y) { return (y - a.x) / (a.y - a.x); }
  if (y < a.z) { return 1.0 + (y - a.y) / (a.z - a.y); }
  if (u.p1 > 0.5) { return 2.0; } // no night on the page: the sunset holds to the foot
  if (y < a.w) { return 2.0 + (y - a.z) / (a.w - a.z); }
  if (y < u.stopE) { return 3.0 + (y - a.w) / (u.stopE - a.w); }
  return 4.0;
}
fn stage(y: f32) -> f32 { return capped(y, stage0(y)); }
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let G = pos.xy + u.origin;
  let s = stage(G.y);
  let b = textureSampleLevel(baked, samp, pos.xy / u.size, 0.0);
  let c0 = vec3f(1.0); let c1 = vec3f(1.05, 0.9, 0.7); let c2 = vec3f(0.74, 0.57, 0.52); let c3 = vec3f(0.36, 0.42, 0.57); let c4 = vec3f(0.2, 0.265, 0.41);
  var M = mix(c0, c1, clamp(s, 0.0, 1.0));
  M = mix(M, c2, clamp(s - 1.0, 0.0, 1.0));
  M = mix(M, c3, clamp(s - 2.0, 0.0, 1.0));
  M = mix(M, c4, clamp(s - 3.0, 0.0, 1.0));
  var sunK = smoothstep(0.1, 1.0, s) * (1.0 - smoothstep(1.35, 2.0, s));
  let moonK = smoothstep(3.1, 4.0, s) * u.moon.w;
  var shadeC = mix(vec3f(0.56, 0.6, 0.7), vec3f(0.5, 0.56, 0.74), step(moonK, sunK));
  var fireK = smoothstep(1.6, 3.4, s);
  if (u.p1 > 0.5) {
    // THE SUNSET HOLD (he noted all his photographs are daytime ones): the low sun's warm light goes on to a sunset
    // that keeps its long shade, lighter than the low sun's was (the ground stays legible), and holds; the fire's
    // pool is a share of the night's, over a ground that is still lit
    let k2 = clamp(s - 1.0, 0.0, 1.0);
    M = mix(mix(c0, c1, clamp(s, 0.0, 1.0)), vec3f(1.04, 0.76, 0.5), k2);
    sunK = smoothstep(0.1, 1.0, s);
    shadeC = mix(vec3f(0.7, 0.7, 0.8), vec3f(0.72, 0.66, 0.76), k2);
    fireK = u.p2 * smoothstep(0.5, 1.7, s);
  }
  let K = max(sunK, moonK);
  M *= mix(vec3f(1.0), shadeC, b.r * K) * (1.0 + 0.08 * (1.0 - b.r) * K);
  if (u.fireOn > 0.5 && b.g > 0.0) {
    let dn = (G.x - u.fire.x) / u.pxm;
    let de = (G.y - u.fire.y) / u.pxm / u.sinP;
    let dg = sqrt(dn * dn + de * de);
    // near the flame the pool follows it closely; further out it breathes on its own
    let breath = u.flick + u.wob * 0.16 * sin(u.time * 9.0 + dg * 2.3 + atan2(de, dn) * 2.0) * smoothstep(0.5, 3.0, dg);
    let nightK = fireK;
    M += vec3f(2.3, 1.02, 0.34) * b.g * b.g * breath * nightK;
    M *= 2.0 * b.b;
    M += (vec3f(1.5, 0.75, 0.3) * u.flick + c4 * 0.5) * b.a * nightK;
  }
  return vec4f(clamp(M * 0.5, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

const ADD_FRAG = COMMON + /* wgsl */ `
fn tongue(X: f32, Y: f32, t: f32, seed: f32, hF: f32, wF: f32) -> f32 {
  if (Y < -0.05 || Y > hF * 1.25) { return 0.0; }
  let yy = clamp(Y / hF, 0.0, 1.3);
  let sway = (vn(vec2f(Y * 2.6 - t * 2.9, seed)) - 0.5) * 0.42 * yy + (vn(vec2f(Y * 6.1 - t * 5.3, seed + 4.0)) - 0.5) * 0.16 * yy;
  let w = wF * pow(max(1.0 - yy, 0.0), 0.75) * (0.75 + 0.5 * vn(vec2f(Y * 4.3 - t * 4.1, seed + 9.0)));
  let body = 1.0 - smoothstep(w * 0.25, w, abs(X - sway));
  let lick = fbm(vec2f(X * 7.0 + seed, Y * 4.6 - t * 4.4));
  return clamp(body * (0.55 + 0.9 * lick) - yy * 0.5, 0.0, 1.0) * smoothstep(-0.04, 0.06, Y);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let G = pos.xy + u.origin;
  let X = (G.x - u.fire.x) / u.pxm;              // metres to the page's right of the fire
  let dy = (G.y - u.fire.y) / u.pxm;             // metres down the page
  let Y = -dy / u.cosP;                          // metres up, for a thing standing over the fire's middle
  let t = u.time;
  var c = vec3f(0.0);
  // the ember bed: on the ground, an ellipse; cells that glow and dim each on its own time
  let e = vec2f(X, dy / u.sinP);
  let er = length(e) / 0.4;
  if (er < 1.3) {
    let r = vn(e * 31.0 + vec2f(3.0, 8.0)); let ph = vn(e * 23.0) * 12.0;
    let glow = (0.3 + 0.7 * (0.5 + 0.5 * sin(t * (0.7 + 2.3 * r) + ph))) * smoothstep(0.25, 0.6, r) * (0.6 + 0.4 * u.flick) * 1.5;
    let edge = 1.0 - smoothstep(0.75, 1.15 + 0.2 * vn(e * 9.0), er);
    c += vec3f(1.0, 0.33, 0.06) * glow * edge * (0.55 + 0.6 * fbm(e * 14.0)) * (1.0 + 0.5 * u.stoke);
    // two logs across the bed, dark, their undersides lit
    let l1 = abs(e.y * 0.9 + e.x * 0.42 - 0.02); let l2 = abs(e.y * 0.9 - e.x * 0.5 + 0.03);
    let logs = max((1.0 - smoothstep(0.05, 0.075, l1)) * step(abs(e.x), 0.46), (1.0 - smoothstep(0.045, 0.07, l2)) * step(abs(e.x - 0.03), 0.42));
    c *= 1.0 - 0.85 * logs;
    c += vec3f(0.5, 0.14, 0.02) * logs * (0.3 + 0.7 * vn(e * 40.0)) * u.flick * 0.35;
  }
  // the flames: three tongues, the middle one the tallest
  let hF = (0.95 + 0.25 * u.flick + 0.7 * u.stoke);
  var fl = tongue(X, Y, t, 1.0, hF, 0.3);
  fl = max(fl, tongue(X + 0.17, Y, t * 1.13 + 3.0, 14.0, hF * 0.7, 0.22));
  fl = max(fl, tongue(X - 0.19, Y, t * 0.91 + 7.0, 27.0, hF * 0.62, 0.2));
  let heat = fl * fl;
  c += mix(vec3f(0.95, 0.24, 0.03), vec3f(1.0, 0.86, 0.45), heat) * fl * 1.15;
  // sparks: each on its own cycle; in a cycle it rises from the bed, wanders, and dies
  let n = 22;
  for (var i = 0; i < n; i++) {
    let fi = f32(i);
    let T = 1.5 + 2.2 * h1(vec2f(fi, 1.0));
    let ph = (t + 9.0 * h1(vec2f(fi, 2.0))) / T;
    let cyc = floor(ph); let a = ph - cyc;
    let r = h1(vec2f(fi, cyc)); let r2 = h1(vec2f(cyc, fi + 31.0));
    if (r > 0.3 + 0.7 * u.stoke) { continue; }
    let rise = 0.3 + a * (1.6 + 2.8 * r2) * (1.0 + 0.5 * u.stoke);
    let sx = (r2 - 0.5) * 0.36 + (h1(vec2f(fi, cyc + 5.0)) - 0.5) * 0.9 * a - 0.22 * a * a + 0.07 * sin(a * (9.0 + 8.0 * r) + fi);
    let d = vec2f(X - sx, (Y - rise) * u.cosP) * u.pxm;
    let life = pow(1.0 - a, 1.6) * smoothstep(0.0, 0.06, a);
    c += vec3f(1.0, 0.55, 0.16) * life * exp(-dot(d, d) / 3.2) * 1.6;
  }
  // smoke: thin, leaning down the wind (toward the page's left), lit warm low and by the moon higher
  if (Y > 0.5 && Y < 5.2) {
    let lean = -0.16 * Y - 0.05 * Y * Y;
    let wS = 0.2 + 0.2 * Y;
    let col = 1.0 - smoothstep(wS * 0.2, wS, abs(X - lean + (vn(vec2f(Y * 1.3 - t * 0.9, 2.0)) - 0.5) * 0.5));
    let puff = fbm(vec2f((X - lean) * 2.6, Y * 1.9 - t * 1.1));
    let k = col * smoothstep(0.38, 0.8, puff) * smoothstep(0.5, 1.2, Y) * (1.0 - smoothstep(3.2, 5.2, Y));
    c += mix(vec3f(0.16, 0.08, 0.035), vec3f(0.035, 0.042, 0.06), smoothstep(0.8, 2.6, Y)) * k * (0.8 + 0.5 * u.stoke);
  }
  return vec4f(c, 0.0);
}`;

export interface NightOptions {
  device: any;
  wind: { setAfter: (f: ((k: number, tex: any) => void) | null) => void; pieces: Map<number, any>; now: () => number };
  /** the window's width and a strip's height, CSS px; device px a CSS px; CSS px a metre */
  W: number; SH: number; dpr: number; ppm: number; sinP: number; cosP: number;
  q: URLSearchParams;
}

export function mountNight(o: NightOptions) {
  const { device: dev, q } = o;
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const ev = evening;
  const off = !dev || !ev || q.get('night') === '0';
  const fire = ev && q.get('fire') !== '0' && (ev.fire || q.has('fireX')) ? { x: num('fireX', ev.fire?.x ?? 0), y: num('fireY', ev.fire?.y ?? 0) } : null;
  const CLEAR = num('clear', 2.4), REACH = num('fireReach', 13), R0 = num('fireR0', 2.2);
  const state = { stoke: 0, hover: false, flick: 1, passes: 0, bakes: 0, on: !off, fire, stops: ev?.stops ?? null };
  /** Put the sage out of a clearing round the fire: the plants' records in the sage's instance buffers sunk under the
   *  ground (as the room's trail does), for the strip about to be drawn. The edge is ragged by each plant's own draw. */
  const clear = (k: number, sage: any, toPage: (xw: number, yw: number, zw: number) => [number, number]): number => {
    if (off || !fire || !sage) return 0;
    const reachPx = (CLEAR + 4) * o.ppm;
    if ((k + 1) * o.SH < fire.y - reachPx || k * o.SH > fire.y + reachPx) return 0;
    let gone = 0;
    sage.object.updateWorldMatrix(true, false);
    const e = sage.object.matrixWorld.elements;
    sage.object.traverse((m: any) => {
      if (typeof m.name !== 'string' || !/^sage (leaves \d+|wood \d+|shade|shade \(grid\))$/.test(m.name)) return;
      const at = m.geometry?.getAttribute?.('iPos'), n = m.geometry?.instanceCount ?? 0;
      if (!at || !n) return;
      const a = at.data.array as Float32Array, st = at.data.stride as number;
      let hit = false;
      for (let p = 0; p < n; p++) {
        const i = p * st;
        if (a[i + 1] < -1e4) continue;
        const lx = a[i], ly = a[i + 1], lz = a[i + 2];
        const [fx, fy] = toPage(e[0] * lx + e[4] * ly + e[8] * lz + e[12], e[1] * lx + e[5] * ly + e[9] * lz + e[13], e[2] * lx + e[6] * ly + e[10] * lz + e[14]);
        const dn = (fx - fire.x) / o.ppm, de = (fy - fire.y) / o.ppm / o.sinP;
        const h = Math.sin(lx * 127.1 + lz * 311.7) * 43758.5453, r = h - Math.floor(h);
        if (Math.hypot(dn, de) > CLEAR * (0.82 + 0.4 * r)) continue;
        a[i + 1] = ly - 1e5;
        hit = true;
        // (a shade laid on the slab takes its height from the slab: moved 100 km aside too, as the room's sink does)
        if (m.name.startsWith('sage shade')) { a[i] += 1e5; gone++; }
      }
      if (hit) at.data.needsUpdate = true;
    });
    return gone;
  };
  if (off) return { clear, state, bandAt: (_y: number): number => 1, stageAt: (_y: number): number => 0 };

  const g = globalThis as any;
  const BU = g.GPUBufferUsage, TU = g.GPUTextureUsage;
  const format: string = (navigator as any).gpu.getPreferredCanvasFormat();
  const vert = dev.createShaderModule({ code: VERT });
  const bakePipe = dev.createRenderPipeline({
    layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, primitive: { topology: 'triangle-list' },
    fragment: { module: dev.createShaderModule({ code: BAKE_FRAG }), entryPoint: 'f', targets: [{ format: 'rgba8unorm' }] },
  });
  const mulPipe = dev.createRenderPipeline({
    layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, primitive: { topology: 'triangle-list' },
    fragment: { module: dev.createShaderModule({ code: LIGHT_FRAG }), entryPoint: 'f', targets: [{ format, blend: { color: { srcFactor: 'dst', dstFactor: 'src', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
  });
  const linear = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const addPipe = dev.createRenderPipeline({
    layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, primitive: { topology: 'triangle-list' },
    fragment: { module: dev.createShaderModule({ code: ADD_FRAG }), entryPoint: 'f', targets: [{ format, blend: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
  });
  const noneH = dev.createTexture({ size: [1, 1], format: 'r8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  const Wd = Math.round(o.W * o.dpr), Hd = Math.round(o.SH * o.dpr), pxm = o.ppm * o.dpr;
  const stops = ev!.stops.map((y) => y * o.dpr);
  const FORCE = q.has('nightAt') ? num('nightAt', 4) : -1;
  const FULL = !!ev!.full, FIRE_SUN = num('fireSun', 0.5); // the fire's pool in the sunset, as a share of the night's
  const dirOf = (az: number): [number, number] => [Math.cos(az * RAD), Math.sin(az * RAD)];
  const sunD = dirOf(SUN.az), moonD = dirOf(MOON.az);
  const UN = 36;
  const data = new Float32Array(UN);
  interface Held { ubuf: any; bind: any; addBind: any; h: any; up: any; dn: any; baked: any }
  const held = new Map<number, Held>();
  const CAP = ev!.cap && ev!.cap.ramp > 0 ? ev!.cap : null;
  const sstep = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const stage0 = (y: number): number => {
    if (FORCE >= 0) return FORCE;
    const s = ev!.stops;
    if (y <= s[0]) return 0;
    for (let i = 1; i < (FULL ? 5 : 3); i++) if (y < s[i]) return i - 1 + (y - s[i - 1]) / (s[i] - s[i - 1]);
    return FULL ? 4 : 2;
  };
  // (site-u2c) as the shaders' capped()
  const stageAt = (y: number): number => {
    const s = stage0(y);
    if (!CAP || FORCE >= 0) return s;
    const inside = sstep(CAP.y0 - CAP.ramp, CAP.y0 + CAP.ramp, y) * (1 - sstep(CAP.y1 - CAP.ramp, CAP.y1 + CAP.ramp, y));
    return s + (Math.min(s, CAP.stage) - s) * inside;
  };
  // the fire's box on the page (CSS px): the bed, the flames over it, the sparks and the smoke above
  const box = fire ? { x0: fire.x - 2.6 * o.ppm, x1: fire.x + 2.2 * o.ppm, y0: fire.y - 5.4 * o.cosP * o.ppm, y1: fire.y + 0.6 * o.ppm } : null;
  const t00 = performance.now();
  const FIRE_T = q.has('fireT') ? num('fireT', 0) : null, STOKE = q.has('stoke') ? num('stoke', 0) : null;
  let lastT = 0;
  const vnoise = (x: number): number => { const i = Math.floor(x), f = x - i, h = (n: number): number => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }; return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f); };
  let stokeTo = 0;
  const tick = (): number => {
    const t = FIRE_T ?? (performance.now() - t00) / 1000;
    if (t !== lastT) {
      const dt = Math.min(0.1, Math.max(0, t - lastT));
      lastT = t;
      // a stoke: up fast, down over a couple of seconds; a pointer resting on the fire holds a little
      stokeTo = Math.max(state.hover ? 0.3 : 0, stokeTo * Math.exp(-dt / 1.1));
      state.stoke = STOKE ?? state.stoke + (stokeTo - state.stoke) * Math.min(1, dt * (stokeTo > state.stoke ? 9 : 2.2));
      state.flick = (0.86 + 0.07 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 17.9 + 1.3) + 0.05 * Math.sin(t * 5.07 + 0.4) + 0.16 * (vnoise(t * 6.3) - 0.5) + 0.1 * (vnoise(t * 2.1 + 40) - 0.5)) * (1 + 0.75 * state.stoke);
    }
    return t;
  };
  const after = (k: number, tex: any): void => {
    if (!state.on) return;
    const top = k * o.SH, bot = top + o.SH;
    const dark = FORCE > 0 || (FORCE < 0 && bot > ev!.stops[0]);
    const nearFire = !!fire && Math.abs((top + bot) / 2 - fire.y) < REACH * o.ppm + o.SH;
    if (!dark && !nearFire) return;
    const L = o.wind.pieces.get(k);
    if (!L || !L.hgt) return;
    const up = o.wind.pieces.get(k - 1)?.hgt ?? noneH, dn = o.wind.pieces.get(k + 1)?.hgt ?? noneH;
    let Hh = held.get(k);
    if (!Hh) { Hh = { ubuf: dev.createBuffer({ size: UN * 4, usage: BU.UNIFORM | BU.COPY_DST }), bind: null, addBind: null, h: null, up: null, dn: null, baked: dev.createTexture({ size: [Math.ceil(Wd / 2), Math.ceil(Hd / 2)], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT }) }; held.set(k, Hh); }
    const rebake = Hh.h !== L.hgt || Hh.up !== up || Hh.dn !== dn || !Hh.bind;
    if (rebake) {
      Hh.h = L.hgt; Hh.up = up; Hh.dn = dn;
      Hh.bind = dev.createBindGroup({ layout: mulPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: Hh.baked.createView() }, { binding: 2, resource: linear }] });
      Hh.addBind = dev.createBindGroup({ layout: addPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }] });
    }
    const t = tick(), d = data;
    d[0] = 0; d[1] = k * Hd; d[2] = Wd; d[3] = Hd;
    d[4] = stops[0]; d[5] = stops[1]; d[6] = stops[2]; d[7] = stops[3];
    d[8] = stops[4]; d[9] = t; d[10] = pxm; d[11] = o.sinP;
    d[12] = o.cosP; d[13] = state.flick; d[14] = state.stoke; d[15] = fire ? 1 : 0;
    d[16] = (fire?.x ?? 0) * o.dpr; d[17] = (fire?.y ?? 0) * o.dpr; d[18] = R0; d[19] = REACH;
    d[20] = sunD[0]; d[21] = sunD[1]; d[22] = Math.tan(SUN.alt * RAD); d[23] = 0;
    d[24] = moonD[0]; d[25] = moonD[1]; d[26] = Math.tan(MOON.alt * RAD); d[27] = 0.9;
    d[28] = FORCE; d[29] = 1; d[30] = FULL ? 0 : 1; d[31] = FIRE_SUN;
    d[32] = (CAP?.y0 ?? 0) * o.dpr; d[33] = (CAP?.y1 ?? 0) * o.dpr; d[34] = CAP?.stage ?? 2; d[35] = FORCE >= 0 ? 0 : (CAP?.ramp ?? 0) * o.dpr;
    dev.queue.writeBuffer(Hh.ubuf, 0, d);
    const enc = dev.createCommandEncoder();
    if (rebake) {
      const bp = enc.beginRenderPass({ colorAttachments: [{ view: Hh.baked.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0.5, 0] }] });
      bp.setPipeline(bakePipe);
      bp.setBindGroup(0, dev.createBindGroup({ layout: bakePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: L.hgt.createView() }, { binding: 2, resource: up.createView() }, { binding: 3, resource: dn.createView() }] }));
      bp.draw(3); bp.end();
      state.bakes++;
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(mulPipe); pass.setBindGroup(0, Hh.bind); pass.draw(3);
    if (box && bot > box.y0 && top < box.y1) {
      const x0 = Math.max(0, Math.round(box.x0 * o.dpr)), x1 = Math.min(Wd, Math.round(box.x1 * o.dpr));
      const y0 = Math.max(0, Math.round((box.y0 - top) * o.dpr)), y1 = Math.min(Hd, Math.round((box.y1 - top) * o.dpr));
      if (x1 > x0 && y1 > y0) { pass.setScissorRect(x0, y0, x1 - x0, y1 - y0); pass.setPipeline(addPipe); pass.setBindGroup(0, Hh.addBind); pass.draw(3); }
    }
    pass.end();
    dev.queue.submit([enc.finish()]);
    state.passes++;
    // strips the wind has let go
    if (held.size > 40) for (const [kk, v] of held) if (!o.wind.pieces.has(kk)) { v.ubuf.destroy(); v.baked.destroy(); held.delete(kk); }
  };
  o.wind.setAfter(after);

  // ---- the pointer on the fire: resting on it holds it a little higher, a click throws a log on
  if (fire) {
    const onFire = (e: MouseEvent): boolean => {
      const el = e.target as Element | null;
      if (el && el.closest && el.closest('figure.photo, a, button, .rail')) return false;
      const dx = (e.pageX - fire.x) / o.ppm, dy = (e.pageY - fire.y) / o.ppm;
      return Math.abs(dx) < 0.9 && dy < 0.7 && dy > -1.4;
    };
    window.addEventListener('pointermove', (e) => {
      const on = e.pointerType !== 'touch' && onFire(e);
      if (on !== state.hover) { state.hover = on; document.documentElement.style.cursor = on ? 'pointer' : ''; if (on) stokeTo = Math.max(stokeTo, 0.45); }
    }, { passive: true });
    window.addEventListener('click', (e) => { if (onFire(e)) stokeTo = 1.35; });
  }
  return {
    clear, state, stageAt,
    stoke: (v = 1.35): void => { stokeTo = v; },
    /** how much of the day picture's light (gamma values) is left at page y, away from the fire: for a reckoning of inks */
    bandAt: (y: number): number => { const s = stageAt(y), c = FULL ? [1, 0.92, 0.6, 0.43, 0.27] : [1, 0.92, 0.82, 0.82, 0.82]; const i = Math.min(3, Math.floor(s)); return c[i] + (c[i + 1] - c[i]) * (s - i); },
  };
}
export type Night = ReturnType<typeof mountNight>;
