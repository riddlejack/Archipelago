// His family on horseback in the Wyoming room's ride (November 6, 2026; bead site-q7y). Lab page: wyoming-riders.astro.
// Jack, of the island: "If we could have my family (my sister, my stepmom, my dad, the people who are prominently
// featured in the photographs), and then model out our horses and have us kind of walking through this area, I think
// that'd be awesome." (docs/ideation/2026-10-08-islands-review-2.verbatim.md:76); and of every page, "There's always
// something magical that we can add to any given page." (2026-11-05-launch-day-recording-and-site-review:161).
//
// WHO AND WHAT. The island's own file (islands/wyoming/riders.ts, read only here): the wrangler, his mother, his
// brother, his sister, Jack, his father, in that order (his frames of 9 August 2025, 0809-015 and -019), each horse in
// its coat and each rider dressed from his frames, the father's chestnut paint last; the Sketchfab horse with its own
// four-beat walk baked into a bone texture, the MakeHuman riders, 5.5 m apart at 1.15 m/s, the clip run on the ground
// covered so no hoof slides. riders.bin is the island's file (the same bytes, fetched once). The coats, the dress, the
// bake of the walk and the materials are COPIED from riders.ts (COATS, RIDERS, bakeWalk, dressTexture, skinner,
// makeMaterials: not exported there), with three changes: the island's light (creek.ts lightOn, its uniforms not
// reachable from the room) is its formula with the ground's default uniforms (ground.ts makeUniforms) and the room's
// sun; the descent's screen door is gone (the room has no descent); and every fragment is tested against the room's
// own sage (below). partGeometry, RIDERS_URL and SPEED are imported.
//
// WHERE (N43, November 6). ON THE TRACK. Jack, of the first version, which kept them in the open stretch's sage: "the
// whole point of this left side section ... is that it is the trail that we would be riding on. So I would expect us
// to not be in the middle in the sagebrush. I'd expect us to be on the left" (2026-11-06-morning-review, shot 14: his
// loop round the rail's whole column over the pale dust). So the file rides the riders' track, the worn dust under
// the rail that runs the page down (lab/_wyoming-room.ts, the trail), single file up its middle (a slow meander of
// about 20 px about it, 1.2 m inside its shoulders at the least), the whole ride long: out from under the ride's
// lowest photograph by the track (the gate and the four riders: by its left edge, inside its height, so nothing of a
// horse is cut in the open), up the page, west, toward the river and the range as his frames from the saddle look
// (0809-015 "Riders ahead in the dust": we see them from behind, as he did), past every row of the ride, through the
// open stretch at its head, and in under the photograph over it (the river's last row) by its left edge. At the
// room's own scale (100 CSS px a metre at both of his screens: a horse 60 px across on a track about 300 px wide).
// The rail's words lie over them as they pass (the rail is fixed at the window's left; its ink is the page's,
// _ink.ts). The canvas is the file's own height (2.5 windows of page at the most) and the track's width, laid in the
// page: its place on the page follows the file's lead on the file's own clock (whole device pixels), never the
// scroll, so it moves with the page on the compositor as everything there does. ?famWhere=stretch: in the open
// stretch's sage, as before. The phone (and ?trail=0): no track (the rail stacks over the page and the photographs
// are the window's width), so the open stretch is the one ground they can be seen whole on: the stretch, as before.
//
// ONE WORLD. They walk THROUGH the room's sage, not over it: every fragment of horse, rider and dust is tested against
// the room's own height layer for the strips under it (_wyoming-room-wind.ts: how tall each pixel stands over the bare
// ground under the parallel lens, from the strip's two depth draws), copied into a texture of this canvas's columns
// and the page's rows round it (a pass on the engine's device, again when the canvas leaves them). Under a parallel
// lens a surface's height over the bare ground along a pixel's ray orders it in depth, so a crown in front hides a
// horse's legs exactly where the island would (the track's shoulders, the ends). Their shadows: each part flattened
// onto the ground along the sun (the horse's own silhouette, its legs stepping), at the sage shade's strength, drawn
// once where parts overlap.
//
// THE CLOCK (the two-rate rule). What is in the canvas moves on its own clock, never with the scroll. They walk
// whenever they are within 60% of a window of the view, and wait only while they are further. MEETING (track): where
// the window is over the ride and no rider is near it, the file is put where the visitor meets it without hunting:
// on a cut (a hash jump, a jump of over 1.2 windows, a chapter card's glide: the window's whole picture changes) in
// the window with the lead a third of the way down; on a scroll, just out of the window on the side it is heading
// (below on the way down: they come up to meet you; above on the way up: you catch them up); on the first mount, and
// for a reader who stays put once the last has gone in under the photograph, just under the window, and never
// higher than 0.75 of a window under the ride's head (coming down from the river he meets them coming up at "The
// ride", not going in at its top). Not again within REST (10) s of one of them being in the window, but at once when the scroll
// turns. On the way up, never a file whose lead is within 5.5 m of its end.
// Reduced motion: they stand where they are met (in the window).
//
// THE TOY (N44, November 6). Jack: "the horses completely stop dead in their tracks when you hover over them or when
// you click in a section ... it looked like they were just frozen, they weren't moving. So, we gotta fix that". They
// never stop. The rider nearest the pointer (within 1.5 m of his picture, the pointer moved in the last 6 s, or a tap)
// turns his head to it and looks up, with a nod, and raises his right arm and waves (two waves, 2.1 s: the arm by its
// dress kinds turned about his shoulder; at 60 px a horse a turn of the head alone did not read); his horse shakes its
// head and turns it a little toward the pointer, walking a step slower for a beat (0.78 of its pace at the least,
// 1.6 s); every horse keeps the file's spacing. He looks while the pointer is near and moving (3.5 s on a still one),
// over the shoulder on its side when it is behind him, then back at the trail; one greeting each 5 s.
// ?famHello=file: the whole file looks up in turn from him outward (0.35 s apart), he alone waving; ?famHello=halt:
// the old toy (the file halts on the lead, for comparison).
//
// Switches: ?family=0 off (the page's own switch, photography/wyoming/_page.ts); ?famWhere=stretch; ?famHello=file|halt; ?famwave=old (the wave
// before E24: the arm by a cut 1.0 units right of the middle, its hand left on the horn);
// ?famT=<s> hold the clock with the lead s seconds along (checks); ?famShadow=0; ?famOcc=0 (drawn over the sage, for
// comparison); ?famDust=0; ?famSun=<k> the sun's strength on them; ?famSky=<k> the fill's. Their sound (W1: the hooves,
// a snort now and then, the greeting's rings and snort) is the room sound's, sound/scenes/wyoming-riders.ts (?famhooves=0).
import {
  AnimationMixer, Color, DataTexture, InterleavedBuffer, InterleavedBufferAttribute, DoubleSide, DynamicDrawUsage, FloatType, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LessEqualDepth, LinearSRGBColorSpace, Matrix4, NotEqualStencilFunc, ReplaceStencilOp, Mesh, MeshBasicNodeMaterial, HalfFloatType, NodeMaterial, NoToneMapping, QuadMesh, NearestFilter, NoColorSpace, OrthographicCamera, PlaneGeometry,
  Quaternion, RedFormat, RenderTarget, RGBAFormat, Scene, SkinnedMesh, UnsignedByteType, Vector3, Vector4, WebGPURenderer,
  type AnimationClip, type Texture,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Discard, Fn, If, attribute, cameraPosition, clamp, cos, cross, dot, float, floor, fract, int, ivec2, length, max, mix, mod, normalLocal,
  normalize, normalWorld, positionLocal, positionWorld, pow, renderOutput, screenCoordinate, screenUV, select, sin, smoothstep, step, texture, textureLoad,
  uniform, uniformArray, uv, vec2, vec3,
} from 'three/tsl';
import { partGeometry, RIDERS_URL, SPEED } from '../../islands/wyoming/riders';
import { dropSource, soundSource } from '../../islands/touches/sources';
import { cue } from '../../sound/cue';

/* eslint-disable @typescript-eslint/no-explicit-any */
type N = any;
type RGB = [number, number, number];
const RAD = Math.PI / 180;

// ---- COPIED from islands/wyoming/riders.ts (the file's coats and dress, in its order; see its head for the frames)
const lin = (c: RGB): RGB => c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as RGB;
interface Coat { body: RGB; points: RGB; pointShare: number; paint: number; socks: [number, number, number, number]; blaze: number; mane: RGB }
const COATS: Coat[] = [
  { body: [178, 138, 88], points: [28, 22, 18], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0, mane: [26, 21, 18] },
  { body: [104, 52, 28], points: [24, 19, 16], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 0.8, mane: [24, 19, 16] },
  { body: [126, 62, 32], points: [26, 20, 17], pointShare: 1, paint: 0, socks: [0, 0, 0, 0], blaze: 1, mane: [30, 22, 18] },
  { body: [36, 28, 24], points: [24, 20, 18], pointShare: 1, paint: 0, socks: [0.5, 0, 0, 0.6], blaze: 1, mane: [20, 17, 15] },
  { body: [150, 78, 38], points: [150, 78, 38], pointShare: 0, paint: 0, socks: [0, 0, 0, 0.8], blaze: 0.8, mane: [170, 100, 55] },
  { body: [128, 66, 34], points: [128, 66, 34], pointShare: 0, paint: 1, socks: [1, 1, 1, 0.7], blaze: 1, mane: [150, 120, 95] },
];
interface Over { kind: 'vest' | 'shirt'; colour: RGB; plaid: [RGB, number] | null }
interface Dress { skin: RGB; shirt: RGB; plaid: [RGB, number] | null; jeans: RGB; boots: RGB; hat: RGB | null; hair: RGB; tail: boolean; long: boolean; over: Over | null; glasses: boolean; short: boolean; woman: boolean }
const SKIN: RGB = [205, 152, 120], JEANS: RGB = [58, 72, 104], BOOTS: RGB = [88, 58, 38];
const NONE = { tail: false, long: false, over: null, glasses: false, short: false, plaid: null, woman: false };
const RIDERS: Dress[] = [
  { ...NONE, skin: [190, 138, 104], shirt: [214, 220, 206], plaid: [[158, 176, 158], 0.5], jeans: JEANS, boots: BOOTS, hat: [226, 220, 204], hair: [120, 92, 60], over: { kind: 'vest', colour: [22, 102, 122], plaid: null } },
  { ...NONE, skin: SKIN, shirt: [30, 30, 32], jeans: [44, 50, 70], boots: BOOTS, hat: [50, 44, 40], hair: [196, 170, 120], long: true, woman: true, over: { kind: 'shirt', colour: [134, 132, 130], plaid: [[62, 62, 66], 0.7] } },
  { ...NONE, skin: SKIN, shirt: [56, 56, 62], plaid: [[150, 150, 156], 0.6], jeans: JEANS, boots: [40, 30, 26], hat: null, hair: [74, 52, 36] },
  { ...NONE, skin: SKIN, shirt: [56, 166, 182], plaid: [[150, 212, 224], 0.45], jeans: JEANS, boots: BOOTS, hat: [204, 166, 108], hair: [176, 140, 92], tail: true, glasses: true, woman: true },
  { ...NONE, skin: SKIN, shirt: [96, 104, 88], jeans: JEANS, boots: BOOTS, hat: null, hair: [74, 56, 40] },
  { ...NONE, skin: SKIN, shirt: [30, 30, 33], jeans: JEANS, boots: [40, 30, 26], hat: [28, 27, 28], hair: [70, 55, 45], glasses: true, short: true },
];
const COUNT = RIDERS.length;
const SPACING = 5.5, PHASES = 100, CROWN = 0.66, SHEEN = 0.08;
/** (G1) the coat's sheen lobe: power 10 drew a soft disc on the black horse's rump; ?famsheen=old keeps it */
const SHEEN_POW = 40;
const OLD_SHEEN = typeof location !== 'undefined' && new URLSearchParams(location.search).get('famsheen') === 'old';
const KEYS = ['cBody', 'cPoints', 'cSocks', 'cMane', 'rSkin', 'rShirt', 'rJeans', 'rBoots', 'rHat', 'rHair', 'flags', 'rOver', 'rPlaid', 'rOPlaid', 'flags2'] as const;
type Key = (typeof KEYS)[number];
const DRAWS: [string, string[]][] = [['horse', ['horse']], ['hair', ['hair']], ['tack', ['saddle', 'bridle']],
  ['rider', ['rider', 'hat', 'ponytail', 'over', 'long', 'glasses', 'reins', 'rider_f', 'hat_f', 'over_f', 'glasses_f']]];
const MAN_ONLY = [0, 1, 3, 5];
const WOMAN_FROM = 7;

// ---- the room's
/** metres the strips' height layer holds (_wyoming-room-wind.ts HMAX; square-root coded in r8) */
const HMAX = 3;
/** the island's ground uniforms' defaults (islands/wyoming/ground.ts makeUniforms) */
const SUN_E: RGB = [3.6, 3.4, 3.1], SKY_E: RGB = [0.45, 0.56, 0.75], GROUND_E: RGB = [0.06, 0.05, 0.04];
/** (stretch) metres beyond the visible stretch the path runs at each end (under the photographs) */
const OVER = 4.5;
/** (stretch) how far the canvas runs on under the photographs above and below the stretch, CSS px */
const UNDER = 160;
/** (stretch) seconds of sage between passes */
const GAP = 14;
/** (stretch) the share of the stretch the lead is put at when a visitor arrives to an empty stretch */
const MEET = 0.62;
/** the planar shadow's strength (the sage shade's, measured on the strips: the dust in a crown's shade is about 0.55 of the sunlit) */
const SHADOW = 0.42;
/** (track) the file's reach on the page above its frontmost rider's ground point (his horse's head, his hat and their
 *  shadows up the page) and below its last (the tail, the dust drifting east), and room for a horse a little behind, CSS px */
