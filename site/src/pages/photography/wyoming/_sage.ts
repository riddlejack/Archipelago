// The sage flat: the Wyoming room's first ground (October 6, 2026; IMMERSION-2026-10-06.md, option A, with Jack's ruling
// that the room's environment is real material, not the pen, because it felt real, as if standing in the place).
// From the top of the room to where the water part begins, the whole window (rail included) is the sagebrush flat
// below the Tetons, made of his own photographs of it, moving on its own clock in the wind modelled for the hour of
// the photograph in view.
//
// - The material: two plates cut from his frames by pipeline/wyoming_sage.py (served from /photos/_lab/wyoming/): the
//   brush (DSC_8462's hillside and DSC_8317's flat, flat-fielded to one light, about two texels per CSS px, so it is
//   drawn at device resolution on his 2x screen) with its height in alpha, and the bare earth between (the trail in
//   "Pointing the way", the dusty ground by the horse in DSC_8680, the dry grass of DSC_8470). Neither is tiled: every
//   point of the page is a blend of three patches of the plate, each from its own place (hex tiling after Mikkelsen,
//   "Practical Real-Time Hex-Tiling", 2022), joined where the brush is highest, so no two screens are alike and there
//   is no seam and no repeat.
// - Where the brush stands: a density over the page. It is thick in the open (the rail's column, the passage under
//   the opener), thins toward every photograph to bare pale earth along its edges (the gutters are earth), and opens
//   to earth under the rail's words and under the drawn range, so they stand on the quiet ground (no shape: the brush
//   thins as it would round a clearing). Thinning is by height: the low brush goes first, a bush shrinks to its crown
//   and then goes, so the earth shows between bushes and not as a dissolve. It ends above the water part, giving way
//   to the earth and then to the room's own field (_ground-field.ts).
// - The wind: ERA5 at the ranch gate for the hour of the photograph the rail names (the page passes each photograph's
//   hour: direction, speed, cloud), eased to it over a few seconds on the ground's own clock (never on scroll). Gusts
//   run downwind across the flat at the wind's speed brought down to the brush; where they pass, the bushes' tops lean
//   and silver (sagebrush leaves are pale beneath); a finer flutter never stops. Dust lifts off the bare earth in the
//   gusts. Where the hour had cloud, its shadows drift over the flat (the share of the sky the model gives, low and
//   mid cloud dark, high cloud faint).
// - The pointer: the brush parts round it as it moves (pushed aside, the earth showing in the parting) and springs
//   back in about a second and a half. Not over a photograph or a control. Nothing for a click.
// - Cost: one WebGL2 canvas the window's size (plus a margin), moved with the page and drawn only in the open ground
//   between the photographs (scissored boxes); the governor's tiers: device resolution, then 1.5, then 1 px per CSS
//   px, then 30 fps, then a still frame. Phones (under 960 px) and reduced motion: one still frame.
// Debug: ?sage=off | still; ?saget=<s> pins the clock; ?sagedebug=1 the density, 2 the height, 3 no wind; ?tier=0..4.
// window.__sage: state(), wake(x0, y0, x1, y1) (viewport px: the pointer drawn through the brush).
import { governor } from '../../../components/room/governor';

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
/** the plates' texels per CSS px (the brush and the earth) */
const K_SAGE = 1.7;
const K_EARTH = 2.0;
/** the hex cells' size (CSS px): a patch of the plate is about a third of this across */
const CELL_SAGE = 680;
const CELL_EARTH = 370;
/** CSS px per metre of ground, and the share of the 10 m wind at the brush's height */
const PX_PER_M = 70;
const CANOPY = 0.55;
/** how far a full gust leans the brush's tops (CSS px) and the pointer's push */
const LEAN = 4.2;
const PUSH = 9;
/** the density: how far from a photograph's edge the brush is gone and where it is whole (CSS px) */
const PHOTO_CLEAR = [4, 90] as const;
/** under words: thinned within, whole beyond (CSS px from the words' box), the brush's floor there, and how far the
 *  ground pales there (a share of the way to the pale earth) */
