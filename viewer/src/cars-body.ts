// Car bodies: design tables, and the lofts that turn them into geometry at three levels of detail.
//
// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// (js/cars.js, js/vehicles.js, js/bus.js). The shapes are unbranded; the painting that goes over them is in cars-paint.ts.
//
// A body is lofted from cross-sections worked out of a few side and plan curves, with elliptical roundings into the nose
// and tail, tucked sills and arches over the wheels; a second, open loft on the belt line is the glasshouse.
import * as THREE from 'three/webgpu';
import { LoftGeometry } from 'three/addons/geometries/LoftGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { halfProfile, lerp, smooth, type Cabin, type Level, type P2, type Shape, type Tip } from './cars-shape';

export { SPECS, Shape, type Level } from './cars-shape';

/** What a surface is; the shader reads it from the `part` attribute. */
export const PART = { BODY: 0, GLASS: 1, TYRE: 2, WHEEL: 3, TRIM: 4, MIRROR: 5, SIGN: 6 };

// ------------------------------------------------------------------------------------------------ lofting

/** Winds left bottom, over the top, right bottom. */
function mirrored(right: P2[], top: number, z: number): THREE.Vector3[] {
  return [...right.map(([x, y]) => new THREE.Vector3(-x, y, z)), new THREE.Vector3(0, top, z), ...right.slice().reverse().map(([x, y]) => new THREE.Vector3(x, y, z))];
}

function bodyStations(sh: Shape, level: Level): number[] {
  const s = sh.spec, zs: number[] = [], add = (z: number) => zs.push(Math.min(s.zFront, Math.max(s.zRear, z)));
  add(s.zFront);
  add(s.zRear);
  const longest = (t: Tip) => Math.max(...Object.values(t).map((v) => v[0])), nose = longest(s.nose), tail = longest(s.tail);
  for (const u of [[0.05, 0.75], [0, 0.45, 0.78, 0.95], [0, 0.3, 0.52, 0.7, 0.83, 0.92, 0.97, 0.993]][level]) {
    add(s.zFront - nose * (1 - u));
    add(s.zRear + tail * (1 - u));
  }
  const k = [0, 6, 8][level];
  if (k) for (const a of sh.axles) for (let i = 0; i <= k; i++) add(a + sh.archR * Math.cos((i / k) * Math.PI));
  if (s.cabin) { add(s.cabin.cowl); add(s.cabin.deck); }
  zs.sort((a, b) => b - a);
  const eps = [0.12, 0.03, 0.004][level], out: number[] = [];
  for (const z of zs) if (!out.length || out[out.length - 1] - z > eps) out.push(z);
  out[out.length - 1] = s.zRear;
  const full = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i], m = (a + b) / 2, under = s.cabin && m < s.cabin.cowl - 0.1 && m > s.cabin.deck + 0.1;
    const n = Math.ceil((a - b) / (level < 2 ? 3 : under ? 0.5 : s.step ?? 0.27) - 0.15);
    for (let j = 1; j < n; j++) full.push(lerp(a, b, j / n));
    full.push(b);
  }
  return full;
}

/** Tags a piece with what it is. The second number is filled in later for the body: how far it lies behind the nose or tail. */
function part(g: THREE.BufferGeometry, id: number): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) a[i * 2] = id;
  g.setAttribute('part', new THREE.BufferAttribute(a, 2));
  return g;
}