const TOPR = 250, BOTR = 220, SLACK = 140;
/** (track) rows of the sage's heights kept beyond the canvas, so they are copied again only every few seconds, CSS px */
const OCC_PAD = 520;
/** (track) seconds after the file was last near the window before it is put again where a scrolling visitor meets it */
const REST = 10;
/** the toy: how near the pointer must be to a rider's picture, metres; how long a still pointer is looked at, s */
const REACH = 1.5, STILL = 3.5;

export interface FamilyOptions {
  /** the room's hooks (lab/_wyoming-room.ts __room) */
  room: any;
  /** the page's switches */
  q?: URLSearchParams;
}
export interface Family {
  ready: Promise<void>;
  info: () => Record<string, unknown>;
  /** checks: hold the clock with the lead t seconds' walk along the path (null lets go) and draw */
  hold: (t: number | null) => Promise<void>;
  /** checks: put the lead's ground point at the page's y (document CSS px; on the track) and hold the clock (null lets go) */
  put: (y: number | null) => Promise<void>;
  /** checks: ms of GPU one frame of the riders costs (median of n, each to the queue's end) */
  bench: (n?: number) => Promise<{ ms: number; base: number; n: number }>;
  snap: (box?: [number, number, number, number]) => Record<string, unknown>;
  /** checks: a red test plane through a fresh renderer (see rooms-fixes-a-2) */
  selftest: (tm: number, inGround: boolean, dev: boolean, op?: { lin?: boolean; aa?: boolean; alpha?: boolean; wait?: boolean; manual?: boolean }) => Promise<Record<string, unknown>>;
  dispose: () => void;
}

let mounted: Family | null = null;

/** The ride's open stretch on the page: the column between the photographs above and below it, CSS px in the strips'
 *  frame (the room's ride element), and the title's box. Null where there is none. */
function stretch(rideEl: HTMLElement): { x0: number; x1: number; y0: number; y1: number; title: DOMRect | null; colL: number; colR: number } | null {
  const open = document.querySelector<HTMLElement>('[data-slot="open-ride"]');
  if (!open) return null;
  const base = rideEl.getBoundingClientRect();
  const r = open.getBoundingClientRect();
  if (r.height <= 0) return null;
  let y0 = r.top, y1 = r.bottom;
  // the photographs' edges: the last above the stretch's middle and the first below it (the stretch ends where they begin)
  const mid = (r.top + r.bottom) / 2;
  for (const f of document.querySelectorAll<HTMLElement>('figure.photo')) {
    const b = f.getBoundingClientRect();
    if (b.height <= 0 || b.right < r.left || b.left > r.right) continue;
    if (b.bottom <= mid) y0 = Math.max(y0, b.bottom); else if (b.top >= mid) y1 = Math.min(y1, b.top);
  }
  const t = document.querySelector<HTMLElement>('[data-wy-title]')?.getBoundingClientRect() ?? null;
  const off = (d: DOMRect | null): DOMRect | null => (d ? new DOMRect(d.left - base.left, d.top - base.top, d.width, d.height) : null);
  return { x0: r.left - base.left, x1: r.right - base.left, y0: Math.round(y0 - base.top), y1: Math.round(y1 - base.top), title: off(t), colL: r.left - base.left, colR: r.right - base.left };
}

type TrailAt = (y: number) => { xl: number; xr: number; on: number };
/** (N43) The track's line through the ride, page px in the strips' frame, from its start to its end: out from under the
 *  ride's lowest photograph by the track (by its left edge, inside its height), up the track's middle, and in under the
 *  photograph over the ride's head by its left edge. With the canvas's columns: from 110 px left of the line to the
 *  photographs' left edge (anything of a horse past it is under a photograph). Null where there is no track there. */
function trackLine(rideEl: HTMLElement, trailAt: TrailAt | undefined): { pts: [number, number][]; x0: number; x1: number; hi: number; top: number; bot: number; head: number } | null {
  const ride = document.getElementById('ride');
  if (!ride || !trailAt) return null;
  const base = rideEl.getBoundingClientRect(), R = ride.getBoundingClientRect();
  const top = R.top - base.top, bot = R.bottom - base.top;
  if (trailAt((top + bot) / 2).on < 0.5) return null;
  const ph = [...document.querySelectorAll<HTMLElement>('figure.photo')].map((f) => {
    const b = f.getBoundingClientRect();
    return { l: b.left - base.left, t: b.top - base.top, b: b.bottom - base.top, h: b.height };
  }).filter((p) => p.h > 0 && p.l > 300 && p.l < 440);
  // the photograph over the ride's head (the river's last row, by the track) and the ride's lowest by it, each tall
  // enough to hide a horse whole (its head 2.5 m up the page from its feet, its tail 0.9 m down)
  const above = ph.filter((p) => p.b <= top + 60 && p.h >= 420).sort((a, b) => b.b - a.b)[0];
  const below = ph.filter((p) => p.t >= top && p.t < bot && p.h >= 420).sort((a, b) => b.t - a.t)[0];
  if (!above || !below || below.t - above.b < 2000) return null;
  const edge = Math.min(above.l, below.l);
  // the track's middle (its two shoulders' mean, the far one held at the photographs' edge), and a slow meander
  let c0 = 0, nC = 0;
  for (let y = above.b; y < below.t; y += 97) { const T = trailAt(y); c0 += (T.xl + Math.min(T.xr, edge)) / 2; nC++; }
  c0 /= Math.max(1, nC);
  const mid = (y: number): number => {
    const T = trailAt(y), l = T.xl + 120, r = Math.min(T.xr, edge) - 120;
    const m = c0 + 13 * Math.sin(y / 530 + 1.3) + 7 * Math.sin(y / 223 + 0.4);
    return r > l ? Math.max(l, Math.min(r, m)) : m;
  };
  const pts: [number, number][] = [];
  // out from under the lowest photograph: left across its edge fast, then up onto the track (the tangents meet)
  const S: [number, number] = [below.l + 130, below.t + Math.min(380, below.h - 110)];
  const y1 = below.t - 220;
  for (let i = 0; i <= 24; i++) { const u = i / 24, e = 1 - (1 - u) * (1 - u), y = S[1] + (y1 - S[1]) * u; pts.push([S[0] + (mid(y) - S[0]) * e, y]); }
  // up the track's middle
  const y2 = above.b + 280;
  for (let y = y1 - 40; y > y2; y -= 40) pts.push([mid(y), y]);
  // in under the photograph over the ride's head: up the track, then right across its edge
  const E: [number, number] = [above.l + 130, above.b - Math.min(330, above.h - 110)];
  for (let i = 0; i <= 24; i++) { const u = i / 24, e = u * u, y = y2 + (E[1] - y2) * u; pts.push([mid(y) + (E[0] - mid(y)) * e, y]); }
  let lo = Infinity, hi = 0;
  for (const [x, y] of pts) if (y < y1 && y > y2) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  return { pts, x0: Math.max(0, Math.floor(lo - 110)), x1: Math.ceil(edge), hi, top: E[1], bot: S[1], head: top };
}

