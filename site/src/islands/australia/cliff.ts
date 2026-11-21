// Australia's cliff, the one he photographed (round two, item 3 of australia-log.md's plan). def.ts calls build(ctx).
//
// A face in front of the bake's sculpted walls wherever the mainland's cliff is in the slab (two walls on the lookout
// cut: the long one his frame looks along, 800 m, and the lookout's own headland, 150 m; one on the near cut),
// clipped at the slab's cut planes. What it is made of and where each part comes from:
//   - the face's shape: cliff/make_face.py (its head says what is measured and what is modelled), written to
//     cliff/face-<cut>.bin and .json; the photographed foot and brink and the cap and the bands are his cover's,
//     cast from the solved vantage; the walls beyond his frame are the bake's (VCDEM 2021), the face kept in front
//     of them; the undercut foot, the overhang of the pale bed, the alcove over the slump, the talus under it, the
//     gullies, the bank over the cap are modelled;
//   - its meshes, three levels of detail in chunks with the relief under a metre: cliff/face.ts;
//   - the rock's colour, the band table and the light the beach throws back: cliff/material.ts and cliff/bounce.ts.
// The bake's wall stays behind the face (the water's bed and the cut faces' strata); near the cut planes the face
// lies on it, 6 cm in front, so the cut faces' profile is the face's own.
//
// Exports for def.ts (the director wires them): `collidersFor(cut)` spheres along the face for camera.colliders (from
// the face's file, no mount needed) and `colliders` (the same, filled at build); `cliffObject()` the face's meshes (a
// group; its bounding box is the whole wall, so not a box collider); `stripBounce` (cliff/bounce.ts) the light the
// sunlit ground and the sea throw back onto a face, for the stacks.
//
// Lab: ?rock=old the painted face without the scanned rock (the kit, cliff/kit.ts); ?cliff=0 leaves the face out (the bake's walls as they were); ?cliff=flat draws it in one flat colour (for
// measuring its lines against his); ?cliffbounce=<k> scales the beach's light (the calibration); window.__cliff on
// lab pages reports the chunks, triangles drawn and the levels.
import { ClippingGroup, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, RGBAFormat, UnsignedByteType, type Object3D } from 'three/webgpu';
import type { CameraCollider, IslandContext } from './../types';
import metaLookout from './cliff/face-lookout.json';
import binLookout from './cliff/face-lookout.bin?url';
import metaNear from './cliff/face-near.json';
import binNear from './cliff/face-near.bin?url';
import shapeMetaUrl from './cliff/face-lookout-shape.json?url';
import shapeBinUrl from './cliff/face-lookout-shape.bin?url';
import shape2MetaUrl from './cliff/face-lookout-shape2.json?url';
import shape2BinUrl from './cliff/face-lookout-shape2.bin?url';
import { WALLSHAPE_HEIGHTS } from './wallshape';
import { uploader } from './upload';
import { CHUNK_M, FACE_LAB, FIELD, RANGE, chunkGeometry, chunksOf, field, occMap, pointAt, readWalls, slotMap, type Chunk, type FaceMeta, type Wall } from './cliff/face';
import * as heath from './heath';
import { fbm, ramp } from './heath/field';
import { cliffMaterial, loadTextures, type StainMap, type WallMap } from './cliff/material';
import wallMapMetaUrl from './cliff/wallmap.json?url';
import wallMapUrl from './cliff/wallmap.webp?url';
import wallMaskUrl from './cliff/wallmap-mask.png?url';
import wallMap2MetaUrl from './cliff/wallmap-shape2.json?url';
import wallMap2Url from './cliff/wallmap-shape2.webp?url';
import wallMask2Url from './cliff/wallmap-shape2-mask.png?url';
import { bankBare, bareShare, bareTexture, hisForeground, shoulderOf } from './cliff/bank';

export { stripBounce } from './cliff/bounce';

/** The beach's light thrown back, scaled to his pixels at his vantage (the log: material.ts's calibration). */
const BOUNCE = 3.2;
/** The sky's light on the face (the material's ao), scaled with BOUNCE to his pixels. */
const SKY = 0.7;

const metaOf = (cut: 'lookout' | 'near'): FaceMeta => (cut === 'near' ? metaNear : metaLookout) as unknown as FaceMeta;

