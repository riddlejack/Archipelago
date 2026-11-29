// THE SCREENS' BROADCAST (November 6, 2026; with the square dressed, square-dress.ts, and the crowd, probe-crowd.ts).
// At a papal Mass the giant screens before the colonnade carry the Vatican's live pictures; on the island they stood
// dark (Jack, November 5: "There's always something magical that we can add to any given page"; October 8: "the
// potential for Easter eggs that we could put in here with all the people in the crowd"). Now the island films
// itself: the square drawn again from a broadcast camera into a small picture, shown on both screens as an LED wall.
//
// THE CAMERAS AND THE CUT. Three cameras, cut every 8 to 12 s on the procession's own clock (probe-procession.ts,
// 200 s; ORDER below), so the screens show the procession arriving and the altar as it happens, and a cut falls at
// the clock's turn, where the column starts again from the obelisk:
//   altar  the scaffold's camera by the Braccio di Costantino (square-dress.ts TV_CAMERAS[0], his -003), a long lens on
//          the altar under its canopy while the column is down the aisle, on the head of the procession once it is at
//          the steps (followed up them, and standing at the dais), and once the column standing up the steps;
//   wide   high on the axis's line beyond the square's mouth (off the island, 28 m south of the axis so the obelisk
//          stands right of the aisle and not over the altar), the square up to the sagrato and the façade, a slow push;
//   close  the roof camera (TV_CAMERAS[1]: on its riser by the stand on the north corridor's roof, DSC_7159, 20 m up
//          and 53 m north of the axis, looking between the saints over the balustrade), a long lens on the cardinals in the
//          aisle (the first rank of them still on the paving), or on the head of the procession before they reach it,
//          followed as they walk, a little room ahead of them.
// What a shot holds is chosen as it comes on air and kept through it; its framing is then a smooth function of the
// clock (a slow push, a follow at the column's walk: about a degree a second at most). No words, no logos. The camera
// on air turns its head to its shot (the scaffold's and the roof's).
//
// THE PICTURE. PICTURE pixels (the screens' 9 by 4.9 m in proportion), scene-linear in a half-float target with four
// samples and its mips, drawn with the frame's own lights and sky. Shown on each screen's face (a plane just over the
// dark face square-dress.ts draws) as the LED wall's light: emissive, under the panel's own dark sheen of the
// overcast sky, the colour a little washed (WASH) and below the lit stone's (GAIN), so it reads as a screen in
// daylight and not as a lamp. The LED pitch is the picture's pixel: close to (a texel over five device pixels) each
// LED is a round dot of its texel's colour on black; from the crowd's distance on the dots are box-filtered to their
// mean (gone by a texel of 2.5 device pixels, before their pitch could beat against the screen's), and the picture is
// read through its mips (no moire, no shimmer). Upright and not mirrored from either side: the face's u runs to the
// right of someone facing it (SCREEN_FACE).
//
// WHAT IT COSTS, AND WHEN (Jack's bar: nothing idle or out of view).
//  - Drawn only while a screen faces the island's camera, is in its frustum and covers more than MIN_AREA device
//    pixels of the picture drawn; otherwise nothing is drawn and the screens keep their last picture.
//  - At most RATE[tier] updates a second (12 at tiers 0 and 1, 8 at 2, 4 at 3), counted in drawn frames' time, and down
//    to half that on a screen under FULL_AREA device pixels; at the floor and at the still the last picture is held
//    (one is drawn at first sight, so the screens are never blank).
//  - The shadows are the frame's: the draw runs inside ctx.shadows.slabOnly (light.ts), the slab's map read and no map
//    drawn, as the sea bed's bake does (water/bedbake.ts); a frame whose slab map is owed draws the picture on the next.
//  - The crowd is not gathered for it: probe-crowd.ts's STATIC VIEW shows the cells in the broadcast camera's view at
//    the static levels (the distant people, the far chairs; not the branches) for this draw alone and puts the states
//    and the meshes back, so the island's camera's levels, its slack and its sends are as they were. Nor is the plant
//    kit asked again: its trees are left out of the picture and the dressing's planted things drawn as soft crowns
//    of their size and colour (standIns).
//  - Its pipelines and render objects are made in the reveal's compile (ctx.forCompile), unseen, so its first update
//    makes nothing; one camera object for every shot, so there is one set of them.
//  - The picture fades in over FADE s from its first draw. The intro's hand-over pose (holy-cities 6.34,2.55,129.02
//    h9.7 p2.0 f32) has neither screen in view, so the hand-over draws nothing new.
// ?screens=dark: the screens as they were (no picture, nothing drawn, no frame hook; def.ts does not load this file).
// Lab: ?shot=altar|wide|close holds that camera on air, framed as its shot would be now; ?shotcam=px,py,pz,tx,ty,tz,fov
// the picture from there; __holyCities.broadcast.png() is the picture itself.
import { Color, CylinderGeometry, DataUtils, DepthTexture, FloatType, HalfFloatType, IcosahedronGeometry, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardNodeMaterial, PerspectiveCamera, PlaneGeometry, RenderTarget, Vector2, Vector3, Vector4, type Object3D } from 'three/webgpu';
import { Fn, dot, float, floor, fract, fwidth, length, max, mix, mx_noise_float, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { sceneSize } from '../renderer';
import type { IslandContext, TslNode } from '../types';
import { POT_RIM } from './plants';
import type { CrowdInfo } from './probe-crowd';
import { SCREENS, SCREEN_FACE, TV_HEAD, screenFrame, type DressInfo, type TvCamera } from './square-dress';
import type { Kind as Kind2, Stand } from './trees';

/** The picture's pixels: 528 by 288, the screens' 9 by 4.9 m (1.837) to within a quarter of a percent. */
const PICTURE: [number, number] = [528, 288];
/** Updates a second by the governor's tier (0..3); the floor and the still hold the last picture. */
const RATE = [12, 12, 8, 4];
/** A screen covering fewer device pixels than this (of the picture drawn) is not drawn for. */
const MIN_AREA = 64;
/** The device pixels a screen covers from which the picture is drawn at the tier's full rate; under them the rate
 *  falls with the screen's width, to SMALL of it (a screen 500 px across: the full rate; 250 px: half). One picture
 *  costs about 3 to 5 ms of the frame it is drawn in (CPU 1.1 to 1.7 ms; it draws 4.8 to 5.7 M triangles, most of
 *  them the colonnade's and the dome's instanced parts, which three culls whole): drawn less often where it is
 *  small, the frame's mean pays less where nobody could see the steps. */
const FULL_AREA = 250000, SMALL = 0.5;
/** Seconds the picture takes to come up from dark at its first draw. */
const FADE = 1.2;
/** The LED wall's light against the scene's (its picture's) light, and how much of its colour it keeps (the rest its
 *  grey): a screen in daylight, under the stone's whites and a little washed. */
const GAIN = 0.88, WASH = 0.86;
/** An LED's radius, in the picture's pixels, and the footprints (texels a device pixel) over which the dots go to
 *  their mean: all dots under DOTS[0], none over DOTS[1]. */
const LED_R = 0.36, DOTS = [0.2, 0.4] as const;
/** The wide's eye: off the island beyond the square's mouth (site along 150, 28 m south of the axis, 24 m up), so the
 *  obelisk stands right of the aisle and not over the altar. */
const WIDE_EYE = new Vector3(-28, 24, 300);

type Kind = 'altar' | 'wide' | 'close';
/** The running order over the procession's period: where each shot starts on its clock (s), the shot, and its
 *  variant. 10, 11, 9, 12 and 8 s, four times over: 200 s. */
const ORDER: [number, Kind, number][] = [
  [0, 'wide', 0], [10, 'altar', 0], [21, 'close', 0], [30, 'wide', 0], [42, 'altar', 0],
  [50, 'close', 0], [60, 'wide', 0], [71, 'close', 0], [80, 'altar', 0], [92, 'wide', 0],
  [100, 'close', 0], [110, 'altar', 0], [121, 'close', 0], [130, 'altar', 0], [142, 'wide', 0],
  [150, 'altar', 0], [160, 'close', 0], [171, 'wide', 0], [180, 'altar', 1], [192, 'close', 0],
];
/** Site metres along the axis to world z (frame.ts SLAB). */
const Z0 = 150;
const RAD = Math.PI / 180;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** PLANTED: each kind of the dressing's planted things as the picture shows it (square-dress.ts's stands): the crown's
 *  colour, its half-widths and half-height against the stand's height, its middle's height, and a trunk's. */