/** Closes a leaned tip with a grid that follows the lean. */
function tipCap(right: P2[], top: number, z: number, sh: Shape, front: boolean, cols: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], row = cols + 1;
  right.forEach(([x, y], i) => {
    for (let j = 0; j <= cols; j++) {
      const px = x * ((2 * j) / cols - 1);
      pos.push(px, y, sh.rake(i ? px : x, y, z));
    }
  });
  const apex = pos.length / 3, tri = (a: number, b: number, c: number) => (front ? idx.push(a, b, c) : idx.push(a, c, b));
  pos.push(0, top, sh.rake(0, top, z));
  for (let i = 0; i < right.length - 1; i++) for (let j = 0; j < cols; j++) {
    const a = i * row + j;
    tri(a, a + 1, a + row + 1);
    tri(a, a + row + 1, a + row);
  }
  for (let j = 0; j < cols; j++) tri((right.length - 1) * row + j, (right.length - 1) * row + j + 1, apex);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function bodyLoft(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, stations = bodyStations(sh, level);
  const sections = stations.map((z) => {
    const b = sh.body(z, level > 0), sec = mirrored(halfProfile(b, level, s), b.yT, z);
    for (const p of sec) p.z = sh.rake(p.x, p.y, z);
    return sec;
  });
  const loft = new LoftGeometry(sections, { closed: false }), under = new LoftGeometry(sections.map((c) => [c[c.length - 1], c[0]]), { closed: false });
  const cols = level === 2 ? 4 : level === 1 ? 2 : 1, ring = sections[0].length, right = (ring - 1) / 2, nL = loft.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  const caps = [0, stations.length - 1].map((i) => {
    const b = sh.body(stations[i]), cap = tipCap(halfProfile(b, level, s), b.yT, stations[i], sh, i === 0, cols), nC = cap.attributes.normal;
    // the cap and the loft share the light where they meet
    const blend = (l: number, c: number) => {
      v.fromBufferAttribute(nL, l).add(w.fromBufferAttribute(nC, c)).normalize();
      nL.setXYZ(l, v.x, v.y, v.z);
      nC.setXYZ(c, v.x, v.y, v.z);
    };
    for (let k = 1; k < right; k++) {
      blend(i * ring + k, k * (cols + 1));
      blend(i * ring + ring - 1 - k, k * (cols + 1) + cols);
    }
    blend(i * ring + right, right * (cols + 1));
    return part(cap, PART.BODY);
  });
  const out = [part(loft, PART.BODY), ...caps];
  for (const g of out) {
    const p = g.attributes.position, a = g.attributes.part;
    for (let i = 0; i < p.count; i++) {
      const front = p.getZ(i) > 0;
      a.setY(i, Math.max(0, (front ? 1 : -1) * (sh.tipZ(p.getY(i), front) - p.getZ(i))));
    }
  }
  if (level) out.push(part(under, PART.TRIM));
  return out;
}

function cabinLoft(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, c = s.cabin!;
  if (s.cargo) return cargoLoft(sh, level);
  const zs = [
    ...[[0], [0, 0.4], [0, 0.1, 0.24, 0.42, 0.62, 0.82]][level].map((t) => lerp(c.cowl, c.roofFront, t)),
    ...[[0], [0, 0.5], [0, 0.25, 0.5, 0.75]][level].map((t) => lerp(c.roofFront, c.roofRear, t)),
    ...[[1, 0], [1, 0.5, 0], [1, 0.8, 0.6, 0.4, 0.22, 0.1, 0]][level].map((t) => lerp(c.deck, c.roofRear, t)),
  ];
  const secs = zs.map((z) => {
    const q = sh.cabin(z), right: P2[] = [[q.beltX, q.beltY]];
    if (level === 2) for (const t of [1 / 3, 2 / 3]) right.push([lerp(q.beltX, q.railX, t) + q.bulge * 4 * t * (1 - t), lerp(q.beltY, q.railY, t)]);
    right.push([q.railX, q.railY]);
    for (const f of [[], [0.4], [0.2, 0.42, 0.68]][level]) {
      const th = (f * Math.PI) / 2;
      right.push([q.railX * Math.cos(th) ** (2 / c.roofRound), q.railY + q.h * Math.sin(th) ** (2 / c.roofRound)]);
    }
    return mirrored(right, q.railY + q.h, z);
  });
  return [part(new LoftGeometry(secs, { closed: false }), PART.GLASS)];
}

/** A van's upper body in one loft: the cab's glass, then a roof that rises and runs level over the box to a flat back. */
function cargoLoft(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, c = s.cabin!, cargo = s.cargo!, rise = smooth(cargo.rise), full = Math.max(...cargo.rise.map((p) => p[1]));
  const H = c.roofEdge + c.roofCrown, rr = sh.rails.rear, b0 = sh.belt(c.roofRear), lean = (b0.x - rr.x) / (rr.y - b0.y), n = cargo.roofRound;
  const section = (z: number) => {
    let q: Cabin;
    if (z >= c.roofRear) q = sh.cabin(z);
    else {
      const b = sh.belt(z);
      q = { z, beltX: b.x, beltY: b.y, railX: b.x - (rr.y - b.y) * lean, railY: rr.y, h: H, bulge: c.bulge };
    }
    const up = z < c.roofFront ? rise(z) : 0, hR = lerp(q.h, cargo.roofEdge, Math.min(1, up / full)), top = q.railY + q.h + up, sy = top - hR, sx = q.railX - (sy - q.railY) * lean;
    const round = (f: number): P2 => [sx * Math.cos((f * Math.PI) / 2) ** (2 / n), sy + hR * Math.sin((f * Math.PI) / 2) ** (2 / n)];
    const right: P2[] = [[q.beltX, q.beltY]];
    if (level === 2) {
      for (const t of [1 / 3, 2 / 3]) right.push([lerp(q.beltX, q.railX, t) + q.bulge * 4 * t * (1 - t), lerp(q.beltY, q.railY, t)]);
      right.push([q.railX, q.railY]);
      const k = Math.min(1, up / 0.05), r0 = round(0.1);
      right.push([lerp(r0[0], sx, k), lerp(r0[1], sy, k)]);
    } else right.push([sx, sy]);
    for (const f of level === 2 ? [0.2, 0.42, 0.68] : [0.45]) right.push(round(f));
    return mirrored(right, top, z);
  };
  const zr = s.zRear, end = cargo.rise.find((p) => p[1] === full)![0];
  const zs = level === 2 ? [...[0, 0.12, 0.3, 0.55, 0.8].map((t) => lerp(c.cowl, c.roofFront, t)), ...cargo.rise.map((p) => p[0]).filter((z) => z > zr), zr + 0.045, zr + 0.015, zr]
    : level === 1 ? [c.cowl, lerp(c.cowl, c.roofFront, 0.5), c.roofFront, lerp(c.roofFront, end, 0.4), end, zr] : [c.cowl, c.roofFront, end, zr];
  const out = [part(new LoftGeometry(zs.map(section), { closed: false, capEnd: true }), PART.GLASS)];
  if (level === 2) {
    const [b, t, d] = cargo.bumper;
    out.push(part(roundedBox(sh.body(zr + 0.1).W, (t - b) / 2, d * 2, 0.03).translate(0, (b + t) / 2, zr), PART.TRIM));
  }
  return out;
}

