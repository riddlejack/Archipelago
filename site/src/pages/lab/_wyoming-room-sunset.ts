// The Wyoming room's closing turn at sundown (November 6, 2026; bead site-r5l). The turn at the page's foot tips the
// camera up from the sage to the range (_wyoming-room-ending.ts) and until now ended on a sepia grade laid over the
// island's afternoon (a CSS multiply over his minute's sky and cumulus, no sun). The room's rail already computes the
// evening the page ends in (lab/_wyoming-day.ts: the sun meets the Teton skyline at 7:58 pm on 10 August 2025, behind
// Mount Moran, from the ranch gate). This draws that minute.
//
// WHAT IS WHOSE.
//   the land   the island's own, under the island's own sun at that instant (the room passes &sun=<utc> through to the
//              island's mount: bend.ts `sun: { utc: q.get('sun') }`, an address the engine already reads; no file under
//              site/src/islands is touched): the long shadows of the low sun, the range's east faces turned from it.
//              Here only a warm key over it (the island's sun is white, 0xfffaf0, at every hour) and the air's glow
//              toward the sun, by each pixel's distance from the scene's depth.
//   the sky    the island draws his afternoon's measured sky (valley.ts makeBendSky: a clear profile by elevation from
//              his frame, brighter toward the sun) and its cumulus at every hour. Here, where the scene's depth is the
//              far plane: a sundown sky by the ray's elevation and its angle to the sun, the sun's aureole, and the
//              island's cumulus kept and lit from the low sun (THE CLOUDS, below: from the cumulus' own pass since
//              N45; until then found by their colour against the blue, R / B).
//   the sun    its disc at its true direction (0.53 degrees across; refracted altitude from astronomy-engine at the
//              bend's bluff), hidden where the range's depth stands in front of it, so it touches the skyline where the
//              island's range is.
//   the rays   crepuscular rays: the open sky's light marched back toward the sun's place on the screen (the
//              scattering of light by the air between the gaps in the range and the clouds), so beams fan up from
//              behind the ridge and through the cumulus as in his "Rays over the Grand Teton" (wyoming-20250811-003).
//
// WHEN. Only on the foot's path (the closing turn), only where the room is asked (?sunset=1; the recorder's --sunset),
// and only in the frame's own task, after the river camera has painted the frame (_wyoming-room.ts calls paint(rc)).
// Two passes over the river camera's canvas: a multiply (the land's key; the sky cleared) and an add (the sky, the
// sun, the rays, the glow); and before them the rays' mask at a quarter of the pixels each way.
//
// THE CLOUDS (N45; Jack, November 6: "the clouds could definitely use some work. They don't really look like clouds.
// They have a weird gray border around them... Some of the clouds are very strange"). They were found in the island's
// finished picture by their colour against the blue (R / B) and recoloured by their brightness. That key is what drew
// both faults: where a cloud's soft edge mixes with the blue, the key half-finds it and its brightness is the blue's,
// so the edge came out as the darkest shade, a grey-mauve ring round every cloud (on the Dell's closing frame, 16.6%
// of the edge pixels darker than both the sky and the cloud beside them by over 6 levels; the edge band 8.5 levels
// darker on average than a soft edge, 33.6 at the 95th percentile); and near the sun, where the island's afternoon sky
// grows pale and its low-sun clouds are bright-rimmed, the key and the "against the sun" recolouring left only lit
// outlines, the thin stringy shapes over the range. Nothing in the island's cumulus, the grade or the film's encode
// made them (the island's own frame under the same sun has neither). Now the pass reads the cumulus' own pass for the
// frame (cumulus.ts pass(): premultiplied light and cover, read-only): the cover is exact, so a cloud lies on the
// sundown sky as sky x (1 - cover) + its light (0.3% of the edge pixels darker than both sides; p95 under 2 levels),
// and its light, which the island makes as lit x the sun's share + shade x the sky's, is split back into the two shares
// (least squares on the two colours) and relit: the low sun's gold on what the island's sun lit (rolled off, so a lit
// rim stays gold rather than white; on the silhouette's side toward the sun, all round where the sun stands right
// behind a cloud), the evening sky's mauve on the shade (warmer toward the sun, cooler and dimmer away and overhead).
// The clouds keep the island's shapes, its drift and its shading; the rays keep 0.85 of themselves off a cloud (the
// air in front of it is far less than in front of the open sky). Where there is no cumulus pass (another sky), the old
// key.
//
// Switches: ?sunset=1 (on) ?sunAlt= ?sunAz= (degrees: override the instant's) ?sunRays=1 (strength) ?sunKey=1 (the
// land's warm key: 0 none) ?sunDebug=sky|mask|rays|cover|split ?sunClouds=gold (the default) | rose (a pinker light,
// the minutes after) | old (the colour key, as recorded on the morning of November 6)

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { RiverCamera } from './_wyoming-room-river-camera';