const PLANTED: Partial<Record<Kind2, { colour: number; r: [number, number]; mid: number; lift?: number; trunk?: number }>> = {
  sapling: { colour: 0x4a5439, r: [0.19, 0.4], mid: 0.58 },
  shrub: { colour: 0x34502a, r: [0.47, 0.45], mid: 0.48, lift: POT_RIM },
  olive: { colour: 0x6b7656, r: [0.46, 0.27], mid: 0.66, trunk: 0.52 },
  heap: { colour: 0x67714f, r: [1.3, 0.5], mid: 0.2 },
  bush: { colour: 0x4a5439, r: [0.45, 0.5], mid: 0.4 },
};

/**
 * The planted things for the picture alone. The plant kit's trees (plants.ts) are chosen for the island's camera: the
 * kit leaves out every tree beyond its view and thins the rest for its pixels, and asking it again for the broadcast
 * camera would choose and send them twice a picture. So the picture draws the dressing's own (the box balls on their
 * pots, the young olives down the steps' strips, the olive trees, the heaps of branches) as soft crowns of their
 * colour, mottled, the size of each stand (PLANTED), and leaves the kit's out. Two instanced draws, shown only while
 * the picture is drawn; nothing of the mapped trees is in a shot.
 */
function standIns(stands: Stand[]): Mesh[] {
  const kept = stands.filter((st) => PLANTED[st.kind]);
  const crownGeo = new IcosahedronGeometry(1, 2);
  const mottle = Fn(() => {
    const n: TslNode = mx_noise_float(positionWorld.mul(2.6)).mul(0.3).add(mx_noise_float(positionWorld.mul(7.1)).mul(0.15));
    return vec3(n.add(0.85));
  })();
  const crownMat = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  crownMat.colorNode = mottle;
  const crowns = new InstancedMesh(crownGeo, crownMat, Math.max(1, kept.length));
  const withTrunk = kept.filter((st) => PLANTED[st.kind]!.trunk);
  const trunks = new InstancedMesh(new CylinderGeometry(1, 1.25, 1, 7, 1, true), new MeshStandardNodeMaterial({ color: 0x4f4133, roughness: 0.9, metalness: 0 }), Math.max(1, withTrunk.length));
  const M = new Matrix4(), C = new Color();
  kept.forEach((st, k) => {
    const p = PLANTED[st.kind]!;
    M.makeRotationY(st.yaw).scale(new Vector3(p.r[0] * st.h, p.r[1] * st.h, p.r[0] * st.h * (st.kind === 'heap' ? 0.75 : 1)));
    M.setPosition(st.x, st.y + (p.lift ?? 0) + p.mid * st.h, st.z);
    crowns.setMatrixAt(k, M);
    crowns.setColorAt(k, C.set(p.colour));
  });
  withTrunk.forEach((st, k) => {
    const t = PLANTED[st.kind]!.trunk! * st.h;
    trunks.setMatrixAt(k, M.makeScale(0.13, t, 0.13).setPosition(st.x, st.y + t / 2, st.z));
  });
  crowns.count = kept.length;
  trunks.count = withTrunk.length;
  const out = [crowns, trunks];
  out.forEach((m, k) => {
    m.name = `broadcast.planted.${k ? 'trunks' : 'crowns'}`;
    m.castShadow = false;
    m.receiveShadow = true;
    m.visible = false;
    m.computeBoundingSphere();
  });
  return out as unknown as Mesh[];
}

