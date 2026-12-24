// Used in ink mode (PlanRenderer(canvas, true)) under the drafted plan of _library-ink.ts: only the light is drawn
// here then (the lamps, their pools, each desk's amber wash as its lamps come on); the full rendering below is kept.
// The La Trobe Reading Room from above, lights only: the passage at the end of the library section.
//
// SOURCES (October 3, 2026). The room's geometry (G, tables(), lamps() below; the walls in _library-ink.ts) is measured
// from the architects' own contract drawing of the furniture, traced in code by measurement, not copied:
//  1. Bates Peebles & Smart, "Public Library, Museums, and National Galleries of Victoria. Fittings in New Reading
//     Room [desks and chairs in Domed Reading Room]", contract drawing dated 7 June 1912 (signed by the shopfitter
//     Thomas S. Gill), ink and wash on linen, 71.9 x 69.0 cm, scale 8 ft to 1 in. State Library Victoria, Pictures
//     Collection, H2010.69/64 (LTAD 164). Out of copyright; "No copyright restrictions apply."
//     Record: https://find.slv.vic.gov.au/discovery/fulldisplay?docid=alma9923370503607636&vid=61SLV_INST:SLV
//     Image: https://viewer.slv.vic.gov.au/?entity=IE7364871 (IIIF, 6717 x 7000 px).
//     Measured on the scan at the sheet's scale (7.73 px per foot at 1679 px wide; the sheet's own figures check it:
//     the long desks are written 4'-3½" wide and measure 4.3 ft): the room's inner faces 440 px from the centre, so
//     113.8 ft across the flats, which is the dome's 114 ft (source 3); the plan unit here is that inner apothem, 57 ft.
//  2. Troedel & Cooper (lithographers) for Bates Peebles & Smart, "Plan of Reading Room. Showing main classification of
//     Books", ca. 1913, State Library Victoria H38840/15 (out of copyright): the main entrance is the west door, from
//     the staircase up from the Swanston Street foyer; the central dais is the supervisor's.
//     https://find.slv.vic.gov.au/discovery/fulldisplay?docid=alma9923371343607636&vid=61SLV_INST:SLV
//  3. State Library Victoria, "History of the State Library: the Dome" (research guide):
//     https://guides.slv.vic.gov.au/slvhistory/dome : the dome 114 ft across and 114 ft high; the annulus round the
//     octagon 16 ft wide; basement, ground floor, the first-floor reading room and four gallery levels. Miles Lewis,
//     "The Dome", La Trobe Journal 72 (Spring 2003): 34.75 m across and high (the Victorian Heritage Register entry,
//     H1497, gives the span as 35.5 m: the 1912 drawing agrees with 34.75 m across the flats).
//     https://latrobejournal.slv.vic.gov.au/latrobejournal/issue/latrobe-72/t1-g-t6.html
//  4. State Library Victoria, "La Trobe Reading Room" (https://www.slv.vic.gov.au/visit/our-magnificent-spaces/la-trobe-reading-room):
//     opened 1913, six storeys high, 320 readers, radiating desks with green glass shades.
//  5. Orientation: the 1912 sheet's north point lies along the building's axis (north to the left, the Swanston
//     Street entrance at the foot); the city grid, and so the building, runs about 20° west of true north
//     (Swanston Street's bearing 340°/160° in OpenStreetMap, © OpenStreetMap contributors, ODbL, read October 3, 2026).
// What the 1912 drawing shows and is drawn here: eight long double desks on the rays to the room's corners, 13 seats a
// side; three tables of six in each wedge between them, all pointing at the dais (one on the wedge's centre line, two
// further out 7.9° either side of it); the octagonal dais 15½ ft across with two flights of steps, on its north and
// south faces, and its counter round an inner desk; the walls: a heavy wall with a central door on each of the four
// main faces, a thin wall with a pier at its middle and a door at each end on the four diagonal faces, the 16 ft
// annulus behind, and the outer wall with its windows. Not on the drawing, so not from it: where the lamps stand on
// each desk (a post of two shades every second seat, as Jack's photographs show), the shelving's depth, the
// galleries' line (dashed). Lamps and colours are from the photographs.
//
// Colours are sampled from Jack's edits' pixels (Untitled-32, -30, -37: the amber strip's mean and brightest tenth,
// the lit shades', the blue-teal floor's, the wood's).
//
// Rendering: the room's still light (the strips, the desks they light, the floor's sheen, chairs, shelves) and
// its reflectance are drawn once per size into two half-float targets; each frame adds the lamps' light on the
// desks (instanced soft pools into a half-resolution light buffer, multiplied by the reflectance, so a lamp
// coming on reveals the leather panels and the chairs under it) and the shades themselves, then a bloom chain,
// a filmic shoulder, a vignette to black well inside the canvas edge, and a dither. Device resolution.
//
// Lamps: a handful lit at rest (readers in the room), and now and then one goes out and another comes on
// elsewhere, on the plan's own clock. Lamps near the pointer (or the keyboard focus, or a touch drag) warm up
// with a flicker, bloom and throw a pool on the desk, stay on some seconds after the pointer leaves, then go
// out one at a time, unevenly, the filament dimming orange.

export interface Lamp {
  /** plan units: the octagon's apothem is 1, y up */
  x: number;
  y: number;
  /** unit vector from the shade toward its pool (outward from the desk's spine) */
  dx: number;
  dy: number;
  kind: 0 | 1 | 2; // long desk, wedge table, dais
  /** the desk's (kind 0: its ray is 22.5° + k·45°) or the wedge's (kinds 1, 2: its centre line is k·45°) number */
  k: number;
  /** its number within that desk, wedge's tables (table t: 4t .. 4t + 3) or dais face */
  j: number;
}

