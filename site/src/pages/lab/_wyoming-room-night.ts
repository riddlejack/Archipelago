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
import { cue } from '../../sound/cue';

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
  ironA: vec4f,             // (the pit) the iron's brand end (north, east, up: m from the fire's foot), its heat
  ironB: vec4f,             // its handle end; w: 1 the pit, 0 the ring
  act: vec4f,               // the puff's age (s; < 0 none), the brand on the boot (0, 1), the brand's age (s), -
  box: vec4f,               // the props' layers on this strip: x0, y0 (device px in the strip), w, h
  cap: vec4f,               // (site-u2c) the held stretch: top, foot (device px), the stage held at, the ramp
};
@group(0) @binding(0) var<uniform> u: U;
fn h1(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vn(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2f(1.0, 0.0)), w.x), mix(h1(i + vec2f(0.0, 1.0)), h1(i + vec2f(1.0, 1.0)), w.x), w.y);
}
fn fbm(p: vec2f) -> f32 { return vn(p) * 0.5 + vn(p * 2.03 + vec2f(17.0, 5.0)) * 0.3 + vn(p * 4.1 + vec2f(3.0, 41.0)) * 0.2; }
// (site-u2c) the evening held at u.cap.z at most over the page's stretch u.cap.x to u.cap.y (ramped over u.cap.w)
fn capped(y: f32, s: f32) -> f32 {
  if (u.cap.w <= 0.0) { return s; }
  let inside = smoothstep(u.cap.x - u.cap.w, u.cap.x + u.cap.w, y) * (1.0 - smoothstep(u.cap.y - u.cap.w, u.cap.y + u.cap.w, y));
  return mix(s, min(s, u.cap.z), inside);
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
`;

// the strip's height layers and the march over them (the bake's and the props' bake's)
const HEIGHT = /* wgsl */ `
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
`;

const PROPS = /* wgsl */ `
// THE PIT, ITS BENCHES, THE BOOT AND THE GUITARS (wy-fire, November 6; his fire photographs, wyoming-20250811-012 to
// -018): metres from the fire's foot, x north (the page's right), y east (toward the lens, down the page), z up. Each
// piece a distance field; the scene is the nearest of them, with a material in .y:
//   (0, 0.95) a river stone of the wall (its own tint), 0.97 the mortar; 2.0 + i/10 bench i's seat, 2.5 + i/10 its
//   legs; 3.2 the boot's shaft (stitched), 3.5 its vamp, 3.8 its heel; 4.1 / 4.3 a guitar's top (natural / sunburst),
//   4.6 / 4.8 its neck and head.
const PIT_R: f32 = 0.79;   // the wall's middle (its stones 0.62 to 0.97 m out, four courses, 0.46 m high: knee high)
const BOOT: vec3f = vec3f(-0.62, 1.12, 0.0);    // the child's boot, standing by the pit (the photographs' -013, -014)
const BRAND: vec3f = vec3f(-0.605, 1.163, 0.2); // the middle of its shaft's side that faces the lens
const G1: vec3f = vec3f(0.749, -3.223, 0.445);  // a guitar on the west bench's seat ("Guitars at the fire")
const G2: vec3f = vec3f(3.284, -0.893, 0.445);  // and one on the north bench's
fn sdEll(p: vec3f, r: vec3f) -> f32 { let k0 = length(p / r); let k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-6); }
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
fn sdRBox(p: vec3f, b: vec3f, r: f32) -> f32 { let q = abs(p) - b + vec3f(r); return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
/** v in a frame turned by a (its x along (cos a, sin a)) */
fn rot2(v: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * v.x + s * v.y, -s * v.x + c * v.y); }

