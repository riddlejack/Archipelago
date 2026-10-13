// The rock kit for the Australia cliff's trial `?rock=kit` (round six, trial 1: site/src/islands/australia/cliff/kit.ts
// is the manual): three CC0 photogrammetry scans of bedded sea-cliff limestone from Poly Haven, made into a library of
// rock the island lays along his wall at mount.
//
//   node pipeline/australia_rock/kit/bake_kit.mjs
//
// What it does, per scan (glTF 2k from Poly Haven; downloads cached in $KIT_CACHE, by default the system's tmp, never
// the repo):
//   - the mesh simplified with meshoptimizer to two levels (LEVELS: the error in metres each may make);
//   - its relief high-passed: the scan's front envelope (the most forward surface on a 25 cm grid, blurred over
//     ENV.sigma metres) taken off every vertex's depth, so what is kept is the rock's shape from centimetres to a few
//     metres (blocks, joints, ledges, notches) and the scan's own lean and curve go; the island puts that relief on his
//     face's measured sheet (face.ts), so the large shape stays his;
//   - its triangles sorted into 1 m columns along the scan, so the island cuts a window out without a search; per
//     column the face's own top and foot (steep, forward triangles), so a window keeps clear of the grass on top and the
//     beach at the bottom;
//   - its textures into two atlases (a quadrant a scan): the diffuse as detail about the face's own mean colour (the
//     island multiplies it by the unit's colour from his band table), the normal map's x and y with the scan's ambient
//     occlusion in blue.
// Writes site/public/_islands/australia/kit/: kit.json (the layout), kit.bin and fine.bin (gzip, no name or time: byte
// for byte), diff.webp, nor.webp, manifest.json (each asset's id, URL, licence, sha256 and what was done to it).
//
// (r7 download) The library as it is held in memory (kit.json's `bytes`: every level's positions, uvs, indices and
// columns at the offsets kit.json gives, as round six's kit.bin was) is now sent in two files, each level's arrays
// through meshoptimizer's codecs (positions as int16 x, y, d and a zero, uvs as uint16 u, v, the index buffer; the
// columns as they are) and then gzip: kit.bin the coarse level (what the island lays and draws before the reveal),
// fine.bin the fine level (asked for only within 40 m of the eye; the workers fetch it after the laying). Lossless:
// the decoded library is round six's byte for byte (checked here against what was encoded). The atlases: the tone
// at 4096 px and WebP q50, the normal and occlusion at 2048 px and q88 (look 3 keeps 0.14 of the tone near and 0.6 of
// the normal map: 6.57 MB of atlases became 2.32 MB with no difference seen at W4, P3, P4, S1, P1 or the start view).
// KIT_BEFORE=1 also writes the atlases as they were (diff-r7.webp, nor-r7.webp: 4096 px, q82 and q88) for the lab's
// `?kitdl=0`; they are not part of the page.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SITE = join(ROOT, 'site');
const OUT = join(SITE, 'public/_islands/australia/kit');
const CACHE = process.env.KIT_CACHE ?? join(tmpdir(), 'australia-kit-scans');
const require = createRequire(join(SITE, 'package.json'));
const { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } = require('meshoptimizer');
const sharp = require('sharp');

/** The scans (Poly Haven, CC0), in atlas order: quadrant k at ((k % 2) / 2, floor(k / 2) / 2). */
const SCANS = ['coastal_cliff_02', 'coastal_cliff_04', 'coastal_cliff_01'];
/** The levels: the error each may make (metres, meshoptimizer's absolute error). */
const LEVELS = [0.018, 0.05];
/** The envelope: grid cell and the blur (metres). */
const ENV = { cell: 0.25, sigma: 2.5 };
/** The relief kept (metres about the envelope): a triangle with a corner beyond it is not the face (boulders on the
 *  beach in front, the grass going back over the top). */