const D = Math.PI / 180;
// Geometry, plan units: 1 is the room's inner apothem, 57 ft (114 ft across the flats, the dome's diameter), y up.
// The page shows the room as the 1912 sheet does: east up, north to the left, the west door (from Swanston Street) at
// the foot. Every figure below is measured from that sheet (SOURCES 1).
export const G = {
  // the long desks: eight, centred on the rays to the room's corners (22.5° + k·45°), 4'-3½" wide, 13 seats a side
  spokeIn: 0.215,
  spokeOut: 0.94,
  /** the canted outer end's point */
  spokeTip: 0.962,
  deskHalf: 0.0377,
  spine: 0.0062,
  /** where the first seat begins along the desk, and the seat's length (2.99 ft) */
  seat0: 0.245,
  seat: 0.0524,
  seats: 13,
  // the tables: three to each wedge, each for six, all pointing at the dais
  tableIn: 0.587,
  tableOut: 0.813,
  /** the outer two tables stand this far either side of the wedge's centre line, degrees */
  tableOutDeg: 7.9,
  tableHalfLen: 0.08,
  tableHalf: 0.038,
  // the dais, 15½ ft across the flats, its steps on the north and south faces (the plan's 180° and 0°)
  dais: 0.1355,
  // the room's wall (inner face at 1); the doors in the four main faces; the annulus's outer wall
  wallOut: 1.0727,
  door: 0.075,
  outerIn: 1.3136,
  outerOut: 1.386,
};

export interface Table {
  /** centre, plan units */
  x: number;
  y: number;
  /** its long axis's direction (toward the dais from its outer end), degrees */
  deg: number;
  /** wedge (centre line k·45°) and table (0 the inner one on the centre line, 1 and 2 the outer ones) */
  k: number;
  t: number;
}

/** The 24 tables: in each wedge one on the centre line and two further out, all radial. */
export function tables(): Table[] {
  const out: Table[] = [];
  for (let k = 0; k < 8; k++) {
    const b = k * 45;
    const place = (r: number, deg: number, t: number) => out.push({ x: r * Math.cos(deg * D), y: r * Math.sin(deg * D), deg, k, t });
    place(G.tableIn, b, 0);
    place(G.tableOut, b - G.tableOutDeg, 1);
    place(G.tableOut, b + G.tableOutDeg, 2);
  }
  return out;
}

export interface Station {
  x: number;
  y: number;
  /** which way the lens looked, degrees (plan angle, y up) */
  dir: number;
  level: 'gallery' | 'floor';
}
const station = (r: number, deg: number, turn: number, level: Station['level']): Station => {
  const x = r * Math.cos(deg * D);
  const y = r * Math.sin(deg * D);
  // `turn`: degrees to the left of looking straight at the dais
  return { x, y, dir: (Math.atan2(-y, -x) / D) + turn, level };
};

/** Where people and the camera were, plan units: one source for the drawn plan, the rail's plan and the views
 *  (_library-views.ts says how each was read from the photographs against the 1912 plan; approximate). */
export const PLACES = {
  /** the lone reader: the north side of the table on the west wedge's centre line, a third of the way in from its end */
  reader: { x: -0.06, y: -(G.tableIn + 0.03) },
  /** the sleeper: the outer end of the table on the north wedge's centre line, its west side */
  sleeper: { x: -(G.tableIn + 0.05), y: -0.06 },
  /** the lone reader from above (Untitled-32, and Untitled-6 nine seconds before): the first gallery over the west
   *  wall, a little south of the door (fitted at the wall's face, drawn at the gallery's edge) */
  gallery: station(0.95, -80, 8, 'gallery'),
  /** the reader under the lamps (Untitled-37): on the floor, a little to the left and nearer her table */
  floor: station(0.95, -86, 14, 'floor'),
  /** the sleeper (Untitled-30, Untitled-7 as shot): the gallery over the north door, straight behind him */
  sleeperGallery: station(0.95, 180, 0, 'gallery'),
};

/** Every lamp in the room, in plan units. */
export function lamps(): Lamp[] {
  const out: Lamp[] = [];
  const T = tables();
  for (let k = 0; k < 8; k++) {
    // the long desk on the ray to the corner (22.5° + k·45°): a post every second seat, a shade each side
    const a = (22.5 + k * 45) * D;
    const d = [Math.cos(a), Math.sin(a)];
    const n = [-Math.sin(a), Math.cos(a)];
    let j = 0;
    for (let b = 2; b < G.seats; b += 2) {
      const u = G.seat0 + G.seat * b;
      for (const s of [-1, 1]) out.push({ x: d[0] * u + n[0] * s * 0.0165, y: d[1] * u + n[1] * s * 0.0165, dx: n[0] * s, dy: n[1] * s, kind: 0, k, j: j++ });
    }
    // the wedge's three tables (centre line k·45°): two posts on each, a shade either side of each post
    j = 0;
    for (const tb of T.filter((t) => t.k === k)) {
      const e = [Math.cos(tb.deg * D), Math.sin(tb.deg * D)];
      const m = [-Math.sin(tb.deg * D), Math.cos(tb.deg * D)];
      for (const du of [-0.04, 0.04]) {
        for (const s of [-1, 1]) out.push({ x: tb.x + e[0] * du + m[0] * s * 0.0145, y: tb.y + e[1] * du + m[1] * s * 0.0145, dx: m[0] * s, dy: m[1] * s, kind: 1, k, j: j++ });
      }
    }
    // the dais: a pair on each face near its rim, but not on the two faces with the steps (0° and 180°)
    if (k === 0 || k === 4) continue;
    const e = [Math.cos(k * 45 * D), Math.sin(k * 45 * D)];
    const m = [-Math.sin(k * 45 * D), Math.cos(k * 45 * D)];
    j = 0;
    for (const t of [-0.026, 0.026]) {
      const r = G.dais - 0.02;
      out.push({ x: e[0] * r + m[0] * t, y: e[1] * r + m[1] * t, dx: e[0], dy: e[1], kind: 2, k, j: j++ });
    }
  }
  return out;
}