// the wall: four courses of rounded river stones round the ring (19, 19, 18, and 17 flatter ones on top), each course
// half a stone on from the one under it, of mixed sizes, and the mortar a little inside their faces
fn sdPit(p: vec3f) -> vec2f {
  let rr = length(p.xy);
  let band = max(abs(rr - PIT_R) - 0.25, max(p.z - 0.5, -p.z - 0.02));
  if (band > 0.08) { return vec2f(band, 0.97); }
  let ang = atan2(p.y, p.x);
  var d = 1e3; var m = 0.5;
  for (var j = 0; j < 4; j++) {
    let fj = f32(j);
    let n = select(select(19.0, 18.0, j == 2), 17.0, j == 3);
    let ni = i32(n);
    let ic = i32(floor(ang / 6.2831853 * n - 0.5 * f32(j & 1) + 0.5));
    for (var di = -1; di <= 1; di++) {
      let i = ((ic + di) % ni + ni) % ni;
      let fi = f32(i);
      let hA = h1(vec2f(fi, fj + 11.0)); let hB = h1(vec2f(fi + 7.0, fj * 3.0 + 2.0));
      let hC = h1(vec2f(fj + 5.0, fi * 1.7)); let hD = h1(vec2f(fi * 2.3, fj + 0.7));
      let a = (fi + 0.5 * f32(j & 1) + 0.3 * (hA - 0.5)) / n * 6.2831853;
      let rc = PIT_R + 0.04 * (hB - 0.5);
      let zc = select(select(select(0.385, 0.288, j == 2), 0.18, j == 1), 0.07, j == 0) + 0.014 * (hC - 0.5);
      let rad = vec3f(0.135 + 0.045 * hB, select(0.118 + 0.05 * hC, 0.14 + 0.04 * hC, j == 3), select(0.062 + 0.022 * hD, 0.066 + 0.016 * hD, j == 3));
      let q = p - vec3f(cos(a) * rc, sin(a) * rc, zc);
      let e = sdEll(vec3f(rot2(q.xy, a + 0.6 * (hD - 0.5)), q.z), rad);
      if (e < d) { m = 0.05 + 0.88 * fract(hA * 7.31 + hB * 3.7); }
      d = smin(d, e, 0.012);
    }
  }
  let core = max(abs(rr - PIT_R) - 0.112, max(p.z - 0.4, -p.z)) + 0.004;
  if (core < d - 0.006) { m = 0.97; }
  return vec2f(smin(d, core, 0.018), m);
}
// the benches: heavy half logs, the flat face up at 0.445 m, each on two log rounds (the photographs' -013, -018):
// the middle (north, east), the bearing of its length (rot2's angle), half its length
fn benchOf(i: i32) -> vec4f {
  if (i == 0) { return vec4f(0.3, -3.25, 0.06, 1.5); }   // west, behind the fire from the lens
  if (i == 1) { return vec4f(3.2, -0.4, 1.74, 1.3); }    // north (the page's right)
  if (i == 2) { return vec4f(-3.1, 0.15, 1.42, 1.4); }   // south
  return vec4f(2.05, 2.7, -0.62, 1.05);                  // east-north-east, nearest the lens; the south-east left open
}
fn sdBench(p: vec3f, i: i32) -> vec2f {
  let b = benchOf(i);
  let q = vec3f(rot2(p.xy - b.xy, b.z), p.z);
  let bb = max(abs(q.x) - b.w - 0.05, max(abs(q.y) - 0.26, q.z - 0.5));
  if (bb > 0.06) { return vec2f(bb, 2.0 + 0.1 * f32(i)); }
  let seat = max(max(length(vec2f(q.y, q.z - 0.445)) - 0.205, q.z - 0.445), abs(q.x) - b.w);
  let leg = max(length(vec2f(abs(q.x) - (b.w - 0.36), q.y * 1.1)) - 0.12, max(q.z - 0.3, -q.z));
  if (seat < leg) { return vec2f(seat, 2.0 + 0.1 * f32(i)); }
  return vec2f(leg, 2.5 + 0.1 * f32(i));
}
// the child's cowboy boot, standing, its toe to the south (the page's left): a shaft (8 cm through), the vamp, a heel
fn sdBoot(p: vec3f) -> vec2f {
  let q = p - BOOT;
  let bound = length(q - vec3f(-0.04, 0.0, 0.12)) - 0.23;
  if (bound > 0.05) { return vec2f(bound, 3.5); }
  let shaft = sdRBox(q - vec3f(0.015, 0.0, 0.2), vec3f(0.042, 0.042, 0.088), 0.022);
  let counter = sdRBox(q - vec3f(0.012, 0.0, 0.075), vec3f(0.046, 0.04, 0.06), 0.03);
  let foot = sdEll(q - vec3f(-0.065, 0.0, 0.042), vec3f(0.11, 0.043, 0.04));
  let toe = sdEll(q - vec3f(-0.15, 0.0, 0.028), vec3f(0.048, 0.03, 0.026));
  let heel = sdRBox(q - vec3f(0.036, 0.0, 0.016), vec3f(0.023, 0.031, 0.016), 0.004);
  let d = smin(smin(shaft, counter, 0.03), smin(foot, toe, 0.03), 0.025);
  if (heel < d) { return vec2f(heel, 3.8); }
  return vec2f(d, select(3.5, 3.2, q.z > 0.125));
}
/** p in guitar g's own frame: x along the neck (to the head), y across, z up from the seat */
fn guitarQ(p: vec3f, g: i32) -> vec3f {
  if (g == 0) { return vec3f(rot2(p.xy - G1.xy, 3.25), p.z - G1.z); }
  return vec3f(rot2(p.xy - G2.xy, 1.66), p.z - G2.z);
}
fn sdGuitar(p: vec3f, g: i32) -> vec2f {
  let q = guitarQ(p, g);
  let bound = max(abs(q.x - 0.3) - 0.62, max(abs(q.y) - 0.21, abs(q.z - 0.05) - 0.07));
  if (bound > 0.05) { return vec2f(bound, 4.1); }
  let body2 = smin(length(q.xy - vec2f(-0.11, 0.0)) - 0.185, length(q.xy - vec2f(0.13, 0.0)) - 0.14, 0.07);
  let body = max(body2, abs(q.z - 0.05) - 0.05);
  let neck = sdRBox(q - vec3f(0.47, 0.0, 0.088), vec3f(0.22, 0.024, 0.013), 0.008);
  let head = sdRBox(q - vec3f(0.765, 0.0, 0.083), vec3f(0.085, 0.038, 0.009), 0.006);
  let nk = min(neck, head);
  if (nk < body) { return vec2f(nk, 4.6 + 0.2 * f32(g)); }
  return vec2f(body, 4.1 + 0.2 * f32(g));
}
fn sdScene(p: vec3f) -> vec2f {
  var r = sdPit(p);
  for (var i = 0; i < 4; i++) { let b = sdBench(p, i); if (b.x < r.x) { r = b; } }
  let bt = sdBoot(p); if (bt.x < r.x) { r = bt; }
  let g0 = sdGuitar(p, 0); if (g0.x < r.x) { r = g0; }
  let g1 = sdGuitar(p, 1); if (g1.x < r.x) { r = g1; }
  return r;
}
fn sdD(p: vec3f) -> f32 { return sdScene(p).x; }
fn nrmAt(p: vec3f) -> vec3f {
  let e = vec2f(0.0012, -0.0012);
  return normalize(e.xyy * sdD(p + e.xyy) + e.yyx * sdD(p + e.yyx) + e.yxy * sdD(p + e.yxy) + e.xxx * sdD(p + e.xxx));
}
/** how open the way from p along dir is (1 open, 0 blocked), soft by k, up to far metres or over the props' tops */
fn softVis(p: vec3f, dir: vec3f, far: f32, k: f32) -> f32 {
  var res = 1.0; var t = 0.012;
  for (var i = 0; i < 40; i++) {
    let q = p + dir * t;
    if (q.z > 0.6 || t > far) { break; }
    let h = sdD(q);
    res = min(res, k * h / t);
    if (res < 0.005) { break; }
    t += clamp(h, 0.01, 0.25);
  }
  return clamp(res, 0.0, 1.0);
}
/** the props' albedo (the day picture's display values, as the ground's) at P on material m, normal n */
fn albedoAt(m: f32, P: vec3f, n: vec3f) -> vec3f {
  if (m < 0.95) {
    // river stones (the photographs: greys, a red-brown here and there, a few pale ones), each with its own speckle
    var c = mix(vec3f(0.45, 0.44, 0.42), vec3f(0.55, 0.42, 0.35), smoothstep(0.6, 0.72, m));
    c = mix(c, vec3f(0.66, 0.63, 0.58), smoothstep(0.82, 0.9, m));
    c = mix(c, vec3f(0.3, 0.295, 0.29), 1.0 - smoothstep(0.14, 0.3, m));
    return c * (0.84 + 0.3 * fbm(P.xy * 55.0 + vec2f(P.z * 31.0, m * 40.0)));
  }
  if (m < 1.5) { return vec3f(0.6, 0.55, 0.47) * (0.86 + 0.26 * vn(P.xy * 80.0 + vec2f(P.z * 60.0, 0.0))); }
  if (m < 3.0) {
    // the logs: weathered nearly black-brown on their sides, the seat worn paler, grain and checks along the length
    let i = i32(floor((m - 2.0) * 10.0 + 0.5)) % 5;
    let b = benchOf(i);
    let q = vec3f(rot2(P.xy - b.xy, b.z), P.z);
    let grain = fbm(vec2f(q.x * 3.0, (q.y + q.z) * 46.0));
    var c = mix(vec3f(0.15, 0.135, 0.12), vec3f(0.24, 0.215, 0.19), grain);
    if (m < 2.45) {
      let top = smoothstep(0.6, 0.95, n.z);
      c = mix(c, vec3f(0.31, 0.275, 0.235) * (0.85 + 0.3 * grain), top);
      // the checks: thin dark splits along the seat
      let chk = abs(fract(q.y * 9.0 + 0.6 * vn(vec2f(q.x * 1.7, f32(i)))) - 0.5);
      c *= 1.0 - 0.55 * top * (1.0 - smoothstep(0.02, 0.06, chk)) * step(0.45, vn(vec2f(q.x * 2.3, q.y * 9.0 + f32(i))));
      // the ends: the saw's face, paler, its rings
      let endF = smoothstep(0.7, 0.9, abs(n.x * cos(b.z) + n.y * sin(b.z)));
      let rings = 0.5 + 0.5 * sin(length(vec2f(q.y, q.z - 0.445)) * 160.0);
      c = mix(c, vec3f(0.44, 0.38, 0.3) * (0.8 + 0.2 * rings), endF);
    }
    return c;
  }
  if (m < 4.0) {
    let q = P - BOOT;
    if (m > 3.7) { return vec3f(0.14, 0.1, 0.07); }
    if (m > 3.4) { return vec3f(0.66, 0.48, 0.3) * (0.9 + 0.2 * vn(q.xz * 120.0)); }
    // the shaft: dark leather, its stitching in red, gold and teal scrolls
    let a = atan2(q.y, q.x - 0.015);
    let w = sin(q.z * 150.0 + 2.2 * sin(a * 3.0 + q.z * 40.0));
    var c = vec3f(0.3, 0.2, 0.14);
    let band = fract(q.z * 14.0);
    let thread = select(select(vec3f(0.16, 0.5, 0.52), vec3f(0.85, 0.66, 0.2), band < 0.66), vec3f(0.75, 0.16, 0.1), band < 0.33);
    c = mix(c, thread, smoothstep(0.78, 0.95, abs(w)) * 0.85);
    return c;
  }
  // the guitars
  let g = select(0, 1, (m > 4.25 && m < 4.5) || m > 4.7);
  let q = guitarQ(P, g);
  if (m > 4.5) { return select(vec3f(0.3, 0.18, 0.09), vec3f(0.11, 0.075, 0.05), q.z > 0.098 && q.x < 0.69); }
  if (n.z < 0.6) { return vec3f(0.42, 0.24, 0.12); } // the sides
  let lo = length(q.xy - vec2f(-0.11, 0.0)); let up = length(q.xy - vec2f(0.13, 0.0));
  let edge = smin(lo - 0.185, up - 0.14, 0.07);
  var c = vec3f(0.8, 0.62, 0.38) * (0.92 + 0.12 * vn(vec2f(q.x * 6.0, q.y * 140.0)));
  if (g == 1) { c = mix(vec3f(0.72, 0.42, 0.13), vec3f(0.14, 0.07, 0.03), smoothstep(-0.12, -0.01, edge)); }
  c = mix(c, vec3f(0.85, 0.8, 0.68), 1.0 - smoothstep(-0.008, -0.004, edge));            // the binding
  c = mix(c, vec3f(0.04, 0.03, 0.02), 1.0 - smoothstep(0.04, 0.046, length(q.xy - vec2f(0.05, 0.0)))); // the hole
  c = mix(c, vec3f(0.12, 0.07, 0.04), (1.0 - smoothstep(0.006, 0.009, abs(q.x + 0.15))) * step(abs(q.y), 0.055)); // the bridge
  return c;
}
/** the sunset's grade at stage s, as LIGHT_FRAG's (M, the shade's colour, the sun's share) */
fn gradeAt(s: f32) -> mat3x3f {
  let c0 = vec3f(1.0); let c1 = vec3f(1.05, 0.9, 0.7); let c2 = vec3f(0.74, 0.57, 0.52); let c3 = vec3f(0.36, 0.42, 0.57); let c4 = vec3f(0.2, 0.265, 0.41);
  var M = mix(c0, c1, clamp(s, 0.0, 1.0));
  M = mix(M, c2, clamp(s - 1.0, 0.0, 1.0)); M = mix(M, c3, clamp(s - 2.0, 0.0, 1.0)); M = mix(M, c4, clamp(s - 3.0, 0.0, 1.0));
  var sunK = smoothstep(0.1, 1.0, s) * (1.0 - smoothstep(1.35, 2.0, s));
  var shadeC = vec3f(0.56, 0.6, 0.7);
  if (u.p1 > 0.5) {
    let k2 = clamp(s - 1.0, 0.0, 1.0);
    M = mix(mix(c0, c1, clamp(s, 0.0, 1.0)), vec3f(1.04, 0.76, 0.5), k2);
    sunK = smoothstep(0.1, 1.0, s);
    shadeC = mix(vec3f(0.7, 0.7, 0.8), vec3f(0.72, 0.66, 0.76), k2);
  }
  return mat3x3f(M, shadeC, vec3f(sunK, 0.0, 0.0));
}
fn fireKAt(s: f32) -> f32 { if (u.p1 > 0.5) { return u.p2 * smoothstep(0.5, 1.7, s); } return smoothstep(1.6, 3.4, s); }
/** the ground point (north, east, metres from the fire's foot) a page pixel's line of sight starts from */
fn groundOf(G: vec2f) -> vec2f { return vec2f((G.x - u.fire.x) / u.pxm, (G.y - u.fire.y) / u.pxm / u.sinP); }
`;

const BAKE_FRAG = COMMON + HEIGHT + PROPS + /* wgsl */ `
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
      // (the pit) the wall stands between the flame and the ground just outside it: the flame's column seen over the
      // wall's outer top from here (the ground at its foot dark; from a few metres out, most of it)
      if (u.ironB.w > 0.5 && dg > 0.64 && hp < 0.46) { let zb = hp + (0.46 - hp) * dg / max(dg - 0.98, 0.02); I *= clamp((1.15 - zb) / 0.6, 0.0, 1.0); }
      var occ = 0.0;
      if (dg > 0.9 && I > 0.004) { occ = shade(p, hp, -vec2f(dn, de) / dg, (FH - hp) / dg, dg - 0.7, 0.12, 0.08); }
      // ground lit at a low angle takes less than a crown that faces the flame
      let face = mix(clamp(0.35 + FH / max(dist, 0.3), 0.0, 1.0), 1.0, smoothstep(0.05, 0.4, hp));
      o.g = sqrt(clamp(I * (1.0 - 0.93 * occ) * face, 0.0, 1.0));
      let ring = 0.66;
      if (u.ironB.w > 0.5) {
        // the pit's floor, charred (the wall hides most of it); the benches', the wall's, the boot's shade on the ground
        if (dg < 0.66) { o.b = 0.5 * mix(1.0, 0.4, 1.0 - smoothstep(0.42, 0.64, dg)); }
        if (s > 0.05 && s < 2.05 && hp < 0.05 && dn > -4.7 && dn < 4.7 && de > -3.6 && de < 7.2) {
          o.r = max(o.r, 1.0 - softVis(vec3f(dn, de, 0.003), normalize(vec3f(u.sun.xy, tanE)), 5.0, 9.0));
        }
      } else if (dg < 2.2 && hp < 0.05) {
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
    if (u.ironB.w > 0.5) {
      // (the pit) the clearing's earth packed by feet, greyer than the sage's (the photographs: grey-brown dirt), and
      // the ash about the pit
      let e2 = vec2f(dn, de);
      let w = 1.0 - smoothstep(3.4, 5.6, dg + 1.1 * (fbm(e2 * 0.6) - 0.5));
      M *= mix(vec3f(1.0), vec3f(0.9, 0.92, 0.97), w);
      let ash = (1.0 - smoothstep(0.95, 1.7, dg + 0.6 * (fbm(e2 * 2.2) - 0.5))) * step(0.62, dg);
      M *= mix(vec3f(1.0), vec3f(1.02, 1.04, 1.1), ash * 0.6);
    }
    let nightK = fireK;
    M += vec3f(2.3, 1.02, 0.34) * b.g * b.g * breath * nightK;
    M *= 2.0 * b.b;
    M += (vec3f(1.5, 0.75, 0.3) * u.flick + c4 * 0.5) * b.a * nightK;
  }
  return vec4f(clamp(M * 0.5, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

const ADD_FRAG = COMMON + /* wgsl */ `
@group(0) @binding(1) var pA: texture_2d<f32>;
@group(0) @binding(2) var pB: texture_2d<f32>;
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
  // (the pit) what of the props stands between the eye and the bed (on the ground) or the flames (over the fire's middle)
  var occB = 1.0; var occF = 1.0;
  if (u.ironB.w > 0.5) {
    let ip = vec2i(pos.xy - u.box.xy);
    if (all(ip >= vec2i(0)) && all(vec2f(ip) < u.box.zw)) {
      let pa = textureLoad(pA, ip, 0).a; let sp = textureLoad(pB, ip, 0).a;
      occB = 1.0 - pa * step(0.02, sp);
      occF = 1.0 - pa * step(max(Y, 0.0) / u.sinP + 0.03, sp);
    }
  }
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
  let cBed = c * occB;
  c = vec3f(0.0);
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
  return vec4f(cBed + c * occF, 0.0);
}`;

// (the pit) THE PROPS' BAKE (once a strip, over the props' box in it, full pixels): each pixel's line of sight from the
// eye's side down to the ground, traced through the scene's field; the first meeting lit by the low sun (what of the
// props and of the sage's long shade stands in its way), the sky (less from below and in the crevices) and the
// sunset's grade at that place on the page, exactly as the ground under it is lit, so a stone's top and the earth
// beside it agree. a: that colour, premultiplied, and its cover (a miss within a pixel of a surface is its edge);
// b: the fire's light on it without the flicker (how near, how it faces the flame, what of the wall stands between),
// times its albedo; b.a: how far up its line of sight the meeting stands (m), for what is drawn later in front or behind.
const PROPS_BAKE_FRAG = COMMON + HEIGHT + PROPS + /* wgsl */ `
struct PO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn f(@builtin(position) pos: vec4f) -> PO {
  let p = pos.xy + u.box.xy;
  let G = p + u.origin;
  let g = groundOf(G);
  var o: PO; o.a = vec4f(0.0); o.b = vec4f(0.0);
  let dv = vec3f(0.0, u.cosP, u.sinP);
  let base = vec3f(g, 0.0);
  var sv = 0.64 / u.sinP;
  var hit = false; var best = 1e3; var sBest = 0.0;
  for (var i = 0; i < 120; i++) {
    let d = sdD(base + dv * sv);
    if (d < best) { best = d; sBest = sv; }
    if (d < 0.0005) { hit = true; break; }
    sv -= max(d, 0.0012);
    if (sv < 0.0) { break; }
  }
  var cover = 1.0;
  if (!hit) { cover = 1.0 - smoothstep(0.0, 0.9 / u.pxm, best); sv = sBest; if (cover <= 0.0) { return o; } }
  let P = base + dv * sv;
  let r = sdScene(P);
  let n = nrmAt(P);
  let st = stage(G.y);
  let gr = gradeAt(st);
  let M = gr[0]; let shadeC = gr[1]; let K = gr[2].x;
  let tanE = mix(0.5, u.sun.z, clamp(st, 0.0, 1.0)) * (1.0 - mix(0.6, 0.1, step(0.5, u.p1)) * clamp(st - 1.0, 0.0, 1.0));
  let sun3 = normalize(vec3f(u.sun.xy, tanE));
  var vis = softVis(P + n * 0.004, sun3, 4.5, 10.0);
  if (vis > 0.01 && st > 0.05 && st < 2.05) { vis *= 1.0 - shade(p, P.z, u.sun.xy, tanE, 7.0, 0.08, 0.05); }
  let sunF = min(max(dot(n, sun3), 0.0) / max(sun3.z, 0.05), 3.5);
  let ao = clamp(0.3 + 0.7 * (0.5 * sdD(P + n * 0.03) / 0.03 + 0.5 * sdD(P + n * 0.09) / 0.09), 0.0, 1.0);
  let skyF = (0.6 + 0.4 * n.z) * ao;
  let alb = albedoAt(r.y, P, n);
  let L = mix(vec3f(1.0), shadeC, K) * skyF + K * (vec3f(1.08) - shadeC) * sunF * vis;
  let col = alb * M * L;
  let Lf = vec3f(0.0, 0.0, 0.5) - P; let df = max(length(Lf), 0.05);
  let I = 1.0 / (1.0 + df * df / (u.fire.z * u.fire.z));
  let face = max(dot(n, Lf / df), 0.0) * 0.85 + 0.15 * ao;
  let visF = softVis(P + n * 0.004, Lf / df, df - 0.3, 3.0);
  o.a = vec4f(clamp(col, vec3f(0.0), vec3f(1.0)) * cover, cover);
  o.b = vec4f(clamp(alb * I * face * visF, vec3f(0.0), vec3f(1.0)) * cover, clamp(sv, 0.0, 1.0));
  return o;
}`;

// (the pit) THE PROPS (every frame, over the props' box in the strip; premultiplied over the lit ground): the baked
// props with the fire's flicker on them, the brand on the boot once it is made, the iron (a rod, a bar across its
// brand and one across its handle; its last span glowing with its heat), the brand's glow, and the act's puff of
// smoke and sizzle where the iron meets the leather.
const COMP_FRAG = COMMON + PROPS + /* wgsl */ `
@group(0) @binding(1) var pA: texture_2d<f32>;
@group(0) @binding(2) var pB: texture_2d<f32>;
// a ray and a capsule (iq's): the distance along rd to the first meeting, or -1
fn capsule(ro: vec3f, rd: vec3f, pa: vec3f, pb: vec3f, r: f32) -> f32 {
  let ba = pb - pa; let oa = ro - pa;
  let baba = dot(ba, ba); let bard = dot(ba, rd); let baoa = dot(ba, oa); let rdoa = dot(rd, oa); let oaoa = dot(oa, oa);
  let a = baba - bard * bard; let b = baba * rdoa - baoa * bard; let c = baba * oaoa - baoa * baoa - r * r * baba;
  let h = b * b - a * c;
  if (h >= 0.0) {
    let t = (-b - sqrt(h)) / a;
    let y = baoa + t * bard;
    if (y > 0.0 && y < baba) { return t; }
    var oc = ro - pb; if (y <= 0.0) { oc = oa; }
    let b2 = dot(rd, oc); let c2 = dot(oc, oc) - r * r;
    let h2 = b2 * b2 - c2;
    if (h2 > 0.0) { return -b2 - sqrt(h2); }
  }
  return -1.0;
}
// hot iron: white-yellow, orange, a dull red, black
fn heatCol(h: f32) -> vec3f {
  let c = mix(vec3f(0.55, 0.05, 0.0), mix(vec3f(1.0, 0.36, 0.05), vec3f(1.0, 0.84, 0.5), smoothstep(0.75, 1.0, h)), smoothstep(0.35, 0.75, h));
  return c * (0.4 + 1.8 * h) * smoothstep(0.15, 0.4, h);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ip = vec2i(pos.xy - u.box.xy);
  let A = textureLoad(pA, ip, 0); let Bt = textureLoad(pB, ip, 0);
  let G = pos.xy + u.origin;
  let g = groundOf(G);
  let st = stage(G.y);
  let gr = gradeAt(st); let M = gr[0]; let shadeC = gr[1]; let K = gr[2].x;
  var c = A.rgb + Bt.rgb * vec3f(2.3, 1.02, 0.34) * u.flick * fireKAt(st);
  var a = A.a;
  let sProp = select(-1.0, Bt.a, A.a > 0.5);
  let dv = vec3f(0.0, u.cosP, u.sinP);
  let pg = vec2f(g.x, g.y * u.sinP);
  // the brand, where this pixel's sight meets the shaft's side, if the boot is what it sees there
  if (u.act.y > 0.5) {
    let sF = (BRAND.y - g.y) / u.cosP;
    if (abs(sProp - sF) < 0.03) {
      let fz = sF * u.sinP - BRAND.z; let fx = g.x - BRAND.x;
      let ring = abs(length(vec2f(fx, fz - 0.005)) - 0.012);
      let bar = max(abs(fx) - 0.016, abs(fz + 0.02));
      let dm = min(ring, bar);
      let mk = 1.0 - smoothstep(0.0026, 0.0046, dm);
      c *= 1.0 - 0.3 * (1.0 - smoothstep(0.008, 0.026, dm)) * (1.0 - mk);
      c = mix(c, vec3f(0.05, 0.035, 0.02) * a, mk * 0.9);
      c += heatCol(0.5) * mk * exp(-u.act.z * 1.4) * 0.7 * a;
    }
  }
  // the iron
  let HB = u.ironA.xyz; let HH = u.ironB.xyz; let heat = u.ironA.w;
  let dir = normalize(HH - HB);
  var side = cross(dir, vec3f(0.0, 0.0, 1.0));
  if (length(side) < 0.1) { side = vec3f(1.0, 0.0, 0.0); }
  side = normalize(side);
  let ro = vec3f(g, 0.0) + dv * 3.0; let rd = -dv;
  var tI = capsule(ro, rd, HB, HH, 0.0085); var part = 0;
  let tB = capsule(ro, rd, HB - side * 0.028, HB + side * 0.028, 0.012);
  if (tB > 0.0 && (tI < 0.0 || tB < tI)) { tI = tB; part = 1; }
  let tH = capsule(ro, rd, HH - side * 0.05, HH + side * 0.05, 0.009);
  if (tH > 0.0 && (tI < 0.0 || tH < tI)) { tI = tH; part = 2; }
  if (tI > 0.0 && sProp < 3.0 - tI + 0.004) {
    let P = ro + rd * tI;
    var q0 = HB; var q1 = HH;
    if (part == 1) { q0 = HB - side * 0.028; q1 = HB + side * 0.028; } else if (part == 2) { q0 = HH - side * 0.05; q1 = HH + side * 0.05; }
    let ba = q1 - q0;
    let n = normalize(P - (q0 + ba * clamp(dot(P - q0, ba) / dot(ba, ba), 0.0, 1.0)));
    let tanE = mix(0.5, u.sun.z, clamp(st, 0.0, 1.0)) * (1.0 - mix(0.6, 0.1, step(0.5, u.p1)) * clamp(st - 1.0, 0.0, 1.0));
    let sun3 = normalize(vec3f(u.sun.xy, tanE));
    let sunF = min(max(dot(n, sun3), 0.0) / max(sun3.z, 0.05), 3.5);
    let L = mix(vec3f(1.0), shadeC, K) * (0.6 + 0.4 * n.z) + K * (vec3f(1.08) - shadeC) * sunF;
    var ci = vec3f(0.1, 0.095, 0.09) * M * L + vec3f(0.1) * M * pow(max(dot(reflect(rd, n), vec3f(0.0, 0.0, 1.0)), 0.0), 8.0);
    var glowW = 1.0;
    if (part == 0) { glowW = 1.0 - smoothstep(0.0, 0.17, length(P - HB)); } else if (part == 2) { glowW = 0.0; }
    ci += heatCol(heat) * glowW;
    c = ci; a = 1.0;
  }
  // the brand's glow about it
  let Bp = vec2f(HB.x, HB.y * u.sinP - HB.z * u.cosP);
  let db = length(pg - Bp);
  if (sProp < HB.z / u.sinP + 0.02) { c += heatCol(heat) * heat * (0.3 * exp(-db * db / 0.0009) + 0.08 * exp(-db * db / 0.006)); }
  // the puff where the iron met the leather, rising and leaning down the wind; the sizzle as they meet
  if (u.act.x >= 0.0 && u.act.x < 2.6) {
    let ag = u.act.x;
    for (var k = 0; k < 3; k++) {
      let fk = f32(k);
      let Pp = BRAND + vec3f(-0.05 * ag - 0.04 * ag * ag + 0.02 * (fk - 1.0), 0.05 + 0.03 * ag, 0.03 + (0.24 + 0.06 * fk) * ag + 0.02 * fk);
      let rp = 0.03 + (0.085 + 0.03 * fk) * ag;
      let pc = vec2f(Pp.x, Pp.y * u.sinP - Pp.z * u.cosP);
      let dd = length(pg - pc) / rp;
      if (dd < 1.6) {
        let nz = fbm((pg - pc) * 42.0 + vec2f(fk * 7.0, -ag * 1.7));
        let dens = (1.0 - smoothstep(0.3, 1.0, dd * (0.7 + 0.6 * nz))) * pow(max(1.0 - ag / 2.6, 0.0), 1.4) * smoothstep(0.0, 0.06, ag) * (0.72 - 0.14 * fk);
        let sc = vec3f(0.84, 0.82, 0.79) * M * mix(vec3f(1.0), shadeC, K * 0.4);
        c = c * (1.0 - dens) + sc * dens; a = a + dens * (1.0 - a);
      }
    }
    let Bc = vec2f(BRAND.x, (BRAND.y + 0.012) * u.sinP - BRAND.z * u.cosP);
    c += heatCol(0.95) * exp(-ag * 8.0) * exp(-dot(pg - Bc, pg - Bc) / 0.0005) * 0.7;
  }
  return vec4f(c, a);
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
  // (wy-fire, November 6; bead site-026; his, of the old pen fire: "it's kind of a gimmick right now, our version of
  // the campfire, because there's no connection to the actual photos other than the campfire", 2026-10-05-wyoming-
  // review-3:23) THE PIT, the default: the fire as his photographs of that evening have it (wyoming-20250811-012 to
  // -018: "Branding a boot", "The iron from the fire", "The iron at the boot", "Waiting for the brand", "Looking at
  // the brand", "Guitars at the fire", "Songs on the benches"): a round wall of stacked river stones, knee high, on
  // packed grey earth, heavy half-log benches round it, a guitar on two of them, a child's boot standing by the pit and
  // the branding iron resting in the coals. A click on the fire (or the boot) lifts the iron out glowing, carries it
  // to the boot, brands it (a puff of smoke, the brand left on the leather) and lays it back in the coals, on its own
  // clock (4.35 s; a click while it runs only stokes the fire). ?fire=ring: the ring of stones in the sage, as first
  // built. ?brand=T holds the act at T seconds (for checks).
  const PIT = !!fire && q.get('fire') !== 'ring';
  const CLEAR = num('clear', PIT ? 5 : 2.4), REACH = num('fireReach', 13), R0 = num('fireR0', 2.2);
  const act = { t0: -1, busy: false, branded: false, brandAt: -1, acts: 0, t: -1 };
  const state = { stoke: 0, hover: false, flick: 1, passes: 0, bakes: 0, propBakes: 0, propBytes: 0, on: !off, fire, stops: ev?.stops ?? null, pit: PIT, act, guitar: -1, strums: 0 };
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
  const noneP = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  const propsPipe = PIT ? dev.createRenderPipeline({
    layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, primitive: { topology: 'triangle-list' },
    fragment: { module: dev.createShaderModule({ code: PROPS_BAKE_FRAG }), entryPoint: 'f', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
  }) : null;
  const compPipe = PIT ? dev.createRenderPipeline({
    layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, primitive: { topology: 'triangle-list' },
    fragment: { module: dev.createShaderModule({ code: COMP_FRAG }), entryPoint: 'f', targets: [{ format, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
  }) : null;
  const Wd = Math.round(o.W * o.dpr), Hd = Math.round(o.SH * o.dpr), pxm = o.ppm * o.dpr;
  const stops = ev!.stops.map((y) => y * o.dpr);
  const FORCE = q.has('nightAt') ? num('nightAt', 4) : -1;
  const FULL = !!ev!.full, FIRE_SUN = num('fireSun', 0.5); // the fire's pool in the sunset, as a share of the night's
  const dirOf = (az: number): [number, number] => [Math.cos(az * RAD), Math.sin(az * RAD)];
  const sunD = dirOf(SUN.az), moonD = dirOf(MOON.az);
  const UN = 52; // (site-u2c) + cap, d[48..51]
  const data = new Float32Array(UN);
  interface Held { ubuf: any; bind: any; addBind: any; h: any; up: any; dn: any; baked: any; pA?: any; pB?: any; pr?: [number, number, number, number]; compBind?: any; pBaked?: boolean }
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
  // (the pit) the props' box on the page (CSS px): the benches 3.6 m out each way across, the west bench's guitar
  // 3.1 m up the page, the east bench 2.95 m down it
  const pbox = PIT && fire ? { x0: fire.x - 3.75 * o.ppm, x1: fire.x + 3.75 * o.ppm, y0: fire.y - 3.1 * o.ppm, y1: fire.y + 2.95 * o.ppm } : null;
  // THE ACT (the pit): the iron's brand end and the way it points to its handle, at its keys (s); between them eased,
  // with a lift on the two carries. At rest the brand lies in the coals and the rod over the wall's top to the south-east
  type V3 = [number, number, number];
  const nz = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const BR: V3 = [-0.605, 1.163, 0.2]; // the brand's place on the boot (PROPS, BRAND)
  const K0: V3 = [0.05, 0.1, 0.14], D0 = nz([-0.49, 0.743, 0.575]);
  const K1: V3 = [-0.12, 0.42, 0.66], D1 = nz([-0.35, 0.8, 0.45]);
  const K2: V3 = [BR[0], BR[1] + 0.17, BR[2] + 0.05], D2 = nz([0.12, 0.85, 0.5]);
  const K3: V3 = [BR[0], BR[1] + 0.013, BR[2]];
  const KEYS: [number, V3, V3, number][] = [[0, K0, D0, 0], [0.6, K1, D1, 0], [1.55, K2, D2, 1], [1.85, K3, D2, 0], [2.55, K3, D2, 0], [2.8, K2, D2, 0], [3.75, K1, D1, 1], [4.35, K0, D0, 0]];
  const ACT_S = 4.35, PRESS = 1.85, BRANDED = 1.95, ROD = 1.15;
  const ease = (x: number): number => x * x * (3 - 2 * x);
  const ironAt = (t: number): { b: V3; h: V3; heat: number } => {
    let b = K0, dd = D0;
    if (t > 0 && t < ACT_S) {
      let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
      const [ta, ba, da] = KEYS[i], [tb, bb, db, lift] = KEYS[i + 1];
      const w = ease(Math.min(1, Math.max(0, (t - ta) / (tb - ta))));
      const m = (x: V3, y: V3): V3 => [x[0] + (y[0] - x[0]) * w, x[1] + (y[1] - x[1]) * w, x[2] + (y[2] - x[2]) * w];
      b = m(ba, bb); b = [b[0], b[1], b[2] + lift * 0.12 * Math.sin(Math.PI * w)]; dd = nz(m(da, db));
    }
    // its heat: from the coals white-yellow; a little cooler carried; the leather takes it; back in the coals it comes back
    const since = act.t0 < 0 && BRAND_T === null ? 1e9 : t;
    let heat = 1;
    if (since < PRESS) heat = 1 - 0.1 * since / PRESS;
    else if (since < 2.55) heat = 0.9 - 0.4 * (since - PRESS) / 0.7;
    else if (since < ACT_S) heat = 0.5;
    else if (since < ACT_S + 3) heat = 0.5 + 0.5 * (since - ACT_S) / 3;
    return { b, h: [b[0] + dd[0] * ROD, b[1] + dd[1] * ROD, b[2] + dd[2] * ROD], heat };
  };
  const BRAND_T = q.has('brand') ? num('brand', 0) : null;
  const startAct = (): boolean => {
    if (!PIT || act.busy) return false;
    act.t0 = performance.now(); act.busy = true; act.acts++;
    stokeTo = Math.max(stokeTo, 0.9); // the iron drawn out of the coals throws sparks
    return true;
  };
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
    // (the pit) the act's own clock, whatever the fire's
    if (PIT) {
      const now = performance.now();
      act.t = BRAND_T ?? (act.t0 < 0 ? -1 : (now - act.t0) / 1000);
      if (act.busy && act.t >= ACT_S && BRAND_T === null) act.busy = false;
      if (!act.branded && act.t >= BRANDED) { act.branded = true; act.brandAt = BRAND_T === null ? now - (act.t - BRANDED) * 1000 : now; }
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
      Hh.pBaked = false; Hh.addBind = null;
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
    // (the pit) the iron, the act, and this strip's share of the props' box
    let pr: [number, number, number, number] | null = null;
    if (pbox && bot > pbox.y0 && top < pbox.y1) {
      const x0 = Math.max(0, Math.round(pbox.x0 * o.dpr)), x1 = Math.min(Wd, Math.round(pbox.x1 * o.dpr));
      const y0 = Math.max(0, Math.round((pbox.y0 - top) * o.dpr)), y1 = Math.min(Hd, Math.round((pbox.y1 - top) * o.dpr));
      if (x1 > x0 && y1 > y0) pr = [x0, y0, x1 - x0, y1 - y0];
    }
    if (PIT) {
      const ir = ironAt(act.t < 0 ? -1 : act.t);
      d[32] = ir.b[0]; d[33] = ir.b[1]; d[34] = ir.b[2]; d[35] = ir.heat;
      d[36] = ir.h[0]; d[37] = ir.h[1]; d[38] = ir.h[2]; d[39] = 1;
      d[40] = act.t >= 1.87 && act.t < 1.87 + 2.6 ? act.t - 1.87 : -1; d[41] = act.branded ? 1 : 0; d[42] = act.branded ? (performance.now() - act.brandAt) / 1000 : 0; d[43] = 0;
    } else { d[39] = 0; d[40] = -1; }
    if (pr) { d[44] = pr[0]; d[45] = pr[1]; d[46] = pr[2]; d[47] = pr[3]; } else { d[44] = 0; d[45] = 0; d[46] = 0; d[47] = 0; }
    d[48] = (CAP?.y0 ?? 0) * o.dpr; d[49] = (CAP?.y1 ?? 0) * o.dpr; d[50] = CAP?.stage ?? 2; d[51] = FORCE >= 0 ? 0 : (CAP?.ramp ?? 0) * o.dpr;
    dev.queue.writeBuffer(Hh.ubuf, 0, d);
    if (PIT && pr && (!Hh.pA || !Hh.pr || Hh.pr.join() !== pr.join())) {
      Hh.pA?.destroy(); Hh.pB?.destroy();
      Hh.pA = dev.createTexture({ size: [pr[2], pr[3]], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
      Hh.pB = dev.createTexture({ size: [pr[2], pr[3]], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
      Hh.pr = pr; Hh.pBaked = false; Hh.addBind = null;
      state.propBytes += pr[2] * pr[3] * 8;
    }
    if (!Hh.addBind) {
      const pa = Hh.pA ?? noneP, pb = Hh.pB ?? noneP;
      Hh.addBind = dev.createBindGroup({ layout: addPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: pa.createView() }, { binding: 2, resource: pb.createView() }] });
      Hh.compBind = compPipe && Hh.pA ? dev.createBindGroup({ layout: compPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: Hh.pA.createView() }, { binding: 2, resource: Hh.pB.createView() }] }) : null;
    }
    const enc = dev.createCommandEncoder();
    if (rebake) {
      const bp = enc.beginRenderPass({ colorAttachments: [{ view: Hh.baked.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0.5, 0] }] });
      bp.setPipeline(bakePipe);
      bp.setBindGroup(0, dev.createBindGroup({ layout: bakePipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: L.hgt.createView() }, { binding: 2, resource: up.createView() }, { binding: 3, resource: dn.createView() }] }));
      bp.draw(3); bp.end();
      state.bakes++;
    }
    if (propsPipe && Hh.pA && !Hh.pBaked) {
      const pp = enc.beginRenderPass({ colorAttachments: [{ view: Hh.pA.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }, { view: Hh.pB.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      pp.setPipeline(propsPipe);
      pp.setBindGroup(0, dev.createBindGroup({ layout: propsPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: Hh.ubuf } }, { binding: 1, resource: L.hgt.createView() }, { binding: 2, resource: up.createView() }, { binding: 3, resource: dn.createView() }] }));
      pp.draw(3); pp.end();
      Hh.pBaked = true; state.propBakes++;
    }
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'load', storeOp: 'store' }] });
    pass.setPipeline(mulPipe); pass.setBindGroup(0, Hh.bind); pass.draw(3);
    if (compPipe && Hh.compBind && pr) { pass.setScissorRect(pr[0], pr[1], pr[2], pr[3]); pass.setPipeline(compPipe); pass.setBindGroup(0, Hh.compBind); pass.draw(3); pass.setScissorRect(0, 0, Wd, Hd); }
    if (box && bot > box.y0 && top < box.y1) {
      const x0 = Math.max(0, Math.round(box.x0 * o.dpr)), x1 = Math.min(Wd, Math.round(box.x1 * o.dpr));
      const y0 = Math.max(0, Math.round((box.y0 - top) * o.dpr)), y1 = Math.min(Hd, Math.round((box.y1 - top) * o.dpr));
      if (x1 > x0 && y1 > y0) { pass.setScissorRect(x0, y0, x1 - x0, y1 - y0); pass.setPipeline(addPipe); pass.setBindGroup(0, Hh.addBind); pass.draw(3); }
    }
    pass.end();
    dev.queue.submit([enc.finish()]);
    state.passes++;
    // strips the wind has let go
    if (held.size > 40) for (const [kk, v] of held) if (!o.wind.pieces.has(kk)) { v.ubuf.destroy(); v.baked.destroy(); if (v.pA) { state.propBytes -= (v.pr?.[2] ?? 0) * (v.pr?.[3] ?? 0) * 8; v.pA.destroy(); v.pB.destroy(); } held.delete(kk); }
  };
  o.wind.setAfter(after);

  // ---- the pointer on the fire: resting on it holds it a little higher, a click throws a log on
  if (fire) {
    const onFire = (e: MouseEvent): boolean => {
      const el = e.target as Element | null;
      if (el && el.closest && el.closest('figure.photo, a, button, .rail')) return false;
      const dx = (e.pageX - fire.x) / o.ppm, dy = (e.pageY - fire.y) / o.ppm;
      // (the pit) the wall and the flames over it, and the boot (its middle on the page: -0.6 m, 0.71 m)
      if (PIT) return (Math.abs(dx) < 1.1 && dy < 0.85 && dy > -1.6) || Math.hypot(dx + 0.6, dy - 0.71) < 0.22;
      return Math.abs(dx) < 0.9 && dy < 0.7 && dy > -1.4;
    };
    // (N40, November 6) THE GUITARS (the pit): a pointer coming onto either guitar strums it, in the room's sound
    // (sound/scenes/wyoming-fire.ts), once each time it comes on and not again within GUITAR_COOL; a tap (touch) or a
    // click on one strums it too. Each guitar's place and turn are PROPS's G1 and G2 (above), its box in its own frame
    // as sdGuitar's: the body from 0.3 m behind its middle to the neck's foot, 0.24 m either side of its line (the
    // body's 0.185 and a margin), the neck and head to 0.9 m, 0.1 m either side; the pointer taken to the height of the
    // body's top (0.06 m over its seat's top) in the oblique picture, as the fire's own pointer is.
    const GUITARS: [number, number, number, number][] = [[0.749, -3.223, 0.445, 3.25], [3.284, -0.893, 0.445, 1.66]];
    const GUITAR_COOL = 800;
    const onGuitar = (e: MouseEvent): number => {
      if (!PIT) return -1;
      const el = e.target as Element | null;
      if (el && el.closest && el.closest('figure.photo, a, button, .rail')) return -1;
      const n = (e.pageX - fire.x) / o.ppm, dy = (e.pageY - fire.y) / o.ppm;
      for (let g = 0; g < GUITARS.length; g++) {
        const [gn, ge, gz, a] = GUITARS[g];
        const vn = n - gn, ve = (dy + (gz + 0.06) * o.cosP) / o.sinP - ge;
        const qx = Math.cos(a) * vn + Math.sin(a) * ve, qy = -Math.sin(a) * vn + Math.cos(a) * ve;
        if (qx > -0.36 && qx < 0.9 && Math.abs(qy) < (qx < 0.3 ? 0.24 : 0.1)) return g;
      }
      return -1;
    };
    const strumAt = [-1e9, -1e9];
    const strum = (g: number): void => {
      const now = performance.now();
      if (now - strumAt[g] < GUITAR_COOL) return;
      strumAt[g] = now; state.strums++;
      cue('wy-guitar', { g, x: fire.x + GUITARS[g][0] * o.ppm - scrollX, t0: now });
    };
    let cursor = false;
    window.addEventListener('pointermove', (e) => {
      const on = e.pointerType !== 'touch' && onFire(e);
      if (on !== state.hover) { state.hover = on; if (on) stokeTo = Math.max(stokeTo, 0.45); }
      const g = e.pointerType !== 'touch' ? onGuitar(e) : -1;
      if (g !== state.guitar) { state.guitar = g; if (g >= 0) strum(g); }
      const want = on || g >= 0;
      if (want !== cursor) { cursor = want; document.documentElement.style.cursor = want ? 'pointer' : ''; }
    }, { passive: true });
    // (N40) the act's sound: the sizzle as the iron meets the leather (PRESS) and its fade as it lifts (the next key)
    const LIFT = KEYS[4][0];
    window.addEventListener('click', (e) => {
      const g = onGuitar(e);
      if (g >= 0) { strum(g); return; }
      if (!onFire(e)) return;
      if (startAct()) cue('wy-fire-act', { t0: act.t0, press: PRESS, lift: LIFT, x: fire.x - 0.6 * o.ppm - scrollX });
      else stokeTo = Math.max(stokeTo, PIT ? 0.8 : 1.35);
    });
  }
  return {
    clear, state, stageAt,
    stoke: (v = 1.35): void => { stokeTo = v; },
    /** (the pit) the act, as a click on the fire starts it; false while one runs */
    brand: (): boolean => startAct(),
    /** how much of the day picture's light (gamma values) is left at page y, away from the fire: for a reckoning of inks */
    bandAt: (y: number): number => { const s = stageAt(y), c = FULL ? [1, 0.92, 0.6, 0.43, 0.27] : [1, 0.92, 0.82, 0.82, 0.82]; const i = Math.min(3, Math.floor(s)); return c[i] + (c[i + 1] - c[i]) * (s - i); },
  };
}
export type Night = ReturnType<typeof mountNight>;