export function mountFamily(o: FamilyOptions): Family | null {
  if (mounted) return mounted;
  const q = o.q ?? new URLSearchParams(location.search);
  if (q.get('family') === '0') return null;
  const room = o.room;
  const ctx = room?.handle?.ctx;
  const device = (ctx?.renderer as any)?.backend?.device;
  const rideEl = room?.pieces?.[0]?.el?.parentElement as HTMLElement | undefined;
  if (!ctx || !device || !rideEl || !room.wind?.pieces) return null;
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const info0 = room.info();
  const ppm: number = info0.ppm, P = info0.PITCH * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  const SH: number = info0.SH;
  const W = window.innerWidth;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOLD0 = q.has('famT') ? num('famT', 0) : null;
  const OCC = num('famOcc', 1) !== 0, SHADOWS = num('famShadow', 1) !== 0, DUST = num('famDust', 1) !== 0;
  const HELLO = (['file', 'halt'] as const).find((k) => k === q.get('famHello')) ?? 'turn';
  // the strips' frame on the page (the document's px): the pointer's and the window's place in it
  const base0 = rideEl.getBoundingClientRect();
  const rideTop = base0.top + window.scrollY, rideLeft = base0.left + window.scrollX;
  /** the ground frame: x north, y up, z east, metres, origin the strips' frame's top left on the ground (y = 0) */
  const toGround = (px: number, py: number): [number, number] => [px / ppm, py / (ppm * sinP)];

  // ---- the path, page px in the strips' frame
  const line = W >= 960 && q.get('famWhere') !== 'stretch' ? trackLine(rideEl, room.trailAt) : null;
  const TRACK = !!line;
  // the sun at his minute (the island's): from the ground toward it, in this frame (the island's world axes: x north,
  // z east), and where it lays the shadow of a point 2.4 m up (a hat): north (the page's right) and east (down it)
  const sd = ctx.sunDirection as Vector3;
  const sun = new Vector3(sd.x, Math.max(0.15, sd.y), sd.z).normalize();
  const offN = (-sun.x * 2.4) / sun.y, offE = (-sun.z * 2.4) / sun.y;
  // (track) the file's reach on the page: at least TOPR and BOTR, more where a low sun lays the shadows further
  const topR = Math.max(TOPR, 215 + Math.max(0, -offE) * ppm * sinP), botR = Math.max(BOTR, 150 + Math.max(0, offE) * ppm * sinP * 0.6);
  let pathPx: [number, number][];
  let cx0: number, cw: number, ch: number, cyFix = 0;
  if (line) {
    pathPx = line.pts;
    // (and on right past the photographs' edge where a shadow on the track would reach further: under a photograph
    // it is hidden, in an open stretch it lies on the sage)
    cx0 = line.x0; cw = Math.max(line.x1, Math.ceil(line.hi + 45 + Math.max(0, offN) * ppm)) - line.x0;
    ch = Math.ceil((COUNT - 1) * SPACING * ppm * sinP + topR + botR + SLACK);
  } else {
    // (stretch, as before) up the column from under the photograph below to under the row above, a gentle bend
    // west-north-west; clear of the title's box by a horse's width
    const S = stretch(rideEl);
    if (!S || S.y1 - S.y0 < 200) return null;
    const colW = S.colR - S.colL;
    const narrow = W < 960;
    let xA = S.colL + colW * (narrow ? 0.42 : 0.13), xB = S.colL + colW * (narrow ? 0.62 : 0.27);
    if (S.title) {
      const tMid = S.title.top + S.title.height / 2, f = (S.y1 - tMid) / (S.y1 - S.y0);
      const need = S.title.right + 75, at = xA + (xB - xA) * f;
      if (at < need && !narrow) { xA += need - at; xB += need - at; }
    }
    const yA = S.y1 + OVER * ppm * sinP, yB = S.y0 - OVER * ppm * sinP;
    // the canvas: the stretch between the photographs, from a horse's width left of the path to its shadow's reach right,
    // and on under the photographs by UNDER px either side (rooms-fixes-a-2: wherever their edges settle)
    cx0 = Math.max(Math.floor(S.colL), Math.floor(Math.min(xA, xB) - 170));
    cw = Math.min(Math.ceil(S.colR), Math.ceil(Math.max(xA, xB) + 300)) - cx0;
    cyFix = S.y0 - UNDER; ch = S.y1 + UNDER - cyFix;
    pathPx = [];
    for (let i = 0; i <= 64; i++) {
      const u = i / 64, e = u * u * (3 - 2 * u);
      pathPx.push([xA + (xB - xA) * (0.35 * u + 0.65 * e) + Math.sin(u * Math.PI * 1.6) * 0.18 * ppm, yA + (yB - yA) * u]);
    }
  }
  const path = pathPx.map(([x, y]) => toGround(x, y));
  const S0 = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) S0[i] = S0[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const LP = S0[path.length - 1];
  const at = (s: number, out: [number, number]): [number, number] => {
    const c = Math.min(Math.max(s, 0), LP);
    let lo = 0, hi = path.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S0[m] <= c) lo = m; else hi = m; }
    const f = (c - S0[lo]) / Math.max(1e-6, S0[hi] - S0[lo]);
    out[0] = path[lo][0] + (path[hi][0] - path[lo][0]) * f; out[1] = path[lo][1] + (path[hi][1] - path[lo][1]) * f;
    return out;
  };
  /** the distance along the path at a page y (the path runs up the page: s grows as y falls); before its start negative */
  const sAtY = (py: number): number => {
    const n = pathPx.length;
    if (py >= pathPx[0][1]) return -(py - pathPx[0][1]) / (ppm * sinP);
    if (py <= pathPx[n - 1][1]) return LP + (pathPx[n - 1][1] - py) / (ppm * sinP);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pathPx[m][1] >= py) lo = m; else hi = m; }
    const f = (pathPx[lo][1] - py) / Math.max(1e-6, pathPx[lo][1] - pathPx[hi][1]);
    return S0[lo] + (S0[hi] - S0[lo]) * f;
  };
  // (stretch) the share of the path on the stretch (between the photographs' edges)
  const sIn = TRACK ? 0 : OVER * 1.0, sOut = TRACK ? LP : LP - OVER;
  const CYCLE = (LP + 2.5 + SPACING * (COUNT - 1)) / SPEED + GAP;

  // ---- the canvas, in the strips' frame, over them; (track) moved down the page with the file on its own clock
  const canvas = document.createElement('canvas');
  canvas.dataset.family = TRACK ? 'track' : 'stretch';
  let cy = cyFix;
  canvas.style.cssText = `position:absolute;left:${cx0}px;top:0;width:${cw}px;height:${ch}px;pointer-events:none;z-index:1;transform:translate3d(0px,${cy}px,0px)${TRACK ? ';will-change:transform' : ''}`;
  rideEl.appendChild(canvas);
  const BW = Math.round(cw * dpr), BH = Math.round(ch * dpr);

  const src = ctx.renderer as any;
  const renderer = new WebGPURenderer(q.get('famOwn') === '1' ? { canvas, alpha: true, antialias: true } : { canvas, device, alpha: true, antialias: true } as any);
  renderer.setPixelRatio(dpr);
  renderer.setSize(cw, ch, false);
  renderer.toneMappingExposure = src.toneMappingExposure;
  renderer.setClearColor(new Color(0, 0, 0), 0);
  // THE OUTPUT PASS BY HAND (rooms-fixes-a-2, November 6). In the room, three's own output pass (the scene drawn into
  // its framebuffer target, then tone-mapped and sRGB-encoded onto the canvas) left the canvas empty, for ANY
  // WebGPURenderer on the page, on its own device or the engine's: a test plane drew 0 px through it, 28,400 px into a
  // render target and 28,400 px straight onto the canvas with a linear output, while on a bare page all three drew.
  // So the renderer writes linear (no framebuffer target), the scene goes into a target of this module's own, and a
  // quad of its own tone-maps and encodes that target onto the canvas: three's pass (NodeManager.getOutputNode), the
  // same arithmetic, by hand. ?famOut=three: three's own pass, for comparison.
  const OWN_OUT = q.get('famOut') !== 'three';
  const outRT = OWN_OUT ? new RenderTarget(BW, BH, { type: HalfFloatType, samples: 4, stencilBuffer: true, generateMipmaps: false }) : null;
  const outQuad = outRT ? new QuadMesh(new NodeMaterial()) : null;
  if (outRT && outQuad) {
    (outQuad.material as NodeMaterial).fragmentNode = renderOutput(texture(outRT.texture, screenUV), src.toneMapping, src.outputColorSpace);
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
  } else {
    renderer.toneMapping = src.toneMapping;
    renderer.outputColorSpace = src.outputColorSpace;
  }
  const present = (sc: Scene = scene, k: OrthographicCamera = cam): void => {
    if (!outRT || !outQuad) { renderer.render(sc, k); return; }
    renderer.setRenderTarget(outRT);
    renderer.render(sc, k);
    renderer.setRenderTarget(null);
    outQuad.render(renderer);
  };
  const scene = new Scene();
  // the lens: the room's (parallel, 45 degrees down, looking west); its frustum the canvas's, its place 100 m back
  // along its ray from the canvas's top left on the ground (so the depths stay 100 m wherever the canvas is: a lens
  // slid along its up alone put the ground more than 141 m down the page behind it)
  const cam = new OrthographicCamera(0, cw / ppm, 0, -ch / ppm, 0.1, 400);
  cam.position.set(0, 100 * sinP, 100 * cosP);
  cam.up.set(0, cosP, -sinP);
  cam.lookAt(0, 0, 0);
  const lens = (): void => {
    cam.position.set(cx0 / ppm, 100 * sinP, cy / (ppm * sinP) + 100 * cosP);
    cam.updateMatrixWorld();
  };
  lens();

  const sunReal = vec3(sun.z, sun.x, sun.y); // (east, north, up), as the materials' normals are
  const U = {
    sunE: uniform(new Vector3(...SUN_E).multiplyScalar(num('famSun', 1))),
    skyE: uniform(new Vector3(...SKY_E).multiplyScalar(num('famSky', 1))),
    groundE: uniform(new Vector3(...GROUND_E)),
    /** device rows from the sage's heights' first row to the canvas's */
    occOff: uniform(0),
  };
  /** creek.ts lightOn's formula, the deck's share left out (the room's ground is drawn in the clear) */
  const light = (nReal: N, lit: N): N => {
    const nl = max(dot(nReal, sunReal), 0);
    const lean = normalize(vec3(sunReal.xy.mul(-0.45), 1));
    const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
    return U.sunE.mul(nl.mul(lit)).add(hemi).mul(1 / Math.PI);
  };

  // ---- the sage's heights under the canvas: the strips' height layers copied into one texture of the canvas's columns
  // and the page's rows from oy0 (track: OCC_PAD more rows than the canvas, most of them up the page, where it goes)
  const OH = TRACK ? ch + OCC_PAD : ch;
  const OBH = Math.round(OH * dpr);
  const occRT = new RenderTarget(BW, OBH, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: false });
  occRT.texture.minFilter = occRT.texture.magFilter = NearestFilter;
  const occTex = occRT.texture;
  let oy0 = TRACK ? -1e9 : cyFix;
  const NK = Math.ceil(OH / SH) + 2;
  const copied = new Map<number, any>();
  let occPipe: any = null, occBuf: any = null, occReady = false;
  const OCC_WGSL = /* wgsl */ `
struct U { off: vec2f, lim: vec2f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var hgt: texture_2d<f32>;
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy) + vec2i(u.off);
  let d = vec2i(textureDimensions(hgt));
  if (p.x < 0 || p.y < 0 || p.x >= d.x || p.y >= d.y) { return vec4f(1.0); }
  return vec4f(textureLoad(hgt, p, 0).r, 0.0, 0.0, 1.0);
}`;
  /** copy what has changed: each strip under the rows kept whose height layer is new (or gone: its rows say "hidden") */
  const syncOcc = (): boolean => {
    const target = (renderer.backend as any).get(occTex)?.texture;
    if (!target) return false;
    const G = (globalThis as any).GPUBufferUsage;
    if (!occPipe) {
      const mod = device.createShaderModule({ code: OCC_WGSL });
      occPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'v' }, fragment: { module: mod, entryPoint: 'f', targets: [{ format: 'r8unorm' }] }, primitive: { topology: 'triangle-list' } });
      occBuf = device.createBuffer({ size: 256 * NK, usage: G.UNIFORM | G.COPY_DST });
    }
    const kTop = Math.floor(oy0 / SH), kBot = Math.floor((oy0 + OH - 1) / SH);
    let changed = false;
    const todo: { k: number; t: any }[] = [];
    for (let k = kTop; k <= kBot; k++) {
      const L = room.wind.pieces.get(k), p = room.pieces[k];
      const t = L && L.hgt && p?.state === 'done' ? L.hgt : null;
      const key = t ? `${L.readyAt}` : null;
      const was = copied.get(k);
      if (was && was.t === t && was.key === key) continue;
      copied.set(k, { t, key });
      todo.push({ k, t });
      changed = true;
    }
    if (!changed) return occReady;
    const enc = device.createCommandEncoder();
    const view = target.createView();
    // (the first copy clears to "hidden": where no strip is drawn yet nothing of them shows)
    if (!occReady) { const pass = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }] }); pass.end(); }
    for (const { k, t } of todo) {
      const r0 = Math.max(0, Math.round((k * SH - oy0) * dpr)), r1 = Math.min(OBH, Math.round(((k + 1) * SH - oy0) * dpr));
      if (r1 <= r0) continue;
      const pass = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
      pass.setScissorRect(0, r0, BW, r1 - r0);
      if (t) {
        const slot = ((k - kTop) % NK) * 256; // (a uniform binding's offset: 256-aligned)
        device.queue.writeBuffer(occBuf, slot, new Float32Array([Math.round(cx0 * dpr), Math.round((oy0 - k * SH) * dpr), 0, 0]));
        const bind = device.createBindGroup({ layout: occPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: occBuf, offset: slot, size: 16 } }, { binding: 1, resource: t.createView() }] });
        pass.setPipeline(occPipe); pass.setBindGroup(0, bind); pass.draw(3);
      }
      pass.end();
    }
    // (a strip not drawn: its rows cleared to hidden)
    for (const { k, t } of todo) {
      if (t) continue;
      const r0 = Math.max(0, Math.round((k * SH - oy0) * dpr)), r1 = Math.min(OBH, Math.round(((k + 1) * SH - oy0) * dpr));
      if (r1 <= r0) continue;
      const pass = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: { r: 1, g: 0, b: 0, a: 1 }, loadOp: 'load', storeOp: 'store' }] });
      pass.setScissorRect(0, r0, BW, r1 - r0);
      pass.end();
    }
    device.queue.submit([enc.finish()]);
    occReady = true;
    return true;
  };
  /** the fragment dropped where the room's sage stands taller along its ray than the fragment does over the ground */
  const occlude = (colour: N, lift = 0.04): N => Fn(() => {
    if (OCC) {
      const o = (textureLoad(occTex, ivec2(screenCoordinate.xy.add(vec2(0, U.occOff)))) as N).x;
      If(o.mul(o).mul(HMAX).greaterThan(positionWorld.y.add(lift)), () => { Discard(); });
    }
    return colour;
  })();
  /** (the shadows) dropped only where no strip is drawn yet: on the phone's arrival they lay on the plain olive before
   *  the sage came, the riders themselves hidden (a shadow lies on the ground, so a crown does not hide it here) */
  const unpainted = (colour: N): N => Fn(() => {
    if (OCC) {
      const o = (textureLoad(occTex, ivec2(screenCoordinate.xy.add(vec2(0, U.occOff)))) as N).x;
      If(o.greaterThan(0.996), () => { Discard(); });
    }
    return colour;
  })();

  // ---- the file: instances (iA: x, y, z, heading; iB: slope, the clip's phase, rider index, unused) and each rider's
  // pose (his look's yaw and pitch, his horse's toss and turn of the head, radians), a uniform array by rider
  const iA = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const iB = new InstancedBufferAttribute(new Float32Array(COUNT * 4), 4).setUsage(DynamicDrawUsage);
  const poses = Array.from({ length: COUNT }, () => new Vector4());
  const waves = Array.from({ length: COUNT }, () => new Vector4());
  const pose: Pose = { arr: uniformArray(poses, 'vec4'), arr2: uniformArray(waves, 'vec4'), pivot: uniform(new Vector3()), neck: null, arm: null, rig: null };
  const WAVE_OLD = q.get('famwave') === 'old';
  const meshes: Mesh[] = [], geos: InstancedBufferGeometry[] = [], mats: MeshBasicNodeMaterial[] = [], texs: Texture[] = [];
  let stride = 0.91, triangles = 0, ready = false;
  const group = new Group();
  scene.add(group);

  // ---- the dust: soft puffs from the hooves, drifting east on the wind from the west, gone in about 3 s
  const PUFFS = 96;
  const dA = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage); // x, y, z, size
  const dB = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage); // opacity
  const puffs = Array.from({ length: PUFFS }, () => ({ live: false, x: 0, z: 0, t: 0, life: 3, s: 0.3, k: 0.1, vx: 0, vz: 0 }));
  let puffNext = 0;
  const dustGeo = new InstancedBufferGeometry();
  {
    const g = new PlaneGeometry(1, 1);
    dustGeo.index = g.index; dustGeo.setAttribute('position', g.attributes.position); dustGeo.setAttribute('uv', g.attributes.uv);
    dustGeo.setAttribute('dA', dA); dustGeo.setAttribute('dB', dB); dustGeo.instanceCount = 0;
  }
  const dustMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  {
    // a puff faces the lens: its quad in the lens' plane (right = north, up = the lens' up), at its place
    const right = vec3(1, 0, 0), up = vec3(0, cosP, -sinP);
    const lay = Fn(() => {
      const a = attribute('dA', 'vec4') as N, pl = positionLocal.toVar() as N;
      positionLocal.assign(a.xyz.add(right.mul(pl.x.mul(a.w))).add(up.mul(pl.y.mul(a.w))));
    }, 'void') as unknown as () => void;
    const mm = dustMat as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(dustMat);
    mm.setupPosition = (b: unknown) => { lay(); return setup(b); };
    const d = length(uv().sub(0.5).mul(2)) as N;
    // the bench's dust in the sun (the track's pale earth, _wyoming-room.ts `pale`, about this)
    const dustC = vec3(...lin([196, 178, 146]));
    dustMat.colorNode = occlude(dustC.mul(light(vec3(0, 0, 1), float(1)).mul(0.9).add(0.1)), 0);
    dustMat.opacityNode = float(1).sub(smoothstep(0.15, 1.0, d)).mul((attribute('dB', 'vec4') as N).x);
  }
  if (q.get('famDebug') === '1') {
    const b = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicNodeMaterial({ color: 0xff0000 }));
    b.position.set((cx0 + cw / 2) / ppm, 0, (cy + ch / 2) / ppm / sinP);
    scene.add(b);
  }
  const dust = new Mesh(dustGeo, dustMat);
  dust.frustumCulled = false; dust.renderOrder = 3; dust.visible = false;
  scene.add(dust);

  const loaded = (async () => {
    await renderer.init();
    renderer.initRenderTarget(occRT);
    const buf = await (await fetch(RIDERS_URL)).arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buf, '/_islands/wyoming/');
    const ex = (gltf.asset?.extras ?? {}) as { unit_m?: number; stride_m_per_clip_s?: number; triangles?: number };
    const unit = ex.unit_m ?? 0.0879;
    stride = ex.stride_m_per_clip_s ?? stride;
    triangles = ex.triangles ?? 0;
    const srcM: Record<string, SkinnedMesh> = {};
    gltf.scene.traverse((m) => { if ((m as SkinnedMesh).isSkinnedMesh) srcM[m.name] = m as SkinnedMesh; });
    pose.neck = neckOf(srcM.horse);
    // (E24) the wave's arm: each body's right arm by its own pieces (waveRig); ?famwave=old: the arm as before (armOf)
    if (WAVE_OLD) pose.arm = armOf(srcM.rider);
    else {
      const man = waveRig(srcM.rider), woman = srcM.rider_f ? waveRig(srcM.rider_f) : man;
      pose.rig = man && woman ? { man, woman } : null;
    }
    const bones = bakeWalk(gltf.scene, gltf.animations[0] as AnimationClip, unit, srcM.horse, srcM.rider);
    const dressT = dressTexture();
    texs.push(bones, dressT);
    // a rider's neck, in the bind's frame: where his head turns (the rider's vertices 0.62 to 0.66 m over the seat)
    {
      const r = srcM.rider, c = r.geometry.attributes.color, pos = r.geometry.attributes.position;
      const v = new Vector3(), sum = new Vector3();
      let n = 0;
      for (let i = 0; i < pos.count; i++) { const g = c.getY(i); if (g > 0.86 && g < 0.93) { v.fromBufferAttribute(pos, i).applyMatrix4(r.bindMatrix); sum.add(v); n++; } }
      if (n) (pose.pivot as any).value.copy(sum.divideScalar(n));
    }
    const made = makeMaterials(srcM, bones, dressT, light, occlude, pose, sunReal, U.sunE);
    const shade = shadowMaterial(bones, dressT, srcM, sun, pose, unpainted);
    for (const [name, parts] of DRAWS) {
      const g = partGeometry(parts.filter((p) => srcM[p]).map((p) => srcM[p]), iA, iB);
      // (E24) each rider vertex's share of the wave (waveRig): its arm's, its forearm's; nothing on the other parts
      if (name === 'rider' && pose.rig) {
        const list = parts.filter((p) => srcM[p]);
        const w = new Float32Array(g.attributes.position.count * 2);
        let at = 0;
        for (const p of list) {
          const n = srcM[p].geometry.attributes.position.count;
          const own = p === 'rider' ? pose.rig.man.w : p === 'rider_f' ? pose.rig.woman.w : null;
          if (own && own.length === n * 2) w.set(own, at * 2);
          at += n;
        }
        // (interleaved with the skin's weights: the rider's draw already binds eight vertex buffers, WebGPU's least
        // limit, and a ninth stopped its pipeline, so the riders went from the horses)
        const nV = g.attributes.position.count, aw = g.attributes.aWeight;
        if (at === nV && aw) {
          const both = new Float32Array(nV * 6);
          for (let v = 0; v < nV; v++) {
            both[v * 6] = aw.getX(v); both[v * 6 + 1] = aw.getY(v); both[v * 6 + 2] = aw.getZ(v); both[v * 6 + 3] = aw.getW(v);
            both[v * 6 + 4] = w[v * 2]; both[v * 6 + 5] = w[v * 2 + 1];
          }
          const ib = new InterleavedBuffer(both, 6);
          g.setAttribute('aWeight', new InterleavedBufferAttribute(ib, 4, 0));
          g.setAttribute('aWave', new InterleavedBufferAttribute(ib, 2, 4));
        } else pose.rig = null;
      }
      geos.push(g);
      const m = new Mesh(g, made[name]);
      m.frustumCulled = false; m.renderOrder = 1; m.visible = false;
      group.add(m); meshes.push(m); mats.push(made[name]);
      if (SHADOWS) {
        const s = new Mesh(g, name === 'rider' ? shade.rider : shade.horse);
        s.frustumCulled = false; s.renderOrder = 2; s.visible = false;
        group.add(s); meshes.push(s);
      }
    }
    mats.push(shade.horse, shade.rider);
    for (const sm of Object.values(srcM)) { sm.geometry.dispose(); (sm.material as { dispose?: () => void }).dispose?.(); }
    ready = true;
  })();

  // ---- the clock: each horse's own distance along the path; its pace the file's, a step slower for a beat when its
  // rider is greeted, and a touch quicker or slower to keep its place 5.5 m behind the one ahead
  const st = Array.from({ length: COUNT }, (_, i) => ({ s: -i * SPACING, v: SPEED, on: false, x: 0, z: 0, yaw: 0, clip: (i * 0.37) % 1, lastClip: 0 }));
  let halt = 0; // (?famHello=halt, the old toy) 0 walking, 1 halted (the lead's); rider i follows it 0.3 s later
  let haltAt = -1e9, goAt = -1e9;
  const p0: [number, number] = [0, 0], p1: [number, number] = [0, 0];
  /** the file with its lead t seconds' walk from the path's start */
  const putPass = (t: number): void => { for (let i = 0; i < COUNT; i++) { st[i].s = SPEED * t - i * SPACING; st[i].v = SPEED; } };
  const putS = (s0: number): void => { for (let i = 0; i < COUNT; i++) { st[i].s = s0 - i * SPACING; st[i].v = SPEED; } };
  // (stretch) first arrival: the lead well up the stretch; (track) the file waits off the path until it is met
  const meetT = (sIn + (sOut - sIn) * MEET) / SPEED;
  let held = HOLD0 !== null;
  if (TRACK) putS(HOLD0 !== null ? SPEED * HOLD0 : -1e3); else putPass(HOLD0 ?? meetT);
  const anyOn = (): boolean => st.some((r) => r.s > sIn - 1 && r.s < sOut + 1);

  let now = performance.now() / 1000;
  let goneAt = -1;
  const att = Array.from({ length: COUNT }, () => ({ on: false, k: 0, yaw: 0, hy: 0, side: 0, since: -1e9, greetAt: -1e9, tossAt: -1e9, from: -1e9, to: -1e9 }));
  /** the walk */
  const step = (dt: number): void => {
    const t = now;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      let want = SPEED;
      if (HELLO === 'halt') {
        const halted = haltAt > goAt ? t - haltAt >= 0.3 * i : t - goAt < 0.3 * i && goAt > 0;
        if (halted) want = 0;
      } else {
        // a step slower for a beat as his rider is greeted (never below 0.78 of the pace)
        const g = (t - att[i].greetAt) / 1.6;
        if (g > 0 && g < 1) want *= 1 - 0.22 * Math.sin(Math.PI * g);
        // the file's spacing kept (a horse behind its place walks a touch quicker, one ahead a touch slower)
        if (i > 0 && st[i - 1].s > -2.5) want += Math.max(-0.25, Math.min(0.25, 0.3 * (st[i - 1].s - SPACING - r.s)));
      }
      r.v += (want - r.v) * Math.min(1, dt / 0.35);
      r.s += r.v * dt;
    }
    // (stretch) the last rider under the row above: the stretch is sage for GAP s, then the wrangler comes out again
    if (!TRACK && st[COUNT - 1].s > LP + 2.5) { if (goneAt < 0) goneAt = t; else if (t - goneAt > GAP) { putPass(0); goneAt = -1; } }
  };
  const place = (): number => {
    let n = 0;
    const A = iA.array as Float32Array, B = iB.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      r.on = r.s > -2.5 && r.s < LP + 2.5;
      if (!r.on) continue;
      at(r.s, p0); at(r.s + 1.1, p1);
      r.x = p0[0]; r.z = p0[1];
      r.yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      r.lastClip = r.clip;
      r.clip = (((r.s / stride + ((i * 0.37) % 1)) % 1) + 1) % 1;
      A[n * 4] = r.x; A[n * 4 + 1] = 0; A[n * 4 + 2] = r.z; A[n * 4 + 3] = r.yaw;
      B[n * 4] = 0; B[n * 4 + 1] = r.clip; B[n * 4 + 2] = i; B[n * 4 + 3] = 0;
      n++;
    }
    iA.needsUpdate = true; iB.needsUpdate = true;
    for (const m of meshes) { (m.geometry as InstancedBufferGeometry).instanceCount = n; m.visible = n > 0; }
    return n;
  };
  /** (track) the file's reach on the page (strips' frame, CSS px), or null with no rider on the path */
  const span = (): [number, number] | null => {
    let a = Infinity, b = -Infinity;
    for (const r of st) {
      if (r.s <= -2.5 || r.s >= LP + 2.5) continue;
      at(r.s, p0);
      const py = p0[1] * ppm * sinP;
      a = Math.min(a, py - topR); b = Math.max(b, py + botR);
    }
    return a < b ? [a, b] : null;
  };
  /** (track) the canvas laid where the file is: its top the frontmost rider's reach, in whole device px; the camera
   *  with it; the sage's heights copied again when the canvas leaves the rows kept */
  const lay = (): void => {
    if (!TRACK) return;
    const f = span();
    if (!f) return;
    const want = Math.max(0, Math.round(f[0] * dpr) / dpr);
    if (want !== cy) { cy = want; canvas.style.transform = `translate3d(0px,${cy}px,0px)`; lens(); }
    if (cy < oy0 || cy + ch > oy0 + OH) {
      oy0 = Math.max(0, Math.round((cy - (OH - ch) + 120) * dpr) / dpr);
      copied.clear(); occReady = false;
    }
    U.occOff.value = Math.round((cy - oy0) * dpr);
  };
  // the dust: a puff where a hoof leaves the ground (the walk's lift-offs: each hoof's landing plus 0.57 of the cycle)
  const LIFT = [0.85, 0.10, 0.35, 0.60].map((d) => (d + 0.57) % 1);
  const HOOF: [number, number][] = [[-0.62, 0.16], [0.62, 0.16], [-0.62, -0.16], [0.62, -0.16]]; // (near hind, near fore, off hind, off fore): along, across
  const dustEdge = (cx0 + cw - 60) / ppm;
  const kick = (dt: number): void => {
    if (!DUST) return;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      if (!r.on || r.v < 0.2 || (TRACK && r.x > dustEdge)) continue;
      for (let h = 0; h < 4; h++) {
        const a = r.lastClip, b = r.clip, l = LIFT[h];
        const passed = a <= b ? l > a && l <= b : l > a || l <= b;
        if (!passed) continue;
        const [al, ac] = HOOF[h], fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
        const p = puffs[puffNext]; puffNext = (puffNext + 1) % PUFFS;
        p.live = true; p.t = 0; p.life = 2.4 + Math.random() * 1.4;
        p.x = r.x + fx * al + fz * ac; p.z = r.z + fz * al - fx * ac;
        p.s = 0.22 + Math.random() * 0.12; p.k = 0.07 + Math.random() * 0.05;
        // the wind from the west carries it east (down the page), a little north
        p.vx = 0.05 + Math.random() * 0.06; p.vz = 0.35 + Math.random() * 0.2;
      }
    }
    const A = dA.array as Float32Array, B = dB.array as Float32Array;
    let n = 0;
    for (const p of puffs) {
      if (!p.live) continue;
      p.t += dt;
      if (p.t > p.life) { p.live = false; continue; }
      const u = p.t / p.life;
      A[n * 4] = p.x + p.vx * p.t; A[n * 4 + 1] = 0.1 + 0.5 * Math.sqrt(u); A[n * 4 + 2] = p.z + p.vz * p.t; A[n * 4 + 3] = p.s * (1 + 3.2 * Math.sqrt(u));
      B[n * 4] = p.k * Math.min(1, p.t / 0.25) * (1 - u) * (1 - u);
      n++;
    }
    dustGeo.instanceCount = n; dust.visible = n > 0;
    dA.needsUpdate = true; dB.needsUpdate = true;
  };

  // ---- THE SOUND (W1, November 6; sound/scenes/wyoming-riders.ts): each horse for the room's hooves, written as the
  // island's riders.ts writes its own (islands/touches/sources.ts, here 'room-riders'): its ground point on the page
  // (document CSS px: x, y), on while it is on the path and the loop draws it, and v = [the walk clip's phase, its rate
  // in cycles a second (0 while the clock is held or stands), 1 on the open track or 0 under a photograph at the path's
  // ends], with the frame's clock, so the sound lays each footfall at the clip's four beats ahead of the frame that
  // draws it. The greeting is the visitor's (his pointer's): cue('wy-fam-hello') below, as the horse shakes its head.
  const heard = soundSource('room-riders', COUNT, 3);
  const hear = (walking: boolean): void => {
    heard.t = now; heard.at = now * 1000;
    for (let i = 0; i < COUNT; i++) {
      const r = st[i];
      heard.on[i] = r.on ? 1 : 0;
      heard.p[i * 3] = r.x * ppm + rideLeft; heard.p[i * 3 + 1] = r.z * sinP * ppm + rideTop;
      heard.v[i * 3] = r.clip; heard.v[i * 3 + 1] = walking ? r.v / stride : 0; heard.v[i * 3 + 2] = TRACK && r.x > dustEdge ? 0 : 1;
    }
  };

  // ---- the pointer (N44): the rider nearest it turns to it; nothing halts the file (but ?famHello=halt, the old toy)
  let pointer: { x: number; y: number; at: number; down: number } | null = null;
  const onPointer = (e: PointerEvent): void => {
    const t = performance.now() / 1000;
    pointer = { x: e.clientX, y: e.clientY, at: t, down: e.type === 'pointerdown' ? t : pointer?.down ?? -1e9 };
  };
  /** the pointer on the page, strips' frame */
  const pointerPage = (): [number, number] | null => (pointer ? [pointer.x + window.scrollX - rideLeft, pointer.y + window.scrollY - rideTop] : null);
  /** a rider's picture on the page: his seat, up the page by his height */
  const picture = (i: number): [number, number] => [st[i].x * ppm, st[i].z * sinP * ppm - 1.25 * cosP * ppm];
  let attending = -1;
  /** the rider nearest the pointer's picture, within REACH (a little more for the one already looking: no flicker) */
  const nearest = (t: number): number => {
    const pp = pointerPage();
    if (!pp || reduce || !pointer || (t - pointer.at > 6 && t - pointer.down > 3)) return -1;
    let best = -1, bd = Infinity;
    for (let i = 0; i < COUNT; i++) {
      if (!st[i].on || st[i].s < sIn || st[i].s > sOut) continue;
      const [sx, sy] = picture(i);
      if (TRACK && sx > cx0 + cw - 40) continue; // (under a photograph at the path's ends)
      const d = Math.hypot(pp[0] - sx, (pp[1] - sy) * 0.8) / ppm;
      if (d < (i === attending ? REACH * 1.3 : REACH) && d < bd) { bd = d; best = i; }
    }
    return best;
  };
  /** the angle from rider i's heading to the pointer, on the ground (the page's right is north, down the page east).
   *  The pointer is most often on him or behind him (we see them from behind): then he looks back over the shoulder on
   *  the side it is on, 70 degrees, kept until it is a quarter metre over to the other side (no flick from side to side
   *  as it crosses his back) */
  const toPointer = (i: number): number => {
    const pp = pointerPage();
    if (!pp) return 0;
    const [sx, sy] = picture(i);
    const dx = (pp[0] - sx) / ppm, dz = (pp[1] - sy) / (ppm * sinP);
    let a = Math.atan2(dx, dz) - st[i].yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) < 100 * RAD) return a;
    const side = Math.sin(a) * Math.hypot(dx, dz);
    if (Math.abs(side) > 0.25 || att[i].side === 0) att[i].side = side >= 0 ? 1 : -1;
    return att[i].side * 70 * RAD;
  };
  /** the horse's answer: a shake of the head (side to side, dying away over 0.9 s) and a little dip (seen from above
   *  a toss upward foreshortened the head to a lump; a shake swings it across the dust) */
  const shakeAt = (u: number): number => (u <= 0 || u >= 0.9 ? 0 : 0.3 * Math.sin(2 * Math.PI * 2.6 * u) * (1 - u / 0.9) ** 2);
  const dipAt = (u: number): number => (u <= 0 || u >= 0.9 ? 0 : -0.12 * Math.sin((Math.PI * u) / 0.9));
  /** the rider's wave: his right arm up beside him, two waves, and down (radians about his forward axis, up -) */
  const waveAt = (u: number): number => {
    if (u <= 0 || u >= 2.1) return 0;
    const sm = (x: number): number => x * x * (3 - 2 * x);
    const up = u < 0.45 ? sm(u / 0.45) : u > 1.6 ? 1 - sm((u - 1.6) / 0.5) : 1;
    const wag = u > 0.45 && u < 1.6 ? 0.28 * Math.sin(2 * Math.PI * 2.2 * (u - 0.45)) : 0;
    return -(2.35 + wag) * up;
  };
  /** (E24, November 7) the wave as his night review asked for it ("their full arm is still on the saddle ... but their
   *  elbow kind of raises and waves ... The arms stretch as well"): the arm's lift (0..1: up in 0.45 s, held, down over
   *  the last 0.5 s) and the hand's swing about the elbow (radians, two and a half swings at 2.2 Hz, eased in and out) */
  const waveNow = (u: number): [number, number] => {
    if (u <= 0 || u >= 2.1) return [0, 0];
    const sm = (x: number): number => x * x * (3 - 2 * x);
    const up = u < 0.45 ? sm(u / 0.45) : u > 1.6 ? 1 - sm((u - 1.6) / 0.5) : 1;
    const wag = u > 0.4 && u < 1.6 ? WAG * Math.sin(2 * Math.PI * 2.2 * (u - 0.4)) * Math.sin((Math.PI * (u - 0.4)) / 1.2) : 0;
    return [up, wag];
  };
  const toy = (dt: number): void => {
    const t = now;
    const a = nearest(t);
    if (HELLO === 'halt') {
      // the old toy: near the lead the file halts (each horse a beat after the one ahead), he looks up, and on
      const isNear = a === 0;
      if (isNear && halt === 0 && t - goAt > 3) { halt = 1; haltAt = t; }
      if (halt === 1 && !isNear && t - haltAt > 2.2 && pointer && t - pointer.at > 1.0) { halt = 0; goAt = t; }
      const want = halt === 1 && t - haltAt > 0.5 ? 1 : 0;
      att[0].k += (want - att[0].k) * Math.min(1, dt / 0.18);
      if (halt === 1) att[0].yaw = Math.max(-70 * RAD, Math.min(70 * RAD, toPointer(0)));
      for (let i = 0; i < COUNT; i++) poses[i].set(i === 0 ? att[0].yaw * att[0].k : 0, i === 0 ? 22 * RAD * att[0].k : 0, 0, 0);
      attending = a;
      return;
    }
    for (let i = 0; i < COUNT; i++) {
      const A = att[i];
      const on = i === a;
      if (on && !A.on) {
        A.since = t;
        // a greeting (once each 5 s): the horse tosses its head, the rider nods as he looks up; ?famHello=file: the
        // others look up in turn, outward from him
        if (t - A.greetAt > 5) {
          A.greetAt = t; A.tossAt = t + 0.12;
          cue('wy-fam-hello', { i, x: st[i].x * ppm + rideLeft - window.scrollX, y: picture(i)[1] + rideTop - window.scrollY, toss: 0.12, t0: t * 1000 });
          if (HELLO === 'file') for (let j = 0; j < COUNT; j++) if (j !== i && st[j].on) { att[j].from = t + 0.35 * Math.abs(j - i); att[j].to = att[j].from + 1.9; }
        }
      }
      A.on = on;
      const looking = (on && pointer !== null && (t - pointer.at < 2.5 || t - pointer.down < 2.5 || t - A.since < STILL)) || (t >= A.from && t < A.to);
      A.k += ((looking ? 1 : 0) - A.k) * Math.min(1, dt / 0.22);
      if (looking) A.yaw += (Math.max(-75 * RAD, Math.min(75 * RAD, toPointer(i))) - A.yaw) * Math.min(1, dt / 0.12);
      // the nod: down and back up, once his head has come round
      const u = (t - A.greetAt - 0.3) / 0.55;
      const nod = u > 0 && u < 1 ? -0.2 * Math.sin(Math.PI * u) : 0;
      const hyWant = on ? Math.max(-0.2, Math.min(0.2, A.yaw * 0.25)) : 0;
      A.hy += (hyWant - A.hy) * Math.min(1, dt / 0.3);
      poses[i].set(A.yaw * A.k, (22 * RAD + nod) * A.k, dipAt(t - A.tossAt), A.hy + shakeAt(t - A.tossAt));
      if (WAVE_OLD) waves[i].set(HELLO === 'turn' || on ? waveAt(t - A.greetAt - 0.2) : 0, 0, 0, 0);
      else { const [wu, ww] = HELLO === 'turn' || on ? waveNow(t - A.greetAt - 0.2) : [0, 0]; waves[i].set(wu, ww, 0, 0); }
    }
    attending = a;
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', onPointer, { passive: true });

  // ---- the loop: only while the file is near the window
  let visible = false, running = false, raf = 0, frames = 0, drawMs = 0, farFor = 0, lastNear = -1e9, met = false, lastY = window.scrollY, dir = 1, putDir = 0, lastSeen = -1e9;
  /** (track) the ride's head (its open stretch's top) on the page: a file put ahead is put no higher than 0.75 of a
   *  window under it, so a visitor coming down from the river meets them coming up at "The ride", not leaving */
  const headY = line ? line.head : 0;
  const H = (): number => window.innerHeight;
  /** the window's top in the strips' frame */
  const winTop = (): number => window.scrollY - rideTop;
  const nearWin = (wt: number): boolean => { const f = span(); return !!f && f[1] > wt - 0.6 * H() && f[0] < wt + H() * 1.6; };
  const overPath = (wt: number): boolean => wt + H() > pathPx[pathPx.length - 1][1] - 300 && wt < pathPx[0][1] + 300;
  /** (track) MEETING: where the window is over the ride and no rider is near it, the file put where the visitor meets it */
  const meet = (kind: 'scroll' | 'cut' | 'mount' | 'still', wt = winTop()): void => {
    if (!TRACK || held || !ready) return;
    const t = performance.now() / 1000;
    if (nearWin(wt)) { lastNear = t; wake(); return; }
    if (!overPath(wt)) return;
    // (not again within REST s of their being near, but at once when the scroll turns: he is heading somewhere new)
    if ((kind === 'scroll' || kind === 'still') && met && t - lastSeen < REST && !(kind === 'scroll' && dir !== putDir)) return;
    if (kind === 'cut' || reduce) putS(Math.min(sAtY(wt + 0.3 * H()), LP - SPACING));
    else if (dir >= 0 || kind === 'mount' || kind === 'still') putS(Math.min(sAtY(Math.max(wt + H() + 24 + topR, headY + 0.75 * H())), LP - 2 * SPACING));
    else {
      // on the way up: the last just over the window (he catches them up), never a file whose lead is near its end
      const s0 = sAtY(wt - 24 - botR) + (COUNT - 1) * SPACING;
      if (s0 > LP - SPACING) return;
      putS(s0);
    }
    met = true; lastNear = t; lastSeen = t; putDir = dir;
    place(); lay();
    if (kind === 'cut') { draw(); }
    wake();
  };
  const onScroll = (): void => {
    const y = window.scrollY, d = y - lastY;
    lastY = y;
    if (d) dir = Math.sign(d);
    meet(Math.abs(d) > 1.2 * H() ? 'cut' : 'scroll');
  };
  /** a chapter card's glide: where it lands, the file is there (put now, while it is far from both windows) */
  const onGlide = (e: Event): void => {
    const d = (e as CustomEvent).detail as { phase?: string; chapter?: string } | undefined;
    if (!TRACK || d?.phase !== 'start') return;
    const a = [...document.querySelectorAll<HTMLAnchorElement>('a[data-chapter]')].find((x) => x.dataset.chapter === d.chapter);
    const el = a?.dataset.anchor ? document.querySelector<HTMLElement>(a.dataset.anchor) : null;
    if (!el) return;
    const dest = el.getBoundingClientRect().top + window.scrollY - rideTop;
    if (nearWin(winTop()) || nearWin(dest)) return;
    meet('cut', dest);
  };
  const onHash = (): void => { lastY = window.scrollY; meet('cut'); };
  // a reader who stays put meets them again too: every 2 s while the loop waits, the file is put just under the window
  // (they come up into it) once REST s have gone since they were near
  const still = TRACK ? window.setInterval(() => { if (!running && !document.hidden && window.scrollY === lastY) meet('still'); }, 2000) : 0;
  if (TRACK) {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('chapterglide', onGlide);
    window.addEventListener('hashchange', onHash);
  }
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const was = visible;
      visible = e.isIntersecting;
      // (stretch) arriving to an empty stretch: the file is put with its lead well up it (unseen: not yet in view)
      if (!TRACK && visible && !was && !held && !anyOn() && halt === 0) putPass(meetT - 6);
    }
    if (visible) wake();
  }, { rootMargin: '60% 0px 60% 0px' });
  io.observe(canvas);
  const draw = (): void => {
    if (!ready) return;
    place();
    lay();
    // (track: the rows kept are laid with the file's first place on the page)
    if (oy0 > -1e8) syncOcc();
    const a = performance.now();
    present();
    drawMs += performance.now() - a; frames++;
  };
  const tick = (): void => {
    raf = 0;
    const t = performance.now() / 1000, dt = Math.min(0.1, t - now);
    now = t;
    // walking whenever they are near the window: the clock waits only while they are further
    const near = TRACK ? nearWin(winTop()) : visible;
    if (near) { farFor = 0; lastNear = t; } else farFor += dt;
    // (REST runs from the last moment one of them was in the window itself)
    if (TRACK && near) { const f = span(), wt = winTop(); if (f && f[1] > wt && f[0] < wt + H()) lastSeen = t; }
    if (!ready || farFor > 0.5) { running = false; heard.on.fill(0); if (ready) draw(); return; }
    if (!held && !reduce) { toy(dt); step(dt); kick(dt); }
    draw();
    hear(!held && !reduce);
    raf = requestAnimationFrame(tick);
  };
  function wake(): void { if (!running && ready) { running = true; farFor = 0; now = performance.now() / 1000; raf = requestAnimationFrame(tick); } }
  const readyP = loaded.then(() => {
    if (TRACK && !held) meet('mount');
    place(); lay(); draw(); wake();
  }).catch((e) => { console.warn('wyoming room: the family did not load', e); canvas.remove(); });

  const docY = (r: { z: number }): number => Math.round(r.z * sinP * ppm + rideTop);
  const fam: Family = {
    ready: readyP,
    info: () => ({
      mode: TRACK ? 'track' : 'stretch', hello: HELLO,
      canvas: [cw, ch, BW, BH], at: [cx0, cy], occ: [oy0, OH], path: { m: Math.round(LP * 10) / 10, from: pathPx[0].map(Math.round), to: pathPx[pathPx.length - 1].map(Math.round) },
      copied: [...copied.entries()].map(([k, v]) => [k, !!v.t]), ready, visible, running, frames, held,
      drawMs: frames ? Math.round((drawMs / frames) * 100) / 100 : 0, triangles: triangles * st.filter((r) => r.on).length,
      on: st.map((r) => (r.on ? Math.round(r.s * 100) / 100 : null)), v: st.map((r) => Math.round(r.v * 100) / 100),
      look: att.map((a) => Math.round(a.k * 100) / 100), toss: poses.map((p) => Math.round(p.z * 100) / 100), halt, attending, cycle: Math.round(CYCLE),
      sun: [sun.x, sun.y, sun.z].map((v) => Math.round(v * 1000) / 1000), puffs: dustGeo.instanceCount,
      // each rider's picture in the window (CSS px, where the pointer finds him) and his ground point's page y
      riders: st.map((r, i) => (r.on ? { s: Math.round(r.s * 100) / 100, client: [Math.round(r.x * ppm + rideLeft - window.scrollX), Math.round(picture(i)[1] + rideTop - window.scrollY)], y: docY(r), x: Math.round(r.x * ppm) } : null)),
      lead: (() => { const r = st[0]; return r.on ? [Math.round(r.x * ppm + rideLeft - window.scrollX), Math.round(picture(0)[1] + rideTop - window.scrollY)] : null; })(),
    }),
    hold: async (t) => {
      await loaded;
      held = t !== null;
      // (three seconds walked up to t, so the dust behind them is as it would be)
      if (t !== null) { putPass(t - 3); for (let i = 0; i < 60; i++) { now += 0.05; step(0.05); place(); kick(0.05); } }
      place(); lay(); draw();
      await device.queue.onSubmittedWorkDone();
      wake();
    },
    put: async (y) => {
      await loaded;
      held = y !== null;
      if (y !== null) { putS(sAtY(y - rideTop) - 3 * SPEED); for (let i = 0; i < 60; i++) { now += 0.05; step(0.05); place(); kick(0.05); } }
      place(); lay(); draw();
      await device.queue.onSubmittedWorkDone();
      // (the loop draws on while they are near, held or not: strips drawn after this are copied as they come)
      wake();
    },
    bench: async (n = 60) => {
      await loaded;
      const run = async (with_: boolean): Promise<number> => {
        const v = group.visible, dv = dust.visible;
        group.visible = with_; dust.visible = with_ && dv;
        const xs: number[] = [];
        for (let i = 0; i < n; i++) {
          await device.queue.onSubmittedWorkDone();
          const a = performance.now();
          present();
          await device.queue.onSubmittedWorkDone();
          xs.push(performance.now() - a);
        }
        group.visible = v; dust.visible = dv;
        xs.sort((a, b) => a - b);
        return xs[Math.floor(n / 2)];
      };
      const ms = await run(true), base = await run(false);
      return { ms: Math.round(ms * 1000) / 1000, base: Math.round(base * 1000) / 1000, n };
    },
    selftest: async (tm: number, inGround: boolean, dev: boolean, op: { lin?: boolean; aa?: boolean; alpha?: boolean; wait?: boolean; manual?: boolean } = {}) => {
      const c = document.createElement('canvas');
      c.style.cssText = 'position:absolute;left:0;top:0;width:400px;height:600px';
      (inGround ? rideEl : document.body).appendChild(c);
      const base = { canvas: c, alpha: op.alpha ?? true, antialias: op.aa ?? true };
      const r = new WebGPURenderer((dev ? { ...base, device } : base) as any);
      r.setPixelRatio(1); r.setSize(400, 600, false); r.toneMapping = tm as any; r.setClearColor(new Color(0, 0, 0), op.alpha === false ? 1 : 0);
      if (op.lin) r.outputColorSpace = 'srgb-linear' as any;
      const sc = new Scene();
      const k = new OrthographicCamera(0, 4, 0, -6, 0.1, 400);
      k.position.set(0, 100 * sinP, 100 * cosP); k.up.set(0, cosP, -sinP); k.lookAt(0, 0, 0);
      const b = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicNodeMaterial({ color: 0xff0000 }));
      b.position.set(2, 0, 4); sc.add(b);
      await r.init();
      if (op.manual) {
        r.toneMapping = 0 as any; r.outputColorSpace = 'srgb-linear' as any;
        const mrt = new RenderTarget(400, 600, { type: HalfFloatType, samples: 4 });
        const qm = new QuadMesh(new NodeMaterial()); (qm.material as any).fragmentNode = renderOutput(texture(mrt.texture, screenUV), tm as any, 'srgb' as any);
        r.setRenderTarget(mrt); r.render(sc, k); r.setRenderTarget(null); qm.render(r);
      } else r.render(sc, k);
      if (op.wait) await ((r as any).backend.device as any).queue.onSubmittedWorkDone();
      const c2 = document.createElement('canvas'); c2.width = 400; c2.height = 600; const g = c2.getContext('2d')!; g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, 400, 600).data; let n = 0, rgb = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] > 8) n++; if (d[i - 3] + d[i - 2] + d[i - 1] > 8) rgb++; }
      const inf = { calls: (r as any).info?.render?.drawCalls, tris: (r as any).info?.render?.triangles, frame: (r as any).info?.render?.frame, calls2: (r as any).info?.render?.calls };
      const rt = new RenderTarget(400, 600); r.setRenderTarget(rt); r.render(sc, k); r.setRenderTarget(null);
      const px = await r.readRenderTargetPixelsAsync(rt, 0, 0, 400, 600) as Uint8Array; let nrt = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 8 || px[i - 3] > 8) nrt++;
      // and the module's own renderer on that scene
      present(sc, k);
      const g2 = document.createElement('canvas').getContext('2d')!; g2.canvas.width = BW; g2.canvas.height = BH; g2.drawImage(canvas, 0, 0);
      const d2 = g2.getImageData(0, 0, BW, BH).data; let n2 = 0; for (let i = 3; i < d2.length; i += 4) if (d2[i] > 8) n2++;
      r.dispose(); c.remove();
      return { fresh: n, rgb, inf, nrt, mine: n2, mineTM: renderer.toneMapping, minePR: renderer.getPixelRatio(), mineSize: [canvas.width, canvas.height], rt: (renderer as any).getRenderTarget?.() ? 'set' : 'null' };
    },
    /** checks: draw now and count the canvas's covered pixels in the same task (and their mean colour); with a box
     *  (document CSS px) only the pixels inside it */
    snap: (box?: [number, number, number, number]) => {
      place(); lay(); present();
      const c2 = document.createElement('canvas'); c2.width = BW; c2.height = BH;
      const g = c2.getContext('2d')!; g.drawImage(canvas, 0, 0);
      let x0 = 0, y0 = 0, x1 = BW, y1 = BH;
      if (box) { x0 = Math.max(0, Math.round((box[0] - rideLeft - cx0) * dpr)); y0 = Math.max(0, Math.round((box[1] - rideTop - cy) * dpr)); x1 = Math.min(BW, Math.round((box[2] - rideLeft - cx0) * dpr)); y1 = Math.min(BH, Math.round((box[3] - rideTop - cy) * dpr)); }
      if (x1 <= x0 || y1 <= y0) return { covered: 0, of: 0 };
      const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let n = 0, r = 0, gg = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 8) { n++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
      return { covered: n, of: d.length / 4, mean: n ? [r / n, gg / n, b / n].map(Math.round) : null, size: [canvas.width, canvas.height] };
    },
    dispose: () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      if (still) window.clearInterval(still);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('chapterglide', onGlide);
      window.removeEventListener('hashchange', onHash);
      dropSource('room-riders');
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
      dustGeo.dispose(); dustMat.dispose(); occRT.dispose(); outRT?.dispose(); (outQuad?.material as NodeMaterial | undefined)?.dispose();
      renderer.dispose();
      canvas.remove();
      mounted = null;
    },
  };
  mounted = fam;
  (window as any).__family = fam;
  return fam;
}