// --- colours (sRGB hex sampled from the photographs, used linear) ---------------------------------------
const lin = (hex: string): [number, number, number] => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
};
export const COLOURS = {
  amber: lin('#e47327'), // Untitled-32's lit strip, mean
  amberHot: lin('#fead4d'), // its brightest tenth
  emerald: lin('#29c969'), // the lit shades, mean (Untitled-32, -37)
  emeraldHot: lin('#5ff99e'), // their brightest tenth
  floor: lin('#0e1217'), // the floor, mean (Untitled-32)
  floorTeal: lin('#12191a'), // the floor in Untitled-30
  wood: lin('#522419'), // the desks' wood (Untitled-32)
};

// --- shaders ------------------------------------------------------------------------------------------------
const VS_FULL = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;

// The still room: emission (location 0) and reflectance for the lamps' light (location 1).
const FS_STATIC = `#version 300 es
precision highp float;
uniform vec2 uCenter;
uniform float uScale;
uniform vec3 uAmber, uAmberHot, uFloor, uFloorTeal, uWood;
uniform float uInk;     // 1: the light only, under the drafted plan (_library-ink.ts)
layout(location=0) out vec4 oEmit;
layout(location=1) out vec4 oAlb;
const float D = 0.017453293;
float h11(float x){ return fract(sin(x*127.1+11.3)*43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
// a box mask (half sizes hs) with a soft edge of w
float box(vec2 q, vec2 hs, float w){ vec2 d = abs(q)-hs; return 1.0 - smoothstep(-w, w, max(d.x,d.y)); }
float octR(vec2 p){ return max(max(abs(p.x),abs(p.y)), (abs(p.x)+abs(p.y))*0.70710678); }

void main(){
  vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
  float px = 1.0/uScale;
  float aa = 1.2*px;
  float ro = octR(p);
  float a = atan(p.y, p.x);
  vec3 E = vec3(0.0);
  vec3 A = vec3(0.0);
  float inside = 1.0 - smoothstep(0.80, 0.975, ro);

  // the floor: blue-teal sheen, a little brighter toward the middle of the room
  float fr = clamp(ro/0.95, 0.0, 1.0);
  vec3 floorE = mix(uFloorTeal, uFloor, fr) * (0.65 + 0.8*(1.0-fr*fr)*(1.0-fr*fr));
  E += floorE * inside;
  A += vec3(0.05,0.07,0.08) * inside;

  // --- the spoke desk nearest this pixel (they run to the corners, 22.5° + k·45°) ---
  float k = floor((a - 22.5*D)/(45.0*D) + 0.5);
  float th = 22.5*D + k*45.0*D;
  vec2 dv = vec2(cos(th), sin(th));
  vec2 nv = vec2(-sin(th), cos(th));
  vec2 q = vec2(dot(p,dv), dot(p,nv));
  float u = q.x, v = abs(q.y), side = sign(q.y);
  float kk = mod(k+8.0, 8.0);
  float lit = 0.82 + 0.3*h11(kk);                     // each desk's strip a little different
  float u0 = ${G.spokeIn.toFixed(4)}, u1 = ${G.spokeOut.toFixed(4)};
  float W = ${G.deskHalf.toFixed(4)}, SP = ${G.spine.toFixed(4)}, SEAT = ${G.seat.toFixed(4)}, S0 = ${G.seat0.toFixed(4)};
  float along = smoothstep(u0-aa, u0+aa, u) * (1.0 - smoothstep(u1-aa, u1+aa, u));
  float alongSoft = smoothstep(u0-0.03, u0+0.02, u) * (1.0 - smoothstep(u1-0.02, u1+0.04, u));
  float onDesk = along * (1.0 - smoothstep(W-aa, W+aa, v));
  // the partition's panels: wood stiles every second seat dim the strip between them
  float pu = fract((u-S0)/(2.0*SEAT));
  float panel = 0.72 + 0.28*smoothstep(0.0,0.12,pu)*(1.0-smoothstep(0.88,1.0,pu));
  float stripI = lit * panel * alongSoft;
  // the seat's leather inlay on the desk top, framed by wood
  float fs = fract((u-S0)/SEAT);
  float inlay = box(vec2((fs-0.5)*SEAT, v-0.0215), vec2(0.40*SEAT, 0.0095), aa) * step(S0, u) * step(u, S0 + ${(G.seat * G.seats).toFixed(4)});
  float spineM = 1.0 - smoothstep(SP-aa, SP+aa, v);
  // light from the strip on the desk top, falling off away from the partition
  float fall = exp(-max(v-SP,0.0)/0.0105);
  vec3 desk = uAmber * (1.35*exp(-max(v-SP,0.0)/0.014) + 0.14) * mix(1.0, 0.22, inlay);
  // the inlays' wood frames catch the light: a grid of fine bright lines
  float frame = (1.0 - inlay) * (1.0 - spineM) * smoothstep(W-0.004, W-0.010, v);
  desk += uAmberHot * frame * 0.10 * (0.4 + fall);
  // the lit face of the partition, seen edge-on from above: a thin bright line each side of the spine
  float fv = max(v - SP, 0.0);
  float face = smoothstep(SP-aa, SP+aa*0.5, v) * exp(-fv/0.0032);
  desk += mix(uAmber, uAmberHot, 0.7*exp(-fv/0.0012)) * face * 2.6;
  // the spine's own top: dark wood, faintly lit
  desk = mix(desk, uWood*0.10, spineM);
  // the desk's outer edge moulding
  float rim = smoothstep(W-0.0035, W-0.0015, v) * (1.0 - smoothstep(W-0.0005, W+aa, v));
  desk += uAmber * rim * 0.12;
  E = mix(E, desk * stripI, onDesk);
  vec3 deskA = mix(vec3(0.34,0.17,0.08), vec3(0.06,0.075,0.10), inlay);
  A = mix(A, deskA, onDesk);

  // spill on the floor beyond the desk's edge, with the chairs dark in it
  float spill = exp(-max(v-W,0.0)/0.038) * (1.0-onDesk) * alongSoft * lit;
  // chairs: one per seat each side, pulled out a little at random; a few missing
  float cIdx = floor((u-S0)/SEAT);
  float ch = h21(vec2(cIdx*1.7 + kk*13.0, side));
  vec2 cc = vec2(S0 + (cIdx+0.5)*SEAT + (ch-0.5)*0.012, W + 0.022 + ch*0.01);
  vec2 cq = vec2(u, v) - cc;
  float chair = (1.0 - smoothstep(0.0125, 0.0125+aa*1.5, length(cq*vec2(1.0,1.08))));
  // the chair's curved back, away from the desk
  float back = smoothstep(0.0135, 0.0135+aa, length(cq)) * (1.0 - smoothstep(0.0175, 0.0175+aa, length(cq))) * smoothstep(0.004, 0.009, cq.y);
  float chairM = max(chair, back) * step(0.08, ch) * step(cIdx, ${(G.seats - 1).toFixed(1)}) * step(0.0, cIdx);
  float spillFar = exp(-max(v-W,0.0)/0.12) * (1.0-onDesk) * alongSoft * lit;
  vec3 floorSpill = uAmber * (0.16 * spill + 0.011 * spillFar) + mix(uFloorTeal, uFloor, 0.6) * (0.9 * spill + 0.35 * spillFar);
  floorSpill *= 1.0 - 0.82*chairM;
  // the chairs' rims catch the strip's light on the side facing the desk
  floorSpill += uAmber * back * chairM * 0.05 * spill;
  E += floorSpill * inside;
  A = mix(A, vec3(0.30,0.15,0.07), chairM * (1.0-onDesk));

  // --- the wedge's three tables (1912 plan): one on its centre line, two further out either side, all radial ---
  float j = floor(a/(45.0*D) + 0.5);
  float TL = ${G.tableHalfLen.toFixed(4)}, TW = ${G.tableHalf.toFixed(4)};
  float onTable = 0.0;
  vec2 tq = vec2(9.0);
  float tIdx = 0.0;
  for (int t = 0; t < 3; t++) {
    float off = t == 0 ? 0.0 : (t == 1 ? -${G.tableOutDeg.toFixed(3)} : ${G.tableOutDeg.toFixed(3)});
    float tr = t == 0 ? ${G.tableIn.toFixed(4)} : ${G.tableOut.toFixed(4)};
    float tb = (j*45.0 + off)*D;
    vec2 q2 = vec2(dot(p, vec2(cos(tb), sin(tb))) - tr, dot(p, vec2(-sin(tb), cos(tb))));
    // the nearest table's own frame (for its panels and chairs)
    if (max(abs(q2.x) - TL, abs(q2.y) - TW) < max(abs(tq.x) - TL, abs(tq.y) - TW)) { tq = q2; tIdx = float(t); }
    onTable = max(onTable, box(q2, vec2(TL, TW), aa));
  }
  // three panels along, two across, framed in wood
  vec2 tc = vec2(fract((tq.x+TL)/(TL*2.0/3.0)), fract((tq.y+TW)/TW));
  float tin = box(tc-0.5, vec2(0.40, 0.36), 0.03);
  vec3 tableA = mix(vec3(0.36,0.18,0.08), vec3(0.06,0.075,0.10), tin);
  vec3 tableE = uAmber * (1.0-tin) * 0.010 + uWood*0.012;
  E = mix(E, tableE, onTable);
  A = mix(A, tableA, onTable);
  // chairs round the table: three each long side (tables for six)
  float tci = clamp(floor((tq.x+TL)/(TL*2.0/3.0)), 0.0, 2.0);
  float th2 = h21(vec2(tci + j*5.0 + tIdx*17.0, sign(tq.y)));
  vec2 tcc = vec2(-TL + (tci+0.5)*TL*2.0/3.0 + (th2-0.5)*0.01, sign(tq.y)*(TW + 0.02 + th2*0.008));
  float tch = (1.0 - smoothstep(0.0125, 0.0125+aa*1.5, length(tq - tcc))) * step(0.15, th2);
  float tchair = tch * (1.0-onTable);
  E *= 1.0 - 0.7*tchair;
  A = mix(A, vec3(0.30,0.15,0.07), tchair);

  // --- the dais ---
  float rd = octR(p);
  float onDais = 1.0 - smoothstep(${G.dais.toFixed(4)}-aa, ${G.dais.toFixed(4)}+aa, rd);
  // its counter (display cases now) glows faintly behind glass, not on the two faces with the steps; its top is dark
  // wood with an inner desk ring
  float stepsFace = step(abs(p.y), 0.03) * step(${(G.dais * 0.5).toFixed(4)}, abs(p.x));
  float cases = smoothstep(${(G.dais - 0.04).toFixed(4)}, ${(G.dais - 0.03).toFixed(4)}, rd) * (1.0 - smoothstep(${(G.dais - 0.012).toFixed(4)}, ${(G.dais - 0.006).toFixed(4)}, rd)) * (1.0 - stepsFace);
  float rimD = smoothstep(${(G.dais - 0.006).toFixed(4)}, ${(G.dais - 0.002).toFixed(4)}, rd) * onDais;
  float ring = smoothstep(0.066, 0.07, rd) * (1.0 - smoothstep(0.073, 0.077, rd));
  vec3 daisE = uWood*0.05 + uAmber*(cases*0.09*(0.7+0.3*h21(floor(p*90.0))) + rimD*0.22 + ring*0.08);
  E = mix(E, daisE, onDais);
  A = mix(A, vec3(0.28,0.14,0.07), onDais);
  // the dais's shadow edge on the floor
  E *= 1.0 - 0.6*smoothstep(${G.dais.toFixed(4)}+0.02, ${G.dais.toFixed(4)}, rd)*(1.0-onDais);

  // --- the shelves along the walls: the faintest suggestion of book spines between pilasters ---
  float fj = floor(a/(45.0*D) + 0.5);
  float fa = fj*45.0*D;
  vec2 fn = vec2(cos(fa), sin(fa));
  vec2 ft = vec2(-sin(fa), cos(fa));
  float wr = dot(p, fn);
  float wt = dot(p, ft);
  float band = smoothstep(0.968, 0.975, wr) * (1.0 - smoothstep(0.993, 0.999, wr));
  float bay = fract(wt/0.118 + 0.5);
  float inBay = smoothstep(0.06, 0.1, bay) * (1.0 - smoothstep(0.9, 0.94, bay));
  float spine = h21(vec2(floor(wt/0.0055), fj));
  float books = band * (0.6 + 0.4*inBay) * (0.75 + 0.25*spine) * (1.0 - smoothstep(0.39, 0.41, abs(wt)));
  // the doors: one in the middle of each main face, one at each end of each diagonal face
  float mainFace = 1.0 - step(0.5, abs(mod(fj, 2.0)));
  books *= 1.0 - mainFace * (1.0 - smoothstep(${G.door.toFixed(3)}, ${(G.door + 0.01).toFixed(3)}, abs(wt)));
  books *= 1.0 - (1.0 - mainFace) * smoothstep(0.268, 0.275, abs(wt)) * (1.0 - smoothstep(0.315, 0.322, abs(wt)));
  E += vec3(0.55,0.30,0.14) * 0.0011 * books;

  if (uInk > 0.5) {
    // under the ink: only light. The strip's amber washing its desk (soft, no edges of its own) and a little onto
    // the floor; the desks and tables catch the lamps' pools faintly; nothing else.
    float wash = exp(-max(v - SP, 0.0) / 0.013) * (1.0 - smoothstep(W - 0.004, W + 0.02, v));
    float lineGlow = exp(-max(v - SP, 0.0) / 0.0028) * smoothstep(SP - aa, SP + aa, v);
    float floorW = exp(-max(v - W, 0.0) / 0.05) * smoothstep(W - 0.01, W + 0.01, v);
    E = uAmber * (0.42 * wash + 0.5 * lineGlow + 0.05 * floorW) * alongSoft * lit;
    E += uAmber * 0.02 * cases * onDais;
    A = vec3(0.012, 0.014, 0.016) * inside + (vec3(0.16, 0.09, 0.05) - vec3(0.012)) * max(onDesk, onTable);
  }
  // nothing outside the walls
  float walls = 1.0 - smoothstep(0.99, 1.01, ro);
  oEmit = vec4(E*walls, 1.0);
  oAlb = vec4(A*walls, 1.0);
}`;

