// Sand to sea island: the cyclist's rider (November 6), one of the crowd's MakeHuman figures (the body m40, CC0) in a
// pose of his own, made by pipeline/holy_cities_people.py (RIDE_OUT; its head, THE RIDER) into
// /_islands/sand-to-sea/rider.bin: seated on the road bike life-models.ts draws, the back leaned to the bars, the hands
// on the hoods, the feet on the pedals, in a short-sleeved jersey and shorts, at the crowd's own detail (about 1,900
// triangles, the jersey's, the sleeves' and the shorts' hems cut square to the body). Until November 6 he was boxes
// with a cube for a head and another for a helmet, beside the crowd's figures (Jack's proxy, November 6).
//
// THE LEGS. The file carries twelve frames of offsets per vertex, the rig posed with the cranks a twelfth of a turn on
// each time (frame 0 the mesh's own, the cranks level, the left pedal forward). Here they go into a float texture
// (a row a frame, and twelve rows more of the normals each frame has, worked out here from the welded surface), which
// life.ts reads in the vertex stage by the crank's angle from the ride's texture, mixing the two frames either side:
// a foot keeps to its pedal through the turn (the twelve frames' chords leave it 6 mm off the circle at most).
//
// THE HELMET. Made here on the figure's crown (its anchors: crown, up, forward): a shell longer than it is wide, low
// over the brow and lower at the back, white with three dark vents along it and a dark rim.
import * as THREE from 'three/webgpu';

type V3 = [number, number, number];
const PART = { skin: 0, hair: 1, top: 2, legs: 3, shoes: 4, shirt: 5, hem: 6, eyes: 7, phone: 8 } as const;

export interface RiderLook { jersey: V3; shorts: V3; skin: V3; shoes: V3; hair: V3; helmet: V3; trim: V3 }

export interface Rider {
  geometry: THREE.BufferGeometry;
  /** RGBA float, width the figure's vertices, rows 0..frames-1 each frame's offsets, rows frames..2 frames-1 its normals */
  frames: THREE.DataTexture;
  count: number;
  nv: number;
  triangles: number;
  bytes: number;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The helmet on the crown: positions, normals, colours (non-indexed). */
function helmet(crown: V3, up0: V3, fwd0: V3, white: V3, dark: V3) {
  const out = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
  const U = norm(up0), R = norm(cross(U, norm(fwd0))), F = norm(cross(R, U));
  // the shell's centre a little behind and under the crown; half-widths across, along and up
  const base = add(add(crown, scale(U, -0.095)), scale(F, -0.012));
  const rx = 0.108, rz = 0.142, ry = 0.118;
  const seg = 16, rings = 5;
  const pt = (i: number, j: number): V3 => {
    const a = (i / seg) * Math.PI * 2, b = (j / rings) * (Math.PI / 2);
    // the rim lower at the back (sin a < 0 behind)
    const drop = j === 0 ? Math.max(0, -Math.sin(a)) * 0.035 : 0;
    const h = Math.cos(b);
    return add(add(base, scale(U, Math.sin(b) * ry - drop)), add(scale(R, Math.cos(a) * h * rx), scale(F, Math.sin(a) * h * rz)));
  };
  const tri = (a: V3, b: V3, c: V3, col: V3, outward: V3) => {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let pts = [a, b, c];
    if (dot(n, outward) < 0) { n = scale(n, -1); pts = [a, c, b]; }
    for (const p of pts) { out.pos.push(...p); out.nor.push(...n); out.col.push(...col); }
  };
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < seg; i++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p01 = pt(i, j + 1), p11 = pt(i + 1, j + 1);
      const outward = sub(scale(add(p00, p11), 0.5), base);
      // the vents: three dark runs front to back over the top (across the sectors at the sides of each), the rim dark
      const across = Math.cos(((i + 0.5) / seg) * Math.PI * 2);
      const vent = j >= 2 && j < rings - 1 && (Math.abs(across - 0.38) < 0.13 || Math.abs(across + 0.38) < 0.13);
      const col = j === 0 || vent ? dark : white;
      tri(p00, p10, p11, col, outward);
      if (j < rings - 1) tri(p00, p11, p01, col, outward);
    }
  return out;
}

/** Reads rider.bin (HCR1: pipeline/holy_cities_people.py's HCP2 layout with RIDE_FRAMES offsets a vertex) into the
 *  near level's geometry (position, normal, `rc` the colour with the occlusion in it, `ro` the occlusion, and `rv` the
 *  vertex's column in the frames' texture, -1 for the helmet) and the frames' texture. */