/** The horse's neck in the bind's frame, for its toss and turn: the neck's and the head's joints (BN_Neck_00 to
 *  BN_Head_00, each joint's share of the turn rising along the chain), the neck's root (the pivot), the horse's up
 *  and its side (a turn about the side by + raises the head). Null where the file's skeleton is not that. */
function neckOf(horse: SkinnedMesh | undefined): Pose['neck'] {
  const sk = horse?.skeleton;
  if (!sk) return null;
  const idx = (re: RegExp): number => sk.bones.findIndex((b) => re.test(b.name));
  const n0 = idx(/^BN_Neck_00/), hd = idx(/^BN_Head_00/), pel = idx(/Pelvis/), toe = idx(/Toe/);
  if (n0 < 0 || hd < 0 || pel < 0 || hd <= n0) return null;
  for (let j = n0; j <= hd; j++) if (!/^BN_(Neck|Head)/.test(sk.bones[j].name)) return null;
  const pos = (j: number): Vector3 => new Vector3().setFromMatrixPosition(new Matrix4().copy(sk.boneInverses[j]).invert());
  const pivot = pos(n0), head = pos(hd), pelvis = pos(pel);
  const fwd = head.clone().sub(pelvis).normalize();
  const up = new Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y).normalize();
  if (toe >= 0 && pos(toe).sub(pelvis).dot(up) > 0) up.negate();
  const lat = new Vector3().crossVectors(up, fwd).normalize();
  // the sign: a small turn about the side must raise the head
  const rel = head.clone().sub(pivot), turned = rel.clone().applyAxisAngle(lat, 0.1);
  if (turned.dot(up) < rel.dot(up)) lat.negate();
  return { pivot, up, lat, j0: n0, j1: hd };
}