const TEXT_CLEAR = [0, 220, 0.42, 0.66] as const;
/** under the drawn range and its sentence: sparse brush, paled, so the pen reads */
const STRIP_CLEAR = [10, 140, 0.3, 0.5] as const;
/** above the water part: the brush thins over END_THIN, then the earth gives way to the field over END_FADE (CSS px) */
const END_THIN = 520;
const END_FADE = 360;
const MARGIN = 0.1;
const MAX_PH = 24;
const MAX_CALM = 12;
const WAKE_S = 1.6;
const TRAIL_N = 48;
const TRAIL_DT = 0.03;
/** easing to a new hour's wind (s) */
const EASE_S = 3.5;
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
uniform sampler2D uSage, uEarth;
uniform vec2 uSageSize, uEarthSize;
uniform vec4 uSageR[2];
uniform vec4 uEarthR[3];
uniform vec2 uRes;
uniform float uScale;
uniform float uPan;          // page y (room px) of the canvas's top
uniform float uT;            // the ground's clock, s
uniform float uPlay;         // the pointer's clock, s
uniform vec4 uWind;          // downwind on screen (x, y), the gusts' speed (CSS px/s), strength 0..1
uniform vec3 uCloud;         // the shadowed share of the ground, its darkness, its speed (CSS px/s)
uniform vec4 uPh[${MAX_PH}];
uniform int uNPh;
uniform vec4 uCalm[${MAX_CALM}];
uniform vec4 uCalmR[${MAX_CALM}];   // gone within, whole beyond (px), the brush's floor there, how far the ground pales there
uniform int uNCalm;
uniform vec2 uEnd;           // page y where the brush starts to go, and where the ground is gone
uniform vec4 uTrail[${TRAIL_N}];
uniform int uNTrail;
uniform vec4 uTrailBox;
uniform float uFull;         // 1: the full look (the height pass and the cast shadow); 0: the cheaper one
uniform float uDebug;
out vec4 o;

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

// hex tiling: three patches of the plate, each from its own place, blended where the plate is highest
vec4 hexPlate(sampler2D tex, vec2 size, vec2 p, float k, float cell, int nr, vec4 r0, vec4 r1, vec4 r2, float salt, float blur, out float hgt){
  vec2 q = p / cell * 3.4641016;
  vec2 sk = vec2(q.x - 0.57735027 * q.y, 1.15470054 * q.y);
  vec2 base = floor(sk);
  vec3 tm = vec3(fract(sk), 0.0);
  tm.z = 1.0 - tm.x - tm.y;
  float s = step(0.0, -tm.z), s2 = 2.0 * s - 1.0;
  vec3 w = vec3(-tm.z * s2, s - tm.y * s2, s - tm.x * s2);
  vec2 v[3];
  v[0] = base + vec2(s, s);
  v[1] = base + vec2(s, 1.0 - s);
  v[2] = base + vec2(1.0 - s, s);
  vec2 gx = dFdx(p) * k / size * blur, gy = dFdy(p) * k / size * blur;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  hgt = 0.0;
  for (int i = 0; i < 3; i++){
    vec2 c = vec2(v[i].x + 0.5 * v[i].y, 0.8660254 * v[i].y) * cell / 3.4641016;
    vec2 hv = hash22(v[i] + salt);
    float pick = hash12(v[i] * 1.31 + salt + 17.0);
    vec4 r = r0;
    if (nr > 1 && pick > 0.55) r = r1;
    if (nr > 2 && pick > 0.8) r = r2;
    float m = cell / 3.4641016 * k * (salt > 5.0 ? 1.0 : 1.0) + 6.0;
    vec2 rp = mix(r.xy + m, r.zw - m, hv);
    rp = clamp(rp, r.xy + 4.0, r.zw - 4.0);
    vec2 dp = (p - c) * k;
    vec2 ga = gx, gb = gy;
    if (salt > 5.0){
      // soil has no up: each patch turned its own way
      float an = hash12(v[i] * 0.77 + 5.0) * 6.2831853;
      mat2 R = mat2(cos(an), sin(an), -sin(an), cos(an));
      dp = R * dp;
      ga = R * gx;
      gb = R * gy;
    }
    vec2 t = rp + dp;
    vec4 smp = textureGrad(tex, t / size, ga, gb);
    float wi = pow(w[i], 5.0) * (0.2 + smp.a * smp.a * 1.6);
    acc += smp * wi;
    wsum += wi;
  }
  acc /= max(wsum, 1e-5);
  hgt = acc.a;
  return acc;
}

