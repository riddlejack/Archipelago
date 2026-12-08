// The Wyoming room's first-scroll move PLAYED FROM A FILM (wyfilm, October 16, 2026; Jack, that evening, asked for the move off the cover photograph to the river to be a recording, as live it felt like 10 frames a second).
//
// The move (_wyoming-room.ts: ONE move on a clock, his pose to the first piece's camera) is recorded headless by
// tools/ship/wyfilm-capture.mjs: each frame the room's own, at full pixels, the river over it, for a reference
// window with an overscan round it (_wyoming-film.json: the path's constants, each frame's camera, the files).
//
// ONE TO ONE. Each window's move is its own (the page's top in the ground's frame, v0, follows the layout), so the
// window's path is worked out here from the film's constants without the engine (pathOf: the room's poseAt, A(v) and
// m(v)), and each frame of the film is shown as the window's own part of it (cropOf: the window's point A at the
// frame's progress and its half-width and half-height in metres, W / 2 / m and H / 2 / m, through the frame's recorded
// camera): exact at his pose (one eye, the photograph's field) and at the first piece (a parallel lens: a crop at
// 1:1), between them the window's eye differs from the film's by under a metre at most. The room is handed this v0
// (RoomOptions.v0), so the page's strips are laid exactly where the film lands (moved by under half a device pixel so
// the last frame's part falls on whole pixels: laid unresampled). The landings differ by window WIDTH (the layout pins
// the first screen's bottom by it), so there are films by width (desk, wide, imac, lap, small, big, phone: the
// recorder's FILMS); the smallest that holds the window's part at every frame at 1:1 plays. A window none holds keeps
// the live move (mountFilm returns null).
//
// ON THE COMPOSITOR. A video element, its part of each frame set by one transform animation (a keyframe a film frame,
// linear between) started with it; the photograph's dissolve an opacity animation started with it; the film's last
// XF ms an opacity fade over the strips when they are laid. No script runs while it plays: a main thread held by the
// engine's mount, a strip, or a loaded machine does not hold a frame of it. (A canvas the video is drawn into, as the
// trips are, needs the main thread every frame: that is what the live move stuttered on.)
//
// FETCHED WHILE THE PHOTOGRAPH IS UP: the whole file as a blob at once (so it never stalls mid-move), HEVC where the
// browser plays it (Safari, iOS, Chrome on a Mac), else H.264; the encode the window's last frame needs at 1:1 (a 1x
// window the half-height one). Until it is all here and its first frame decoded, ready() is false and the room plays
// the live move. A file over Cloudflare Pages' 25 MiB comes from the media host (lib/media.ts: filmHref), and with no
// host it is passed over for a smaller encode.
//
// Switches (on the page's address): ?wyfilm=0 the live move (as before); ?wyfilm=<film name> that film or none;
// ?wyfilmCodec=avc|hevc; ?wyfilmShow=1 the film's frame edge outlined (checks).
import data from './_wyoming-film.json';
import { mediaHref, otherOrigin } from '../../lib/media';

/* eslint-disable @typescript-eslint/no-explicit-any */
type V3 = [number, number, number];
const RAD = Math.PI / 180;

export interface FilmWindow {
  /** the window, CSS px, and its device pixel ratio */
  W: number; H: number; dpr: number;
  /** the page's ask: the water's east edge at page x arrives at page y (the room's RoomOptions.waterEnd), desktops only */
  waterEnd?: { x: number; y: number };
}
export interface Path { v0: number; A0: V3; A1: V3; d0: number; m0: number }

const geo = (data as any).geo as {
  x0: number; z0: number; xc: number; eyeY: number; yBluff: number; yWater: number; barDz: number; ppm: number; pitch: number; D: number; kpow: number;
  edge: { from: number; step: number; dz: number[] }; pose: { heading: number; pitch: number; width: number; height: number; focalPx: number };
  secs: number; lead: number; dissolve: number; xf: number;
};

/** The room's path for a window (_wyoming-room.ts: v0, A1 at the window's middle on the ride, d0, A0, m0). */
export function pathOf(w: FilmWindow, given?: number): Path {
  const g = geo, P = g.pitch * RAD, sinP = Math.sin(P), cosP = Math.cos(P);
  let v0: number;
  if (given !== undefined) v0 = given;
  else if (w.waterEnd) {
    // eastEdge(north): from the pose west, the first water on the line `north` metres from the ride's (a step every 0.1 m)
    const north = (w.waterEnd.x - w.W / 2) / g.ppm;
    const i = Math.max(0, Math.min(g.edge.dz.length - 1, Math.round((north - g.edge.from) / g.edge.step)));
    v0 = (g.z0 + g.edge.dz[i]) * sinP - g.yWater * cosP - w.waterEnd.y / g.ppm;
  } else v0 = (g.z0 + g.barDz) * sinP - g.yWater * cosP - (0.1 * w.H) / g.ppm;
  const vc = v0 + (0.5 * w.H) / g.ppm;
  const A1: V3 = [g.xc, g.yBluff, (vc + g.yBluff * cosP) / sinP];
  const h = g.pose.heading * RAD, p = g.pose.pitch * RAD;
  const f0: V3 = [Math.cos(p) * Math.cos(h), Math.sin(p), Math.cos(p) * Math.sin(h)];
  const eye: V3 = [g.x0, g.eyeY, g.z0];
  const d0 = Math.min(300, Math.max(30, (A1[0] - eye[0]) * f0[0] + (A1[1] - eye[1]) * f0[1] + (A1[2] - eye[2]) * f0[2]));
  const A0: V3 = [eye[0] + f0[0] * d0, eye[1] + f0[1] * d0, eye[2] + f0[2] * d0];
  const m0 = (g.pose.focalPx * Math.max(w.W / g.pose.width, w.H / g.pose.height)) / d0;
  return { v0, A0, A1, d0, m0 };
}

interface Cam { s: number; world: number[]; proj: number[] }
export interface FilmData {
  name: string; ref: { W: number; H: number; v0: number }; frame: { W: number; H: number }; dpr: number; mobile: boolean;
  n: number; lead: number; fps: number; frames: number; cams: Cam[];
  files: { file: string; codec: 'hevc' | 'avc'; w: number; h: number; bytes: number; mime: string; rev?: boolean; full?: boolean }[];
  still: { avif: string; jpg: string };
}

/** Column-major 4 x 4: a x b. */
const mul = (a: number[], b: number[]): number[] => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** The inverse of a rigid world matrix (rotation and translation). */
const rigidInv = (m: number[]): number[] => {
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  const t = [m[12], m[13], m[14]];
  o[12] = -(o[0] * t[0] + o[4] * t[1] + o[8] * t[2]);
  o[13] = -(o[1] * t[0] + o[5] * t[1] + o[9] * t[2]);
  o[14] = -(o[2] * t[0] + o[6] * t[1] + o[10] * t[2]);
  return o;
};

