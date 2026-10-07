// The sage flat: the Wyoming room's first ground (October 6, 2026; IMMERSION-2026-10-06.md, option A, with Jack's ruling
// that the room's environment is real material, not the pen, because it felt real, as if standing in the place).
// Second round, after the direction thread's gate the same night: not a textured page but a place. One picture for the
// whole window, rail included, held still while the page scrolls over it (as Abisko's sky is): the view from horseback
// at the ranch across the sagebrush flat to the Tetons, from the top of the room to where the water part begins.
//
// - The sky and the range: lab/_wyoming-range.ts in its ground mode, the western horizon from the ranch gate from the
//   USGS 3DEP elevation model, lit by the sun at the hour of the photograph the rail names, its cloud the hour's in
//   the modelled record, hazed by distance; the horizon HORIZON of the way down the window. Its instant runs on at
//   DRIFT times real time from each photograph's hour (the cloud drifts, the light keeps its hour), and a change of
//   hour is the range's own cross-fade of about a second (never on scroll).
// - The flat (this module's canvas, over the range's soft floor): Jack's own photograph of the flat, DSC_8317 (the
//   flat under the lone tree, 9 August; the camera's JPEG), from just under its treeline to its foot, laid under the
//   horizon as it is: it is already a view across the sage from the saddle, in its own perspective, so the brush is
//   largest at the window's foot and recedes to the cottonwoods under the range (cut by pipeline/wyoming_sage.py,
//   served from /photos/_lab/wyoming/; mirrored beyond its sides on a very wide window). Where the page clears it
//   (round the photographs, under the drawn strip, in the pointer's parting) the brush thins by its height to the bare
//   earth of the trail in DSC_8047, laid in patches at the ground's own scale. The far flat goes into the range's air.
// - On its own clock, on the record: the wind of the photograph's hour (ERA5 at the gate, the page's data-wy-hours),
//   eased to a new hour over a few seconds. Gusts sweep across the flat downwind in perspective, the brush's tops lean
//   (the photograph's own pixels, displaced by the brush's height) and silver, a flutter never stops, dust lifts off
//   the bare earth in the gusts, and the hour's low and mid cloud sends its shadows across the flat.
// - The photographs scroll over it. Round a photograph the brush thins to quiet bare earth (the gutters); under the
//   drawn range strip and its sentence the flat thins and the rendered range goes into its haze, so the pen and the
//   range never draw over each other.
// - The pointer: the brush leans away from it as it passes (the photograph's own stems pushed aside, the tallest
//   furthest) and springs back, a little past upright, in about a second and a half. A lean only: a gap of bare earth
//   cannot be shown in a photograph convincingly, so none is. Nothing on a photograph or a control; no click.
// - The hand-off: as the water part comes up the window the whole view fades to the room's own field (_ground-field.ts),
//   a function of the scroll position (as the field and the dusk are); the turn to water is the next study.
// - Over the opener and the drawn strip the horizon stands below the window (sky alone, so the pen range and the
//   rendered one never meet); once the ride begins the land comes up into the window over a few seconds, on the
//   scene's own clock (HORIZON_SKY, TILT_S).
// - Cost: the range (one canvas, at most its own MAX_PIXELS) and this canvas at the window's size, drawn only below the
//   horizon in the open ground. Governor tiers: device px, 1.5, 1, 30 fps, a still frame. Phones (under 960 px) and
//   reduced motion: the still frame.
// ?flat=first shows the flat from the first screen. Debug: ?sage=off | still; ?saget=<s> pins the clock; ?sagedebug=1 the density, 2 the height, 3 no wind; ?tier=0..4;
// the range's own (?t=2025-08-10T14:00 holds its instant). window.__sage: state(), wake(x0, y0, x1, y1) (window px).
import { governor } from '../../../components/room/governor';
import { createRange, type Range } from '../../lab/_wyoming-range';

export interface SageHour {
  /** the hour's local time, "2025-08-09T14" */
  hour: string;
  /** the direction the wind blows from, degrees */
  from: number;
  kph: number;
  low: number;
  mid: number;
  high: number;
}

const ASSETS = '/photos/_lab/wyoming/';
/** the horizon, as a share of the window's height from its top; over the opener and the drawn range it stands below
 *  the window (sky alone behind them, so the pen and the rendered range never meet), and the land comes up into the
 *  window when the ride begins: a tilt on the scene's own clock over TILT_S seconds, never on scroll */
const HORIZON = 0.64;
const HORIZON_SKY = 1.45;
const TILT_S = 3.2;
/** the view's middle bearing and width (degrees) */
const VIEW = { yaw: 268.5, hfov: 46 };
/** the range's air and light (lab/_wyoming-range.ts `air`) */
const AIR = { density: 0.6, grey: 0.2, ambient: 0.7, sun: 1.15 };
/** the instant runs on at this many times real time */
const DRIFT = 40;
/** the eye above the flat, metres (in the saddle) */
const EYE_M = 2.4;
/** the plates' texels per metre of ground (a sagebrush a metre across is about 60 texels of the hillside in the plate) */
const TEX_PER_M = 60;
/** texels per plate unit (the hex cells are sized in plate units) */
const K_SAGE = 1.7;
const K_EARTH = 2.0;
const CELL_SAGE = 160;
const CELL_EARTH = 100;
/** the share of the 10 m wind at the brush's height */
const CANOPY = 0.55;
/** how far a full gust leans the brush's tops at the window's foot (CSS px) and the pointer's push */
const LEAN = 6.0;
const PUSH = 15;
/** round a photograph: the brush gone within, whole beyond (CSS px from its edge) */
const PHOTO_CLEAR = [2, 170] as const;
/** under the strip and its sentence: gone within, whole beyond, the brush's floor there, how far the ground pales */
const STRIP_CLEAR = [0, 200, 0.12, 0.55] as const;
/** the hand-off: the view fades as the water part's top goes from FADE_FROM to FADE_TO of the window's height */
const FADE_FROM = 0.95;
const FADE_TO = 0.2;
const MAX_PH = 24;
const MAX_CALM = 4;
const WAKE_S = 1.6;
const TRAIL_N = 48;
const TRAIL_DT = 0.03;
/** easing to a new hour's wind (s) */
const EASE_S = 3.5;
/** how long the rail must name a photograph before the scene goes to its hour (ms) */
const SETTLE_MS = 450;
const T0 = 40;
const TIERS = [
  { scale: 2, fps: 0, still: false },
  { scale: 1.5, fps: 0, still: false },
  { scale: 1, fps: 0, still: false },
  { scale: 1, fps: 30, still: false },
  { scale: 1, fps: 0, still: true },
];

