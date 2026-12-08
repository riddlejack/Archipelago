// The cliff's face built from scanned rock (round six's trial 1, the default since round seven; `?rock=old` is the
// painted face alone). cliff.ts calls build() before it makes the face's meshes. Round seven (r7-kit-walls): every wall
// of the cut, not round six's one stretch of wall A in his frame (`?kitwalls=stretch` lays that stretch as before).
//
// The rock: three CC0 photogrammetry scans of bedded sea-cliff limestone (Poly Haven's coastal_cliff_02, _04, _01, the
// Smugglers Cove set), made into a library by pipeline/australia_rock/kit/bake_kit.mjs (its head: simplified to two
// levels, the depth high-passed so only the rock's own shape from centimetres to a few metres is kept, triangles in
// 1 m columns, the textures in two atlases), and a third, far level by bake_far.mjs (the coarse level's vertices under
// an index simplified to 0.2 m), served from /_islands/australia/kit/.
//
// The laying (cliff/kit-lay.ts, in cliff/kit-worker.ts). Each wall is a run from one cut plane to the other (where the
// face starts lying on the bake's wall); the face is cut into tiers TIER.step metres high (overlapping TIER.over), as
// many as the run's highest brink needs, and each tier into pieces 8 to 15 m along (overlapping OVER); each piece is a
// window of one scan at its own size (a little taller where a scan's face is short: at most 1.6), mirrored at random,
// the scans by height (the notched one low, the blocky one high). A piece is bent onto the face's measured sheet,
// blurred (face.ts pointAt: his foot and brink, the overhang under the pale bed, the alcove, the undercut foot): a
// vertex at (u, v, d) in the scan goes to station s along the wall, height y, and d metres out along the station's
// normal from the sheet. Its edges dive EDGE metres behind over the overlap, so two neighbours cross inside the
// overlap and no cut edge shows. Under the talus the piece stands behind it (the sheet is read at the talus top); over
// the brink it stops under the cap. The old sheet sinks SINK metres behind the run (its face rows only: the cap, the
// bank and the talus stay), so it shows only in the deepest cracks. At a run's ends the rock eases out and goes under
// the painted face (END, HIDE; r2 and r3), at a cut plane over half the length, so the slab's cut face shows the
// ground's own section and not a shell of rock in front of it.
//
// Colour: the unit's colour from today's table (material.ts ALBEDO, the units' heights per station as face.ts and
// material.ts map them: the grey lower third, the burrowed band, the pale bed, the gold face and its three dark beds)
// with his cover's marks (the stain map: dark, green, pale and the wash) per vertex where the map has them, beyond his
// frame the chroma taken toward the buff as the painted face's (DESAT), times the scan's own detail about its mean (the
// atlas). Light as the face's (material.ts): the sun and its shadow, the sky by the sheet's own occlusion (face.ts occ)
// and SKY_DIR, the beach's light thrown back (bounce.ts) by the perturbed normal, the scan's own ambient occlusion.
//
// Levels: chunks of 24 m of wall; the far level everywhere at mount, the coarse one within FAR metres of the camera,
// the fine one within NEAR. The worker lays and builds them all (no laying on the main thread: round six's 700 ms for
// 200 m at mount and its fine level's slices in flight); the main thread makes one mesh a message from the arrays it
// is sent. The island waits for the rock (def.ts awaits cliff.ts's rockReady()). (r7 download) The library comes in two
// files (../kit-lib.ts): the coarse level before the laying, the fine level's after it, while the island shows; a fine
// chunk asked for first waits in the worker for its file, the coarse one drawn meanwhile. Lab: window.__kit reports pieces,
// chunks, triangles drawn per level, the worker's times and the longest main-thread step; ?kitdebug=ends|pieces|scan|
// level colours the runs' ends, the pieces, the scans or the levels; ?kitnor=0 drops the normal map, ?kitsink=<m> the
// old sheet's sink, ?kitseed=<n> another laying, ?kitfar=<m> the far level's distance, ?kitslots=0 leaves the slots uncarved
// (kit-lay.ts SLOT), ?kitwalls=stretch round six's.
// (r7 floor) At the island's floor (../floor.ts) the levels come nearer (KIT_FLOOR): no fine level, the far level past
// 70 m; ?kitfloor=<near>,<far> other distances, ?aufloor=0 none.
import { BufferAttribute, BufferGeometry, Box3, ClippingGroup, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshStandardNodeMaterial, Sphere, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, inverseSqrt, max, mix, fwidth, normalize, normalWorldGeometry, positionWorld, pow, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../../types';
import { kitAtlases } from '../kit-atlases';
import { type FaceMeta, type Wall } from './face';
import { stripBounce } from './bounce';
import { ALBEDO, SAND, SEA, wallMapAt, type CliffTextures } from './material';
import { onAustraliaFloor } from '../floor';
import { SHAPE_BAND, shapeNormalAt, shapeNormals, shapeOf, type ShapeN } from './shape';
import { uploader } from '../upload';
import { FIT, RELIEF_LOOK, SINK, STRETCH, STRIDE, readWalls, runsFor, sinkWall, type ChunkArrays, type WallD } from './kit-lay';

export { STRETCH };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/kit`;

/** (r3) The painted face's colour over the rock's, per channel, as the rock's look comes to the face's at the ends
 *  (measured at the two ends, headless, where the rock shows in the run). (r7 look 4) Refitted after round seven's
 *  colour fit (kit-lay.ts FIT, which already takes the rock's albedo toward the blue): r3's [1.1, 1.29, 1.45] (now
 *  FACE_TINT_BEFORE, `?kitlook4=0`) cooled and lit the rock at every cut end. Fitted with `?kitface=1` (the whole rock
 *  in the face's look) against `?rock=old`, the mean linear colour of the wall beside W5 and the three other cut ends,
 *  three rounds (ratios after, painted over rock: W5 1.06 1.05 0.99, E1 1.07 1.05 0.98, E2 1.00 0.99 0.94, E3 0.88
 *  0.88 0.87); `?kittint=r:g:b` for trials. */
const FACE_TINT = [0.96, 0.917, 0.836];
const FACE_TINT_BEFORE = [1.1, 1.29, 1.45];
/** The scan's own tone about its mean, kept at this share (his face is smoother in tone than the scans' rock). */
const DETAIL = 0.6;
/** (r7 look) His softness. env: how far the sky's light (three's environment) sees the wall's outward normal rather than
 *  the relief's, on walls in their own shade (the scan trial's r3: every facet took its own share of the sky, a dark
 *  line under each ledge; the relief's light and shade is the beach's bounce, by the full normal); detail: the scan's
 *  tone kept near and far (fading from DIST[0] to DIST[1] metres); crev: the share of the scan's dark side kept (its
 *  crevices lifted toward his thin partings); ao: the scan's own occlusion's share. `?kitlook=0` is the look before
 *  (env 0, detail 0.6 near and far, crev 1, ao 0.45); `?kitsoft=env:near:far:crev:ao:lift` overrides for fitting. */
const SOFT = { env: 1, near: 0.45, far: 0.3, crev: 0.5, ao: 0.3, lift: 0.85 };
const SOFT_BEFORE = { env: 0, near: DETAIL, far: DETAIL, crev: 1, ao: 0.45, lift: 0 };
/** (r7 look) lift: the share of his dark stain taken off within STAIN_NEAR[0] metres (none past STAIN_NEAR[1]). */
const STAIN_NEAR = [25, 90];
/** (r7 look 3) His stone up close (011 and 012 in sun, 017 in shade: buff-cream, smooth, soft horizontal beds with a
 *  few thin dark partings), all of it within near[0] metres and none past near[1] (his vantage and the start view are
 *  far past it, so his colour fit there stands): grain, the near grain's tone (a power, GRAIN.tone before) and bump;
 *  detail and crev, the scan's tone and its dark side's share (SOFT's near and crev before); lift and liftLow, his dark
 *  stain taken off (on the rock's raised parts, and in its recesses); nmap, the scan's normal map's share; bed, bed2
 *  and part, the face's fine beds as the painted face draws them (material.ts: each bed of 1.07 m and of 0.61 m its own
 *  tone, a darker bed a little more orange as his are), laid on the rock by its height and station, and a few thin dark
 *  partings at the beds' bases, each partW[0] to partW[0] + partW[1] of a bed thick (2 to 6 cm), soft, warm, broken
 *  along the wall in runs of about partRun metres; flat, the share of the relief's light taken off (the normal toward
 *  the wall's: the blocks the scans are jointed into light less; their outline stays); warm, a gain toward his
 *  buff-cream (fitted to 011's sunlit face at W4 and 017's shaded one at P3).
 *  `?kitlook2=0` is the look before (and the laying's MIX before, kit-lay.ts MIX_LOOK2); `?kitnear=key:value,...`
 *  overrides entries for fitting (warm as warm:r:g:b). */
const LOOK2 = { near: [25, 70], grain: 0.1, bump: 0.4, detail: 0.14, crev: 0.3, lift: 1, liftLow: 1, nmap: 0.6, flat: 0.45, bed: 0.24, bed2: 0.1, part: 0.55, partW: [0.015, 0.045], partRun: 50, warm: [1.11, 1.0, 0.94] };
const DIST = [40, 220];
/** (r2) The near grain: the old face's beds set (cliff_side, 2.3 mm texels) laid on the face's own (s, y) every
 *  GRAIN.size metres, its tone about its own mean at GRAIN.tone (a power) and its normal at GRAIN.bump. */
const GRAIN = { size: 4.7, tone: 0.45, bump: 0.55 };
/** The distances within which the fine and (r7) the coarse level are drawn (metres from a chunk's box); each is
 *  asked for of the worker AHEAD metres before it is wanted and let go DROP metres past it. */
const NEAR = 40;
const FAR = 150;
const AHEAD = [30, 40];
const DROP = [55, 60];
/** MAX DETAIL (detail.ts): the fine level within NEAR_MAX metres (four times NEAR: there a device pixel of a 2400 px
 *  frame at the orbit's 32 degrees is about 4 cm, and from about 210 m it is over the coarse level's 5 cm error, so
 *  farther out the fine level shows nothing more; on every wall it would be some 12 M triangles, several hundred MB),
 *  the coarse one at every distance (no far level). */
const NEAR_MAX = NEAR * 4;
/** THE DETAIL RUNGS (governor.ts): the fine and the coarse level's distances at rung 0, 1 and 2 (rung 0 is NEAR and
 *  FAR). A device pixel of his window (2400 px, 32 degrees) is 1 cm at 40 m and 2.4 cm at 100 m, so the coarse level's
 *  5 cm error is 5 px at the fine level's edge today and 2 px at 100 m; the far level's 0.2 m is 6 px at 150 m and
 *  2 px at 450 m. */
const LEVEL_RUNGS = { near: [NEAR, 70, 100], far: [FAR, 300, 450] };
/** (r7 floor) At the floor (../floor.ts; governor.ts, THE FLOOR) the levels' distances: no fine level (near 0) and
 *  the far level past `far` metres; the levels are one material, so the floor shows meshes of the same pipeline.
 *  The far level nearer than 70 m shows its 0.2 m simplification (flat facets, a few holes at 12 m: ?kitfloor=0,0).
 *  `?kitfloor=<near>,<far>` (lab) for others. */
const KIT_FLOOR = { near: 0, far: 70 };
/** cliff.ts's BOUNCE and SKY (the face's calibration at his vantage), and material.ts's SKY_DIR (the dome's sky by direction). */
const BOUNCE = 3.2;
const SKY = 0.7;
const SKY_DIR = [1.0805, -0.1661, -0.1375, 0.2441, 0.1319];

export const report = { floor: false, reach: [NEAR, FAR], mode: 'walls', pieces: 0, chunks: 0, triangles: [0, 0, 0], fine: 0, coarse: 0, ms: 0, ready: 0, sink: SINK, slice: 0, worker: {} as Record<string, number>, jobs: [] as number[] };

let rock: Promise<void> = Promise.resolve();
/** Resolves once the rock's first levels are in the world (def.ts awaits it before the island is shown). */
export const rockReady = (): Promise<void> => rock;

/**
 * Sinks the old sheet behind every run and starts laying the scanned rock in front of it (in the worker). Call before
 * the face's meshes are made (it changes the walls' offsets); returns at once, the rock coming in by rockReady().
 */
export async function build(ctx: IslandContext, walls: Wall[], meta: FaceMeta, buf: ArrayBuffer, tex?: CliffTextures): Promise<void> {
  const t0 = performance.now();
  const mode: 'walls' | 'stretch' = ctx.query.get('kitwalls') === 'stretch' ? 'stretch' : 'walls';
  const look = ctx.query.get('kitlook') !== '0';
  const look2 = ctx.query.get('kitlook2') !== '0';
  const mixQ = (ctx.query.get('kitmix') ?? '').split(':').map(Number);
  report.mode = mode;
  // the face's file as measured, for the worker (the sink below changes the walls' offsets in place)
  const copy = buf.slice(0);
  readWalls(meta, copy);
  const runs = runsFor(mode, walls as unknown as WallD[]);
  if (!runs.length) return;
  const sink = Number(ctx.query.get('kitsink') ?? SINK);
  report.sink = sink;
  // (?wallshape=1; cliff/shape.ts) the reshaped sheet's normals for the shade, from the sheet before the sink
  // (lab: ?shapelight=0 keeps today's shade normal and band on the reshaped sheet, to see what the light adds)
  const shapeI = ctx.query.get('shapelight') === '0' ? null : shapeOf(meta);
  const shapeN = shapeI ? shapeNormals(walls, shapeI) : null;
  if (shapeN) ctx.onDispose(() => shapeN.texture.dispose());
  for (const r of runs) sinkWall(walls[r.wall] as unknown as WallD, r, sink);

  const worker = new Worker(new URL('./kit-worker.ts', import.meta.url), { type: 'module' });
  let disposed = false;
  ctx.onDispose(() => {
    disposed = true;
    worker.terminate();
  });
  // MAX DETAIL (detail.ts): the coarse level at every distance, unless the address names ?kitfar= (every chunk's coarse
  // level is then laid at the mount, about 3 M triangles)
  const farMax = ctx.detailMax && !ctx.query.has('kitfar');
  const farQ = Number(ctx.query.get('kitfar') ?? FAR);
  const far = mode === 'stretch' || farMax ? Infinity : Number.isFinite(farQ) ? farQ : FAR;
  if (farMax) ctx.lifted(`australia cliff kit: the coarse level at every distance, no far level (was within ${FAR} m)`);
  if (ctx.detailMax) ctx.lifted(`australia cliff kit: the fine level within ${NEAR_MAX} m (was ${NEAR} m; not everywhere: past it a pixel nears the coarse level's 5 cm error)`);
  const cam = ctx.camera.position;
  const replies: ((m: N) => void)[] = [];
  let failed: ((e: Error) => void) | null = null;
  worker.onmessage = (e: MessageEvent): void => {
    if (e.data.type === 'error') {
      console.error('australia cliff kit worker:', e.data.message);
      failed?.(new Error(e.data.message));
      return;
    }
    replies.shift()?.(e.data);
  };
  const ask = (msg: unknown, xfer: Transferable[] = []): Promise<N> =>
    new Promise((res, rej) => {
      replies.push(res);
      failed = rej;
      worker.postMessage(msg, xfer);
    });
  const laidP = ask(
    {
      type: 'init',
      base: new URL(BASE, location.href).href,
      meta: { rows: meta.rows, station_fields: meta.station_fields, walls: meta.walls },
      buf: copy,
      params: { mode, seed: Number(ctx.query.get('kitseed') ?? 6), sink, debug: ctx.query.get('kitdebug'), albedo: ALBEDO, slots: ctx.query.get('kitslots') !== '0', fit: look ? fitOf(ctx.query.get('kitfit')) : null, relief: reliefOf(look, ctx.query.get('kitrelief')), look2, mix: mixQ.length === 3 && mixQ.every(Number.isFinite) ? mixQ : null, look4: ctx.query.get('kitlook4') !== '0', band: (ctx.query.get('kitband') ?? '').split(':').filter((v) => v !== '').map(Number), ...(shapeI ? { shapeBand: [...shapeI.ease_in, ...shapeI.ease_out, Number(ctx.query.get('shapeband') ?? SHAPE_BAND)] } : {}) },
      cam: [cam.x, cam.y, cam.z],
      far: far + AHEAD[1],
      // (r7 download) the fine level's file at once, as before (kit-lib.ts; the lab's state before, with kit-atlases.ts)
      // (MAX DETAIL, detail.ts: the fine level's file at once too; ?kitdl=0's -r7 atlases are lab files not served)
      fineNow: ctx.query.get('kitdl') === '0' || ctx.detailMax,
    },
    [copy],
  );
  const texP = kitAtlases(ctx);
  report.ms = performance.now() - t0;
  rock = (async () => {
    const [laid, [diff, nor]] = await Promise.all([laidP, texP]);
    if (disposed) return;
    report.worker = laid.ms;
    report.pieces = laid.pieces;
    const handed: number = laid.handed[0];
    const material = rockMaterial(ctx, diff, nor, handed, tex, shapeN);
    ctx.onDispose(() => material.dispose());

    // ---- the chunks
    let group: Group;
    if (mode === 'stretch') group = new Group();
    else {
      // (r7) cut at the slab's faces with the painted face (the walls run into the cut planes)
      const g = new ClippingGroup();
      g.clippingPlanes = ctx.cutPlanes;
      group = g;
    }
    group.name = 'australia cliff kit';
    interface Live { id: number; box: number[]; mesh: (Mesh | null)[]; shown: number; asked: boolean[] }
    const live: Live[] = [];
    // (r9-auperf) a level made after the mount goes up through the island's upload queue (../upload.ts: a few MB a frame,
    // nearest first) and is shown once it is there, the level it replaces meanwhile; in the fast move the chunks first
    // drawn as the eye passed the walls made up to 100 attributes, 247 MB, in their frames (round seven's gate).
    // ?kitupload=old: drawn as it comes, as before. The far and coarse levels made at the mount are drawn in the reveal.
    const up = ctx.query.get('kitupload') === 'old' ? null : uploader(ctx);
    const going = new WeakSet<Mesh>();
    const there = (m: Mesh | null): boolean => !!m && !going.has(m);
    const make = (L: Live, level: number, a: ChunkArrays | null, queued = false): Mesh | null => {
      if (!a) return null;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(a.pos, 3));
      g.setAttribute('normal', new BufferAttribute(a.nor, 3));
      g.setAttribute('uv', new BufferAttribute(a.uv, 2));
      g.setIndex(new BufferAttribute(a.index, 1));
      const ib = new InterleavedBuffer(a.at, STRIDE);
      g.setAttribute('kcol', new InterleavedBufferAttribute(ib, 3, 0));
      g.setAttribute('klit', new InterleavedBufferAttribute(ib, 4, 3));
      g.setAttribute('ksea', new InterleavedBufferAttribute(ib, 4, 7));
      g.setAttribute('kend', new InterleavedBufferAttribute(ib, 1, 11));
      g.setAttribute('kst', new InterleavedBufferAttribute(ib, 1, 12));
      g.boundingBox = new Box3(new Vector3(a.box[0], a.box[1], a.box[2]), new Vector3(a.box[3], a.box[4], a.box[5]));
      g.boundingSphere = new Sphere(new Vector3(a.sphere[0], a.sphere[1], a.sphere[2]), a.sphere[3]);
      const mesh = new Mesh(g, material);
      mesh.name = `australia cliff kit ${L.id} L${level}`;
      // the rock does not cast: the old sheet sunk behind it casts the cliff's shadow as before (the sun is behind the
      // face at his minute, so the face is in its own shade either way), and a level's change never redraws the map
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = ctx.order.ground;
      mesh.userData.triangles = a.tris;
      mesh.visible = false;
      group.add(mesh);
      if (L.box[0] === Infinity) L.box = a.box.slice();
      if (queued && up) {
        going.add(mesh);
        up.queue(mesh, () => {
          going.delete(mesh);
          ctx.requestFrame();
        });
      }
      return mesh;
    };
    for (const c of laid.chunks as { id: number; levels: (ChunkArrays | null)[] }[]) {
      const L: Live = { id: c.id, box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], mesh: [null, null, null], shown: -1, asked: [false, false, false] };
      for (const level of [2, 1]) L.mesh[level] = make(L, level, c.levels[level]);
      if (!L.mesh[1] && !L.mesh[2]) continue;
      live.push(L);
    }
    report.chunks = live.length;
    ctx.world.add(group);
    ctx.shadows.invalidate();
    ctx.onDispose(() => {
      for (const m of group.children as Mesh[]) m.geometry.dispose();
      group.removeFromParent();
    });

    const dist = (b: number[], x: number, y: number, z: number): number =>
      Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5]));
    // one level of one chunk asked of the worker at a time, the finest wanted nearest first; made into a mesh as it comes
    let job: Live | null = null;
    // (r7 floor) the levels' reach, nearer while the island is at its floor (KIT_FLOOR); the fine meshes already made
    // are kept to DROP as before, so the floor's end shows them again at once
    const nearAt = ctx.detailMax ? NEAR_MAX : NEAR;
    let near = nearAt;
    let farNow = far;
    const fq = (ctx.query.get('kitfloor') ?? '').split(',').map((x) => (x === '' ? NaN : Number(x)));
    const floorNear = Number.isFinite(fq[0]) ? fq[0] : KIT_FLOOR.near;
    const floorFar = Number.isFinite(fq[1]) ? fq[1] : Math.min(far, KIT_FLOOR.far);
    // THE DETAIL RUNGS (governor.ts): the levels' reach by LEVEL_RUNGS, the fine level within 70 m at 1 and 100 m at 2,
    // the coarse within 300 and 450 m (was 40 and 150 m, and at 0). The chooser below takes them up a chunk at a time
    // (one asked of the worker at a time, nearest first, each shown once its buffers are up: upload.ts), as when the
    // camera comes nearer; going down, the finer meshes are kept to DROP past the new reach. Not at the floor, under
    // max detail (its own, NEAR_MAX and no far level), or for a distance the address names (?kitfar=; the stretch).
    let floorOn = false;
    let rung = 0;
    const levelsNow = (): void => {
      const r = Math.min(LEVEL_RUNGS.near.length - 1, Math.max(0, rung));
      near = floorOn ? floorNear : ctx.detailMax || r === 0 ? nearAt : LEVEL_RUNGS.near[r];
      farNow = floorOn ? floorFar : far !== FAR || ctx.query.has('kitfar') || r === 0 ? far : LEVEL_RUNGS.far[r];
      report.reach = [near, farNow];
    };
    onAustraliaFloor(ctx, (on) => {
      floorOn = on;
      levelsNow();
      report.floor = on;
      ctx.requestFrame();
    });
    const gov = ctx.governor;
    if (gov && typeof gov.onDetail === 'function') {
      rung = gov.detail;
      levelsNow();
      ctx.onDispose(
        gov.onDetail((level) => {
          rung = level;
          levelsNow();
          ctx.requestFrame();
        }),
      );
    }
    const levelOf = (d: number): number => (d < near ? 0 : d < farNow ? 1 : 2);
    /** MAX DETAIL: chunks not yet drawn at the level they want, and a level asked of the worker (ctx.pending) */
    let owed = 0;
    if (ctx.detailMax) ctx.onDispose(ctx.pending(() => owed + (job ? 1 : 0)));
    const step = (): void => {
      owed = 0;
      const c = ctx.camera.position;
      if (!job) {
        let best: Live | null = null;
        let bl = 3;
        let bd = Infinity;
        for (const L of live) {
          const d = dist(L.box, c.x, c.y, c.z);
          for (const [level, reach] of [[0, near > 0 ? near + AHEAD[0] : 0], [1, farNow + AHEAD[1]]]) {
            if (d >= reach || L.mesh[level] || L.asked[level]) continue;
            if (level < bl || (level === bl && d < bd)) (bl = level), (bd = d), (best = L);
          }
        }
        if (best) {
          const L = best;
          const level = bl;
          job = L;
          L.asked[level] = true;
          void ask({ type: 'level', id: L.id, level }).then((m: N) => {
            job = null;
            if (disposed) return;
            const t = performance.now();
            L.mesh[level] = make(L, level, m.arrays, true);
            report.slice = Math.max(report.slice, performance.now() - t);
            report.jobs.push(Math.round(m.ms));
            if (report.jobs.length > 40) report.jobs.shift();
            ctx.requestFrame();
          });
        }
      }
      const tris = [0, 0, 0];
      let fine = 0;
      let coarse = 0;
      for (const L of live) {
        const d = dist(L.box, c.x, c.y, c.z);
        let want = levelOf(d);
        // (a level wanted that is not there yet and still to come: made and going up, not yet asked, or being laid; one
        // the worker sent back empty is not waited for, and the stretch has no far level to want)
        const got = L.mesh[want];
        if (!there(got) && (got || !L.asked[want] || job === L) && (want < 2 || L.mesh[2])) owed++;
        while (want < 2 && !there(L.mesh[want])) want++;
        if (!there(L.mesh[want])) want = there(L.mesh[1]) ? 1 : L.shown >= 0 ? L.shown : 1;
        if (want !== L.shown) {
          if (L.shown >= 0) L.mesh[L.shown]!.visible = false;
          L.mesh[want]!.visible = true;
          L.shown = want;
        }
        // let go of the finer levels well past their reach (the stretch keeps its coarse level: it has no far one)
        for (const [level, reach] of [[0, near + DROP[0]], [1, farNow + DROP[1]]]) {
          const m = L.mesh[level];
          if (!m || L.shown === level || d < reach || (level === 1 && !L.mesh[2])) continue;
          group.remove(m);
          m.geometry.dispose();
          L.mesh[level] = null;
          L.asked[level] = false;
        }
        if (L.mesh[0]) fine++;
        if (L.mesh[1]) coarse++;
        tris[L.shown] += L.mesh[L.shown]!.userData.triangles as number;
      }
      report.triangles = tris;
      report.fine = fine;
      report.coarse = coarse;
      if (job) ctx.requestFrame();
    };
    step();
    ctx.onFrame(step);
    report.ready = performance.now() - t0;
  })();
  // a rock that never comes leaves the painted face sunk: say so, and let the island go on
  rock = rock.catch((e) => console.error('australia cliff kit:', e));
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) (window as unknown as { __kit: unknown }).__kit = report;
}