/** The window's part of each film frame, in the recorded frame's device px: [x, y, w, h] (frame j of the move, from 0). */
export function cropOf(f: FilmData, w: FilmWindow, path = pathOf(w), refPath?: Path): number[][] {
  const g = geo, Fw = f.frame.W * f.dpr, Fh = f.frame.H * f.dpr;
  // The film's own path (its reference window, laid in the frame's middle) through the same cameras: the window's part
  // is the reference's (the frame's middle, ref.W x ref.H at the film's dpr) moved by where the window's point A lands
  // against the reference's, and scaled by their spans, so what the engine did to the camera that the path does not
  // say (a centimetre here and there: 4 px of jitter at the end, read absolutely) is common to both and cancels; for
  // the reference window itself the part is the middle at every frame.
  const ref = refPath ?? pathOf({ W: f.ref.W, H: f.ref.H, dpr: f.dpr }, f.ref.v0);
  return f.cams.map((c) => {
    const v = c.s;
    const vp = mul(c.proj, rigidInv(c.world));
    const right = [c.world[0], c.world[1], c.world[2]];
    const px = (p: number[]): [number, number] => {
      const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12], y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
      const ww = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      return [((x / ww + 1) / 2) * Fw, ((1 - y / ww) / 2) * Fh];
    };
    const span = (pa: Path, W: number): { c: [number, number]; w: number } => {
      const A: V3 = [0, 1, 2].map((k) => pa.A0[k] + (pa.A1[k] - pa.A0[k]) * v) as V3;
      const hw = W / 2 / (pa.m0 * Math.pow(g.ppm / pa.m0, v));
      const at = (a: number): number[] => [A[0] + right[0] * a, A[1] + right[1] * a, A[2] + right[2] * a];
      return { c: px(A), w: px(at(hw))[0] - px(at(-hw))[0] };
    };
    const r = span(ref, f.ref.W), o = span(path, w.W);
    const cw = (f.ref.W * f.dpr * o.w) / r.w, ch = (cw * w.H) / w.W;
    const cx = Fw / 2 + (o.c[0] - r.c[0]), cy = Fh / 2 + (o.c[1] - r.c[1]);
    return [cx - cw / 2, cy - ch / 2, cw, ch];
  });
}

/** (the hand-over, November 6, 2026) Where the ground plane y = yG seen in frame 0's window (CSS px) stands in frame j's
 *  window: for each frame a 3 x 3 homography (row-major, window px to window px), the frames' own cameras through the
 *  window's crops (cropOf); null where the plane cannot be inverted. */
export function groundMaps(f: FilmData, crops: number[][], W: number, yG: number): (number[][] | null)[] {
  const Fw = f.frame.W * f.dpr, Fh = f.frame.H * f.dpr;
  const M = (j: number): number[][] => {
    const c = f.cams[j], V = mul(c.proj, rigidInv(c.world)), [cx, cy, cw] = crops[j], s = W / cw;
    // clip x, y, w of the plane's point (X, yG, Z) as a 3 x 3 on (X, Z, 1); then the film's px and the window's crop
    const Q = [[V[0], V[8], V[4] * yG + V[12]], [V[1], V[9], V[5] * yG + V[13]], [V[3], V[11], V[7] * yG + V[15]]];
    const K = [[(s * Fw) / 2, 0, s * (Fw / 2 - cx)], [0, (-s * Fh) / 2, s * (Fh / 2 - cy)], [0, 0, 1]];
    return m3(K, Q);
  };
  const i0 = inv3(M(0));
  return f.cams.map((_, j) => (i0 ? m3(M(j), i0) : null));
}
const m3 = (a: number[][], b: number[][]): number[][] => a.map((r) => [0, 1, 2].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c]));
const inv3 = (m: number[][]): number[][] | null => {
  const [a, b, c] = m[0], [d, e, g] = m[1], [h, i, k] = m[2];
  const A = e * k - g * i, B = -(d * k - g * h), C = d * i - e * h, det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [[A / det, -(b * k - c * i) / det, (b * g - c * e) / det], [B / det, (a * k - c * h) / det, -(a * g - c * d) / det], [C / det, -(a * i - b * h) / det, (a * e - b * d) / det]];
};

export interface Film {
  name: string; v0: number;
  /** the whole file here and its first frame decoded */
  ready: () => boolean;
  /** called once when ready (at once if it is) */
  onReady: (f: () => void) => void;
  /** the move: the film from its first frame, the photograph `cover` dissolving over it; `fadeOut`: the film's last XF ms
   *  fade over what lies under it (the page's strips, laid). Resolves at its end, its last frame standing. */
  play: (cover: HTMLElement | null, fadeOut: boolean) => Promise<void>;
  /** reduced motion: the last frame at once (the still), the photograph off */
  cut: (cover: HTMLElement | null) => Promise<void>;
  /** its last frame laid on the page (it scrolls away with the page's first screen) */
  stand: () => void;
  /** gone (faded over `ms`); reset for the next time the photograph is up */
  done: (ms: number) => void;
  info: () => Record<string, unknown>;
  /** (checks) film frame j (from 0, the lead's copies first) shown still, as the window's part of it */
  at: (j: number) => Promise<void>;
  /** (wyfilm-max) the way up from the film too: its reversed file is here */
  canBack: () => boolean;
  /** the move backwards from the first piece to his pose, the photograph dissolving back in over its last DIS ms
   *  (its opacity left at 1); resolves at its end, the layer still up (done() puts it away) */
  back: (cover: HTMLElement | null) => Promise<void>;
}

type Pick = { f: FilmData; file: FilmData['files'][number]; crops: number[][]; k: number; kMax: number; path: Path; back: boolean };
/** The film and the file this window plays, or null (no film holds its part, or ?wyfilm=0, or a switch that changes the
 *  move): the live move then. Asks nothing of the page but the browser's codecs (canPlayType), so the islands page and
 *  the trip can ask it before the room exists (wyfilm2: warmFilm). */
export function chooseFilm(w: FilmWindow, q: URLSearchParams): (Pick & { why: Record<string, unknown>[]; own: Path }) | null {
  const want = q.get('wyfilm');
  if (want === '0') return null;
  // any switch that changes the move's path or its look: the live move
  for (const k of ['top', 'end', 'ppm', 'pitch', 'secs', 'dissolve', 'lead', 'xf', 'kpow', 'D', 'bar', 'dn', 's', 'mtier', 'riverMove', 'river', 'v0', 'filmW']) if (q.has(k)) return null;
  const films = (data as any).films as Record<string, FilmData>;
  const path = pathOf(w);
  /** (checks) why each film did or did not serve */
  const why: Record<string, unknown>[] = [];
  const test = document.createElement('video');
  const plays = (mime: string): boolean => !!test.canPlayType(mime);
  const codecs: ('hevc' | 'avc')[] = q.get('wyfilmCodec') === 'avc' ? ['avc'] : q.get('wyfilmCodec') === 'hevc' ? ['hevc'] : ['hevc', 'avc'];
  let pick: Pick | null = null;
  for (const f of Object.values(films)) {
    if (want && want !== '1' && f.name !== want) continue;
    const Fw = f.frame.W * f.dpr, Fh = f.frame.H * f.dpr;
    const holds = (c: number[][]): number => c.findIndex(([x, y, cw, ch]) => !(x >= -1.5 && y >= -1.5 && x + cw <= Fw + 1.5 && y + ch <= Fh + 1.5));
    // The last frame's part on the device pixel grid: the window's page top moved by the fraction of a device pixel
    // (under 0.5 device px, 0.25 CSS px of ground) that puts the part's top on a whole pixel, so the film's last frame
    // is laid unresampled over strips drawn at that same top (the room is handed this v0), not a fraction off them
    const c0 = cropOf(f, w, path), l0 = c0[c0.length - 1], r = (w.W * w.dpr) / l0[2];
    const frac = l0[1] * r - Math.round(l0[1] * r);
    const fpath = Math.abs(frac) > 0.01 ? pathOf(w, path.v0 - frac / r / (geo.ppm * f.dpr)) : path;
    const crops = fpath === path ? c0 : cropOf(f, w, fpath);
    const out = holds(crops);
    why.push({ film: f.name, out, at: out >= 0 ? crops[out].map((x) => Math.round(x)) : null, frame: [Fw, Fh] });
    if (out >= 0) continue;
    const last = crops[crops.length - 1];
    // (wyfilm coverage, October 28) the most device px a window px any frame needs: the start (his photograph's field)
    // is where a film whose reference window is smaller than the window draws above 1:1, while every film that holds a
    // window lands at 1:1, so the films are scored by that: anything at or under 1.1 alike (above it is visibly soft),
    // then the fewest bytes (the film must be here before the scroll)
    const needMax = Math.max(...crops.map((c) => (w.W * w.dpr) / c[2]));
    for (const codec of codecs) {
      // (October 30; Jack put quality ahead of Pages' 25 MiB a file) a class whose film went coarser than
      // CRF 32 to fit has a full-quality pair (`full`, the media host's when over the limit), which stands in for the
      // capped file of its size (?filmfull=0: the capped ones alone)
      const can = f.files.filter((x) => x.codec === codec && !x.rev && (!x.full || q.get('filmfull') !== '0') && plays(x.mime) && filmHref(x) !== null);
      const files = can.filter((x) => x.full || !can.some((y) => y.full && y.w === x.w && y.h === x.h)).sort((a, b) => a.h - b.h);
      if (!files.length) continue;
      // the smallest whose last frame holds the window's device px (within 4%), else the largest
      const need = (w.W * w.dpr) / last[2];
      const file = files.find((x) => (need * Fw) / x.w <= 1.04) ?? files[files.length - 1];
      const k = (need * Fw) / file.w, kMax = (needMax * Fw) / file.w;
      const score = (p: { kMax: number }): number => (p.kMax <= 1.1 ? 1 : p.kMax);
      // (wyfilm-max, October 29) a film with its reversed file first, so the way up plays a film wherever one holds the
      // window (with the films part re-recorded, a film without one won on bytes and the way up was live)
      const back = f.files.some((x) => x.rev && x.codec === file.codec && x.w === file.w && x.h === file.h && !!x.full === !!file.full);
      if (!pick || (back !== pick.back ? back : score({ kMax }) < score(pick) - 0.04 || (Math.abs(score({ kMax }) - score(pick)) <= 0.04 && file.bytes < pick.file.bytes))) pick = { f, file, crops, k, kMax, path: fpath, back };
      break;
    }
  }
  return pick ? { ...pick, why, own: path } : null;
}

