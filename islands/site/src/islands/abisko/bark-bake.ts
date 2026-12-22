// The bark's field baked over each limb's own surface, once, on the GPU, when the tree is first drawn.
//
// The plated bark (tree-look.ts) is a 3D field read at the limb's own cylinder, worked out three times a pixel
// (the pixel and its two neighbours for the bump). Its costly smooth parts (the noise that warps the plates'
// edges, the grit, the colour's noises) are worked out here once per texel of atlases laid over the tubes' own
// surfaces, and the bark reads them back: the same field at the same points of the surface, so the pattern does
// not move (a 2D stand-in would lay other plates on the trunk). What jumps at a plate's edge (the cells, the flake
// and the scales of each plate) is not baked: filtered across an edge it would draw false lines.
//
// How the atlas lies over a tube. A tube is cut along its length into bands, a new band where its rings have
// thinned to 0.8 of the band's widest (so a texel never covers more than `du` of the surface round the limb).
// A band is a rectangle: across it the tube's sides in order (side j at j/m of its width, the last side
// joined back to the first), down it the distance along the limb. The tubes' triangles are drawn into the
// rectangles in the atlas's own space (each vertex at its place in the atlas, carrying its own aBark), so every
// texel holds the field at the point of the surface the tube's own triangles would give it, interpolated the
// same way. Round each rectangle a margin of `gutter` texels holds the field carried on past its edges (round
// the limb: the sides before and after; along it: the next band's rings, or the end ring carried on), so
// filtering and the first mips do not see a seam where the sides join or a band ends.
//
// Several layers share the layout (BakeLayer), each at its own texel: 1 x 3 mm for what needs a millimetre round
// the limb, coarser for the rest. The hero's bark at 1 mm: a 4096 x 1840 atlas, 24 MB with mips (October 9).
import * as THREE from 'three/webgpu';
import { Discard, Fn, If, attribute, varying, vec4 } from 'three/tsl';
import { TWIST, capped, tubeGeometry } from './tree-geo';
import type { Tube } from './tree-grow';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface BakeOptions {
  /** metres of surface round the limb per fine texel, at most */
  du: number;
  /** metres along the limb per fine texel */
  dv: number;
  /** the fine atlas's width in texels */
  width: number;
  /** texels of margin round each band, in fine texels (a multiple of 8) */
  gutter: number;
  /** the highest mip a read may use (fine levels); by default as high as the gutters keep clean */
  lodMax?: number;
}

export const BAKE_DEFAULTS: BakeOptions = { du: 0.001, dv: 0.003, width: 4096, gutter: 8 };

/** One atlas on the common layout: what it holds, and how coarse it is. */
export interface BakeLayer {
  /** TSL: from aBark (the point of the limb's surface), the layer's value in 0..1 (a float for one channel, a vec4 for four) */
  out: (pm: N) => N;
  channels: 1 | 4;
  /** its texel in fine texels, round the limb and along it (1, 2 or 4) */
  ratio: [number, number];
  half?: boolean;
}

/** What the bark's shader needs to read the atlases. */
export interface BarkAtlas {
  layers: { texture: THREE.Texture; size: [number, number]; lodMax: number }[];
  /** the fine atlas in texels */
  size: [number, number];
  /** atlas v (0..1) per metre along a limb */
  vPerMetre: number;
}

export interface BarkBake {
  atlas: BarkAtlas;
  /** the tubes with the same triangles, attributes and order of drawing as tubeGeometry's, each side's seam and each
   *  band's first ring doubled, and `aTex` (atlas x, y; atlas u per radian round the limb; the same times the grain's twist) */
  geometry: THREE.BufferGeometry;
  /** draws the atlases if they are not drawn yet; true once they are */
  ensure(renderer: THREE.WebGPURenderer): boolean;
  /** GPU memory of the atlases with their mips, bytes */
  bytes: number;
  bands: number;
  dispose(): void;
}

interface Band {
  tube: number;
  /** first and last ring */
  a: number;
  b: number;
  /** content size in fine texels (multiples of 16) */
  W: number;
  H: number;
  /** the rectangle's corner, gutter included, fine texels */
  x: number;
  y: number;
}

/** a band ends where its rings have thinned to this share of its widest */
const BAND_THIN = 0.8;
const ceil16 = (v: number) => Math.ceil(v / 16 - 1e-9) * 16;