/** (r7 look 3) LOOK2 with `?kitnear=key:value,...` over it; null under `?kitlook2=0`. */
function look2Of(ctx: IslandContext): typeof LOOK2 | null {
  if (ctx.query.get('kitlook2') === '0') return null;
  const L = JSON.parse(JSON.stringify(LOOK2)) as typeof LOOK2;
  for (const e of (ctx.query.get('kitnear') ?? '').split(',')) {
    const [k, ...v] = e.split(':');
    if (!(k in L) || !v.length) continue;
    const r = L as unknown as Record<string, number | number[]>;
    r[k] = Array.isArray(r[k]) ? v.map(Number) : Number(v[0]);
  }
  return L;
}

/** (r7 look) The relief's gain and pressing (kit-lay.ts RELIEF_LOOK; null lays as before), `?kitrelief=gain:r0:r1` over it. */
function reliefOf(look: boolean, q: string | null): number[] | null {
  const v = (q ?? '').split(':').map((x) => (x === '' ? NaN : Number(x)));
  if (!look && !q) return null;
  return RELIEF_LOOK.map((d, i) => (Number.isFinite(v[i]) ? v[i] : d));
}

/** (r7 look) The fitted gains (kit-lay.ts FIT), with `?kitfit=unit:r:g:b,...` entries over them. */
function fitOf(q: string | null): Record<string, number[]> {
  const f: Record<string, number[]> = Object.fromEntries(Object.entries(FIT).map(([k, v]) => [k, v.slice()]));
  for (const e of (q ?? '').split(',')) {
    const [k, ...v] = e.split(':');
    if (k && v.length) f[k] = v.map(Number);
  }
  return f;
}