const RAD = Math.PI / 180;

/** The instant: 10 August 2025, 7:58 pm MDT, as the rail's day computes it (the sun on the Teton skyline). The sun's
 *  place from the bend's bluff (43.812 N, 110.585 W, 2,070 m; astronomy-engine 2.1.19, refracted): */
export const SUNSET = { utc: '2025-08-11T01:58:00Z', az: 286.2, alt: 5.3 };

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const COMMON = (ms: boolean): string => /* wgsl */ `
struct U {
  ivp: mat4x4f,
  vp: mat4x4f,
  sun: vec4f,       // toward the sun (world), w: its angular radius (rad)
  size: vec4f,      // canvas w, h; mask w, h
  opt: vec4f,       // reversed depth, rays strength, key strength, debug
  sunUV: vec4f,     // the sun's place on the screen (uv, y down), w: 1 if in front of the camera
  lit: vec4f,       // the cumulus' light colours (scene-linear): its sun's part and its sky's (cumulus.ts uLit, uShade)
  shade: vec4f,
  mode: vec4f,      // x: the clouds' light (0 the old colour key, 1 gold, 2 rose), y: 1 if the cumulus' pass is bound
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var colour: texture_2d<f32>;
@group(0) @binding(2) var sdepth: ${ms ? 'texture_depth_multisampled_2d' : 'texture_depth_2d'};
@group(0) @binding(3) var mask: texture_2d<f32>;
@group(0) @binding(4) var lin: sampler;
@group(0) @binding(5) var cloudT: texture_2d<f32>;
fn toLin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c: vec3f) -> vec3f { let x = clamp(c, vec3f(0.0), vec3f(1.0)); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
fn depthAt(p: vec2i) -> f32 { return textureLoad(sdepth, p, 0); }
fn isSky(d: f32) -> bool { return select(d >= 0.999999, d <= 0.000001, u.opt.x > 0.5); }
/** the world direction of the ray through pixel p (canvas px) */
fn rayDir(p: vec2f) -> vec3f {
  let ndc = vec2f(p.x / u.size.x * 2.0 - 1.0, 1.0 - p.y / u.size.y * 2.0);
  let zn = select(0.0, 1.0, u.opt.x > 0.5);
  let a = u.ivp * vec4f(ndc, zn, 1.0);
  let b = u.ivp * vec4f(ndc, mix(zn, 1.0 - zn, 0.5), 1.0);
  return normalize(b.xyz / b.w - a.xyz / a.w);
}
/** a world point's distance from the eye along pixel p (m), from the stored depth */
fn distAt(p: vec2f, d: f32) -> f32 {
  let ndc = vec2f(p.x / u.size.x * 2.0 - 1.0, 1.0 - p.y / u.size.y * 2.0);
  let zn = select(0.0, 1.0, u.opt.x > 0.5);
  let a = u.ivp * vec4f(ndc, zn, 1.0);
  let b = u.ivp * vec4f(ndc, d, 1.0);
  return length(b.xyz / b.w - a.xyz / a.w);
}
/** how much of an engine sky pixel is cloud (its colour against the measured blue: a cloud is grey or white) */
fn cloudOf(c: vec3f, e: f32) -> f32 { let lo = mix(0.62, 0.36, smoothstep(1.0, 7.0, e)); return smoothstep(lo, lo + 0.34, c.r / max(c.b, 0.02)); }
fn elev(dir: vec3f) -> f32 { return asin(clamp(dir.y, -1.0, 1.0)) / ${RAD}; }
/** the sundown sky (linear) along dir, at angle g (rad) from the sun */
fn skyAt(dir: vec3f, g: f32) -> vec3f {
  let e = asin(clamp(dir.y, -1.0, 1.0)) / ${RAD};   // degrees over the horizon
  // the band at the horizon, the gold over it, the ash above, the dusk blue overhead (display-linear, before the exposure)
  var c = mix(vec3f(0.98, 0.34, 0.08), vec3f(0.88, 0.43, 0.14), clamp(e / 3.0, 0.0, 1.0));
  c = mix(c, vec3f(0.50, 0.27, 0.19), clamp((e - 3.0) / 9.0, 0.0, 1.0));
  c = mix(c, vec3f(0.19, 0.17, 0.29), clamp((e - 12.0) / 16.0, 0.0, 1.0));
  c = mix(c, vec3f(0.07, 0.09, 0.22), clamp((e - 28.0) / 32.0, 0.0, 1.0));
  // away from the sun the low sky cools to rose and violet and dims
  let away = smoothstep(0.25, 1.4, g);
  c = mix(c, c * vec3f(0.72, 0.62, 0.86), away);
  c *= 1.0 - 0.5 * away;
  // the aureole round the sun (forward scattering by the haze)
  let halo = 1.3 * exp(-g / 0.02) + 0.24 * exp(-g / 0.1) + 0.07 * exp(-g / 0.4);
  c += vec3f(1.0, 0.66, 0.32) * halo;
  return c;
}
/** (N45, November 6) the cumulus' own pass at canvas pixel p: premultiplied light (scene-linear) and cover */
fn passAt(p: vec2f) -> vec4f { return textureSampleLevel(cloudT, lin, p / u.size.xy, 0.0); }
fn exact() -> bool { return u.mode.x > 0.5 && u.mode.y > 0.5; }
/** the cloud's light split into the sun's share and the sky's: the pass' light is lit x sun + shade x sky (cumulus.ts
 *  THE LIGHT), so the two shares are found by least squares on the two colours */
fn split(L: vec3f) -> vec2f {
  let A = u.lit.xyz; let B = u.shade.xyz;
  let aa = dot(A, A); let ab = dot(A, B); let bb = dot(B, B);
  let la = dot(L, A); let lb = dot(L, B);
  let det = max(aa * bb - ab * ab, 1e-10);
  return max(vec2f((la * bb - lb * ab) / det, (lb * aa - la * ab) / det), vec2f(0.0));
}
/** the cloud lit at sundown from its two shares: the low sun's colour on what the island's sun lit, the evening sky's
 *  on its shade (warmer toward the sun, where the aureole lights it, cooler and dimmer away and overhead) */
fn sundownCloud(st: vec2f, dir: vec3f, g: f32) -> vec3f {
  let rose = u.mode.x > 1.5;
  let sunC = select(vec3f(1.50, 0.72, 0.26), vec3f(1.50, 0.58, 0.36), rose);
  let far = select(vec3f(0.15, 0.135, 0.215), vec3f(0.17, 0.12, 0.22), rose);
  let near = select(vec3f(0.25, 0.165, 0.165), vec3f(0.27, 0.15, 0.185), rose);
  let k = exp(-g / 0.6);
  let up = mix(1.0, 0.72, smoothstep(10.0, 45.0, elev(dir)));
  // the sun's share rolls off (a lit rim stays the sun's gold instead of going white), the sky's share is given more
  // of its range (the island's: less toward the base and in the creases, ambBase 0.7 to ambTop 0.88)
  let sunK = 1.2 * (1.0 - exp(-st.x * 1.2));
  let skyK = pow(st.y / 0.88, 1.8);
  return sunC * sunK + mix(far, near, k) * skyK * up;
}
`;

