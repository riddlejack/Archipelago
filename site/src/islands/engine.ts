// mountIsland: one island on the page's one renderer. The manual is the head of types.ts.
import { Color, Group, Mesh, Plane, SRGBColorSpace, Scene, Vector3, type Material, type Object3D } from 'three/webgpu';
import { CameraRig, ORBIT_PRESETS, parseEye, resolveCollider, type Bounds, type EyePose, type RigCollider, type Vantage } from './camera';
import { fileHeight, fileHeightTexture, makePatches, type Patches } from './cdlod';
import { FLOOR_AA, FLOOR_TIER, IslandGovernor, type DeviceInputs, type StartTier } from './governor';
/** The lowest tier that moves (governor.ts, THE FLOOR), for a page that mounts with `startTier`. */
export { FLOOR_TIER } from './governor';
import { groundTextureUrls, makeGround, type Ground } from './ground';
import { loadHeightfield, type Heightfield } from './heightfield';
import { preloadFirst } from './preload';
import { makeLight } from './light';
import { ANTIALIASES, VOID_CENTRE, VOID_CORNER, acquireRenderer, beforeToneMapping, contextsMade, makeFrame, setTone, type Antialias } from './renderer';
import { ORDER, PLINTH_FLOOR_SRGB, SHADOW_LAYER, buildSlab, clayMaterial, groundGeometry } from './slab';
import { bearingToWorld, sunPosition } from './sun';
import type { ArrivalPhoto, ArrivalShown, BenchOptions, BenchResult, DescentFrom, DetailWindow, GroundSpec, IslandContext, IslandDef, IslandHandle, IslandInfo, IslandSky, IslandView, MountOptions, PickEvent, TslNode } from './types';
import { float, sin, smoothstep, texture, uniform, vec4 } from 'three/tsl';
import { WATER_DT, mountWater, type Water, type WaterChecks } from './water';
import { makeSky, prefetchSkyMap, type Horizon, type SkyMapMeta, type WorldSky } from './sky';
import { forgetTextures, prefetchTextures } from './textures';
import { takeWarms } from './warm-pipelines';
import { maxDetail } from './detail';
import { WIDTHS as SHOT_WIDTHS, shotIndex } from './shot-width';
import { addPhotographer } from './touches/photographer';

/** What the light is given as the moving casters while `ctx.shadows.dynamic` redraws every map whole. */
const NO_MOVERS: readonly Object3D[] = [];

interface IslandWindow {
  ready: Promise<void>;
  /** The island this object's mount made, or the island mounted on the page while that mount has not finished (a
   *  second mountIsland call replaces window.__island before its island exists; the one drawing stays readable). */
  handle: IslandHandle | null;
  /** Which mountIsland call on this page made this object (1 for the first). */
  readonly n: number;
  info: () => IslandInfo | null;
  setView: IslandHandle['setView'];
  setCamera: IslandHandle['setCamera'];
  pause: () => void;
  resume: () => void;
  bench: (n?: number, o?: BenchOptions) => Promise<BenchResult>;
  /** Dispose and mount the same island again on the same host (the leak check). */
  remount: () => Promise<IslandInfo>;
  /** The sea's checks (water/index.ts), or null for an island without one. */
  water: WaterChecks | null;
  /** The lab's door: play the descent, hold two seconds, ascend. Resolves when the window is covered. */
  descend: () => Promise<void>;
  ascend: () => Promise<void>;
  /** Hold the camera and the cover at progress p of the descent (ascend() lets go); `photo` as descend's. */
  descentAt: (p: number, photo?: ArrivalPhoto) => void;
  /** The eye (camera.ts, the free eye): world metres and degrees, its line, whether the spawn's turn runs (`orbit`)
   *  and has ended for good, a posed vantage, a flight, the lock, the keys' speed and velocity, the near and far. */
  pose: () => ReturnType<CameraRig['state']> | null;
  /** Put the eye at a line (as C copies it) or at numbers, at once; the spawn's turn ends. False for a bad line. */
  setPose: (p: string | Partial<EyePose>) => boolean;
  /** The last line C copied on this page, or null. */
  readonly copied: string | null;
}

let mounted: IslandHandle | null = null;
/** mountIsland calls on this page (window.__island.n) */
let mountCalls = 0;
/** The last view line C copied on this page (window.__island.copied). */
let lastCopied: string | null = null;
/** How long "View copied" stays, ms. */
const COPIED_MS = 1500;
/** Pipelines the last mount made: compiling the scene, again for what its holds added, and in its first frame. */
let lastCompile = { scene: 0, held: 0, first: 0 };
/** A phase of the mount on the performance timeline (island:<name>), for the load check (tools/page-checks/load.mjs). */
/** How long the reveal waits for what an island holds it for (ctx.hold), counted from the end of the scene's own
 *  compile (settleHolds): that compile takes the page's thread for seconds on a slow machine (8-13 s with the CPU 4x
 *  slower, where the holds' own work waits behind it), and is no time a hold could have used. ?holdlimit=wall: from
 *  the end of the build, as before. */
const HOLD_LIMIT_MS = 8000;
/** MAX DETAIL (detail.ts): the ground's patches' [edge px, error px, quads a patch] (cdlod.ts TUNE: 24, 1, 16). */
/** Seconds the sky's haze takes to follow the view's distance (to 1/e): where the point looked at jumps, the haze
 *  moves over a few frames instead of in one. */
const HAZE_EASE = 0.3;
const MAX_LOD = [12, 0.5, 16];
/** MAX DETAIL: the slab's shadow map's side, texels (tier 0's 4096). */
const MAX_SHADOW = 8192;
/** The longest the reveal's shader building may have taken (ms, this thread) for the antialias step to be offered. */
const AA_STEP_BUILD_MS = 400;
/** The most columns a cut face takes along one side where the island draws its own ground (`slab.faceStep`). */
const FACE_COLUMNS_MAX = 16384;
const mark = (name: string): void => {
  try {
    performance.mark(`island:${name}`);
  } catch {
    /* no timeline */
  }
};
/** The mounted island's sea, for window.__island.water. */
let sea: Water | null = null;
/** The mounted island's descent held at a progress, for window.__island.descentAt. */
let holdDescent: ((p: number, photo?: ArrivalPhoto) => void) | null = null;

/**
 * Intervals between animation frames while nothing is drawn yet: the display's own period, before the first
 * heavy frame can hide it (a page that cannot hold 120 Hz from its first frame would otherwise pass for a
 * 60 Hz one and never be locked to a clean half).
 */
function probeDisplay(): { stop: () => number[]; enough: () => Promise<void> } {
  const got: number[] = [];
  const began = performance.now();
  let last = 0;
  let id = 0;
  let told: (() => void) | null = null;
  const step = (now: number): void => {
    if (last) got.push(now - last);
    last = now;
    if (told && (got.length >= 8 || performance.now() - began > 250)) told();
    if (got.length < 90) id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return {
    stop: () => {
      cancelAnimationFrame(id);
      return got;
    },
    /** Eight intervals, or a quarter of a second, whichever comes first (at once on a hidden page). */
    enough: () =>
      new Promise<void>((res) => {
        if (got.length >= 8 || document.visibilityState === 'hidden') res();
        else {
          told = res;
          setTimeout(res, 300);
        }
      }),
  };
}

/** What the governor's start rule reads (governor.ts, THE START): the adapter's string (WebGL's renderer, unmasked
 *  where allowed, on the context the renderer already has; WebGPU's adapter info, which Chrome gives as vendor and
 *  architecture only), the drawing buffer's pixels at tier 0, cores and memory. ?adapter=<string> (lab) in place. */
function deviceInputs(renderer: unknown, canvas: HTMLCanvasElement, backend: 'webgpu' | 'webgl2', asked: string | null): DeviceInputs {
  let adapter = '';
  let fallback = false;
  try {
    if (backend === 'webgl2') {
      const gl = canvas.getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      if (gl) adapter = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } else {
      type Info = { vendor?: string; architecture?: string; device?: string; description?: string; isFallbackAdapter?: boolean };
      const i = (renderer as unknown as { backend?: { device?: { adapterInfo?: Info } } }).backend?.device?.adapterInfo;
      if (i) {
        adapter = [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ');
        fallback = i.isFallbackAdapter === true;
      }
      // Chrome names a WebGPU adapter by vendor and architecture only ('apple metal-3', 'amd rdna-3', 'nvidia
      // pascal'), which the rule cannot class (every Mac read as unknown, an AMD APU and an MX as strong; the devices
      // audit, October 28): WebGL's renderer string from a throwaway context names the part. Only where it names the
      // same vendor, so a hybrid laptop's integrated part is not read for its discrete one.
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        const ext = probe?.getExtension('WEBGL_debug_renderer_info');
        const gl = probe ? String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER)) : '';
        (probe?.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
        if (gl && i?.vendor && gl.toLowerCase().includes(i.vendor.toLowerCase())) adapter += ` ${gl}`;
      } catch {
        // the WebGPU string alone
      }
    }
  } catch {
    // no string: the rule reads an unknown part (tier 0)
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    adapter: asked ?? adapter,
    backend,
    pixels: Math.round(Math.max(1, window.innerWidth) * dpr) * Math.round(Math.max(1, window.innerHeight) * dpr),
    cores: nav.hardwareConcurrency || null,
    memory: nav.deviceMemory ?? null,
    fallback: asked === null && fallback,
    touch: (navigator.maxTouchPoints || 0) > 1,
  };
}

export async function mountIsland(host: HTMLElement, def: IslandDef, opts: MountOptions = {}): Promise<IslandHandle> {
  if (mounted) throw new Error(`island: ${mounted.ctx.def.id} is mounted; dispose it before mounting ${def.id}`);
  const search = opts.search ?? location.search;
  const q = new URLSearchParams(search);
  const w = window as unknown as { __island?: IslandWindow };

  let readyDone!: () => void;
  let readyFail!: (e: unknown) => void;
  const ready = new Promise<void>((res, rej) => {
    readyDone = res;
    readyFail = rej;
  });
  ready.catch(() => undefined);
  let handle: IslandHandle | null = null;
  /** this mount's island, or the one on the page until it exists */
  const live = (): IslandHandle | null => handle ?? mounted;
  const need = (): IslandHandle => {
    const h = live();
    if (!h) throw new Error('island: not ready');
    return h;
  };
  w.__island = {
    ready,
    n: ++mountCalls,
    get handle() {
      return live();
    },
    info: () => live()?.info() ?? null,
    setView: (v) => need().setView(v),
    setCamera: (c) => need().setCamera(c),
    pause: () => need().pause(),
    resume: () => need().resume(),
    bench: (n, o) => need().bench(n, o),
    remount: async () => {
      await need().dispose();
      return (await mountIsland(host, def, opts)).info();
    },
    get water() {
      return sea?.checks ?? null;
    },
    descend: async () => {
      const h = need();
      await h.descend?.();
      setTimeout(() => void h.ascend?.(), 2000);
    },
    ascend: async () => need().ascend?.(),
    descentAt: (p, photo) => {
      need();
      holdDescent?.(p, photo);
    },
    pose: () => live()?.ctx.rig.state() ?? null,
    setPose: (p) => need().setPose(p),
    get copied() {
      return lastCopied;
    },
  };

  try {
    handle = await mount(host, def, q, search, opts.startTier ?? null);
    mounted = handle;
    readyDone();
    return handle;
  } catch (e) {
    readyFail(e);
    throw e;
  }
}

async function mount(host: HTMLElement, def: IslandDef, q: URLSearchParams, search: string, startTier: StartTier | null): Promise<IslandHandle> {
  mark('mount');
  // the files the first frame would otherwise ask for late, in a chain, asked for now (preload.ts)
  preloadFirst(def.id, q, 'mount');
  const probe = probeDisplay();
  const governor = new IslandGovernor(search);
  // what the build has put on the page and the window so far, taken off again if it fails
  const undo: (() => void)[] = [];
  try {
    return await build(host, def, q, probe, governor, startTier, undo);
  } catch (e) {
    probe.stop();
    governor.dispose();
    for (const fn of undo.reverse()) {
      try {
        fn();
      } catch {
        /* the rest still goes */
      }
    }
    throw e;
  }
}