// The lamps: instanced quads. Pools (into the light buffer) and shades (into the scene).
const VS_LAMP = `#version 300 es
in vec2 aPos;           // quad corner, -1..1
in vec4 aLamp;          // x, y, dx, dy (plan)
in vec4 aLevel;         // core level, pool level, warmth (0 cold orange .. 1 warm white), kind
uniform vec2 uCenter;
uniform float uScale;
uniform vec2 uRes;
uniform float uMode;    // 0 pool, 1 shade
out vec2 vQ;
out vec4 vLevel;
void main(){
  vLevel = aLevel;
  vec2 c = aLamp.xy;
  vec2 d = aLamp.zw;
  vec2 n = vec2(-d.y, d.x);
  float R;
  vec2 q;
  if (uMode < 0.5) {
    // the pool sits outward from the shade, longer along the desk than across it
    c += d * (aLevel.w > 1.5 ? 0.03 : 0.016);
    R = 0.22;
    q = aPos * R;
    vQ = aPos;
    vec2 pp = c + d*q.x + n*q.y;
    vec2 s = (uCenter + pp*uScale)/uRes*2.0-1.0;
    gl_Position = vec4(s, 0.0, 1.0);
  } else {
    R = 0.05;
    q = aPos * R;
    vQ = aPos;
    vec2 pp = c + d*q.x + n*q.y;
    vec2 s = (uCenter + pp*uScale)/uRes*2.0-1.0;
    gl_Position = vec4(s, 0.0, 1.0);
  }
}`;