export interface BroadcastInfo {
  picture: [number, number];
  /** pictures drawn since mount, the last one's CPU ms and the most, the shot on air, the largest screen's device
   *  pixels this frame, the updates a second in force (0: holding) */
  stats: () => { updates: number; ms: number; msMax: number; shot: string; area: number; rate: number; fade: number };
  /** (lab) the picture read back: its mean scene-linear colour, and the share of its pixels with any light */
  probe: () => Promise<{ mean: number[]; lit: number }>;
  /** (lab) the picture as a PNG data URL */
  png: () => Promise<string>;
  /** (lab) one picture's cost, ms: n drawn back to back, each awaited to the GPU's completion */
  time: (n?: number) => Promise<{ median: number; min: number; cpu: number }>;
}

/** The screens' broadcast (the head of this file): mounted with the dressed square and the crowd, unless the address
 *  says ?screens=dark (def.ts). */
export function addBroadcast(ctx: IslandContext, dress: DressInfo, crowd: CrowdInfo, trees: Object3D | null): BroadcastInfo {
  const { renderer, scene } = ctx;
  const main = ctx.camera as PerspectiveCamera;
  const proc = crowd.procession;
  const [W, H] = PICTURE;

  // ---- the target: scene-linear, four samples, its mips made after each draw
  const target = new RenderTarget(W, H, { type: HalfFloatType, samples: 4, depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  // THE PICTURE'S OWN RENDER OBJECTS, THE SCENE PASS'S PIPELINES. three keys its render objects by (object, material,
  // render context, pass), and a render context by the target's attachments and the MRT in force, not by the camera:
  // a target like the scene pass's (half float, four samples) shared the scene pass's render objects, so each picture
  // swapped their camera, and one drawn before the slab's map was first drawn left them bound to a depth texture three
  // then made again ("Destroyed texture used in a submit"). First built, the picture was drawn under an MRT of its own,
  // which gave it its own render objects but also its own shaders and pipelines: 119 more at the island's mount, which
  // the intro's film waits for (2.8 s later; orchestrator-5's gate, November 6). Now it is drawn as the scene pass is
  // (no MRT, the same attachments: so the same shaders and pipelines, made once) under a pass of its own
  // (BROADCAST_PASS, three's passId), which keeps its render objects apart.
  // AT THE SCENE PASS'S DEPTH. three keys a render context by the attachments, the MRT and how deep in render() calls
  // the draw is, and the scene pass is drawn one call down (from inside the output's quad: RenderPipeline, then
  // PassNode.updateBefore). Drawn from the top, the picture had a context of its own (in the materials' cache keys), so
  // each material was built again for it, and each instanced mesh, whose matrices are a buffer named by its node's id,
  // got shaders of its own: 85 more pipelines at the mount (cd7d5ce1: 293 against 208 with the screens dark). So the
  // draw is made at SCENE_DEPTH (three's private _callDepth, set for the call and put back).
  target.texture.name = 'output';
  const BROADCAST_PASS = 'broadcast';
  const SCENE_DEPTH = 1;
  const depthOf = renderer as unknown as { _callDepth: number };
  // (a float depth texture, as the mirror's: under WebGL2 the multisampled depth is resolved into it, and it must be
  // the 32-bit float buffer renderer.ts makes for reversed-z)
  target.depthTexture = new DepthTexture(W, H);
  target.depthTexture.type = FloatType;
  ctx.onDispose(() => target.dispose());

  // ---- the broadcast camera: one object for every shot (one set of render objects), the island camera's depth scheme
  const cam = new PerspectiveCamera(10, W / H, 0.3, 4000);
  cam.name = 'broadcast camera';
  cam.coordinateSystem = main.coordinateSystem;
  (cam as unknown as { _reversedDepth: boolean })._reversedDepth = (main as unknown as { _reversedDepth: boolean })._reversedDepth;
  cam.layers.mask = main.layers.mask;
  cam.updateProjectionMatrix();

  // ---- the LED wall's face over each screen
  const tex = texture(target.texture);
  const uFade = uniform(0);
  const led = new MeshStandardNodeMaterial({ color: 0x0b0e12, roughness: 0.38, metalness: 0 });
  led.emissiveNode = Fn(() => {
    // the picture as three samples this target, read with the face's v (up its height) turned over: read as it lies
    // it stood on its head on both backends (seen on WebGPU and on WebGL2, three r186)
    const st: TslNode = vec2(uv().x, float(1).sub(uv().y));
    const p: TslNode = st.mul(vec2(W, H));
    // texels under one device pixel, and how far the LEDs are drawn as dots (1) or as their mean (0)
    const fw: TslNode = max(fwidth(p.x), fwidth(p.y));
    const dots: TslNode = float(1).sub(smoothstep(DOTS[0], DOTS[1], fw));
    // a round LED in each texel, its edge as wide as a pixel, normalised so its mean over the texel is 1
    const d: TslNode = length(fract(p).sub(0.5));
    const edge: TslNode = max(fw, 0.02).mul(0.5);
    const dot1: TslNode = float(1).sub(smoothstep(float(LED_R).sub(edge), float(LED_R).add(edge), d)).mul(1 / (Math.PI * LED_R * LED_R));
    const mask: TslNode = mix(float(1), dot1, dots);
    // near: each LED its own texel's colour; farther, the picture through its mips
    const sharp: TslNode = tex.sample(floor(p).add(0.5).div(vec2(W, H))).level(float(0));
    const soft: TslNode = tex.sample(st);
    const c: TslNode = vec3(mix(soft, sharp, dots));
    const grey: TslNode = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(vec3(grey), c, WASH).mul(GAIN).mul(mask).mul(uFade);
  })();
  const F = SCREEN_FACE;
  const faceGeo = new PlaneGeometry(F.x1 - F.x0, F.y1 - F.y0);
  const planes = SCREENS.map((_, k) => {
    const m = new Mesh(faceGeo, led);
    m.name = `broadcast.screen.${k}`;
    m.matrixAutoUpdate = false;
    m.matrix.fromArray(screenFrame(k)).multiply(new Matrix4().makeTranslation((F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2, F.z + 0.004));
    m.castShadow = false;
    m.receiveShadow = true;
    ctx.world.add(m);
    return m;
  });
  ctx.onDispose(() => faceGeo.dispose());

  // ---- each screen's face in the world, for the test of whether the island's camera sees it
  const faces = SCREENS.map((_, k) => {
    const M = new Matrix4().fromArray(screenFrame(k));
    const corners = [[F.x0, F.y0], [F.x1, F.y0], [F.x1, F.y1], [F.x0, F.y1]].map(([x, y]) => new Vector3(x, y, F.z).applyMatrix4(M));
    const centre = new Vector3((F.x0 + F.x1) / 2, (F.y0 + F.y1) / 2, F.z).applyMatrix4(M);
    const normal = new Vector3(0, 0, 1).transformDirection(M);
    return { corners, centre, normal };
  });
  const vp = new Matrix4(), clip = new Vector4(), drawn = new Vector2(), toEye = new Vector3();
  /** The most device pixels of the picture drawn that a screen facing the island's camera covers (0: none in view). */
  const onScreen = (): number => {
    main.updateMatrixWorld();
    vp.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse);
    sceneSize(renderer, drawn);
    let most = 0;
    for (const f of faces) {
      if (toEye.setFromMatrixPosition(main.matrixWorld).sub(f.centre).dot(f.normal) <= 0) continue;
      const xs: number[] = [], ys: number[] = [];
      let behind = false, left = 0, right = 0, below = 0, above = 0, beyond = 0;
      for (const q of f.corners) {
        clip.set(q.x, q.y, q.z, 1).applyMatrix4(vp);
        if (clip.x < -clip.w) left++;
        if (clip.x > clip.w) right++;
        if (clip.y < -clip.w) below++;
        if (clip.y > clip.w) above++;
        if (clip.w <= 1e-3) behind = true;
        else {
          xs.push((clip.x / clip.w) * 0.5 * drawn.x);
          ys.push((clip.y / clip.w) * 0.5 * drawn.y);
        }
        if (clip.w <= 0) beyond++;
      }
      if (left === 4 || right === 4 || below === 4 || above === 4 || beyond === 4) continue;
      // a corner behind the eye: the face reaches past it, so it is large in view
      if (behind) return Infinity;
      let area = 0;
      for (let i = 0; i < 4; i++) area += xs[i] * ys[(i + 1) % 4] - xs[(i + 1) % 4] * ys[i];
      most = Math.max(most, Math.abs(area) / 2);
    }
    return most;
  };

  // ---- the shots
  const heads: TvCamera[] = dress.cameras;
  const lab = ctx.query.get('shot');
  const held: Kind | null = lab === 'altar' || lab === 'wide' || lab === 'close' ? lab : null;
  /** The shot on air at clock c: its entry in ORDER, and how far through it (0..1). */
  const onAir = (c: number): { kind: Kind; variant: number; start: number; u: number; index: number } => {
    let i = ORDER.length - 1;
    while (i > 0 && ORDER[i][0] > c) i--;
    const start = ORDER[i][0], end = i + 1 < ORDER.length ? ORDER[i + 1][0] : proc.period;
    return { kind: held ?? ORDER[i][1], variant: held ? 0 : ORDER[i][2], start, u: clamp01((c - start) / (end - start)), index: i };
  };
  /** Site along of rank r's middle now. */
  const along = (r: number): number => proc.rank(r)[2] - Z0;
  /** The close's subject for a shot that started with the column so: the first rank of cardinals on the aisle's paving
   *  within the roof camera's reach (50 to 122 m west of the obelisk; it stands at 142, 53 m north), else the head, else the
   *  last rank. */
  const subjectFor = (): number => {
    for (let r = proc.firstCardinal; r < proc.ranks; r += 3) {
      const a = along(r);
      if (a <= -50 && a >= -122) return r;
    }
    const h = along(0);
    return h <= -30 && h >= -122 ? 0 : proc.ranks - 1;
  };
  let subject = 0, subjectShot = -1, follow = false;
  // (lab: ?shotcam=px,py,pz,tx,ty,tz,fov, the picture from there, world metres and degrees, for trying a vantage)
  const lab3 = (ctx.query.get('shotcam') ?? '').split(',').map(Number);
  const labCam = lab3.length === 7 && lab3.every(Number.isFinite) ? lab3 : null;
  const target3 = new Vector3(), eye = new Vector3(), lens = new Vector3(...TV_HEAD.lens);
  /** Turn a station's head toward t and give back its lens's front, the broadcast's eye. */
  const aimHead = (h: TvCamera, t: Vector3): Vector3 => {
    const dx = t.x - h.pivot[0], dy = t.y - h.pivot[1], dz = t.z - h.pivot[2];
    h.head.rotation.set(Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    h.head.updateMatrix();
    h.head.updateMatrixWorld();
    return eye.copy(lens).applyMatrix4(h.head.matrixWorld);
  };
  /** The broadcast camera framed for the shot on air now; the name of the shot. */
  const frame = (): string => {
    const c = proc.clock();
    const s = onAir(c);
    let fov = 10;
    if (s.kind === 'wide') {
      eye.copy(WIDE_EYE);
      target3.set(0, 15, -18);
      fov = 10.6 * (1 - 0.06 * s.u);
    } else if (s.kind === 'altar') {
      // what it holds is chosen as the shot comes on air and kept through it: the altar under its canopy while the
      // column is down the aisle, else the head of the column, followed up the steps (and standing at the dais)
      if (subjectShot !== s.index) follow = along(0) <= -118;
      if (s.variant === 1) {
        // the column standing up the steps to the altar
        target3.set(0, 8.4, -7);
        fov = 15 * (1 - 0.04 * s.u);
      } else if (follow) {
        const [hx, hy, hz] = proc.rank(0);
        // a little room ahead of them, toward the altar
        target3.set(hx, hy + 1.5, hz - 2);
        fov = 8 * (1 - 0.04 * s.u);
      } else {
        // the altar and its canopy filling the picture, the seated clergy at its sides (November 6: the 13 degree frame
        // was half the sagrato's empty paving under it)
        target3.set(0, 11.8, -13.4);
        fov = 10 * (1 - 0.06 * s.u);
      }
      aimHead(heads[0], target3);
    } else {
      // the subject is chosen as the shot comes on air, and kept through it
      if (subjectShot !== s.index) subject = subjectFor();
      const [x, y, z] = proc.rank(subject);
      // their mitres and palms over the crowd, a little room ahead of them (they walk west, to -z): 9 m of height, a few
      // ranks of the column and the seats either side (at 4.4 m the seated crowd beside them filled the picture at the
      // static view's distant level, rows of blocks with diamond heads a third of the picture high; the proxy's walk
      // of f47b2af4, November 6)
      target3.set(x, y + 1.5, z - 1);
      aimHead(heads[1], target3);
      fov = (2 * Math.atan(4.5 / eye.distanceTo(target3))) / RAD;
    }
    if (labCam) {
      eye.set(labCam[0], labCam[1], labCam[2]);
      target3.set(labCam[3], labCam[4], labCam[5]);
      fov = labCam[6];
    }
    cam.position.copy(eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(target3);
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    subjectShot = s.index;
    return s.kind;
  };

  // ---- the planted things in the picture (PLANTED, at the head of this file)
  const planted = standIns(dress.stands);
  for (const m of planted) ctx.world.add(m);
  ctx.onDispose(() => {
    for (const m of planted) {
      m.geometry.dispose();
      (m.material as MeshStandardNodeMaterial).dispose();
    }
  });

  // ---- the draw: the slab's shadow map alone, the crowd as its static levels show it, the screens' own faces hidden
  // (lab: ?broadcastcrowd=0 leaves the crowd out of the picture, for weighing its share of the cost)
  const noCrowd = ctx.query.get('broadcastcrowd') === '0';
  const draw = (all: boolean): boolean => {
    const run = (): void => {
      for (const p of planes) p.visible = false;
      for (const m of planted) m.visible = true;
      const treesShown = trees?.visible ?? false;
      if (trees) trees.visible = false;
      const wasTarget = renderer.getRenderTarget();
      const wasMRT = renderer.getMRT();
      const wasFn = renderer.getRenderObjectFunction();
      const base = wasFn ?? renderer.renderObject;
      const autoClear = renderer.autoClear;
      try {
        renderer.setRenderTarget(target);
        renderer.setMRT(null);
        renderer.setRenderObjectFunction(((object: Object3D, sc: unknown, camera: unknown, geometry: unknown, material: unknown, group: unknown, lightsNode: unknown, clipping: unknown, passId: string | null) =>
          (base as unknown as (...a: unknown[]) => void).call(renderer, object, sc, camera, geometry, material, group, lightsNode, clipping, passId ? `${BROADCAST_PASS}-${passId}` : BROADCAST_PASS)) as never);
        renderer.autoClear = true;
        const once = (): void => {
          const depth = depthOf._callDepth;
          depthOf._callDepth = SCENE_DEPTH - 1;
          try {
            renderer.render(scene, cam);
          } finally {
            depthOf._callDepth = depth;
          }
        };
        // (the crowd's branches left out: their far cards are made for the island's far views, and under these
        // long lenses stood over the heads as big pale flags)
        if (crowd.staticView) crowd.staticView(all ? null : cam, once, noCrowd ? 'none' : false);
        else once();
      } finally {
        renderer.autoClear = autoClear;
        renderer.setRenderObjectFunction(wasFn as never);
        renderer.setMRT(wasMRT);
        renderer.setRenderTarget(wasTarget);
        for (const p of planes) p.visible = true;
        for (const m of planted) m.visible = false;
        if (trees) trees.visible = treesShown;
      }
    };
    if (!ctx.shadows.slabOnly) {
      run();
      return true;
    }
    return ctx.shadows.slabOnly(run);
  };

  // made in the reveal's compile, unseen (frustum culling is off there, so one draw makes every object's), once the
  // compile's frame has drawn the slab's map: the first call comes before any frame (the compile's `pre`), when
  // three has not yet made the map's depth texture as a target, and a draw reading it made it as a plain texture
  // that the map's first draw then made again under the picture's bindings
  let compiles = 0;
  ctx.onDispose(ctx.forCompile(() => {
    if (compiles++ === 0) return;
    frame();
    const owed = ctx.sun.shadow.needsUpdate;
    ctx.sun.shadow.needsUpdate = false;
    try {
      draw(true);
    } finally {
      ctx.sun.shadow.needsUpdate = owed;
    }
  }));

  // ---- every drawn frame: the shot on air (and its camera's head), and a picture when one is due and seen
  const stats = { updates: 0, ms: 0, msMax: 0, shot: '', area: 0, rate: 0, fade: 0 };
  let since = Infinity;
  let first = false;
  ctx.onFrame((dt) => {
    since += dt;
    if (first && uFade.value < 1) uFade.value = Math.min(1, uFade.value + dt / FADE);
    stats.fade = uFade.value;
    // the shot on air, and its camera's head turned to it (a few matrices), whether or not a picture is drawn
    stats.shot = frame();
    const area = onScreen();
    stats.area = Number.isFinite(area) ? Math.round(area) : -1;
    const g = ctx.governor;
    const hold = !ctx.detailMax && (g.spec.still || g.floor);
    // the tier's rate, and on a screen smaller than FULL_AREA less, down to half (SMALL)
    const small = Number.isFinite(area) ? Math.min(1, Math.max(SMALL, Math.sqrt(area / FULL_AREA))) : 1;
    const rate = ctx.detailMax ? Infinity : hold ? 0 : RATE[Math.min(g.tier, RATE.length - 1)] * small;
    stats.rate = rate === Infinity ? 0 : +rate.toFixed(1);
    if (area < MIN_AREA) return;
    if (first && (hold || since + 0.004 < 1 / rate)) return;
    const t0 = performance.now();
    if (!draw(false)) return;
    const ms = performance.now() - t0;
    stats.ms = +ms.toFixed(2);
    stats.msMax = Math.max(stats.msMax, stats.ms);
    stats.updates++;
    since = 0;
    first = true;
  });

  const probe = async (): Promise<{ mean: number[]; lit: number }> => {
    const px = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H)) as Float32Array | Uint16Array;
    const f = px instanceof Uint16Array ? (v: number) => DataUtils.fromHalfFloat(v) : (v: number) => v;
    const sum = [0, 0, 0];
    let lit = 0;
    const b = px.BYTES_PER_ELEMENT, row = px.length === W * H * 4 ? W * 4 : (Math.ceil((W * 4 * b) / 256) * 256) / b;
    for (let y = 0; y < H; y++)
      for (let k = y * row; k < y * row + W * 4; k += 4) {
        for (let c = 0; c < 3; c++) sum[c] += f(px[k + c]);
        if (f(px[k]) + f(px[k + 1]) + f(px[k + 2]) > 0.01) lit++;
      }
    const n = W * H;
    return { mean: sum.map((v) => +(v / n).toFixed(4)), lit: +(lit / n).toFixed(3) };
  };
  /** (lab) the picture as a PNG data URL, at the island's exposure, clipped, sRGB: for looking at the shots */
  const png = async (): Promise<string> => {
    const px = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, W, H)) as Float32Array | Uint16Array;
    const f = px instanceof Uint16Array ? (v: number) => DataUtils.fromHalfFloat(v) : (v: number) => v;
    // (WebGPU's read-back rows are padded to 256 bytes; WebGL2's are not)
    const b = px.BYTES_PER_ELEMENT, row = px.length === W * H * 4 ? W * 4 : (Math.ceil((W * 4 * b) / 256) * 256) / b;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        for (let c = 0; c < 4; c++) img.data[(y * W + x) * 4 + c] = c === 3 ? 255 : Math.round(255 * Math.pow(Math.min(1, Math.max(0, f(px[y * row + x * 4 + c]) * ctx.exposure)), 1 / 2.2));
    g.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  };
  /** (lab) one picture's cost: n pictures of the shot on air drawn back to back, each awaited to the GPU's completion;
   *  the median and the least ms, and the CPU's median */
  const time = async (n = 30): Promise<{ median: number; min: number; cpu: number }> => {
    const device = (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone: () => Promise<void> } } }).device;
    const all: number[] = [], cpu: number[] = [];
    for (let k = 0; k < n; k++) {
      const t0 = performance.now();
      frame();
      draw(false);
      cpu.push(performance.now() - t0);
      await device?.queue.onSubmittedWorkDone();
      all.push(performance.now() - t0);
    }
    const med = (a: number[]): number => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2);
    return { median: med(all), min: +Math.min(...all).toFixed(2), cpu: med(cpu) };
  };
  return { picture: PICTURE, stats: () => ({ ...stats }), probe, png, time };
}