/** A rider's right arm in the bind's frame, for the wave (N44): the rider's own vertices by COLOR_0's dress kind
 *  (7 sleeve, 8 forearm, 0 skin), his right the model's -x (he faces +z, up +y), in the file's units: the shoulder the
 *  mean of the sleeve's top on that side; the hand the skin on that side between the forearm's heights and forward of
 *  the chest. Null where the file is not that. */
function armOf(rider: SkinnedMesh | undefined): Pose['arm'] {
  const g = rider?.geometry, pos = g?.attributes.position, col = g?.attributes.color;
  if (!rider || !pos || !col) return null;
  const B = rider.bindMatrix, v = new Vector3();
  const to = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(B);
  // (the bind's matrix a scale and a shift, no turn: else the bounds below do not carry over)
  const e = B.elements;
  if (Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[4]) + Math.abs(e[6]) + Math.abs(e[8]) + Math.abs(e[9]) > 1e-4 * Math.abs(e[0])) return null;
  let n = 0, fy = -1e9, fx = 1e9, fz = -1e9, hy = 1e9;
  const sum = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const kind = Math.round(col.getX(i) * 16);
    v.fromBufferAttribute(pos, i);
    if (v.x > -1.0) continue;
    if (kind === 7 && v.y > 22.8) { sum.add(v); n++; }
    if (kind === 8) { fy = Math.max(fy, v.y); hy = Math.min(hy, v.y); fx = Math.min(fx, v.x); fz = Math.max(fz, v.z); }
  }
  if (n < 3 || fy < 0) return null;
  const piv = sum.divideScalar(n);
  const P = to(piv.x, piv.y, piv.z), X = to(-1.0, 0, 0), Y0 = to(0, hy - 1.2, 0), Y1 = to(0, fy - 0.4, 0), Z0 = to(0, 0, 3.8), R = to(1.4, 0, 0).sub(to(0, 0, 0));
  return { pivot: P, xT: X.x, y0: Y0.y, y1: Y1.y, z0: Z0.z, r: R.length() };
}