/** The rock's material: the scan's atlas and normal map, the near grain, the ends' look (kend), the face's light. */
function rockMaterial(ctx: IslandContext, diff: N, nor: N, handed: number, tex?: CliffTextures, shapeN?: ShapeN | null): MeshStandardNodeMaterial {
  const debug = ctx.query.get('kitdebug');
  const material = new MeshStandardNodeMaterial();
  material.name = 'australia cliff kit';
  const L2 = look2Of(ctx);
  const T: N = texture(diff, uv());
  const NM: N = texture(nor, uv());
  const Ng: N = normalize(normalWorldGeometry);
  let nW: N = Ng;
  const dCam: N = positionWorld.sub(cameraPosition).length();
  // (r7 look 3) the share of his stone up close (LOOK2): 1 within its near[0] metres, 0 past near[1]
  const nearF: N = L2 ? float(1).sub(smoothstep(L2.near[0], L2.near[1], dCam)) : float(0);
  if (ctx.query.get('kitnor') !== '0') {
    // the scan's normal map (OpenGL's: green up the image; the engine's bitmaps come up the image, so the uv's v runs
    // up it too and green is taken as it is), on a frame from the screen derivatives (no tangents; mirrored pieces come
    // right by themselves)
    const nk: N = L2 ? mix(float(1), float(L2.nmap), nearF) : float(1);
    const nx: N = NM.r.mul(2).sub(1).mul(nk);
    const ny: N = NM.g.mul(2).sub(1).mul(nk);
    const nz: N = sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0));
    const p: N = positionWorld;
    const dp1: N = dFdx(p);
    const dp2: N = dFdy(p);
    const duv1: N = dFdx(uv());
    const duv2: N = dFdy(uv());
    const dp2perp: N = cross(dp2, Ng);
    const dp1perp: N = cross(Ng, dp1);
    const Tg: N = dp2perp.mul(duv1.x).add(dp1perp.mul(duv2.x));
    const Bg: N = dp2perp.mul(duv1.y).add(dp1perp.mul(duv2.y));
    const inv: N = inverseSqrt(max(max(dot(Tg, Tg), dot(Bg, Bg)), 1e-20));
    nW = normalize(Tg.mul(inv).mul(nx).add(Bg.mul(inv).mul(ny)).add(Ng.mul(nz))).toVar();
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  }
  const kcol: N = attribute('kcol', 'vec3');
  const klit: N = attribute('klit', 'vec4');
  const ksea: N = attribute('ksea', 'vec4');
  // (r3) the ends: where the rock goes under the face its look eases to the painted face's beside it: the scan's tone
  // and occlusion fade out, its normal turns to the wall's, its colour comes to the face's (FACE_TINT); (r7) how much
  // is kept comes per vertex from the laying (kend), every run's ends alike
  // (r7 look 4) `?kitface=1` gives the whole rock the face's look (FACE_TINT's lab: fitted against `?rock=old`)
  const toFace: N = ctx.query.get('kitface') === '1' ? float(1) : float(1).sub(attribute('kend', 'float'));
  const sq = (ctx.query.get('kitsoft') ?? '').split(':').map((v) => (v === '' ? NaN : Number(v)));
  const S0 = ctx.query.get('kitlook') === '0' ? SOFT_BEFORE : SOFT;
  const soft = { env: sq[0] ?? S0.env, near: sq[1] ?? S0.near, far: sq[2] ?? S0.far, crev: sq[3] ?? S0.crev, ao: sq[4] ?? S0.ao, lift: sq[5] ?? S0.lift };
  for (const k of Object.keys(soft) as (keyof typeof soft)[]) if (!Number.isFinite(soft[k])) soft[k] = S0[k];
  const ao: N = mix(NM.b.mul(soft.ao).add(1 - soft.ao), float(1), toFace);
  let detail: N = mix(float(soft.near), float(soft.far), smoothstep(DIST[0], DIST[1], dCam));
  if (L2) detail = mix(detail, float(L2.detail), nearF);
  const dT: N = T.rgb.mul(2).sub(1);
  const crev: N = L2 ? mix(float(soft.crev), float(L2.crev), nearF) : float(soft.crev);
  const dTone: N = soft.crev === 1 && !L2 ? dT : max(dT, dT.mul(crev));
  // (the cliff lane, November 19; ?wallmap=1) his stone's colour where the map holds (wall_map.py), read per pixel at
  // the wall's (s, y), in place of the laying's colour (its band table, FIT gains and his marks' veils, per vertex):
  // the scan's tone, the near look and the light on top as before. The lookout cut has one wall, A: ksea.w is its s
  let wallK: N = null;
  let base: N = kcol;
  if (tex?.wallmap) {
    const at = wallMapAt(tex.wallmap, ksea.w, positionWorld.y);
    wallK = at.mask;
    base = mix(kcol, at.col, wallK);
  }
  let albedo: N = base.mul(dTone.mul(detail.mul(float(1).sub(toFace))).add(1));
  if (soft.lift > 0) {
    // (r7 look) his dark stain lifted up close, first off the rock's raised and paler parts, so what is left of it lies
    // in the scan's recesses and darker beds (a seep's darkening following the stone) and not as a smear
    const kst: N = attribute('kst', 'float');
    const near: N = float(1).sub(smoothstep(STAIN_NEAR[0], STAIN_NEAR[1], dCam));
    const raised: N = smoothstep(-0.35, 0.25, dot(dT, vec3(0.2126, 0.7152, 0.0722)));
    let lift: N = near.mul(soft.lift).mul(mix(float(0.55), float(1), raised));
    if (L2) lift = mix(lift, mix(float(L2.liftLow), float(1), raised).mul(L2.lift), nearF);
    lift = lift.mul(float(1).sub(toFace));
    if (wallK) lift = lift.mul(float(1).sub(wallK));
    albedo = albedo.mul(mix(float(1), kst, lift));
  }
  if (tex && ctx.query.get('kitgrain') !== '0') {
    // (r2) the near grain on the face's (s, y): the beds set's tone about its own mean (its own 8 px mip), and its
    // normal on the frame along the wall and up
    const mm: N = vec2(ksea.w, positionWorld.y).div(GRAIN.size).add(vec2(0.13, 0.37));
    const sharp: N = texture(tex.bedDiff, mm).rgb;
    const low = Math.max(0, Math.log2(((tex.bedDiff.image as { width?: number } | null)?.width ?? 2048) / 8));
    const blur: N = texture(tex.bedDiff, mm).level(float(low)).rgb;
    const LUMA: N = vec3(0.2126, 0.7152, 0.0722);
    const gTone: N = L2 ? mix(float(GRAIN.tone), float(L2.grain), nearF) : float(GRAIN.tone);
    const g: N = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012))).clamp(0.35, 2.2).pow(gTone);
    albedo = albedo.mul(g);
    const b: N = texture(tex.bedNor, mm).rg.mul(2).sub(1).mul(L2 ? mix(float(GRAIN.bump), float(L2.bump), nearF) : GRAIN.bump);
    const along: N = vec3(ksea.y.negate(), 0, ksea.x).mul(-handed);
    nW = normalize(nW.add(along.mul(b.x)).add(vec3(0, 1, 0).mul(b.y))).toVar();
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  }
  if (L2 && tex) {
    // (r7 look 3) the face's fine beds up close (material.ts's, on the rock's height and station): each bed its own
    // tone, two sets of different thickness over each other, and a few thin partings, soft; faded by their footprint
    const sA: N = ksea.w;
    const yb: N = positionWorld.y.add(sA.mul(0.043).sin().mul(0.35)).add(sA.mul(0.137).add(1.7).sin().mul(0.12));
    const v1: N = yb.div(1.07).add(4096);
    const v2: N = yb.div(0.61).add(4096.3);
    const n1: N = texture(tex.noise, vec2(v1.floor().mul(0.137), sA.div(310)));
    const n2: N = texture(tex.noise, vec2(v2.floor().mul(0.211), sA.div(190)));
    const fw1: N = float(1).sub(smoothstep(0.25, 0.5, fwidth(v1)));
    const fw2: N = float(1).sub(smoothstep(0.25, 0.5, fwidth(v2)));
    const t1: N = n1.b.sub(0.5).mul(L2.bed).mul(fw1).add(1);
    const t2: N = n2.g.sub(0.5).mul(L2.bed2).mul(fw2).add(1);
    // a parting at a bed's base where the bed's own noise says so (a few, coming and going along the wall)
    const fr: N = v1.fract();
    // (the parting's own noise read at the nearest bed base, so both its sides agree)
    const n3: N = texture(tex.noise, vec2(v1.add(0.5).floor().mul(0.173).add(0.5), sA.div(L2.partRun)));
    const halfW: N = n3.g.mul(L2.partW[1]).add(L2.partW[0]);
    const dl: N = fr.sub(0.5).abs().sub(0.5).abs();
    const line: N = float(1).sub(smoothstep(halfW.mul(0.4), halfW.add(0.03), dl)).mul(smoothstep(0.42, 0.6, n3.r)).mul(smoothstep(0.25, 0.5, n3.b));
    const tc: N = t1.mul(t2).sub(1);
    const beds: N = vec3(tc, tc.mul(1.1), tc.mul(1.35)).add(1).mul(mix(vec3(1), vec3(0.68, 0.62, 0.58), line.mul(fw1).mul(L2.part)));
    const keepK: N = nearF.mul(float(1).sub(toFace));
    albedo = albedo.mul(mix(vec3(1), beds, keepK)).mul(mix(vec3(1), vec3(...(L2.warm as [number, number, number])), keepK));
  }
  // (?wallshape=1; cliff/shape.ts) over the reshaped stretch the ends and the shade turn to the reshaped sheet's own
  // normal (its form at 2 to 3 m), not the horizontal one
  // (the default's graph is today's to the node: without the switch nWall is not made)
  const nWall = shapeN ? (shapeNormalAt(shapeN, vec3(ksea.x, 0, ksea.y), ksea.w, positionWorld.y) as ReturnType<typeof vec3>) : null;
  nW = normalize(mix(nW, nWall ?? vec3(ksea.x, 0, ksea.y), L2 ? max(toFace, nearF.mul(L2.flat)) : toFace)).toVar();
  material.normalNode = normalize(cameraViewMatrix.mul(vec4(nW, 0)).xyz);
  // (r7 look) the sky's light by the wall's outward normal on walls in their own shade (the sun behind them); the
  // relief's light and shade stays the beach's bounce and the sky's occlusion by direction, both by nW (below)
  const sunDirE = uniform(new Vector3(0, 1, 0));
  ctx.onFrame(() => (sunDirE.value as Vector3).copy(ctx.sunDirection as Vector3).normalize());
  (sunDirE.value as Vector3).copy(ctx.sunDirection as Vector3).normalize();
  if (soft.env > 0) {
    const nOut: N = vec3(ksea.x, 0, ksea.y);
    const shaded: N = float(1).sub(smoothstep(-0.05, 0.2, dot(nOut, sunDirE)));
    const nEnv: N = normalize(nW.add((nWall ?? nOut).sub(nW).mul(shaded.mul(soft.env))));
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(nEnv, 0)).xyz);
  }
  const tq = (ctx.query.get('kittint') ?? '').split(':').map(Number);
  const tint = tq.length === 3 && tq.every(Number.isFinite) ? tq : ctx.query.get('kitlook4') === '0' ? FACE_TINT_BEFORE : FACE_TINT;
  albedo = albedo.mul(mix(vec3(1), vec3(...(tint as [number, number, number])), wallK ? toFace.mul(float(1).sub(wallK)) : toFace)).toVar();
  material.colorNode = albedo;
  material.roughnessNode = float(0.95);
  const sunDir = uniform(new Vector3(0, 1, 0));
  const placeSun = (): void => {
    (sunDir.value as Vector3).copy(ctx.sunDirection as Vector3).normalize();
  };
  placeSun();
  ctx.onFrame(placeSun);
  const ns: N = dot(nW, sunDir);
  const skyDir: N = float(SKY_DIR[0]).add(nW.y.mul(float(SKY_DIR[1]).add(nW.y.mul(SKY_DIR[2])))).add(ns.mul(float(SKY_DIR[3]).add(ns.mul(SKY_DIR[4]))));
  material.aoNode = clamp(pow(klit.w, 1.6), 0.3, 1).mul(SKY).mul(skyDir).mul(ao);
  const back: N = stripBounce(ctx, { normal: nW, seaward: vec2(ksea.x, ksea.y), height: klit.x, near: klit.y, far: klit.z, ground: SAND, sea: SEA });
  material.emissiveNode = albedo.mul(back).mul(BOUNCE).mul(pow(ksea.z, 1.3)).mul(ao);
  if (debug === 'pieces' || debug === 'scan' || debug === 'ends' || debug === 'level') material.colorNode = kcol;
  if (debug === 'units') {
    material.colorNode = vec3(0);
    material.aoNode = float(0);
    material.emissiveNode = kcol;
  }
  if (debug === 'tex') {
    material.colorNode = vec3(0);
    material.aoNode = float(0);
    material.emissiveNode = T.rgb;
  }
  return material;
}
