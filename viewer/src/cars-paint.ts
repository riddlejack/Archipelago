// What is painted over a car body: door seams, glass, lamps, grilles, plates and wheels, drawn once per body kind into a
// sheet with the 2D canvas and then projected on from the side, the ends and above. One sheet serves every level of
// detail, shrinks cleanly with distance, and leaves all kinds of car sharing one small shader.
//
// The layout of lamps, grilles and seams follows the masks in js/cars.js of slop-newyork
// (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob; the drawing here is new.
//
// How a texel is read: rgb * (paint where alpha is 1, white where it is 0). Three colours carry a meaning where alpha is 0:
// blue is glass, white is a lamp's own light, and strong red is a tail lamp's.
import * as THREE from 'three/webgpu';
import type { Shape, Spec } from './cars-body';
import { mulberry } from './noise';

type P2 = [number, number];

/** A rectangle of the sheet and the metres it covers: across a0..a1, up b0..b1. */
export interface Region { x: number; y: number; w: number; h: number; a0: number; a1: number; b0: number; b1: number }
export interface Sheet { texture: THREE.DataTexture; side: Region; front: Region; rear: Region; top: Region }
export const SHEET = { w: 2048, h: 1024 };

const GLASS = '#0000ff', BLACK = '#0c0d0f', PLASTIC = '#25272a', CHROME = '#d4d8dc', LIGHT = '#ffffff';
/** Bare paint, a little under white so that edges can catch light. */
const BASE = 238;

class Ink {
  readonly c: OffscreenCanvasRenderingContext2D;
  readonly m: OffscreenCanvasRenderingContext2D;
  constructor(readonly w: number, readonly h: number) {
    [this.c, this.m] = [0, 1].map(() => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!) as [OffscreenCanvasRenderingContext2D, OffscreenCanvasRenderingContext2D];
    for (const g of [this.c, this.m]) { g.fillStyle = g === this.c ? `rgb(${BASE},${BASE},${BASE})` : '#fff'; g.fillRect(0, 0, w, h); g.lineCap = 'round'; g.lineJoin = 'round'; }
  }

  /** From here on draw inside this region, in metres. */
  use(r: Region): void {
    for (const g of [this.c, this.m]) {
      g.resetTransform();
      g.restore();
      g.save();
      g.beginPath();
      g.rect(r.x, r.y, r.w, r.h);
      g.clip();
      const sx = r.w / (r.a1 - r.a0), sy = r.h / (r.b1 - r.b0);
      g.setTransform(sx, 0, 0, -sy, r.x - r.a0 * sx, r.y + r.b1 * sy);
    }
  }

  /** Cover a shape with something that is not paint. */
  fill(p: Path2D, colour: string | CanvasGradient): void {
    this.c.fillStyle = colour;
    this.c.fill(p);
    this.m.fillStyle = '#000';
    this.m.fill(p);
  }

  line(p: Path2D, width: number, colour: string): void {
    for (const g of [this.c, this.m]) { g.lineWidth = width; g.strokeStyle = g === this.c ? colour : '#000'; g.stroke(p); }
  }

  /** Darken (or, with v = 255, lighten) what is there, leaving it painted. */
  shade(p: Path2D, alpha: number, width = 0, v = 0): void {
    const s = `rgba(${v},${v},${v},${alpha})`;
    if (width) { this.c.lineWidth = width; this.c.strokeStyle = s; this.c.stroke(p); } else { this.c.fillStyle = s; this.c.fill(p); }
  }