const MASK_FRAG = (ms: boolean): string => COMMON(ms) + /* wgsl */ `
@fragment fn f(@builtin(position) q: vec4f) -> @location(0) vec4f {
  // one mask texel: the share of its block of canvas pixels that is open sky, the cloud's shade counted against it
  let sx = u.size.x / u.size.z; let sy = u.size.y / u.size.w;
  var open = 0.0;
  for (var j = 0; j < 2; j++) { for (var i = 0; i < 2; i++) {
    let p = vec2i(i32((q.x - 0.5 + (f32(i) + 0.5) * 0.5) * sx), i32((q.y - 0.5 + (f32(j) + 0.5) * 0.5) * sy));
    let d = depthAt(p);
    if (isSky(d)) {
      let c = toLin(textureLoad(colour, p, 0).rgb);
      let cover = select(cloudOf(c, elev(rayDir(vec2f(p) + 0.5))), clamp(passAt(vec2f(p) + 0.5).a, 0.0, 1.0), exact());
      open += 1.0 - 0.92 * cover;
    }
  } }
  return vec4f(open / 4.0, 0.0, 0.0, 1.0);
}`;

const KEY_FRAG = (ms: boolean): string => COMMON(ms) + /* wgsl */ `
@fragment fn f(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let p = vec2i(q.xy);
  let d = depthAt(p);
  if (isSky(d) || u.opt.w > 0.5) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  // the land's key: the island's white sun given the low sun's colour, the shade a little cooler
  let k = u.opt.z;
  let dist = distAt(q.xy, d);
  let near = vec3f(1.24, 0.87, 0.55);
  let far = vec3f(0.40, 0.38, 0.54);
  let warm = mix(vec3f(1.0), mix(near, far, smoothstep(1500.0, 9000.0, dist)), k);
  return vec4f(warm, 1.0);
}`;

