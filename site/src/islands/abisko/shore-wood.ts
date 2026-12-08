// The birch wood along a grown cut's shore and on its islet (GROWTH.md C.4): mountain birch as Abisko has it in
// March, leafless, grey-brown, several crooked stems to a stool, in thickets with open snow between, and a broken
// fringe of bare shrubs at the waterline. Where each stands is wood-place.ts (OSM's Betula wood on the DEM's land,
// outside the inset, out of the cover's frame); each kind is grown once by Abisko's own birch grower (tree-birch.ts,
// as the stand's birch are) and drawn instanced, turned and scaled per plant.
//
// THE LEVELS, by device pixels to the metre at the plant (s), never by metres:
//   near (s over NEAR1): the stems and branches as tubes, the twigs as ribbons (tree-look.ts's scrub wood);
//   far: every line a ribbon a pixel wide at least, as faint as its share of the pixel, the twigs thinned by a fixed
//     order (the first `keep` of them drawn, the rest stood for by them: the plant keeps its cover);
//   card (the plant under CARD1 device pixels tall): its own pictures, baked at load from the far level's ribbons from
//     32 directions (8 bearings at 4 heights of eye), the four nearest the view blended, turned to the eye
//     (Wyoming's sage/far.ts, adapted).
// Between two levels both draw the plant over a band of s, the one fading as the other comes (the near tubes by a
// per-pixel dissolve), so no plant changes at once. The selection runs on the CPU once a drawn frame: each plant's s,
// its level and its share, culled to the view, packed into one instance buffer per kind and level.
import * as THREE from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import type { IslandContext } from '../types';
import woodDoc from './data/wood.json';
import type { Env } from './env';
import type { Terrain } from './terrain';
import { pineAt } from './tree-trace';
import { growBirch, type Twig } from './tree-birch';
import { ribbonGeometry, tubeGeometry } from './tree-geo';
import { mulberry, type Tube } from './tree-grow';
import { CARD_AZ, CARD_COLS, CARD_EL, CARD_T, createWoodLooks } from './wood-look';
import { placeWood, woodMask, type WoodKind, type WoodMaskDoc, type WoodPlant } from './wood-place';

/** the kinds grown: tall birch to low shrub (metres, the tallest stool's), each its own seed; `parts` stools to a
 *  plant (a mountain birch's clump: one stool grown up beside another, or the shore's shrubs in a tangle) */
const KINDS: (WoodKind & { parts: number })[] = [
  { H: 2.5, shrub: false, parts: 2 }, { H: 2.9, shrub: false, parts: 1 }, { H: 3.3, shrub: false, parts: 3 }, { H: 3.7, shrub: false, parts: 2 },
  { H: 4.1, shrub: false, parts: 1 }, { H: 4.6, shrub: false, parts: 2 }, { H: 5.2, shrub: false, parts: 3 }, { H: 5.9, shrub: false, parts: 2 },
  { H: 0.8, shrub: true, parts: 2 }, { H: 1.0, shrub: true, parts: 3 }, { H: 1.25, shrub: true, parts: 4 }, { H: 1.5, shrub: true, parts: 3 },
];
const SEED0 = 7001;
/** near level from NEAR1 device px a metre, handing over to the far level down to NEAR0 */
const NEAR0 = 50, NEAR1 = 68;
/** the card from under CARD1 device px tall, alone under CARD0 (a plant a few pixels across: no card reads as one) */
const CARD0 = 12, CARD1 = 20;
/** the far level's thinning tiers: a plant whose keep is at most a tier's draws that tier's prefix */
const TIERS = [1, 0.5, 0.25];
/** instance floats: iA (foot, turn), iB (scale, keep, fade, kind) */
const STRIDE = 8;

interface Kind {
  H: number;
  /** the ball the plant fits: its middle's height and radius (m, at scale 1) */
  cy: number;
  rho: number;
  tube: THREE.BufferGeometry;
  twigs: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  /** the far geometry's index count drawing each tier's prefix */
  tierIndex: number[];
  tris: { tube: number; twigs: number; far: number };
}

