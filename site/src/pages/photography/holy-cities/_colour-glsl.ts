// Coloured light: the shader. One pass over a region of the window (the whole of it at about one canvas pixel to a
// CSS pixel, or one strip of it at the screen's own pixels; _colour.ts): a ray from the eye to the floor or a column,
// the light that reaches that point (the sun through the Passion side's glass, the sky through both sides' glass, the
// visitor's candles), the dusty air on the way, and the jamb's shade inside the door's edge (the day beyond the edge
// is the page's: _colour.ts cuts the scene's box at the edge). What each thing is drawn from: _colour-data.ts.
// Lengths are metres; +x is the Passion wall's side, +z the Glory façade, y up.
//
// The glass is leaded pieces, each its own colour (PANES_WARM, PANES_COOL: the frames' colours, picked piece by
// piece, never graded): a light's colour at a point is the mean of the pieces within the sun's penumbra there, so
// pieces are distinct where the light is sharp and mix where it is soft.
import { COLUMNS, COOL, DARK, PANES_COOL, PANES_WARM, PLAN, STONE, WARM, type RGB } from './_colour-data';
import { CANDLE } from './_candles-data';

const lin = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : n.toFixed(5));
const v3 = (c: RGB) => `vec3(${f(lin(c[0]))}, ${f(lin(c[1]))}, ${f(lin(c[2]))})`;
const raw3 = (c: readonly number[]) => `vec3(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;
const palette = (name: string, stops: readonly (readonly [number, RGB])[]) =>
  `vec3 ${name}(float x){ vec3 c = ${v3(stops[0][1])};\n${stops
    .slice(1)
    .map((s, i) => `  c = mix(c, ${v3(s[1])}, smoothstep(${f(stops[i][0])}, ${f(s[0])}, x));`)
    .join('\n')}\n  return c; }`;

export const MAX_CANDLES = 8;

export const COLOUR_VS = /* glsl */ `#version 300 es
in vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const COLOUR_FS = /* glsl */ `#version 300 es
precision highp float;
uniform float uPx;        // canvas px per css px
uniform vec2 uWin;        // the window, css px
uniform vec2 uOrg;        // the region's top left corner in the window, css px
uniform float uRegH;      // the region's height, canvas px
uniform float uTime;
uniform vec3 uCam, uR, uU, uF; // the eye and its axes
uniform float uFocal;     // css px
uniform float uZ0;        // where the column rows start along the nave
uniform vec3 uSun;        // toward the sun
uniform vec3 uSunCol;     // the direct light's colour and strength
uniform float uSoft;      // the light's softness: metres of blur per metre from the glass
uniform float uSky;       // the sky's light through the glass (both sides)
uniform float uAmt;       // how many openings are lit, 0 to 1
uniform float uGain;      // the whole interior's light
uniform vec3 uDoor;       // the door's edge: css x at mid height, slant, 1 while the door is in the window
uniform vec4 uPtr;        // the pointer on the floor: x, z, how long it has rested (0 to 1), 1 if on
uniform vec4 uStir;       // the pointer in the window: css x, y, how hard it stirs the dust, turn
uniform vec4 uLast;       // the ending's last pool: css x, y, half length, strength
uniform float uLastH;     // the link's half height with room round it, css px
uniform vec4 uCandS[${MAX_CANDLES}]; // a candle: css x, y of its foot, px per metre, how far lit (0 to 1)
uniform vec4 uCandW[${MAX_CANDLES}]; // its place x, z, seed, distance from the eye
uniform int uCandN;
uniform float uQuality;   // 1 full, 0 lean (no dust in the beams)
out vec4 o;

const float BAY = ${f(PLAN.module)};
const float WALL = ${f(PLAN.wall)};
const float PI = 3.14159265;
const vec3 STONE_COL = ${v3(STONE.column)};
const vec3 DARK = ${v3(DARK)};
const vec3 FL_CORE = ${raw3(CANDLE.core)};
const vec3 FL_EDGE = ${raw3(CANDLE.edge)};
const vec3 FL_HALO = ${raw3(CANDLE.halo)};
const vec3 TAPER = ${raw3(CANDLE.taperLit)};

float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
${palette('palWarm', WARM)}
${palette('palCool', COOL)}

// The leaded pieces. One piece's colour: by its own number, leaning with its height in the window and its bay (the
// foot of a window redder, its head yellower; the other side bluer low and greener high), a few of them the other
// side's colours. side +1 the Passion wall, -1 the Nativity wall.
const vec3 PW[6] = vec3[6](${PANES_WARM.main.map(v3).join(', ')}, ${v3(PANES_WARM.main[PANES_WARM.main.length - 1])});
const vec3 PC[6] = vec3[6](${PANES_COOL.main.map(v3).join(', ')}, ${v3(PANES_COOL.main[PANES_COOL.main.length - 1])});
vec3 pane(vec2 id, float lean, float side){
  vec2 h = h22(id * vec2(1.0, 1.7) + side * 17.3);
  float g = h21(id + 91.7 + side * 5.0);
  float depth = 0.6 + 0.55 * h21(id * 1.31 + 3.3);
  float x = clamp(lean + (h.x - 0.5) * 0.74, 0.0, 0.999) * 5.0;
  if (side > 0.0) {
    if (g < ${f(PANES_WARM.flecks[0][0])}) return ${v3(PANES_WARM.flecks[0][1])} * 1.1;
    if (g < ${f(PANES_WARM.flecks[1][0])}) return ${v3(PANES_WARM.flecks[1][1])} * 0.85;
    return PW[int(x)] * depth;
  }
  if (g < ${f(PANES_COOL.flecks[0][0])}) return ${v3(PANES_COOL.flecks[0][1])};
  if (g < ${f(PANES_COOL.flecks[1][0])}) return ${v3(PANES_COOL.flecks[1][1])};
  return PC[int(x)] * depth;
}
// One cell of the leading at l (its own lengths, 0 at its middle): one piece, or two parted by a slanting lead.
// d: metres to that lead (large where there is none).
vec3 cell(vec2 id, vec2 l, vec2 cs, float b, float lean, float side, out float d){
  float hd = h21(id * 1.9 + 7.7 + side);
  vec3 a = pane(id, lean, side);
  d = 1e3;
  if (hd > 0.62) return a;
  float sg = hd < 0.31 ? 1.0 : -1.0;
  float off = (fract(hd * 37.0) - 0.5) * 0.5;
  d = (l.x * sg * 0.8 + l.y * 0.6 - off * 0.4) * min(cs.x, cs.y);
  vec3 c2 = pane(id + vec2(37.0, 11.0), lean, side);
  float t = clamp(0.5 + d / b, 0.0, 1.0);
  d = abs(d);
  return mix(a, c2, t);
}
// The pieces at p (metres on the glass), seen through a blur of b metres: courses cs.y high, the cells cs.x long
// and each course set off from the next. The mean over the blur's width is taken across the two nearest cells of
// the two nearest courses. w: metres to the nearest lead.
vec3 panes(vec2 p, vec2 cs, float b, float lean, float side, float seed, out float w){
  float fy = p.y / cs.y, r0 = floor(fy), ty = fy - r0;
  float r1 = ty < 0.5 ? r0 - 1.0 : r0 + 1.0;
  float dy = min(ty, 1.0 - ty) * cs.y;
  float wy = clamp(0.5 - dy / b, 0.0, 0.5);
  vec3 acc = vec3(0.0); float dmin = dy;
  vec2 sd = vec2(seed * 13.0, seed * 7.0);
  for (int i = 0; i < 2; i++) {
    float r = i == 0 ? r0 : r1;
    float fx = p.x / cs.x + h21(vec2(r, seed)) * 7.0, c0 = floor(fx), tx = fx - c0;
    float c1 = tx < 0.5 ? c0 - 1.0 : c0 + 1.0;
    float dx = min(tx, 1.0 - tx) * cs.x;
    float wx = clamp(0.5 - dx / b, 0.0, 0.5);
    float d0, d1;
    vec3 a = cell(vec2(c0, r) + sd, vec2(fx - c0 - 0.5, fy - r - 0.5), cs, b, lean, side, d0);
    vec3 c = cell(vec2(c1, r) + sd, vec2(fx - c1 - 0.5, fy - r - 0.5), cs, b, lean, side, d1);
    acc += mix(a, c, wx) * (i == 0 ? 1.0 - wy : wy);
    if (i == 0) dmin = min(dmin, min(dx, d0));
  }
  w = dmin;
  return acc;
}

float sdPill(vec2 p, float y0, float y1, float r){ p.y -= clamp(p.y, y0, y1); return length(p) - r; }

// One tier of one bay's glass, 12.5 m tall: a row of four lancets, three round lights, a shorter row of four, and a
// rose of ten petals round a hub with a ring of small lights. q.x along the wall from the bay's middle, q.y up from
// the tier's sill. Returns the distance to the nearest opening (metres, negative inside) and which it is.
vec2 tier(vec2 q){
  float d = 1e3, id = 0.0, a;
  float xi = clamp(floor((q.x + 3.2) / 1.6), 0.0, 3.0);
  float cx = -2.4 + 1.6 * xi;
  a = sdPill(vec2(q.x - cx, q.y), 0.75, 4.25, 0.5); if (a < d) { d = a; id = 1.0 + xi; }
  float xj = clamp(floor((q.x + 2.4) / 1.6), 0.0, 2.0);
  a = length(q - vec2(-1.6 + 1.6 * xj, 5.45)) - 0.36; if (a < d) { d = a; id = 5.0 + xj; }
  a = sdPill(vec2(q.x - cx, q.y), 6.55, 7.95, 0.5); if (a < d) { d = a; id = 8.0 + xi; }
  vec2 r = q - vec2(0.0, 10.35);
  float rr = length(r), an = atan(r.y, r.x), sec = 2.0 * PI / 10.0;
  float af = mod(an + sec * 0.5, sec) - sec * 0.5;
  vec2 pr = rr * vec2(cos(af), sin(af));
  a = sdPill(vec2(pr.y, pr.x), 0.74, 1.5, 0.21); if (a < d) { d = a; id = 12.0; }
  a = rr - 0.4; if (a < d) { d = a; id = 12.0; }
  float ag = mod(an, sec) - sec * 0.5;
  a = length(rr * vec2(cos(ag), sin(ag)) - vec2(2.03, 0.0)) - 0.15; if (a < d) { d = a; id = 12.0; }
  return vec2(d, id);
}

// The light a wall's glass lets through at (zz along the nave, h up), seen through a blur of b metres.
// side +1 the Passion wall (warm), -1 the Nativity wall (cool).
vec3 glass(float zz, float h, float b, float side){
  if (h < 2.0 || h > 28.4) return vec3(0.0);
  float k = floor((zz - uZ0) / BAY);
  float u = zz - uZ0 - (k + 0.5) * BAY;
  float j = step(15.1, h);
  float v = h - mix(2.2, 15.4, j);
  vec2 t = tier(vec2(u, v));
  b = max(b, 0.03);
  float cov = clamp(0.5 - t.x / (2.0 * b), 0.0, 1.0);
  cov = cov * cov * (3.0 - 2.0 * cov);
  if (cov <= 0.0) return vec3(0.0);
  // the openings come on, and go out, one by one
  float g = h21(vec2(k * 7.0 + t.y + side * 3.0, j * 13.0 + t.y * 1.7));
  cov *= smoothstep(0.0, 0.09, uAmt * 1.09 - g);
  // the leaded pieces: each its own colour; the blur mixes neighbours (far from the glass, to the bay's mean)
  float lean = 0.06 + 0.4 * v / 12.5 + 0.16 * j + (h21(vec2(k, 5.0 + side)) - 0.5) * 0.2;
  vec3 c;
  if (b > 0.95) {
    c = side > 0.0 ? palWarm(lean * 0.8) : palCool(lean);
  } else {
    // a little off the square, as cut glass is
    vec2 q = vec2(u + 0.1 * sin(v * 2.9 + k * 1.7) + 0.04 * sin(v * 7.1 + k), v + 0.11 * sin(u * 4.3 + k * 2.3 + j) + 0.04 * sin(u * 9.7));
    float lead;
    c = panes(q, vec2(0.6, 0.52), b, lean, side, k * 3.0 + j, lead);
    cov *= 1.0 - 0.75 * (1.0 - smoothstep(0.008, 0.02 + b * 0.8, lead)) * (0.045 / (0.045 + b));
  }
  // the saddle bars across the glass
  float bar = abs(fract(v / 0.92 + 0.2) - 0.5) * 0.92;
  cov *= 1.0 - 0.6 * (1.0 - smoothstep(0.03, 0.05 + b * 1.3, bar)) * (0.07 / (0.07 + b));
  return c * cov * 1.08;
}

// How much of a ray from P along dir (unit) the columns let through before it has gone tmax. Rows near and far.
float columnsPass(vec3 P, vec3 dir, float tmax, float pen, float selfRow, float selfK){
  float pass = 1.0;
  vec2 dh = dir.xz; float dl = length(dh);
  if (dl < 1e-4) return 1.0;
  dh /= dl;
  for (int i = 0; i < 4; i++) {
    float xc = i == 0 ? 15.0 : i == 1 ? 7.5 : i == 2 ? -7.5 : -15.0;
    float R = (i == 0 || i == 3) ? ${f(COLUMNS.side.radius)} : ${f(COLUMNS.nave.radius)};
    float tc = (xc - P.x) / dir.x;
    if (tc < 0.0 || tc > tmax) continue;
    float zc = P.z + tc * dir.z;
    float kc = floor((zc - uZ0) / BAY + 0.5);
    for (int dk = -1; dk <= 1; dk++) {
      float kk = kc + float(dk);
      if (float(i) == selfRow && kk == selfK) continue;
      vec2 c = vec2(xc, uZ0 + kk * BAY) - P.xz;
      float along = dot(c, dh);
      if (along < 0.0) continue;
      float dist = abs(c.x * dh.y - c.y * dh.x);
      float w = pen * along + 0.2;
      pass *= smoothstep(R - w, R + w, dist);
    }
  }
  return pass;
}

// The sun through the Passion side's glass at P.
vec3 sunAt(vec3 P, float extra, float selfRow, float selfK, bool shadows){
  if (uSun.x < 0.02 || uSun.y < 0.005) return vec3(0.0);
  float t = (WALL - P.x) / uSun.x;
  float h = P.y + t * uSun.y;
  if (h > 29.0) return vec3(0.0);
  vec3 c = glass(P.z + t * uSun.z, h, t * uSoft + extra, 1.0);
  if (c.r + c.g + c.b <= 0.0) return vec3(0.0);
  if (shadows) c *= columnsPass(P, uSun, t, uSoft * 2.5 + 0.012, selfRow, selfK);
  // followed across the side naves and a few metres into the central nave; beyond, the floor is left to the sky's light
  return c * uSunCol * smoothstep(4.6, 6.8, P.x);
}

// The sky through the Passion side's glass, near at hand: each bay's two tiers as soft lamps.
vec3 skyAt(vec3 P, vec3 N, float selfRow, float selfK){
  vec3 sum = vec3(0.0);
  float kc = floor((P.z - uZ0) / BAY);
  for (int dk = -1; dk <= 1; dk++) {
    float k = kc + float(dk);
    float zc = uZ0 + (k + 0.5) * BAY;
    // the columns' shadows in a bay's light: found once, toward the bay's middle, for both its tiers
    vec3 Lb = vec3(WALL, 14.0, zc) - P;
    float pass = columnsPass(P, normalize(Lb), length(Lb), 0.3, selfRow, selfK);
    for (int j = 0; j < 2; j++) {
      float g = h21(vec2(k * 7.0 + 15.0, float(j) * 13.0 + 20.4));
      float on = 0.25 + 0.75 * smoothstep(0.0, 0.2, uAmt * 1.2 - g);
      vec3 C = vec3(WALL, j == 0 ? 8.0 : 21.5, zc);
      vec3 L = C - P;
      float d2 = dot(L, L) + 6.0;
      vec3 l = L / sqrt(d2);
      float cr = max(dot(N, l) * 0.85 + 0.15, 0.0);
      float ce = max(-l.x, 0.0);
      float bayShift = (h21(vec2(k, 6.0)) - 0.5) * 0.22;
      vec3 col = palWarm((j == 0 ? 0.16 : 0.5) + bayShift);
      sum += col * on * cr * ce * ce * pass * 10.0 / (PI * d2);
    }
  }
  return sum * uSky;
}

vec3 candleLight(vec3 P, vec3 N){
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_CANDLES}; i++) {
    if (i >= uCandN) break;
    float k = uCandS[i].w;
    if (k <= 0.0) continue;
    float s = uCandW[i].z;
    vec3 C = vec3(uCandW[i].x, 0.5, uCandW[i].y);
    vec3 L = C - P; float d2 = dot(L, L);
    float fl = 0.86 + 0.09 * sin(uTime * (7.3 + 3.0 * s) + s * 40.0) + 0.05 * sin(uTime * (13.1 + 5.0 * s));
    sum += FL_EDGE * vec3(1.0, 0.72, 0.45) * k * fl * max(dot(N, L) / sqrt(d2 + 1e-4) * 0.8 + 0.2, 0.0) * 0.2 / (d2 * (1.0 + d2 * 0.35) + 0.12);
  }
  return sum;
}

// A column of a row. Returns the distance along the ray, or 1e9.
float column(vec3 ro, vec3 rd, vec2 c, float R, out vec3 n){
  n = vec3(0.0, 1.0, 0.0);
  vec2 oc = ro.xz - c; float a = dot(rd.xz, rd.xz);
  if (a < 1e-8) return 1e9;
  float b = dot(oc, rd.xz);
  float cs = dot(oc, oc) - R * R, ds = b * b - a * cs;
  if (ds < 0.0) return 1e9;
  float ts = (-b - sqrt(ds)) / a;
  if (ts <= 0.0 || ro.y + ts * rd.y < 0.0) return 1e9;
  vec2 q = (oc + rd.xz * ts) / R; n = vec3(q.x, 0.0, q.y);
  return ts;
}

// The star section's relief at an angle: 0 in a hollow, 1 on a point; sides hollowed as parabolas.
float star(float phi, float points){ float s = abs(fract(phi * points / (2.0 * PI)) * 2.0 - 1.0); return s * s; }
// The double twist: the same star turning to the right and to the left as it rises; the column is what both share,
// so the points double as the two part.
float relief(float phi, float y, float points){
  float tw = min(y / 2.6, 1.0) * PI / (2.0 * points) + max(y - 2.6, 0.0) * 0.02;
  return min(star(phi + tw, points), star(phi - tw, points));
}

vec3 tone(vec3 c){
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  if (L <= 1e-6) return max(c, 0.0);
  float Ld = 1.0 - exp(-L * 1.25);
  c *= Ld / L;
  float m = max(c.r, max(c.g, c.b));
  if (m > 1.0) c = mix(vec3(Ld), c, clamp((1.0 - Ld) / (m - Ld), 0.0, 1.0));
  return c;
}

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRegH - gl_FragCoord.y) / uPx + uOrg;
  vec2 win = uWin;
  float dither = (h21(gl_FragCoord.xy + 17.0) + h21(gl_FragCoord.xy * 1.37 + 71.3) - 1.0) / 255.0;

  // the door's edge: the dark has come in from the left as far as it; beyond it is the page's day (the box is cut there)
  float edge = uDoor.x + (css.y - win.y * 0.5) * uDoor.y;
  if (uDoor.z > 0.5 && css.x > edge + 3.0) { o = vec4(pow(DARK, vec3(1.0 / 2.2)), 1.0); return; }

  vec2 pc = css - win * 0.5;
  vec3 rd = normalize(uR * pc.x - uU * pc.y + uF * uFocal);
  vec3 ro = uCam;

  // what the ray meets
  float tHit = 1e9; vec3 N = vec3(0.0, 1.0, 0.0); float kind = 0.0, hRow = -1.0, hK = -99.0; vec2 hc = vec2(0.0); float hPts = 8.0, hR = 1.0;
  if (rd.y < -1e-4) { tHit = -ro.y / rd.y; kind = 1.0; }
  for (int i = 0; i < 4; i++) {
    float xc = i == 0 ? 15.0 : i == 1 ? 7.5 : i == 2 ? -7.5 : -15.0;
    bool sideRow = (i == 0 || i == 3);
    float R = sideRow ? ${f(COLUMNS.side.radius)} : ${f(COLUMNS.nave.radius)};
    if (abs(rd.x) < 1e-5) continue;
    float ta = (xc - R - ro.x) / rd.x, tb = (xc + R - ro.x) / rd.x;
    float t0 = max(min(ta, tb), 0.0), t1 = min(max(ta, tb), tHit);
    if (t1 <= t0) continue;
    float za = ro.z + t0 * rd.z, zb = ro.z + t1 * rd.z;
    float k0 = floor((min(za, zb) - R - uZ0) / BAY + 0.5), k1 = floor((max(za, zb) + R - uZ0) / BAY + 0.5);
    float kStart = rd.z >= 0.0 ? k0 : k1, kStep = rd.z >= 0.0 ? 1.0 : -1.0;
    for (int s = 0; s < 5; s++) {
      float k = kStart + kStep * float(s);
      if (k < k0 || k > k1) break;
      vec3 n;
      vec2 c = vec2(xc, uZ0 + k * BAY);
      float t = column(ro, rd, c, R, n);
      if (t < tHit) { tHit = t; N = n; kind = 2.0; hRow = float(i); hK = k; hc = c; hPts = sideRow ? ${f(COLUMNS.side.points)} : ${f(COLUMNS.nave.points)}; hR = R; break; }
    }
  }

  vec3 col = vec3(0.0);
  vec3 P = ro + rd * min(tHit, 400.0);
  float aaw = max(tHit, 0.5) / (uFocal * uPx); // a canvas pixel's width at the hit, metres
  if (kind > 0.5) {
    vec3 alb; float occ = 1.0, line = 0.0;
    if (kind < 1.5) {
      // the floor: big slabs, their joints barely there, a slow mottle
      vec2 g = P.xz / 1.5 + vec2(0.31, 0.17);
      vec2 gf = abs(fract(g) - 0.5);
      float jw = max(aaw / 1.5 * 1.2, 0.003);
      float joint = 1.0 - smoothstep(0.5 - jw * 2.0, 0.5 - jw * 0.6, max(gf.x, gf.y));
      float fade = clamp(0.012 / (aaw + 1e-5), 0.0, 1.0);
      float slab = h21(floor(g));
      alb = vec3(0.3, 0.295, 0.28) * (0.95 + 0.07 * slab + 0.08 * (vnoise(P.xz * 3.1) - 0.5) * fade);
      line = (1.0 - joint) * 0.13 * fade;
      // where a column stands
      for (int i = 0; i < 2; i++) {
        float xc = P.x > 11.25 ? 15.0 : 7.5; if (i == 1) xc = P.x > 11.25 ? 7.5 : (P.x > 0.0 ? 15.0 : -7.5);
        float R = abs(xc) > 10.0 ? ${f(COLUMNS.side.radius)} : ${f(COLUMNS.nave.radius)};
        float kc = floor((P.z - uZ0) / BAY + 0.5);
        float d = length(P.xz - vec2(xc, uZ0 + kc * BAY)) - R;
        occ *= 0.45 + 0.55 * smoothstep(0.0, 0.5, d);
        line = max(line, (1.0 - smoothstep(0.0, aaw * 2.0 + 0.004, abs(d))) * 0.35);
      }
    } else {
      // a column: the star's points and hollows, and the fine lines of both
      vec2 q = P.xz - hc; float phi = atan(q.y, q.x);
      float hb = hPts > 7.0 ? ${f(COLUMNS.nave.base)} : ${f(COLUMNS.side.base)};
      float y = max(P.y - hb, 0.0); // the base keeps the plain star; the twist starts above it
      float e = 0.5 / hPts * 0.12;
      float r0 = relief(phi, y, hPts), r1 = relief(phi + e, y, hPts), r2 = relief(phi - e, y, hPts);
      float slope = (r1 - r2) / (2.0 * e);
      float turn = -slope * 0.045;
      float ca = cos(turn), sa = sin(turn);
      N = normalize(vec3(N.x * ca - N.z * sa, 0.0, N.x * sa + N.z * ca));
      alb = STONE_COL * 1.25 * (0.86 + 0.16 * r0) * (0.96 + 0.08 * vnoise(vec2(phi * 5.0, P.y * 2.3)));
      float per = 2.0 * PI * hR / hPts; // a point's width round the shaft, metres
      float lw = clamp(aaw * 1.6 / per, 0.004, 0.2);
      float arris = smoothstep(1.0 - lw * 2.4, 1.0 - lw * 0.6, r0) + (1.0 - smoothstep(lw * 0.3, lw * 1.6, r0)) * 0.7;
      line = arris * 0.34 * clamp(per * 0.12 / aaw, 0.0, 1.0);
      // the drums' joints, and the base's top edge (its height is sourced; its moulding is not, so it is a line)
      float dj = abs(fract(P.y / 1.6 + 0.31) - 0.5) * 1.6;
      if (P.y > hb + 0.2) line = max(line, (1.0 - smoothstep(0.0, aaw * 1.6 + 0.003, dj)) * 0.22);
      line = max(line, (1.0 - smoothstep(0.0, aaw * 1.8 + 0.004, abs(P.y - hb))) * 0.4);
      occ = 0.55 + 0.45 * smoothstep(0.0, 0.7, P.y);
    }
    vec3 E = vec3(0.0);
    float ns = dot(N, uSun);
    if (ns > 0.0) E += sunAt(P + N * 0.01, kind < 1.5 ? 1.1 * aaw / max(-rd.y, 0.04) : aaw, hRow, hK, true) * ns;
    E += skyAt(P, N, hRow, hK);
    {
      // the Nativity side's sky light: from the left and above, in soft pools opposite its bays, the columns' shadows in it
      float zb = (P.z - uZ0) / BAY;
      float bay = 0.5 + 0.5 * cos(2.0 * PI * zb); bay = mix(0.4 + 0.6 * bay * bay, 0.62, smoothstep(8.0, 20.0, tHit));
      float hue = 0.1 + 0.3 * (0.5 + 0.5 * sin(zb * 0.9 + 1.3)) + 0.25 * clamp(P.y / 6.0, 0.0, 1.0);
      float face = max(-N.x * 0.72 + N.y * 0.42 + 0.3, 0.0);
      float reach = exp(-max(tHit - 3.0, 0.0) / 9.5) / (1.0 + max(P.x + WALL, 0.0) * 0.045) * 2.25;
      // its pieces' colours, far from their glass: soft patches of blue, sea green and green, a few yellow and orange
      float sN = P.x + WALL, wl;
      vec3 cN = mix(palCool(hue), panes(vec2(P.z - sN * 0.12 - uZ0, P.y + sN * 0.45), vec2(2.3, 1.9), 1.5, hue, -1.0, 4.0, wl) * 1.15, 0.62);
      E += cN * face * bay * reach * uSky * 0.97 * columnsPass(P, normalize(vec3(-1.0, 0.45, 0.12)), 60.0, 0.12, hRow, hK);
    }
    if (kind > 1.5) {
      // the lit floor throws its colour back up the column's foot
      vec3 Fp = vec3(P.x + N.x * (0.5 + P.y * 0.7), 0.0, P.z + N.z * (0.5 + P.y * 0.7));
      E += sunAt(Fp, 0.5, -1.0, -99.0, false) * uSun.y * 0.34 / (1.0 + P.y * 0.55);
    }
    E *= uGain;
    // the pointer, resting: the stone there steps into the light
    if (uPtr.w > 0.5) {
      float d = length(P - vec3(uPtr.x, 0.0, uPtr.y));
      float w = exp(-d * d / 0.55);
      E *= 1.0 + 1.5 * uPtr.z * w;
      E += vec3(0.05, 0.045, 0.036) * uPtr.z * w * uGain;
    }
    E += candleLight(P, N);
    // the ending's last pool: the feet of two lancets and a round light lying long on the floor, the link standing in
    // the nearer one. Under the link's words it is the glass's deep red (light ink reads on it); toward its ends,
    // orange and amber. uLast.z is its half length; the link's own half height comes with the strength's sign-free
    // partner in uLastH.
    vec3 pool = vec3(0.0);
    if (uLast.w > 0.0) {
      vec2 q = (css - uLast.xy) / uLast.z;
      q.x += q.y * 0.7;
      float hh = uLastH / uLast.z;
      float d1 = sdPill(vec2(q.y, q.x), -1.0 + hh, 1.0 - hh, hh);
      float d2 = sdPill(vec2(q.y + hh * 2.55, q.x - 0.3), -0.62, 0.62, hh * 0.62);
      float d3 = length(vec2(q.x + 0.62, q.y + hh * 2.5)) - hh * 0.6;
      float edge = 0.035;
      float c1 = smoothstep(edge, -edge, d1), c2 = smoothstep(edge, -edge, min(d2, d3));
      float wl;
      vec3 pc = panes(vec2(q.x * 2.3 + 0.4 * q.y / hh, q.y / hh * 0.5) + 3.0, vec2(0.62, 0.52), 0.05, 0.3, 1.0, 21.0, wl);
      float lum = dot(pc, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = mix(palWarm(0.2 + 0.3 * smoothstep(0.45, 1.0, abs(q.x))), pc, 0.55) * (0.8 + 0.6 * lum);
      // the red under the words, one tone with its pieces only just told apart
      vec3 deep = mix(palWarm(0.0), pc, 0.25) * (0.3 + 0.08 * lum);
      vec3 main = mix(deep, warm * 1.5, smoothstep(0.22, 0.86, abs(q.x - q.y * 0.7)));
      pool = (main * c1 + warm * 1.35 * c2) * uLast.w;
    }
    // (once the interior has gone dark the pool lies whole where the link has gone: no unseen column's foot cuts it)
    float gone = 1.0 - uGain;
    if (kind < 1.5) col = alb * (E * occ + pool * mix(occ, 1.0, gone)) * (1.0 - line * (1.0 - 0.7 * gone));
    else col = alb * E * occ * (1.0 - line) + pool * 0.29 * gone;
    col *= exp(-max(tHit - 24.0, 0.0) / 11.0);
  }

  // the air: the sun's beams in the dust, and motes crossing them
  float tEnd = min(tHit, 22.0);
  if (uQuality > 0.5 && uSunCol.r + uSunCol.g > 0.001) {
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 air = vec3(0.0);
    const int NS = 5;
    float st = tEnd / float(NS);
    for (int i = 0; i < NS; i++) {
      vec3 Q = ro + rd * (st * (float(i) + jit));
      float dust = 0.6 + 0.8 * vnoise(Q.xz * 0.5 + vec2(uTime * 0.03, Q.y * 0.6 - uTime * 0.012));
      air += sunAt(Q, 1.3, -1.0, -99.0, true) * dust * smoothstep(6.4, 9.0, Q.x);
    }
    float ph = 0.55 + 1.3 * pow(max(dot(rd, uSun), 0.0), 3.0);
    col += air * st * 0.0008 * ph * uGain;
  }
  // motes: three depths of them, drifting on the air, stirred by the pointer
  for (int L = 0; L < 3; L++) {
    float dL = L == 0 ? 1.5 : L == 1 ? 2.7 : 4.6;
    float tm = dL / max(dot(rd, uF), 0.2);
    if (tm > tHit - 0.05) continue;
    vec3 Q = ro + rd * tm;
    vec2 pl = vec2(dot(Q - ro, uR), dot(Q - ro, uU));
    vec2 qv = (css - uStir.xy) * dL / uFocal;
    float w = uStir.z * exp(-dot(qv, qv) / (0.45 * 0.45 + 0.1 * dL));
    float ang = w * (1.4 + 0.5 * float(L)) + uStir.w * w;
    vec2 rot = vec2(qv.x * cos(ang) - qv.y * sin(ang), qv.x * sin(ang) + qv.y * cos(ang));
    pl += (rot - qv) * 0.9;
    float fl = float(L);
    pl += vec2(uTime * (0.016 + 0.007 * fl), -uTime * (0.006 + 0.004 * fl)) + vec2(sin(uTime * 0.21 + fl * 2.0), cos(uTime * 0.17 + fl)) * 0.03;
    float cs = 0.2 + 0.07 * fl;
    vec2 cell = floor(pl / cs);
    vec2 hh = h22(cell + fl * 31.7);
    if (hh.x < 0.5) continue;
    vec2 pos = (0.2 + 0.6 * h22(cell * 1.31 + 7.7 + fl)) ;
    float dpx = length((fract(pl / cs) - pos) * cs) * uFocal / dL; // css px
    float r = 0.75 + 0.9 * hh.y;
    float m = smoothstep(r, r * 0.25, dpx);
    if (m <= 0.0) continue;
    vec3 Lm = sunAt(Q, 0.12, -1.0, -99.0, true) * 0.55 + skyAt(Q, normalize(-rd), -1.0, -99.0) * 0.5 + palCool(0.3) * uSky * 0.05;
    float tw = 0.6 + 0.4 * sin(uTime * (0.7 + 1.9 * hh.y) + hh.x * 30.0);
    col += Lm * m * tw * 0.42 * uGain;
  }

  // the visitor's candles: a taper standing on the floor, and its flame (after the room's candle scene)
  float aa = 0.7 / uPx;
  for (int i = 0; i < ${MAX_CANDLES}; i++) {
    if (i >= uCandN) break;
    vec4 cs = uCandS[i]; vec4 cw = uCandW[i];
    if (cs.w <= 0.0 || cw.w > tHit + 0.3) continue;
    float sc = cs.z; float k = cs.w; float seed = cw.z;
    float TL = 0.42 * sc, TW = max(0.026 * sc, 1.6), H = max(0.105 * sc, 7.0);
    vec2 p = vec2(css.x - cs.x, cs.y - css.y); // up from the foot
    if (abs(p.x) > H * 1.6 || p.y < -2.0 || p.y > TL + H * 2.4) continue;
    // the taper
    float dT = max(abs(p.x) - TW * 0.5, max(-p.y, p.y - TL));
    float covT = smoothstep(aa, -aa, dT);
    float up = clamp(p.y / TL, 0.0, 1.0);
    vec3 wax = TAPER * (0.05 + 0.5 * k * pow(up, 2.2)) * (0.55 + 0.45 * sqrt(max(1.0 - pow(p.x / (TW * 0.5), 2.0), 0.0)));
    col = mix(col, wax, covT);
    // the flame
    vec2 u = vec2(p.x, p.y - TL - H * 0.1) / H;
    float grow = k * k * (3.0 - 2.0 * k);
    float hf = (0.92 + 0.07 * sin(uTime * (2.9 + 3.7 * fract(seed * 13.7)) + seed * 9.0) + 0.05 * sin(uTime * (6.1 + 5.3 * fract(seed * 29.3)) + seed * 23.0)) * mix(0.16, 1.0, grow);
    float sway = 0.05 * sin(uTime * (1.3 + fract(seed * 7.1)) + seed * 50.0) + 0.03 * sin(uTime * 3.7 + seed * 11.0);
    float yy = u.y / hf;
    float yc = clamp(yy, 0.0, 1.25);
    float cx = sway * pow(yc, 1.55) * hf + 0.014 * sin(yy * 6.5 - uTime * (8.0 + 5.0 * fract(seed * 3.3))) * yc * yc;
    float Wm = (0.145 + 0.06 * fract(seed * 5.37)) * mix(0.6, 1.0, grow);
    float fsh = sqrt(max(yy + 0.05, 0.0)) * pow(max(1.0 - yy, 0.0), 1.25) / 0.39;
    float hw = Wm * fsh;
    float dx = abs(u.x - cx) - hw;
    float d = max(dx * (1.0 - 0.35 * smoothstep(0.5, 1.0, yy)), max(yy - 1.0, -0.05 - yy) * hf) * H;
    float cov = smoothstep(aa, -aa, d);
    float e = clamp(-dx / max(hw, 1e-4), 0.0, 1.0);
    float body = smoothstep(0.02, 0.3, yy);
    float core = smoothstep(0.02, 0.5, e) * body * (1.0 - 0.45 * smoothstep(0.72, 1.0, yy));
    vec3 fc = mix(FL_EDGE, FL_CORE, core);
    fc = mix(FL_EDGE * vec3(0.82, 0.45, 0.2), fc, smoothstep(0.0, 0.22, e * 0.6 + body * 0.5));
    vec3 em = fc * cov * (0.16 + 0.84 * body);
    float foot = cov * (1.0 - smoothstep(0.03, 0.27, yy));
    em += vec3(0.1, 0.24, 0.95) * 0.55 * foot * (0.35 + 0.65 * (1.0 - e));
    float dn = max(d, 0.0) / H;
    float rr = length(vec2(u.x - cx * 0.5, (u.y - 0.45 * hf) * 0.72));
    vec3 halo = (FL_HALO * 0.9 * exp(-dn / 0.075) + FL_HALO * vec3(0.5, 0.2, 0.08) * 0.42 / (1.0 + 16.0 * rr * rr)) * smoothstep(1.45, 0.6, rr) * (1.0 - cov) * grow;
    col = col * (1.0 - cov * min(1.0, k * 3.0)) + (em + halo) * min(1.0, 0.35 + k * 2.0);
  }

  col = tone(col) + DARK;
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  // the door's edge: the jamb's own shade just inside it
  if (uDoor.z > 0.5) col *= 1.0 - 0.55 * exp(-max(edge - css.x, 0.0) / 70.0);
  o = vec4(col + dither, 1.0);
}`;