const KEEP_D = [-3.2, 2.2];
/** Quantization of the stored positions (metres a step, int16). */
const Q = 0.002;
/** The detail map: the diffuse over the face's mean, chroma kept at CHROMA (the rest its luminance alone), at 0.5. */
const CHROMA = 0.35;
const RES = 2048;
/** (r7 download) The atlases as sent: [px, WebP quality] for the tone and for the normal map; WebP effort 6. */
const SEND = { diff: [4096, 50], nor: [2048, 88] };
const BEFORE = { diff: [4096, 82], nor: [4096, 88] };

const sha = (b) => createHash('sha256').update(b).digest('hex');
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

async function fetchTo(url, file) {
  if (existsSync(file)) return readFileSync(file);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, b);
  return b;
}

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
mkdirSync(OUT, { recursive: true });
const manifest = { $comment: 'Written by pipeline/australia_rock/kit/bake_kit.mjs; do not edit by hand.', licence: 'CC0 1.0 Universal', licence_url: 'https://creativecommons.org/publicdomain/zero/1.0/', source: 'Poly Haven (polyhaven.com)', scans: {} };
const meta = { $comment: 'Written by pipeline/australia_rock/kit/bake_kit.mjs (its head says what each part is).', q: Q, levels: LEVELS, env: ENV, chroma: CHROMA, scans: [] };
const chunks = [];
let at = 0;
// (r7 download) what is sent: per file (0 kit.bin, the coarse level; 1 fine.bin, the fine) the encoded streams
const sent = [[], []];
const sentAt = [0, 0];
const send = (file, u8) => {
  const pad = (4 - (sentAt[file] % 4)) % 4;
  if (pad) sent[file].push(new Uint8Array(pad)), (sentAt[file] += pad);
  sent[file].push(u8);
  const o = sentAt[file];
  sentAt[file] += u8.byteLength;
  return [o, u8.byteLength];
};
const push = (arr) => {
  const pad = (4 - (at % 4)) % 4;
  if (pad) chunks.push(new Uint8Array(pad)), (at += pad);
  const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  chunks.push(b);
  const o = at;
  at += b.byteLength;
  return o;
};
const diffAtlas = Buffer.alloc(RES * 2 * RES * 2 * 3, 128);
const norAtlas = Buffer.alloc(RES * 2 * RES * 2 * 3, 128);