/** Spheres along the face for camera.colliders, from the face's file alone (no mount needed). */
export function collidersFor(cut: 'lookout' | 'near'): CameraCollider[] {
  return (metaOf(cut).colliders ?? []).map((c) => ({ sphere: [c[0], c[1], c[2], c[3]] as [number, number, number, number] }));
}

/** The same spheres, filled at build. */
export const colliders: CameraCollider[] = [];

let group: ClippingGroup | null = null;
let kitReady: Promise<void> = Promise.resolve();
/** (r7) Resolves once the scanned rock is in the world (at once with ?rock=old); def.ts awaits it last. */
export const rockReady = (): Promise<void> => kitReady;
/** The face's meshes once built (null before, or with ?cliff=0). */
export function cliffObject(): Object3D | null {
  return group;
}

interface Live {
  chunk: Chunk;
  meshes: (Mesh | null)[];
  shown: number;
}

export const report: { chunks: number; triangles: number[]; levels: number[]; ms: number; built: number; plants: number; shoulder: string; bare: number[]; bankHeath: number } = { chunks: 0, triangles: [0, 0, 0], levels: [0, 0, 0], ms: 0, built: 0, plants: 0, shoulder: 'heath', bare: [], bankHeath: 0 };

export async function build(ctx: IslandContext): Promise<void> {
  colliders.length = 0;
  group = null;
  kitReady = Promise.resolve();
  if (!ctx.heightfield || ctx.query.get('cliff') === '0') return;
  const t0 = performance.now();
  const cut: 'lookout' | 'near' = ctx.query.get('cut') === 'near' ? 'near' : 'lookout';
  // lab (faces2): ?cliffrange=a,b moves the levels' ranges (the geometry's share of the softness at 100 m)
  const rq = ctx.query.get('cliffrange')?.split(',').map(Number);
  if (rq && rq.length === 2 && rq.every(Number.isFinite)) [RANGE[0], RANGE[1]] = rq;
  // MAX DETAIL (detail.ts): every chunk at level 0 at every distance, unless the address names ?cliffrange= (the 41
  // chunks of the lookout cut's two walls at level 0: about 130 MB of vertices by their grids, at most 570 MB by
  // upload.ts's 13.8 MB a chunk; the ranges are the module's, so they are put back on dispose)
  else if (ctx.detailMax) {
    const was = [RANGE[0], RANGE[1]];
    RANGE[0] = RANGE[1] = 1e7;
    ctx.onDispose(() => void ([RANGE[0], RANGE[1]] = was));
    ctx.lifted(`australia cliff faces: painted level 0 at every distance (was ${was[0]} m, level 1 to ${was[1]} m)`);
  }
  // (the cliff lane, November 19) ?wallshape=1: wall A's sheet over s 350 to 458 reshaped onto the wall measured from
  // his full-size frames (make_face.py --shape measured; L/PATCH-SHAPE.md), the lookout cut only; its own .json and
  // .bin, fetched only with the switch on (the same stations; the heights and the sea untouched)
  const shape = cut === 'lookout' && ctx.query.get('wallshape') !== '0';
  // (round two) with the lowered clifftop in the build (wallshape.ts: def.ts then lays heights-shape.bin), the sheet
  // carried onto the measured wall over its whole height and over the brow (face-lookout-shape2.*); without it, round
  // one's, which stops on the bake's wall
  const shapeUrls = WALLSHAPE_HEIGHTS ? [shape2MetaUrl, shape2BinUrl] : [shapeMetaUrl, shapeBinUrl];
  const meta = shape ? ((await fetch(shapeUrls[0]).then((r) => r.json())) as FaceMeta) : metaOf(cut);
  // lab (faces3): ?facebin=<url> reads another bake of this cut's face (make_face.py's FACE_OFF switches: the same
  // stations and rows, so this cut's .json still describes it)
  const binUrl = ctx.query.get('facebin') ?? (shape ? shapeUrls[1] : cut === 'near' ? binNear : binLookout);
  // (the cliff lane, November 19) ?wallmap=1: his cover's colour as wall A's stone (cliff/wall_map.py), the lookout cut only
  const wallMapP = cut === 'lookout' && ctx.query.get('wallmap') !== '0' ? wallMapTexture(ctx) : Promise.resolve(null);
  const [buf, tex] = await Promise.all([fetch(binUrl).then((r) => r.arrayBuffer()), loadTextures(ctx)]);
  const walls = readWalls(meta, buf);
  tex.stain = stainTexture(meta, buf);
  ctx.onDispose(() => tex.stain?.texture.dispose());
  tex.wallmap = await wallMapP;
  ctx.onDispose(() => tex.wallmap?.texture.dispose());
  // (November 6, the shoulder: cliff/bank.ts) where the bank is heath and where his slip, per station
  const shoulder = shoulderOf(ctx.query);
  const bare = walls.map((w) => bankBare(w, shoulder, cut));
  tex.bare = bareTexture(walls, bare);
  ctx.onDispose(() => tex.bare?.texture.dispose());
  report.shoulder = shoulder;
  report.bare = walls.map((w, j) => Math.round(bareShare(w, bare[j]) * 1000) / 1000);
  // (faces4) the occlusion per pixel (face.ts occMap)
  const om = occMap(walls);
  FACE_LAB.relOut = Number(ctx.query.get('cliffrel') ?? 1);
  FACE_LAB.seenOut = om && ctx.query.get('cliffoccpx') !== '0' && ctx.query.get('cliffr5') !== '0' ? 0 : 1;
  if (om) {
    const t = new DataTexture(om.data, om.width, om.height, RGBAFormat, UnsignedByteType);
    t.name = 'australia cliff occlusion';
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    tex.occ = { texture: t, width: om.width, height: om.height, stride: om.stride, y0: om.y0, dy: om.dy };
    ctx.onDispose(() => t.dispose());
  }
  // (faces7) the slots, cut per pixel by the material (face.ts slotMap)
  const sm = slotMap(meta, walls, buf);
  if (sm) {
    const t = new DataTexture(sm.data, sm.width, sm.height, RGBAFormat, UnsignedByteType);
    t.name = 'australia cliff slots';
    t.minFilter = LinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    tex.slot = { texture: t, width: sm.width, height: sm.height, stride: sm.stride, y0: sm.y0, dy: sm.dy };
    ctx.onDispose(() => t.dispose());
  }
  // The walls built from scanned rock (cliff/kit.ts; it sinks the sheet behind it): the default since round seven (Jack, October 12, picked kit by a wide margin), every wall since r7-kit-walls (?kitwalls=stretch
  // round six's stretch in his frame alone); ?rock=old is the painted face alone. The rock is laid in a worker while the
  // island goes on building; def.ts awaits rockReady() before the island is shown.
  if (ctx.query.get('rock') !== 'old') {
    const kit = await import('./cliff/kit');
    await kit.build(ctx, walls, meta, buf, tex);
    kitReady = kit.rockReady();
  }
  const flat = ctx.query.get('cliff') === 'flat';
  const k = Number(ctx.query.get('cliffbounce') ?? BOUNCE);
  const ks = Number(ctx.query.get('cliffsky') ?? SKY);
  const material = flat ? new MeshBasicNodeMaterial({ color: 0xff00ff }) : cliffMaterial(ctx, tex, { bounce: Number.isFinite(k) ? k : BOUNCE, sky: Number.isFinite(ks) ? ks : SKY });
  if (flat) {
    // the flat colour still slides with the levels' morph
    const m = cliffMaterial(ctx, tex, { bounce: 0, sky: 1 });
    (material as unknown as { positionNode: unknown }).positionNode = m.positionNode;
    m.dispose();
  }
  ctx.onDispose(() => material.dispose());

  group = new ClippingGroup();
  group.name = 'australia cliff';
  group.clippingPlanes = ctx.cutPlanes;
  const cache = new Map();
  const live: Live[] = [];
  const make = (L: Live, level: number): Mesh => {
    const g = chunkGeometry(L.chunk, level, cache);
    const mesh = new Mesh(g.geometry, material);
    mesh.name = `australia cliff ${L.chunk.wall.name} ${L.chunk.s0} L${level}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = ctx.order.ground;
    mesh.userData.triangles = g.triangles;
    mesh.visible = false;
    group!.add(mesh);
    report.built++;
    return mesh;
  };
  for (const w of walls) {
    for (const c of chunksOf(w)) {
      const L: Live = { chunk: c, meshes: [null, null, null], shown: 2 };
      L.meshes[2] = make(L, 2);
      L.meshes[2].visible = true;
      live.push(L);
    }
  }
  for (const c of shape ? (meta.colliders ?? []).map((c) => ({ sphere: [c[0], c[1], c[2], c[3]] as [number, number, number, number] })) : collidersFor(cut)) colliders.push(c);
  if (!flat) plants(ctx, walls, bare, cut === 'lookout' ? hisForeground : null, shape && ctx.query.get('shapebank') === 'bare' ? SHAPE_BANK_BARE : 0);
  ctx.world.add(group);
  ctx.shadows.invalidate();
  report.chunks = live.length;

  // levels of detail: each frame, every chunk wants the level its distance asks for; one missing mesh is built a
  // frame and its buffers made over the next frames (upload.ts: a level-0 chunk is 13.8 MB, which its first draw
  // made in one frame on the page's thread), the coarser one showing meanwhile; fine meshes far from the camera are
  // let go. The coarsest level is made at the reveal (drawn there).
  const up = uploader(ctx);
  const ok = (L: Live, level: number): boolean => !!L.meshes[level] && (level === 2 || up.ready(L.meshes[level]!));
  const dist = (c: Chunk, x: number, y: number, z: number): number => {
    const b = c.box;
    const dx = Math.max(b[0] - x, 0, x - b[3]);
    const dy = Math.max(b[1] - y, 0, y - b[4]);
    const dz = Math.max(b[2] - z, 0, z - b[5]);
    return Math.hypot(dx, dy, dz);
  };
  // MAX DETAIL (detail.ts): no fine mesh let go, and every missing one built in the frame it is wanted (one a frame
  // for a visitor's frame time)
  const KEEP = ctx.detailMax ? [Infinity, Infinity] : [10, 24];
  if (ctx.detailMax) ctx.lifted('australia cliff faces: every missing level built in the frame it is wanted, none let go (was one a frame, 10 and 24 kept)');
  /** chunks not yet drawn at the level they want (the capture waits for them: ctx.pending) */
  let owed = 0;
  if (ctx.detailMax) ctx.onDispose(ctx.pending(() => owed));
  const step = (): void => {
    const p = ctx.camera.position;
    let built = false;
    owed = 0;
    const tris = [0, 0, 0];
    const levels = [0, 0, 0];
    const want: number[] = [];
    for (const L of live) {
      const d = dist(L.chunk, p.x, p.y, p.z);
      const w = d < RANGE[0] ? 0 : d < RANGE[1] ? 1 : 2;
      want.push(w);
      let show = w;
      if (!L.meshes[w] && (!built || ctx.detailMax)) {
        L.meshes[w] = make(L, w);
        up.queue(L.meshes[w]!);
        built = true;
      }
      while (!ok(L, show)) show++;
      if (show !== w) owed++;
      if (show !== L.shown) {
        if (L.meshes[L.shown]) L.meshes[L.shown]!.visible = false;
        L.meshes[show]!.visible = true;
        L.shown = show;
      }
      levels[show]++;
      tris[show] += L.meshes[show]!.userData.triangles as number;
    }
    // let go of fine meshes not wanted, farthest first, past KEEP of each
    for (const level of [0, 1]) {
      const held = live.filter((L) => L.meshes[level] && L.shown !== level);
      if (held.length > KEEP[level]) {
        held.sort((a, b) => dist(b.chunk, p.x, p.y, p.z) - dist(a.chunk, p.x, p.y, p.z));
        for (const L of held.slice(0, held.length - KEEP[level])) {
          const m = L.meshes[level]!;
          group!.remove(m);
          m.geometry.dispose();
          L.meshes[level] = null;
          for (const key of [...cache.keys()]) if (key.startsWith(`${L.chunk.wall.name}:${L.chunk.s0}:`) && !key.endsWith(':2')) cache.delete(key);
        }
      }
    }
    report.triangles = tris;
    report.levels = levels;
    if (built) ctx.requestFrame();
    void want;
  };
  step();
  ctx.onFrame(step);
  report.ms = performance.now() - t0;
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __cliff: unknown }).__cliff = report;
  void CHUNK_M;
}

/** (the cliff lane, November 19; ?wallmap=1) His cover's colour as wall A's stone (cliff/wall_map.py): the colour's
 *  webp and the mask's png decoded to bytes (no colour management, no premultiplying), the mask taken to the colour's
 *  cells into alpha, one texture. Lab: ?wallmapsrc=<folder url> reads another bake's three files; ?wallmapgrey=<g> a
 *  flat grey under the mask (the light-only capture wall_map.py divides by). */
async function wallMapTexture(ctx: IslandContext): Promise<WallMap> {
  const src = ctx.query.get('wallmapsrc');
  const at = (name: string, url: string): string => (src ? `${src.replace(/\/$/, '')}/${name}` : url);
  // (round two) on the reshaped wall with its lowered clifftop, the map cast onto that sheet (wall_map.py --tag shape2)
  const [metaU, colU, maskU] = WALLSHAPE_HEIGHTS ? [wallMap2MetaUrl, wallMap2Url, wallMask2Url] : [wallMapMetaUrl, wallMapUrl, wallMaskUrl];
  const pixels = async (url: string): Promise<ImageData> => {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0);
    bmp.close();
    return g.getImageData(0, 0, cv.width, cv.height);
  };
  const [meta, col, mk] = await Promise.all([
    fetch(at('wallmap.json', metaU)).then((r) => r.json()) as Promise<{ wall: number; colour: { s0: number; ds: number; ns: number; y0: number; dy: number; ny: number }; mask: { ds: number; ns: number; dy: number; ny: number } }>,
    pixels(at('wallmap.webp', colU)),
    pixels(at('wallmap-mask.png', maskU)),
  ]);
  const c = meta.colour;
  const m = meta.mask;
  if (col.width !== c.ns || col.height !== c.ny || mk.width !== m.ns || mk.height !== m.ny) throw new Error('australia cliff: the wall map\'s files do not match their json');
  const data = new Uint8Array(c.ns * c.ny * 4);
  for (let j = 0; j < c.ny; j++) {
    const mj = Math.min(m.ny - 1, (j * c.dy) / m.dy);
    const j0 = Math.min(m.ny - 2, Math.floor(mj));
    const fj = mj - j0;
    for (let i = 0; i < c.ns; i++) {
      const k = (j * c.ns + i) * 4;
      data[k] = col.data[k];
      data[k + 1] = col.data[k + 1];
      data[k + 2] = col.data[k + 2];
      const mi = Math.min(m.ns - 1, (i * c.ds) / m.ds);
      const i0 = Math.min(m.ns - 2, Math.floor(mi));
      const fi = mi - i0;
      const q = (jj: number, ii: number): number => mk.data[(jj * m.ns + ii) * 4];
      data[k + 3] = Math.round((q(j0, i0) * (1 - fi) + q(j0, i0 + 1) * fi) * (1 - fj) + (q(j0 + 1, i0) * (1 - fi) + q(j0 + 1, i0 + 1) * fi) * fj);
    }
  }
  const t = new DataTexture(data, c.ns, c.ny, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff wall map';
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  const grey = Number(ctx.query.get('wallmapgrey') ?? NaN);
  return { texture: t, wall: meta.wall, s0: c.s0, ds: c.ds, ns: c.ns, y0: c.y0, dy: c.dy, ny: c.ny, grey: Number.isFinite(grey) ? grey : null };
}

/** His cover's marks on his wall (make_face.py's stain map: dark, green, pale and the broad wash over s and y) as a texture, or null. */
function stainTexture(meta: FaceMeta, buf: ArrayBuffer): StainMap | null {
  const k = meta.walls.findIndex((w) => w.stain);
  if (k < 0) return null;
  const sm = meta.walls[k].stain!;
  // three channels (dark, green, pale) or, from the marks pass, four (the broad wash): RGBA either way
  const nc = sm.channels?.length ?? 3;
  const src = new Uint8Array(buf, sm.offset, sm.ns * sm.ny * nc);
  const data = new Uint8Array(sm.ns * sm.ny * 4);
  for (let i = 0; i < sm.ns * sm.ny; i++) {
    for (let c = 0; c < 4; c++) data[i * 4 + c] = c < nc ? src[i * nc + c] : 0;
  }
  const t = new DataTexture(data, sm.ns, sm.ny, RGBAFormat, UnsignedByteType);
  t.name = 'australia cliff stains';
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return { texture: t, wall: k, s0: sm.s0, ds: sm.ds, ns: sm.ns, y0: sm.y0, dy: sm.dy, ny: sm.ny };
}

/**
 * Green on the face, through the heath's own plants (its plantClump, drawn with the cliff's lobes): the slump's dark
 * shrubs over the talus, wind-shorn heath over the bank above the cap, clumps on the ledges where his cover has them.
 * Nothing near the cut planes (the face lies on the bake's wall there and the heath's own plants take over).
 * `bare` is each wall's bare share per station (cliff/bank.ts, the shoulder), or null (?shoulder=open).
 */
const BANK_SEED = 20260317 + 880;
type Plant = (c: IslandContext, p: [number, number, number], size: number, kind: string, ownSeed?: number) => number;
/** (?wallshape=1) The reshaped wall's bank is pressed onto the bake's crest (the heights stay): 61 to 65 degrees at s 405 to
 *  450, where clumps on it cast their shadows down it and over the face's top in long dark streaks. On his slip its
 *  clumps (the drifts' and the shoulder's scattered shrubs) are left off where the bank is steeper than this (degrees;
 *  the random stream drawn as before), so the steep slip is bare soil; the closed heath keeps its plants. Lab only
 *  (`&shapebank=bare`): the bare slip reads as a flat red panel from P2 and the sea, no better than the streaks. */
const SHAPE_BANK_BARE = 50;
function plants(ctx: IslandContext, walls: Wall[], bare: (Float32Array | null)[], keepClear: ((x: number, z: number) => boolean) | null, steepBare = 0): void {
  const plant = (heath as unknown as Record<string, unknown>)['plant' + 'Clump'] as Plant | undefined;
  if (!plant || ctx.query.get('heath') === '0') return;
  const heathQ = ctx.query.get('heath') ?? 'kit';
  const bankFrom = heathQ === 'open' || heathQ === 'old' ? 0.48 : 0.42;
  let seed = 20260317;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const inSlab = (p: [number, number, number], m: number): boolean => Math.abs(p[0]) < ctx.slab.width / 2 - m && Math.abs(p[2]) < ctx.slab.depth / 2 - m;
  let count = 0;
  let heathCount = 0;
  for (const [wi, w] of walls.entries()) {
    const B = bare[wi] ?? null;
    const marks = w.marks.filter((m) => m.kind === 'green');
    for (let s = 1; s < w.n - 1; s += 0.9 + rand() * 0.9) {
      if (field(w, s, FIELD.fade) > 0.3) continue;
      const nx = field(w, s, FIELD.nx);
      const nz = field(w, s, FIELD.nz);
      const cap = field(w, s, FIELD.y_cap);
      const hi = field(w, s, FIELD.y_hi);
      const talusTop = field(w, s, FIELD.talus_top);
      const ground = field(w, s, FIELD.y_ground);
      let steep = false;
      if (steepBare > 0 && w.name === 'A' && hi > cap + 2 && B && B[Math.min(w.n - 1, Math.round(s))] > 0.5) {
        const a = pointAt(w, s, cap + 0.6).p;
        const b = pointAt(w, s, hi - 0.3).p;
        steep = Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2])) > (steepBare * Math.PI) / 180;
      }
      // the bank: his scrub over the shoulder from the lookout is drifts of lit shrubs that merge, with the red-brown
      // eroded bank bare between them (islands-australia-4, after heath3: a clump every two or three square metres,
      // a quarter of them grey cushions, read from his vantage as a band of evenly spaced blue-grey domes). Shrubs and
      // tussocks only, close together inside a drift (the heath's own outline, warped noise at about 14 and 5 m), none
      // in the open; about the same count as before.
      for (let y = cap + 0.6 + rand() * 0.6; y < hi - 0.3; y += 0.7 + rand() * 0.7) {
        const q = pointAt(w, s, y);
        if (!q.inside || q.kind !== 2 || !inSlab(q.p, 1.5)) continue;
        const [x, z] = [q.p[0], q.p[2]];
        const wx = (fbm(x, z, 9, BANK_SEED + 1) - 0.5) * 7;
        const wz = (fbm(x + 41, z - 23, 9, BANK_SEED + 2) - 0.5) * 7;
        const n = fbm(x + wx, z + wz, 14, BANK_SEED + 3) * 0.7 + fbm(x - wz, z + wx, 4.8, BANK_SEED + 4) * 0.3;
        // (November 6, the closed heath, heath/field.ts: his cover's shoulder is green over its nearer half and red-brown
        // with shrubs on it over the farther, where at 0.48 to 0.56 two fifths of the bank carried a clump and from the
        // boardwalk the whole of it read as soil; 0.42 to 0.5 is about three fifths. ?heath=open as before. The clumps
        // the lower threshold adds take their size and kind from their place, not from this stream, so every draw after
        // them (the talus's and the ledges' clumps, in the cove under his start view) is the one it was.)
        const u = rand();
        if (steep && u <= ramp(0.48, 0.56, n)) {
          rand();
          rand();
        } else if (steep) {
          // (none: the closed heath's clumps draw nothing from the stream)
        } else if (u <= ramp(0.48, 0.56, n)) {
          plant(ctx, [q.p[0] + nx * 0.15, q.p[1] - 0.1, q.p[2] + nz * 0.15], 0.6 + 0.7 * rand(), rand() < 0.78 ? 'shrub' : 'tussock');
          count++;
        } else if (!B && u <= ramp(bankFrom, bankFrom + 0.08, n)) {
          const h = (k: number): number => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
          plant(ctx, [q.p[0] + nx * 0.15, q.p[1] - 0.1, q.p[2] + nz * 0.15], 0.6 + 0.7 * h(1), h(2) < 0.78 ? 'shrub' : 'tussock', Math.floor(h(3) * 4294967296));
          count++;
        }
      }
      // (the shoulder, cliff/bank.ts: with `bare` the clumps the closed heath added here (0.42 to 0.5) give way to the
      // shoulder's heath below, grown on its own lattice; the clumps above, the stream's, stay as they were, so on his
      // slip their drifts are the shrubs scattered on the soil)
      // the talus: the slump's dark shrubs over it, close together; only the slump's own cone (his cover's aprons
      // elsewhere along the foot are bare rubble and sand)
      if (talusTop > ground + 5) {
        for (let y = ground + 0.3 + rand() * 0.6; y < talusTop + 0.6; y += 0.7 + rand() * 0.9) {
          const q = pointAt(w, s, y);
          if (!q.inside || q.kind !== 3 || !inSlab(q.p, 1.5)) continue;
          plant(ctx, [q.p[0] + nx * 0.2, q.p[1] - 0.15, q.p[2] + nz * 0.2], 0.9 + 1.4 * rand(), 'dark');
          count++;
        }
      }
      // the ledges in his frame that carry green: on the top of each ledge (where the face below stands out
      // from the face above), not on the bare wall
      const out = (y: number): number => {
        const q = pointAt(w, s, y).p;
        return (q[0] - field(w, s, FIELD.x)) * nx + (q[2] - field(w, s, FIELD.z)) * nz;
      };
      for (const m of marks) {
        if (Math.abs(s - m.s) > m.half) continue;
        for (let y = m.y0; y < m.y1; y += 0.25) {
          const step = out(y - 0.3) - out(y + 0.3);
          if (step < 0.18 || rand() < 0.5) continue;
          const q = pointAt(w, s, y - 0.1);
          if (!q.inside || !inSlab(q.p, 1.5)) continue;
          plant(ctx, [q.p[0] - nx * 0.1, q.p[1], q.p[2] - nz * 0.1], 0.4 + 0.6 * rand(), rand() < 0.5 ? 'dark' : 'mat');
          count++;
          y += 1.5;
        }
      }
    }
    if (B) {
      const k = shoulderHeath(ctx, w, B, plant, inSlab, keepClear, steepBare);
      count += k;
      heathCount += k;
    }
  }
  report.plants = count;
  report.bankHeath = heathCount;
}

/** The shoulder's lattice: a candidate every SHOULDER_S along the wall and SHOULDER_Y up the bank, jittered. */
const SHOULDER_S = 1.05;
const SHOULDER_Y = 0.78;

/**
 * THE SHOULDER'S HEATH (November 6, builder australia-polish-bank; cliff/bank.ts says why). The bank closed with the
 * clifftop's heath from the cap's top to its crest wherever it has not slipped: a clump every square metre or so of
 * the bank (0.55 to 1 m, nine in ten wind-shorn shrubs, the rest tussock), nine tenths of them where the bank is
 * heath, in patches; where it has slipped about one in four, larger, in loose drifts (with the stream's drifts above,
 * the slip's scattered shrubs), and the slip's upper metre and a half grown over as his slip's crest is. Every draw from the clump's own
 * place (and plantClump's own seed), so the clumps asked for before and after are the ones they were: the talus's
 * and the ledges' under his start view among them. None in his frame's lower left (`keepClear`).
 */
function shoulderHeath(ctx: IslandContext, w: Wall, B: Float32Array, plant: Plant, inSlab: (p: [number, number, number], m: number) => boolean, keepClear: ((x: number, z: number) => boolean) | null, steepBare = 0): number {
  const h = (a: number, b: number, k: number): number => {
    const v = Math.sin(a * 12.9898 + b * 78.233 + k * 37.719 + w.index * 5.31) * 43758.5453;
    return v - Math.floor(v);
  };
  const bareAt = (s: number): number => {
    const i = Math.max(0, Math.min(w.n - 2, Math.floor(s)));
    const f = Math.min(1, Math.max(0, s - i));
    return B[i] * (1 - f) + B[i + 1] * f;
  };
  let count = 0;
  for (let i = 1; i * SHOULDER_S < w.n - 1; i++) {
    const s = i * SHOULDER_S + (h(i, 0.5, 1) - 0.5) * SHOULDER_S * 0.8;
    if (field(w, s, FIELD.fade) > 0.3) continue;
    const cap = field(w, s, FIELD.y_cap);
    const hi = field(w, s, FIELD.y_hi);
    if (hi - cap < 0.5) continue;
    const nx = field(w, s, FIELD.nx);
    const nz = field(w, s, FIELD.nz);
    const b = bareAt(s);
    // (?wallshape=1: on his slip, none where the bank is steeper than steepBare degrees, SHAPE_BANK_BARE; the closed
    // heath stays)
    if (steepBare > 0 && w.name === 'A' && hi > cap + 2 && b > 0.5) {
      const p0 = pointAt(w, s, cap + 0.6).p;
      const p1 = pointAt(w, s, hi - 0.3).p;
      if (Math.atan2(p1[1] - p0[1], Math.hypot(p1[0] - p0[0], p1[2] - p0[2])) > (steepBare * Math.PI) / 180) continue;
    }
    for (let j = 0; ; j++) {
      const y = cap + 0.25 + j * SHOULDER_Y + (h(i, j, 2) - 0.5) * SHOULDER_Y * 0.7;
      if (y > hi - 0.15) break;
      const q = pointAt(w, s, y);
      if (!q.inside || q.kind !== 2 || !inSlab(q.p, 1.5)) continue;
      const [x, z] = [q.p[0], q.p[2]];
      // (his frame's lower left: cliff/bank.ts hisForeground)
      if (keepClear?.(x, z)) continue;
      // a slipped bank's crest is grown over (his slip's upper edge is heath)
      const bb = b * (1 - 0.85 * ramp(hi - 1.9, hi - 0.7, y));
      // patches: the closed bank is not a carpet (noise at about 6 m)
      const patch = fbm(x, z, 6, BANK_SEED + 11);
      // (on the slip, his grey-green shrubs scattered in loose drifts, a metre or two across: about one candidate in
      // four, larger)
      const p = (1 - bb) * (0.8 + 0.2 * ramp(0.3, 0.6, patch)) + bb * 0.26 * (0.25 + 1.5 * ramp(0.4, 0.7, fbm(x, z, 4.5, BANK_SEED + 12)));
      if (h(x, z, 3) >= p) continue;
      const size = (0.55 + 0.45 * h(x, z, 4)) * (1 + 0.35 * bb);
      plant(ctx, [x + nx * 0.15, q.p[1] - 0.1, z + nz * 0.15], size, h(x, z, 5) < 0.9 ? 'shrub' : 'tussock', Math.floor(h(x, z, 6) * 4294967296));
      count++;
    }
  }
  return count;
}