void main(){
  vec2 p = vec2(gl_FragCoord.x / uScale, uPan + (uRes.y - gl_FragCoord.y) / uScale);
  if (p.y > uEnd.y){ o = vec4(0.0); return; }
  float dPh = 1e5;
  for (int i = 0; i < ${MAX_PH}; i++){
    if (i >= uNPh) break;
    dPh = min(dPh, sdBox(p, uPh[i]));
  }
  if (dPh < 0.0){ o = vec4(0.0); return; }

  // ---- where the brush stands
  float Q = 0.0;
  float D = 0.62 + 0.42 * smoothstep(0.25, 0.75, fbm(p / 700.0 + 3.3)) - 0.16 * smoothstep(0.55, 0.85, fbm(p / 260.0 + 9.1));
  D *= smoothstep(${PHOTO_CLEAR[0].toFixed(1)}, ${PHOTO_CLEAR[1].toFixed(1)}, dPh + 110.0 * (fbm(p / 170.0 + 1.3) - 0.5));
  for (int i = 0; i < ${MAX_CALM}; i++){
    if (i >= uNCalm) break;
    float dc = sdBox(p, uCalm[i]) + 30.0 * (vnoise(p / 70.0 + float(i)) - 0.5);
    float k = smoothstep(uCalmR[i].x, uCalmR[i].y, dc);
    D *= mix(uCalmR[i].z, 1.0, k);
    Q = max(Q, uCalmR[i].w * (1.0 - k));
  }
  D *= 1.0 - smoothstep(uEnd.x - ${END_THIN.toFixed(1)}, uEnd.x, p.y);

  // ---- the wind
  vec2 d = uWind.xy, nr = vec2(-d.y, d.x);
  float c = uWind.z, t = uT;
  vec2 bf = vec2(dot(p, d), dot(p, nr));
  float g1 = vnoise(vec2((bf.x - c * t) / 230.0, bf.y / 620.0));
  float g2 = vnoise(vec2((bf.x - 0.82 * c * t) / 150.0 + 3.1, bf.y / 330.0 + 1.7));
  float env = vnoise(vec2((bf.x - 0.9 * c * t) / 1700.0 + 5.3, bf.y / 3600.0 + 2.2));
  float G = smoothstep(0.42, 0.86, 0.55 * g1 + 0.45 * g2) * (0.25 + 0.75 * smoothstep(0.3, 0.72, env)) * uWind.w;
  if (uDebug == 3.0) G = 0.0;
  // the leaves never quite stop
  vec2 fl = vec2(vnoise(p / 7.0 + vec2(t * 2.1, -t * 1.3)), vnoise(p / 7.0 + vec2(5.2 - t * 1.7, 1.9 + t * 2.3))) - 0.5;

  // ---- the pointer's wake: the brush pushed aside from its path, springing back
  vec2 Lw = vec2(0.0);
  float gap = 0.0;
  if (uNTrail > 1 && p.x > uTrailBox.x && p.x < uTrailBox.z && p.y > uTrailBox.y && p.y < uTrailBox.w){
    float wid = 20.0 + 12.0 * vnoise(p / 120.0 + 0.3);
    for (int i = 1; i < ${TRAIL_N}; i++){
      if (i >= uNTrail) break;
      vec4 A = uTrail[i - 1], B = uTrail[i];
      if (A.w != B.w) continue;
      vec2 ab = B.xy - A.xy;
      float kk = clamp(dot(p - A.xy, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
      vec2 dv = p - (A.xy + ab * kk);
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
  D *= 1.0 - 0.75 * gap;

  // ---- the brush: its tops lean (the higher the further), sampled where the leaning brush now stands
  vec2 L = d * (G * ${LEAN.toFixed(2)}) + fl * (0.55 + 0.9 * G) + Lw * ${PUSH.toFixed(1)};
  float h0 = 0.6;
  if (uFull > 0.5) hexPlate(uSage, uSageSize, p, ${K_SAGE.toFixed(2)}, ${CELL_SAGE.toFixed(1)}, 2, uSageR[0], uSageR[1], uSageR[1], 0.0, 1.0, h0);
  float h;
  vec4 sg = hexPlate(uSage, uSageSize, p - L * h0, ${K_SAGE.toFixed(2)}, ${CELL_SAGE.toFixed(1)}, 2, uSageR[0], uSageR[1], uSageR[1], 0.0, 1.0, h);
  float he;
  vec4 ea = hexPlate(uEarth, uEarthSize, p - L * 0.25, ${K_EARTH.toFixed(2)}, ${CELL_EARTH.toFixed(1)}, 3, uEarthR[0], uEarthR[1], uEarthR[2], 11.0, 1.0, he);

  float th = 1.0 - D;
  float m = smoothstep(th - 0.12, th + 0.08, h);
  vec3 brush = sg.rgb;
  // in a gust the leaves show their paler side, the tallest first
  brush = mix(brush, vec3(0.84, 0.86, 0.81), clamp(G * (0.2 + 0.6 * h), 0.0, 0.5));
  vec3 earth = ea.rgb;
  // the brush's shadow on the earth beside it (the sun high and to the south-west of the view)
  if (uFull > 0.5){
    float hs;
    hexPlate(uSage, uSageSize, p - L * h0 + vec2(-5.0, -7.0), ${K_SAGE.toFixed(2)}, ${CELL_SAGE.toFixed(1)}, 2, uSageR[0], uSageR[1], uSageR[1], 0.0, 1.0, hs);
    float ms = smoothstep(th - 0.12, th + 0.08, hs);
    earth *= 1.0 - 0.32 * clamp(ms - m, 0.0, 1.0);
  }
  // the earth round a bush is in its shade and its litter: a soft darkening from the brush's height seen blurred
  if (uFull > 0.5){
    float hb;
    hexPlate(uSage, uSageSize, p - L * h0, ${K_SAGE.toFixed(2)}, ${CELL_SAGE.toFixed(1)}, 2, uSageR[0], uSageR[1], uSageR[1], 0.0, 40.0, hb);
    float mb = smoothstep(th - 0.04, th + 0.12, hb);
    earth *= 1.0 - 0.22 * mb * (1.0 - m);
    earth = mix(earth, earth * vec3(0.95, 0.93, 0.88), 0.6 * mb * (1.0 - m));
  }
  // in the parting the earth is in the brush's shade
  earth = mix(earth, earth * vec3(0.72, 0.7, 0.66), 0.8 * gap);
  vec3 col = mix(earth, brush, m);
  // dust off the bare earth in the gusts, streaming downwind
  float st = vnoise(vec2((bf.x - 1.25 * c * t) / 60.0, bf.y / 9.0));
  float dust = (1.0 - m) * smoothstep(0.55, 0.95, G) * smoothstep(0.35, 0.8, st) * 0.22;
  col = mix(col, vec3(0.88, 0.83, 0.74), dust);
  // the cloud's shadows drifting over the flat
  if (uCloud.x > 0.01){
    vec2 cp = (p - d * uCloud.z * t) / 1500.0;
    float cf = fbm(cp + vec2(1.7, 4.2)) * 0.8 + 0.2 * vnoise(cp * 3.7);
    float sh = 1.0 - smoothstep(uCloud.x - 0.1, uCloud.x + 0.1, cf + (1.0 - uCloud.x) * 0.05);
    col *= 1.0 - uCloud.y * sh;
  }
  // under words the ground pales (the brush still there, quieter)
  col = mix(col, vec3(0.86, 0.83, 0.77), Q);
  if (uDebug == 1.0) col = vec3(D);
  if (uDebug == 2.0) col = vec3(h);
  float a = 1.0 - smoothstep(uEnd.x, uEnd.y, p.y);
  o = vec4(col * a, a);
}`;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function mountSage(o: { room: HTMLElement; hours: Record<string, SageHour>; endSel: string }): void {
  const qs = new URLSearchParams(location.search);
  const qv = qs.get('sage') ?? '';
  if (qv === 'off') return;
  const pinT = qs.get('saget') != null ? parseFloat(qs.get('saget')!) : null;
  const debug = parseFloat(qs.get('sagedebug') || '0');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const room = o.room;

  const canvas = document.createElement('canvas');
  canvas.className = 'wy-sage';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;top:0;left:0;z-index:0;display:block;pointer-events:none;will-change:transform;visibility:hidden;opacity:0;transition:opacity 900ms ease';
  canvas.width = canvas.height = 1;
  const glx = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!glx) return;
  const gl: WebGL2RenderingContext = glx;
  // over the room's living field (_ground-field.ts), under the rail and the column
  const field = room.querySelector('.wy-field');
  if (field) field.after(canvas);
  else (room.querySelector('.room-rise') ?? room.firstElementChild)?.after(canvas);

  const gov = governor();
  let tier = gov.tier;
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    dead = true;
    canvas.style.visibility = 'hidden';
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
  const plates: { sage: WebGLTexture | null; earth: WebGLTexture | null; sageSize: [number, number]; earthSize: [number, number]; sageR: number[]; earthR: number[] } = {
    sage: null,
    earth: null,
    sageSize: [1, 1],
    earthSize: [1, 1],
    sageR: [],
    earthR: [],
  };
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
    const out = { tex, w: bmp.width, h: bmp.height };
    bmp.close();
    return out;
  };
  const start = async () => {
    try {
      const meta = await (await fetch(ASSETS + 'sage.json')).json();
      const [s, e] = await Promise.all([loadTex(ASSETS + 'sage.webp'), loadTex(ASSETS + 'earth.webp')]);
      plates.sage = s.tex;
      plates.earth = e.tex;
      plates.sageSize = [s.w, s.h];
      plates.earthSize = [e.w, e.h];
      plates.sageR = (meta.sage.rects as number[][]).flat();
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

  // ---- the layout: measured on layout changes only
  let W = 1;
  let VH = 1;
  let CH = 1;
  let roomTop = 0;
  let roomLeft = 0;
  let scale = 1;
  let endY = 0;
  let photos: Box[] = [];
  let strip: Box | null = null;
  let stripCaption: Box | null = null;
  let railText: Box[] = [];
  let desk = true;
  const isStill = () => reduced || !desk || tier >= 4 || qv === 'still';
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    scale = Math.min(dpr, TIERS[Math.min(4, Math.max(0, tier))].scale);
    if (!desk) scale = Math.min(scale, 1.5);
    const cw = Math.max(1, Math.round(W * scale));
    const ch = Math.max(1, Math.round(CH * scale));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${CH}px`;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    scale = cw / W;
  };
  const measureRail = () => {
    // the rail's words, where they stand in the window (the rail is pinned on a desk window)
    const inner = room.querySelector<HTMLElement>('.rail__inner');
    railText = [];
    if (!inner) return;
    const rg = document.createRange();
    const tw = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
    const lines: Box[] = [];
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.nodeValue?.trim()) continue;
      const el = n.parentElement;
      if (!el || el.closest('[hidden]') || getComputedStyle(el).visibility === 'hidden') continue;
      rg.selectNodeContents(n);
      // (on a desk window the rail is pinned: window px; else page px, as everything else)
      const dy = desk ? 0 : window.scrollY - roomTop;
      for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1) lines.push({ x0: r.left - roomLeft, y0: r.top + dy, x1: r.right - roomLeft, y1: r.bottom + dy });
    }
    for (const svg of inner.querySelectorAll('svg, canvas')) {
      const r = svg.getBoundingClientRect();
      const dy = desk ? 0 : window.scrollY - roomTop;
      if (r.width > 4 && r.height > 4) lines.push({ x0: r.left - roomLeft, y0: r.top + dy, x1: r.right - roomLeft, y1: r.bottom + dy });
    }
    // runs of lines close together become one box
    lines.sort((a, b) => a.y0 - b.y0);
    for (const l of lines) {
      const last = railText[railText.length - 1];
      if (last && l.y0 - last.y1 < 28) {
        last.x0 = Math.min(last.x0, l.x0);
        last.x1 = Math.max(last.x1, l.x1);
        last.y1 = Math.max(last.y1, l.y1);
      } else railText.push({ ...l });
    }
    railText = railText.slice(0, MAX_CALM - 2);
  };
  const measure = () => {
    const Y = window.scrollY;
    desk = matchMedia('(min-width: 960px)').matches;
    const rr = room.getBoundingClientRect();
    roomLeft = rr.left;
    roomTop = rr.top + Y;
    W = Math.round(rr.width);
    VH = window.innerHeight;
    CH = Math.round(VH * (1 + 2 * MARGIN));
    const doc = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x0: r.left - roomLeft, y0: r.top + Y - roomTop, x1: r.right - roomLeft, y1: r.bottom + Y - roomTop };
    };
    const end = room.querySelector(o.endSel);
    endY = end ? doc(end).y0 + END_FADE * 0.25 : 0;
    // the photographs, where they will stand (Room.astro's [data-arrive] lifts a photograph that has not arrived)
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
    photos = [...room.querySelectorAll('.scroll .photo__frame, .scroll video')]
      .map(settled)
      .filter((b) => b.x1 - b.x0 > 8 && b.y1 - b.y0 > 8 && b.y0 < endY + END_FADE);
    const st = room.querySelector('.wy-range canvas, .wy-range svg, .wy-range [class*="pen__sheet"]');
    const stEl = room.querySelector('.wy-range');
    strip = st ? doc(st) : stEl ? doc(stEl) : null;
    const cap = room.querySelector('.wy-range .pen__caption');
    stripCaption = cap ? doc(cap) : null;
    measureRail();
    size();
  };

  // ---- the hour's wind, eased on the ground's own clock
  const hourOf = (id: string | undefined) => (id ? o.hours[id] : undefined);
  const firstHour = Object.values(o.hours)[0];
  const windVec = (h: SageHour) => {
    const to = ((h.from + 180) * Math.PI) / 180;
    const mps = h.kph / 3.6;
    return {
      x: Math.sin(to),
      y: -Math.cos(to),
      speed: Math.max(30, mps * CANOPY * PX_PER_M),
      strength: Math.min(1, 0.25 + mps / 4.5),
      cover: Math.min(0.5, (Math.max(h.low, h.mid) / 100) * 0.55 + (h.high / 100) * 0.1),
      dark: Math.max(h.low, h.mid) > 15 ? 0.2 : 0.1,
    };
  };
  let wind = windVec(firstHour);
  let target = wind;
  let shownHour = firstHour?.hour ?? '';
  const setTarget = () => {
    const h = hourOf(room.dataset.active) ?? null;
    if (!h || h.hour === shownHour) return;
    shownHour = h.hour;
    target = windVec(h);
  };
  new MutationObserver(setTarget).observe(room, { attributes: true, attributeFilter: ['data-active'] });
  setTarget();
  wind = target;

  // ---- the pointer's trail
  const trail: { x: number; y: number; t: number; s: number }[] = [];
  const trailU = new Float32Array(TRAIL_N * 4);
  let stroke = 0;
  let tp = 0;
  const NOT_BRUSH = 'a,button,input,select,textarea,summary,[role="button"],figure,img,picture,video,dialog,[data-photo],.photo';
  const playing = () => trail.length > 0 && tp - trail[trail.length - 1].t < WAKE_S;
  const addTrail = (cx: number, cy: number, ok: boolean) => {
    const x = cx - roomLeft;
    const y = cy + window.scrollY - roomTop;
    if (!ok || y > endY) {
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

  // ---- the open ground in the window: the canvas's rows less the photographs, as boxes
  const rects: number[] = [];
  const openGround = (y0: number, y1: number) => {
    rects.length = 0;
    const ph = photos.filter((b) => b.y1 > y0 && b.y0 < y1);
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
  const render = (pan: number, still: boolean) => {
    if (!plates.sage || !plates.earth) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, plates.sage);
    gl.uniform1i(U('uSage'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, plates.earth);
    gl.uniform1i(U('uEarth'), 1);
    gl.uniform2f(U('uSageSize'), ...plates.sageSize);
    gl.uniform2f(U('uEarthSize'), ...plates.earthSize);
    gl.uniform4fv(U('uSageR[0]'), plates.sageR);
    gl.uniform4fv(U('uEarthR[0]'), plates.earthR);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height);
    gl.uniform1f(U('uScale'), scale);
    gl.uniform1f(U('uPan'), pan);
    gl.uniform1f(U('uT'), t);
    gl.uniform1f(U('uPlay'), tp);
    gl.uniform4f(U('uWind'), wind.x, wind.y, wind.speed, still ? 0.35 : wind.strength);
    gl.uniform3f(U('uCloud'), wind.cover, wind.dark, wind.speed * 0.45);
    let n = 0;
    phU.fill(0);
    for (const b of photos) {
      if (b.y1 < pan - 200 || b.y0 > pan + CH + 200 || n >= MAX_PH) continue;
      phU.set([b.x0, b.y0, b.x1, b.y1], n * 4);
      n++;
    }
    gl.uniform4fv(U('uPh[0]'), phU);
    gl.uniform1i(U('uNPh'), n);
    let c = 0;
    const scrollY = window.scrollY;
    const putCalm = (b: Box, r: readonly [number, number, number, number]) => {
      if (c >= MAX_CALM || b.y1 < pan - 200 || b.y0 > pan + CH + 200) return;
      calmU.set([b.x0, b.y0, b.x1, b.y1], c * 4);
      calmR.set(r, c * 4);
      c++;
    };
    if (strip) putCalm(strip, STRIP_CLEAR);
    if (stripCaption) putCalm(stripCaption, TEXT_CLEAR);
    const pinned = desk;
    for (const b of railText) putCalm(pinned ? { x0: b.x0, y0: b.y0 + scrollY - roomTop, x1: b.x1, y1: b.y1 + scrollY - roomTop } : b, TEXT_CLEAR);
    gl.uniform4fv(U('uCalm[0]'), calmU);
    gl.uniform4fv(U('uCalmR[0]'), calmR);
    gl.uniform1i(U('uNCalm'), c);
    gl.uniform2f(U('uEnd'), endY, endY + END_FADE);
    // the trail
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
    gl.uniform1f(U('uDebug'), debug);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    openGround(Math.max(pan, 0), Math.min(pan + CH, endY + END_FADE));
    gl.enable(gl.SCISSOR_TEST);
    boxes = rects.length / 4;
    for (let i = 0; i < rects.length; i += 4) {
      const sx = Math.floor(rects[i] * scale);
      const ex = Math.ceil(rects[i + 2] * scale);
      const syT = Math.floor((rects[i + 1] - pan) * scale);
      const eyT = Math.ceil((rects[i + 3] - pan) * scale);
      if (ex <= sx || eyT <= syT) continue;
      gl.scissor(sx, canvas.height - eyT, ex - sx, eyT - syT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.SCISSOR_TEST);
    drawn++;
    return true;
  };

  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let lastKey = '';
  let lastTy = NaN;
  let shown = false;
  let jsMs = 0;
  let gpuMs = 0;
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
    const m = MARGIN * VH;
    const onScreen = sy - m < endY + END_FADE;
    if (!onScreen) {
      if (room.dataset.sage !== 'off') room.dataset.sage = 'off';
      if (shown) {
        shown = false;
        canvas.style.visibility = 'hidden';
      }
      last = 0;
      lastKey = '';
      return;
    }
    const still = isStill();
    const pan = Math.round(Math.max(0, sy - m));
    // while the flat is under the rail, the rail's secondary words take a deeper ink (_Wyoming.astro)
    const on = sy + VH < endY + END_FADE ? 'on' : 'off';
    if (room.dataset.sage !== on) room.dataset.sage = on;
    if (pan !== lastTy) {
      lastTy = pan;
      canvas.style.transform = `translate3d(0, ${pan}px, 0)`;
    }
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    const running = !still && pinT == null;
    if (running) {
      t += dt;
      if (gov.forced === null && dt < 0.1) gov.frame(dt * 1000, now);
    }
    if (!still) tp += dt;
    // the wind eases to the hour's
    const e = Math.min(1, dt / EASE_S * 2.2);
    if (target !== wind) {
      const mix = (a: number, b: number) => a + (b - a) * e;
      const nx = mix(wind.x, target.x);
      const ny = mix(wind.y, target.y);
      const nl = Math.hypot(nx, ny) || 1;
      wind = { x: nx / nl, y: ny / nl, speed: mix(wind.speed, target.speed), strength: mix(wind.strength, target.strength), cover: mix(wind.cover, target.cover), dark: mix(wind.dark, target.dark) };
      if (Math.abs(wind.speed - target.speed) < 0.5 && Math.abs(wind.x - target.x) < 0.002 && Math.abs(wind.cover - target.cover) < 0.002) wind = target;
    }
    const fps = TIERS[Math.min(4, tier)].fps;
    const due = !fps || now - lastDraw >= 1000 / fps - 3;
    const key = `${pan}|${canvas.width}x${canvas.height}|${still}|${plates.sage ? 1 : 0}`;
    const live = running || playing();
    if (due && (live || key !== lastKey)) {
      const t0 = performance.now();
      if (timer && !query) {
        query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query!);
      }
      const ok = render(pan, still);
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
          canvas.style.visibility = 'visible';
          canvas.style.opacity = '1';
        }
      }
      jsMs = jsMs * 0.9 + (performance.now() - t0) * 0.1;
    }
    if (live || !due) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  };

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
  // the caption changes its lines with the photograph: the clearing under the rail's words follows
  new MutationObserver(() => {
    measureRail();
    lastKey = '';
    kick();
  }).observe(room, { attributes: true, attributeFilter: ['data-active'] });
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
    state: () => ({ t, tp, tier, scale, gpuMs, size: [canvas.width, canvas.height], drawn, boxes, shown, jsMs, wind, shownHour, endY, photos: photos.length, railText, strip, ready: !!plates.sage }),
    wake: (ax: number, ay: number, bx: number, by: number, dur = 0.5) => {
      stroke++;
      const n = Math.max(2, Math.ceil(dur / TRAIL_DT));
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        trail.push({ x: ax + (bx - ax) * k - roomLeft, y: ay + (by - ay) * k + window.scrollY - roomTop, t: tp - dur + dur * k, s: stroke });
      }
      while (trail.length > TRAIL_N) trail.shift();
      kick();
      return trail.length;
    },
  };
}