function roundedBox(hw: number, hh: number, depth: number, r: number, bevel = 0.012): THREE.BufferGeometry {
  const w = hw - bevel, h = hh - bevel, q = Math.max(0.002, r - bevel), s = new THREE.Shape();
  s.moveTo(-w + q, -h).lineTo(w - q, -h).quadraticCurveTo(w, -h, w, -h + q).lineTo(w, h - q).quadraticCurveTo(w, h, w - q, h)
    .lineTo(-w + q, h).quadraticCurveTo(-w, h, -w, h - q).lineTo(-w, -h + q).quadraticCurveTo(-w, -h, -w + q, -h);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 2 });
  return g.translate(0, 0, -(depth - 2 * bevel) / 2);
}

/** Tyre, rim and the dark liner of the arch behind it. */
function wheels(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, r = s.wheelRadius, rim = r * 0.68, width = s.bus ? 0.3 : r * 0.66, out: THREE.BufferGeometry[] = [];
  const v = (x: number, y: number) => new THREE.Vector2(x, y);
  for (const side of [-1, 1]) for (const z of sh.axles) {
    const list: THREE.BufferGeometry[] = [];
    const seg = level === 2 ? 28 : 12;
    if (level === 0) list.push(part(new THREE.CircleGeometry(r, 6).rotateX(-Math.PI / 2).translate(0, width / 2 + 0.01, 0), PART.WHEEL));
    else if (level === 1) {
      list.push(part(new THREE.CylinderGeometry(r, r, width, seg, 1, true), PART.TYRE), part(new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2).translate(0, width / 2, 0), PART.WHEEL));
    } else {
      list.push(
        part(new THREE.LatheGeometry([v(rim, -width * 0.42), v(r * 0.86, -width * 0.5), v(r * 0.97, -width * 0.42), v(r, -width * 0.3), v(r, width * 0.3), v(r * 0.97, width * 0.42), v(r * 0.86, width * 0.5), v(rim + 0.004, width * 0.42)], seg), PART.TYRE),
        part(new THREE.LatheGeometry([v(rim + 0.004, width * 0.42), v(rim - 0.012, width * 0.4), v(rim * 0.86, width * 0.3), v(rim * 0.3, s.bus ? width * 0.05 : width * 0.33), v(0.001, s.bus ? width * 0.1 : width * 0.35)], seg), PART.WHEEL),
        part(new THREE.CircleGeometry(rim + 0.01, 12).rotateX(Math.PI / 2).translate(0, -width * 0.4, 0), PART.TRIM),
      );
    }
    for (const g of list) out.push(g.rotateZ((-side * Math.PI) / 2).translate(side * s.wheelX, r, z));
    if (level) {
      const y0 = sh.body(z, false).sill, x = side * (s.wheelX - width * 0.5 - 0.02), power = s.archPower ?? 2;
      for (const f of level === 2 ? [side, -side] : [side]) {
        const g = new THREE.CircleGeometry(1, level === 2 ? 14 : 6, 0, Math.PI), p = g.attributes.position;
        if (power !== 2) for (let i = 1; i < p.count; i++) p.setY(i, (1 - Math.min(1, Math.abs(p.getX(i))) ** power) ** (1 / power));
        out.push(part(g.scale(sh.archR + 0.015, r + sh.archR - y0 + 0.015, 1).rotateY((f * Math.PI) / 2).translate(x, y0, z), PART.TRIM));
      }
    }
  }
  return out;
}