const VS = `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform sampler2D uFlat, uEarth;
uniform vec2 uFlatSize, uEarthSize;
uniform vec4 uEarthR[3];
uniform vec2 uRes;
uniform float uScale;
uniform vec4 uView;          // the horizon (CSS px from the top), the land's top, px per degree across, px per degree up
uniform float uCx;           // the view's middle, CSS px
uniform float uT;            // the ground's clock, s
uniform float uPlay;         // the pointer's clock, s
uniform vec4 uWind;          // downwind on the ground (x right, z away), the gusts' speed (m/s), strength 0..1
uniform vec3 uCloud;         // the shadowed share of the ground, its darkness, its speed (m/s)
uniform vec4 uPh[${MAX_PH}];
uniform int uNPh;
uniform vec4 uCalm[${MAX_CALM}];
uniform vec4 uCalmR[${MAX_CALM}];
uniform int uNCalm;
uniform vec4 uTrail[${TRAIL_N}];
uniform int uNTrail;
uniform vec4 uTrailBox;
uniform float uFull;
uniform vec3 uAir;           // the valley's haze at the trees' feet (the range's air, a little greener)
uniform float uDebug;
out vec4 o;

const float EYE = ${EYE_M.toFixed(2)};
const float PI = 3.14159265;

float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1, 0)), c = hash12(i + vec2(0, 1)), d = hash12(i + vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p){ return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.15 * vnoise(p * 4.1 + 3.7); }
float sdBox(vec2 p, vec4 r){ vec2 c = 0.5 * (r.xy + r.zw), h = 0.5 * (r.zw - r.xy); vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }

// the ground under a point of the window: (x across, z away) in metres, and the plate's coordinates there (plate
// units; a row keeps the photograph's own shape at its own scale)
void ground(vec2 s, out vec2 w, out vec2 pp){
  float dy = max(s.y - uView.x, 0.05);
  float av = radians(dy / uView.w);
  float z = EYE / tan(av);
  float ah = radians((s.x - uCx) / uView.z);
  w = vec2(z * tan(ah), z);
  pp = vec2(w.x, EYE * (uView.w / uView.z) * log(dy)) * (${TEX_PER_M.toFixed(1)} / ${K_SAGE.toFixed(2)});
}

// The plate laid on the flat: rows of patches, each row at the scale of the ground at its middle (log-spaced toward
// the horizon), each patch upright (stems stand up as in the photograph; nothing leans toward the horizon) and taken
// from its own place in the plate, four patches blended at every point (two along the row, two rows), where the
// plate is highest. unit: the plate's units per the brush plate's (the earth's are finer).
float plateA(float unit){ return EYE * (uView.w / uView.z) * ${TEX_PER_M.toFixed(1)} / ${K_SAGE.toFixed(2)} * unit; }
vec4 hexPlate(sampler2D tex, vec2 size, vec2 s, float unit, float k, float cell, int nr, vec4 r0, vec4 r1, vec4 r2, float salt, float blur, out float hgt){
  float A = plateA(unit);
  float bandH = cell * 0.55;
  float dy = max(s.y - uView.x, 0.5);
  float fj = A * log(dy) / bandH - 0.5;
  float j0 = floor(fj), fy = fj - j0;
  vec2 dsx = dFdx(s), dsy = dFdy(s);
  vec2 m = vec2(cell * k, A * (exp(bandH / A) - 1.0) * k) + 6.0;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int b = 0; b < 2; b++){
    float jj = j0 + float(b);
    float wy = b == 0 ? 1.0 - fy : fy;
    float dyc = exp((jj + 0.5) * bandH / A);
    float rc = A / dyc;                                 // plate units per window px in this row
    float shift = hash12(vec2(jj, salt + 3.0));
    float fi = (s.x - uCx) * rc / cell - 0.5 - shift;
    float i0 = floor(fi), fx = fi - i0;
    for (int a = 0; a < 2; a++){
      float ii = i0 + float(a);
      float wx = a == 0 ? 1.0 - fx : fx;
      vec2 id = vec2(ii, jj);
      vec2 cs = vec2(uCx + (ii + 0.5 + shift) * cell / rc, uView.x + dyc);
      vec2 hv = hash22(id + salt);
      float pick = hash12(id * 1.31 + salt + 17.0);
      vec4 r = r0;
      if (nr > 1 && pick > 0.55) r = r1;
      if (nr > 2 && pick > 0.8) r = r2;
      vec2 rp = clamp(mix(r.xy + m, r.zw - m, hv), r.xy + 4.0, r.zw - 4.0);
      vec2 dp = (s - cs) * rc * k;
      vec2 ga = dsx * rc * k * blur / size, gb = dsy * rc * k * blur / size;
      if (salt > 5.0){
        float an = hash12(id * 0.77 + 5.0) * 6.2831853;
        mat2 R = mat2(cos(an), sin(an), -sin(an), cos(an));
        dp = R * dp; ga = R * ga; gb = R * gb;
      }
      vec2 tc = clamp(rp + dp, r.xy + 1.0, r.zw - 1.0);
      vec4 smp = textureGrad(tex, tc / size, ga, gb);
      float wi = pow(wx * wy, 3.0) * (0.15 + smp.a * smp.a * 1.6);
      acc += smp * wi;
      wsum += wi;
    }
  }
  acc /= max(wsum, 1e-5);
  hgt = acc.a;
  return acc;
}

// the flat: his photograph of it laid under the horizon as it is (its far edge at the land's top, its foot at the
// window's foot), at the same scale across; mirrored beyond its sides on a wide window
vec4 flatAt(vec2 s, float blur){
  float H = uRes.y / uScale;
  float kf = uFlatSize.y / max(H - uView.y, 1.0);              // plate px per window px
  vec2 tc = vec2(uFlatSize.x * 0.5 + (s.x - uCx) * kf, (s.y - uView.y) * kf);
  float px = mod(tc.x, 2.0 * uFlatSize.x);
  tc.x = px < uFlatSize.x ? px : 2.0 * uFlatSize.x - px;
  tc.y = clamp(tc.y, 0.5, uFlatSize.y - 0.5);
  return textureGrad(uFlat, tc / uFlatSize, vec2(kf * blur / uFlatSize.x, 0.0) * dFdx(s.x), vec2(0.0, kf * blur / uFlatSize.y) * dFdy(s.y));
}
vec4 flatAt(vec2 s){ return flatAt(s, 1.0); }

void main(){
  vec2 s = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;   // CSS px in the window
  if (s.y < uView.y){ o = vec4(0.0); return; }
  float dPh = 1e5;
  for (int i = 0; i < ${MAX_PH}; i++){
    if (i >= uNPh) break;
    dPh = min(dPh, sdBox(s, uPh[i]));
  }
  if (dPh < 0.0){ o = vec4(0.0); return; }

  vec2 w, pp;
  ground(s, w, pp);
  float z = w.y;
  // how big the ground is here against the window's foot (the lean, the push and the parting scale with it)
  float near = clamp((s.y - uView.x) / max(uRes.y / uScale - uView.x, 1.0), 0.0, 1.0);

  // ---- where the brush stands (on the ground: patches of open ground, the trail; and round the page's things)
  float Q = 0.0;
  // (the flat is his photograph of it, as it grew: the brush stands everywhere but where the page clears it)
  float D = 1.0;
  // round a photograph the brush opens out: a ramp with no line in it, broken at the scale of the bushes, so a bush
  // here and there stands nearer the edge than its neighbours
  D *= smoothstep(${PHOTO_CLEAR[0].toFixed(1)}, ${PHOTO_CLEAR[1].toFixed(1)}, dPh + 90.0 * (vnoise(s / 60.0 + 1.3) - 0.5) + 40.0 * (vnoise(s / 23.0 + 7.1) - 0.5));
  for (int i = 0; i < ${MAX_CALM}; i++){
    if (i >= uNCalm) break;
    float dc = sdBox(s, uCalm[i]) + 40.0 * (vnoise(s / 80.0 + float(i)) - 0.5);
    float k = smoothstep(uCalmR[i].x, uCalmR[i].y, dc);
    D *= mix(uCalmR[i].z, 1.0, k);
    Q = max(Q, uCalmR[i].w * (1.0 - k));
  }

  // ---- the wind, on the ground
  vec2 d = uWind.xy;
  vec2 nr = vec2(-d.y, d.x);
  float c = uWind.z, t = uT;
  vec2 bf = vec2(dot(w, d), dot(w, nr));
  float g1 = vnoise(vec2((bf.x - c * t) / 6.0, bf.y / 9.0));
  float g2 = vnoise(vec2((bf.x - 0.82 * c * t) / 3.8 + 3.1, bf.y / 5.5 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c * t) / 24.0 + 5.3, bf.y / 50.0 + 2.2));
  float G = smoothstep(0.42, 0.86, 0.55 * g1 + 0.45 * g2) * (0.25 + 0.75 * smoothstep(0.3, 0.72, env)) * uWind.w;
  // (far off the gusts are too fine to see: their envelope alone, so nothing aliases into lines)
  G = mix(G, (0.25 + 0.75 * smoothstep(0.3, 0.72, env)) * 0.35 * uWind.w, smoothstep(60.0, 160.0, z));
  if (uDebug == 3.0) G = 0.0;
  vec2 fl = vec2(vnoise(s / 7.0 + vec2(t * 2.1, -t * 1.3)), vnoise(s / 7.0 + vec2(5.2 - t * 1.7, 1.9 + t * 2.3))) - 0.5;
  // downwind as it lies on the window: across, and away (up the window, foreshortened)
  vec2 dS = normalize(vec2(d.x, -d.y * 0.35) + 1e-4);

  // ---- the pointer's wake (window px)
  vec2 Lw = vec2(0.0);
  float gap = 0.0; // (kept for the wake's shape; nothing is darkened by it)
  if (uNTrail > 1 && s.x > uTrailBox.x && s.x < uTrailBox.z && s.y > uTrailBox.y && s.y < uTrailBox.w){
    float wid = (12.0 + 10.0 * near) * (1.0 + 0.4 * vnoise(s / 120.0 + 0.3));
    for (int i = 1; i < ${TRAIL_N}; i++){
      if (i >= uNTrail) break;
      vec4 A = uTrail[i - 1], B = uTrail[i];
      if (A.w != B.w) continue;
      vec2 ab = B.xy - A.xy;
      float kk = clamp(dot(s - A.xy, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
      vec2 dv = s - (A.xy + ab * kk);
      float dist = length(dv);
      if (dist > 90.0) continue;
      float age = uPlay - mix(A.z, B.z, kk);
      if (age < 0.0 || age > ${WAKE_S.toFixed(2)}) continue;
      float sp = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.35, 1.0, age))
               - 0.15 * smoothstep(0.7, 1.0, age) * (1.0 - smoothstep(1.1, ${WAKE_S.toFixed(2)}, age));
      float u = dist / wid;
      float push = u * exp(0.5 - 0.5 * u * u) * (1.0 - smoothstep(70.0, 90.0, dist));
      Lw += dv / max(dist, 0.5) * sp * push;
      gap = max(gap, max(sp, 0.0) * exp(-u * u * 0.9));
    }
    float lw = length(Lw);
    if (lw > 1.0) Lw /= lw;
  }

  // ---- the brush: its tops lean, sampled where the leaning brush now stands (the lean in window px, as big as the
  // ground is there)
  float scale = 0.15 + 0.85 * near;
  vec2 L = (dS * (G * ${LEAN.toFixed(2)}) + fl * (0.55 + 0.9 * G)) * scale + Lw * ${PUSH.toFixed(1)} * (0.4 + 0.6 * near);
  float h0 = 0.6;
  if (uFull > 0.5) h0 = flatAt(s - L * 0.6).a;
  vec4 sg = flatAt(s - L * h0);
  float h = sg.a;

  // thinning goes bush by bush: whole bushes drop out where the brush is sparse (their presence is the brush's height
  // seen at the size of a bush, so a bush is kept or lost as a whole, its edge its own soft outline), the survivors
  // stand lower and paler at the open ground's edge, and the earth between them is lit
  float th = 1.0 - D;
  float bush = mix(flatAt(s - L * h0, 5.0).a, h, 0.5) + 0.2 * (vnoise(s / 41.0 + 3.7) - 0.5);
  float m = smoothstep(th - 0.14, th + 0.14, bush);
  m *= mix(smoothstep(0.08, 0.42, h), 1.0, smoothstep(0.45, 0.9, D));
  m = max(m, smoothstep(0.86, 0.99, D));
  vec3 brush = mix(sg.rgb, vec3(0.84, 0.86, 0.81), clamp(G * (0.15 + 0.45 * h), 0.0, 0.35));
  brush *= 1.0 + 0.08 * G;
  // the bare earth, where the brush has thinned (round the photographs, under the strip, in the parting)
  // (sampled everywhere: the derivatives behind its filtering are not defined inside a branch that differs pixel to
  // pixel)
  // (one lookup, mirrored across the window at the plate's own grain: it shows only in the gutters and margins)
  vec2 et = s * ${K_EARTH.toFixed(2)} * 0.9;
  vec2 em = mod(et, 2.0 * uEarthSize);
  em = mix(em, 2.0 * uEarthSize - em, step(uEarthSize, em));
  vec3 earth = textureGrad(uEarth, em / uEarthSize, dFdx(et) / uEarthSize, dFdy(et) / uEarthSize).rgb;
  // each surviving bush's shade at its foot, on the earth beside it
  earth *= 1.0 - 0.2 * smoothstep(th - 0.22, th + 0.02, bush) * (1.0 - m) * (1.0 - D * D);
  brush = mix(brush, brush * 1.05 + 0.03, (1.0 - D) * 0.5);
  // the earth in the flat's own light: the trail's grain over the colour of the ground between the bushes here
  vec3 ground = flatAt(s, 48.0).rgb;
  earth = mix(earth, earth * (ground / max(dot(ground, vec3(0.333)), 0.05)) * 0.62, 0.55);
  vec3 col = mix(earth, brush, m);
  // dust off the trail and the bare earth in the gusts, streaming downwind
  float st = vnoise(vec2((bf.x - 1.25 * c * t) / 0.9, bf.y / 0.14));
  float dust = (1.0 - m) * smoothstep(0.5, 0.95, G) * smoothstep(0.35, 0.8, st) * 0.2 * (1.0 - smoothstep(25.0, 60.0, z));
  col = mix(col, vec3(0.88, 0.83, 0.74), dust);
  // the hour's cloud shadows crossing the flat
  if (uCloud.x > 0.01){
    vec2 cp = (w - vec2(d.x, d.y) * uCloud.z * t) / 190.0;
    float cf = fbm(cp + vec2(1.7, 4.2)) * 0.8 + 0.2 * vnoise(cp * 3.7);
    float sh = 1.0 - smoothstep(uCloud.x - 0.12, uCloud.x + 0.12, cf + (1.0 - uCloud.x) * 0.05);
    col *= 1.0 - uCloud.y * sh;
  }
  // the air: far ground goes into the range's haze
  // the air: the flat's far edge goes into the valley's haze in front of the cottonwoods (distance, not a band)
  float far = 1.0 - smoothstep(0.0, 90.0, s.y - uView.y);
  col = mix(col, uAir, 0.55 * far * far + 0.12 * far);
  // under the strip and its words the ground pales
  col = mix(col, vec3(0.86, 0.84, 0.79), Q);
  if (uDebug == 1.0) col = vec3(D);
  if (uDebug == 2.0) col = vec3(h);
  // out of the range's own floor at the far edge
  float a = smoothstep(uView.y - 2.0, uView.y + 18.0, s.y);
  o = vec4(col * a, a);
}`;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function mountSage(o: { room: HTMLElement; hours: Record<string, SageHour>; times: Record<string, number>; endSel: string }): void {
  const qs = new URLSearchParams(location.search);
  const qv = qs.get('sage') ?? '';
  if (qv === 'off') return;
  const pinT = qs.get('saget') != null ? parseFloat(qs.get('saget')!) : null;
  const debug = parseFloat(qs.get('sagedebug') || '0');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const room = o.room;

  // one host, fixed to the window behind the rail and the column: the range's canvas, and the flat's over it
  const host = document.createElement('div');
  host.className = 'wy-sage';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;opacity:0;transition:opacity 900ms ease;contain:strict';
  const rangeCanvas = document.createElement('canvas');
  rangeCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.width = canvas.height = 1;
  host.append(rangeCanvas, canvas);
  const field = room.querySelector('.wy-field');
  if (field) field.after(host);
  else (room.querySelector('.room-rise') ?? room.firstElementChild)?.after(host);

  const glx = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!glx) {
    host.remove();
    return;
  }
  const gl: WebGL2RenderingContext = glx;
  // (the range reads its options' horizon at every frame: the tilt is written into them)
  // the view: the Grand Teton just right of the rail, Mount Moran toward the right edge; the air thinner and greyer
  // than the range's own passage default and the shadowed faces darker, so the range has its relief (his frames of it
  // at these hours: lit and shaded faces, the snowfields, the canyons, paler with distance). ?air=d,g,a,s for tuning.
  const airQ = (qs.get('air') ?? '').split(',').map(Number);
  const air = { density: airQ[0] || AIR.density, grey: airQ[1] ?? AIR.grey, ambient: airQ[2] || AIR.ambient, sun: airQ[3] || AIR.sun };
  if (!Number.isFinite(air.grey)) air.grey = AIR.grey;
  // ?flat=first: the flat from the first screen (no sky alone behind the opener and the strip), for Jack to compare
  const flatFirst = qs.get('flat') === 'first';
  const rangeOpts = { mode: 'ground' as const, horizon: flatFirst ? HORIZON : HORIZON_SKY, yaw: VIEW.yaw, hfov: VIEW.hfov, land: 'soft' as const, finder: false, pull: false, drift: DRIFT, fps: 30, inkTarget: host, air };
  const range: Range = createRange(rangeCanvas, rangeOpts);
  let tilt = { from: rangeOpts.horizon, to: rangeOpts.horizon, start: 0 };

  const gov = governor();
  let tier = gov.tier;
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
  });

  // ---- the program
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, VS);
  gl.compileShader(vs);
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, FS);
  gl.compileShader(fs);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.bindAttribLocation(prog, 0, 'aPos');
  gl.linkProgram(prog);
  let linked: boolean | null = null;
  const checkLinked = () => {
    if (linked !== null) return linked;
    linked = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
    if (!linked) console.error('sage: shader', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(fs));
    return linked;
  };
  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (n: string) => {
    if (!locs.has(n)) locs.set(n, gl.getUniformLocation(prog, n));
    return locs.get(n)!;
  };
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // ---- the plates (loaded after first paint)
  const plates = { flat: null as WebGLTexture | null, flatSize: [1, 1] as [number, number], earth: null as WebGLTexture | null, earthSize: [1, 1] as [number, number], earthR: [] as number[] };
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const loadTex = async (src: string): Promise<{ tex: WebGLTexture; w: number; h: number }> => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    await img.decode();
    const bmp = await createImageBitmap(img, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // the far flat is seen at a grazing angle: keep it crisp across
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    const out = { tex, w: bmp.width, h: bmp.height };
    bmp.close();
    return out;
  };
  const start = async () => {
    try {
      const meta = await (await fetch(ASSETS + 'sage.json')).json();
      const [f, e] = await Promise.all([loadTex(ASSETS + 'flat.webp'), loadTex(ASSETS + 'earth.webp')]);
      plates.flat = f.tex;
      plates.flatSize = [f.w, f.h];
      plates.earth = e.tex;
      plates.earthSize = [e.w, e.h];
      const er = meta.earth.rects as number[][];
      plates.earthR = [...er[0], ...er[1], ...er[1]];
      kick();
    } catch (err) {
      console.error('sage: plates', err);
      dead = true;
    }
  };
  type Idle = (f: () => void, o?: { timeout: number }) => number;
  const ric: Idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback?.bind(window) ?? ((f) => window.setTimeout(f, 200));
  if (document.readyState === 'complete') ric(() => void start(), { timeout: 1200 });
  else window.addEventListener('load', () => ric(() => void start(), { timeout: 1200 }), { once: true });

  // ---- the layout: measured on layout changes only (page px, from the room's top)
  let W = 1;
  let VH = 1;
  let roomTop = 0;
  let roomLeft = 0;
  let scale = 1;
  let endY = 0;
  let photos: Box[] = [];
  let strip: Box | null = null;
  let railText: Box | null = null;
  let desk = true;
  const isStill = () => reduced || !desk || tier >= 4 || qv === 'still';
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scale = Math.min(dpr, TIERS[Math.min(4, Math.max(0, tier))].scale);
    if (!desk) scale = Math.min(scale, 1.5);
    const cw = Math.max(1, Math.round(W * scale));
    const ch = Math.max(1, Math.round(VH * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    scale = cw / W;
  };
  const measure = () => {
    const Y = window.scrollY;
    desk = matchMedia('(min-width: 960px)').matches;
    const rr = room.getBoundingClientRect();
    roomLeft = rr.left;
    roomTop = rr.top + Y;
    W = document.documentElement.clientWidth;
    VH = window.innerHeight;
    const doc = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x0: r.left, y0: r.top + Y - roomTop, x1: r.right, y1: r.bottom + Y - roomTop };
    };
    const end = room.querySelector(o.endSel);
    endY = end ? doc(end).y0 : 1e9;
    const settled = (el: Element): Box => {
      const b = doc(el);
      const a = el.closest('[data-arrive]');
      const tf = a ? getComputedStyle(a).transform : 'none';
      if (tf && tf !== 'none') {
        const ty = new DOMMatrixReadOnly(tf).m42;
        b.y0 -= ty;
        b.y1 -= ty;
      }
      return b;
    };
    photos = [...room.querySelectorAll('.scroll .photo__frame, .scroll video')].map(settled).filter((b) => b.x1 - b.x0 > 8 && b.y1 - b.y0 > 8 && b.y0 < endY + VH);
    // the drawn range and its sentence, as one box
    const stEl = room.querySelector('.wy-range');
    strip = stEl ? doc(stEl) : null;
    // the rail's words (pinned on a desk window: window px)
    const inner = room.querySelector<HTMLElement>('.rail__inner');
    railText = null;
    if (inner && desk) {
      const kids = [...inner.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 2 && r.height > 2);
      if (kids.length) railText = { x0: Math.min(...kids.map((r) => r.left)), y0: Math.min(...kids.map((r) => r.top)), x1: Math.max(...kids.map((r) => r.right)), y1: Math.max(...kids.map((r) => r.bottom)) };
    }
    size();
  };

  // ---- the hour: the range's instant and the wind, from the photograph the rail names (settled a moment)
  const hourOf = (id: string | undefined) => (id ? o.hours[id] : undefined);
  const firstId = Object.keys(o.times)[0];
  const windVec = (h: SageHour) => {
    // downwind on the ground, against the view's bearing (x right, z away)
    const yaw = (range.layout().yaw * Math.PI) / 180;
    const to = ((h.from + 180) * Math.PI) / 180;
    const rel = to - yaw;
    const mps = h.kph / 3.6;
    return {
      x: Math.sin(rel),
      y: Math.cos(rel),
      speed: Math.max(0.6, mps * CANOPY),
      strength: Math.min(1, 0.25 + mps / 4.5),
      cover: Math.min(0.5, (Math.max(h.low, h.mid) / 100) * 0.55 + (h.high / 100) * 0.1),
      dark: Math.max(h.low, h.mid) > 15 ? 0.34 : 0.14,
      cloudSpeed: Math.max(3, mps * 2.2),
    };
  };
  const startHour = hourOf(room.dataset.active) ?? hourOf(firstId)!;
  let wind = windVec(startHour);
  let target = wind;
  let shownId = '';
  let settle = 0;
  const goTo = (id: string) => {
    const h = hourOf(id);
    const ms = o.times[id];
    if (!h || ms === undefined || id === shownId) return;
    shownId = id;
    range.setInstant(ms);
    target = windVec(h);
    kick();
  };
  new MutationObserver(() => {
    clearTimeout(settle);
    settle = window.setTimeout(() => room.dataset.active && goTo(room.dataset.active), SETTLE_MS);
  }).observe(room, { attributes: true, attributeFilter: ['data-active'] });

  // ---- the pointer's trail (window px)
  const trail: { x: number; y: number; t: number; s: number }[] = [];
  const trailU = new Float32Array(TRAIL_N * 4);
  let stroke = 0;
  let tp = 0;
  const NOT_BRUSH = 'a,button,input,select,textarea,summary,[role="button"],figure,img,picture,video,dialog,[data-photo],.photo';
  const playing = () => trail.length > 0 && tp - trail[trail.length - 1].t < WAKE_S;
  const addTrail = (x: number, y: number, ok: boolean) => {
    if (!ok || y < range.layout().horizonY) {
      stroke++;
      return;
    }
    const prev = trail[trail.length - 1];
    if (prev && prev.s === stroke) {
      if (tp - prev.t < TRAIL_DT || Math.hypot(x - prev.x, y - prev.y) < 4) return;
      if (tp - prev.t > 0.25) stroke++;
    }
    trail.push({ x, y, t: tp, s: stroke });
    while (trail.length > TRAIL_N || (trail.length && tp - trail[0].t > WAKE_S)) trail.shift();
    kick();
  };
  const onMove = (e: PointerEvent) => {
    if (dead || isStill() || e.pointerType === 'touch') return;
    const tg = e.target as Element | null;
    addTrail(e.clientX, e.clientY, !!tg && room.contains(tg) && !tg.closest(NOT_BRUSH));
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => stroke++);

  // ---- the open ground in the window (window px): rows below the land's top, less the photographs
  const rects: number[] = [];
  let shownPh: Box[] = [];
  const openGround = (y0: number, y1: number) => {
    rects.length = 0;
    const ph = shownPh.filter((b) => b.y1 > y0 && b.y0 < y1);
    const ys = [y0, y1];
    for (const b of ph) {
      if (b.y0 + 1 > y0 && b.y0 + 1 < y1) ys.push(b.y0 + 1);
      if (b.y1 - 1 > y0 && b.y1 - 1 < y1) ys.push(b.y1 - 1);
    }
    ys.sort((a, b) => a - b);
    for (let i = 0; i + 1 < ys.length; i++) {
      const ya = ys[i];
      const yb = ys[i + 1];
      if (yb - ya < 0.01) continue;
      const row = ph.filter((b) => b.y0 + 1 <= ya && b.y1 - 1 >= yb).sort((a, b) => a.x0 - b.x0);
      let x = 0;
      for (const b of row) {
        if (b.x0 + 1 > x) rects.push(x, ya, b.x0 + 1, yb);
        x = Math.max(x, b.x1 - 1);
      }
      if (x < W) rects.push(x, ya, W, yb);
    }
  };

  // ---- draw
  const phU = new Float32Array(MAX_PH * 4);
  const calmU = new Float32Array(MAX_CALM * 4);
  const calmR = new Float32Array(MAX_CALM * 4);
  let t = pinT ?? T0;
  let drawn = 0;
  let boxes = 0;
  let stripCalm = false;
  const render = (sy: number, still: boolean) => {
    if (!plates.flat || !plates.earth) return false;
    const lay = range.layout();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, plates.flat);
    gl.uniform1i(U('uFlat'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, plates.earth);
    gl.uniform1i(U('uEarth'), 1);
    gl.uniform2f(U('uFlatSize'), ...plates.flatSize);
    gl.uniform2f(U('uEarthSize'), ...plates.earthSize);
    gl.uniform4fv(U('uEarthR[0]'), plates.earthR);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height);
    gl.uniform1f(U('uScale'), scale);
    gl.uniform4f(U('uView'), lay.horizonY, Math.max(lay.horizonY, lay.landTopY), lay.pxPerDegX, lay.pxPerDegY);
    gl.uniform1f(U('uCx'), W / 2);
    gl.uniform1f(U('uT'), t);
    gl.uniform1f(U('uPlay'), tp);
    gl.uniform4f(U('uWind'), wind.x, wind.y, wind.speed, still ? 0.35 : wind.strength);
    gl.uniform3f(U('uCloud'), wind.cover, wind.dark, wind.cloudSpeed);
    // the photographs on screen, in window px
    shownPh = [];
    phU.fill(0);
    for (const b of photos) {
      const v = { x0: b.x0, y0: b.y0 - sy, x1: b.x1, y1: b.y1 - sy };
      if (v.y1 < -200 || v.y0 > VH + 200 || shownPh.length >= MAX_PH) continue;
      phU.set([v.x0, v.y0, v.x1, v.y1], shownPh.length * 4);
      shownPh.push(v);
    }
    gl.uniform4fv(U('uPh[0]'), phU);
    gl.uniform1i(U('uNPh'), shownPh.length);
    let c = 0;
    calmU.fill(0);
    if (strip) {
      const v = { x0: strip.x0, y0: strip.y0 - sy, x1: strip.x1, y1: strip.y1 - sy };
      if (v.y1 > -300 && v.y0 < VH + 300) {
        calmU.set([v.x0, v.y0, v.x1, v.y1], 0);
        calmR.set(STRIP_CLEAR, 0);
        c = 1;
      }
    }
    gl.uniform4fv(U('uCalm[0]'), calmU);
    gl.uniform4fv(U('uCalmR[0]'), calmR);
    gl.uniform1i(U('uNCalm'), c);
    let x0 = 1e9;
    let yA = 1e9;
    let x1 = -1e9;
    let yB = -1e9;
    let k = 0;
    for (const pt of trail) {
      if (tp - pt.t > WAKE_S || k >= TRAIL_N) continue;
      trailU.set([pt.x, pt.y, pt.t, pt.s], k * 4);
      x0 = Math.min(x0, pt.x);
      x1 = Math.max(x1, pt.x);
      yA = Math.min(yA, pt.y);
      yB = Math.max(yB, pt.y);
      k++;
    }
    gl.uniform4fv(U('uTrail[0]'), trailU);
    gl.uniform1i(U('uNTrail'), k);
    gl.uniform4f(U('uTrailBox'), x0 - 92, yA - 92, x1 + 92, yB + 92);
    gl.uniform1f(U('uFull'), tier <= 1 ? 1 : 0);
    gl.uniform3f(U('uAir'), 0.62, 0.66, 0.66);
    gl.uniform1f(U('uDebug'), debug);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    openGround(Math.max(0, Math.min(lay.horizonY, lay.landTopY)), VH);
    gl.enable(gl.SCISSOR_TEST);
    boxes = rects.length / 4;
    for (let i = 0; i < rects.length; i += 4) {
      const sx = Math.floor(rects[i] * scale);
      const ex = Math.ceil(rects[i + 2] * scale);
      const syT = Math.floor(rects[i + 1] * scale);
      const eyT = Math.ceil(rects[i + 3] * scale);
      if (ex <= sx || eyT <= syT) continue;
      gl.scissor(sx, canvas.height - eyT, ex - sx, eyT - syT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
    drawn++;
    return true;
  };

  // the range's calm under the rail's words and under the drawn strip (the strip's rectangle moves with the page)
  const calmRange = (sy: number) => {
    if (railText) range.setCalm(0, { x: railText.x0, y: railText.y0, w: railText.x1 - railText.x0, h: railText.y1 - railText.y0, feather: 120, ink: 'dark', haze: 0.75, wear: { dark: true, lum: 0.1 } });
    if (strip) {
      const y = strip.y0 - sy;
      const on = y + (strip.y1 - strip.y0) > -200 && y < VH + 200;
      if (on) range.setCalm(1, { x: strip.x0, y, w: strip.x1 - strip.x0, h: strip.y1 - strip.y0, feather: 220, ink: 'dark', haze: 1, ragged: 0.6 });
      else if (stripCalm) range.setCalm(1, null);
      stripCalm = on;
    }
  };

  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let lastKey = '';
  let shown = false;
  let jsMs = 0;
  let gpuMs = 0;
  let fade = 1;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let query: WebGLQuery | null = null;
  function frame(now: number) {
    raf = 0;
    if (dead || document.hidden) {
      last = 0;
      return;
    }
    if (!checkLinked()) return;
    const sy = window.scrollY - roomTop;
    // the hand-off: the whole view fades as the water part comes up the window (a function of the scroll position)
    const endIn = (endY - sy) / VH;
    const f = Math.min(1, Math.max(0, (endIn - FADE_TO) / (FADE_FROM - FADE_TO)));
    fade = f * f * (3 - 2 * f);
    const op = shown ? fade.toFixed(3) : '0';
    if (host.style.opacity !== op) host.style.opacity = op;
    if (fade <= 0) {
      if (host.style.display !== 'none') host.style.display = 'none';
      if (room.dataset.sage !== 'off') room.dataset.sage = 'off';
      last = 0;
      lastKey = '';
      return;
    }
    if (host.style.display === 'none') host.style.display = '';
    if (room.dataset.sage !== 'on') room.dataset.sage = 'on';
    if (shown) host.style.transition = 'none';
    calmRange(sy);
    const still = isStill();
    // the tilt: sky alone while the opener and the drawn range have the window, the land up once the ride begins
    const want = !flatFirst && strip && sy < strip.y1 - VH * 0.3 ? HORIZON_SKY : HORIZON;
    if (want !== tilt.to) tilt = { from: rangeOpts.horizon, to: want, start: now };
    {
      const k = still || !tilt.start ? 1 : Math.min(1, (now - tilt.start) / (TILT_S * 1000));
      const e2 = k * k * (3 - 2 * k);
      const hz = tilt.from + (tilt.to - tilt.from) * e2;
      if (hz !== rangeOpts.horizon) {
        rangeOpts.horizon = hz;
        range.wake();
      }
      if (k < 1) lastKey = '';
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = !still && pinT == null;
    if (running) {
      t += dt;
      if (gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    }
    if (!still) tp += dt;
    const e = Math.min(1, (dt / EASE_S) * 2.2);
    if (target !== wind) {
      const mix = (a: number, b: number) => a + (b - a) * e;
      const nx = mix(wind.x, target.x);
      const ny = mix(wind.y, target.y);
      const nl = Math.hypot(nx, ny) || 1;
      wind = { x: nx / nl, y: ny / nl, speed: mix(wind.speed, target.speed), strength: mix(wind.strength, target.strength), cover: mix(wind.cover, target.cover), dark: mix(wind.dark, target.dark), cloudSpeed: mix(wind.cloudSpeed, target.cloudSpeed) };
      if (Math.abs(wind.speed - target.speed) < 0.02 && Math.abs(wind.x - target.x) < 0.002 && Math.abs(wind.cover - target.cover) < 0.002) wind = target;
    }
    const fps = TIERS[Math.min(4, tier)].fps;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    const key = `${Math.round(sy)}|${canvas.width}x${canvas.height}|${still}|${plates.flat ? 1 : 0}`;
    const live = running || playing() || (tilt.start > 0 && now - tilt.start < TILT_S * 1000 + 100);
    if (due && (live || key !== lastKey)) {
      const t0 = performance.now();
      if (timer && !query) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query!);
      }
      const ok = render(sy, still);
      if (timer && query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        const qq = query;
        const poll = () => {
          if (gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) {
            gpuMs = gpuMs * 0.8 + (gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6) * 0.2;
            gl.deleteQuery(qq);
            query = null;
          } else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
      if (ok) {
        lastDraw = now;
        lastKey = key;
        if (!shown) {
          shown = true;
          host.style.opacity = fade.toFixed(3);
        }
      }
      jsMs = jsMs * 0.9 + (performance.now() - t0) * 0.1;
    }
    if (live || !due) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  }

  goTo(room.dataset.active ?? firstId);
  wind = target;
  measure();
  let rz = 0;
  const again = () => {
    clearTimeout(rz);
    rz = window.setTimeout(() => {
      measure();
      lastKey = '';
      kick();
    }, 60);
  };
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(again);
    ro.observe(room);
    const inner = room.querySelector('.rail__inner');
    if (inner) ro.observe(inner);
  }
  window.addEventListener('resize', again);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  window.addEventListener('scroll', kick, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) kick();
  });
  gov.onChange((tr) => {
    if (dead) return;
    tier = tr;
    size();
    lastKey = '';
    kick();
  });
  kick();

  (window as unknown as { __sage: unknown }).__sage = {
    state: () => ({ t, tp, tier, scale, gpuMs, size: [canvas.width, canvas.height], rangeSize: [rangeCanvas.width, rangeCanvas.height], drawn, boxes, shown, jsMs, wind, shownId, endY, fade, photos: photos.length, railText, strip, ready: !!plates.flat, range: range.stats(), layout: range.layout() }),
    wake: (ax: number, ay: number, bx: number, by: number, dur = 0.5) => {
      stroke++;
      const n = Math.max(2, Math.ceil(dur / TRAIL_DT));
      for (let i = 0; i <= n; i++) {
        const kk = i / n;
        trail.push({ x: ax + (bx - ax) * kk, y: ay + (by - ay) * kk, t: tp - dur + dur * kk, s: stroke });
      }
      while (trail.length > TRAIL_N) trail.shift();
      kick();
      return trail.length;
    },
  };
}