const FS_POOL = `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vLevel;
out vec4 o;
void main(){
  // vQ in quad units (R = 0.22 plan units); x outward from the spine, y along the desk
  vec2 q = vQ * 0.22;
  float L = vLevel.y;
  // near the pointer the pool widens (a level over 1 is the flare)
  float g = 1.0 + 0.55 * max(L - 1.0, 0.0) / 0.8;
  float core = exp(-(q.x*q.x)/(2.0*0.018*0.018*g*g) - (q.y*q.y)/(2.0*0.030*0.030*g*g));
  float wide = exp(-dot(q,q)/(2.0*0.055*0.055*g*g));
  // an incandescent warming up runs orange first, then warm white; cooling the other way
  vec3 warm = mix(vec3(1.0,0.28,0.05), vec3(1.0,0.46,0.16), vLevel.z);
  vec3 c = warm * (core*0.28 + wide*0.05) * L;
  // the green glass's own halation on the floor round it
  c += vec3(0.02, 0.5, 0.14) * exp(-dot(q,q)/(2.0*0.03*0.03*g*g)) * 0.025 * L;
  float edge = 1.0 - smoothstep(0.85, 1.0, length(vQ));
  o = vec4(c*edge, 1.0);
}`;

const FS_SHADE = `#version 300 es
precision highp float;
in vec2 vQ;
in vec4 vLevel;
uniform vec3 uEmerald, uEmeraldHot;
uniform float uPx;      // one device pixel in quad units
uniform float uInk;     // under the drafted plan: smaller points, a quieter halo, nothing when off
out vec4 o;
void main(){
  vec2 q = vQ * 0.05;    // plan units
  float r = length(q*vec2(1.0, 0.9));
  float R = mix(0.0105, 0.0078, uInk);
  float aa = uPx*0.05;
  float disc = 1.0 - smoothstep(R-aa, R+aa, r);
  float L = vLevel.x;
  // the glass: dark green catching a little of the strip's amber when off; lit, the mean and the brightest tenth of
  // the lit shades in the photographs (inverted through the tone curve), brightest at the crown over the bulb
  vec3 off = (vec3(0.004,0.022,0.009) + vec3(0.016,0.006,0.0)*smoothstep(R*0.4, R, r)) * (1.0 - uInk);
  vec3 hot = vec3(0.12, 3.0, 0.42);
  vec3 mean = vec3(0.022, 0.87, 0.15);
  vec3 on = mix(hot, mean, smoothstep(0.0, R*0.85, r));
  // a white-green core where the bulb shows through the glass
  on += vec3(0.9, 1.6, 1.0) * exp(-r*r/(2.0*0.0028*0.0028));
  vec3 c = mix(off, on*(0.3+0.7*L), clamp(L*1.4,0.0,1.0)) * disc;
  // the glass sits over the desk and its pool: it covers what is under it (premultiplied), and its halo adds
  float cover = disc * 0.92 * mix(1.0, clamp(L * 3.0, 0.0, 1.0), uInk);
  c += mean * exp(-r*r/(2.0*0.016*0.016)) * mix(0.28, 0.1, uInk) * L * (1.0 - disc);
  o = vec4(c, cover);
}`;