/** A set of instances drawing one geometry: its buffer, grown as needed, refilled each drawn frame. */
class Draw {
  readonly mesh: THREE.Mesh;
  private data: Float32Array;
  private buffer: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry;
  n = 0;
  constructor(base: THREE.BufferGeometry, material: THREE.Material, capacity: number, name: string, indexCount?: number) {
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(base.attributes)) g.setAttribute(k, a);
    g.setIndex(base.index);
    if (indexCount !== undefined) g.setDrawRange(0, indexCount);
    this.data = new Float32Array(Math.max(1, capacity) * STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    g.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    g.instanceCount = 0;
    this.geo = g;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  push(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number): void {
    const o = this.n * STRIDE;
    const D = this.data;
    D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; D[o + 4] = e; D[o + 5] = f; D[o + 6] = g; D[o + 7] = h;
    this.n++;
  }
  done(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n > 0) this.buffer.needsUpdate = true;
  }
  dispose(): void { this.geo.dispose(); }
}

export interface ShoreWood {
  object: THREE.Group;
  plants: WoodPlant[];
  /** the last selection: plants per level, and triangles drawn */
  stats(): { plants: number; near: number; far: number; card: number; triangles: number };
}

/** Grow one kind: its tubes and twigs, the twigs in a fixed random order (the thick first more often). */
function growKind(k: WoodKind & { parts: number }, i: number): Kind {
  const r = mulberry(SEED0 * 3 + i);
  // the stools of the plant: the tallest at its foot, the others beside it, lower, each turned its own way
  const g: { tubes: Tube[]; twigs: Twig[] } = { tubes: [], twigs: [] };
  for (let j = 0; j < k.parts; j++) {
    const H = j === 0 ? k.H : k.H * (0.5 + 0.38 * r());
    const part = growBirch(SEED0 + i * 29 + j * 1009, H, 1);
    const a = r() * Math.PI * 2, d = j === 0 ? 0 : (k.shrub ? 0.25 : 0.45) + r() * (k.shrub ? 0.35 : 0.7);
    const t = r() * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t), ox = Math.cos(a) * d, oz = Math.sin(a) * d;
    const move = (p: number[]) => {
      const q = p.slice();
      for (let n = 0; n < q.length; n += 4) { q[n] = p[n] * c + p[n + 2] * sn + ox; q[n + 2] = p[n + 2] * c - p[n] * sn + oz; }
      return q;
    };
    for (const tb of part.tubes) g.tubes.push({ ...tb, p: move(tb.p) });
    for (const tw of part.twigs) g.twigs.push({ ...tw, p: move(tw.p) });
  }
  const ranked = g.twigs.map((t) => ({ t, key: r() / Math.pow(Math.max(1, t.p[3] / 0.0022), 1.5) })).sort((a, b) => a.key - b.key).map((o) => o.t);
  const lines: Twig[] = g.tubes.map((t) => ({ p: t.p, sway: t.sway }));
  const rankOf = (count: number, from: number) => (j: number) => (j < from ? 0 : (j - from + 1) / count);
  const withRank = (twigs: Twig[], rank: (j: number) => number): THREE.BufferGeometry => {
    const geo = ribbonGeometry(twigs);
    const a: number[] = [];
    twigs.forEach((t, j) => { for (let q = 0; q < t.p.length / 4; q++) a.push(rank(j), rank(j)); });
    geo.setAttribute('aRank', new THREE.Float32BufferAttribute(a, 1));
    return geo;
  };
  const twigs = withRank(ranked, rankOf(ranked.length, 0));
  const all = [...lines, ...ranked];
  const far = withRank(all, rankOf(ranked.length, lines.length));
  // each tier's prefix: every line of the stems and branches, and the twigs whose rank is within the tier
  let idx = 0;
  const ends: number[] = [];
  all.forEach((t) => { idx += (t.p.length / 4 - 1) * 6; ends.push(idx); });
  const tierIndex = TIERS.map((tier) => ends[Math.min(all.length - 1, lines.length + Math.ceil(tier * ranked.length) - 1)]);
  let y0 = Infinity, y1 = -Infinity;
  for (const t of all) for (let q = 1; q < t.p.length; q += 4) { y0 = Math.min(y0, t.p[q]); y1 = Math.max(y1, t.p[q]); }
  const cy = (y0 + y1) / 2;
  let rho = 0;
  for (const t of all) for (let q = 0; q < t.p.length; q += 4) rho = Math.max(rho, Math.hypot(t.p[q], t.p[q + 1] - cy, t.p[q + 2]));
  const tube = tubeGeometry(g.tubes);
  const tris = (geo: THREE.BufferGeometry) => (geo.index ? geo.index.count / 3 : 0);
  return { H: k.H, cy, rho: rho * 1.03, tube, twigs, far, tierIndex, tris: { tube: tris(tube), twigs: tris(twigs), far: tris(far) } };
}