const ADD_FRAG = (ms: boolean): string => COMMON(ms) + /* wgsl */ `
@fragment fn f(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let p = vec2i(q.xy);
  let d = depthAt(p);
  let dir = rayDir(q.xy);
  let S = normalize(u.sun.xyz);
  let g = acos(clamp(dot(dir, S), -1.0, 1.0));
  var add = vec3f(0.0);
  // the rays: the open sky's mask marched toward the sun's place (screen space), each step fainter
  var rays = 0.0;
  if (u.sunUV.w > 0.5) {
    let uv = q.xy / u.size.xy;
    let to = u.sunUV.xy - uv;
    let N = 72;
    let step = to / f32(N) * 0.92;
    var w = 1.0; var at = uv;
    // a jitter by the pixel, so the steps do not band
    let jit = fract(sin(dot(q.xy, vec2f(12.9898, 78.233))) * 43758.5453);
    at += step * jit;
    for (var i = 0; i < N; i++) {
      rays += textureSampleLevel(mask, lin, at, 0.0).r * w;
      w *= 0.978;
      at += step;
    }
    rays = rays / f32(N);
    // stronger toward the sun, and only where the screen's sun is near
    let near = exp(-length(to * vec2f(u.size.x / u.size.y, 1.0)) / 0.8);
    rays *= near;
  }
  let raysC = vec3f(1.0, 0.64, 0.32) * pow(rays, 1.4) * 3.2 * u.opt.y;
  if (u.opt.w == 1.0) { return vec4f(vec3f(textureLoad(mask, p / 4, 0).r), 1.0); }
  if (u.opt.w == 2.0) { return vec4f(toSrgb(raysC), 1.0); }
  if ((u.opt.w == 4.0 || u.opt.w == 5.0) && !isSky(d)) { return vec4f(1.0, 0.0, 1.0, 1.0); }
  if (isSky(d)) {
    let e = toLin(textureLoad(colour, p, 0).rgb);
    var cl = cloudOf(e, elev(dir));
    var sky = skyAt(dir, g);
    // (N45) the cumulus' own pass: its cover exact (no outline where a colour key half-found an edge) and its light
    // split into the sun's share and the sky's, relit
    let cp = passAt(q.xy);
    if (exact()) {
      let a = clamp(cp.a, 0.0, 1.0);
      var st = split(cp.rgb / max(cp.a, 1e-4));
      // the sun's share on the silhouette's side toward the sun: the island's light, worked out once a pixel, lights
      // a cloud's whole rim when the sun is this low; the rim away from the sun is kept in the shade (the cover's
      // slope on the screen is the silhouette's outward side), all of it where the sun stands right behind the cloud
      let o = 5.0 * u.size.y / 1080.0;
      let gr = vec2f(passAt(q.xy + vec2f(o, 0.0)).a - passAt(q.xy - vec2f(o, 0.0)).a, passAt(q.xy + vec2f(0.0, o)).a - passAt(q.xy - vec2f(0.0, o)).a);
      let gl = length(gr);
      let toSun = u.sunUV.xy * u.size.xy - q.xy;
      let face = select(1.0, dot(-gr / max(gl, 1e-5), toSun / max(length(toSun), 1e-3)), gl > 1e-4 && u.sunUV.w > 0.5);
      let keep = mix(1.0, mix(0.15 + 0.85 * smoothstep(-0.5, 0.6, face), 1.0, exp(-g / 0.12)), clamp(gl * 2.0, 0.0, 1.0));
      st.x *= keep;
      if (u.opt.w == 4.0) { return vec4f(vec3f(a), 1.0); }
      if (u.opt.w == 5.0) { return vec4f(toSrgb(vec3f(st.x * 0.5, st.y * 0.5, 0.0) * a), 1.0); }
      cl = a;
      sky = sky * (1.0 - a) + sundownCloud(st, dir, g) * a;
    } else {
    // the cumulus lit from the low sun: its own shading kept, from mauve in its shade to the sun's colour on its faces,
    // a silhouette with a bright rim as it stands against the sun
    let s = clamp((dot(e, vec3f(0.3, 0.5, 0.2)) - 0.18) / 0.62, 0.0, 1.0);
    let base = skyAt(vec3f(dir.x, max(dir.y, 0.0) * 0.4, dir.z), g + 0.25);
    var cloud = mix(vec3f(0.17, 0.11, 0.18), vec3f(0.98, 0.42, 0.26), s) * (0.35 + 0.65 * clamp(base.r, 0.0, 1.0));
    // against the sun a cloud is a darker shape, its thin edge lit
    let against = exp(-g / 0.3);
    cloud = mix(cloud, vec3f(0.14, 0.09, 0.11) + vec3f(1.0, 0.66, 0.34) * smoothstep(0.85, 0.3, cl) * 0.9, against * 0.75);
    sky = mix(sky, cloud, cl);
    }
    // the sun's disc (limb darkened), where the sky is open; the cloud dims it
    let r = g / u.sun.w;
    if (r < 1.0) { let limb = 0.45 + 0.55 * sqrt(1.0 - r * r); sky += vec3f(1.0, 0.84, 0.58) * 20.0 * limb * (1.0 - 0.95 * cl); }
    // the rays are the air's light between the eye and the sky; in front of a cloud there is far less of that air than in
    // front of the open sky (the old key: 0.6 of them kept off the cloud; with the exact cover 0.85)
    add = sky + raysC * (1.0 - select(0.6, 0.85, exact()) * cl);
  } else {
    // the air between the eye and the land, lit toward the sun: by distance, strongest in the sun's direction
    let dist = distAt(q.xy, d);
    let air = 1.0 - exp(-dist / 26000.0);
    let low = skyAt(normalize(vec3f(dir.x, 0.01, dir.z)), g);
    add = low * air * mix(0.1, 0.3, exp(-g / 0.4)) + raysC;
  }
  if (u.opt.w == 3.0) { return vec4f(toSrgb(add), 1.0); }
  // a gentle shoulder, so the aureole and the disc roll off instead of clipping flat; out as the canvas' own values
  // (sRGB), laid as a screen over the keyed land (the sky is cleared by the key, so there it is the sky itself)
  let out = vec3f(1.0) - exp(-add * 1.1);
  return vec4f(toSrgb(out), 1.0);
}`;