for (let k = 0; k < SCANS.length; k++) {
  const id = SCANS[k];
  const t0 = performance.now();
  const info = JSON.parse(await fetchTo(`https://api.polyhaven.com/info/${id}`, join(CACHE, id, 'info.json')));
  const files = JSON.parse(await fetchTo(`https://api.polyhaven.com/files/${id}`, join(CACHE, id, 'files.json')));
  const g2k = files.gltf['2k'].gltf;
  const inc = g2k.include;
  const pick = (re) => Object.entries(inc).find(([p]) => re.test(p));
  const [binName, binInfo] = pick(/\.bin$/);
  const [, diffInfo] = pick(/_diff_2k\.jpg$/);
  const [, norInfo] = pick(/_nor_gl_2k\.jpg$/);
  const [, armInfo] = pick(/_arm_2k\.jpg$/);
  const gltfBytes = await fetchTo(g2k.url, join(CACHE, id, `${id}_2k.gltf`));
  const bin = await fetchTo(binInfo.url, join(CACHE, id, binName.split('/').pop()));
  const diffJpg = await fetchTo(diffInfo.url, join(CACHE, id, 'diff_2k.jpg'));
  const norJpg = await fetchTo(norInfo.url, join(CACHE, id, 'nor_gl_2k.jpg'));
  const armJpg = await fetchTo(armInfo.url, join(CACHE, id, 'arm_2k.jpg'));
  const g = JSON.parse(gltfBytes);
  const acc = (i, C) => {
    const a = g.accessors[i];
    const bv = g.bufferViews[a.bufferView];
    const n = a.count * { VEC3: 3, VEC2: 2, SCALAR: 1 }[a.type];
    const out = new C(n);
    out.set(new C(bin.buffer.slice(bin.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), bin.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0) + n * C.BYTES_PER_ELEMENT)));
    return out;
  };
  const prim = g.meshes[0].primitives[0];
  const P = acc(prim.attributes.POSITION, Float32Array);
  const UV = acc(prim.attributes.TEXCOORD_0, Float32Array);
  const I0 = acc(prim.indices, Uint32Array);
  const nv0 = P.length / 3;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < nv0; i++) {
    x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]);
    y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]);
  }
  // ---- the envelope: the most forward surface on a grid, holes filled, blurred
  const C = ENV.cell;
  const gw = Math.ceil((x1 - x0) / C) + 1;
  const gh = Math.ceil((y1 - y0) / C) + 1;
  let env = new Float32Array(gw * gh).fill(-Infinity);
  for (let i = 0; i < nv0; i++) {
    const c = Math.round((P[i * 3] - x0) / C) + Math.round((P[i * 3 + 1] - y0) / C) * gw;
    env[c] = Math.max(env[c], P[i * 3 + 2]);
  }
  for (let pass = 0; pass < 400; pass++) {
    let empty = 0;
    const next = env.slice();
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      if (env[j * gw + i] > -Infinity) continue;
      let s = 0, n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= gw || b >= gh) continue;
        const v = env[b * gw + a];
        if (v > -Infinity) (s += v), n++;
      }
      if (n) next[j * gw + i] = s / n;
      else empty++;
    }
    env = next;
    if (!empty) break;
  }
  const blur = (src, w, h, sig) => {
    const r = Math.ceil(sig * 3);
    const ker = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sig * sig)));
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let s = 0, n = 0;
      for (let t = -r; t <= r; t++) { const a = Math.min(w - 1, Math.max(0, i + t)); s += src[j * w + a] * ker[t + r]; n += ker[t + r]; }
      tmp[j * w + i] = s / n;
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let s = 0, n = 0;
      for (let t = -r; t <= r; t++) { const b = Math.min(h - 1, Math.max(0, j + t)); s += tmp[b * w + i] * ker[t + r]; n += ker[t + r]; }
      out[j * w + i] = s / n;
    }
    return out;
  };
  const envS = blur(env, gw, gh, ENV.sigma / C);
  const envAt = (x, y) => {
    const fx = Math.max(0, Math.min(gw - 1.001, (x - x0) / C));
    const fy = Math.max(0, Math.min(gh - 1.001, (y - y0) / C));
    const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
    return envS[j * gw + i] * (1 - a) * (1 - b) + envS[j * gw + i + 1] * a * (1 - b) + envS[(j + 1) * gw + i] * (1 - a) * b + envS[(j + 1) * gw + i + 1] * a * b;
  };
  const D = new Float32Array(nv0);
  for (let i = 0; i < nv0; i++) D[i] = P[i * 3 + 2] - envAt(P[i * 3], P[i * 3 + 1]);

  // ---- per 1 m column the face's top and foot: steep, forward triangles near the envelope
  const ncol = Math.ceil(x1 - x0);
  const top = new Float32Array(ncol).fill(-Infinity);
  const foot = new Float32Array(ncol).fill(Infinity);
  for (let t = 0; t < I0.length; t += 3) {
    const a = I0[t] * 3, b = I0[t + 1] * 3, c = I0[t + 2] * 3;
    const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const L = Math.hypot(nx, ny, nz) || 1;
    if (Math.abs(ny / L) > 0.6 || nz / L < 0.2) continue;
    const cx = (P[a] + P[b] + P[c]) / 3, cy = (P[a + 1] + P[b + 1] + P[c + 1]) / 3;
    const dd = (D[I0[t]] + D[I0[t + 1]] + D[I0[t + 2]]) / 3;
    if (dd < -1.2 || dd > 1.5) continue;
    const col = Math.min(ncol - 1, Math.floor(cx - x0));
    top[col] = Math.max(top[col], cy);
    foot[col] = Math.min(foot[col], cy);
  }

  // ---- the levels
  const levels = [];
  const scanMeta = { id, x0, x1, y0, y1, ncol, top: Array.from(top, (v) => +v.toFixed(2)), foot: Array.from(foot, (v) => +v.toFixed(2)), levels: [] };
  let meanVerts = null;
  for (const err of LEVELS) {
    const [idx] = MeshoptSimplifier.simplify(I0, P, 3, 0, err, ['ErrorAbsolute']);
    // what is not the face goes: the beach's boulders standing out in front, the grass going back over the top
    const keep = [];
    for (let t = 0; t < idx.length; t += 3) {
      let ok = true;
      for (let q = 0; q < 3; q++) if (D[idx[t + q]] > KEEP_D[1] || D[idx[t + q]] < KEEP_D[0]) ok = false;
      if (ok) keep.push(idx[t], idx[t + 1], idx[t + 2]);
    }
    const ind = new Uint32Array(keep);
    const [remap, nu] = MeshoptSimplifier.compactMesh(ind);
    const pos = new Int16Array(nu * 3);
    const uv = new Uint16Array(nu * 2);
    const qx = new Float32Array(nu);
    const src = new Uint32Array(nu);
    for (let i = 0; i < nv0; i++) {
      const j = remap[i];
      if (j === 0xffffffff || j >= nu) continue;
      src[j] = i;
      pos[j * 3] = Math.round(P[i * 3] / Q);
      pos[j * 3 + 1] = Math.round(P[i * 3 + 1] / Q);
      pos[j * 3 + 2] = Math.max(-32767, Math.min(32767, Math.round(D[i] / Q)));
      const u = Math.min(1, Math.max(0, UV[i * 2])), v = Math.min(1, Math.max(0, UV[i * 2 + 1]));
      uv[j * 2] = Math.round(((k % 2) * 0.5 + u * 0.5) * 65535);
      uv[j * 2 + 1] = Math.round((Math.floor(k / 2) * 0.5 + v * 0.5) * 65535);
      qx[j] = P[i * 3];
    }
    if (!meanVerts) meanVerts = { src, ind: ind.slice() };
    // triangles into 1 m columns by their centroid
    const nt = ind.length / 3;
    const colOf = new Uint32Array(nt);
    const count = new Uint32Array(ncol + 1);
    for (let t = 0; t < nt; t++) {
      const cx = (qx[ind[t * 3]] + qx[ind[t * 3 + 1]] + qx[ind[t * 3 + 2]]) / 3;
      colOf[t] = Math.min(ncol - 1, Math.max(0, Math.floor(cx - x0)));
      count[colOf[t] + 1]++;
    }
    for (let c = 0; c < ncol; c++) count[c + 1] += count[c];
    const fill = count.slice();
    const sorted = new Uint32Array(ind.length);
    for (let t = 0; t < nt; t++) {
      const o = fill[colOf[t]]++ * 3;
      sorted[o] = ind[t * 3]; sorted[o + 1] = ind[t * 3 + 1]; sorted[o + 2] = ind[t * 3 + 2];
    }
    // (r7 download) through the codecs (the index buffer as a sequence: the triangle codec turns some triangles'
    // corners round, which bake_far.mjs's simplification of the coarse level would see; the sequence's is as small)
    const file = err === LEVELS[0] ? 1 : 0;
    const p8 = new Int16Array(nu * 4);
    for (let i = 0; i < nu; i++) (p8[i * 4] = pos[i * 3]), (p8[i * 4 + 1] = pos[i * 3 + 1]), (p8[i * 4 + 2] = pos[i * 3 + 2]);
    const encP = MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(p8.buffer), nu, 8, 2, 1);
    const encU = MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(uv.buffer.slice(0)), nu, 4, 2, 1);
    const encI = MeshoptEncoder.encodeIndexSequence(new Uint8Array(sorted.buffer.slice(0)), sorted.length, 4);
    const lv = { verts: nu, tris: nt, error: err, pos: push(pos), uv: push(uv), index: push(sorted), cols: push(count) };
    lv.sent = { file, pos: send(file, encP), uv: send(file, encU), index: send(file, encI), cols: send(file, new Uint8Array(count.buffer.slice(0))) };
    scanMeta.levels.push(lv);
    levels.push(lv);
  }

  // ---- the textures: the face's mean colour (the diffuse at the fine level's steep vertices), the detail map, the normal and ao
  const diff = await sharp(diffJpg).removeAlpha().resize(RES, RES).raw().toBuffer();
  const nor = await sharp(norJpg).removeAlpha().resize(RES, RES).raw().toBuffer();
  const arm = await sharp(armJpg).removeAlpha().resize(RES, RES).raw().toBuffer();
  const sum = [0, 0, 0];
  let n = 0;
  for (let j = 0; j < meanVerts.src.length; j++) {
    const i = meanVerts.src[j];
    if (Math.abs(D[i]) > 1.5) continue;
    const px = Math.min(RES - 1, Math.floor(Math.min(1, Math.max(0, UV[i * 2])) * RES));
    const py = Math.min(RES - 1, Math.floor(Math.min(1, Math.max(0, UV[i * 2 + 1])) * RES));
    const o = (py * RES + px) * 3;
    for (let c = 0; c < 3; c++) sum[c] += lin(diff[o + c] / 255);
    n++;
  }
  const mean = sum.map((s) => s / n);
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const meanL = lum(...mean);
  const ox = (k % 2) * RES, oy = Math.floor(k / 2) * RES;
  for (let y = 0; y < RES; y++) for (let x = 0; x < RES; x++) {
    const i = (y * RES + x) * 3;
    const o = ((oy + y) * RES * 2 + ox + x) * 3;
    const r = lin(diff[i] / 255), gg = lin(diff[i + 1] / 255), b = lin(diff[i + 2] / 255);
    const l = lum(r, gg, b) / meanL;
    const rgb = [r / mean[0], gg / mean[1], b / mean[2]];
    for (let c = 0; c < 3; c++) diffAtlas[o + c] = Math.round(srgb(Math.min(1, Math.max(0, (l + (rgb[c] - l) * CHROMA) * 0.5))) * 255);
    norAtlas[o] = nor[i];
    norAtlas[o + 1] = nor[i + 1];
    norAtlas[o + 2] = arm[i];
  }
  scanMeta.mean = mean.map((v) => +v.toFixed(4));
  meta.scans.push(scanMeta);
  manifest.scans[id] = {
    authors: Object.keys(info.authors ?? {}),
    dimensions_mm: info.dimensions,
    page: `https://polyhaven.com/a/${id}`,
    files: {
      gltf: { from: g2k.url, sha256: sha(gltfBytes) },
      bin: { from: binInfo.url, sha256: sha(bin), md5: binInfo.md5 },
      diff: { from: diffInfo.url, sha256: sha(diffJpg) },
      nor_gl: { from: norInfo.url, sha256: sha(norJpg) },
      arm: { from: armInfo.url, sha256: sha(armJpg) },
    },
    done: `mesh simplified with meshoptimizer (absolute error ${LEVELS.join(' and ')} m); depth high-passed (front envelope on a ${ENV.cell} m grid blurred over ${ENV.sigma} m taken off); triangles with a corner more than ${-KEEP_D[0]} m behind or ${KEEP_D[1]} m in front of it dropped (beach boulders, the grass top); positions quantized to ${Q * 1000} mm; triangles sorted into 1 m columns; diffuse divided by the face's mean linear colour (${scanMeta.mean.join(', ')}), chroma kept at ${CHROMA}, stored at 0.5 in atlas quadrant ${k}; normal map's x and y with the arm map's ambient occlusion in blue, same quadrant`,
  };
  console.log(id, `${nv0} verts ${I0.length / 3} tris ->`, levels.map((l) => `${l.tris} tris (${l.error} m)`).join(', '), `cols ${ncol}`, `mean ${scanMeta.mean}`, `${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

const all = new Uint8Array(at);
let o = 0;
for (const c of chunks) all.set(c, o), (o += c.byteLength);
// (r7 download) the two files sent, and the check that decoding them gives the library held, byte for byte
const files = sent.map((list, f) => {
  const b = new Uint8Array(sentAt[f]);
  let q = 0;
  for (const c of list) b.set(c, q), (q += c.byteLength);
  return b;
});
const back = new Uint8Array(at);
for (const sc of meta.scans) for (const lv of sc.levels) {
  const src = files[lv.sent.file];
  const sub = ([o, n]) => src.subarray(o, o + n);
  const p8 = new Int16Array(lv.verts * 4);
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(p8.buffer), lv.verts, 8, sub(lv.sent.pos));
  const pos = new Int16Array(back.buffer, lv.pos, lv.verts * 3);
  for (let i = 0; i < lv.verts; i++) (pos[i * 3] = p8[i * 4]), (pos[i * 3 + 1] = p8[i * 4 + 1]), (pos[i * 3 + 2] = p8[i * 4 + 2]);
  MeshoptDecoder.decodeVertexBuffer(back.subarray(lv.uv, lv.uv + lv.verts * 4), lv.verts, 4, sub(lv.sent.uv));
  MeshoptDecoder.decodeIndexSequence(back.subarray(lv.index, lv.index + lv.tris * 12), lv.tris * 3, 4, sub(lv.sent.index));
  back.set(sub(lv.sent.cols), lv.cols);
}
if (Buffer.compare(Buffer.from(back), Buffer.from(all)) !== 0) throw new Error('the sent files do not decode to the library');
const gz = gzipSync(files[0], { level: 9 });
const gzFine = gzipSync(files[1], { level: 9 });
writeFileSync(join(OUT, 'kit.bin'), gz);
writeFileSync(join(OUT, 'fine.bin'), gzFine);
meta.bytes = at;
meta.sent = { codec: 'meshoptimizer 1.1 (vertex codec v1; the index buffer as a sequence), then gzip', files: ['kit.bin', 'fine.bin'], bytes: [files[0].length, files[1].length] };
writeFileSync(join(OUT, 'kit.json'), JSON.stringify(meta));
const webp = async (atlas, [px, q]) => {
  let img = sharp(atlas, { raw: { width: RES * 2, height: RES * 2, channels: 3 } });
  if (px !== RES * 2) img = img.resize(px, px, { kernel: 'lanczos3' });
  return img.webp({ quality: q, effort: 6 }).toBuffer();
};
const diffWebp = await webp(diffAtlas, SEND.diff);
const norWebp = await webp(norAtlas, SEND.nor);
writeFileSync(join(OUT, 'diff.webp'), diffWebp);
writeFileSync(join(OUT, 'nor.webp'), norWebp);
if (process.env.KIT_BEFORE === '1') {
  // round six's atlases (WebP effort 4, sharp's default then), for `?kitdl=0` in the lab only
  writeFileSync(join(OUT, 'diff-r7.webp'), await sharp(diffAtlas, { raw: { width: RES * 2, height: RES * 2, channels: 3 } }).webp({ quality: BEFORE.diff[1] }).toBuffer());
  writeFileSync(join(OUT, 'nor-r7.webp'), await sharp(norAtlas, { raw: { width: RES * 2, height: RES * 2, channels: 3 } }).webp({ quality: BEFORE.nor[1] }).toBuffer());
}
manifest.outputs = {
  'kit.bin': { bytes: gz.length, level: 'coarse', encoded_bytes: files[0].length, held_bytes: at, sha256: sha(gz) },
  'fine.bin': { bytes: gzFine.length, level: 'fine', encoded_bytes: files[1].length, sha256: sha(gzFine) },
  'diff.webp': { bytes: diffWebp.length, px: [SEND.diff[0], SEND.diff[0]], webp_quality: SEND.diff[1], sha256: sha(diffWebp) },
  'nor.webp': { bytes: norWebp.length, px: [SEND.nor[0], SEND.nor[0]], webp_quality: SEND.nor[1], sha256: sha(norWebp) },
};
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('kit.bin', gz.length, 'fine.bin', gzFine.length, 'bytes (held', at, ') diff.webp', diffWebp.length, 'nor.webp', norWebp.length);