/** The wood on a grown cut, in the slab's frame; it adds itself to the world and runs its own frame hook. */
export function mountShoreWood(ctx: IslandContext, terrain: Terrain, env: Env): ShoreWood | null {
  const outer = terrain.outer;
  if (!outer) return null;
  const t0 = performance.now();
  const doc = outer.doc;
  const origin = doc.origin ?? { x: 0, z: 0 };
  const mask = woodMask(woodDoc as WoodMaskDoc, origin);
  const plants = placeWood(
    { size: terrain.size, origin, vantage: pineAt(doc.vantage), rects: doc.band.rects, heightAt: terrain.heightAt, shoreAt: terrain.shoreAt, insideInset: outer.insideInset },
    mask, KINDS, env.tier >= 3 ? 0.6 : 1,
  );
  const kinds = KINDS.map(growKind);
  const object = new THREE.Group();
  object.name = 'abisko shore wood';

  // ---- the far pictures' atlas (drawn on the first frame, when the renderer is ready) ----
  const VR = Math.ceil(kinds.length / CARD_COLS);
  const bw = CARD_COLS * CARD_T, bh = VR * CARD_T;
  const width = CARD_AZ * bw, height = CARD_EL.length * bh;
  const atlasRT = new THREE.RenderTarget(width, height, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace });
  atlasRT.texture.wrapS = atlasRT.texture.wrapT = THREE.ClampToEdgeWrapping;
  const looks = createWoodLooks(env, { texture: atlasRT.texture, width, height, rows: VR });

  // ---- the draws: per kind, near tubes and twigs, and the far level's tiers; one for every card ----
  const count = new Array(kinds.length).fill(0);
  for (const p of plants) count[p.kind]++;
  const near = kinds.map((k, i) => ({
    tube: new Draw(k.tube, looks.tube, count[i], `wood near tubes ${i}`),
    twigs: new Draw(k.twigs, looks.rib, count[i], `wood near twigs ${i}`),
  }));
  const far = kinds.map((k, i) => TIERS.map((_, t) => new Draw(k.far, looks.rib, count[i], `wood far ${i}.${t}`, k.tierIndex[t])));
  const quad = new THREE.BufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 1, 3, 2]);
  const cards = new Draw(quad, looks.card, plants.length, 'wood cards');
  for (const n of near) {
    n.tube.mesh.receiveShadow = true;
    object.add(n.tube.mesh);
    // (blended, after the aurora as the stand's twigs are: a twig against the sky darkens the sky's light)
    n.twigs.mesh.renderOrder = 250;
    object.add(n.twigs.mesh);
  }
  for (const f of far) for (const d of f) { d.mesh.renderOrder = 250; object.add(d.mesh); }
  cards.mesh.renderOrder = 250;
  object.add(cards.mesh);
  ctx.world.add(object);

  // ---- the bake: every kind from every picture's direction, scaled to its ball, its coverage into the atlas ----
  let baked = false;
  const bake = (): void => {
    baked = true;
    const renderer = ctx.renderer;
    const small = new THREE.RenderTarget(bw, bh, { samples: 4, depthBuffer: false, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace });
    small.texture.minFilter = small.texture.magFilter = THREE.NearestFilter;
    small.texture.generateMipmaps = false;
    const scene = new THREE.Scene();
    const one = kinds.map((k, i) => {
      const d = new Draw(k.far, looks.bake, 1, `wood bake ${i}`);
      d.mesh.visible = true;
      scene.add(d.mesh);
      return d;
    });
    const cam = new THREE.OrthographicCamera(-CARD_COLS, CARD_COLS, VR, -VR, 0.1, 100);
    looks.uBakePx.value = 2 / CARD_T;
    const copyScene = new THREE.Scene();
    const copyMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
    copyMat.blending = THREE.NoBlending;
    copyMat.toneMapped = false;
    copyMat.fog = false;
    {
      // (as Wyoming's sage/far.ts copies its pictures: the same reading convention in the card)
      const src = texture(small.texture, uv());
      copyMat.colorNode = src.rgb;
      copyMat.opacityNode = src.a;
    }
    const copyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMat);
    copyQuad.frustumCulled = false;
    copyScene.add(copyQuad);
    const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const was = { target: renderer.getRenderTarget(), autoClear: renderer.autoClear, clear: new THREE.Color(), alpha: renderer.getClearAlpha() };
    renderer.getClearColor(was.clear);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(atlasRT);
    renderer.clear();
    const right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3();
    for (let j = 0; j < CARD_EL.length; j++) for (let i = 0; i < CARD_AZ; i++) {
      const az = (i * 2 * Math.PI) / CARD_AZ, el = (CARD_EL[j] * Math.PI) / 180;
      dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      right.set(Math.cos(az), 0, -Math.sin(az));
      up.crossVectors(dir, right);
      cam.position.copy(dir).multiplyScalar(50);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      kinds.forEach((k, n) => {
        const col = n % CARD_COLS, row = Math.floor(n / CARD_COLS);
        const sc = 1 / k.rho;
        const ox = (col + 0.5 - CARD_COLS / 2) * 2, oy = (row + 0.5 - VR / 2) * 2;
        const d = one[n];
        d.n = 0;
        d.push(right.x * ox + up.x * oy, right.y * ox + up.y * oy - k.cy * sc, right.z * ox + up.z * oy, 0, sc, 1, 1, 0);
        d.done();
      });
      renderer.autoClear = true;
      renderer.setRenderTarget(small);
      renderer.render(scene, cam);
      renderer.autoClear = false;
      atlasRT.viewport.set(i * bw, j * bh, bw, bh);
      renderer.setRenderTarget(atlasRT);
      renderer.render(copyScene, copyCam);
      atlasRT.viewport.set(0, 0, width, height);
    }
    renderer.setRenderTarget(was.target);
    renderer.autoClear = was.autoClear;
    renderer.setClearColor(was.clear, was.alpha);
    // (their geometry shares the kinds' buffers: it is left to go with them, not disposed here)
    for (const d of one) scene.remove(d.mesh);
    copyMat.dispose();
    copyQuad.geometry.dispose();
    small.dispose();
  };

  // ---- the selection, once a drawn frame ----
  const camera = ctx.camera;
  const frustum = new THREE.Frustum();
  const pm = new THREE.Matrix4();
  const size = new THREE.Vector2();
  const sphere = new THREE.Sphere();
  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** the lab's handle: force one level (`near`, `far`, `card`, `off`), the cards' gain */
  const asked = ctx.query.get('wood');
  // MAX DETAIL (detail.ts): every plant at the near level, its tubes and twigs, at every distance, as `?wood=near`
  // (the tubes keep their least breadth and the twigs their pixel-wide ribbons, wood-look.ts), unless the address
  // names `?wood=` itself
  const maxNear = asked === null && env.max;
  if (maxNear) env.lifted(`abisko shore wood: every plant at the near level at every distance, as ?wood=near (was near from ${NEAR1} px a metre, cards under ${CARD1} px tall)`);
  const handle = { mode: asked ?? (maxNear ? 'near' : ''), gain: (v: number) => { looks.uCardGain.value = v; } };
  (globalThis as { __abiskoWood?: unknown }).__abiskoWood = handle;
  let last = { plants: plants.length, near: 0, far: 0, card: 0, triangles: 0 };
  const select = (): void => {
    if (!baked) bake();
    camera.updateMatrixWorld();
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pm);
    ctx.renderer.getDrawingBufferSize(size);
    // device pixels to the metre at a metre from the eye (a weaker device's tier draws each level nearer)
    const P = (size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))) * (env.tier >= 3 ? 0.6 : 1);
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (const n of near) { n.tube.n = 0; n.twigs.n = 0; }
    for (const f of far) for (const d of f) d.n = 0;
    cards.n = 0;
    const mode = handle.mode;
    let nN = 0, nF = 0, nC = 0, tris = 0;
    if (mode !== 'off') for (const p of plants) {
      const k = kinds[p.kind];
      const H = k.H * p.scale;
      sphere.center.set(p.x, p.y + k.cy * p.scale, p.z);
      sphere.radius = k.rho * p.scale;
      if (!frustum.intersectsSphere(sphere)) continue;
      const dist = Math.max(0.5, Math.hypot(sphere.center.x - cx, sphere.center.y - cy, sphere.center.z - cz) - sphere.radius * 0.5);
      const s = P / dist;
      let nf = smooth(NEAR0, NEAR1, s);
      let cf = 1 - smooth(CARD0, CARD1, s * H);
      if (mode === 'near') { nf = 1; cf = 0; } else if (mode === 'far') { nf = 0; cf = 0; } else if (mode === 'card') { nf = 0; cf = 1; }
      const ff = (1 - nf) * (1 - cf);
      if (nf > 0.002) {
        const d = near[p.kind];
        d.tube.push(p.x, p.y, p.z, p.yaw, p.scale, 1, nf, 0);
        d.twigs.push(p.x, p.y, p.z, p.yaw, p.scale, 1, nf, 0);
        nN++;
        tris += k.tris.tube + k.tris.twigs;
      }
      if (ff > 0.002) {
        // the twigs' share of a pixel at this size (a 2.2 mm twig, tree-look.ts's rule), and the twigs that keep the cover
        const share = Math.pow(Math.min(1, 0.0044 * s), 0.72);
        const keep = Math.min(1, Math.max(TIERS[TIERS.length - 1] * 0.6, 1.5 * share));
        let t = 0;
        while (t + 1 < TIERS.length && keep <= TIERS[t + 1]) t++;
        far[p.kind][t].push(p.x, p.y, p.z, p.yaw, p.scale, keep, ff, 0);
        nF++;
        tris += k.tierIndex[t] / 3;
      }
      if (cf > 0.002) {
        cards.push(p.x, p.y, p.z, p.yaw, k.rho * p.scale, k.cy * p.scale, cf, p.kind);
        nC++;
        tris += 2;
      }
    }
    for (const n of near) { n.tube.done(); n.twigs.done(); }
    for (const f of far) for (const d of f) d.done();
    cards.done();
    last = { plants: plants.length, near: nN, far: nF, card: nC, triangles: Math.round(tris) };
  };
  const stop = ctx.onFrame(() => select());
  ctx.onDispose(() => {
    stop();
    for (const n of near) { n.tube.dispose(); n.twigs.dispose(); }
    for (const f of far) for (const d of f) d.dispose();
    cards.dispose();
    for (const k of kinds) { k.tube.dispose(); k.twigs.dispose(); k.far.dispose(); }
    quad.dispose();
    atlasRT.dispose();
    for (const m of [looks.tube, looks.rib, looks.card, looks.bake]) m.dispose();
    if ((globalThis as { __abiskoWood?: unknown }).__abiskoWood === handle) delete (globalThis as { __abiskoWood?: unknown }).__abiskoWood;
  });
  const ms = performance.now() - t0;
  const info = { plants: plants.length, kinds: kinds.length, ms: Math.round(ms), tris: kinds.map((k) => k.tris) };
  Object.assign(handle, { info, stats: () => last });
  return { object, plants, stats: () => last };
}