/** (E24) THE WAVE'S ARM, November 7. Jack's night review: "the arms of the people, when I hover over them and they wave,
 *  they're clearly still attached to the horse. So, like, their full arm is still on the saddle ... the horn, but their
 *  elbow kind of raises and waves ... The arms stretch as well." armOf took the arm as the sleeve and forearm vertices
 *  more than 1.0 file units to his right of the middle, and the hand as a box: both hands meet on the horn at the middle,
 *  so 32 of the right forearm's 79 vertices and the hand stayed on the horn while the upper arm turned, and the
 *  triangles between them stretched. Here the arm is found by its pieces (the model is cut into pieces by dress kind):
 *  every sleeve (7) and forearm (8) piece whose middle is right of the body's middle, and the hand's skin pieces (kind
 *  0, between 17.5 and 20.5 file units up, forward of 4.0, middle right of the body's): 236 vertices on the man, 227 on
 *  the woman. The wave: the forearm and hand bent up at the elbow (so that, with the arm raised, the forearm stands
 *  up, a little out and forward: TARGET), swung about his forward axis there (WAG), and the whole arm raised 100
 *  degrees out to his side about the shoulder (RAISE), the sleeve's top eased in over the 1.4 units next to the
 *  shoulder as before. Rigid otherwise: nothing stretches. In the bind's frame, as the look and the horse's head. */
const RAISE = -1.75;
const WAG = 0.38;
const TARGET = new Vector3(-0.3, 1, 0.25).normalize();
interface ArmRig { w: Float32Array; S: Vector3; E: Vector3; axis: Vector3; angle: number; r: number }
function waveRig(sm: SkinnedMesh | undefined): ArmRig | null {
  const g = sm?.geometry, pos = g?.attributes.position, col = g?.attributes.color, idx = g?.index;
  if (!sm || !pos || !col || !idx) return null;
  const B = sm.bindMatrix, e = B.elements;
  // (the bind's matrix a uniform scale and a shift, no turn, as armOf asks)
  if (Math.abs(e[1]) + Math.abs(e[2]) + Math.abs(e[4]) + Math.abs(e[6]) + Math.abs(e[8]) + Math.abs(e[9]) > 1e-4 * Math.abs(e[0])) return null;
  if (Math.abs(e[5] - e[0]) > 1e-4 * Math.abs(e[0]) || Math.abs(e[10] - e[0]) > 1e-4 * Math.abs(e[0])) return null;
  const n = pos.count;
  // the pieces: vertices joined by the triangles
  const par = new Int32Array(n).map((_, i) => i);
  const root = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < idx.count; t += 3) {
    const a = root(idx.getX(t)), b = root(idx.getX(t + 1)), c = root(idx.getX(t + 2));
    if (a !== b) par[a] = b;
    const b2 = root(b);
    if (root(c) !== b2) par[root(c)] = b2;
  }
  const kindOf = (i: number): number => Math.round(col.getX(i) * 16);
  const box = new Map<number, { n: number; x: number; z: number; y0: number; y1: number; kind: number }>();
  for (let i = 0; i < n; i++) {
    const r = root(i), b = box.get(r) ?? { n: 0, x: 0, z: 0, y0: 1e9, y1: -1e9, kind: kindOf(i) };
    const y = pos.getY(i);
    b.n++; b.x += pos.getX(i); b.z += pos.getZ(i); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    box.set(r, b);
  }
  const w = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const b = box.get(root(i))!, cx = b.x / b.n, cz = b.z / b.n;
    if ((b.kind === 7 || b.kind === 8) && cx < -0.2) { w[i * 2] = 1; w[i * 2 + 1] = b.kind === 8 ? 1 : 0; }
    else if (b.kind === 0 && cx < 0 && b.y0 > 17.5 && b.y1 < 20.5 && cz > 4.0) { w[i * 2] = 1; w[i * 2 + 1] = 1; }
  }
  // the shoulder (the right sleeve's top, as armOf), the elbow (where the sleeve's foot meets the forearm's top), the hand
  const S = new Vector3(), E = new Vector3(), H = new Vector3(), v = new Vector3();
  let nS = 0, nE = 0, nH = 0, y7 = 1e9, y8 = -1e9;
  for (let i = 0; i < n; i++) {
    if (!w[i * 2]) continue;
    const k = kindOf(i), y = pos.getY(i);
    if (k === 7) y7 = Math.min(y7, y);
    if (k === 8) y8 = Math.max(y8, y);
  }
  for (let i = 0; i < n; i++) {
    const k = kindOf(i);
    v.fromBufferAttribute(pos, i);
    if (k === 7 && v.x < -1 && v.y > 22.8) { S.add(v); nS++; }
    if (!w[i * 2]) continue;
    if ((k === 7 && v.y < y7 + 0.6) || (k === 8 && v.y > y8 - 0.9)) { E.add(v); nE++; }
    if (k === 0) { H.add(v); nH++; }
  }
  if (nS < 3 || nE < 3 || nH < 3) return null;
  S.divideScalar(nS); E.divideScalar(nE); H.divideScalar(nH);
  // the bend at the elbow, in the bind's frame: the forearm (elbow to hand) onto TARGET as it stands before the raise
  const fore = H.clone().sub(E).normalize();
  const tb = TARGET.clone().applyAxisAngle(new Vector3(0, 0, 1), -RAISE);
  const axis = new Vector3().crossVectors(fore, tb);
  if (axis.lengthSq() < 1e-8) return null;
  axis.normalize();
  const angle = Math.acos(Math.max(-1, Math.min(1, fore.dot(tb))));
  const R = new Vector3(1.4, 0, 0).applyMatrix4(B).sub(new Vector3().applyMatrix4(B)).length();
  return { w, S: S.applyMatrix4(B), E: E.applyMatrix4(B), axis, angle, r: R };
}