// The scene: still emission + reflectance × the lamps' light (+ the keyboard focus ring).
const FS_SCENE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uEmit, uAlb, uLight;
uniform vec2 uCenter;
uniform float uScale;
uniform vec3 uFocus;   // plan x, y, visible 0..1
uniform float uDesk[8]; // each desk's strip, 0..1 (comes up with its lamps)
out vec4 o;
void main(){
  vec3 E = texture(uEmit, vUv).rgb;
  {
    vec2 pp = (gl_FragCoord.xy - uCenter)/uScale;
    float a = atan(pp.y, pp.x);
    int k = int(mod(floor((a - 0.39269908)/0.78539816 + 0.5) + 8.0, 8.0));
    E *= uDesk[k];
  }
  vec3 A = texture(uAlb, vUv).rgb;
  vec3 L = texture(uLight, vUv).rgb;
  vec3 c = E + A*L;
  if (uFocus.z > 0.0) {
    vec2 p = (gl_FragCoord.xy - uCenter)/uScale;
    float r = length(p - uFocus.xy);
    float w = 1.2/uScale;
    float ring = (1.0 - smoothstep(w, w*2.0, abs(r - 0.07)));
    c += vec3(0.9,0.75,0.55) * ring * 0.2 * uFocus.z;
  }
  o = vec4(c, 1.0);
}`;

// Bloom: a downsample chain (13-tap, Jimenez) and a tent upsample, added up.
const FS_DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uThresh;
out vec4 o;
void main(){
  vec2 t = uTexel;
  vec3 a = texture(uTex, vUv + t*vec2(-2,2)).rgb, b = texture(uTex, vUv + t*vec2(0,2)).rgb, c = texture(uTex, vUv + t*vec2(2,2)).rgb;
  vec3 d = texture(uTex, vUv + t*vec2(-2,0)).rgb, e = texture(uTex, vUv).rgb, f = texture(uTex, vUv + t*vec2(2,0)).rgb;
  vec3 g = texture(uTex, vUv + t*vec2(-2,-2)).rgb, h = texture(uTex, vUv + t*vec2(0,-2)).rgb, i = texture(uTex, vUv + t*vec2(2,-2)).rgb;
  vec3 j = texture(uTex, vUv + t*vec2(-1,1)).rgb, k = texture(uTex, vUv + t*vec2(1,1)).rgb, l = texture(uTex, vUv + t*vec2(-1,-1)).rgb, m = texture(uTex, vUv + t*vec2(1,-1)).rgb;
  vec3 s = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  s = max(s, 0.0);
  if (uThresh > 0.0) {
    float l = dot(s, vec3(0.2126,0.7152,0.0722));
    s *= smoothstep(uThresh*0.3, uThresh*3.0, l);
  }
  o = vec4(s, 1.0);
}`;
const FS_UP = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uGain;
out vec4 o;
void main(){
  vec2 t = uTexel;
  vec3 s = texture(uTex, vUv).rgb*4.0;
  s += (texture(uTex, vUv+t*vec2(-1,0)).rgb + texture(uTex, vUv+t*vec2(1,0)).rgb + texture(uTex, vUv+t*vec2(0,1)).rgb + texture(uTex, vUv+t*vec2(0,-1)).rgb)*2.0;
  s += texture(uTex, vUv+t*vec2(-1,-1)).rgb + texture(uTex, vUv+t*vec2(1,-1)).rgb + texture(uTex, vUv+t*vec2(-1,1)).rgb + texture(uTex, vUv+t*vec2(1,1)).rgb;
  o = vec4(s/16.0*uGain, 1.0);
}`;
const FS_OUT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene, uBloom, uHaze;
uniform vec2 uRes;
uniform float uExposure, uBloomGain, uSeed, uInk;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uSeed)*43758.5453); }
void main(){
  vec3 s = texture(uScene, vUv).rgb;
  vec3 b = texture(uBloom, vUv).rgb;
  // the faintest haze in the air: the widest bloom, once more, very low
  vec3 hz = texture(uHaze, vUv).rgb;
  vec3 c = (s + b*uBloomGain + hz*0.07*(1.0-uInk)) * uExposure;
  // a shoulder that keeps the hue (his amber stays hot orange), whitening only the brightest cores
  float m = max(c.r, max(c.g, c.b));
  vec3 t = c * ((1.0 - exp(-m)) / max(m, 1e-5));
  t = mix(t, vec3(1.0 - exp(-dot(c, vec3(0.3,0.5,0.2)))), smoothstep(2.5, 10.0, m) * 0.45);
  c = max(t, 0.0);
  // a gentle vignette round the room, and to black well inside the canvas edge (no straight edge)
  vec2 e = min(vUv, 1.0 - vUv) * uRes / min(uRes.x, uRes.y);
  float v = smoothstep(0.0, 0.15, e.x) * smoothstep(0.0, 0.15, e.y);
  v *= v;
  vec2 cq = (vUv - 0.5) * uRes / min(uRes.x, uRes.y);
  v *= 1.0 - 0.25 * (1.0 - uInk) * smoothstep(0.3, 0.8, length(cq));
  c *= v;
  c = pow(c, vec3(1.0/2.2));
  // a little grain, fixed to the page (it does not crawl), stronger in the mid-tones
  float l = dot(c, vec3(0.33));
  float gr = (fract(sin(dot(floor(gl_FragCoord.xy), vec2(41.3, 289.1))) * 15731.743) - 0.5);
  // (only where there is light: the empty canvas stays exactly the page's ground)
  float lit = smoothstep(0.004, 0.03, l);
  c += gr * (0.012 + 0.03 * l * (1.0 - l)) * lit * (1.0 - uInk);
  c += (h(gl_FragCoord.xy) + h(gl_FragCoord.xy + 17.0) - 1.0) / 255.0 * lit;
  c = max(c, 0.0);
  // light over the page's ground: premultiplied, opaque only where it is bright
  float al = clamp(max(c.r, max(c.g, c.b)) * 1.6, 0.0, 1.0);
  o = vec4(min(c, vec3(al)), al);
}`;

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