export async function loadRider(url: string, look: RiderLook): Promise<Rider> {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'HCR1') throw new Error('rider.bin: not HCR1');
  const hn = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hn)));
  const base = 8 + hn, q = 1 / head.qpos, K: number = head.frames;
  const fig = head.figures[0];
  const r = fig.levels.near;
  const nv: number = r.vertices;
  const P = new Int16Array(buf, base + r.position, nv * 3), N = new Int8Array(buf, base + r.normal, nv * 3);
  const T = new Uint8Array(buf, base + r.part, nv), A = new Uint8Array(buf, base + r.ao, nv), M = new Int16Array(buf, base + r.morph, nv * K * 3);
  const I = new Uint16Array(buf, base + r.index, r.triangles * 3);
  const colOf = (p: number): V3 =>
    p === PART.top || p === PART.shirt || p === PART.hem ? look.jersey : p === PART.legs ? look.shorts : p === PART.shoes ? look.shoes
      : p === PART.hair ? look.hair : p === PART.eyes ? [0.01, 0.01, 0.012] : look.skin;
  // the helmet
  const an = fig.anchors;
  const hm = helmet(an.crown, an.up, an.fwd, look.helmet, look.trim);
  const nh = hm.pos.length / 3;
  const count = nv + nh;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), rv = new Float32Array(count), ro = new Float32Array(count).fill(1);
  for (let i = 0; i < nv; i++) {
    for (let c = 0; c < 3; c++) pos[3 * i + c] = P[3 * i + c] * q;
    const x = N[3 * i] / 127, y = N[3 * i + 1] / 127, z = N[3 * i + 2] / 127, l = Math.hypot(x, y, z) || 1;
    nor[3 * i] = x / l; nor[3 * i + 1] = y / l; nor[3 * i + 2] = z / l;
    const ao = (A[i] / 255) * 0.8 + 0.2, k = ao * 0.35 + 0.65, cc = colOf(T[i]);
    col[3 * i] = cc[0] * k; col[3 * i + 1] = cc[1] * k; col[3 * i + 2] = cc[2] * k;
    rv[i] = i;
    ro[i] = ao;
  }
  for (let i = 0; i < nh; i++) {
    const j = nv + i;
    for (let c = 0; c < 3; c++) { pos[3 * j + c] = hm.pos[3 * i + c]; nor[3 * j + c] = hm.nor[3 * i + c]; col[3 * j + c] = hm.col[3 * i + c]; }
    rv[j] = -1;
  }
  const idx = new Uint32Array(I.length + nh);
  idx.set(I);
  for (let i = 0; i < nh; i++) idx[I.length + i] = nv + i;

  // the frames' texture: each frame's offsets, and its normals (the file's normal turned by what the welded surface's
  // normal does between frame 0 and that frame)
  const weld = new Int32Array(nv);
  const keys = new Map<string, number>();
  for (let i = 0; i < nv; i++) {
    const k = `${P[3 * i]},${P[3 * i + 1]},${P[3 * i + 2]}`;
    let w = keys.get(k);
    if (w === undefined) keys.set(k, (w = keys.size));
    weld[i] = w;
  }
  const nw = keys.size;
  const normalsAt = (f: number) => {
    const at = (i: number, c: number) => P[3 * i + c] * q + M[(i * K + f) * 3 + c] * q;
    const acc = new Float64Array(nw * 3);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const e1: V3 = [at(b, 0) - at(a, 0), at(b, 1) - at(a, 1), at(b, 2) - at(a, 2)];
      const e2: V3 = [at(c, 0) - at(a, 0), at(c, 1) - at(a, 1), at(c, 2) - at(a, 2)];
      const n = cross(e1, e2);
      for (const v of [a, b, c]) for (let k = 0; k < 3; k++) acc[weld[v] * 3 + k] += n[k];
    }
    return acc;
  };
  const n0 = normalsAt(0);
  const tex = new Float32Array(nv * 2 * K * 4);
  for (let f = 0; f < K; f++) {
    const nf = f === 0 ? n0 : normalsAt(f);
    for (let i = 0; i < nv; i++) {
      const o = (f * nv + i) * 4;
      for (let c = 0; c < 3; c++) tex[o + c] = M[(i * K + f) * 3 + c] * q;
      const w = weld[i];
      const a = norm([n0[w * 3], n0[w * 3 + 1], n0[w * 3 + 2]]), b = norm([nf[w * 3], nf[w * 3 + 1], nf[w * 3 + 2]]);
      const n = norm([nor[3 * i] + b[0] - a[0], nor[3 * i + 1] + b[1] - a[1], nor[3 * i + 2] + b[2] - a[2]]);
      const on = ((K + f) * nv + i) * 4;
      tex[on] = n[0]; tex[on + 1] = n[1]; tex[on + 2] = n[2];
    }
  }
  const frames = new THREE.DataTexture(tex, nv, 2 * K, THREE.RGBAFormat, THREE.FloatType);
  frames.minFilter = frames.magFilter = THREE.NearestFilter;
  frames.generateMipmaps = false;
  frames.needsUpdate = true;

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('rc', new THREE.BufferAttribute(col, 3));
  g.setAttribute('rv', new THREE.BufferAttribute(rv, 1));
  g.setAttribute('ro', new THREE.BufferAttribute(ro, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return { geometry: g, frames, count, nv, triangles: idx.length / 3, bytes: buf.byteLength };
}

/** The rider's frames (the file's RIDE_FRAMES). */
export const RIDER_FRAMES = 12;