const filmBase = (): string => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/film/`;
/** where a film's file is fetched from: the site, or the media host for one over Pages' limit (null: over it, no host) */
const filmHref = (file: { file: string; bytes: number }): string | null => mediaHref(`/_islands/wyoming/film/${file.file}`, file.bytes);

/** (wyfilm2) The room's window as the room will measure it, from the browser window alone, before the room exists:
 *  the page's ask (FilmWindow.waterEnd: the water's east edge at the column's right less 24 px, arriving 24 px above
 *  the caterpillar's slot) from the room's layout (photography/wyoming/_page.ts mountGround). Measured headless at
 *  nine windows 1280 to 2560 wide, 700 to 1440 high (out-wyfilm2/scripts/layout.mjs, October 16): the column runs
 *  from the rail (Room.astro: clamp(260px, 24vw, 340px)) to the window's right; the slot's top is the site bar (56)
 *  plus the photograph (the window's height) plus the rows above it, 0.96041 of the column's width less 21.64 px, to
 *  0.01 px at all nine. A window under 960 wide asks nothing (the room's default top). If the room's rows change, the
 *  guess goes wrong and the room fetches its own film after the navigation (a wasted warm, nothing worse):
 *  tools/page-checks/wyfilm.mjs warm checks the guess against the room's own pick.
 *  (wyfilm coverage, October 28: the page measured at 559 windows, tools/page-checks/wyfilm-cover.mjs sweep --we)
 *  The rows now stand 2 px higher (less 23.64 px), and a short window's rows are held by its height: at most 2.16004
 *  of it plus 33.98 px (the photographs' heights follow the window's there), which every window 1920 and wider and
 *  under about 900 high meets, and the wide screens at 1x (3840 x 1080, 5120 x 1440: the guess was 9.7 and 14.2 m
 *  of ground off). To 0.02 px at 541 of the 554 desktops; the other 13 are short wide windows where one row is held
 *  and the next is not (1920 to 2560 wide, 700 to 982 high: 3 to 25 px under this).
 *  (call 8c, October 29) On a window at least 2.2 times as wide as it is tall (21:9, 32:9; Room.astro's
 *  min-aspect-ratio: 11/5) the column is capped at a 3:2 photograph the window's height plus 64 px and centred in what
 *  the rail leaves (--col-cap and --col-x): the rows follow the capped column and its right edge stands the gap short
 *  of the window's. Every narrower window, a maximised 16:9 browser among them, is as above. */
export function windowGuess(W = window.innerWidth, H = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2)): FilmWindow {
  if (W < 960) return { W, H, dpr };
  const rail = Math.min(340, Math.max(260, 0.24 * W));
  const gap = W * 5 < H * 11 ? 0 : Math.max(0, (W - rail - (1.5 * H + 64)) / 2);
  const rows = Math.min(0.960413 * (W - rail - 2 * gap) - 23.637, 2.16004 * H + 33.98);
  return { W, H, dpr, waterEnd: { x: W - gap - 24, y: 56 + H + rows - 24 } };
}

const warmed = new Set<string>();
/** (wyfilm2) The film the arriving window will play, asked for now (Enter's descent into Wyoming from the islands page,
 *  the trip's click into it from another room), as a prefetch: it goes on after the navigation (Chrome keeps a
 *  prefetch going past the page that asked for it, and keeps it five minutes) and lands in the HTTP cache, where the
 *  room's fetch (mountFilm) finds it, or joins it while it is still coming. Reduced motion: the still. Returns what it
 *  asked for (checks), or null. ?wyfilm=0 and the switches that change the move: nothing. */
export function warmFilm(q = new URLSearchParams(location.search)): string | null {
  const w = windowGuess();
  const pick = chooseFilm(w, q);
  if (!pick) return null;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const url = still ? filmBase() + pick.f.still.avif : (filmHref(pick.file) as string);
  if (warmed.has(url)) return url;
  warmed.add(url);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  if (otherOrigin(url)) link.crossOrigin = 'anonymous';   // the room's fetch is a CORS request: the same mode shares the cache
  link.href = url;
  document.head.appendChild(link);
  return url;
}

/** The film for this window, or null (no film holds its part, or ?wyfilm=0): the live move then. `host`: where the
 *  film's layer goes (beside the engine's window, in the same stacking). */
export function mountFilm(host: HTMLElement, w: FilmWindow, q: URLSearchParams): Film | null {
  const chosen = chooseFilm(w, q);
  (window as any).__wyFilmWhy = chosen ? { path: chosen.own, why: chosen.why } : null;
  if (!chosen) return null;
  const pick = chosen, path = chosen.own;
  const { f, file, crops, path: fp } = pick;
  const base = filmBase();
  const Fw = f.frame.W * f.dpr, sc = file.w / Fw; // encode px a recorded px

  // ---- the layer: fixed over the window like the engine's (#island), hidden until the move
  const layer = document.createElement('div');
  layer.id = 'wy-film';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:1;visibility:hidden;contain:strict';
  const video = document.createElement('video');
  video.muted = true; video.defaultMuted = true; video.playsInline = true; video.preload = 'auto';
  video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.setAttribute('disablepictureinpicture', ''); video.setAttribute('disableremoteplayback', '');
  video.style.cssText = `position:absolute;left:0;top:0;width:${file.w}px;height:${file.h}px;max-width:none;transform-origin:0 0;will-change:transform`;
  layer.appendChild(video);
  if (q.get('wyfilmShow') === '1') video.style.outline = '6px solid #f0f';
  host.appendChild(layer);
  /** frame j's transform: its part of the frame over the window */
  const tf = (j: number): string => {
    const [x, y, cw] = crops[Math.max(0, Math.min(crops.length - 1, j))];
    const k = w.W / (cw * sc);
    return `matrix(${k}, 0, 0, ${k}, ${-x * sc * k}, ${-y * sc * k})`;
  };
  const lastTf = tf(crops.length - 1);
  video.style.transform = tf(0);
  // (wyfilm-max, October 29; Jack: scrolling up plainly ran live, slowing and stuttering) THE WAY UP FROM A FILM TOO: the same frames reversed (tools/ship/wyfilm-capture.mjs --rev), the same
  // encode, a second video in the layer; fetched once the forward one is here (never in its way), and played like it
  const revOf = (x: typeof file): typeof file | null => f.files.find((y) => y.rev && y.codec === x.codec && y.h === x.h && y.w === x.w && !!y.full === !!x.full) ?? null;
  // the file fetched: the chosen one, or (a full-quality file that did not come or decode) its capped twin, the same size
  let src = file;
  const revFile = revOf(file);
  const rv = revFile && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.createElement('video') : null;
  if (rv) {
    rv.muted = true; rv.defaultMuted = true; rv.playsInline = true; rv.preload = 'auto';
    for (const a of ['muted', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback']) rv.setAttribute(a, '');
    rv.style.cssText = `position:absolute;left:0;top:0;width:${file.w}px;height:${file.h}px;max-width:none;transform-origin:0 0;will-change:transform;visibility:hidden;transform:${tf(crops.length - 1)}`;
    layer.appendChild(rv);
  }
  let revOk = false, revError = '';
  const fetchRev = async (): Promise<void> => {
    const rf = revOf(src);
    if (!rv || !rf) return;
    try {
      const r = await fetch(filmHref(rf) as string);
      if (!r.ok) throw new Error(`${r.status}`);
      rv.src = URL.createObjectURL(await r.blob());
      await new Promise<void>((res, rej) => {
        rv.addEventListener('loadeddata', () => res(), { once: true });
        rv.addEventListener('error', () => rej(new Error(rv.error?.message || 'the reversed film did not decode')), { once: true });
        rv.load();
      });
      revOk = true;
    } catch (e) { revError = String((e as Error)?.message ?? e); }
  };

  let ok = false, failed = false, url = '';
  const waiters: (() => void)[] = [];
  const stat = { fetchMs: 0, bytes: 0, decodeMs: 0, played: 0, startLag: 0, error: '', t0: 0, readyAt: 0 };
  const t0 = performance.now();
  stat.t0 = Math.round(t0);
  // reduced motion: the cut, so the last frame only, as a still (AVIF, else JPEG: the recorded frame's own px)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let img: HTMLImageElement | null = null;
  if (still) {
    video.remove();
    img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    const k = w.W / crops[crops.length - 1][2], [x, y] = crops[crops.length - 1];
    img.style.cssText = `position:absolute;left:0;top:0;width:${Fw}px;height:${f.frame.H * f.dpr}px;max-width:none;transform-origin:0 0;transform:matrix(${k}, 0, 0, ${k}, ${-x * k}, ${-y * k})`;
    layer.appendChild(img);
  }
  void (async () => {
    try {
      if (img) {
        for (const src of [f.still.avif, f.still.jpg]) {
          img.src = base + src;
          try { await img.decode(); break; } catch { if (src === f.still.jpg) throw new Error('the still did not decode'); }
        }
        stat.fetchMs = Math.round(performance.now() - t0);
        ok = true;
        for (const f2 of waiters.splice(0)) f2();
        return;
      }
      let t1 = 0;
      for (;;) {
        try {
          const r = await fetch(filmHref(src) as string);
          if (!r.ok) throw new Error(`${r.status}`);
          const blob = await r.blob();
          stat.fetchMs = Math.round(performance.now() - t0); stat.bytes = blob.size;
          url = URL.createObjectURL(blob);
          t1 = performance.now();
          video.src = url;
          await new Promise<void>((res, rej) => {
            const done = (): void => { video.removeEventListener('loadeddata', done); res(); };
            video.addEventListener('loadeddata', done);
            video.addEventListener('error', () => rej(new Error(video.error?.message || 'the film did not decode')), { once: true });
            video.load();
          });
          break;
        } catch (e) {
          // a full-quality file that did not come (the media host out of reach) or decode: its capped twin
          const twin = src.full ? f.files.find((x) => !x.full && !x.rev && x.codec === src.codec && x.w === src.w && x.h === src.h && filmHref(x) !== null) : undefined;
          if (!twin) throw e;
          stat.error = `full: ${String((e as Error)?.message ?? e)}`;
          src = twin;
        }
      }
      stat.decodeMs = Math.round(performance.now() - t1);
      stat.readyAt = Math.round(performance.now());
      ok = true;
      for (const f2 of waiters.splice(0)) f2();
      void fetchRev();
    } catch (e) {
      failed = true; stat.error = String((e as Error)?.message ?? e);
      layer.remove();
    }
  })();

  let anims: Animation[] = [];
  const cancel = (): void => { for (const a of anims.splice(0)) a.cancel(); };
  const DUR = ((f.frames - 1) / f.fps) * 1000, XF = geo.xf * 1000, DIS = geo.dissolve * 1000;
  let mode: 'off' | 'play' | 'end' | 'stand' | 'back' = 'off';
  let backs = 0;
  const toFixed = (): void => { layer.style.width = ''; layer.style.height = ''; layer.style.position = 'fixed'; layer.style.inset = '0'; };
  return {
    name: f.name, v0: fp.v0,
    ready: () => ok && !failed,
    onReady: (fn) => { if (ok) fn(); else if (!failed) waiters.push(fn); },
    play: async (cover, fadeOut) => {
      cancel();
      toFixed();
      mode = 'play';
      if (rv) { rv.pause(); rv.style.visibility = 'hidden'; }
      video.style.visibility = '';
      video.currentTime = 0;
      video.style.transform = tf(0);
      layer.style.opacity = '1';
      layer.style.visibility = 'visible';
      const a = performance.now();
      const started = video.play();
      // the part of each frame, and the photograph's dissolve, on the compositor from the play
      const keys = crops.map((_, j) => ({ transform: tf(j) }));
      anims.push(video.animate([...Array(f.lead).fill(0).map(() => ({ transform: tf(0) })), ...keys], { duration: DUR, easing: 'linear', fill: 'forwards' }));
      if (cover) anims.push(cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: DIS, easing: 'linear', fill: 'forwards' }));
      if (fadeOut) anims.push(layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: XF, delay: DUR + 1000 / f.fps - XF, easing: 'ease-in-out', fill: 'forwards' }));
      try { await started; } catch { /* (a refused play ends at once below) */ }
      stat.startLag = Math.round(performance.now() - a);
      // the video's time keeps the animations' (they started at the call; the first frames are the lead's, one picture)
      for (const an of anims) { const tg = (an.effect as KeyframeEffect | null)?.target; if (tg === video || tg === layer) an.currentTime = video.currentTime * 1000; }
      await new Promise<void>((res) => {
        let gone = false;
        const end = (): void => { if (gone) return; gone = true; video.removeEventListener('ended', end); res(); };
        video.addEventListener('ended', end);
        window.setTimeout(end, DUR + 1000 / f.fps + 800);
      });
      stat.played++;
      mode = 'end';
      video.style.transform = lastTf;
    },
    cut: async (cover) => {
      cancel(); toFixed();
      mode = 'end';
      video.style.transform = lastTf;
      try { video.currentTime = video.duration || DUR / 1000; } catch { /* (not loaded: the still below) */ }
      layer.style.opacity = '1';
      layer.style.visibility = 'visible';
      if (cover) cover.style.opacity = '0';
    },
    stand: () => {
      if (mode === 'off') return;
      // on the page: absolute in the host (a block at the page's top), placed where the window's first screen is
      const r = host.getBoundingClientRect();
      layer.style.position = 'absolute';
      layer.style.inset = 'auto';
      layer.style.left = `${-r.left - window.scrollX}px`;
      layer.style.top = `${-r.top - window.scrollY}px`;
      layer.style.width = `${w.W}px`;
      layer.style.height = `${w.H}px`;
      mode = 'stand';
    },
    done: (ms) => {
      const fin = (): void => { cancel(); layer.style.visibility = 'hidden'; layer.style.opacity = '1'; toFixed(); video.pause(); if (rv) { rv.pause(); rv.style.visibility = 'hidden'; } video.style.visibility = ''; mode = 'off'; };
      if (ms > 0 && layer.style.visibility === 'visible' && mode !== 'off') {
        const an = layer.animate([{ opacity: getComputedStyle(layer).opacity }, { opacity: 0 }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' });
        anims.push(an);
        an.finished.then(fin, fin);
      } else fin();
    },
    at: async (j) => {
      cancel(); toFixed();
      video.pause();
      video.style.transform = tf(j - f.lead);
      video.currentTime = (j + 0.5) / f.fps;
      await new Promise<void>((r) => { video.addEventListener('seeked', () => r(), { once: true }); window.setTimeout(r, 2000); });
      layer.style.opacity = '1'; layer.style.visibility = 'visible'; mode = 'end';
    },
    canBack: () => revOk && !failed,
    back: async (cover) => {
      if (!rv || !revOk) return;
      cancel(); toFixed();
      mode = 'back';
      video.pause(); video.style.visibility = 'hidden';
      rv.currentTime = 0;
      rv.style.transform = lastTf;
      rv.style.visibility = 'visible';
      layer.style.opacity = '1'; layer.style.visibility = 'visible';
      const started = rv.play();
      // the forward film's frames the other way round, its lead (his pose held) now at the end; the layer comes up over
      // the strips it was laid on in XF ms (the same picture), and the photograph dissolves in over the last DIS ms
      const keys = crops.map((_, j) => ({ transform: tf(crops.length - 1 - j) }));
      anims.push(rv.animate([...keys, ...Array(f.lead).fill(0).map(() => ({ transform: tf(0) }))], { duration: DUR, easing: 'linear', fill: 'forwards' }));
      anims.push(layer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: XF, easing: 'ease-in-out' }));
      if (cover) { cover.style.visibility = ''; anims.push(cover.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DIS, delay: Math.max(0, DUR + 1000 / f.fps - DIS), easing: 'linear', fill: 'both' })); }
      try { await started; } catch { /* (refused: it ends below) */ }
      for (const an of anims) { const tg = (an.effect as KeyframeEffect | null)?.target; if (tg === rv) an.currentTime = rv.currentTime * 1000; }
      await new Promise<void>((res) => {
        let gone = false;
        const end = (): void => { if (gone) return; gone = true; rv.removeEventListener('ended', end); res(); };
        rv.addEventListener('ended', end);
        window.setTimeout(end, DUR + 1000 / f.fps + 800);
      });
      if (cover) cover.style.opacity = '';
      backs++;
    },
    info: () => ({ film: f.name, file: src.file, rev: revOf(src)?.file ?? null, full: !!src.full, revReady: revOk, revError, backs, codec: src.codec, w: src.w, h: src.h, mb: +(src.bytes / 1e6).toFixed(2), k: +pick.k.toFixed(3), kMax: +pick.kMax.toFixed(3), ready: ok, failed, mode, v0: +fp.v0.toFixed(4), v0own: +path.v0.toFixed(4), ...stat, crop0: crops[0].map((x) => +x.toFixed(1)), crop1: crops[crops.length - 1].map((x) => +x.toFixed(1)) }),
  };
}


// ---- (wyfilm2) THE ENDING'S TILT FROM A FILM. The ending (_wyoming-room-ending.ts: at the page's foot the camera tilts
// back up on a clock, from the ride's lens over the page's last window to his pose's heading, pitch and lens from an
// eye east of the foot) is recorded as the move is (tools/ship/wyfilm-capture.mjs --ending): frame i the foot's path
// at v = 1 - ease(i / 60 / secs), the room's own draw at full pixels, for a reference window in an overscan frame
// (_wyoming-end-film.json: each frame's camera, the reference window's foot path). The window's foot path is the
// room's own (__room.film.foot: the ground's place of its last window, which follows the page's height and the
// strips' third of a window), so each frame is shown as the window's part of it through the frame's camera (cropOf
// with the reference's foot path), on the compositor (one transform animation, started with the video). The night's
// grade, the sunset's glow and the link's copy stay the ending's own layers over it (the film is the engine's picture
// alone). The engine is not asked for anything while it plays: the strips go on being made under it.
export interface FootPath { A0: V3; A1: V3; d0: number; m0: number; vc: number }
export interface EndFilmData extends Omit<FilmData, 'ref'> {
  ref: { W: number; H: number; v0: number; foot: FootPath };
  /** (--fill) the held first frame at full pixels, laid over the half-pixel film's hold and the reversed film's end */
  first?: { avif: string; jpg: string };
  /** (sundown, November 6) recorded at the sundown (tools/ship/wyfilm-capture.mjs --sunset): the ending's grade and glow
   *  are in its frames (over the reference window's part), so the page lays none over it */
  sunset?: { utc: string; az: number; alt: number; blend: [number, number] };
}
export interface EndFilm {
  name: string;
  /** (sundown) its frames carry their own grade: the ending's veil and glow stay off over it */
  graded?: boolean;
  ready: () => boolean;
  /** the tilt from its first frame (its lead: the first frame held for the ending's fade in); resolves at its end, the last frame standing, or when stopped.
   *  `onPage`: (the hand-over) called with false when the page's own picture over the film is half gone */
  play: (onPage?: (page: boolean) => void) => Promise<void>;
  /** stopped where it stands (the way up began), and gone on from there (back at the foot) */
  pause: () => void;
  resume: () => Promise<void>;
  /** reduced motion: the last frame at once */
  cut: () => void;
  /** put away (hidden, back to its first frame) */
  off: () => void;
  info: () => Record<string, unknown>;
  /** (checks) frame j shown still */
  at: (j: number) => Promise<void>;
  /** (wyfilm-max) the tilt back down: its reversed file is here */
  canBack: () => boolean;
  /** the tilt back from where it stands (its end, or where it was stopped) to the foot's first frame, the strips' own
   *  view; resolves at its end, the layer still up (off() puts it away). `onPage`: called with true when the page's own
   *  picture is half back over it */
  back: (onPage?: (page: boolean) => void) => Promise<void>;
  /** (the hand-over) whether the page's own picture lies over the film's ends */
  page?: boolean;
}
/** (the hand-over) `page(above, into)`: the page's last window as it shows now, and `above` CSS px of ground over it,
 *  drawn into `into` (the window's width at the film's dpr); false if the page has none to give */
export interface EndFilmOpts { page?: (above: number, into: HTMLCanvasElement) => boolean }

type EndPick = { f: EndFilmData; file: FilmData['files'][number]; crops: number[][]; k: number; back: boolean };
/** The ending's film and file this window plays at its foot (`pick`; null where none holds its part: the live tilt
 *  then), and why each film did or did not serve. `foot`: the window's foot path (the room's __room.film.foot), `films`
 *  the ending's data (_wyoming-end-film.json). Asks nothing of the page but the browser's codecs (canPlayType), so a
 *  check can ask it for any window (tools/page-checks/wyfilm-cover.mjs). The switches are mountEndFilm's. */
export function chooseEndFilm(w: FilmWindow, foot: FootPath, q: URLSearchParams, films: Record<string, EndFilmData>): { pick: EndPick | null; why: Record<string, unknown>[] } {
  const test = document.createElement('video');
  const codecs: ('hevc' | 'avc')[] = q.get('wyfilmCodec') === 'avc' ? ['avc'] : q.get('wyfilmCodec') === 'hevc' ? ['hevc'] : ['hevc', 'avc'];
  const want = q.get('endfilm');
  const why: Record<string, unknown>[] = [];
  let pick: EndPick | null = null;
  const asPath = (p: FootPath): Path => ({ v0: p.vc, A0: p.A0, A1: p.A1, d0: p.d0, m0: p.m0 });
  for (const f of Object.values(films)) {
    if (want && want !== '1' && f.name !== want) continue;
    const Fw = f.frame.W * f.dpr, Fh = f.frame.H * f.dpr;
    const crops = cropOf(f as unknown as FilmData, w, asPath(foot), asPath(f.ref.foot));
    const out = crops.findIndex(([x, y, cw, ch]) => !(x >= -1.5 && y >= -1.5 && x + cw <= Fw + 1.5 && y + ch <= Fh + 1.5));
    why.push({ film: f.name, out, at: out >= 0 ? crops[out].map((x) => Math.round(x)) : null });
    if (out >= 0) continue;
    // the most device px any frame needs (the tilt's first frame, at the ride's lens, is the one shown longest at 1:1)
    const need = Math.max(...crops.map((c) => (w.W * w.dpr) / c[2]));
    // (wyfilm coverage, October 28) The endings were encoded at half the recorded pixels (the live tilt's own), so a 2x
    // window's design was 2 window px a film px: anything at or under 2.2 counted alike, then the fewest bytes.
    // (October 30, the full-pixel films; Jack put quality first) the sharpest first: anything at or under
    // 1.1 window px a film px counts alike, then the fewest bytes (at 1440 x 900 the old rule took uhd's 1x film at 1.3
    // over a full-pixel film at 1)
    const score = (k: number): number => (k <= 1.1 ? 1 : k);
    for (const codec of codecs) {
      // (October 30; Jack put quality ahead of Pages' 25 MiB a file) the full-pixel files where the build
      // can serve them (over the limit: the media host, lib/media.ts; ?filmfull=0: the capped ones alone)
      const can = f.files.filter((x) => x.codec === codec && !x.rev && (!x.full || q.get('filmfull') !== '0') && filmHref(x) !== null && !!test.canPlayType(x.mime));
      // a full-pixel file here stands in for the capped one of its size (a class recorded at 1x has both at one size)
      const files = can.filter((x) => x.full || !can.some((y) => y.full && y.w === x.w && y.h === x.h)).sort((a, b) => a.h - b.h);
      if (!files.length) continue;
      const file = files.find((x) => (need * Fw) / x.w <= 1.04) ?? files[files.length - 1];
      const k = (need * Fw) / file.w;
      // (wyfilm-max, October 29) a film with its reversed file first, so the turn back plays a film wherever one holds
      // the foot (m13's max-detail ending lost to big's older half-pixel film on bytes, and the turn back was the slide)
      const back = f.files.some((x) => x.rev && x.codec === file.codec && x.w === file.w && x.h === file.h && !!x.full === !!file.full);
      if (!pick || (back !== pick.back ? back : score(k) < score(pick.k) - 0.04 || (Math.abs(score(k) - score(pick.k)) <= 0.04 && file.bytes < pick.file.bytes))) pick = { f, file, crops, k, back };
      break;
    }
  }
  return { pick, why };
}

/** The ending's film for this window, or null (none holds its part, ?wyfilm=0 or ?endfilm=0, or a switch that changes the
 *  ending's path): the live tilt then. `host`: the engine's window (#island); the film's layer goes in it under the
 *  ending's grade. Fetched at once (the ending calls this as the page nears its foot). */
export async function mountEndFilm(host: HTMLElement, w: FilmWindow, foot: FootPath, q: URLSearchParams, opts: EndFilmOpts = {}): Promise<EndFilm | null> {
  if (q.get('wyfilm') === '0' || q.get('endfilm') === '0') return null;
  for (const k of ['ppm', 'pitch', 'endSecs', 'endBack', 'endUp', 'endD', 'wypolish', 'wrap', 'edgeDz', 'mtier', 'footVc', 'filmW']) if (q.has(k)) return null;
  const data2 = (await import('./_wyoming-end-film.json')).default as any;
  const { pick, why } = chooseEndFilm(w, foot, q, (data2.films ?? {}) as Record<string, EndFilmData>);
  (window as any).__wyEndFilmWhy = why;
  if (!pick) return null;
  const { f, file, crops } = pick;
  const base = filmBase(), Fw = f.frame.W * f.dpr, sc = file.w / Fw;
  const layer = document.createElement('div');
  layer.id = 'wy-end-film';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1;visibility:hidden;contain:strict';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tf = (j: number, s2 = sc): string => {
    const [x, y, cw] = crops[Math.max(0, Math.min(crops.length - 1, j))];
    const k = w.W / (cw * s2);
    return `matrix(${k}, 0, 0, ${k}, ${-x * s2 * k}, ${-y * s2 * k})`;
  };
  const el: HTMLVideoElement | HTMLImageElement = still ? document.createElement('img') : document.createElement('video');
  if (el instanceof HTMLVideoElement) {
    el.muted = true; el.defaultMuted = true; el.playsInline = true; el.preload = 'auto';
    for (const a of ['muted', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback']) el.setAttribute(a, '');
    el.style.cssText = `position:absolute;left:0;top:0;width:${file.w}px;height:${file.h}px;max-width:none;transform-origin:0 0;will-change:transform;transform:${tf(0)}`;
  } else {
    el.alt = ''; el.decoding = 'async';
    el.style.cssText = `position:absolute;left:0;top:0;width:${Fw}px;height:${f.frame.H * f.dpr}px;max-width:none;transform-origin:0 0;transform:${tf(crops.length - 1, 1)}`;
  }
  layer.appendChild(el);
  // (wyfilm-max, October 29; Jack: going back up over the recorded camera move did not reverse it) THE TILT BACK: the same frames reversed (wyfilm-capture.mjs --rev), a second video in the layer,
  // fetched once the forward one is here
  const revFile = el instanceof HTMLVideoElement ? f.files.find((x) => x.rev && x.codec === file.codec && x.h === file.h && x.w === file.w && !!x.full === !!file.full) ?? null : null;
  const rv = revFile ? document.createElement('video') : null;
  if (rv) {
    rv.muted = true; rv.defaultMuted = true; rv.playsInline = true; rv.preload = 'auto';
    for (const a of ['muted', 'playsinline', 'disablepictureinpicture', 'disableremoteplayback']) rv.setAttribute(a, '');
    rv.style.cssText = `position:absolute;left:0;top:0;width:${file.w}px;height:${file.h}px;max-width:none;transform-origin:0 0;will-change:transform;visibility:hidden;transform:${tf(crops.length - 1)}`;
    layer.appendChild(rv);
  }
  // (wyfilm-max, October 29: half pixels filling the cap, the orchestrator's pick) THE HELD FRAME: the film's first frame
  // at full pixels over the film while it holds (the hold, and the reversed film's last frames), where the picture
  // stands at 1:1 on the page's last window; gone at the first frame that moves. ?endfirst=0: the film's own hold
  const fs = el instanceof HTMLVideoElement && f.first && file.w < Fw - 2 && q.get('endfirst') !== '0' ? document.createElement('img') : null;
  if (fs) {
    fs.alt = ''; fs.decoding = 'async';
    fs.style.cssText = `position:absolute;left:0;top:0;width:${Fw}px;height:${f.frame.H * f.dpr}px;max-width:none;transform-origin:0 0;opacity:0;transform:${tf(0, 1)}`;
    layer.appendChild(fs);
  }
  // (the hand-over, November 6, 2026; the proxy's F1 of c7cc34d7: the reversed film's last frame, then 150 ms later the
  // page, "a bright strip a ninth of the window wide appears, the sage darker and crisper, every rail line flips";
  // Jack: going back up over the recorded camera move did not reverse it)
  // THE PAGE'S OWN PICTURE AT EITHER END. The film's first frame is the foot's path as the engine draws it (the
  // recorder): no trail (the strips take the sage off the words' range and bake the dust, strip by strip, in page px),
  // no evening (the strips' own pass, with the low sun's long shade), and the old ending's veil and glow baked in
  // (wyfilm-capture.mjs --sunset, its A at frame 0), so it is not the page's last window, and the way back ended on it
  // with the page put back in one frame. A recording cannot carry the page's: the trail's wander and the evening go by
  // the page's px, and the page's height follows the window's. So the page's own last window (and AB px of ground
  // above it), copied from its strips (EndFilmOpts.page), lies over the film: whole through the hold, carried with the
  // ground as the camera tips up (the plane at the foot's height through each frame's own camera: a matrix3d a frame,
  // keyed with the film's own transform on the compositor), and gone between the move's J0th and J1th frames, as the
  // film's light comes in; the way back the same reversed, its pixels taken again from the strips each frame while it
  // shows, so the film ends on the page as it is. ?endpage=0: none, the film's own frames at both ends (as before);
  // ?endpageJ=2,26 (the move's frames over which it goes); ?endpageY= (the plane's height, m; default the foot's)
  const PJ = (q.get('endpageJ') ?? '').split(',').map((x) => (x === '' ? NaN : Number(x)));
  const J0 = Number.isFinite(PJ[0]) ? Math.max(0, PJ[0]) : 2;
  let J1 = Math.max(J0 + 1, Number.isFinite(PJ[1]) ? PJ[1] : 26);
  const AB = Math.ceil(w.H * 0.3);
  const pg = el instanceof HTMLVideoElement && opts.page && q.get('endpage') !== '0' ? document.createElement('canvas') : null;
  let pgKeys: Keyframe[] = [];
  const pgAlpha = (j: number): number => { if (j <= J0) return 1; if (j >= J1) return 0; const t = (j - J0) / (J1 - J0); return 1 - t * t * (3 - 2 * t); };
  if (pg) {
    const yG = q.has('endpageY') && Number.isFinite(Number(q.get('endpageY'))) ? Number(q.get('endpageY')) : foot.A1[1];
    const maps = groundMaps(f as unknown as FilmData, crops, w.W, yG);
    const up: number[][] = [[1, 0, 0], [0, 1, -AB], [0, 0, 1]];
    const T = (j: number): number[][] | null => { const Hm = maps[j]; return Hm ? m3(Hm, up) : null; };
    // the picture's corners in front of the eye at every frame it shows (else it ends there)
    for (let j = 1; j <= J1 && j < maps.length; j++) {
      const t = T(j);
      if (!t || ![[0, 0], [w.W, 0], [0, w.H + AB], [w.W, w.H + AB]].every(([x, y]) => t[2][0] * x + t[2][1] * y + t[2][2] > 0.05)) { J1 = Math.max(J0 + 1, j - 1); break; }
    }
    const css = (t: number[][]): string => `matrix3d(${[t[0][0], t[1][0], 0, t[2][0], t[0][1], t[1][1], 0, t[2][1], 0, 0, 1, 0, t[0][2], t[1][2], 0, t[2][2]].map((x) => +x.toPrecision(9)).join(', ')})`;
    const t0 = T(0) ?? up;
    pgKeys = Array.from({ length: f.frames }, (_, i) => { const j = Math.max(0, i - f.lead); return { transform: css(T(Math.min(j, J1)) ?? t0), opacity: pgAlpha(j) }; });
    // (its top AB px are over the window at the start; feathered, should the ground over them come into it)
    pg.style.cssText = `position:absolute;left:0;top:0;width:${w.W}px;height:${w.H + AB}px;max-width:none;transform-origin:0 0;opacity:0;visibility:hidden;will-change:transform,opacity;pointer-events:none;-webkit-mask-image:linear-gradient(to bottom, transparent 0, #000 ${Math.round(AB * 0.6)}px);mask-image:linear-gradient(to bottom, transparent 0, #000 ${Math.round(AB * 0.6)}px);transform:${css(t0)}`;
    layer.appendChild(pg);
  }
  host.appendChild(layer);
  let ok = false, failed = false, revOk = false, firstOk = false;
  const stat = { fetchMs: 0, bytes: 0, played: 0, error: '', backs: 0, revError: '', firstError: '' };
  // decoded beside the film's fetch; the film plays without it if it fails
  const firstIn = fs && f.first ? (async () => {
    for (const src of [f.first!.avif, f.first!.jpg]) { fs.src = base + src; try { await fs.decode(); firstOk = true; return; } catch { /* the next */ } }
    stat.firstError = 'the held frame did not decode';
  })() : null;
  const t0 = performance.now();
  try {
    if (el instanceof HTMLImageElement) {
      for (const src of [f.still.avif, f.still.jpg]) { el.src = base + src; try { await el.decode(); break; } catch { if (src === f.still.jpg) throw new Error('the still did not decode'); } }
    } else {
      const r = await fetch(filmHref(file) as string);
      if (!r.ok) throw new Error(`${r.status}`);
      const blob = await r.blob();
      stat.bytes = blob.size;
      el.src = URL.createObjectURL(blob);
      await new Promise<void>((res, rej) => {
        el.addEventListener('loadeddata', () => res(), { once: true });
        el.addEventListener('error', () => rej(new Error(el.error?.message || 'the film did not decode')), { once: true });
        el.load();
      });
    }
    if (firstIn) await firstIn;
    stat.fetchMs = Math.round(performance.now() - t0);
    ok = true;
  } catch (e) {
    failed = true; stat.error = String((e as Error)?.message ?? e); layer.remove();
    (window as any).__wyEndFilmError = `${file.file}: ${stat.error}`;
    // a full-pixel film that did not come (the media host out of reach): the capped films
    if (file.full) { const q2 = new URLSearchParams(q); q2.set('filmfull', '0'); return mountEndFilm(host, w, foot, q2, opts); }
    return null;
  }
  if (rv && revFile) void (async () => {
    try {
      const r = await fetch(filmHref(revFile) as string);
      if (!r.ok) throw new Error(`${r.status}`);
      rv.src = URL.createObjectURL(await r.blob());
      await new Promise<void>((res, rej) => {
        rv.addEventListener('loadeddata', () => res(), { once: true });
        rv.addEventListener('error', () => rej(new Error(rv.error?.message || 'the reversed film did not decode')), { once: true });
        rv.load();
      });
      revOk = true;
    } catch (e) { stat.revError = String((e as Error)?.message ?? e); }
  })();
  const DUR = ((f.frames - 1) / f.fps) * 1000;
  let anim: Animation | null = null, mode: 'off' | 'play' | 'paused' | 'end' | 'back' = 'off', ended: (() => void) | null = null;
  const v = el instanceof HTMLVideoElement ? el : null;
  const finish = (): void => { const e = ended; ended = null; e?.(); };
  // the held frame over the film's hold (to its first moving frame, lead + 1) or the reversed film's (from its first
  // held frame, frames - 1 - lead), on the film's own clock
  let held: Animation | null = null;
  const hold = (reversed: boolean): Animation | null => {
    held?.cancel(); held = null;
    if (!fs || !firstOk) return null;
    const o = reversed ? (f.frames - 1 - f.lead) / (f.frames - 1) : (f.lead + 1) / (f.frames - 1);
    const [a, b] = reversed ? [0, 1] : [1, 0];
    held = fs.animate([{ opacity: a }, { opacity: a, offset: o }, { opacity: b, offset: o }, { opacity: b }], { duration: DUR, easing: 'linear', fill: 'forwards' });
    return held;
  };
  const unhold = (): void => { held?.cancel(); held = null; if (fs) fs.style.opacity = '0'; };
  // (the hand-over) the page's picture: drawn from the page's strips, on the film's clock
  let pgAnim: Animation | null = null, pgRaf = 0, pgHave = false, pgOn: ((page: boolean) => void) | undefined, pgWas = false;
  const pgStat = { n: 0, ms: 0, worst: 0 };
  const pgDraw = (): boolean => {
    if (!pg || !opts.page) return false;
    const a0 = performance.now();
    try { if (opts.page(AB, pg)) pgHave = true; } catch { /* the film's own frame */ }
    const ms = performance.now() - a0;
    pgStat.n++; pgStat.ms += ms; pgStat.worst = Math.max(pgStat.worst, ms);
    return pgHave;
  };
  /** each frame while it shows: its pixels the page's again (the wind goes on under it); `pgOn` told as it crosses half */
  const pgFollow = (a: Animation, reversed: boolean): void => {
    cancelAnimationFrame(pgRaf);
    const tick = (): void => {
      if (pgAnim !== a || a.playState === 'idle') return;
      const i = (Number(a.currentTime ?? 0) / DUR) * (f.frames - 1), al = pgAlpha(Math.max(0, (reversed ? f.frames - 1 - i : i) - f.lead));
      if (al > 0.002 && q.get('endpageLive') !== '0') pgDraw();
      const now = al >= 0.5;
      if (now !== pgWas) { pgWas = now; pgOn?.(now); }
      if (a.playState === 'finished' || (!reversed && al <= 0)) return;
      pgRaf = requestAnimationFrame(tick);
    };
    pgRaf = requestAnimationFrame(tick);
  };
  const pgStart = (reversed: boolean, onPage?: (page: boolean) => void): Animation | null => {
    pgAnim?.cancel(); pgAnim = null; cancelAnimationFrame(pgRaf); pgOn = onPage;
    if (!pg || !pgKeys.length || !pgDraw()) { if (pg) pg.style.visibility = 'hidden'; return null; }
    pg.style.visibility = 'visible';
    // (the page's picture is the window's at the start of the way down; the film's at the start of the way back)
    pgWas = !reversed; onPage?.(pgWas);
    pgAnim = pg.animate(reversed ? [...pgKeys].reverse() : pgKeys, { duration: DUR, easing: 'linear', fill: 'forwards' });
    pgFollow(pgAnim, reversed);
    return pgAnim;
  };
  const pgOff = (): void => { pgAnim?.cancel(); pgAnim = null; cancelAnimationFrame(pgRaf); if (pg) pg.style.visibility = 'hidden'; };
  return {
    name: f.name,
    graded: !!f.sunset,
    page: !!pg,
    ready: () => ok && !failed,
    play: async (onPage) => {
      anim?.cancel();
      layer.style.visibility = 'visible';
      if (!v) { mode = 'end'; return; }
      if (rv) { rv.pause(); rv.style.visibility = 'hidden'; }
      v.style.visibility = '';
      mode = 'play';
      v.currentTime = 0;
      const started = v.play();
      anim = v.animate([...Array(f.lead).fill(0).map(() => ({ transform: tf(0) })), ...crops.map((_, j) => ({ transform: tf(j) }))], { duration: DUR, easing: 'linear', fill: 'forwards' });
      const h = hold(false);
      const pa = pgStart(false, onPage);
      try { await started; } catch { /* (refused: it ends below) */ }
      if (anim) anim.currentTime = v.currentTime * 1000;
      if (h) h.currentTime = v.currentTime * 1000;
      if (pa) pa.currentTime = v.currentTime * 1000;
      await new Promise<void>((res) => {
        ended = res;
        const end = (): void => { v.removeEventListener('ended', end); if (mode === 'play') { mode = 'end'; stat.played++; v.style.transform = tf(crops.length - 1); } finish(); };
        v.addEventListener('ended', end);
        window.setTimeout(() => { if (mode === 'play' && v.currentTime * 1000 >= DUR - 50) end(); }, DUR + 900);
      });
    },
    pause: () => { if (mode !== 'play' || !v) return; mode = 'paused'; v.pause(); anim?.pause(); held?.pause(); pgAnim?.pause(); cancelAnimationFrame(pgRaf); finish(); },
    resume: async () => {
      if (mode !== 'paused' || !v) return;
      mode = 'play';
      const started = v.play(); anim?.play(); held?.play(); pgAnim?.play();
      if (pgAnim) pgFollow(pgAnim, false);
      try { await started; } catch { /* */ }
      if (anim) anim.currentTime = v.currentTime * 1000;
      if (held) held.currentTime = v.currentTime * 1000;
      if (pgAnim) pgAnim.currentTime = v.currentTime * 1000;
      await new Promise<void>((res) => {
        ended = res;
        const end = (): void => { v.removeEventListener('ended', end); if (mode === 'play') { mode = 'end'; stat.played++; v.style.transform = tf(crops.length - 1); } finish(); };
        v.addEventListener('ended', end);
      });
    },
    cut: () => { anim?.cancel(); unhold(); pgOff(); layer.style.visibility = 'visible'; mode = 'end'; if (v) { v.style.transform = tf(crops.length - 1); try { v.currentTime = v.duration || DUR / 1000; } catch { /* */ } } },
    off: () => { anim?.cancel(); anim = null; unhold(); pgOff(); finish(); if (v) { v.pause(); v.style.transform = tf(0); v.style.visibility = ''; try { v.currentTime = 0; } catch { /* */ } } if (rv) { rv.pause(); rv.style.visibility = 'hidden'; } layer.style.visibility = 'hidden'; mode = 'off'; },
    canBack: () => revOk && !failed,
    back: async (onPage) => {
      if (!rv || !revOk || !v) return;
      // where the tilt stands, mirrored: the reversed film's time (its end, or where the way up stopped it)
      const at = mode === 'end' || mode === 'off' ? DUR / 1000 : Math.min(DUR / 1000, v.currentTime);
      anim?.cancel(); anim = null; finish();
      mode = 'back';
      v.pause();
      const keys = crops.map((_, j) => ({ transform: tf(crops.length - 1 - j) }));
      const back = rv.animate([...keys, ...Array(f.lead).fill(0).map(() => ({ transform: tf(0) }))], { duration: DUR, easing: 'linear', fill: 'forwards' });
      back.pause();
      const h = hold(true);
      h?.pause();
      const pb = pgStart(true, onPage);
      pb?.pause();
      rv.currentTime = Math.max(0, DUR / 1000 - at);
      back.currentTime = rv.currentTime * 1000;
      if (h) h.currentTime = back.currentTime;
      if (pb) pb.currentTime = back.currentTime;
      await new Promise<void>((r) => { if (!rv.seeking) r(); else { rv.addEventListener('seeked', () => r(), { once: true }); window.setTimeout(r, 400); } });
      rv.style.visibility = 'visible'; v.style.visibility = 'hidden';
      layer.style.visibility = 'visible';
      const started = rv.play();
      back.play(); h?.play(); pb?.play();
      try { await started; } catch { /* (refused: it ends below) */ }
      back.currentTime = rv.currentTime * 1000;
      if (h) h.currentTime = back.currentTime;
      if (pb) pb.currentTime = back.currentTime;
      await new Promise<void>((res) => {
        let gone = false;
        const end = (): void => { if (gone) return; gone = true; rv.removeEventListener('ended', end); res(); };
        rv.addEventListener('ended', end);
        window.setTimeout(end, DUR - Number(back.currentTime ?? 0) + 900);
      });
      stat.backs++;
      mode = 'off';
    },
    info: () => ({ film: f.name, file: file.file, rev: revFile?.file ?? null, revReady: revOk, first: fs ? firstOk : null, full: !!file.full, codec: file.codec, w: file.w, h: file.h, mb: +(file.bytes / 1e6).toFixed(2), k: +pick!.k.toFixed(3), ready: ok, failed, mode, ...stat, t: v ? +v.currentTime.toFixed(3) : null, crop0: crops[0].map((x) => +x.toFixed(1)), crop1: crops[crops.length - 1].map((x) => +x.toFixed(1)), page: pg ? { have: pgHave, J0, J1, AB, on: pgAnim?.playState ?? null, draws: pgStat.n, msEach: +(pgStat.ms / Math.max(1, pgStat.n)).toFixed(2), msWorst: +pgStat.worst.toFixed(2) } : null }),
    at: async (j) => {
      anim?.cancel(); anim = null;
      if (!v) return;
      v.pause(); v.style.transform = tf(j - f.lead); v.currentTime = (j + 0.5) / f.fps;
      held?.cancel(); held = null; if (fs) fs.style.opacity = firstOk && j <= f.lead ? '1' : '0';
      pgOff();
      await new Promise<void>((r) => { v.addEventListener('seeked', () => r(), { once: true }); window.setTimeout(r, 2000); });
      layer.style.visibility = 'visible'; mode = 'end';
    },
  };
}