// ---- COPIED from islands/wyoming/riders.ts bakeWalk (round eight's horse; the ?walk=old branch left out)
function bakeWalk(scene: Group, clip: AnimationClip, unit: number, horse: SkinnedMesh, rider: SkinnedMesh | undefined): DataTexture {
  const root = new Group();
  root.add(scene);
  scene.scale.setScalar(unit);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  const sk = horse.skeleton, nb = sk.bones.length;
  const data = new Float32Array(nb * 16 * PHASES);
  let seat = 0;
  if (rider) {
    const tot = new Float64Array(nb), si = rider.geometry.attributes.skinIndex, sw = rider.geometry.attributes.skinWeight;
    for (let i = 0; i < si.count; i++) for (let j = 0; j < 4; j++) tot[si.getComponent(i, j)] += sw.getComponent(i, j);
    seat = tot.indexOf(Math.max(...tot));
  }
  const seatQ: Quaternion[] = [];
  const pv = new Vector3(), sv = new Vector3();
  for (let k = 0; k < PHASES; k++) {
    mixer.setTime(k / PHASES);
    root.updateMatrixWorld(true);
    sk.update();
    data.set(sk.boneMatrices!.subarray(0, nb * 16), k * nb * 16);
    const qq = new Quaternion();
    sk.bones[seat].matrixWorld.decompose(pv, qq, sv);
    seatQ.push(qq);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  const mean = new Quaternion(0, 0, 0, 0);
  for (const qq of seatQ) { const g = mean.dot(qq) < 0 ? -1 : 1; mean.set(mean.x + g * qq.x, mean.y + g * qq.y, mean.z + g * qq.z, mean.w + g * qq.w); }
  mean.normalize().invert();
  for (let k = 0; k < PHASES; k++) {
    const d = seatQ[k].clone().multiply(mean);
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const sn = Math.sqrt(Math.max(1e-12, 1 - d.w * d.w)), a = (2 * Math.acos(Math.min(1, d.w))) / sn;
    const dx = d.z * a * CROWN, dz = -d.x * a * CROWN;
    for (let b = 0; b < nb; b++) { const o = (k * nb + b) * 16; data[o + 3] = dx; data[o + 7] = 0; data[o + 11] = dz; }
  }
  const tex = new DataTexture(data, nb * 4, PHASES, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---- COPIED from islands/wyoming/riders.ts dressTexture
function dressTexture(): DataTexture {
  const Wd = KEYS.length;
  const data = new Float32Array(Wd * COUNT * 4);
  RIDERS.forEach((d, i) => {
    const c = COATS[i % COATS.length];
    const v = (rgb: RGB, w = 0): number[] => [...lin(rgb), w];
    const row: Record<Key, number[]> = {
      cBody: v(c.body, c.paint), cPoints: v(c.points, c.pointShare), cSocks: [...c.socks], cMane: v(c.mane, c.blaze),
      rSkin: v(d.skin), rShirt: v(d.shirt), rJeans: v(d.jeans), rBoots: v(d.boots), rHat: v(d.hat ?? [0, 0, 0]), rHair: v(d.hair),
      flags: [d.hat ? 1 : 0, d.tail ? 1 : 0, d.long ? 1 : 0, d.glasses ? 1 : 0],
      rOver: v(d.over?.colour ?? [0, 0, 0], d.over ? (d.over.kind === 'vest' ? 1 : 2) : 0),
      rPlaid: v(d.plaid?.[0] ?? [0, 0, 0], d.plaid?.[1] ?? 0), rOPlaid: v(d.over?.plaid?.[0] ?? [0, 0, 0], d.over?.plaid?.[1] ?? 0),
      flags2: [d.short ? 1 : 0, d.woman ? 1 : 0, 0, 0],
    };
    KEYS.forEach((k, j) => data.set(row[k], (i * Wd + j) * 4));
  });
  const tex = new DataTexture(data, Wd, COUNT, RGBAFormat, FloatType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Each rider's pose (N44): `arr`, by rider, his look's yaw and pitch, his horse's toss and turn of the head (radians);
 *  `pivot`, a rider's neck in the bind's frame; `neck`, the horse's (neckOf). */
interface Pose {
  arr: N; arr2: N; pivot: N;
  neck: { pivot: Vector3; up: Vector3; lat: Vector3; j0: number; j1: number } | null;
  /** a rider's right arm in the bind's frame (armOf): its shoulder, the side's bound, the hand's box */
  arm: { pivot: Vector3; xT: number; y0: number; y1: number; z0: number; r: number } | null;
  /** (E24) each body's right arm for the wave (waveRig): the man's (parts before WOMAN_FROM) and the woman's */
  rig: { man: ArmRig; woman: ArmRig } | null;
}
/** v turned about the unit axis a by the angle whose cosine and sine are c and s (Rodrigues) */
const turn = (v: N, a: N, c: N, s: N): N => v.mul(c).add(cross(a, v).mul(s)).add(a.mul(dot(a, v).mul(float(1).sub(c))));

/** COPIED from islands/wyoming/riders.ts skinner, with each rider's pose (N44) turned in the bind's frame before the
 *  skin: the horse's neck and head (each vertex by its joints' shares of the chain, BN_Neck_00 a sixth to BN_Head_00
 *  whole) turned toward the pointer about its up and tossed about its side at the neck's root; the rider's head and
 *  hat (by COLOR_0.g over 0.88) turned about his neck: yaw toward the pointer, pitch up; and, for the shadows, every
 *  part laid on the ground along the sun. */
function skinner(bones: DataTexture, dress: DataTexture, fold: boolean, pose: Pose | null, flat: Vector3 | null): () => void {
  return Fn(() => {
    const A = attribute('iA', 'vec4') as N, B = attribute('iB', 'vec4') as N;
    const f = (B.y as N).mul(PHASES).toVar() as N;
    const r0 = floor(f).toVar() as N, w = f.sub(r0).toVar() as N, r1 = mod(r0.add(1), PHASES).toVar() as N;
    const J = attribute('aJoint', 'vec4') as N, Wt = attribute('aWeight', 'vec4') as N;
    let p = positionLocal.toVar() as N, n = normalLocal.toVar() as N;
    const PO = pose ? (pose.arr.element(int(B.z)) as N).toVar() as N : null;
    if (pose?.neck && PO) {
      const nk = pose.neck, span = nk.j1 - nk.j0 + 1;
      let k: N = float(0);
      for (const c of ['x', 'y', 'z', 'w']) {
        const j = J[c] as N;
        k = k.add(clamp(j.sub(nk.j0 - 1).div(span), 0, 1).mul(step(j, nk.j1 + 0.5)).mul(Wt[c]));
      }
      const piv = vec3(nk.pivot.x, nk.pivot.y, nk.pivot.z), up = vec3(nk.up.x, nk.up.y, nk.up.z), lat = vec3(nk.lat.x, nk.lat.y, nk.lat.z);
      const hy = PO.w.mul(k), ht = PO.z.mul(k);
      const cy1 = cos(hy), sy1 = sin(hy), ct = cos(ht), st = sin(ht);
      p = piv.add(turn(turn(p.sub(piv), up, cy1, sy1), lat, ct, st)).toVar();
      n = turn(turn(n, up, cy1, sy1), lat, ct, st).toVar();
    }
    if (fold && pose?.arm && PO) {
      // the wave: his right arm (its sleeve and forearm by COLOR_0's dress kind, and his hand), turned about his
      // shoulder round his forward axis, eased in over its first r from the shoulder (the sleeve's top stretches)
      const am = pose.arm, C = attribute('color', 'vec4') as N, kind = C.x.mul(16).round();
      const side = p.x.lessThan(am.xT);
      const sleeve = kind.sub(7).abs().lessThan(0.5).or(kind.sub(8).abs().lessThan(0.5));
      const hand = kind.lessThan(0.5).and(p.y.greaterThan(am.y0)).and(p.y.lessThan(am.y1)).and(p.z.greaterThan(am.z0));
      const pv = vec3(am.pivot.x, am.pivot.y, am.pivot.z);
      const rel = p.sub(pv);
      const k = select(side.and(sleeve.or(hand)), float(1), float(0)).mul(smoothstep(0, am.r, length(rel)));
      const th = (pose.arr2.element(int(B.z)) as N).x.mul(k);
      const c = cos(th), sn = sin(th);
      p = pv.add(vec3(rel.x.mul(c).sub(rel.y.mul(sn)), rel.x.mul(sn).add(rel.y.mul(c)), rel.z)).toVar();
      n = vec3(n.x.mul(c).sub(n.y.mul(sn)), n.x.mul(sn).add(n.y.mul(c)), n.z).toVar();
    }
    if (fold && pose?.rig && PO) {
      // (E24) the wave (waveRig): the forearm and hand bent up at the elbow and swung about his forward axis there,
      // then the whole arm raised about the shoulder, the sleeve's top eased in next to it; each body its own arm
      const R = pose.rig, Wv = attribute('aWave', 'vec2') as N, C = attribute('color', 'vec4') as N;
      const fem = (C.w as N).greaterThan(WOMAN_FROM - 0.5);
      const pick = (a: Vector3, b: Vector3): N => select(fem, vec3(b.x, b.y, b.z), vec3(a.x, a.y, a.z));
      const Sv = pick(R.man.S, R.woman.S), Ev = pick(R.man.E, R.woman.E), Ax = pick(R.man.axis, R.woman.axis);
      const bendA = select(fem, float(R.woman.angle), float(R.man.angle)), rr = select(fem, float(R.woman.r), float(R.man.r));
      const wv = pose.arr2.element(int(B.z)) as N;
      const up = wv.x as N, wag = wv.y as N, k2 = Wv.y as N;
      const ease = max(k2, smoothstep(0, rr, length(p.sub(Sv))));
      const bb = bendA.mul(up).mul(k2), cb = cos(bb), sb = sin(bb);
      let rel = turn(p.sub(Ev), Ax, cb, sb) as N, nn = turn(n, Ax, cb, sb) as N;
      const gg = wag.mul(k2), cg = cos(gg), sg = sin(gg);
      rel = vec3(rel.x.mul(cg).sub(rel.y.mul(sg)), rel.x.mul(sg).add(rel.y.mul(cg)), rel.z);
      nn = vec3(nn.x.mul(cg).sub(nn.y.mul(sg)), nn.x.mul(sg).add(nn.y.mul(cg)), nn.z);
      const q1 = Ev.add(rel).sub(Sv);
      const aa = float(RAISE).mul(up).mul(Wv.x).mul(ease), ca = cos(aa), sa = sin(aa);
      p = Sv.add(vec3(q1.x.mul(ca).sub(q1.y.mul(sa)), q1.x.mul(sa).add(q1.y.mul(ca)), q1.z)).toVar();
      n = vec3(nn.x.mul(ca).sub(nn.y.mul(sa)), nn.x.mul(sa).add(nn.y.mul(ca)), nn.z).toVar();
    }
    if (fold && pose && PO) {
      // the look: about the neck, the head's share by its height over the seat; yaw about up, then pitch back
      const g = (attribute('color', 'vec4') as N).y;
      const k = smoothstep(0.86, 0.97, g);
      const ya = PO.x.mul(k), pa = PO.y.mul(k);
      const rel = p.sub(pose.pivot);
      const cy = cos(ya), sy = sin(ya), cp = cos(pa), sp = sin(pa);
      const r1v = vec3(rel.x.mul(cy).add(rel.z.mul(sy)), rel.y, rel.x.negate().mul(sy).add(rel.z.mul(cy)));
      const fwd = vec3(sy, 0, cy), side = vec3(cy, 0, sy.negate());
      // pitch about the head's own side axis (after the yaw)
      const along = dot(r1v, fwd), upv = r1v.y, acr = dot(r1v, side);
      const r2 = side.mul(acr).add(fwd.mul(along.mul(cp).sub(upv.mul(sp)))).add(vec3(0, along.mul(sp).add(upv.mul(cp)), 0));
      p = pose.pivot.add(r2).toVar();
      n = vec3(n.x.mul(cy).add(n.z.mul(sy)), n.y, n.x.negate().mul(sy).add(n.z.mul(cy))).toVar();
    }
    const P0 = vec3(0).toVar() as N, P1 = vec3(0).toVar() as N, Nn = vec3(0).toVar() as N;
    const col = (j: N, kk: number, r: N): N => textureLoad(bones, ivec2(vec2(j.add(kk + 0.25), r.add(0.25)))) as N;
    let sway: N = null;
    for (const c of ['x', 'y', 'z', 'w']) {
      const j = (J[c] as N).mul(4).toVar() as N, wt = Wt[c] as N;
      const a0 = col(j, 0, r0), a1 = col(j, 1, r0), a2 = col(j, 2, r0), a3 = col(j, 3, r0);
      const b0 = col(j, 0, r1), b1 = col(j, 1, r1), b2 = col(j, 2, r1), b3 = col(j, 3, r1);
      if (fold && c === 'x') sway = mix(vec3(a0.w, a1.w, a2.w), vec3(b0.w, b1.w, b2.w), w);
      P0.addAssign(a0.xyz.mul(p.x).add(a1.xyz.mul(p.y)).add(a2.xyz.mul(p.z)).add(a3.xyz).mul(wt));
      P1.addAssign(b0.xyz.mul(p.x).add(b1.xyz.mul(p.y)).add(b2.xyz.mul(p.z)).add(b3.xyz).mul(wt));
      Nn.addAssign(mix(a0.xyz, b0.xyz, w).mul(n.x).add(mix(a1.xyz, b1.xyz, w).mul(n.y)).add(mix(a2.xyz, b2.xyz, w).mul(n.z)).mul(wt));
    }
    let sp = mix(P0, P1, w) as N;
    if (fold) {
      sp = sp.add(sway.mul((attribute('color', 'vec4') as N).y));
      const row = (B.z as N).add(0.25);
      const flags = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('flags') + 0.25), row))) as N;
      const over = textureLoad(dress, ivec2(vec2(float(KEYS.indexOf('rOver') + 0.25), row))) as N;
      const part = (attribute('color', 'vec4') as N).w;
      const keep = select(part.lessThan(0.5), float(1), select(part.lessThan(1.5), flags.x, select(part.lessThan(2.5), flags.y,
        select(part.lessThan(3.5), step(0.5, over.w), select(part.lessThan(4.5), flags.z, select(part.lessThan(5.5), flags.w, float(1)))))));
      sp = sp.mul(keep);
    }
    const ca = cos((B.x as N).negate()), sa = sin((B.x as N).negate()), cyw = cos(A.w), syw = sin(A.w);
    const rot = (v: N): N => {
      const y1 = v.y.mul(ca).sub(v.z.mul(sa)), z1 = v.y.mul(sa).add(v.z.mul(ca));
      return vec3(v.x.mul(cyw).add(z1.mul(syw)), y1, v.x.negate().mul(syw).add(z1.mul(cyw)));
    };
    let out = rot(sp).add(A.xyz) as N;
    if (flat) {
      // laid on the ground along the sun (2 cm up; a folded part stays a point)
      const s = vec3(flat.x, flat.y, flat.z);
      out = out.sub(s.mul(out.y.sub(0.02).div(flat.y))).toVar();
    }
    positionLocal.assign(out);
    normalLocal.assign(normalize(rot(Nn)));
  }, 'void') as unknown as () => void;
}

/** The shadows: every part flattened on the ground along the sun, dark at the sage shade's strength, each pixel once.
 *  (rooms-fixes-a-2) Once by the stencil, not the depth: all at one depth on paper, the flattened triangles fought in
 *  the depth test, and the second fragments that passed darkened the shadow twice in a mottled pattern (it read as
 *  sage leaves inside a horse's shadow on bare dirt, phone, November 6). The first fragment marks the pixel, any
 *  other is refused. */
function shadowMaterial(bones: DataTexture, dressT: DataTexture, srcM: Record<string, SkinnedMesh>, sun: Vector3, pose: Pose, unpainted: (c: N) => N): { horse: MeshBasicNodeMaterial; rider: MeshBasicNodeMaterial } {
  const twoBodies = !!srcM.rider_f;
  const make = (fold: boolean): MeshBasicNodeMaterial => {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    m.depthFunc = LessEqualDepth;
    m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = NotEqualStencilFunc; m.stencilZPass = ReplaceStencilOp;
    m.colorNode = unpainted(vec3(0, 0, 0));
    m.opacityNode = float(SHADOW);
    const place = skinner(bones, dressT, fold, pose, sun);
    const mm = m as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (b: unknown) => { place(); if (fold && twoBodies) bodyFold(dressT)(); return setup(b); };
    return m;
  };
  return { horse: make(false), rider: make(true) };
}

const per = (dressTex: DataTexture, k: Key): N => {
  const rid = (attribute('iB', 'vec4') as N).z;
  return textureLoad(dressTex, ivec2(vec2(float(KEYS.indexOf(k) + 0.25), rid.add(0.25))));
};
/** COPIED from riders.ts makeMaterials' bodyFold: the parts of the body a rider does not have folded to a point */
const bodyFold = (dressTex: DataTexture): (() => void) => Fn(() => {
  const part = (attribute('color', 'vec4') as N).w;
  const woman = (per(dressTex, 'flags2') as N).y, flags = per(dressTex, 'flags') as N, over = per(dressTex, 'rOver') as N;
  const isMan = MAN_ONLY.map((k) => part.sub(k).abs().lessThan(0.5)).reduce((a: N, b: N) => a.or(b));
  const own = select(part.lessThan(WOMAN_FROM + 0.5), float(1), select(part.lessThan(WOMAN_FROM + 1.5), flags.x,
    select(part.lessThan(WOMAN_FROM + 2.5), step(0.5, over.w), flags.w)));
  const keep = select(part.lessThan(WOMAN_FROM - 0.5), select(isMan, float(1).sub(woman), float(1)), woman.mul(own));
  positionLocal.assign(positionLocal.mul(keep));
}, 'void') as unknown as () => void;

/** COPIED from islands/wyoming/riders.ts makeMaterials (the coat, the mane and tail, the tack, the riders), lit by
 *  `light` and tested against the room's sage (`occlude`); the plaid and the face held at a near look (the lens is
 *  parallel: its 100 px a metre is a camera about 7 m off) */
function makeMaterials(src: Record<string, SkinnedMesh>, bones: DataTexture, dressTex: DataTexture, light: (n: N, lit: N) => N, occlude: (c: N) => N, pose: Pose, sunR: N, sunE: N): Record<string, MeshBasicNodeMaterial> {
  const pr = (k: Key): N => per(dressTex, k);
  const nW = normalize(normalWorld) as N;
  const nReal = vec3(nW.z, nW.x, nW.y);
  const lit = (albedo: N): N => occlude(albedo.mul(light(nReal, float(1))));
  const mapOf = (name: string, raw: boolean): Texture | null => {
    const t = (src[name]?.material as { map?: Texture } | undefined)?.map ?? null;
    if (t && raw) { t.colorSpace = NoColorSpace; t.needsUpdate = true; }
    if (t) t.anisotropy = 4;
    return t;
  };
  const twoBodies = !!src.rider_f;
  const skinned = (m: MeshBasicNodeMaterial, fold: boolean): void => {
    const place = skinner(bones, dressTex, fold, pose, null);
    const mm = m as unknown as { setupPosition: (b: unknown) => unknown };
    const setup = mm.setupPosition.bind(m);
    mm.setupPosition = (b: unknown) => { place(); if (fold && twoBodies) bodyFold(dressTex)(); return setup(b); };
  };
  const out: Record<string, MeshBasicNodeMaterial> = {};
  const EYE = 7; // metres: the parallel lens' scale as a near camera's distance (the plaid kept, the face's features eased)
  {
    const m = new MeshBasicNodeMaterial();
    const tex = mapOf('horse', true);
    const T = (tex ? texture(tex, uv()) : vec3(0.5, 0, 0)) as N;
    const detail = clamp(T.x.mul(2), 0.35, 1.6);
    const white = T.y, pink = T.z;
    const col = attribute('color', 'vec4') as N;
    const down = col.x, legId = col.y, face = col.z;
    const cBody = pr('cBody'), cPoints = pr('cPoints'), cSocks = pr('cSocks'), cMane = pr('cMane');
    const WHITE = vec3(0.62, 0.6, 0.56);
    let a: N = cBody.xyz;
    a = mix(a, WHITE, white.mul(cBody.w));
    a = mix(a, vec3(0.55, 0.3, 0.28), pink.mul(cBody.w));
    a = mix(a, cPoints.xyz, smoothstep(0.0, 0.25, down).mul(cPoints.w));
    const sock = select(legId.lessThan(0.25), cSocks.x, select(legId.lessThan(0.5), cSocks.y, select(legId.lessThan(0.75), cSocks.z, cSocks.w)));
    a = mix(a, WHITE, smoothstep(float(1).sub(sock).sub(0.05), float(1).sub(sock).add(0.05), down).mul(step(0.01, legId)).mul(step(0.01, sock)));
    a = mix(a, WHITE, smoothstep(0.3, 0.6, face).mul(cMane.w));
    a = mix(a, vec3(0.05, 0.045, 0.04), smoothstep(0.88, 0.95, down));
    // a summer coat's sheen: a soft highlight of the sun on the hair, where the coat faces half way between the sun and the eye
    const vW = normalize(cameraPosition.sub(positionWorld)) as N;
    const hR = normalize(vec3(vW.z, vW.x, vW.y).add(sunR));
    // (the proxy's walk of e2ba807a, G1) the lobe was broad (power 10): on the black horse a soft pale disc on the rump,
    // read as a smudge. Tighter (power SHEEN_POW) and broken by the hair's own detail, as the sun on a black coat shows;
    // ?famsheen=old: the broad lobe.
    const sheenHair = OLD_SHEEN ? float(1) : mix(float(0.35), float(1), smoothstep(0.7, 1.3, detail));
    const sheen = pow(max(dot(nReal, hR), 0), OLD_SHEEN ? 10 : SHEEN_POW).mul(max(dot(nReal, sunR), 0)).mul(SHEEN).mul(sheenHair);
    m.colorNode = occlude(max(a.mul(detail), vec3(0.01)).mul(light(nReal, float(1))).add(sunE.mul(sheen)));
    skinned(m, false);
    out.horse = m;
  }
  {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide, alphaTest: 0.35 });
    const tex = mapOf('hair', true);
    const strand = (tex ? (texture(tex, uv()) as N).x : float(1)) as N;
    m.colorNode = lit((pr('cMane') as N).xyz.mul(float(0.65).add(strand.mul(0.5))));
    m.opacityNode = strand;
    skinned(m, false);
    out.hair = m;
  }
  {
    const m = new MeshBasicNodeMaterial();
    const leather = (name: string): N => { const tex = mapOf(name, false); return tex ? (texture(tex, uv()) as N).xyz : vec3(0.2, 0.1, 0.05); };
    m.colorNode = lit(select((attribute('aPart', 'float') as N).lessThan(0.5), leather('saddle'), leather('bridle')));
    skinned(m, false);
    out.tack = m;
  }
  {
    const C = attribute('color', 'vec4') as N;
    const kind = C.x.mul(16).round();
    const rSkin = pr('rSkin'), rShirt = pr('rShirt'), rJeans = pr('rJeans'), rBoots = pr('rBoots'), rHat = pr('rHat'), rHair = pr('rHair');
    const rOver = pr('rOver'), rPlaid = pr('rPlaid'), rOPlaid = pr('rOPlaid'), flags = pr('flags'), flags2 = pr('flags2');
    const dist = float(EYE);
    const q = uv().div(0.065);
    const band = (x: N): N => smoothstep(0.27, 0.33, fract(x).sub(0.5).abs());
    const check = mix(band(q.x).add(band(q.y)).mul(0.5), float(0.38), smoothstep(5, 12, dist));
    const shirtC = mix(rShirt.xyz, rPlaid.xyz, check.mul(rPlaid.w));
    const overC = mix(rOver.xyz, rOPlaid.xyz, check.mul(rOPlaid.w));
    const sleeveC = select(rOver.w.greaterThan(1.5), overC, shirtC);
    const forearmC = select(flags2.x.greaterThan(0.5), rSkin.xyz, sleeveC);
    const feat = smoothstep(9, 22, dist);
    const eyeC = mix(vec3(0.012, 0.01, 0.009), rSkin.xyz, feat);
    const browC = mix(rHair.xyz.mul(0.5), rSkin.xyz, feat);
    const lipC = mix(rSkin.xyz.mul(vec3(0.72, 0.5, 0.48)), rSkin.xyz, feat);
    const whiteC = mix(vec3(0.62, 0.6, 0.56), rSkin.xyz, feat);
    const cols: N[] = [rSkin.xyz, shirtC, rJeans.xyz, rBoots.xyz, rHat.xyz, rHair.xyz, overC, sleeveC, forearmC, eyeC, browC, lipC,
      vec3(0.01, 0.01, 0.012), vec3(0.06, 0.028, 0.012), rHat.xyz.mul(0.3), whiteC];
    let dressC: N = cols[cols.length - 1];
    for (let k = cols.length - 2; k >= 0; k--) dressC = select(kind.lessThan(k + 0.5), cols[k], dressC);
    const sunShare = mix(float(1), C.z, flags.x);
    const m = new MeshBasicNodeMaterial();
    m.colorNode = occlude(dressC.mul(light(nReal, sunShare)));
    skinned(m, true);
    out.rider = m;
  }
  return out;
}