/**
 * Lays out and builds the bake for these tubes. `field` gives the bake's two outputs from aBark (TSL): the
 * coarse atlas's RGBA and the fine atlas's R, both already in 0..1.
 */
export function createBarkBake(tubes: Tube[], layers: BakeLayer[], o: BakeOptions = BAKE_DEFAULTS): BarkBake {
  const g0 = tubeGeometry(tubes);
  const P = g0.attributes.position.array as Float32Array;
  const BK = g0.attributes.aBark.array as Float32Array;
  const G = o.gutter;

  // ---- the bands
  const bases: number[] = [];
  const bands: Band[] = [];
  let base = 0;
  tubes.forEach((t, ti) => {
    const n = t.p.length / 4;
    const m = t.radial;
    bases.push(base);
    const widest = (i: number) => {
      let w = 0;
      for (let j = 0; j < m; j++) {
        const q0 = (base + i * m + j) * 3, q1 = (base + i * m + ((j + 1) % m)) * 3;
        w = Math.max(w, Math.hypot(P[q1] - P[q0], P[q1 + 1] - P[q0 + 1], P[q1 + 2] - P[q0 + 2]));
      }
      return w * m;
    };
    const z = (i: number) => BK[(base + i * m) * 3 + 2];
    let a = 0;
    let most = widest(0);
    for (let i = 1; i < n; i++) {
      const w = widest(i);
      const last = i === n - 1;
      // a band ends where the limb has thinned, or at 2.4 m (so the rectangles pack), or at the tube's end
      if (last || w < most * BAND_THIN || z(i) - z(a) > 2.4) {
        most = Math.max(most, w);
        bands.push({ tube: ti, a, b: i, W: ceil16(most / o.du), H: ceil16((z(i) - z(a)) / o.dv), x: 0, y: 0 });
        a = i;
        most = w;
      } else most = Math.max(most, w);
    }
    base += n * m + 1;
  });

  // ---- packed by a skyline in columns of 16 texels: each rectangle, tallest first, where it lies lowest
  const cols = o.width / 16;
  const pack = (order: number[]) => {
    const sky = new Array<number>(cols).fill(0);
    const at: [number, number][] = [];
    for (const i of order) {
      const b = bands[i];
      const wc = (b.W + 2 * G) / 16, h = b.H + 2 * G;
      if (wc > cols) throw new Error(`bark bake: a band ${b.W} texels round is wider than the atlas`);
      let bx = 0, by = Infinity;
      for (let x = 0; x + wc <= cols; x++) {
        let y = 0;
        for (let c = x; c < x + wc; c++) y = Math.max(y, sky[c]);
        if (y < by) { by = y; bx = x; }
      }
      at[i] = [bx * 16, by];
      for (let c = bx; c < bx + wc; c++) sky[c] = by + h;
    }
    return { at, height: Math.max(...sky) };
  };
  const idx0 = bands.map((_, i) => i);
  const tries = [
    idx0.slice().sort((i, j) => bands[j].H - bands[i].H || bands[j].W - bands[i].W),
    idx0.slice().sort((i, j) => bands[j].W * bands[j].H - bands[i].W * bands[i].H),
    idx0.slice().sort((i, j) => bands[j].W - bands[i].W || bands[j].H - bands[i].H),
  ].map(pack);
  const best = tries.reduce((a, b) => (b.height < a.height ? b : a));
  bands.forEach((b, i) => { [b.x, b.y] = best.at[i]; });
  const y = best.height, shelf = 0;
  const AW = o.width;
  const AH = ceil16(y + shelf);
  if (AH > 8192) throw new Error(`bark bake: the atlas would be ${AW} x ${AH}`);
  const vPerMetre = 1 / (o.dv * AH);

  // ---- the tubes for the island: each band's rings, each ring's sides 0..m (m is side 0 again)
  const nv = bands.reduce((s, b) => s + (b.b - b.a + 1) * (tubes[b.tube].radial + 1) + (b.b === tubes[b.tube].p.length / 4 - 1 && capped(tubes[b.tube]) ? tubes[b.tube].radial : 0), 0);
  const ni = bands.reduce((s, b) => s + (b.b - b.a) * tubes[b.tube].radial * 6 + (b.b === tubes[b.tube].p.length / 4 - 1 && capped(tubes[b.tube]) ? tubes[b.tube].radial * 3 : 0), 0);
  const src = ['position', 'normal', 'aBark', 'aAxis', 'aSway'].map((k) => ({ k, a: g0.attributes[k].array as Float32Array, s: g0.attributes[k].itemSize }));
  const out = src.map(({ k, s }) => ({ k, s, a: new Float32Array(nv * s) }));
  const tex = new Float32Array(nv * 4);
  const idx = new Uint32Array(ni);
  let v = 0, k = 0;
  const copy = (from: number) => {
    for (let c = 0; c < src.length; c++) {
      const s = src[c].s;
      for (let e = 0; e < s; e++) out[c].a[v * s + e] = src[c].a[from * s + e];
    }
  };
  for (const b of bands) {
    const t = tubes[b.tube];
    const m = t.radial;
    const bs = bases[b.tube];
    const n = t.p.length / 4;
    const za = BK[(bs + b.a * m) * 3 + 2];
    const perRad = b.W / (2 * Math.PI) / AW;
    const first = v;
    for (let i = b.a; i <= b.b; i++) {
      const zi = BK[(bs + i * m) * 3 + 2];
      for (let j = 0; j <= m; j++) {
        copy(bs + i * m + (j % m));
        tex[v * 4] = (b.x + G + (j / m) * b.W) / AW;
        tex[v * 4 + 1] = (b.y + G + (zi - za) / o.dv) / AH;
        tex[v * 4 + 2] = perRad;
        tex[v * 4 + 3] = perRad * TWIST[t.kind];
        v++;
      }
    }
    const row = m + 1;
    for (let i = 0; i < b.b - b.a; i++) {
      for (let j = 0; j < m; j++) {
        const q0 = first + i * row + j, q1 = q0 + 1, q2 = q0 + row, q3 = q2 + 1;
        idx[k++] = q0; idx[k++] = q1; idx[k++] = q2;
        idx[k++] = q1; idx[k++] = q3; idx[k++] = q2;
      }
    }
    // the closed end: its centre once per side, read at the rim's texel (the cap shows the rim's bark)
    if (b.b === n - 1 && capped(t)) {
      const rim = first + (b.b - b.a) * row;
      const tip = bs + n * m;
      for (let j = 0; j < m; j++) {
        copy(tip);
        tex[v * 4] = (b.x + G + ((j + 0.5) / m) * b.W) / AW;
        tex[v * 4 + 1] = tex[(rim + j) * 4 + 1];
        tex[v * 4 + 2] = perRad;
        tex[v * 4 + 3] = perRad * TWIST[t.kind];
        idx[k++] = rim + j; idx[k++] = rim + j + 1; idx[k++] = v;
        v++;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const { k: key, s, a } of out) geometry.setAttribute(key, new THREE.BufferAttribute(a, s));
  geometry.setAttribute('aTex', new THREE.BufferAttribute(tex, 4));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  geometry.boundingSphere = g0.boundingSphere;
  geometry.boundingBox = g0.boundingBox;

  // ---- the tubes in the atlas's space: each band's rings out past its gutter, sides -1..m+1
  const bp: number[] = [];
  const bb: number[] = [];
  const br: number[] = [];
  const bi: number[] = [];
  for (const b of bands) {
    const t = tubes[b.tube];
    const m = t.radial;
    const bs = bases[b.tube];
    const n = t.p.length / 4;
    const za = BK[(bs + b.a * m) * 3 + 2];
    const zOf = (i: number) => BK[(bs + i * m) * 3 + 2];
    const lo = za - (G + 1) * o.dv;
    const hi = za + (b.H + G + 1) * o.dv;
    // the rings that cover lo..hi; past the tube's ends, its end ring carried on
    const rings: { i: number; z: number }[] = [];
    let i0 = b.a;
    while (i0 > 0 && zOf(i0) > lo) i0--;
    if (zOf(i0) > lo) rings.push({ i: i0, z: lo });
    let i1 = b.b;
    while (i1 < n - 1 && zOf(i1) < hi) i1++;
    for (let i = i0; i <= i1; i++) rings.push({ i, z: zOf(i) });
    if (zOf(i1) < hi) rings.push({ i: i1, z: hi });
    const rect = [b.x / AW, b.y / AH, (b.x + b.W + 2 * G) / AW, (b.y + b.H + 2 * G) / AH];
    const first = bp.length / 3;
    for (const r of rings) {
      for (let j = -1; j <= m + 1; j++) {
        const q = (bs + r.i * m + ((j + m) % m)) * 3;
        bp.push((b.x + G + (j / m) * b.W) / AW, (b.y + G + (r.z - za) / o.dv) / AH, 0);
        bb.push(BK[q], BK[q + 1], r.z);
        br.push(...rect);
      }
    }
    const row = m + 3;
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < m + 2; j++) {
        const q0 = first + i * row + j, q1 = q0 + 1, q2 = q0 + row, q3 = q2 + 1;
        bi.push(q0, q1, q2, q1, q3, q2);
      }
    }
  }
  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  flat.setAttribute('aBark', new THREE.Float32BufferAttribute(bb, 3));
  flat.setAttribute('aRect', new THREE.Float32BufferAttribute(br, 4));
  flat.setIndex(bi);
  g0.dispose();

  // ---- one pass per layer
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const passes = layers.map((layer) => {
    const w = AW / layer.ratio[0], h = AH / layer.ratio[1];
    const rt = new THREE.RenderTarget(w, h, {
      format: layer.channels === 1 ? THREE.RedFormat : THREE.RGBAFormat,
      type: layer.half ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false, stencilBuffer: false, samples: 0, generateMipmaps: true,
    });
    const tx = rt.texture;
    tx.generateMipmaps = true;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    tx.colorSpace = THREE.NoColorSpace;
    tx.name = 'bark bake';
    const mat = new THREE.MeshBasicNodeMaterial();
    const at = attribute('position', 'vec3') as N;
    // (three reads a target's texel row 0 at v = 0, and draws it at clip y = +1, on both backends)
    mat.vertexNode = vec4(at.x.mul(2).sub(1), at.y.mul(-2).add(1), 0, 1);
    const place = varying(at.xy) as N;
    const rect = attribute('aRect', 'vec4') as N;
    const pm = attribute('aBark', 'vec3') as N;
    mat.fragmentNode = Fn(() => {
      const value = (layer.channels === 1 ? vec4(layer.out(pm), 0, 0, 1) : vec4(layer.out(pm))).toVar();
      If(place.x.lessThan(rect.x).or(place.x.greaterThan(rect.z)).or(place.y.lessThan(rect.y)).or(place.y.greaterThan(rect.w)), () => {
        Discard();
      });
      return value;
    })();
    mat.side = THREE.DoubleSide;
    mat.depthTest = false;
    mat.depthWrite = false;
    mat.fog = false;
    mat.toneMapped = false;
    const mesh = new THREE.Mesh(flat, mat);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    const bytes = Math.round((w * h * layer.channels * (layer.half ? 2 : 1) * 4) / 3);
    const lodMax = Math.min(o.lodMax ?? 99, Math.log2(G / Math.max(layer.ratio[0], layer.ratio[1])));
    return { rt, mat, scene, size: [w, h] as [number, number], bytes, lodMax };
  });
  const clear = new THREE.Color();
  let done = false;

  return {
    atlas: { layers: passes.map((q) => ({ texture: q.rt.texture, size: q.size, lodMax: Math.max(0, q.lodMax) })), size: [AW, AH], vPerMetre },
    geometry,
    bytes: passes.reduce((n, q) => n + q.bytes, 0),
    bands: bands.length,
    ensure(renderer) {
      if (done) return true;
      const frame = renderer.getRenderTarget();
      const mrt = renderer.getMRT();
      const autoClear = renderer.autoClear;
      renderer.getClearColor(clear);
      const clearAlpha = renderer.getClearAlpha();
      const calls = renderer.info.render.drawCalls;
      renderer.setMRT(null);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      for (const q of passes) {
        renderer.setRenderTarget(q.rt);
        renderer.render(q.scene, camera);
      }
      // (while the engine compiles, a pipeline that is not made yet is left out of the frame: then this runs again)
      done = renderer.info.render.drawCalls - calls >= passes.length;
      renderer.setRenderTarget(frame);
      renderer.setMRT(mrt);
      renderer.setClearColor(clear, clearAlpha);
      renderer.autoClear = autoClear;
      return done;
    },
    dispose() {
      for (const q of passes) {
        q.rt.dispose();
        q.mat.dispose();
      }
      flat.dispose();
    },
  };
}