export class PlanRenderer {
  gl: WebGL2RenderingContext;
  private progs: Record<string, WebGLProgram> = {};
  private quad: WebGLBuffer;
  private vaoFull: WebGLVertexArrayObject;
  private vaoLamp: WebGLVertexArrayObject;
  private lampBuf: WebGLBuffer;
  private levelBuf: WebGLBuffer;
  private levels: Float32Array;
  private staticFbo: WebGLFramebuffer | null = null;
  private emit: WebGLTexture | null = null;
  private alb: WebGLTexture | null = null;
  private light: Target | null = null;
  private scene: Target | null = null;
  private chain: Target[] = [];
  private fmt: { internal: number; type: number };
  w = 0;
  h = 0;
  center = [0, 0];
  scale = 1;
  readonly lamps: Lamp[];

  constructor(public canvas: HTMLCanvasElement, public ink = false) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'default' });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    const cbf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
    this.fmt = cbf ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
    this.progs.static = this.prog(VS_FULL, FS_STATIC);
    this.progs.pool = this.prog(VS_LAMP, FS_POOL);
    this.progs.shade = this.prog(VS_LAMP, FS_SHADE);
    this.progs.scene = this.prog(VS_FULL, FS_SCENE);
    this.progs.down = this.prog(VS_FULL, FS_DOWN);
    this.progs.up = this.prog(VS_FULL, FS_UP);
    this.progs.out = this.prog(VS_FULL, FS_OUT);
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vaoFull = gl.createVertexArray()!;
    gl.bindVertexArray(this.vaoFull);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // lamps
    this.lamps = lamps();
    const n = this.lamps.length;
    const geo = new Float32Array(n * 4);
    this.lamps.forEach((l, i) => geo.set([l.x, l.y, l.dx, l.dy], i * 4));
    this.levels = new Float32Array(n * 4);
    this.lamps.forEach((l, i) => (this.levels[i * 4 + 3] = l.kind));
    this.vaoLamp = gl.createVertexArray()!;
    gl.bindVertexArray(this.vaoLamp);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.lampBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lampBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geo, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    this.levelBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.levelBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.levels, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
  }

  private prog(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.bindAttribLocation(p, 1, 'aLamp');
    gl.bindAttribLocation(p, 2, 'aLevel');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    return p;
  }

  private tex(w: number, h: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt.internal, w, h, 0, gl.RGBA, this.fmt.type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.tex(w, h);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  private drop(t: Target | null) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fbo);
  }

  /** Size the buffers (device px) and lay the plan out: centre (device px, y up) and px per plan unit. */
  resize(w: number, h: number, cx: number, cy: number, scale: number): void {
    const gl = this.gl;
    const same = w === this.w && h === this.h;
    this.center = [cx, cy];
    this.scale = scale;
    if (!same) {
      this.w = w;
      this.h = h;
      this.canvas.width = w;
      this.canvas.height = h;
      if (this.emit) gl.deleteTexture(this.emit);
      if (this.alb) gl.deleteTexture(this.alb);
      if (this.staticFbo) gl.deleteFramebuffer(this.staticFbo);
      this.drop(this.light);
      this.drop(this.scene);
      this.chain.forEach((t) => this.drop(t));
      this.emit = this.tex(w, h);
      this.alb = this.tex(w, h);
      this.staticFbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.emit, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.alb, 0);
      this.light = this.target(Math.max(1, w >> 1), Math.max(1, h >> 1));
      this.scene = this.target(w, h);
      this.chain = [];
      let cw = w, chh = h;
      for (let i = 0; i < 6; i++) {
        cw = Math.max(1, cw >> 1);
        chh = Math.max(1, chh >> 1);
        this.chain.push(this.target(cw, chh));
      }
    }
    this.drawStatic();
  }

  private uniforms(p: WebGLProgram, set: Record<string, number | number[]>) {
    const gl = this.gl;
    for (const [k, v] of Object.entries(set)) {
      const loc = gl.getUniformLocation(p, k);
      if (loc === null) continue;
      if (typeof v === 'number') gl.uniform1f(loc, v);
      else if (v.length === 2) gl.uniform2f(loc, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(loc, v[0], v[1], v[2]);
    }
  }
  private sampler(p: WebGLProgram, name: string, unit: number, t: WebGLTexture) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(gl.getUniformLocation(p, name), unit);
  }

  private drawStatic() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticFbo);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.BLEND);
    const p = this.progs.static;
    gl.useProgram(p);
    this.uniforms(p, { uCenter: this.center, uScale: this.scale, uAmber: COLOURS.amber, uAmberHot: COLOURS.amberHot, uFloor: COLOURS.floor, uFloorTeal: COLOURS.floorTeal, uWood: COLOURS.wood, uInk: this.ink ? 1 : 0 });
    gl.bindVertexArray(this.vaoFull);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  }

  /** Each desk's strip level (ink mode: the strips come up with their lamps). */
  desk = new Float32Array(8).fill(1);
  /** Per lamp: core level, pool level, warmth. */
  setLevels(core: Float32Array, pool: Float32Array, warmth: Float32Array): void {
    for (let i = 0; i < this.lamps.length; i++) {
      this.levels[i * 4] = core[i];
      this.levels[i * 4 + 1] = pool[i];
      this.levels[i * 4 + 2] = warmth[i];
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.levelBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.levels);
  }

  render(focus: [number, number, number], exposure = 0.85, bloomGain = 0.7): void {
    const gl = this.gl;
    if (!this.scene || !this.light) return;
    const n = this.lamps.length;
    const fs = (p: WebGLProgram) => {
      gl.useProgram(p);
      gl.bindVertexArray(this.vaoFull);
    };
    // 1. the lamps' light on the desks (half resolution)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.light.fbo);
    gl.viewport(0, 0, this.light.w, this.light.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    let p = this.progs.pool;
    gl.useProgram(p);
    this.uniforms(p, { uCenter: [this.center[0] / 2, this.center[1] / 2], uScale: this.scale / 2, uRes: [this.light.w, this.light.h], uMode: 0 });
    gl.bindVertexArray(this.vaoLamp);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    // 2. the scene
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.fbo);
    gl.viewport(0, 0, this.w, this.h);
    p = this.progs.scene;
    fs(p);
    this.sampler(p, 'uEmit', 0, this.emit!);
    this.sampler(p, 'uAlb', 1, this.alb!);
    this.sampler(p, 'uLight', 2, this.light.tex);
    this.uniforms(p, { uCenter: this.center, uScale: this.scale, uFocus: focus });
    gl.uniform1fv(gl.getUniformLocation(p, 'uDesk'), this.desk);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // the shades on top
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    p = this.progs.shade;
    gl.useProgram(p);
    this.uniforms(p, { uCenter: this.center, uScale: this.scale, uRes: [this.w, this.h], uMode: 1, uEmerald: COLOURS.emerald, uEmeraldHot: COLOURS.emeraldHot, uPx: 1 / (this.scale * 0.05), uInk: this.ink ? 1 : 0 });
    gl.bindVertexArray(this.vaoLamp);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    // 3. bloom
    let src = this.scene;
    p = this.progs.down;
    let first = true;
    for (const t of this.chain) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      fs(p);
      this.sampler(p, 'uTex', 0, src.tex);
      this.uniforms(p, { uTexel: [1 / src.w, 1 / src.h], uThresh: first ? 0.06 : 0 });
      first = false;
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      src = t;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    p = this.progs.up;
    for (let i = this.chain.length - 1; i > 0; i--) {
      const from = this.chain[i];
      const to = this.chain[i - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
      gl.viewport(0, 0, to.w, to.h);
      fs(p);
      this.sampler(p, 'uTex', 0, from.tex);
      this.uniforms(p, { uTexel: [1 / from.w, 1 / from.h], uGain: 1.0 });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    // 4. out
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    p = this.progs.out;
    fs(p);
    this.sampler(p, 'uScene', 0, this.scene.tex);
    this.sampler(p, 'uBloom', 1, this.chain[0].tex);
    this.sampler(p, 'uHaze', 2, this.chain[Math.min(4, this.chain.length - 1)].tex);
    this.uniforms(p, { uRes: [this.w, this.h], uExposure: exposure, uBloomGain: (this.ink ? bloomGain * 0.4 : bloomGain) / this.chain.length, uSeed: (performance.now() % 1000) / 1000, uInk: this.ink ? 1 : 0 });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Let the buffers go (far off screen). */
  release(): void {
    const gl = this.gl;
    if (this.emit) gl.deleteTexture(this.emit);
    if (this.alb) gl.deleteTexture(this.alb);
    if (this.staticFbo) gl.deleteFramebuffer(this.staticFbo);
    this.drop(this.light);
    this.drop(this.scene);
    this.chain.forEach((t) => this.drop(t));
    this.emit = this.alb = null;
    this.staticFbo = null;
    this.light = this.scene = null;
    this.chain = [];
    this.w = this.h = 0;
  }
  get ready(): boolean {
    return !!this.scene;
  }
}