  fade(p: Path2D, x0: number, y0: number, x1: number, y1: number, a0: number, a1: number, v = 0): void {
    const g = this.c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(${v},${v},${v},${a0})`);
    g.addColorStop(1, `rgba(${v},${v},${v},${a1})`);
    this.c.fillStyle = g;
    this.c.fill(p);
  }

  ramp(x0: number, y0: number, x1: number, y1: number, ...stops: string[]): CanvasGradient {
    const g = this.c.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
    return g;
  }

  /** A panel gap: a dark groove with a lit edge beside it. */
  seam(p: Path2D, width = 0.006): void {
    this.shade(p, 0.10, width * 4);
    this.shade(p, 0.72, width);
  }

  clip(p: Path2D, draw: () => void): void {
    for (const g of [this.c, this.m]) { g.save(); g.clip(p); }
    draw();
    for (const g of [this.c, this.m]) g.restore();
  }

  texture(): THREE.DataTexture {
    const a = this.c.getImageData(0, 0, this.w, this.h).data, b = this.m.getImageData(0, 0, this.w, this.h).data, d = new Uint8Array(a.length);
    d.set(a);
    for (let i = 3; i < d.length; i += 4) d[i] = b[i - 3];
    return sheetTexture(d, this.w, this.h);
  }
}

function sheetTexture(d: Uint8Array, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const box = (x0: number, y0: number, x1: number, y1: number, r = 0): Path2D => {
  const p = new Path2D();
  p.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r);
  return p;
};
const disc = (x: number, y: number, r: number, ry = r): Path2D => {
  const p = new Path2D();
  p.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  return p;
};
const path = (...pts: P2[]): Path2D => {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  return p;
};

/** A closed outline with its corners rounded. */
function round(pts: P2[], r: number): Path2D {
  const p = new Path2D(), n = pts.length, mid: P2 = [(pts[0][0] + pts[n - 1][0]) / 2, (pts[0][1] + pts[n - 1][1]) / 2];
  p.moveTo(...mid);
  for (let i = 0; i < n; i++) p.arcTo(...pts[i], ...pts[(i + 1) % n], r);
  p.closePath();
  return p;
}

/** Moves each edge of a convex outline inward by its own margin; edge i runs from point i to the next. */
function inset(pts: P2[], margins: number[]): P2[] {
  const n = pts.length, area = pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * y, 0), w = Math.sign(area);
  const edges = pts.map(([x, y], i) => {
    const [u, v] = pts[(i + 1) % n], l = Math.hypot(u - x, v - y), nx = (-(v - y) / l) * w, ny = ((u - x) / l) * w;
    return { nx, ny, c: nx * x + ny * y + margins[i] };
  });
  return pts.map((_, i) => {
    const a = edges[(i + n - 1) % n], b = edges[i], d = a.nx * b.ny - a.ny * b.nx;
    return [(a.c * b.ny - b.c * a.ny) / d, (a.nx * b.c - b.nx * a.c) / d];
  });
}

/** Glass behind a black border. */
function pane(k: Ink, pts: P2[], margins: number[], border: number, r: number): void {
  k.fill(round(inset(pts, margins), r), BLACK);
  k.fill(round(inset(pts, margins.map((m) => m + border)), Math.max(0.01, r - border * 0.5)), GLASS);
}

// ------------------------------------------------------------------------------------------------ the sides

function paintSide(k: Ink, sh: Shape): void {
  const s = sh.spec, sill = sh.body(0, false).sill, R = sh.archR, zf = s.zFront, zr = s.zRear, all = box(zr - 1, 0, zf + 1, 4);
  if (s.bus) return paintBusSide(k, sh);
  const c = s.cabin!, belt = (z: number) => sh.belt(z).y, dark = s.cladding ?? 0;
  // light falls off under the body, and a crease runs along it
  k.fade(all, 0, sill + 0.42, 0, sill - 0.02, 0, 0.34);
  if (!s.cargo) {
    const y = (z: number) => sh.body(z, false).yS + 0.035, crease = new Path2D(), under = new Path2D(), z0 = zf - 0.62, z1 = zr + 0.42;
    for (let i = 0; i <= 24; i++) {
      const z = z0 + ((z1 - z0) * i) / 24;
      (i ? crease.lineTo : crease.moveTo).call(crease, z, y(z));
      (i ? under.lineTo : under.moveTo).call(under, z, y(z));
    }
    for (let i = 24; i >= 0; i--) { const z = z0 + ((z1 - z0) * i) / 24; under.lineTo(z, y(z) - 0.09 * Math.sin((Math.PI * i) / 24) - 0.001); }
    k.fade(under, 0, y(0), 0, y(0) - 0.09, 0.17, 0);
    k.shade(crease, 0.5, 0.008, 255);
    // the doors are drawn in above the sill
    const low = sill + 0.17, pinch = new Path2D();
    pinch.moveTo(sh.axles[0] - R - 0.1, low);
    pinch.quadraticCurveTo(0, low + 0.03, sh.axles[1] + R + 0.12, low + 0.09);
    k.shade(pinch, 0.10, 0.05);
    k.shade(pinch, 0.10, 0.02);
  }
  // unpainted plastic along the bottom and round the wheels
  if (dark) {
    k.fill(box(zr - 1, 0, zf + 1, dark), PLASTIC);
    if (!s.cargo) for (const a of sh.axles) k.fill(disc(a, s.wheelRadius, R + 0.058, s.archPower ? R + 0.05 : R + 0.058), PLASTIC);
    k.shade(path([zr - 1, dark], [zf + 1, dark]), 0.6, 0.007);
  }
  for (const a of sh.axles) { k.shade(disc(a, s.wheelRadius, R + 0.012), 0.45, 0.03); k.shade(disc(a, s.wheelRadius, R + 0.045), 0.12, 0.06); }

  // doors: each a panel whose back edge gives way to the rear wheel
  const foot = sill + (s.bed ? 0.1 : 0.075), ax = sh.axles[1], over = R + 0.085;
  if (!s.cargo) {
    const doors = s.doors, last = doors.length - 1, seam = new Path2D();
    seam.moveTo(doors[0] - 0.03, belt(doors[0]) + 0.02);
    seam.quadraticCurveTo(doors[0] + 0.035, (belt(0) + foot) / 2 + 0.1, doors[0] - 0.01, foot + 0.07);
    seam.quadraticCurveTo(doors[0] - 0.02, foot, doors[0] - 0.09, foot);
    const ze = doors[last], reach = ze - ax;
    if (reach < over) {
      // meets the arch, follows it up, then rises to the belt
      const y = s.wheelRadius + Math.sqrt(Math.max(0, over * over - reach * reach)), a = Math.atan2(y - s.wheelRadius, reach), low = Math.asin(Math.max(-1, Math.min(1, (foot - s.wheelRadius) / over)));
      seam.lineTo(ax + Math.cos(low) * over, foot);
      seam.arc(ax, s.wheelRadius, over, low, a);
    } else { seam.lineTo(ze + 0.05, foot); seam.quadraticCurveTo(ze, foot, ze, foot + 0.05); }
    seam.lineTo(ze - 0.02, belt(ze) + 0.02);
    k.seam(seam);
    for (let i = 1; i < last; i++) k.seam(path([doors[i], foot], [doors[i], belt(doors[i]) + 0.02]));
  } else {
    k.seam(path([1.36, belt(1.36)], [1.38, 0.72], [1.3, foot + 0.05], [1.24, foot], [0.4, foot], [0.4, 1.96]));
  }
  if (s.sliding) {
    const [a, b, t] = s.sliding;
    if (s.cargo) k.seam(round([[a, foot], [a, t], [b, t], [b, foot]], 0.05));
    const y = s.cargo ? 1.13 : belt(b) - 0.05;
    k.fill(box(b - (s.cargo ? 1.35 : 0.72), y - 0.011, b, y + 0.011, 0.004), BLACK);
  }
  if (s.cargo) {
    // pressed panels along the box, and a rubbing strip
    for (const [a, b] of [[-1.1, -1.95], [-2.05, -2.82]]) { const p = round([[a, 1.28], [a, 2.1], [b, 2.1], [b, 1.28]], 0.05); k.shade(p, 0.05); k.shade(p, 0.16, 0.014); }
    for (const [a, b] of [[1.3, 0.44], [0.26, -1.25], [-2.3, -2.9]]) k.fill(box(a, 0.7, b, 0.76, 0.02), PLASTIC);
  }
  // fuel flap
  const zf0 = s.cargo ? 0.62 : ax + (s.bed ? 0.72 : 0.02), yf = s.cargo ? 0.92 : belt(ax) - 0.13;
  if (!s.cargo && !s.bed) k.seam(box(zf0 - 0.08, yf - 0.07, zf0 + 0.08, yf + 0.07, 0.03), 0.004);
  for (const h of s.handles) {
    const y = (s.cargo ? 1.04 : belt(h) - 0.095);
    k.shade(disc(h + 0.005, y - 0.003, 0.055, 0.026), 0.5);
    if (s.cargo || dark && !s.chrome) k.fill(box(h - 0.1, y - 0.012, h + 0.075, y + 0.012, 0.011), s.cargo ? BLACK : PLASTIC);
    else if (s.chrome) k.fill(box(h - 0.1, y - 0.011, h + 0.075, y + 0.011, 0.01), k.ramp(0, y - 0.011, 0, y + 0.011, '#3a3f45', '#c9ced3', '#eceff2'));
    else { k.shade(box(h - 0.1, y - 0.012, h + 0.075, y + 0.012, 0.011), 0.5, 0, 255); k.shade(path([h - 0.09, y - 0.013], [h + 0.065, y - 0.013]), 0.6, 0.004); }
  }

  // side windows
  const r = sh.rails, b0 = sh.belt(c.cowl), b1 = sh.belt(c.glassEnd);
  const poly: P2[] = s.cargo ? [[c.cowl, b0.y], [c.roofFront, r.front.y], [c.roofRear, r.rear.y], [c.glassEnd, b1.y]]
    : [[c.cowl, b0.y], [c.roofFront, r.front.y], [r.mid.z, r.mid.y], [c.roofRear, r.rear.y], [c.glassEnd, b1.y]];
  const margins = s.cargo ? [0.06, 0.03, 0.05, 0.03] : [0.062, 0.026, 0.026, 0.05, 0.012];
  const rim = round(inset(poly, margins), 0.05), glass = round(inset(poly, margins.map((m) => m + 0.022)), 0.045);
  k.fill(rim, BLACK);
  k.fill(glass, GLASS);
  k.clip(rim, () => {
    const lo = Math.min(b0.y, b1.y) - 0.1, hi = r.front.y + 0.2, bar = (z: number, w: number, lean = 0) => k.fill(path([z - w, lo], [z + w, lo], [z + w - lean, hi], [z - w - lean, hi]), BLACK);
    for (const z of c.pillars) { bar(z, 0.045, 0.02); k.line(path([z + 0.003, lo], [z - 0.017, hi]), 0.004, '#000'); }
    if (!s.cargo && c.pillars.length === 1) bar(c.roofRear + (s.bed ? 0.02 : -0.06), 0.014, s.bed ? 0 : -0.06);
    if (c.pillars.length === 2) bar(c.pillars[1] + 0.02, 0.01);
    // the mirror's foot fills the front corner
    k.fill(path([c.cowl, lo], [c.cowl - (s.cargo ? 0.34 : 0.3), lo], [c.cowl - (s.cargo ? 0.34 : 0.3), b0.y + (s.cargo ? 0.42 : 0.15)], [c.cowl, b0.y + 0.4]), BLACK);
  });
  const strip = [c.cowl - 0.22, c.glassEnd + 0.12].map((z) => [z, sh.belt(z).y + 0.012] as P2);
  k.line(path(...strip), 0.013, s.chrome ? '#c4c9ce' : BLACK);
}

function paintBusSide(k: Ink, sh: Shape): void {
  const s = sh.spec, [g0, g1] = s.bus!.glass, zf = s.zFront, zr = s.zRear;
  k.fade(box(zr, 0, zf, 1.2), 0, 0.8, 0, 0.28, 0, 0.3);
  k.fill(box(zr - 1, 0, zf + 1, 0.42), '#35383c');
  // panels
  for (let z = zr + 0.7; z < zf - 0.4; z += 1.15) k.shade(path([z, 0.42], [z, g0 - 0.03]), 0.42, 0.006);
  k.shade(path([zr, 0.7], [zf, 0.7]), 0.3, 0.008);
  k.shade(path([zr, 2.72], [zf, 2.72]), 0.3, 0.008);
  for (const a of sh.axles) { k.fill(disc(a, s.wheelRadius, sh.archR + 0.04), '#1b1d20'); }
  // one long band of glass, cut into panes
  k.fill(box(zr + 0.5, g0 - 0.05, zf - 0.1, g1 + 0.05, 0.06), BLACK);
  k.fill(box(zf - 0.75, 0.95, zf + 0.5, g1 + 0.05, 0.1), BLACK);
  k.fill(box(zf - 0.72, 1.0, zf + 0.5, g1, 0.08), GLASS);
  const cuts = [zf - 0.8, 4.3, 2.85, 1.72, 0.75, -0.66, -2.05, -3.45, -4.75, zr + 0.56];
  for (let i = 0; i < cuts.length - 1; i++) {
    k.fill(box(cuts[i] - 0.03, g0, cuts[i + 1] + 0.03, g1, 0.05), GLASS);
    if (i > 0) k.line(path([cuts[i] - 0.03, g1 - 0.36], [cuts[i + 1] + 0.03, g1 - 0.36]), 0.02, BLACK);
  }
  for (const [a, b] of s.bus!.doors) {
    k.fill(box(a, 0.36, b, g1 + 0.05, 0.05), BLACK);
    const m = (a + b) / 2;
    for (const [p, q] of [[a + 0.05, m - 0.03], [m + 0.03, b - 0.05]]) k.fill(box(p, 0.5, q, g1 - 0.02, 0.05), GLASS);
    for (const z of [m - 0.09, m + 0.09]) k.line(path([z, 0.95], [z, 1.7]), 0.028, '#d9b21c');
  }
  k.fill(box(3.0, 2.12, 4.1, 2.38, 0.02), '#121212');
}

// ------------------------------------------------------------------------------------------------ the ends

const quad = (l: { inner: number[]; outer: number[] }, d = 0): P2[] => {
  const p: P2[] = [[l.inner[0], l.inner[1]], [l.outer[0], l.outer[1]], [l.outer[0], l.outer[2]], [l.inner[0], l.inner[2]]];
  return d ? inset(p, [d, d, d, d]) : p;
};
const half = (o: P2[]): Path2D => round(o.map(([x, y]) => [x === 0 ? -0.5 : x, y] as P2), 0.025);

function comb(k: Ink, o: P2[], bars: boolean): void {
  const y0 = Math.min(...o.map((p) => p[1])), y1 = Math.max(...o.map((p) => p[1]));
  k.clip(half(o), () => {
    k.fill(half(o), k.ramp(0, y0, 0, y1, '#101215', '#050607'));
    if (bars) for (let y = y0 + 0.022; y < y1; y += 0.032) { k.line(path([-1, y], [2, y]), 0.011, '#3b4046'); k.line(path([-1, y + 0.004], [2, y + 0.004]), 0.003, '#8b929a'); }
    else for (let j = 0, y = y0; y < y1 + 0.02; y += 0.02, j++) for (let x = j % 2 ? 0.0175 : 0; x < 0.7; x += 0.035) k.line(disc(x, y, 0.0165, 0.0115), 0.0045, '#30343a');
  });
}

function paintFront(k: Ink, sh: Shape): void {
  const s = sh.spec, F = s.front, sill = sh.body(s.zFront).sill;
  if (s.bus) {
    // a great windscreen with the destination above it
    k.fill(round([[-1, 1.0], [1.5, 1.05], [1.5, 2.95], [-1, 2.95]], 0.1), BLACK);
    k.fill(round([[-1, 1.08], [1.42, 1.13], [1.42, 2.42], [-1, 2.42]], 0.12), GLASS);
    k.fill(box(-1, 2.5, 0.92, 2.8, 0.03), '#17150e');
    k.line(path([0, 1.05], [0, 2.45]), 0.012, BLACK);
    for (const y of [1.16, 1.2]) k.line(path([0.08, y], [0.85, y + 0.06]), 0.02, '#050505');
    k.fill(box(-1, 0.3, 0.6, 0.5, 0.03), PLASTIC);
    k.shade(path([-1, 0.56], [1.4, 0.56]), 0.45, 0.008);
    k.shade(box(-1, 0.72, 0.5, 0.76, 0.01), 0.7);
  }
  if (F.hood) k.seam(path([-1, F.hood - 0.004], [F.lamp.inner[0] - 0.02, F.hood - 0.004], [F.lamp.outer[0] + 0.3, F.hood + (s.bed ? 0 : 0.055)]));
  k.fade(box(-1, 0, 1.5, sill + 0.3), 0, sill + 0.3, 0, sill, 0, 0.4);
  if (F.bumper) {
    const [b, t] = F.bumper;
    k.fill(box(-1, b, 1.42, t, 0.02), k.ramp(0, b, 0, t, '#4a4f55', '#7b838b', '#cfd5da', '#f0f2f4'));
    k.shade(path([-1, t + 0.006], [1.42, t + 0.006]), 0.8, 0.014);
  }
  if (F.intake) { comb(k, F.intake, true); k.shade(half(F.intake), 0.3, 0.012); }
  if (F.skid) k.fill(half(F.skid), k.ramp(0, F.skid[0][1], 0, F.skid[2][1], '#6f757b', '#a5abb1'));
  if (F.lip) k.fill(box(-1, 0, 1.42, F.lip), PLASTIC);
  if (F.grille) {
    const g = F.grille;
    k.fill(half(g.outline.map(([x, y], i, a) => { const m = a.reduce((q, p) => q + p[1], 0) / a.length; return [x ? x + g.frame : 0, y + Math.sign(y - m) * g.frame] as P2; })), s.chrome ? k.ramp(0, g.outline[0][1], 0, g.outline[g.outline.length - 1][1], '#5c636a', '#aab1b8', '#e4e8eb') : '#16181b');
    comb(k, g.outline, g.mesh === 'bars');
    for (const y of g.bars ?? []) k.fill(box(-1, y - 0.02, g.outline[1][0] - 0.01, y + 0.02), k.ramp(0, y - 0.02, 0, y + 0.02, '#4a5057', CHROME));
    const t = Math.max(...g.outline.map((p) => p[1])), b = g.outline[0][1], y = g.bars?.[0] ?? t - Math.min(0.055, (t - b) * 0.4);
    k.fill(disc(0, y, 0.05, 0.036), k.ramp(0, y - 0.036, 0, y + 0.036, '#6c737a', '#e9ecef'));
    k.fill(disc(0, y, 0.036, 0.023), k.ramp(0, y - 0.023, 0, y + 0.023, '#d4d8dc', '#6c737a'));
  }
  if (F.fogs) {
    const [x, y, w, h] = F.fogs, r = Math.min(w, h) * 0.6;
    k.fill(box(x - w, y - h, x + w, y + h, Math.min(w, h) * 0.8), '#101214');
    k.fill(disc(x + w - r - 0.012, y, r), k.ramp(0, y - r, 0, y + r, '#7d858d', CHROME));
    k.fill(disc(x + w - r - 0.012, y, r * 0.55), '#565d64');
  }
  // headlamps
  const l = F.lamp, body = round(quad(l), l.round), at = (t: number, v: number): P2 => {
    const lo = l.inner[1] + (l.outer[1] - l.inner[1]) * t, hi = l.inner[2] + (l.outer[2] - l.inner[2]) * t;
    return [l.inner[0] + (l.outer[0] - l.inner[0]) * t, lo + (hi - lo) * v];
  };
  k.shade(body, 0.6, 0.012);
  k.fill(body, '#121519');
  k.clip(round(quad(l, 0.006), l.round), () => {
    k.fill(body, k.ramp(0, l.inner[1], 0, Math.max(l.inner[2], l.outer[2]), '#3a4047', '#59616a', '#9aa3ac'));
    k.fill(path(at(0.62, -0.2), at(0.7, 1.2), at(1.1, 1.2), at(1.1, -0.2)), k.ramp(at(0.62, 0)[0], 0, at(1, 0)[0], 0, '#59616a', '#a7aeb5', '#7d858d'));
    for (const t of l.projectors) {
      const h = at(t, 1)[1] - at(t, 0)[1], r = Math.min(h * 0.44, 0.052), [x, y] = at(t, 0.47);
      k.fill(disc(x, y, r * 1.12), '#aeb6bd');
      k.fill(disc(x, y, r), '#0d0f12');
      k.fill(disc(x, y, r * 0.72), '#8c97a3');
      k.fill(disc(x, y, r * 0.5), LIGHT);
    }
    const w = 0.011, d = 0.012;
    const run = (a: [number, number], b: [number, number], dy: number) => { const p = at(...a), q = at(...b); k.line(path([p[0], p[1] + dy], [q[0], q[1] + dy]), w, LIGHT); };
    if (l.drl === 'top' || l.drl === 'hook' || l.drl === 'clamp') run([0.03, 1], [0.84, 1], -d);
    if (l.drl === 'under' || l.drl === 'clamp') run([0.04, 0], [l.drl === 'clamp' ? 0.4 : 0.84, 0], d);
    if (l.drl === 'hook' || l.drl === 'clamp') { const p = at(0.02, 1), q = at(0.02, 0.15); k.line(path([p[0] + 0.004, p[1] - d], [q[0] + 0.004, q[1]]), w, LIGHT); }
    k.fill(path(at(0.87, -0.2), at(0.9, 1.2), at(1.2, 1.2), at(1.2, -0.2)), '#b9671f');
    k.shade(path(at(0.86, -0.2), at(0.89, 1.2)), 0.6, 0.006);
  });
}

function paintRear(k: Ink, sh: Shape): void {
  const s = sh.spec, R = s.rear, sill = sh.body(s.zRear).sill, [lw, lb] = R.lid, plate = s.plates[1], l = R.lamp;
  k.fade(box(-1, 0, 1.6, sill + 0.35), 0, sill + 0.35, 0, sill, 0, 0.4);
  if (s.cladding && !R.bumper) k.fill(box(-1, 0, 1.6, s.cladding + 0.06), PLASTIC);
  if (s.bus) {
    k.fill(round([[-1, 1.65], [1.0, 1.65], [1.0, 2.55], [-1, 2.55]], 0.08), BLACK);
    k.fill(round([[-1, 1.7], [0.95, 1.7], [0.95, 2.5], [-1, 2.5]], 0.06), GLASS);
    k.fill(box(-1, 0.3, 1.5, 0.48), PLASTIC);
    k.seam(round([[-1, 0.62], [0.88, 0.62], [0.88, 1.5], [-1, 1.5]], 0.03));
    for (let y = 0.82; y < 1.2; y += 0.045) k.shade(path([-1, y], [0.6, y]), 0.6, 0.02);
  } else if (R.barn) {
    k.seam(round([[-1, lb], [lw, lb], [lw, R.barn], [-1, R.barn]], 0.05), 0.008);
    k.seam(path([0, lb], [0, R.barn]), 0.01);
    const p = round([[0.1, 1.28], [0.72, 1.28], [0.7, 2.1], [0.1, 2.1]], 0.05);
    k.shade(p, 0.05);
    k.shade(p, 0.16, 0.014);
    k.fill(box(0.03, 0.98, 0.055, 1.12, 0.01), BLACK);
    for (const y of [0.8, 1.4, 2.12]) k.fill(box(lw - 0.03, y, lw + 0.03, y + 0.06, 0.01), PLASTIC);
    k.fill(box(-0.2, R.barn + 0.03, 0.2, R.barn + 0.065, 0.01), '#6a1015');
  } else {
    const top = sh.body(s.zRear).yT;
    k.seam(path([-1, lb], [lw - 0.07, lb], [lw - 0.01, lb + 0.05], [lw, lb + 0.12], [lw, top + 0.2]));
    if (R.pocket) {
      const p = round([[-1, plate - 0.09], [0.29, plate - 0.09], [0.26, plate + 0.1], [-1, plate + 0.1]], 0.03);
      k.fade(p, 0, plate + 0.1, 0, plate - 0.09, 0.42, 0.06);
      k.shade(p, 0.35, 0.005);
      // the strip over the plate that hides its lamps and the latch
      k.fill(box(-1, plate + 0.082, 0.27, plate + 0.108, 0.008), s.chrome ? k.ramp(0, plate + 0.08, 0, plate + 0.11, '#5c636a', '#e4e8eb') : '#191b1e');
      const y = plate + 0.16;
      if (y + 0.03 < top) { k.fill(disc(0, y, 0.042, 0.03), k.ramp(0, y - 0.03, 0, y + 0.03, '#6c737a', '#e9ecef')); k.fill(disc(0, y, 0.031, 0.02), k.ramp(0, y - 0.02, 0, y + 0.02, '#d4d8dc', '#6c737a')); }
    }
    if (R.handle) k.fill(box(-1, R.handle - 0.02, 0.1, R.handle + 0.02, 0.01), BLACK);
    if (s.bed) { const p = round([[-1, 0.86], [0.7, 0.86], [0.7, 1.1], [-1, 1.1]], 0.04); k.shade(p, 0.04); k.shade(p, 0.13, 0.014); }
  }
  if (R.crease) { k.shade(path([-1, R.crease], [1.5, R.crease]), 0.4, 0.007); k.fade(box(-1, R.crease - 0.05, 1.5, R.crease), 0, R.crease, 0, R.crease - 0.05, 0.16, 0); k.shade(path([-1, R.crease + 0.008], [1.5, R.crease + 0.008]), 0.45, 0.006, 255); }
  if (R.bumper) {
    const [b, t] = R.bumper;
    k.fill(box(-1, b, 1.42, t, 0.02), k.ramp(0, b, 0, t, '#4a4f55', '#7b838b', '#cfd5da', '#f0f2f4'));
    k.fill(box(-1, t - 0.035, 0.75, t + 0.004), '#1b1d20');
    k.shade(path([-1, t + 0.008], [1.42, t + 0.008]), 0.8, 0.014);
    k.fill(box(-1, b, 0.2, t - 0.03), '#24272a');
  }
  if (R.diffuser) { k.fill(box(-1, 0, 1.0, R.diffuser, 0.02), PLASTIC); for (const x of [0, 0.2]) k.line(path([x, 0.2], [x, R.diffuser - 0.03]), 0.012, '#0c0d0e'); }
  if (R.exhaust) { const [x, y] = R.exhaust; k.fill(disc(x, y, 0.052, 0.024), k.ramp(0, y - 0.024, 0, y + 0.024, '#70777e', '#c7ccd1')); k.fill(disc(x, y, 0.043, 0.017), '#050506'); }
  if (R.skid) k.fill(half(R.skid), k.ramp(0, R.skid[0][1], 0, R.skid[2][1], '#6f757b', '#a5abb1'));
  if (R.reflector) { const [x, y, w, h] = R.reflector; k.fill(box(x - w - 0.006, y - h - 0.006, x + w + 0.006, y + h + 0.006, 0.01), BLACK); k.fill(box(x - w, y - h, x + w, y + h, 0.006), '#8a0c14'); }
  // tail lamps
  const body = round(quad(l), l.round), W = l.outer[0] - l.inner[0], y0 = Math.min(l.inner[1], l.outer[1]), y1 = Math.max(l.inner[2], l.outer[2]), h = y1 - y0;
  k.shade(body, 0.6, 0.012);
  k.fill(body, '#1a0709');
  k.clip(round(quad(l, 0.005), l.round), () => {
    k.fill(body, k.ramp(0, y0, 0, y1, '#6e0a12', '#8f1019', '#ad1822', '#8f1019'));
    if (l.led === 'stack') {
      k.fill(box(0, y0, 2, y0 + h * 0.2), '#c3c9ce');
      k.fill(box(0, y0 + h * 0.22, 2, y0 + h * 0.42), '#c06a18');
      for (const v of [0.21, 0.43, 0.7]) k.line(path([0, y0 + h * v], [2, y0 + h * v]), 0.01, '#14080a');
      for (const v of [0.5, 0.58, 0.8, 0.88]) k.line(path([0, y0 + h * v], [2, y0 + h * v]), 0.018, '#f0303a');
    } else {
      const x = l.inner[0] + W * 0.02;
      k.fill(path([x - 0.05, y0 + h * 0.12], [x + W * 0.17, y0 + h * 0.12], [x + W * 0.19, y0 + h * 0.4], [x - 0.05, y0 + h * 0.4]), '#c3c9ce');
      k.fill(path([x + W * 0.21, y0 + h * 0.12], [x + W * 0.42, y0 + h * 0.12], [x + W * 0.44, y0 + h * 0.4], [x + W * 0.23, y0 + h * 0.4]), '#b8621a');
      const q = quad(l, 0.02), led = l.led === 'loop' ? round(q, 0.02) : path([q[0][0] + W * 0.35, q[0][1] + h * 0.42], [q[1][0], q[1][1] + h * 0.4], q[2], q[3]);
      k.line(led, 0.012, '#ff2e38');
    }
  });
  if (!R.barn && !R.bumper && !s.bus) k.line(path([lw, y0], [lw, y1]), 0.006, '#0c0405');
}

// ------------------------------------------------------------------------------------------------ from above

function paintTop(k: Ink, sh: Shape, rhd: boolean): void {
  const s = sh.spec, c = s.cabin;
  if (!c) return;
  const r = sh.rails, b0 = sh.belt(c.cowl), b1 = sh.belt(c.deck), both = (f: (e: number) => void) => { f(-1); f(1); };
  // bonnet
  const nose = s.zFront - (s.cargo ? 0.42 : 0.3);
  both((e) => {
    k.seam(path([c.cowl + 0.05, e * (sh.body(c.cowl).xE - 0.075)], [nose, e * (sh.body(nose).xE - 0.06)]));
    const p = path([c.cowl + 0.1, e * 0.52], [(c.cowl + nose) / 2, e * 0.45], [nose, e * 0.33]);
    k.shade(p, 0.10, 0.05);
    k.shade(p, 0.35, 0.012, 255);
  });
  k.fill(box(c.cowl - 0.1, -b0.x + 0.04, c.cowl + 0.055, b0.x - 0.04, 0.04), BLACK);
  // windscreen and rear window, wider than they are tall
  const screen: P2[] = [[c.cowl, -b0.x], [c.cowl, b0.x], [c.roofFront, r.front.x], [c.roofFront, -r.front.x]];
  pane(k, screen, [-0.02, 0.055, 0.012, 0.055], 0.028, 0.07);
  k.fill(box(c.roofFront + 0.04, -0.09, c.roofFront + 0.2, 0.09, 0.03), BLACK); // the mirror's mount
  const w = rhd ? -1 : 1;
  for (const [x, len] of [[0.12, 0.6], [-0.52, 0.52]]) k.line(path([c.cowl - 0.05, w * (x + 0.02)], [c.cowl - 0.11, w * (x + len)]), 0.016, '#050506');
  if (s.cargo) {
    for (let z = 0.0; z > s.zRear + 0.2; z -= 0.42) k.shade(path([z, -0.75], [z, 0.75]), 0.10, 0.05);
    return;
  }
  const back: P2[] = [[c.deck, -b1.x], [c.deck, b1.x], [c.roofRear, r.rear.x], [c.roofRear, -r.rear.x]];
  if (s.bed) pane(k, back, [0.06, 0.1, 0.05, 0.1], 0.02, 0.05);
  else pane(k, back, [0.03, 0.06, 0.03, 0.06], 0.03, 0.08);
  if (s.rearWiper) k.line(path([c.deck + 0.07, 0.02], [c.deck + 0.1, -0.38]), 0.016, '#050506');
  k.fill(box(c.roofRear - 0.05, -0.15, c.roofRear - 0.02, 0.15, 0.01), '#5a0d12'); // high brake lamp
  // roof: the joints down each side, and dark glass let into some
  both((e) => k.seam(path([c.roofFront - 0.04, e * r.front.x * 0.9], [c.roofRear + 0.04, e * r.rear.x * 0.9]), 0.005));
  if (s.rails) k.fill(round([[c.roofFront - 0.1, -0.44], [c.roofFront - 0.1, 0.44], [c.roofRear + 0.35, 0.42], [c.roofRear + 0.35, -0.42]], 0.06), '#08090b');
  // boot lid
  if (c.deck > s.zRear + 0.2) both((e) => k.seam(path([c.deck - 0.02, e * (b1.x - 0.05)], [s.zRear + 0.1, e * s.rear.lid[0]])));
}

export function paintSheet(sh: Shape, rhd: boolean): Sheet {
  const s = sh.spec, k = new Ink(SHEET.w, SHEET.h), top = s.bus ? 3.2 : s.cargo ? 2.65 : s.bed ? 2.0 : 1.85, end = s.bus ? 3.2 : s.cargo ? 2.65 : 1.4;
  const side: Region = { x: 0, y: 0, w: 2048, h: 512, a0: s.zRear - 0.1, a1: s.zFront + 0.1, b0: 0.15, b1: top };
  const front: Region = { x: 0, y: 512, w: 512, h: 512, a0: -0.01, a1: 1.5, b0: 0.15, b1: end }, rear: Region = { ...front, x: 512 };
  const plan: Region = { x: 1024, y: 512, w: 1024, h: 512, a0: s.zRear - 0.1, a1: s.zFront + 0.1, b0: -1.3, b1: 1.3 };
  for (const [r, f] of [[side, paintSide], [front, paintFront], [rear, paintRear], [plan, (q: Ink, h: Shape) => paintTop(q, h, rhd)]] as [Region, (k: Ink, sh: Shape) => void][]) { k.use(r); f(k, sh); }
  return { texture: k.texture(), side, front, rear, top: plan };
}

// ------------------------------------------------------------------------------------------------ plates, wheels, signs

/** How a country's plates look. `text` holds # for a figure and @ for a letter. */
export interface PlateStyle { w: number; h: number; front: string; rear: string; ink: string; band?: string; text: string; head?: string }

/** Shared by every kind of car: eight wheels, the same eight as smears of a fast turn, six pairs of plates, a roof sign. */
export const TRIM_SHEET = { w: 1024, h: 1024, wheels: 512, smears: 64, plates: 384, sign: 64, pairs: 6 };

export function trimSheet(style: PlateStyle): THREE.DataTexture {
  const { w: W, h: H } = TRIM_SHEET, g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!, r = mulberry(5);
  g.fillStyle = '#0b0c0e';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 8; i++) wheel(g, (i % 4) * 256 + 128, Math.floor(i / 4) * 256 + 128, i);
  // each wheel spun: its mean colour at each radius
  const px = g.getImageData(0, 0, W, 512).data;
  for (let i = 0; i < 8; i++) for (let x = 0; x < W; x += 2) {
    const q = (x / W) * 127, cx = (i % 4) * 256 + 128, cy = Math.floor(i / 4) * 256 + 128, s = [0, 0, 0];
    for (let a = 0; a < 48; a++) {
      const o = (Math.floor(cy + Math.sin((a / 48) * 6.283) * q) * W + Math.floor(cx + Math.cos((a / 48) * 6.283) * q)) * 4;
      for (let c = 0; c < 3; c++) s[c] += px[o + c] / 48;
    }
    g.fillStyle = `rgb(${s.map(Math.round).join()})`;
    g.fillRect(x, 512 + i * 8, 2, 8);
  }
  for (let i = 0; i < 12; i++) plate(g, (i % 4) * 256, 576 + Math.floor(i / 4) * 128, style, i % 2 === 1, Math.floor(i / 2));
  g.fillStyle = '#fff2c8';
  g.fillRect(0, 960, 256, 64);
  g.fillStyle = '#14161a';
  g.font = 'bold 52px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('TAXI', 128, 994);
  // a bus's route number, in amber lamps
  g.fillStyle = '#0a0907';
  g.fillRect(256, 960, 256, 64);
  g.fillStyle = '#ffa61e';
  g.font = 'bold 60px monospace';
  g.fillText(String(12 + Math.floor(r() * 80)), 384, 995);
  g.fillStyle = 'rgba(10,9,7,0.55)';
  for (let i = 0; i < 256; i += 4) g.fillRect(256 + i, 960, 1, 64);
  for (let i = 0; i < 64; i += 4) g.fillRect(256, 960 + i, 256, 1);
  const d = new Uint8Array(g.getImageData(0, 0, W, H).data);
  return sheetTexture(d, W, H);
}

function plate(g: OffscreenCanvasRenderingContext2D, x: number, y: number, s: PlateStyle, rear: boolean, n: number): void {
  const r = mulberry(100 + n), letters = 'ABCDEHJKLMNPRSTUVXYZ', text = s.text.replace(/[#@]/g, (c) => (c === '#' ? String(Math.floor(r() * 10)) : letters[Math.floor(r() * letters.length)]));
  g.fillStyle = '#26292d';
  g.fillRect(x, y, 256, 128);
  g.fillStyle = rear ? s.rear : s.front;
  g.beginPath();
  g.roundRect(x + 3, y + 3, 250, 122, 10);
  g.fill();
  const band = s.band ? 26 : 0;
  if (s.band) { g.fillStyle = s.band; g.beginPath(); g.roundRect(x + 3, y + 3, band, 122, [10, 0, 0, 10]); g.fill(); }
  g.fillStyle = s.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (s.head) { g.font = '600 20px sans-serif'; g.fillText(s.head.replace(/#/g, () => String(1 + Math.floor(r() * 9))), x + 128, y + 21, 190); }
  g.save();
  // plates are far wider than their share of the sheet, so the letters are drawn tall and thin here
  g.translate(x + 128 + band / 2, y + (s.head ? 78 : 68));
  const big = s.head ? 78 : 100, k = s.w / s.h / 2;
  g.font = `bold ${big}px "Arial Narrow", "Liberation Sans Narrow", sans-serif`;
  const w = g.measureText(text).width / k;
  g.scale(Math.min(1, (226 - band) / w) / k, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

function wheel(g: OffscreenCanvasRenderingContext2D, x: number, y: number, n: number): void {
  const R = 128, disc = (r: number, c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * R, 0, 6.2832); g.fill(); };
  const turn = (k: number, f: (i: number) => void) => { for (let i = 0; i < k; i++) { g.save(); g.rotate((i / k) * 6.2832); f(i); g.restore(); } };
  g.save();
  g.translate(x, y);
  g.beginPath();
  g.rect(-R, -R, 256, 256);
  g.clip();
  disc(1.4, '#17181a');
  // sidewall: ribs, and raised lettering too small to read
  for (const [r, c] of [[0.97, '#1f2123'], [0.93, '#17181a'], [0.84, '#222426'], [0.825, '#191a1c'], [0.72, '#101112']] as [number, string][]) disc(r, c);
  g.fillStyle = '#303235';
  turn(40, (i) => { if (i % 20 < 8) g.fillRect(-2, -0.80 * R, 4 + (i % 3), 0.045 * R); });
  if (n >= 5) {
    // steel: a dished disc with round holes and a ring of nuts
    const gr = g.createRadialGradient(0, 0, 0.1 * R, 0, 0, 0.68 * R);
    for (const [t, c] of [[0, '#8d9297'], [0.45, '#a4a9ad'], [0.75, '#787d82'], [0.9, '#a9aeb2'], [1, '#6c7176']] as [number, string][]) gr.addColorStop(t, c);
    disc(0.68, '#55595d');
    disc(0.66, gr);
    g.fillStyle = '#0c0d0e';
    turn(n === 5 ? 10 : 8, () => { g.beginPath(); g.ellipse(0, -0.47 * R, 0.055 * R, 0.05 * R, 0, 0, 6.2832); g.fill(); });
    disc(0.17, '#33373b');
    g.fillStyle = '#4c5156';
    turn(n === 5 ? 10 : 5, () => { g.beginPath(); g.arc(0, -0.25 * R, 0.025 * R, 0, 6.2832); g.fill(); });
    disc(0.1, '#24272a');
  } else {
    // alloy: spokes over a brake disc
    disc(0.68, '#2a2d31');
    disc(0.655, '#08090a');
    disc(0.47, '#5d6268');
    disc(0.455, '#74797f');
    disc(0.26, '#191b1d');
    g.fillStyle = '#54595e';
    if (n === 2) { g.beginPath(); g.arc(0, 0, 0.5 * R, -0.5, 0.5); g.arc(0, 0, 0.3 * R, 0.5, -0.5, true); g.fill(); }
    const face = ['#c3c8cc', '#b4b9be', '#34383d', '#d0d4d7', '#a8adb2'][n], edge = ['#83898f', '#777d83', '#1f2225', '#9da3a8', '#6d7379'][n];
    const spoke = (r0: number, w0: number, r1: number, w1: number, dx = 0) => {
      for (const [c, d] of [[edge, 0.018], [face, 0]] as [string, number][]) {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo((-w0 - d) * R, -r0 * R); g.lineTo((dx - w1 - d) * R, -r1 * R); g.lineTo((dx + w1 + d) * R, -r1 * R); g.lineTo((w0 + d) * R, -r0 * R);
        g.fill();
      }
    };
    if (n === 0) turn(5, () => { spoke(0.1, 0.075, 0.665, 0.035, -0.12); spoke(0.1, 0.075, 0.665, 0.035, 0.12); });
    if (n === 1) turn(10, () => spoke(0.1, 0.035, 0.665, 0.045));
    if (n === 2) turn(7, () => { spoke(0.1, 0.05, 0.4, 0.04); spoke(0.36, 0.03, 0.665, 0.022, -0.12); spoke(0.36, 0.03, 0.665, 0.022, 0.12); });
    if (n === 3) turn(5, () => spoke(0.08, 0.1, 0.665, 0.085));
    if (n === 4) { disc(0.64, face); g.fillStyle = '#0d0e10'; turn(9, () => { g.beginPath(); g.ellipse(0, -0.46 * R, 0.05 * R, 0.11 * R, 0, 0, 6.2832); g.fill(); }); }
    g.lineWidth = 0.035 * R;
    g.strokeStyle = face;
    g.beginPath(); g.arc(0, 0, 0.665 * R, 0, 6.2832); g.stroke();
    disc(0.17, edge);
    disc(0.155, face);
    g.fillStyle = '#1b1d20';
    turn(5, () => { g.beginPath(); g.arc(0, -0.115 * R, 0.02 * R, 0, 6.2832); g.fill(); });
    disc(0.065, '#2c3034');
  }
  g.restore();
}

export const wheelsFor = (s: Spec): [first: number, count: number] => (s.bus ? [5, 1] : s.cargo ? [6, 1] : s.bed ? [1, 4] : [0, 5]);