async function build(
  host: HTMLElement,
  def: IslandDef,
  q: URLSearchParams,
  probe: ReturnType<typeof probeDisplay>,
  governor: IslandGovernor,
  startTier: StartTier | null,
  undo: (() => void)[],
): Promise<IslandHandle> {
  // MAX DETAIL (detail.ts): offline captures only; each limit lifted says so where it is read
  const detailMax = maxDetail(q);
  const lifted: string[] = [];
  const pendings = new Set<() => number>();
  const kept = new Map<string, { get: () => unknown; set: (v: unknown) => void }>();
  /** device px a CSS px, at most: a visitor's canvas stops at 2; max detail's at 4 (a capture may supersample) */
  const dprCap = detailMax ? 4 : 2;
  if (detailMax) lifted.push(`shadows: the slab's map ${MAX_SHADOW} texels a side (tier 0's 4096); every map whole before the first frame`);

  // ---- the slab's numbers, from the heights' header or the island's own extent
  const meta = def.heights?.meta;
  const datum = def.datum ?? meta?.sea_level_m ?? 0;
  const size = meta ? meta.size_m : def.extent?.size;
  if (!size) throw new Error(`island ${def.id}: neither heights nor extent`);
  const width = size[0];
  const depth = size[1];
  const minY = (meta ? meta.min_m : def.extent!.min) - datum;
  const maxY = (meta ? meta.max_m : def.extent!.max) - datum;
  const baseY = -(def.slab?.baseDepth ?? width * 0.08);
  if (baseY >= minY) throw new Error(`island ${def.id}: the base (${baseY} m) is above the lowest ground (${minY} m)`);
  const plinth =
    def.slab?.plinth === false
      ? null
      : { margin: def.slab?.plinth?.margin ?? width * 0.022, thickness: def.slab?.plinth?.thickness ?? width * 0.012 };
  const box = {
    hw: width / 2 + (plinth?.margin ?? 0),
    hd: depth / 2 + (plinth?.margin ?? 0),
    y0: baseY - (plinth?.thickness ?? 0),
    y1: maxY,
  };

  // ---- the camera
  const preset = ORBIT_PRESETS[q.get('orbit') ?? ''];
  const cam = def.camera ?? {};
  const cssSize = (): [number, number] => [Math.max(1, window.innerWidth), Math.max(1, window.innerHeight)];
  let [cssW, cssH] = cssSize();
  const near = cam.near ?? Math.max(0.25, width * 2.5e-4);
  // lab: ?closest=<metres> lets the camera come that close anywhere (for checking the ground at close range)
  const closest = Number(q.get('closest'));
  const labClosest = Number.isFinite(closest) && closest > 0 ? closest : null;
  // the start view: ?eye=<a copied line> (spaces as _ or URL-encoded) when it names this island or none, else the
  // def's camera.start line, else the old orbit's opening pose (camera.ts)
  const eyeAsked = parseEye(q.get('eye'));
  const start = eyeAsked && (eyeAsked.island === null || eyeAsked.island === def.id) ? q.get('eye') : (cam.start ?? null);
  const turnAsked = Number(q.get('turn'));
  const rig = new CameraRig(
    {
      id: def.id,
      start,
      turn: Number.isFinite(turnAsked) && turnAsked > 0 ? turnAsked : undefined,
      look: q.get('look') === 'mouse' ? 'mouse' : 'scene',
      fov: cam.fov ?? 32,
      azimuth: cam.azimuth ?? 0,
      elevation: preset?.elevation ?? cam.elevation ?? 30,
      distance: cam.distance ?? null,
      zoom: cam.zoom ?? 1,
      minElevation: cam.minElevation ?? 12,
      maxElevation: cam.maxElevation ?? 90,
      minDistance: labClosest ?? cam.minDistance ?? null,
      maxDistance: cam.maxDistance ?? null,
      driftPeriod: preset?.driftPeriod ?? cam.driftPeriod ?? 150,
      target: cam.target ?? [0, (baseY + maxY) / 2, 0],
      box,
      area: { hw: width / 2, hd: depth / 2 },
      near,
      clearance: cam.clearance ?? null,
      limits: labClosest !== null ? (x, z) => ({ ...(cam.limits?.(x, z) ?? {}), minDistance: labClosest }) : cam.limits,
      close: cam.close,
      horizon: cam.horizon,
      lens: cam.lens,
    },
    cssW / cssH,
  );
  const camera = rig.camera;
  const reach = Math.hypot(box.hw, box.hd, box.y1 - box.y0);
  const farFor = (): number => cam.far ?? rig.maxDistance + reach * 1.5;
  // the far plane follows the eye past this floor (camera.ts)
  rig.farFloor = farFor();

  // ---- the sky dome and the air (sky.ts): the island's `sky`, or the lab's ?sky=<name> on an island without one
  // (its map from /_islands/_sky/<name>.png, the air its JSON suggests); ?horizon=true|lowered either way
  const labSky = !def.sky && /^[a-z-]+$/.test(q.get('sky') ?? '') ? (q.get('sky') as string) : null;
  const night = def.sky === 'night';
  let skySpec: IslandSky | null = null;
  let mapUrl: string | null = null;
  if (def.sky === 'night') {
    const z = new Color(def.night?.zenith ?? 0x05070a);
    const h = new Color(def.night?.horizon ?? 0x0c1016);
    skySpec = { stops: [{ bearing: 0, zenith: z, horizon: h, below: h, nadir: h.clone().multiplyScalar(0.6) }], sunGlow: 0 };
  } else if (def.sky) {
    skySpec = def.sky;
    mapUrl = def.sky.map ?? null;
  } else if (labSky) {
    skySpec = {};
    mapUrl = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_sky/${labSky}.png`;
  }
  // Everything the engine fetches is asked for now, together (the load's critical path, core-log round three):
  // the sky map's numbers, and the ground's maps (decoded off the main thread, textures.ts) when the island's
  // surface is a plain spec.
  const skyMeta: Promise<SkyMapMeta> =
    skySpec && mapUrl
      ? fetch(mapUrl.replace(/\.png$/, '.json'))
          .then((r) => (r.ok ? r.json() : {}))
          .catch(() => ({}))
      : Promise.resolve({});
  if (skySpec && mapUrl) prefetchSkyMap(mapUrl);
  if (def.surface && typeof def.surface !== 'function' && q.get('ground') !== 'clay') prefetchTextures(groundTextureUrls(def.surface));

  // ---- the renderer (the page's one), the heights
  const [shared, heightfield] = await Promise.all([
    acquireRenderer({ webgl: q.has('webgl'), depth: def.depth ?? 'auto', farOverNear: camera.far / camera.near}).then((r) => (mark('renderer'), r)),
    (def.heights ? loadHeightfield(def.heights.bin, def.heights.meta, datum) : Promise.resolve<Heightfield | null>(null)).then((h) => (mark('heights'), preloadFirst(def.id, q, 'heights'), h)),
  ]);
  const { renderer, canvas, backend } = shared;

  // ---- the antialias asked (the frame is made below) and the governor's first tier (governor.ts, THE START), before
  // the island is built, so what an island reads of ctx.governor.tier at its build is the tier it starts at.
  // The island's antialias (`def.antialias`, default MSAA), ?aa= over it. The governor's antialias step gives MSAA up
  // for `def.antialiasStep` at full pixels before any pixel is given up, where the island asks for it and nothing
  // holds the antialias; the floor's (THE FLOOR) for `def.antialiasStep` or FLOOR_AA on any MSAA island ?aa= leaves.
  const aaAsked = q.get('aa') as Antialias | null;
  const aaHeld = aaAsked !== null && ANTIALIASES.includes(aaAsked);
  // MAX DETAIL (detail.ts): SMAA, a post pass, in place of 4x MSAA, whose memoryless attachments on Apple's GPUs cannot
  // hold a pass of max detail's geometry (Sand to sea's 36.5 M triangles lost the device: "Too much geometry to support
  // memoryless render pass attachments"); a capture supersamples besides (flight-capture.mjs --ss)
  const ownAA: Antialias = def.antialias ?? 'msaa';
  const islandAA: Antialias = aaHeld ? (aaAsked as Antialias) : detailMax && ownAA === 'msaa' ? 'smaa' : ownAA;
  if (detailMax && !aaHeld && ownAA === 'msaa') lifted.push('antialias: SMAA in place of 4x MSAA (whose attachments cannot hold max detail\'s geometry on Apple GPUs); the capture supersamples');
  const aaStep: Antialias | null = def.antialiasStep ?? null;
  governor.aaStep = islandAA === 'msaa' && !aaHeld && aaStep !== null;
  governor.aaFloor = islandAA === 'msaa' && !aaHeld;
  governor.setStart(deviceInputs(renderer, canvas, backend, q.get('adapter')), startTier, q.get('starttier'), governor.aaFloor);
  /** The GPU's ms a drawn frame for the governor's report (?diag, ?gputime; WebGPU): from the frame's submission to
   *  the queue's completion (onSubmittedWorkDone), at most one in flight. Not three's timestamp queries: on this Mac
   *  (Metal) their passes overlap, and a frame the bench times at 8 ms summed to 170 to 310 ms (October 12). It is
   *  the frame's GPU time where the GPU keeps up, and its time plus the queue's wait where it does not. Under the
   *  governor's sixty policy it is read on every WebGPU frame: the ladder steps up on it (?gputime=off for none). */
  const gpuWanted = q.get('gputime') !== 'off' && (q.has('diag') || q.has('gputime') || governor.policy === 'sixty');
  const gpuQueue = backend === 'webgpu' && gpuWanted ? (renderer.backend as unknown as { device?: { queue?: { onSubmittedWorkDone(): Promise<void> } } }).device?.queue ?? null : null;
  const gpuTimer = gpuQueue !== null;
  let gpuReading = false;
  const readGpu = (): void => {
    if (gpuReading || !gpuQueue) return;
    gpuReading = true;
    const t0 = performance.now();
    gpuQueue.onSubmittedWorkDone().then(
      () => {
        gpuReading = false;
        governor.gpu(performance.now() - t0);
      },
      () => (gpuReading = false),
    );
  };
  // ?exposure=<e>: the lab's override (the exposure check prints the one that matches his photograph)
  const exposure = Number(q.get('exposure')) || (def.light?.exposure ?? 1);
  renderer.toneMappingExposure = exposure;
  setTone(renderer, def.light?.tone ?? 'aces');

  // ---- the scene
  const scene = new Scene();
  scene.name = `island ${def.id}`;
  const world = new Group();
  world.name = 'world';
  scene.add(world);
  const light = makeLight({ ...box, y1: maxY + (def.slab?.headroom ?? 0) }, {
    sunColor: def.sun?.color ?? 0xfff3e0,
    sunIntensity: def.sun?.intensity ?? 3.6,
    sky: def.light?.fill?.sky ?? 0xbdd3f2,
    ground: def.light?.fill?.ground ?? 0x6b6258,
    fill: def.light?.fill?.intensity ?? (def.light?.sky ? 0 : 1.25),
    environment: def.light?.sky ?? null,
    near: def.light?.near,
  });
  scene.add(light.sun, light.sun.target, light.fill);
  if (def.sun) {
    const place = meta?.centre ?? (def.extent?.lat !== undefined && def.extent.lon !== undefined ? { lat: def.extent.lat, lon: def.extent.lon } : null);
    if (!place) throw new Error(`island ${def.id}: sun.utc needs the heights' centre (or extent.lat and extent.lon)`);
    const s = sunPosition(def.sun.utc, place.lat, place.lon);
    light.direction.fromArray(bearingToWorld(s.azimuth, s.altitude, meta?.up_bearing_deg ?? def.extent?.upBearingDeg ?? 0));
  } else {
    light.direction.set(-0.35, 0.8, 0.45).normalize();
  }

  // ---- the sky dome and the air (sky.ts), continued: its map's numbers were asked for with the renderer
  let sky: WorldSky | null = null;
  if (skySpec) {
    const meta: SkyMapMeta = await skyMeta;
    const asked = q.get('horizon');
    const horizon: Horizon = asked === 'true' || asked === 'lowered' ? asked : (skySpec.horizon ?? 'true');
    try {
      sky = await makeSky(
        {
          sky: skySpec,
          air: def.air ?? { visibility: (labSky && meta.visibility_m) || 30000 },
          meta,
          horizon,
          upBearing: def.heights?.meta?.up_bearing_deg ?? def.extent?.upBearingDeg ?? 0,
          exposure,
          night,
          camera,
          wind: def.water?.wind ?? def.water?.look?.wind ?? null,
          bounce:
            def.light?.sky?.ground !== undefined
              ? (() => {
                  const g = new Color(def.light.sky.ground).multiplyScalar(def.light.sky.intensity ?? 1);
                  return [g.r, g.g, g.b] as [number, number, number];
                })()
              : null,
        },
        mapUrl,
        light.direction,
      );
    } catch (e) {
      if (!labSky) throw e;
      console.warn(`island ${def.id}: ?sky=${labSky}: ${(e as Error).message}; the void stays`);
    }
  }
  mark('sky');
  /** The sun's colour and strength from the air, when the island gives neither and its sun is the record's. */
  const physicalSun = !!sky && !night && def.sun?.color === undefined && def.sun?.intensity === undefined;
  if (sky && !night) {
    if (physicalSun) {
      const s = sky.sunLight((Math.asin(Math.min(1, light.direction.y)) * 180) / Math.PI);
      light.sun.color.setRGB(s.colour[0], s.colour[1], s.colour[2]);
      light.sun.intensity = s.intensity;
    }
    if (def.light?.fill?.intensity === undefined) light.fill.intensity = 0;
  }

  const frameHooks = new Set<(dt: number, t: number) => void>();
  const disposeHooks: (() => void)[] = [];
  /** What the island holds the reveal for (ctx.hold): parts it loads after its build returns. */
  const holds: Promise<unknown>[] = [];
  let revealed = false;
  /** how far the descent has come (ctx.descent) */
  let descentP = 0;
  let dirty = true; // a frame is owed whatever the tier (first frame, resize, setView, a hand, an island's request)
  const shown = (rgb: readonly number[]): Color => new Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, SRGBColorSpace);
  const voidColours = {
    centre: def.void?.centre !== undefined ? new Color(def.void.centre) : shown(VOID_CENTRE),
    corner: def.void?.corner !== undefined ? new Color(def.void.corner) : shown(VOID_CORNER),
  };
  // ROUND TWO (the manual): what the camera reaches, the sky's stubs, the page's band
  const view: IslandView = { metresPerPixel: 1, distance: 1, centre: new Vector3(), azimuth: 0, elevation: 0 };
  const viewHooks = new Set<(v: IslandView) => void>();
  const told = { distance: NaN, centre: new Vector3(), azimuth: NaN, elevation: NaN };
  const look = new Vector3();
  const skyHorizon = uniform(new Color(def.light?.sky?.horizon ?? 0x94a3b5).multiplyScalar(def.light?.sky?.intensity ?? 1));
  const noAir = vec4(0, 0, 0, 1);
  const farDepth = float(1e9);
  /** ctx.view from the camera as placed (a device pixel at the point looked at, through the vertical field of view). */
  const measureView = (): void => {
    view.centre.copy(rig.centre);
    view.distance = Math.max(1e-6, camera.position.distanceTo(view.centre));
    const devicePx = Math.max(1, cssH * Math.min(window.devicePixelRatio || 1, dprCap));
    view.metresPerPixel = (2 * view.distance * Math.tan((camera.fov * Math.PI) / 360)) / devicePx;
    // the orbit's own angles; off the orbit, the line of sight's (degrees)
    const v = rig.view();
    if (!v.free) {
      view.azimuth = v.az;
      view.elevation = v.el;
    } else {
      camera.getWorldDirection(look);
      view.elevation = (Math.asin(Math.max(-1, Math.min(1, -look.y))) * 180) / Math.PI;
      if (Math.hypot(look.x, look.z) > 1e-6) view.azimuth = (Math.atan2(-look.x, -look.z) * 180) / Math.PI;
    }
  };
  measureView();
  const borderHeight = def.borderHeight ?? null;
  const heightAt = (x: number, z: number): number => (heightfield ? heightfield.heightAt(x, z) : borderHeight ? borderHeight(x, z) : 0);
  // the camera keeps clear of the surface over the slab (the manual, CAMERA): the ground, or the sea's still level
  // where the bed lies under it; a pan's centre rides the same surface
  const stillLevel = def.water && q.get('water') !== 'off' ? def.water.level : null;
  rig.ground = stillLevel === null ? heightAt : (x, z) => Math.max(heightAt(x, z), stillLevel);
  /** ctx.groundHeight: the patches' own heights where they draw the ground, else the file's in a texture made on
   *  the first asking (fileHeight: the old mesh's surface, which the one ground mesh draws). */
  let ownHeights: { tex: ReturnType<typeof fileHeightTexture>; at: (p: TslNode) => TslNode } | null = null;
  const groundHeight = (xz: TslNode): TslNode => {
    if (patches) return patches.height(xz);
    if (!ownHeights) {
      const tex = fileHeightTexture(heightfield!);
      ownHeights = { tex, at: fileHeight(texture(tex), heightfield!) };
      disposeHooks.push(() => { ownHeights?.tex.dispose(); ownHeights = null; });
    }
    return ownHeights.at(xz);
  };
  /** ctx.forCompile: what an island shows (or sets) for each compile's unseen frame, and how it takes it back. */
  const compileHooks = new Set<() => void | (() => void)>();
  const ctx: IslandContext = {
    def,
    renderer,
    backend,
    scene,
    world,
    camera,
    rig,
    sun: light.sun,
    sunDirection: light.direction,
    fill: light.fill,
    heightfield,
    heightAt,
    groundHeight: heightfield ? groundHeight : null,
    slab: { width, depth, minY, maxY, baseY },
    cutPlanes: [
      new Plane(new Vector3(0, 0, -1), depth / 2),
      new Plane(new Vector3(-1, 0, 0), width / 2),
      new Plane(new Vector3(0, 0, 1), depth / 2),
      new Plane(new Vector3(1, 0, 0), width / 2),
    ],
    surface: null,
    water: null,
    query: q,
    governor,
    onFrame: (fn) => {
      frameHooks.add(fn);
      return () => frameHooks.delete(fn);
    },
    onDispose: (fn) => {
      disposeHooks.push(fn);
    },
    order: ORDER,
    shadows: { dynamic: false, moving: [], invalidate: light.invalidate, slabOnly: light.slabOnly },
    requestFrame: () => {
      dirty = true;
    },
    detailMax,
    lifted: (note) => {
      if (detailMax && !lifted.includes(note)) lifted.push(note);
    },
    pending: (fn) => {
      pendings.add(fn);
      return () => pendings.delete(fn);
    },
    keepWithClock: (name, get, set) => {
      const k = { get, set };
      kept.set(name, k);
      return () => {
        if (kept.get(name) === k) kept.delete(name);
      };
    },
    forCompile: (fn) => {
      compileHooks.add(fn);
      return () => compileHooks.delete(fn);
    },
    hold: (p) => {
      if (revealed) return;
      // each hold's end on the timeline (island:hold-<n>, in the order they were made), for the load check
      const n = holds.length;
      holds.push(
        Promise.resolve(p)
          .catch((e) => console.warn(`island ${def.id}: a part the reveal waited for failed`, e))
          .finally(() => mark(`hold-${n}`)),
      );
    },
    void: voidColours,
    get exposure() {
      return renderer.toneMappingExposure;
    },
    set exposure(e: number) {
      renderer.toneMappingExposure = e;
    },
    get descent() {
      return descentP;
    },
    view,
    onView: (fn) => {
      if (viewHooks.size === 0) {
        // the first hook is told the view now: the next call is when it has moved from this one
        told.distance = view.distance;
        told.centre.copy(view.centre);
        told.azimuth = view.azimuth;
        told.elevation = view.elevation;
      }
      viewHooks.add(fn);
      fn(view);
      return () => viewHooks.delete(fn);
    },
    sky: sky
      ? { at: sky.at, haze: sky.haze, shown: (d, scale) => sky!.shown(d, scale, renderer.toneMappingExposure) }
      : { at: () => skyHorizon, haze: () => noAir, shown: null },
    sceneDepth: farDepth,
    frame: { top: 0, veil: 0 },
  };

  // ---- the ground, the cut faces, the plinth
  // the sky first: the environment must be in place before the first material is compiled
  light.update(governor.spec.shadow);
  if (sky && !night) sky.environment(scene, renderer);
  else light.environment(scene, renderer);
  if (sky) scene.fogNode = sky.fog;
  // The ground: the island's own (`ground`), or the engine's heightfield drawn as CDLOD patches (cdlod.ts) where the
  // island asks for finer ground (detail windows, relief, or ?ground=patches), or the one mesh (slab.ts,
  // groundGeometry; ?ground=mesh forces it).
  // Lab switches: ?lod=<edge px>,<error px>,<quads a patch> (cdlod.ts, TUNE), ?ground=clay (the patches in step 1's
  // clay, normals from the vertex stage), ?relief=test (sand
  // ripples where the spec has no relief), ?detail=<url without extension> (a detail window: <url>.json holds
  // name, rect, near and the heights' meta; <url>.bin the heights).
  const groundAsked = q.get('ground');
  let spec: GroundSpec | null = def.surface && groundAsked !== 'clay' ? (typeof def.surface === 'function' ? await def.surface(ctx) : def.surface) : null;
  if (spec && !spec.relief && q.get('relief') === 'test') spec = { ...spec, relief: testRelief, reliefScale: 0.12 };
  let patches: Patches | null = null;
  // The patches are taken where they earn their keep: an island with detail windows or relief (or ?ground=patches,
  // or a lab ?detail / ?relief=test). Elsewhere the one mesh stays: at the orbit the patches draw no fewer
  // triangles and were not faster on a busy GPU (October 8), so nothing changes for an island that has not asked.
  const wantPatches =
    groundAsked === 'patches' || (def.detail?.length ?? 0) > 0 || !!spec?.relief || (q.has('detail') && !detailMax) || (groundAsked !== 'mesh' && q.get('relief') === 'test');
  if (!def.ground && heightfield && groundAsked !== 'mesh' && wantPatches) {
    const detail: DetailWindow[] = [...(def.detail ?? [])];
    const labDetail = detailMax ? null : q.get('detail');
    if (labDetail) {
      const j = (await (await fetch(`${labDetail}.json`)).json()) as Omit<DetailWindow, 'bin'>;
      detail.push({ name: j.name, rect: j.rect, near: j.near, meta: j.meta, bin: `${labDetail}.bin` });
    }
    patches = makePatches({
      hf: heightfield,
      detail,
      datum,
      reliefScale: spec?.relief ? (spec.reliefScale ?? 0.1) : null,
      // MAX DETAIL (detail.ts): the patches split to half a pixel's error from edges of 12 px (a visitor's 1 and 24),
      // every detail window from the start
      tune: q.get('lod')?.split(',').map(Number) ?? (detailMax ? MAX_LOD : undefined),
      drawnShadow: q.get('shadow') === 'drawn',
      everyWindow: detailMax,
      casterGeometry: groundGeometry(heightfield, false),
      changed: () => {
        dirty = true;
      },
    });
    const mine = patches;
    disposeHooks.push(() => mine.dispose());
    pendings.add(() => mine.pending());
    if (detailMax && !q.has('lod')) lifted.push(`ground: patches split to ${MAX_LOD[1]} px of error from ${MAX_LOD[0]} px edges (was 1 and 24)`);
    if (detailMax && detail.length) lifted.push(`ground: every detail window from the start (${detail.map((d) => d.name).join(', ')}), wherever the eye is (was within each one's near)`);
  }
  let surface: Ground | null = null;
  if (spec) {
    surface = await makeGround(ctx, spec, patches);
    ctx.surface = surface;
    disposeHooks.push(() => surface?.dispose());
  }
  mark('surface');
  let ground: Object3D;
  if (def.ground) {
    ground = await def.ground(ctx);
  } else {
    if (!heightfield) throw new Error(`island ${def.id}: no heights and no ground()`);
    const own = def.groundMaterial ? await def.groundMaterial(ctx) : null;
    const material = own ?? surface?.material ?? clayMaterial();
    if (patches && (material as Material & { positionNode?: unknown }).positionNode) {
      console.warn(`island ${def.id}: the ground's material has its own positionNode; the ground is drawn as one mesh`);
      patches = null;
    }
    if (patches) {
      // the engine's material reads its normal per pixel from a texture; any other takes the vertex stage's
      const engines = surface !== null && material === surface.material;
      patches.wear(material, { normals: !engines, relief: engines ? surface!.relief : null });
      patches.mesh.renderOrder = ORDER.ground;
      patches.caster.layers.set(SHADOW_LAYER);
      world.add(patches.caster);
      ground = patches.mesh;
    } else {
      const mesh = new Mesh(groundGeometry(heightfield, own !== null || !surface), material);
      mesh.name = 'island ground';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.renderOrder = ORDER.ground;
      ground = mesh;
    }
  }
  world.add(ground);
  mark('ground');
  preloadFirst(def.id, q, 'ground');
  // the cut faces' columns where the island draws its own ground: 1024 along the longer side, or `slab.faceStep`
  // metres apart (Abisko's 700 m cut asked for 16 a metre: CORE-REQUESTS, October 9), at most FACE_COLUMNS_MAX a side
  const step = Math.max(def.slab?.faceStep ?? Math.max(width, depth) / 1024, Math.max(width, depth) / FACE_COLUMNS_MAX);
  const parts = buildSlab(
    {
      width,
      depth,
      baseY,
      borderHeight: def.ground && borderHeight ? borderHeight : heightAt,
      heightAt,
      nx: heightfield && !(def.ground && borderHeight) ? heightfield.nx : Math.round(width / step) + 1,
      nz: heightfield && !(def.ground && borderHeight) ? heightfield.nz : Math.round(depth / step) + 1,
    },
    plinth,
    def.slab?.cutMaterial ? await def.slab.cutMaterial(ctx) : (surface?.faces ?? null),
    // lab: ?skirt=full, the cut faces as one column a border sample (before the lean skirt), for comparison
    q.get('skirt') !== 'full',
  );
  world.add(parts.skirt, ...parts.body);
  if (parts.plinth) world.add(parts.plinth);
  // the cut faces' top edge on the ground's edge as drawn (cdlod.ts); an island's face material with its own
  // positionNode keeps the file's edge
  if (patches && !patches.follow(parts.skirt.material as Material)) {
    console.warn(`island ${def.id}: the cut faces' material has its own positionNode; their top edge follows the file's heights`);
  }

  mark('slab');
  // ---- the sea (water/): the solver's textures and its plain surface
  let water: Water | null = null;
  if (def.water && q.get('water') !== 'off') {
    water = mountWater(ctx, def.water);
    ctx.water = water.api;
    sea = water;
    const mine = water;
    disposeHooks.push(() => {
      mine.dispose();
      if (sea === mine) sea = null;
    });
  }

  mark('water');
  if (def.build) await def.build(ctx);
  // Jack at his camera where the door ends (touches/photographer.ts), held for so the reveal compiles him with the rest
  const jack = addPhotographer(ctx);
  if (jack) ctx.hold(jack);
  mark('build');
  // what the camera never enters, read once now that the island's meshes stand
  rig.colliders = (cam.colliders ?? []).map(resolveCollider).filter((c): c is RigCollider => c !== null);
  // the descent's cover is made here, by its first call (the manual, DESCENT)
  const door = def.descent ?? null;
  const literal = q.get('descent') === 'literal';
  // how the arrival ends (the manual, DESCENT, THE CUT, THE DISSOLVE): ?arrival=cut|cover|dissolve over the def's own
  // rule; a cut calls no cover; a dissolve calls the island's cover (its light, its camera) and ends on his photograph
  const arrivalAsked = q.get('arrival');
  const ending = door === null || literal
    ? null
    : arrivalAsked === 'cut' || arrivalAsked === 'cover' || arrivalAsked === 'dissolve'
      ? arrivalAsked
      : (door.arrival ?? (door.cover && door.colour ? 'cover' : 'cut'));
  const cut = ending === 'cut';
  const dissolveEnd = ending === 'dissolve';
  const cover = door?.cover && !literal && !cut ? door.cover : null;
  // THE DISSOLVE (December 7, 2026; Jack, after the photography film's opening: "nothing interrupting the transition
  // ... a seamless transition is much better"): his photograph comes in over the live island, which goes on drawing
  // under it, over the flight's last DISSOLVE_IN_S and DISSOLVE_AFTER_MS after it lands, on the film's clock (v30: 0.6 s
  // and 0.8 s) but never through a dark (the film's own join dips to a third of his photograph's light between). On a
  // cut and on a dissolve. `?dissolve=off`: the cut's hard change in one frame, as before (and on an island that ends
  // in a dissolve, its own ending from before: Sand to sea's night closing to its colour, arrival.ts).
  const dissolves = q.get('dissolve') !== 'off';
  // his lens on a cut (photo.k1): ?k1=<n> tries one over the def's (the lab), ?lens=off draws the pinhole last frame
  const k1Asked = q.get('k1') !== null && Number.isFinite(Number(q.get('k1'))) ? Number(q.get('k1')) : null;
  const lensK1 = (): number => (!cut || q.get('lens') === 'off' ? 0 : (k1Asked ?? door?.photo?.k1 ?? 0));
  cover?.(0, ctx);

  // ---- the frame (its antialias: above, at the governor's start)
  const aaWanted = (): Antialias => (governor.postAA && (governor.aaStep || governor.aaFloor) ? (aaStep ?? FLOOR_AA) : islandAA);
  const covAsked = q.get('coverage');
  const frame = makeFrame(renderer, scene, camera, aaWanted(), sky?.background ?? null, covAsked === 'dither' || covAsked === 'hash' ? covAsked : 'half');
  // the plinth under a sky: the air's colour below the slab, darkened (its albedo, and its floor as shown)
  const plinthFloor = (e: number): number[] => {
    if (!sky) return PLINTH_FLOOR_SRGB;
    const acc = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * Math.PI;
      const c = sky.shown([Math.cos(a) * 0.5, -0.866, Math.sin(a) * 0.5], 0.4, e);
      for (let i = 0; i < 3; i++) acc[i] += c[i] / 8;
    }
    return acc;
  };
  if (sky && parts.plinth) {
    const below = sky.colourAt([0, -0.9, 0.3]);
    const lum = below[0] * 0.2126 + below[1] * 0.7152 + below[2] * 0.0722 || 1;
    ((parts.plinth.material as unknown) as { color: Color }).color.setRGB((below[0] / lum) * 0.07, (below[1] / lum) * 0.07, (below[2] / lum) * 0.07);
  }
  let shownExposure = NaN;
  let shownVoid = '';
  const asShown = { r: 0, g: 0, b: 0 };
  /** A colour as the screen shows it, sRGB 0..255. */
  const srgb255 = (c: Color): number[] => {
    c.getRGB(asShown, SRGBColorSpace);
    return [asShown.r * 255, asShown.g * 255, asShown.b * 255];
  };
  const voidKey = (): string => `${voidColours.centre.getHexString()}${voidColours.corner.getHexString()}`;
  /** The void and the plinth's floor are fixed as shown, so both are drawn anew for an exposure or a new void. */
  const setExposure = (e: number): void => {
    shownExposure = e;
    shownVoid = voidKey();
    frame.setVoid(e, srgb255(voidColours.centre), srgb255(voidColours.corner));
    parts.floor.fromArray(beforeToneMapping(plinthFloor(e), e));
  };

  // The governor's render scale (renderer.ts, the render scale): only the scene pass is drawn smaller and the output
  // upscales it to a canvas that stays at device pixels. ?scaler=canvas (lab): as before, the canvas made smaller
  // (its swap chain and every target made again at a step) and stretched by the browser.
  // MAX DETAIL: the device's pixels up to 4 a CSS px (a capture at a higher device scale supersamples: drawn at 3 or 4
  // and scaled down), where a visitor's canvas stops at 2.
  const scaleCanvas = q.get('scaler') === 'canvas';
  if (detailMax && (window.devicePixelRatio || 1) > 2) lifted.push(`pixels: ${window.devicePixelRatio} a CSS px (a visitor's stop at 2)`);
  const pixelRatio = (): number => Math.min(window.devicePixelRatio || 1, dprCap) * (scaleCanvas ? governor.spec.scale : 1);
  if (!scaleCanvas) frame.setScale(governor.spec.scale);
  /** The picture's height in pixels (what the patches' detail is chosen against): the scene pass's, not the canvas's. */
  const pictureHeight = (): number => (scaleCanvas ? canvas.height : Math.max(1, Math.floor(canvas.height * frame.scale)));
  const applySize = (): void => {
    [cssW, cssH] = cssSize();
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(cssW, cssH, false);
    // the governor's boosts for this window (governor.ts, THE SIXTY POLICY): only where the GPU is timed
    if (!scaleCanvas) {
      governor.setBoosts(canvas.width * canvas.height, Math.min(window.devicePixelRatio || 1, 2), gpuTimer);
      frame.setScale(governor.spec.scale);
    }
    rig.farFloor = farFor();
    rig.setAspect(cssW / cssH);
    frame.setAspect(cssW / cssH);
  };
  applySize();

  let disposed = false;
  let paused = false;
  let resize = false;
  let last = 0;
  let lastDrawn = 0;
  let t = 0;
  let frames = 0;
  let drawCalls = 0;
  let triangles = 0;
  let seaTime = 0;
  /** The view's distance the sky's haze starts from, eased toward ctx.view's (HAZE_EASE). */
  let hazeDistance: number | null = null;

  /** ctx.view, and the island's onView hooks when the view has moved by 2% of the distance, or turned by a degree. */
  const updateView = (): void => {
    measureView();
    if (viewHooks.size === 0) return;
    const moved = Math.max(Math.abs(view.distance - told.distance), view.centre.distanceTo(told.centre));
    const turnAz = Math.abs(((((view.azimuth - told.azimuth) % 360) + 540) % 360) - 180);
    const turned = Math.max(turnAz, Math.abs(view.elevation - told.elevation));
    if (!(moved < 0.02 * view.distance) || !(turned < 1)) {
      told.distance = view.distance;
      told.centre.copy(view.centre);
      told.azimuth = view.azimuth;
      told.elevation = view.elevation;
      for (const fn of viewHooks) fn(view);
    }
  };

  const gpuLoad = Math.max(0, Math.min(64, Math.round(Number(q.get('gpuload')) || 0)));
  const draw = (dt: number): void => {
    updateView();
    if (patches) {
      patches.tick(view, camera.position);
      patches.update(camera, pictureHeight());
    }
    // The sea steps by the island time that has passed since the last drawn frame (none while paused, since t
    // stands still), and not at all on a still tier.
    if (water && !governor.spec.still) water.advance(t - seaTime);
    seaTime = t;
    for (const fn of frameHooks) fn(dt, t);
    if (sky) {
      // the page's veil (or lift) eases out well below its words' band, so it never reads as a line
      const bottom = (ctx.frame.top * 2.4) / Math.max(1, cssH);
      const halfDiagonal = Math.hypot(box.hw, box.hd);
      // the haze starts at the view's distance less the slab's half diagonal, eased toward it: the point looked at jumps
      // where the line of sight crosses an edge (Sand to sea's cape, the sea 320 m past it), and the sky's haze and the
      // sea's far picture under it stepped by 2% in a frame (October 30: Mallorca's intro at 0.85 and 1.2 s, live and
      // recorded); a held view's is as before
      hazeDistance = hazeDistance === null ? view.distance : hazeDistance + (view.distance - hazeDistance) * (1 - Math.exp(-Math.max(0, dt) / HAZE_EASE));
      sky.update(light.direction, { amount: ctx.frame.top > 0 ? ctx.frame.veil : 0, bottom }, hazeDistance - halfDiagonal, scene, renderer, t);
      // ?sky= on an island that lights itself: its own fill would double the dome's light
      if (labSky && !night) light.fill.intensity = 0;
    }
    // the slab's map, and the near map fitted to this frame's view (light.ts)
    light.update(detailMax || (governor.detail >= 2 && governor.tier === 0) ? MAX_SHADOW : governor.spec.shadow, camera, heightAt);
    // the moving casters: only the near maps holding them are redrawn when they move (light.ts, Movers); under `dynamic` every map is redrawn whole
    light.moving(ctx.shadows.dynamic ? NO_MOVERS : ctx.shadows.moving, ctx.shadows.movingBias);
    if (ctx.shadows.dynamic || shadowsOwed()) light.invalidate();
    if (renderer.toneMappingExposure !== shownExposure || voidKey() !== shownVoid) setExposure(renderer.toneMappingExposure);
    // the water's mirror (water/mirror.ts) is drawn from this frame's camera before the scene's pass reads it
    water?.beforeScene();
    // a cut's lens on the flight's last part (renderer.ts, the lens); null, the plain output, on every other frame
    frame.setLens(rig.warp());
    if (sky) sky.dip(horizonDip());
    frame.render();
    // ?gpuload=<n> (lab): the frame drawn n more times, a heavy GPU on this machine (the governor's floor, checked)
    for (let k = 0; k < gpuLoad; k++) frame.render();
    frames++;
    drawCalls = renderer.info.render.drawCalls;
    triangles = renderer.info.render.triangles;
  };

  const tick = (now: number): void => {
    if (disposed) return;
    const raw = last ? now - last : 0;
    last = now;
    // THE DISSOLVE's photograph, on every animation frame while it comes in (the frames' own clock, as the flight's)
    if (dissolveAt !== null && !covered) stepDissolve(now);
    if (resize) {
      // the new size and its frame in one task, so the canvas is never shown cleared
      resize = false;
      applySize();
      governor.reset();
      dirty = true;
    }
    if (covered || (paused && !dirty && !flight)) return;
    // The cadence. Stride 1 draws on every animation frame. A longer stride (the 60 lock) draws when
    // that many display periods have passed since the last drawn frame, by the frames' own timestamps: every
    // second frame on a display that keeps time, and after a missed frame the rhythm carries on from the new
    // one instead of alternating short and long.
    const stride = governor.stride;
    const due = stride === 1 || !lastDrawn || now - lastDrawn >= governor.period * (stride - 0.5);
    let drew = false;
    if (due || dirty) {
      const dt = Math.min(0.1, lastDrawn ? (now - lastDrawn) / 1000 : 0);
      if (!paused) hoverPick(now);
      rig.frameTop = ctx.frame.top;
      let moving = paused ? false : rig.update(dt);
      let landed: (() => void) | null = null;
      if (flight) {
        // the descent's clock is the drawn frames' (dt is capped, so a long frame does not jump the camera); at the
        // floor tier, a machine whose every frame may be long, up to half a second (a software renderer at 0.4 fps took
        // 84 s for a 3.5 s descent; the devices audit, October 28)
        const end = flight.dir > 0 ? 1 : 0;
        const stepS = governor.tier >= FLOOR_TIER ? Math.min(0.5, lastDrawn ? (now - lastDrawn) / 1000 : 0) : dt;
        descentP = Math.min(1, Math.max(0, descentP + (flight.dir * stepS) / flight.seconds));
        if (flight.fly) {
          rig.fly(descentP);
          if (!matching) cover?.(descentP, ctx);
          // THE DISSOLVE: his photograph starts to come in over the flight's last DISSOLVE_IN_S
          if (flight.dir > 0 && !matching && descentP >= dissolveFrom()) startDissolve(now);
        }
        if (descentP === end) {
          landed = flight.done;
          flight = null;
        }
        moving = true;
      }
      if (!governor.spec.still || moving || dirty) {
        if (!paused) t += dt;
        dirty = false;
        draw(dt);
        drew = true;
        if (gpuTimer) readGpu();
      }
      lastDrawn = now;
      landed?.();
    }
    if (!paused) governor.tick(raw, now, drew);
  };

  // ---- the descent (the manual, DESCENT)
  /** The sea horizon's dip under the level for the camera's height over the still sea (else over y 0), with the
   *  standard terrestrial refraction (1.76 arcminutes times the square root of the height in metres: 0.207 degrees
   *  for his 49.87 m at the Twelve Apostles, 0.227 without the air's bending), drawn on a cut's flight only and
   *  eased in with the lens (camera.ts, LENS_FROM), so the orbit's horizon is as it was and his frame's last one is
   *  at the true horizon. ?dip=off leaves it level. */
  const dipOn = q.get('dip') !== 'off';
  const horizonDip = (): number => {
    if (!dipOn) return 0;
    // the descent's cut as before; else an island's own flight that lands on a photograph's frame (rig.frameRamp:
    // Australia's lookout visit, which lays his photograph over the window at his eye)
    const ramp = cut && descentP > 0 && flew ? rig.lensRamp(descentP) : rig.frameRamp;
    if (ramp <= 0) return 0;
    const h = camera.position.y - (def.water && q.get('water') !== 'off' ? def.water.level : 0);
    return h > 0 ? ((1.76 / 60) * Math.sqrt(h) * Math.PI * ramp) / 180 : 0;
  };
  let flight: { dir: 1 | -1; seconds: number; fly: boolean; done: () => void } | null = null;
  let phase: 'orbit' | 'down' | 'held' | 'up' = 'orbit';
  /** the layer (or the cut's photograph) is on at full: nothing is drawn under it */
  let covered = false;
  /** the camera flew (else the layer only closed: reduced motion, the still tier) */
  let flew = false;
  let passage: Promise<void> = Promise.resolve();
  let layer: HTMLDivElement | null = null;
  const flightSeconds = door?.seconds ?? 3.5;
  // THE CUT: his photograph over the window at the end, the camera's last frame registered to it
  /** the photograph the page offered (the room's cover), kept for descentAt */
  let offered: ArrivalPhoto | null = null;
  /** the cut's photograph: an <img> in the host, loaded and decoded from the start of the descent */
  let shot: { id: string; img: HTMLImageElement; position: [number, number]; src: string; decoded: boolean; tone: string | null; ready: Promise<boolean> } | null = null;
  /** what the window shows at the end (handle.arrival) */
  let arrived: ArrivalShown | null = null;
  /** How long the last 3D frame may hold at progress 1 for the photograph to decode, ms. */
  const SHOT_WAIT_MS = 4000;
  type ShotSpec = { id: string; size: [number, number] | null; k: number | null; centre: [number, number] | null; position: [number, number]; k1: number };
  /** The cut's photograph and his camera for it: the def's, else the one the page offered (the room's cover), else ?photo=. */
  const shotSpec = (): ShotSpec | null => {
    const p = door?.photo;
    const id = p?.id ?? offered?.id ?? q.get('photo');
    if (!id) return null;
    const size = p?.size ?? (offered?.id === id ? (offered.size ?? null) : null);
    // his lens's radial term belongs to the def's own photograph (its f)
    const k1 = p && p.id === id && Number.isFinite(lensK1()) ? lensK1() : 0;
    return { id, size, k: p?.k ?? null, centre: p?.centre ?? null, position: p?.position ?? [0.5, 0.5], k1 };
  };
  /** The camera's last frame for a cut: the crop of his photograph that covers a window of this aspect (CSS
   *  object-fit: cover at its object-position), as tangents about his principal point; from `k` and `centre`, else
   *  the def's vertical fov over the photograph's height about its middle. null until the photograph's size is known. */
  // THE TRIP'S OVERSCAN (r9-trip, October 15; tools/ship/fallback-capture.mjs --framings trip, site/src/islands/page/
  // trip.ts): `?overscan=lo,hi`, for the capture only, makes the last frame the least window of this window's aspect,
  // centred on them, that holds the crops of every window aspect from lo to hi (the union of the two ends' crops:
  // each edge of a cover crop moves one way only as the aspect grows), so one recorded descent holds every such
  // window's own descent and trip.ts shows each window its part of it. Without the switch nothing changes.
  const overscan = (q.get('overscan') ?? '').split(',').map(Number);
  const over = overscan.length === 2 && overscan.every((x) => x > 0) ? overscan : null;
  const cutFrame = (s: ShotSpec) => (aspect: number): Bounds | null => {
    const img = shot?.id === s.id ? shot.img : null;
    const dims = s.size ?? (img && img.naturalWidth > 0 ? ([img.naturalWidth, img.naturalHeight] as [number, number]) : null);
    if (!dims) return null;
    const [pw, ph] = dims;
    const k = s.k ?? ph / 2 / Math.tan(((door?.fov ?? cam.fov ?? 32) * Math.PI) / 360);
    const [cx, cy] = s.centre ?? [pw / 2, ph / 2];
    const crop = (a: number): Bounds => {
      let w = pw;
      let h = ph;
      if (pw / ph > a) w = ph * a;
      else h = pw / a;
      const x0 = (pw - w) * s.position[0];
      const y0 = (ph - h) * s.position[1];
      return [(x0 - cx) / k, (x0 + w - cx) / k, (cy - y0 - h) / k, (cy - y0) / k];
    };
    if (!over) return crop(aspect);
    const [u, v] = [crop(over[0]), crop(over[1])];
    const b: Bounds = [Math.min(u[0], v[0]), Math.max(u[1], v[1]), Math.min(u[2], v[2]), Math.max(u[3], v[3])];
    const [w, h] = [b[1] - b[0], b[3] - b[2]];
    const gx = w / h < aspect ? (h * aspect - w) / 2 : 0;
    const gy = w / h < aspect ? 0 : (w / aspect - h) / 2;
    return [b[0] - gx, b[1] + gx, b[2] - gy, b[3] + gy];
  };
  /** Where the flight goes, read when Enter is pressed: the vantage, the cut's last frame, and the island's own
   *  path (descent.path) given the camera as it is now (`from`). */
  const vantage = (): Vantage => {
    const [x, y, z] = door!.position;
    const spec = cut ? shotSpec() : null;
    const path = door!.path;
    const from: DescentFrom | null = path ? rig.flightFrom() : null;
    return {
      position: [x, door!.eye !== undefined ? heightAt(x, z) + door!.eye : y, z],
      target: door!.target,
      fov: door!.fov,
      roll: door!.roll,
      ...(spec ? { frame: cutFrame(spec), k1: spec.k1 } : {}),
      ...(path && from ? { path: (p: number) => path(p, ctx, from) } : {}),
    };
  };
  /** The photograph's mean colour as '#rrggbb' (the room paints it under the photograph until that is drawn). */
  const toneOf = (img: HTMLImageElement): string | null => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      const g = c.getContext('2d');
      if (!g) return null;
      g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      return '#' + sum.map((v) => Math.round((v * 4) / d.length).toString(16).padStart(2, '0')).join('');
    } catch {
      return null;
    }
  };
  /** Start loading and decoding the cut's photograph, unseen: the least rendition that covers the window's device
   *  pixels (the crop is a share of the photograph's width; a cover's 4096 only by need: shot-width.ts), a smaller
   *  one if that is missing. */
  const loadShot = (s: ShotSpec): void => {
    if (shot?.id === s.id) return;
    shot?.img.remove();
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    img.style.cssText = `position:fixed;inset:0;width:100%;height:100%;object-fit:cover;object-position:${s.position[0] * 100}% ${s.position[1] * 100}%;pointer-events:none;opacity:0`;
    const aspect = cssW / cssH;
    const wide = s.size ? s.size[0] / s.size[1] : 1.5;
    const need = cssW * Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, wide / aspect);
    // the widths this photograph has, when the page lists them (islands.astro, [data-photo-widths]); else the usual set
    let listed: number[] | undefined;
    try {
      listed = (JSON.parse(document.querySelector('[data-photo-widths]')?.textContent || '{}') as Record<string, number[]>)[s.id];
    } catch {
      listed = undefined;
    }
    const widths = listed?.length ? [...listed].sort((a, b) => a - b) : [...SHOT_WIDTHS];
    const i = shotIndex(widths, need);
    const base = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
    const one = { id: s.id, img, position: s.position, src: '', decoded: false, tone: null as string | null, ready: Promise.resolve(false) };
    one.ready = new Promise<boolean>((done) => {
      const at = (j: number): void => {
        one.src = `${base}/photos/${s.id}/${widths[j]}.webp`;
        img.src = one.src;
        img.decode().then(
          () => {
            one.decoded = true;
            one.tone = toneOf(img);
            done(true);
          },
          () => (j > 0 && shot === one ? at(j - 1) : done(false)),
        );
      };
      at(i);
    });
    host.appendChild(img);
    shot = one;
  };
  /** The photograph over the window, at once (the caller is in the frame the 3D stops being drawn). */
  const showShot = (): void => {
    if (!shot) return;
    shot.img.style.transition = 'none';
    shot.img.style.opacity = '1';
    covered = true;
    arrived = { photo: shot.id, src: shot.src, position: shot.position, ...(shot.tone ? { tone: shot.tone } : {}) };
  };
  const hideShot = (): void => {
    // a landing still waiting on this descent's photograph (its decode, its dissolve) is let go: it never shows it
    // (holdDescent hides it while the phase stays held)
    descents++;
    dissolving = false;
    dissolveAt = null;
    dissolveDone?.();
    dissolveDone = null;
    if (!shot) return;
    shot.img.style.transition = 'none';
    shot.img.style.opacity = '0';
  };
  // THE DISSOLVE (`dissolves`, above): his photograph over the live island, coming in over the flight's last
  // DISSOLVE_IN_S and DISSOLVE_AFTER_MS after the landing (the film's clock, v30), eased in and out, its opacity set on every
  // animation frame by the frames' own timestamps (as the flight's clock is: a recording on a stepped clock, tools/ship/
  // fallback-capture.mjs, records it as it plays). The island goes on drawing under it until it is whole; then it is the
  // cut's photograph, shown, and the island stops (showShot). A photograph not decoded when the dissolve is due starts
  // it when it is (the island drawing on, landed or not), at most SHOT_WAIT_MS after the landing, as a cut's.
  const DISSOLVE_IN_S = 0.6;
  const DISSOLVE_AFTER_MS = 800;
  const DISSOLVE_MS = DISSOLVE_IN_S * 1000 + DISSOLVE_AFTER_MS;
  /** this descent ends in a dissolve (set as it starts) */
  let dissolving = false;
  /** when the photograph started to come in (performance time); null before, and after hideShot */
  let dissolveAt: number | null = null;
  /** resolves when the photograph is whole (or the dissolve is dropped: hideShot) */
  let dissolveWhole: Promise<void> = Promise.resolve();
  let dissolveDone: (() => void) | null = null;
  /** each descent's number, so a dissolve still waiting from one that was left does not end a later one */
  let descents = 0;
  /** the progress from which the photograph comes in (past the end when this descent does not dissolve) */
  const dissolveFrom = (): number => (dissolving ? Math.max(0, 1 - DISSOLVE_IN_S / flightSeconds) : 2);
  const startDissolve = (at = performance.now()): void => {
    if (!dissolving || dissolveAt !== null || !shot?.decoded || (phase !== 'down' && phase !== 'held')) return;
    dissolveAt = at;
    dissolveWhole = new Promise<void>((r) => (dissolveDone = r));
    shot.img.style.transition = 'none';
    shot.img.style.opacity = '0';
  };
  /** The photograph's opacity at this frame: eased in and out (as CSS ease-in-out, near enough), whole at the end. */
  const stepDissolve = (now: number): void => {
    if (dissolveAt === null || !shot) return;
    const k = Math.min(1, Math.max(0, (now - dissolveAt) / DISSOLVE_MS));
    shot.img.style.opacity = String(k * k * (3 - 2 * k));
    if (k >= 1) {
      dissolveDone?.();
      dissolveDone = null;
    }
  };
  const setLayer = (on: boolean, ms: number): void => {
    if (!door?.colour || literal) return;
    if (!layer) {
      layer = document.createElement('div');
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = `position:fixed;inset:0;pointer-events:none;opacity:0;background:${door.colour}`;
      host.appendChild(layer);
      void layer.offsetWidth;
    }
    layer.style.transition = ms ? `opacity ${ms}ms ease` : 'none';
    layer.style.opacity = on ? '1' : '0';
  };
  const uncover = (): void => {
    covered = false;
    last = 0;
    lastDrawn = 0;
    governor.reset();
  };
  const fly = (dir: 1 | -1, seconds: number, moves: boolean): Promise<void> =>
    new Promise<void>((done) => {
      flight = { dir, seconds, fly: moves, done };
    });
  const descend = (photo?: ArrivalPhoto): Promise<void> => {
    if (!door || disposed || phase === 'held') return Promise.resolve();
    if (phase !== 'orbit') return phase === 'down' ? passage : passage.then(() => descend(photo));
    if (photo?.id) offered = photo;
    phase = 'down';
    arrived = null;
    rig.locked = true;
    flew = !governor.spec.still && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const spec = cut || dissolveEnd ? shotSpec() : null;
    if (spec) loadShot(spec);
    // a cut or a dissolve that flies comes in by the dissolve (the still tier and reduced motion: at once, as before)
    dissolving = dissolves && flew && spec !== null;
    dissolveAt = null;
    const run = ++descents;
    const left = (): boolean => disposed || phase !== 'held' || run !== descents;
    if (flew) rig.beginFlight(vantage(), flightSeconds, heightAt);
    else if (!spec) setLayer(true, 400);
    passage = fly(1, flew ? flightSeconds : 0.4, flew).then(async () => {
      if (disposed) return;
      phase = 'held';
      if (spec && shot) {
        // in this frame if it is decoded; else the last 3D frame holds until it is, and it comes at a frame's start
        // (on a dissolve the island goes on drawing meanwhile, and the dissolve starts when it is)
        if (!shot.decoded) {
          const ok = await Promise.race([shot.ready, new Promise<boolean>((r) => setTimeout(() => r(false), SHOT_WAIT_MS))]);
          if (left()) return;
          if (ok) await new Promise<void>((r) => requestAnimationFrame(() => r()));
          if (left()) return;
        }
        if (shot.decoded) {
          if (dissolving) {
            startDissolve();
            await dissolveWhole;
            if (left()) return;
          }
          showShot();
          return;
        }
      }
      setLayer(true, 0);
      covered = layer !== null;
      if (covered) arrived = { colour: door.colour };
    });
    return passage;
  };
  const ascend = (): Promise<void> => {
    if (!door || disposed || phase === 'orbit') return Promise.resolve();
    if (matching) return matchBack();
    if (phase !== 'held') return phase === 'up' ? passage : passage.then(ascend);
    phase = 'up';
    uncover();
    setLayer(false, flew ? 0 : 400);
    hideShot();
    arrived = null;
    passage = fly(-1, flew ? flightSeconds * 0.6 : 0.4, flew).then(() => {
      if (disposed) return;
      if (flew) rig.endFlight();
      rig.locked = false;
      phase = 'orbit';
      dirty = true;
    });
    return passage;
  };
  /** setView and setCamera take the camera out of a held descent. */
  const letGo = (): void => {
    if (phase !== 'held') return;
    if (matching) endMatch();
    if (covered) uncover();
    setLayer(false, 0);
    hideShot();
    arrived = null;
    phase = 'orbit';
    rig.locked = false;
    descentP = 0;
    cover?.(0, ctx);
  };
  if (door) {
    holdDescent = (p, photo) => {
      if (phase === 'down' || phase === 'up') return;
      if (photo?.id) offered = photo;
      if (phase === 'orbit') {
        rig.locked = true;
        // the cut's photograph loads (unseen) so its size is known for the last frame
        const spec = cut ? shotSpec() : null;
        if (spec) loadShot(spec);
        rig.beginFlight(vantage(), flightSeconds, heightAt);
        flew = true;
        phase = 'held';
      }
      if (covered) uncover();
      setLayer(false, 0);
      hideShot();
      arrived = null;
      descentP = Math.min(1, Math.max(0, p));
      if (flew) rig.fly(descentP);
      cover?.(descentP, ctx);
      dirty = true;
    };
  }
  // THE MATCH (the manual, DESCENT, THE MATCH): the islands page's About panel (page/about.ts) flies the descent's
  // own path to his vantage and holds the camera there, with no cover, no layer and no cut, and lays his photograph
  // over the live canvas in the crop the cut would lay it, at a strength the page sets
  /** a match is flying, held, or flying back */
  let matching = false;
  /** the photograph over the live canvas while a match is held: a copy of the cut's own <img> (its source, its crop) */
  let matchShot: HTMLImageElement | null = null;
  let matchStrength = 0.5;
  /** the camera's lock as the match found it (the page's), given back at rest */
  let matchLock = false;
  /** the match travels; else it cuts to the end and back (reduced motion, the still tier) */
  let matchFlies = true;
  /** how long his photograph takes to come in at the end of a match, and to go at the start of the way back, ms */
  const MATCH_IN_MS = 700;
  const MATCH_OUT_MS = 250;
  const dropMatchShot = (ms: number): void => {
    const img = matchShot;
    matchShot = null;
    if (!img) return;
    if (!ms) {
      img.remove();
      return;
    }
    img.style.transition = `opacity ${ms}ms ease`;
    img.style.opacity = '0';
    setTimeout(() => img.remove(), ms + 50);
  };
  const endMatch = (): void => {
    matching = false;
    dropMatchShot(0);
  };
  const matchFly = async (o: { photo?: ArrivalPhoto; lay?: boolean } = {}): Promise<boolean> => {
    if (!door || disposed || phase !== 'orbit') return false;
    if (o.photo?.id) offered = o.photo;
    matching = true;
    matchLock = rig.locked;
    phase = 'down';
    arrived = null;
    rig.locked = true;
    matchFlies = !governor.spec.still && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    flew = true;
    // a cut's own photograph (the last frame is fitted to its crop); with `lay`, on a descent that ends on a colour,
    // the one the page offers, covering the window about its middle (an island whose last pose is fitted so)
    const spec: ShotSpec | null = cut
      ? shotSpec()
      : o.lay && offered
        ? { id: offered.id, size: offered.size ?? null, k: null, centre: null, position: [0.5, 0.5], k1: 0 }
        : null;
    if (spec) loadShot(spec);
    rig.beginFlight(vantage(), flightSeconds, heightAt);
    if (matchFlies) {
      passage = fly(1, flightSeconds, true);
    } else {
      descentP = 1;
      rig.fly(1);
      dirty = true;
      passage = Promise.resolve();
    }
    await passage;
    if (disposed || !matching || phase !== 'down') return false;
    phase = 'held';
    const s = shot;
    if (!spec || !s || s.id !== spec.id) return false;
    if (!s.decoded) {
      const ok = await Promise.race([s.ready, new Promise<boolean>((r) => setTimeout(() => r(false), SHOT_WAIT_MS))]);
      if (!ok || disposed || !matching || phase !== 'held') return false;
    }
    const img = s.img.cloneNode() as HTMLImageElement;
    img.style.transition = 'none';
    img.style.opacity = '0';
    host.appendChild(img);
    matchShot = img;
    try {
      await img.decode();
    } catch {
      /* the same source the cut decoded */
    }
    if (matchShot !== img) return false;
    void img.offsetWidth;
    img.style.transition = matchFlies ? `opacity ${MATCH_IN_MS}ms ease` : 'none';
    img.style.opacity = String(matchStrength);
    return true;
  };
  const matchBlend = (o: number): void => {
    matchStrength = Math.min(1, Math.max(0, Number.isFinite(o) ? o : 0.5));
    if (!matchShot) return;
    matchShot.style.transition = 'none';
    matchShot.style.opacity = String(matchStrength);
  };
  /** Back along the same path, in 0.6 of the time (ascend's), his photograph going as it starts; at rest the camera
   *  is where the match found it and the lock as it was. A match still on its way down lands first. */
  const matchBack = async (): Promise<void> => {
    if (!matching || disposed) return;
    if (phase === 'down') await passage;
    if (!matching || disposed || phase === 'orbit') return;
    if (phase === 'up') return passage;
    phase = 'up';
    dropMatchShot(matchFlies ? MATCH_OUT_MS : 0);
    if (matchFlies) passage = fly(-1, flightSeconds * 0.6, true);
    else {
      descentP = 0;
      passage = Promise.resolve();
    }
    const back = passage;
    await back;
    if (disposed || !matching) return;
    rig.endFlight();
    descentP = 0;
    matching = false;
    // the island's descent state at rest, as at the mount (Sand to sea's path is made again at the next Enter)
    cover?.(0, ctx);
    rig.locked = matchLock;
    phase = 'orbit';
    dirty = true;
  };
  const match = door
    ? {
        fly: matchFly,
        blend: matchBlend,
        back: matchBack,
        state: (): 'orbit' | 'flying' | 'held' | 'back' => (!matching ? 'orbit' : phase === 'down' ? 'flying' : phase === 'held' ? 'held' : 'back'),
        laid: (): boolean => matchShot !== null,
        cuts: cut,
      }
    : undefined;
  // the lab's door: on /lab/island-<name>/ the Enter key plays the descent, holds two seconds and ascends
  const onLabKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    void (window as unknown as { __island?: IslandWindow }).__island?.descend();
  };
  const labDoor = door !== null && /^\/lab\/island-/.test(location.pathname);
  if (labDoor) window.addEventListener('keydown', onLabKey);

  // A change of rate lock alone changes nothing drawn; only a change of render scale needs the scene pass's targets
  // made again (and with ?scaler=canvas the canvas too; the shadow map's size is light.update's, frame by frame).
  let drawnScale = governor.spec.scale;
  const stopTierWatch = governor.onChange(() => {
    rig.drift = !governor.spec.still;
    surface?.setTier(governor.tier);
    if (frame.antialias !== aaWanted()) void frame.setAntialias(aaWanted(), compileAll).then(() => (dirty = true));
    if (governor.spec.scale !== drawnScale) {
      drawnScale = governor.spec.scale;
      if (scaleCanvas) resize = true;
      else {
        frame.setScale(drawnScale);
        dirty = true;
      }
    }
  });
  rig.drift = !governor.spec.still;
  // THE DETAIL RUNGS (governor.ts): the engine's own. From 1 the ground's patches split to half the error (max detail's
  // tune has it already); at 2 the slab's shadow map is MAX_SHADOW a side (light.update, below). Islands add their own.
  const detailNow = (level: number): void => {
    patches?.errorScale(level >= 1 && !detailMax ? 0.5 : 1);
    dirty = true;
  };
  detailNow(governor.detail);
  const stopDetailWatch = governor.onDetail(detailNow);
  rig.onInput = () => {
    dirty = true;
  };

  // ---- picks
  const pickers = new Set<(e: PickEvent) => void>();
  const origin = new Vector3();
  const dir = new Vector3();
  /** The ground or a cut face under a client point as the camera is shown, or along `ray` (a frame's) when given. */
  const pointUnder = (cx: number, cy: number, ray?: { origin: Vector3; dir: Vector3 }): Vector3 | null => {
    if (ray) {
      origin.copy(ray.origin);
      dir.copy(ray.dir);
    } else {
      origin.setFromMatrixPosition(camera.matrixWorld);
      dir.set((cx / cssW) * 2 - 1, 1 - (cy / cssH) * 2, 0.5).unproject(camera).sub(origin).normalize();
    }
    // the slab's box, then a march down the ray to the ground
    let t0 = 0;
    let t1 = Infinity;
    const slabs: [number, number, number, number][] = [
      [origin.x, dir.x, -width / 2, width / 2],
      [origin.y, dir.y, baseY, maxY + 1e-3],
      [origin.z, dir.z, -depth / 2, depth / 2],
    ];
    for (const [o, d, lo, hi] of slabs) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) return null;
        continue;
      }
      const a = (lo - o) / d;
      const b = (hi - o) / d;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 > t1) return null;
    const stepLen = Math.min(width / ((heightfield?.nx ?? 1025) - 1), depth / ((heightfield?.nz ?? 1025) - 1)) * 0.5;
    const above = (s: number): number => origin.y + dir.y * s - heightAt(origin.x + dir.x * s, origin.z + dir.z * s);
    if (above(t0) <= 0) return new Vector3().copy(origin).addScaledVector(dir, t0); // a cut face
    for (let s = t0 + stepLen; s <= t1 + stepLen; s += stepLen) {
      const s1 = Math.min(s, t1);
      if (above(s1) <= 0) {
        let lo = s1 - stepLen;
        let hi = s1;
        for (let k = 0; k < 16; k++) {
          const mid = (lo + hi) / 2;
          if (above(mid) <= 0) hi = mid;
          else lo = mid;
        }
        return new Vector3().copy(origin).addScaledVector(dir, hi);
      }
    }
    return null;
  };
  /** The sea's still surface under the pointer (the ray of the last pointUnder, whose ground point is given):
   *  null where there is no sea, where the ray meets the still level outside the slab (the void, a cut wall)
   *  or over land, and where ground stands in front of it. */
  const seaLevel = water && def.water ? def.water.level : null;
  const waterUnder = (ground: Vector3 | null): Vector3 | null => {
    if (seaLevel === null || dir.y > -1e-6 || origin.y <= seaLevel) return null;
    const s = (seaLevel - origin.y) / dir.y;
    const x = origin.x + dir.x * s;
    const z = origin.z + dir.z * s;
    if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2 || heightAt(x, z) >= seaLevel) return null;
    if (ground && ground.distanceTo(origin) < s) return null;
    return new Vector3(x, seaLevel, z);
  };
  const send = (e: PickEvent): void => {
    water?.pointer(e);
    for (const fn of pickers) fn(e);
  };
  // the wheel and a pinch zoom toward what is under the pointer: the sea's still surface, else the ground
  rig.pickAt = (cx, cy) => {
    const point = pointUnder(cx, cy);
    return waterUnder(point) ?? point;
  };
  // ... unless something drawn stands in front of them there (a dome, a house, a stack, a dog): the frame's depth
  // under the pointer, asked at a zoom gesture's start (camera.ts). It counts over the slab only (scenery beyond
  // it, a far range, is never zoomed toward), and only where it is nearer along the frame's own ray than the
  // ground and the sea by more than DRAWN_AHEAD of the distance (else the ground pick stands, as before).
  const DRAWN_AHEAD = 0.003;
  rig.drawnAt = async (cx, cy) => {
    // the read is of a drawn frame: on a still tier, or paused, there may be none until one is asked for
    dirty = true;
    const hit = await frame.readDepth(cx / cssW, cy / cssH);
    if (disposed || !hit?.point) return null;
    const p = hit.point;
    if (Math.abs(p.x) > width / 2 + 1e-3 || Math.abs(p.z) > depth / 2 + 1e-3) return null;
    const ground = pointUnder(cx, cy, hit);
    const under = waterUnder(ground) ?? ground;
    const at = p.distanceTo(hit.origin);
    if (under && at >= under.distanceTo(hit.origin) - Math.max(0.05, DRAWN_AHEAD * at)) return null;
    return p;
  };
  // the eye's surface straight ahead (its centre, the spawn's pivot) and the depth drawn ahead (its near plane)
  rig.surfaceAlong = (o, d) => {
    const point = pointUnder(0, 0, { origin: o, dir: d });
    return waterUnder(point) ?? point;
  };
  rig.depthAhead = async () => {
    const hit = await frame.readDepth(0.5, 0.5);
    if (disposed || !hit?.point) return null;
    return hit.point.distanceTo(hit.origin);
  };
  // C: the view's line to the clipboard, and "View copied" for COPIED_MS: the page says it in its own words when it
  // takes the event (page.ts), else a quiet line here in the host
  let note: HTMLDivElement | null = null;
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  rig.onCopy = (line) => {
    lastCopied = line;
    const fallback = (): void => {
      try {
        const ta = document.createElement('textarea');
        ta.value = line;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        /* nothing to copy with: the line is still on window.__island.copied */
      }
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(line).catch(fallback);
    else fallback();
    const told = window.dispatchEvent(new CustomEvent('island:view-copied', { detail: { line, island: def.id }, cancelable: true }));
    if (!told) return;
    if (!note) {
      note = document.createElement('div');
      note.setAttribute('role', 'status');
      note.style.cssText =
        'position:absolute;right:20px;bottom:16px;font:inherit;font-size:13px;letter-spacing:0.01em;color:rgba(235,231,224,0.88);text-shadow:0 1px 2px rgba(0,0,0,0.45);pointer-events:none;opacity:0;transition:opacity 0.2s ease;z-index:3';
      note.textContent = 'View copied';
      host.appendChild(note);
    }
    note.style.opacity = '1';
    if (noteTimer !== null) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      if (note) note.style.opacity = '0';
    }, COPIED_MS);
  };
  rig.onPointer = (p) => {
    if (pickers.size === 0 && !water) return;
    const point = pointUnder(p.x, p.y);
    send({ type: p.type, point, water: waterUnder(point), velocity: null, client: [p.x, p.y] });
  };
  /** The 'move' pick: once a drawn frame at most, and only when the pointer itself has moved. */
  let hoverLast: { at: Vector3; ms: number } | null = null;
  const hoverPick = (now: number): void => {
    const h = rig.takeHover();
    if (!h || (pickers.size === 0 && !water)) return;
    const point = pointUnder(h.x, h.y);
    const sea = waterUnder(point);
    const at = sea ?? point;
    const velocity = new Vector3();
    // a pointer that rested starts afresh: no speed from where it was
    if (at && hoverLast && now - hoverLast.ms < 150 && now > hoverLast.ms) velocity.subVectors(at, hoverLast.at).multiplyScalar(1000 / (now - hoverLast.ms));
    hoverLast = at ? { at: at.clone(), ms: now } : null;
    send({ type: 'move', point, water: sea, velocity, client: [h.x, h.y] });
  };

  // ---- the page
  const onResize = (): void => {
    resize = true;
  };
  /** the loop has been started once, at the reveal (below): a tab hidden and shown again during the build leaves it off */
  let loopOn = false;
  const onVisibility = (): void => {
    // hidden: the loop stops; coming back, time starts again from here (no catch-up, no judged frames)
    last = 0;
    lastDrawn = 0;
    governor.reset();
    if (document.visibilityState === 'hidden') renderer.setAnimationLoop(null);
    else if (loopOn) {
      dirty = true;
      renderer.setAnimationLoop(tick);
    }
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  let dprQuery: MediaQueryList | null = null;
  const watchDpr = (): void => {
    dprQuery?.removeEventListener('change', onDpr);
    dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    dprQuery.addEventListener('change', onDpr);
  };
  const onDpr = (): void => {
    resize = true;
    watchDpr();
  };
  watchDpr();

  const gpuDone = async (): Promise<void> => {
    const b = renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone: () => Promise<void> } }; gl?: WebGL2RenderingContext };
    if (backend === 'webgpu' && b.device) await b.device.queue.onSubmittedWorkDone();
    else if (b.gl) {
      // the read is only a fence: taken from the canvas's own buffer (8-bit RGBA, always readable so), not from the
      // target three left bound for reading, a float one at the first frame ("invalid format and type combination",
      // phones report R7); the binding put back as it was, so three's record of it holds
      const gl = b.gl;
      const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was);
      gl.finish();
    }
  };
  /** Every hold settled (holds made while waiting count too), or HOLD_LIMIT_MS gone from when `from` resolves (the
   *  scene's compile done) or from now. Says whether any was made. */
  const settleHolds = async (from: Promise<unknown> | null): Promise<boolean> => {
    let seen = 0;
    let timer = 0;
    let done = false;
    const limit = new Promise<'late'>((res) => {
      const start = (): void => {
        // (MAX DETAIL, detail.ts: no limit; a capture waits for everything the island holds for)
        if (!done && !detailMax) timer = window.setTimeout(() => res('late'), HOLD_LIMIT_MS);
      };
      if (from) void from.then(start, start);
      else start();
    });
    while (seen < holds.length) {
      const n = holds.length;
      if ((await Promise.race([Promise.all(holds.slice(seen, n)), limit])) === 'late') {
        console.warn(`island ${def.id}: shown before what it held for (${holds.length - seen} parts) after ${HOLD_LIMIT_MS} ms${from ? " past the scene's compile" : ''}`);
        break;
      }
      seen = n;
    }
    done = true;
    clearTimeout(timer);
    return holds.length > 0;
  };
  /** The shadow maps drawn on every frame for a moment after the reveal (?settle=<ms>, default 1500): a near map
   *  drawn at the reveal could come out without the casters and, under a still camera, stay so until the view moved
   *  (Australia's cliff shadow off the beach after the warm sea's hold, about half the loads, headless; landing pass). */
  // While paused (only the Wyoming room pauses the engine: at its mount, drawing its own frames) the moment asks for no
  // frames of its own; a frame asked for in it still has its maps drawn. Its frames were drawn unseen, some 35 a
  // second for the 1.5 s after the room's mount, over the room's film: 1.4 to 1.8 s of WebGPU work in the film's 2.2 s
  // (wyfilm3, October 28).
  let shadowsUntil = 0;
  const shadowsOwed = (): boolean => {
    if (performance.now() >= shadowsUntil) return false;
    if (!paused) dirty = true;
    return true;
  };
  const pipelineCount = (): number => (renderer as unknown as { _pipelines?: { caches: Map<string, unknown> } })._pipelines?.caches.size ?? 0;
  /** Lab: ?precompile=hidden shows every hidden part for the compile's frame (what ctx.forCompile would do for all of
   *  them; not the default: a hidden part's own hooks run in that frame, and on High places the shore then drew
   *  differently, P1). */
  const precompileHidden = q.get('precompile') === 'hidden';
  /** A hidden object worth showing for the compile: a group (what it holds decides), or a mesh, line, points or
   *  sprite whose geometry has something to draw with (an empty geometry is a part not built yet). */
  const drawableOrGroup = (o: Object3D): boolean => {
    const d = o as Object3D & { isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean; geometry?: { index: unknown; attributes: Record<string, unknown> } };
    if (!(d.isMesh || d.isLine || d.isPoints || d.isSprite)) return true;
    const g = d.geometry;
    return !!g && (g.index !== null || Object.keys(g.attributes).length > 0);
  };
  /** The scene compiled as it stands, out-of-view objects included (frustum culling off while it runs), every near
   *  shadow map drawn (light.forCompile), and what the island's ctx.forCompile hooks show for that frame (types.ts,
   *  MOUNTING, what the reveal compiles): a part shown only when the eye comes near makes nothing at first sight.
   *  The shadow maps the frame drew with those parts in are drawn again on the next frame. */
  const compilePass = async (inPre: boolean, hooksOnly = false): Promise<number> => {
    const culled: Object3D[] = [];
    const shown: Object3D[] = [];
    scene.traverse((o) => {
      if (o.frustumCulled) {
        culled.push(o);
        o.frustumCulled = false;
      }
      if (!o.visible && precompileHidden && drawableOrGroup(o)) {
        shown.push(o);
        o.visible = true;
      }
    });
    // as soon as the unseen frame is drawn (Frame.compile's `after`), before its pipelines are awaited: frames the
    // loop draws meanwhile (an antialias change while the island runs) must show the scene as it is
    const undo: Array<() => void> = [];
    const atFloor = governor.floor;
    let floorBack: (() => void) | null = null;
    // run inside Frame.compile (its `pre`), with three's pipelines asked for asynchronously: a hook that draws from
    // its own camera (water/bedbake.ts) makes its pipelines there beside the frame's, not one by one on the GPU
    // process's thread ahead of them (round eight, r8-cold; ?hookcompile=before: as before, for measuring)
    const hooks = (): void => {
      // a mount at the floor draws the frame as off the floor too (governor.ts, offForCompile): what the floor hides is
      // made here, so rising off it later makes nothing; first, so the islands' hooks see the parts as shown off it
      floorBack = atFloor ? governor.offForCompile() : null;
      for (const fn of compileHooks) {
        try {
          const back = fn();
          if (typeof back === 'function') undo.push(back);
        } catch (e) {
          console.warn(`island ${def.id}: a forCompile hook failed`, e);
        }
      }
      // the near maps drawn in that frame too, whatever the view (light.ts, forCompile; ?nearcompile=off: not)
      if (!hooksOnly && q.get('nearcompile') !== 'off') light.forCompile();
    };
    if (!inPre) hooks();
    let restored = false;
    const restore = (): void => {
      if (restored) return;
      restored = true;
      for (const o of culled) o.frustumCulled = true;
      for (const o of shown) o.visible = false;
      for (const back of undo) {
        try {
          back();
        } catch (e) {
          console.warn(`island ${def.id}: a forCompile hook's undo failed`, e);
        }
      }
      // after the hooks' undo: a hook that saved a part's visibility saved it as off the floor
      (floorBack as (() => void) | null)?.();
      if (shown.length > 0 || compileHooks.size > 0 || atFloor) light.invalidate();
    };
    try {
      return await frame.compile(() => {
        updateView();
        if (patches) {
          patches.tick(view, camera.position);
          patches.update(camera, pictureHeight());
        }
        water?.beforeScene();
      }, restore, inPre ? { pre: hooks, only: hooksOnly } : undefined);
    } finally {
      restore();
    }
  };
  /** The reveal's scene compile. The islands' compile hooks run inside it, with three's pipelines asked for
   *  asynchronously (Frame.compile's `pre`): a hook that draws from its own camera (water/bedbake.ts) has its
   *  pipelines made beside the frame's, side by side off the page's thread. Run as before, ahead of the compile's
   *  frame, they were made at once, and Chrome compiled them one by one on the GPU process's thread ahead of the
   *  frame's (Australia cold: seven of the ground's shaders, 8.5 s to the first frame; round eight, r8-cold). Under
   *  that path a draw whose pipeline is not yet made is left out, so once the compile has made them the hooks run
   *  again on their own (`only`, no frame), and what they draw (the bed's compile-time bake, which the first frame
   *  can show) is drawn whole, as before. Not a second unseen frame of the scene: one, before or after this one,
   *  changed what the first frame showed, and not the same way on every load (Australia's sea without its foam, or
   *  otherwise; r8-cold's two passes; r8-cold2). ?hookcompile=before: the hooks first, then the frame, as before. */
  const twoPass = q.get('hookcompile') !== 'before';
  const compileAll = async (first = false): Promise<number> => {
    if (!first || !twoPass || compileHooks.size === 0) return compilePass(false);
    const made = await compilePass(true);
    return made + (await compilePass(true, true));
  };

  // ---- the first frame, then the canvas, then the loop
  canvas.style.opacity = '0';
  canvas.style.transition = 'opacity 0.5s ease-out';
  host.appendChild(canvas);
  rig.attach(canvas);
  // (November 5) a mount that fails from here on (and is tried again) must not leave this rig's window keys on, which
  // took WASD from the next island's rig for the visit
  undo.push(() => {
    rig.detach();
    canvas.remove();
  });
  await probe.enough();
  mark('probe');
  governor.prime(probe.stop());
  light.update(governor.spec.shadow);
  setExposure(exposure);
  rig.frameTop = ctx.frame.top;
  rig.update(0);
  // ---- one reveal (core-log, round three): the island is shown once, whole. The scene as it stands is compiled
  // while what its build held back (ctx.hold) arrives (Frame.compile: one frame drawn unseen with every pipeline
  // made asynchronously and side by side, objects out of view included, so turning to them later compiles
  // nothing); then what the held parts added; then the first frame is drawn unseen, as every frame is (frame
  // hooks and all), and the canvas is shown once the GPU has finished it.
  const compiled = { scene: 0, held: 0, first: 0 };
  // the holds' limit runs from the end of this compile (HOLD_LIMIT_MS)
  let sceneCompiled!: () => void;
  const sceneDone = new Promise<void>((res) => (sceneCompiled = res));
  const settled = settleHolds(q.get('holdlimit') === 'wall' ? null : sceneDone);
  // a cut with his lens: its output pipeline is made here with the rest, unseen (renderer.ts, the lens)
  if (lensK1() && door?.photo) frame.prepareLens();
  try {
    compiled.scene = await compileAll(true);
  } finally {
    sceneCompiled();
  }
  mark('compile-scene');
  if (await settled) compiled.held = await compileAll();
  // the pipelines the islands asked for ahead (warm-pipelines.ts, from their compile hooks): made beside the scene's
  // in that compile, all in hand before the first frame draws with them
  await takeWarms();
  mark('compile');
  // the antialias step makes the scene pass's shaders again on this thread (renderer.ts, the antialias), about as
  // long as the reveal's took: it is offered only where that was short, so a slow frame is never traded for a freeze
  // (the floor's likewise; a rule's start at the floor took it already, made by the reveal's compile)
  if (frame.compileMs.build > AA_STEP_BUILD_MS) {
    governor.aaStep = false;
    if (!governor.postAA) governor.aaFloor = false;
  }
  revealed = true;
  const before = pipelineCount();
  light.invalidate();
  shadowsUntil = performance.now() + (Number(q.get('settle')) || 1500);
  rig.update(0);
  // The sea takes one step before the first frame: its solver's and its foam's passes are drawn only when it steps,
  // which the compile does not do (a pass left out of that frame for a pipeline not yet made would leave the
  // ping-pong a step behind), and the first frame does not either (no time has passed), so their pipelines were made
  // on the second frame, the first one shown (Australia and Sand to sea: four, P1). Here they are made on this thread
  // with the first frame's, unseen; the sea is one step (1/120 s) ahead of its clock from then on.
  // ?seastep=off: not (as before)
  // The first frame is a three frame of its own. three counts a frame once per animation frame (its loop runs
  // from the renderer's start), and a pass updated once a frame (the scene's, renderer.ts) is not drawn again in
  // the same one. When no animation frame passed after the last compile's unseen frame (its wait for pipelines
  // shorter than a vsync), the first frame was that frame again, with what it left out for pipelines it was then
  // making: Australia's sky (its Background, made by the held parts' compile), so a black sky and the far sea
  // gone, on main as on the async hooks, by chance of the vsync (round eight, r8-cold3: no pipeline was unmade at
  // the first frame). ?firstframe=same: not (as before)
  if (q.get('firstframe') !== 'same') {
    renderer.info.reset();
    (renderer as unknown as { _nodes?: { nodeFrame?: { update: () => void } } })._nodes?.nodeFrame?.update();
  }
  if (water && !governor.spec.still && q.get('seastep') !== 'off') water.advance(WATER_DT);
  draw(0);
  dirty = false;
  await gpuDone();
  compiled.first = pipelineCount() - before;
  mark('first-frame');
  lastCompile = compiled;
  void canvas.offsetWidth; // the transparent state must have been styled once for the fade to run
  canvas.style.opacity = '1';
  loopOn = true;
  if (document.visibilityState !== 'hidden') renderer.setAnimationLoop(tick);

  // ---- checks
  /** three counts a frame once per animation frame; frames drawn back to back each need their own count. */
  const newFrame = (): void => {
    renderer.info.reset();
    (renderer as unknown as { _nodes?: { nodeFrame?: { update: () => void } } })._nodes?.nodeFrame?.update();
  };

  const info = (): IslandInfo => ({
    id: def.id,
    backend,
    tier: governor.tier,
    rateLock: governor.lock,
    stride: governor.stride,
    displayHz: governor.displayHz,
    canvas: [canvas.width, canvas.height],
    scene: [Math.max(1, Math.floor(canvas.width * (scaleCanvas ? 1 : frame.scale))), pictureHeight()],
    css: [cssW, cssH],
    pixelRatio: pixelRatio(),
    drawCalls,
    triangles,
    depth: shared.depth,
    antialias: frame.antialias === 'msaa' ? 'msaa 4x' : frame.antialias,
    postAA: governor.postAA,
    start: governor.start,
    floor: governor.floor,
    floorLock: governor.floorLock,
    shadowMap: light.sun.shadow.mapSize.x,
    toneMapping: def.light?.tone === 'neutral' ? 'Khronos neutral' : 'ACES filmic',
    exposure: renderer.toneMappingExposure,
    sky: sky ? { source: night ? 'night' : (mapUrl ?? 'stops'), sun: [light.sun.color.r, light.sun.color.g, light.sun.color.b, light.sun.intensity] } : null,
    near: camera.near,
    far: camera.far,
    view: rig.view(),
    memory: {
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      renderTargets: renderer.info.memory.renderTargets,
      programs: renderer.info.memory.programs,
    },
    contexts: contextsMade(),
    frames,
    ground: patches ? { kind: 'patches', ...patches.info() } : { kind: def.ground ? 'own' : 'mesh' },
    pipelines: { ...lastCompile, now: pipelineCount(), buildMs: Math.round(frame.compileMs.build), waitMs: Math.round(frame.compileMs.wait) },
  });

  const handle: IslandHandle = {
    ctx,
    governor,
    info,
    onPick: (fn) => {
      pickers.add(fn);
      return () => pickers.delete(fn);
    },
    setView: (v) => {
      letGo();
      rig.setView(v);
      dirty = true;
    },
    setCamera: (c) => {
      letGo();
      rig.setFree(c.position, c.target, c.fov, c.roll);
      dirty = true;
    },
    pose: () => rig.pose(),
    setPose: (p) => {
      letGo();
      const ok = rig.setPose(p);
      dirty = true;
      return ok;
    },
    ...(door ? { descend, ascend, arrival: () => arrived, match } : {}),
    setAntialias: (aa, coverage) => frame.setAntialias(aa, compileAll, coverage).then(() => {
      dirty = true;
      return frame.antialias;
    }),
    pause: () => {
      paused = true;
      governor.reset();
    },
    resume: () => {
      paused = false;
      last = 0;
      lastDrawn = 0;
      governor.reset();
    },
    clock: () => t,
    setClock: (to, state) => {
      if (!Number.isFinite(to)) return;
      t = to;
      seaTime = to; // the sea steps by the time passed since its last step: none for the jump itself
      for (const [name, v] of Object.entries(state ?? {})) kept.get(name)?.set(v);
      dirty = true;
    },
    clockState: () => Object.fromEntries([...kept].map(([name, k]) => [name, k.get()])),
    readTone: (x, y, w, h) => {
      if (disposed) return Promise.resolve(null);
      dirty = true;
      return frame.readTone(x / cssW, y / cssH, (x + w) / cssW, (y + h) / cssH);
    },
    pending: () => {
      let n = 0;
      for (const fn of pendings) n += Math.max(0, fn() || 0);
      return n;
    },
    detail: () => ({ max: detailMax, lifted: [...lifted] }),
    bench: async (n = 120, o: BenchOptions = {}) => {
      const was = paused;
      paused = true;
      const v = rig.view();
      const p0 = rig.pose();
      const mode = o.mode ?? 'serial';
      const move = o.move ?? 'auto';
      const times: number[] = [];
      const script: number[] = [];
      // the audit's instrument (tools/page-checks/audit-spy.mjs) takes each bench frame as one frame
      const spy = (window as unknown as { __islandBenchFrame?: (k: number | 'end') => void }).__islandBenchFrame;
      const place = (k: number): void => {
        if (move === 'auto' && !v.free) rig.setView({ az: v.az + k * 0.05 });
        else if (move === 'turn') rig.setPose({ heading: p0.heading + k * (o.step ?? 0.5) });
        else if (move === 'fly') {
          const h = (p0.heading * Math.PI) / 180;
          const d = k * (o.step ?? 0.25);
          rig.setPose({ eye: [p0.eye[0] - Math.sin(h) * d, p0.eye[1], p0.eye[2] - Math.cos(h) * d] });
        }
      };
      // on WebGPU the pipelined bench keeps two frames in flight, as a swap chain does; WebGL2 has no such wait
      let inFlight: Promise<void> | null = null;
      const submitted = (): Promise<void> => {
        const b = renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone: () => Promise<void> } } };
        return backend === 'webgpu' && b.device ? b.device.queue.onSubmittedWorkDone() : Promise.resolve();
      };
      let tStart = 0;
      // a few frames first, so pipelines and the shadow map are in place
      for (let k = -6; k < n; k++) {
        if (k === 0) tStart = performance.now();
        if (k >= 0) spy?.(k);
        place(k + 6);
        newFrame();
        const t0 = performance.now();
        // a bench frame carries what a 60 Hz frame carries: two steps of the sea (island time stands still, or with
        // `clock` moves on by 1/60, the sea with it, so what moves by the island's time is drawn moving)
        if (o.clock) t += 1 / 60;
        else water?.advance(1 / 60);
        draw(1 / 60);
        const t1 = performance.now();
        if (mode === 'serial') await gpuDone();
        else if (backend === 'webgpu') {
          const done = submitted();
          if (inFlight) await inFlight;
          inFlight = done;
        } else if (k % 4 === 3) await gpuDone();
        if (k >= 0) {
          times.push(performance.now() - t0);
          script.push(t1 - t0);
        }
      }
      if (inFlight) await inFlight;
      await gpuDone();
      const total = performance.now() - tStart;
      spy?.('end');
      if (move === 'auto' && !v.free) rig.setView({ az: v.az });
      else if (move !== 'auto' && move !== 'still') rig.setPose(p0);
      paused = was;
      dirty = true;
      const r3 = (x: number): number => Math.round(x * 1000) / 1000;
      const stats = (a: number[]): { median: number; p95: number; min: number; max: number } => {
        const s = a.slice().sort((x, y) => x - y);
        const at = (f: number): number => s[Math.min(s.length - 1, Math.floor(s.length * f))];
        return { median: r3(at(0.5)), p95: r3(at(0.95)), min: r3(s[0]), max: r3(s[s.length - 1]) };
      };
      return { frames: n, ...stats(times), mode, move, perFrame: r3(total / n), script: stats(script) };
    },
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      renderer.setAnimationLoop(null);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      dprQuery?.removeEventListener('change', onDpr);
      stopTierWatch();
      stopDetailWatch();
      if (labDoor) window.removeEventListener('keydown', onLabKey);
      holdDescent = null;
      flight?.done();
      flight = null;
      layer?.remove();
      shot?.img.remove();
      matchShot?.remove();
      rig.detach();
      if (noteTimer !== null) clearTimeout(noteTimer);
      note?.remove();
      governor.dispose();
      for (const fn of disposeHooks) {
        try {
          fn();
        } catch (e) {
          console.error(e);
        }
      }
      frameHooks.clear();
      viewHooks.clear();
      pickers.clear();
      frame.dispose();
      const seen = new Set<Material>();
      world.traverse((o) => {
        const m = o as Mesh;
        // every Sprite shares one geometry of three's own: freeing it would break the next island's sprites
        if (!(o as { isSprite?: boolean }).isSprite) m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          if (!seen.has(mat)) {
            seen.add(mat);
            mat.dispose();
          }
        }
      });
      light.dispose();
      sky?.dispose();
      scene.fogNode = null;
      scene.environment = null;
      scene.clear();
      canvas.remove();
      canvas.style.transition = '';
      forgetTextures();
      if (mounted === handle) mounted = null;
    },
  };
  return handle;
}

/** Lab (?relief=test): sand ripples 12 cm apart and a centimetre high on low ground, for checking relief. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const testRelief = (g: any): any => {
  const p = g.position;
  const phase = p.x.mul(0.8).add(p.z.mul(0.6)).mul((2 * Math.PI) / 0.12).add(g.noise(2.5).r.mul(6));
  return sin(phase).mul(0.006).mul(float(1).sub(smoothstep(2, 4, g.height))).mul(float(1).sub(smoothstep(0.1, 0.25, g.steep)));
};