export interface Sunset {
  /** after the river camera has painted this frame (the same task): the sundown laid over its canvas */
  paint: (rc: RiverCamera) => void;
  stat: { frames: number; ms: number; sunUV: number[] };
}

/** (N45) where the island's cumulus pass is: the engine's renderer (its backend holds the pass' GPU texture) and the
 *  island's clouds (bend.ts __wyoming.clouds(): the cumulus, with pass()) */
export interface SunsetSource { renderer: any; clouds: () => any }

/** `sun`: toward the sun in the island's world frame (x north, y up, z east) */
export function mountSunset(dev: any, format: string, q: URLSearchParams, src?: SunsetSource): Sunset {
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const az = num('sunAz', SUNSET.az) * RAD, alt = num('sunAlt', SUNSET.alt) * RAD;
  const sun = [Math.cos(alt) * Math.cos(az), Math.sin(alt), Math.cos(alt) * Math.sin(az)];
  const debug = ({ mask: 1, rays: 2, sky: 3, cover: 4, split: 5 } as Record<string, number>)[q.get('sunDebug') ?? ''] ?? 0;
  // (N45) the clouds' light: ?sunClouds=gold (the default) | rose | old (the colour key of November 6's morning)
  const mode = ({ old: 0, gold: 1, rose: 2 } as Record<string, number>)[q.get('sunClouds') ?? ''] ?? 1;
  const TU = (globalThis as any).GPUTextureUsage;
  const vert = dev.createShaderModule({ code: VERT });
  const pipes: Record<string, any> = {};
  const pipe = (name: string, ms: boolean, frag: string, fmt: string, blend?: any): any =>
    (pipes[`${name}${ms ? 'm' : ''}`] ??= dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: dev.createShaderModule({ code: frag }), entryPoint: 'f', targets: [{ format: fmt, ...(blend ? { blend } : {}) }] }, primitive: { topology: 'triangle-list' } }));
  const ubuf = dev.createBuffer({ size: 4 * (16 + 16 + 7 * 4), usage: (globalThis as any).GPUBufferUsage.UNIFORM | (globalThis as any).GPUBufferUsage.COPY_DST });
  const samp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  let maskT: any = null, mw = 0, mh = 0;
  // the cumulus' pass where there is none (another sky, or the pass not yet drawn): a clear texel, and the colour key
  const none = dev.createTexture({ size: [1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  const cloudPass = (): { tex: any; lit: number[]; shade: number[] } | null => {
    if (!src || mode === 0) return null;
    const c = src.clouds?.();
    const P = c && c.kind === 'cumulus' && typeof c.pass === 'function' ? c.pass() : null;
    const g = P ? src.renderer?.backend?.get?.(P.texture)?.texture : null;
    return g ? { tex: g, lit: P.lit, shade: P.shade } : null;
  };
  const stat = { frames: 0, ms: 0, sunUV: [0, 0, 0], exact: 0 };
  const u = new Float32Array(16 + 16 + 28);
  return {
    stat,
    paint: (rc: RiverCamera): void => {
      const a0 = performance.now();
      const L = rc.last();
      if (!L || !rc.canvas) return;
      const { colour, depth, ivp, vp, w, h, reversed } = L;
      const ms = (depth.sampleCount ?? 1) > 1;
      if (!maskT || mw !== Math.ceil(w / 4) || mh !== Math.ceil(h / 4)) {
        maskT?.destroy();
        mw = Math.ceil(w / 4); mh = Math.ceil(h / 4);
        maskT = dev.createTexture({ size: [mw, mh], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
      }
      // the sun on the screen: its direction through the view-projection (w = 0: a point at infinity)
      const e = vp;
      const cx = e[0] * sun[0] + e[4] * sun[1] + e[8] * sun[2], cy = e[1] * sun[0] + e[5] * sun[1] + e[9] * sun[2], cw = e[3] * sun[0] + e[7] * sun[1] + e[11] * sun[2];
      const front = cw > 1e-6 ? 1 : 0;
      const sx = front ? (cx / cw) * 0.5 + 0.5 : 0.5, sy = front ? 0.5 - (cy / cw) * 0.5 : 0.5;
      stat.sunUV = [sx, sy, front];
      u.set(ivp, 0); u.set(vp, 16);
      u.set([sun[0], sun[1], sun[2], 0.2666 * RAD], 32);
      u.set([w, h, mw, mh], 36);
      u.set([reversed ? 1 : 0, num('sunRays', 1), num('sunKey', 1), debug], 40);
      u.set([sx, sy, 0, front], 44);
      const cp = cloudPass();
      u.set([...(cp?.lit ?? [1, 1, 1]), 0], 48); u.set([...(cp?.shade ?? [0, 0, 1]), 0], 52); u.set([mode, cp ? 1 : 0, 0, 0], 56);
      if (cp) stat.exact++;
      dev.queue.writeBuffer(ubuf, 0, u);
      const target = (rc.canvas.getContext('webgpu') as any).getCurrentTexture().createView();
      const dview = depth.createView({ aspect: 'depth-only' });
      const bind = (p: any, m: any): any => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: colour.createView() }, { binding: 2, resource: dview },
        { binding: 3, resource: m.createView() }, { binding: 4, resource: samp }, { binding: 5, resource: (cp ? cp.tex : none).createView() },
      ].filter((x) => p === pMask ? x.binding !== 3 : p === pKey ? x.binding === 0 || x.binding === 2 : true) });
      const pMask = pipe('mask', ms, MASK_FRAG(ms), 'rgba8unorm');
      const pKey = pipe('key', ms, KEY_FRAG(ms), format, { color: { srcFactor: 'dst', dstFactor: 'zero', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } });
      const pAdd = pipe('add', ms, ADD_FRAG(ms), format, { color: { srcFactor: 'one-minus-dst', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } });
      const enc = dev.createCommandEncoder();
      let pass = enc.beginRenderPass({ colorAttachments: [{ view: maskT.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      pass.setPipeline(pMask); pass.setBindGroup(0, bind(pMask, maskT)); pass.draw(3); pass.end();
      pass = enc.beginRenderPass({ colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }] });
      pass.setPipeline(pKey); pass.setBindGroup(0, bind(pKey, maskT)); pass.draw(3);
      pass.setPipeline(pAdd); pass.setBindGroup(0, bind(pAdd, maskT)); pass.draw(3);
      pass.end();
      dev.queue.submit([enc.finish()]);
      stat.frames++; stat.ms += performance.now() - a0;
    },
  };
}