function mirrors(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, out: THREE.BufferGeometry[] = [], [sx, sy, sz] = s.mirror ?? [1, 1, 1];
  if (s.bus) {
    for (const side of [-1, 1]) {
      out.push(part(new THREE.BoxGeometry(0.045, 0.045, 0.5).rotateX(0.35).rotateY(side * 0.3).translate(side * 1.12, 2.62, s.zFront - 0.02), PART.TRIM));
      out.push(part(roundedBox(0.1, 0.21, 0.07, 0.03).translate(side * 1.26, 2.36, s.zFront + 0.2), PART.TRIM));
    }
    return out;
  }
  const z = s.cabin!.cowl - 0.17, c = sh.cabin(z);
  for (const side of [-1, 1]) {
    const x = side * (c.beltX + 0.15), y = c.beltY + 0.085;
    if (level === 1) out.push(part(new THREE.BoxGeometry(0.2 * sx, 0.12 * sy, 0.085 * sz).translate(x, y, z - 0.02), PART.MIRROR));
    else out.push(
      part(roundedBox(0.1, 0.06, 0.1, 0.035, 0.018).scale(sx, sy, sz).rotateY(side * 0.12).translate(x, y, z - 0.02), PART.MIRROR),
      part(new THREE.BoxGeometry(0.12, 0.035, 0.06).rotateZ(side * 0.35).translate(side * (c.beltX + 0.04), c.beltY + 0.045, z), PART.TRIM),
    );
  }
  return out;
}

function extras(sh: Shape, level: Level): THREE.BufferGeometry[] {
  const s = sh.spec, c = s.cabin, out: THREE.BufferGeometry[] = [], bar = (secs: THREE.Vector3[][]) => out.push(part(new LoftGeometry(secs, { capStart: true, capEnd: true }), PART.TRIM));
  if (s.rails && c && level === 2) for (const side of [-1, 1]) bar([0.04, 0.1, 0.9, 0.96].map((t, i) => {
    const z = lerp(c.roofFront, c.roofRear, t), q = sh.cabin(z), x = side * q.railX * 0.82, y = sh.roofTop(q, x) + (i % 3 ? 0.042 : 0.002);
    return [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => new THREE.Vector3(x + a * 0.015, y + b * 0.013, z));
  }));
  if (c && !s.cargo && !s.bed && level === 2) {
    // an aerial fin at the back of the roof
    const z = lerp(c.roofFront, c.roofRear, 0.93), y = sh.roofTop(sh.cabin(z), 0) - 0.008, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.022, y, z - 0.05, 0.022, y, z - 0.05, 0, y, z + 0.1, 0, y + 0.062, z - 0.055], 3));
    g.setIndex([0, 2, 3, 2, 1, 3, 1, 0, 3]);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    out.push(part(flat, PART.MIRROR));
  }
  if (s.bed && c) {
    // the load bed, covered
    const secs = [c.deck - 0.01, s.zRear + 0.08].map((z) => {
      const b = sh.body(z), x = b.xE - 0.045, y = b.yE + 0.012;
      return ([[-x, y], [-x + 0.006, y + 0.032], [-x + 0.056, y + 0.032], [-x + 0.068, y + 0.018], [x - 0.068, y + 0.018], [x - 0.056, y + 0.032], [x - 0.006, y + 0.032], [x, y]] as P2[]).map(([a, h]) => new THREE.Vector3(a, h, z));
    });
    if (level) out.push(part(new LoftGeometry(secs, { closed: false, capEnd: true }), PART.TRIM));
  }
  if (s.sign && c) {
    const z = lerp(c.roofFront, c.roofRear, 0.3), y = sh.roofTop(sh.cabin(z), 0);
    out.push(part((level === 2 ? roundedBox(0.26, 0.07, 0.16, 0.03, 0.02) : new THREE.BoxGeometry(0.52, 0.14, 0.16)).translate(0, y + 0.078, z), PART.SIGN));
    if (level === 2) out.push(part(new THREE.BoxGeometry(0.44, 0.03, 0.12).translate(0, y + 0.004, z), PART.TRIM));
  }
  if (s.bus && level) {
    // plant on the roof
    const roof = s.edge[0][1] + s.crown[0][1];
    for (const [z, l] of [[3.0, 2.6], [-3.6, 2.4]]) out.push(part((level === 2 ? roundedBox(0.92, 0.12, l, 0.08, 0.04) : new THREE.BoxGeometry(1.84, 0.24, l)).translate(0, roof + 0.07, z), PART.MIRROR));
  }
  return out;
}

export function carGeometry(sh: Shape, level: Level): THREE.BufferGeometry {
  return mergeGeometries([...bodyLoft(sh, level), ...(sh.spec.bus ? [] : cabinLoft(sh, level)), ...wheels(sh, level), ...(level ? mirrors(sh, level) : []), ...extras(sh, level)]);
}
