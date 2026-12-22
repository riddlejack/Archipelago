// The islands page's fallback (islands-ship-r6, October 10, 2026; its rule and its door, islands-ship-r7, October 12):
// where the live island cannot be drawn, a still or a short film of it stands in its place, with everything else on
// the page as it is (the words, Enter, the switch with its fade, the arrows, the swipe), so the page is never broken
// or empty. page.ts calls it at a few marked lines.
//
// THE PICTURES are made from the islands themselves, at their shipping addresses, by tools/ship/fallback-capture.mjs
// (a static build, headless, both at 2x), in two framings: wide (the page at 1440 x 900, the island framed as frame.ts
// frames it round the words) and tall (the page at 390 x 656: a phone's window above the words' strip, the island
// framed close in it, its middle at the picture's middle). Each has a film (H.264, a loop of 7 to 10 s without a jump:
// the eye held, the island's own motion running, the loop cut where its ends match and crossfaded there) and a still
// (AVIF, WebP, JPEG) that is the film's first frame at the film's sharpness, so the film fades in over it unseen.
// With the tall framing's film goes a recording of the island's own Enter (<framing>-descent.mp4, THE DOOR below).
// They are in site/public/_islands/<name>/fallback/ (not in git, like the islands' other data); which exist, the
// words' inks over each, the descent's length and photograph, and the island's arrival colour are in
// ./fallbacks.json, which the script writes.
//
// WHEN. The first of these that holds decides, island by island:
//   its load or mount failed     its picture, in place of the fault line (which stays for an island with no picture)
//   ?live=1                      the live island (and a visitor's "See it live", below, for the rest of the visit)
//   ?fallback=still | film       the picture, every island: Jack's two links
//   nothing here can draw it     no WebGL2 in this browser (canDraw)
//   no GPU here                  WebGL2 on a software renderer (SwiftShader, llvmpipe, Microsoft's Basic Render
//                                Driver: governor.ts's SOFTWARE), with the line to go live: such a machine came up in 70 to 80 s
//                                and drew half a frame a second at the floor (the devices audit; Jack's call 7,
//                                October 28: the film for class software). ?adapter=<string> (lab) reads as the engine's
//   a phone                      the page's own breakpoint (max-width 719 px), with one quiet line to go live (LIVE,
//                                words.ts)
// Nothing else. A computer with a GPU, however slow, keeps its live island: the page never swaps a mounted island for its picture
// on frame time (Jack, October 12: a looped fallback only on phones). A slow
// machine's floor is the engine's (governor.ts); the governor's settled() and onSettled stay for ?diag (diag.ts).
// (The phones probe's findings and recommendation, October 10: on four of six islands a phone stutters for seconds
// before its governor reaches its still, and on five the words cover the island; the user agent decides nothing.)
//
// STILL OR FILM. ?fallback= says; else KIND, and the still where the visitor asks for less motion or to save data.
// The still comes first and alone; the film is asked for once the still is up, and shows when it plays. The fallback
// asks for none of the island's code or data, and not the engine: page.ts imports the engine through engine() when
// an island mounts.
//
// ?poster=1 (off by default; Jack's to rule on): on a live mount the island's still shows at once while the island
// loads unseen behind it, and the island fades in over it when it is up. The still is the island's own start view,
// so the change reads as the picture coming alive. Going live from a picture does the same.
//
// THE DOOR. Enter on a picture plays the island's own Enter, recorded (fallback-capture.mjs records the live descent
// from the film's eye to his photograph on its stepped clock): the recording is asked for once the loop is playing
// (or the still is up) and the page is idle, as a whole file, with his photograph after it; at the press it starts
// over the loop (a short crossfade, XFADE_MS, where the sea has moved on), the words go down into the void as in a
// live descent (the last third), and on a phone the picture's box (between the label's ground and the words' strip)
// opens to the whole window from the press (OPEN_MS, openBox), over the bars, the film keeping its crop, so no void
// shows where a bar was and its last frame is his photograph as it covers the whole window. Then his photograph itself, decoded, is laid over the window at once in the same crop (the
// film's last frame sharpened, nothing moved; an island whose descent closes on its cover's colour, Sand to sea, has
// that colour laid instead), and the door goes as after a live descent: page.ts waits for that
// frame to be presented and leaves the arrival note (Room.astro). Where the recording has not come at the press (or
// will not play: a phone's low-power mode), where there is none (the wide framing: a computer's descent runs 10 to
// 44 MB, too heavy to ask for in case), under reduced motion or save-data, and at `?fbdoor=colour`: his photograph
// (the room's cover, the page's [data-cover]) fades in over the window as the words go, and the room opens on it;
// where the photograph does not come in time, the island's arrival colour; else the room opens plainly.
// `?fbdoor=colour` takes the colour always (for comparing the two), `?fbdoor=photo` the photograph's fade.
//
// Checks: window.__islandsFallback.state(); tools/ship/fallback-check.mjs.
import type { ArrivalShown } from '../types';
import { frameAsTheEye, framedHeight } from '../widest';
import { WIDTHS, shotIndex } from '../shot-width';
import MADE from './fallbacks.json';
import type { IslandId } from './words';
import { SOFTWARE } from '../governor';
import { mediaHref } from '../../lib/media';

export type Kind = 'still' | 'film';
type Framing = 'wide' | 'tall' | 'poster';
type Reason = 'failed' | 'forced' | 'no-gl' | 'software' | 'phone' | 'poster';
type Door = 'descent' | 'photo' | 'colour' | 'plain';

/** The recorded Enter that goes with a framing's film (fallback-capture.mjs, THE DESCENT). */
interface Descent {
  /** its length, s */
  s: number;
  /** the photograph it lands on (the engine's cut), its pixel size, and its crop's object-position */
  photo?: string;
  size?: [number, number];
  at?: [number, number];
  /** or the cover's colour it closes on (an island whose arrival is its cover: Sand to sea) */
  colour?: string;
}

interface Shot {
  /** the page's window it was made at, CSS px */
  w: number;
  h: number;
  /** the words' inks over it (frame.ts, inkTheWords), where the island's sky set them */
  ink?: string;
  muted?: string;
  film?: boolean;
  /** the loop's bytes (fallback-capture.mjs): one over Pages' 25 MiB comes from the media host (lib/media.ts) */
  filmBytes?: number;
  descent?: Descent;
  /** the poster's 48 x 24 sketch, inline in the page before the still comes (islands.astro) */
  tiny?: string;
  /** the poster's heights, device px, ascending: poster-<h>.avif each, poster-<first>.jpg (posterHeight) */
  sizes?: number[];
}
interface Made {
  /** a version, for the files' addresses */
  v?: string;
  /** the island's arrival colour (def.descent.colour) */
  colour?: string;
  wide?: Shot;
  tall?: Shot;
  poster?: Shot;
}

/** THE POSTER (islands-page-r8, October 13, 2026; Jack expects few visitors to fly much, making the first screen what counts). On a computer, every live mount shows the island's
 *  poster at once (his start view at 2:1, fallback-capture.mjs --framings poster; else its wide still), and the island
 *  comes up over it when its first frame is on screen (reveal). Before the page's script has run, the address's
 *  island's poster is already asked for and its sketch drawn blurred under it (islands.astro). `?poster=0` the old
 *  way (the void until the island is up). */
const POSTER = true;

/** The poster's height to ask for, device px: the smallest of its sizes that fills the window's height at the live
 *  canvas's own pixels (engine.ts: min(dpr, 2)); a 2:1 picture is fitted by its height at every window shape (under
 *  object-fit cover up to 2:1, contain beyond: POSTER_WIDE), past 12:5 by the eye's taller frame (framedHeight). The
 *  one the page's first script chose, if it chose (islands.astro: the same rule, so the page's picture takes that
 *  response). Jack, 15:30, on the full-resolution picture loading first. */
export function posterHeight(sizes: readonly number[]): number {
  const said = Number(document.documentElement.dataset.posterSize);
  if (sizes.includes(said)) return said;
  const need = framedHeight(innerWidth, innerHeight) * Math.min(devicePixelRatio || 1, 2);
  return sizes.find((h) => h >= need * 0.92) ?? sizes[sizes.length - 1];
}

/** What shows when the address does not say: Jack's call between his two links. */
const KIND: Kind = 'film';
/** His photograph coming in at the door (the fade, where no recorded descent plays). */
const DOOR_MS = 600;
/** The recorded descent coming in over the loop at the press. */
const XFADE_MS = 300;
/** On a phone, the picture's box opening to the whole window at the press (ms). */
const OPEN_MS = 450;
/** How long the recording may take to show its first frame after the press before the photograph's fade is taken. */
const START_MS = 1500;
/** The island coming in over its picture (?poster=1, and going live from a picture). */
const REVEAL_MS = 700;
/** The shape between the two framings' (1440 / 900 and 390 / 656, by ratio): narrower takes the tall one. */
const TALL_BELOW = Math.sqrt((1440 / 900) * (390 / 656));
const PHONE = '(max-width: 719px)';
const KEY_LIVE = 'islands-live';
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
const FILL = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block;object-fit:cover;object-position:50% 50%;pointer-events:none';
/** A window wider than the poster's 2:1 (an ultrawide; the devices audit, October 28): the poster fitted by its height
 *  and centred, as the live island frames it (its fixed vertical view: a wider window only adds the sides), not by its
 *  width under cover, which zoomed it 1.19x at 21:9 and 1.78x at 32:9 and then jumped out at the reveal. Its blurred
 *  sketch (islands.astro, .poster-ground) still covers the window, so the sides carry its colours under the label (a
 *  contained sketch left near-black bars, and the label's dark ink unreadable on them); a soft seam shows at the
 *  poster's edges until the island is up. Past 12:5 the live island's view across holds and it crops top and bottom
 *  (../widest.ts), so the poster is fitted by that taller frame (frameAsTheEye) and is again at the live scale. */
const POSTER_WIDE = '(min-aspect-ratio: 2/1)';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const store = {
  get: (k: string): string | null => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string): void => {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      /* no storage: this page only */
    }
  },
};

let eng: Promise<typeof import('../index')> | null = null;
/** The engine, asked for once, when an island is to mount (page.ts). A page on its pictures never asks for it. */
export const engine = (): Promise<typeof import('../index')> => (eng ??= import('../index'));

let drawable: boolean | null = null;
/** the WebGL2 context's renderer, unmasked where allowed (canDraw) */
let rendererName = '';
/** Whether anything here could draw an island: a WebGL2 context made and let go. Every island runs on WebGL2 (the
 *  phones probe, all six on WebKit's); a browser offering WebGPU without it is not met in practice, and a WebGPU
 *  object with no adapter behind it (seen: Chrome with WebGL turned off) would only fail its mount after the island's
 *  data had come. */
function canDraw(): boolean {
  if (drawable !== null) return drawable;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    if (gl) rendererName = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    (gl?.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
    drawable = !!gl;
  } catch {
    drawable = false;
  }
  return drawable;
}

/** Whether this browser draws on a software renderer: WebGL2's renderer as the start rule reads it (governor.ts), or
 *  ?adapter=<string> (lab). */
const software = (q: URLSearchParams): boolean => canDraw() && SOFTWARE.test((q.get('adapter') ?? rendererName).toLowerCase());

/** Resolves true once the image is decoded, false if it fails to load; true after `ms` regardless (it shows on arrival). */
const decoded = (img: HTMLImageElement, ms: number): Promise<boolean> =>
  new Promise((done) => {
    const t = setTimeout(() => done(true), ms);
    img.decode().then(
      () => {
        clearTimeout(t);
        done(true);
      },
      () => {
        clearTimeout(t);
        done(img.complete && img.naturalWidth > 0);
      },
    );
  });

/** A decoded image's mean colour (as the engine takes its photograph's tone), for the room's ground under it. */
function toneOf(img: HTMLImageElement): string | undefined {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    if (!g) return undefined;
    g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
    return '#' + sum.map((v) => Math.round((v * 4) / d.length).toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined;
  }
}

/** What page.ts lends the fallback. */
export interface PageHooks {
  /** Mount the shown room's island again with its picture kept up meanwhile (the visitor chose to see it live). */
  again(): void;
}

interface Shown {
  id: IslandId;
  el: HTMLElement;
  img: HTMLImageElement;
  video: HTMLVideoElement | null;
  framing: Framing;
  reason: Reason;
}

export type Fallback = ReturnType<typeof makeFallback>;

export function makeFallback(host: HTMLElement, q: URLSearchParams, hooks: PageHooks) {
  const root = document.documentElement;
  const phone = matchMedia(PHONE);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const asked = q.get('fallback');
  const forcedKind: Kind | null = asked === 'still' || asked === 'film' ? asked : null;
  const forcedLive = q.get('live') === '1';
  const poster = q.get('poster') === '1' || (POSTER && q.get('poster') !== '0');
  const colourDoor = q.get('fbdoor') === 'colour';
  const photoDoor = q.get('fbdoor') === 'photo';
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const kind: Kind = forcedKind ?? (reduced.matches || saveData ? 'still' : KIND);
  const made = (MADE as unknown as { islands: Partial<Record<string, Made>> }).islands;
  const strip = document.querySelector<HTMLElement>('[data-strip]');
  /** Model 1 on a phone: the label's own ground under the band (islands.astro, .frame-head) */
  const head = document.querySelector<HTMLElement>('.frame-head');
  // the button: data-live is also the strip's row's (island-strip.ts) and the page's own while an island is up (November 3:
  // the row came first, so a click in the strip counted as "See it live" and the session skipped its pictures)
  const live = document.querySelector<HTMLButtonElement>('button[data-live]');
  /** islands whose load or mount failed in this visit (and that have a picture) */
  const failed = new Set<string>();
  let choseLive = store.get(KEY_LIVE) === '1';
  let shown: Shown | null = null;
  /** his photograph or the colour over the window at the door */
  let doorEl: HTMLElement | null = null;
  const photos = new Map<string, Promise<{ img: HTMLImageElement; src: string } | null>>();
  /** the recorded descents asked for, by `<id>/<framing>`: a whole file each, so whether it has come is known */
  const descents = new Map<string, { url: string | null; done: boolean }>();
  /** the recorded descent playing at the door, and which door was taken (for the checks) */
  let descentEl: HTMLVideoElement | null = null;
  let doorWas: Door | null = null;
  /** no recorded descent where the visitor asks for less motion or to save data, or the address asks for the still
   *  (?fallback=still: it fetched the phone's tall-descent.mp4 for a door it had no film for; launch walk, Nov 22) */
  const stillDoor = (): boolean => reduced.matches || saveData || forcedKind === 'still' || colourDoor || photoDoor;

  const reasonFor = (id: IslandId): Reason | null => {
    if (failed.has(id)) return 'failed';
    if (forcedLive || choseLive) return null;
    if (forcedKind) return 'forced';
    if (!canDraw()) return 'no-gl';
    if (software(q)) return 'software';
    if (phone.matches) return 'phone';
    return null;
  };

  // ---- the picture
  /** Where the picture goes: the window, or on a phone the window above the words' strip, and under the label's
   *  ground where it has one (Model 1: the label stands there, clear of the island, rather than over it). */
  const box = (): { top: number; w: number; h: number } => {
    const w = window.innerWidth;
    let top = 0;
    let bottom = window.innerHeight;
    if (phone.matches && strip) {
      const t = strip.getBoundingClientRect().top;
      if (t > bottom * 0.4 && t < bottom) bottom = t;
      const under = head && head.offsetHeight > 0 ? head.getBoundingClientRect().bottom : 0;
      if (under > 0 && under < bottom * 0.4) top = under;
    }
    return { top, w, h: bottom - top };
  };
  /** The framing for this window; for a poster over a live load (`poster`), the poster itself where there is one and
   *  the window is a computer's, so a resize keeps it (November 3: a resize under the poster swapped in the wide still
   *  and stood it up as a stand-in; STATE-AUDIT-2026-11-03.md, 6). */
  const framingFor = (m: Made, poster = false): Framing => {
    if (poster && m.poster && !phone.matches) return 'poster';
    const b = box();
    const tall = b.w / b.h < TALL_BELOW;
    if (tall ? m.tall : m.wide) return tall ? 'tall' : 'wide';
    return m.wide ? 'wide' : 'tall';
  };
  const warmed = new Set<string>();
  const url = (id: IslandId, framing: Framing | `poster-${number}`, ext: string, v?: string): string => `${BASE}/_islands/${id}/fallback/${framing}.${ext}${v ? `?v=${v}` : ''}`;
  /** The loop's address: one over Pages' 25 MiB from the media host (lib/media.ts), or null with none in a published
   *  build (its still stays). */
  const filmUrl = (id: IslandId, framing: Framing, m: Made | undefined): string | null => {
    const href = mediaHref(`/_islands/${id}/fallback/${framing}.mp4`, m?.[framing]?.filmBytes ?? 0);
    return href ? `${href}${m?.v ? `?v=${m.v}` : ''}` : null;
  };
  /** A poster made at several heights: the one for this window (AVIF), and the smallest as JPEG for the rest. */
  const posterFiles = (id: IslandId, m: Made): { avif: string; jpg: string } | null => {
    const sizes = m.poster?.sizes;
    if (!sizes?.length) return null;
    return { avif: url(id, `poster-${posterHeight(sizes)}`, 'avif', m.v), jpg: url(id, `poster-${sizes[0]}`, 'jpg', m.v) };
  };
  const descentOf = (s: Shown): Descent | undefined => made[s.id]?.[s.framing]?.descent;
  /** The recording of island `s`'s Enter, asked for once the page is idle (THE DOOR); his photograph after it. */
  const askDescent = (s: Shown): void => {
    const d = descentOf(s);
    const key = `${s.id}/${s.framing}`;
    if (!d || stillDoor() || descents.has(key)) return;
    const rec = { url: null as string | null, done: false };
    descents.set(key, rec);
    const go = (): void => {
      fetch(`${BASE}/_islands/${s.id}/fallback/${s.framing}-descent.mp4${made[s.id]?.v ? `?v=${made[s.id]?.v}` : ''}`)
        .then((r) => (r.ok ? r.blob() : null))
        .then(
          (b) => {
            rec.url = b && b.size > 0 ? URL.createObjectURL(b) : null;
            rec.done = true;
            if (rec.url && d.photo) void photo({ id: d.photo, size: d.size ?? coverOf(s.id)?.size ?? [3, 2] }, 20000);
          },
          () => {
            rec.done = true;
            descents.delete(key); // a later visit to this island asks again
          },
        );
    };
    const idle = (window as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (idle) idle(go, { timeout: 3000 });
    else setTimeout(go, 800);
  };
  const place = (el: HTMLElement): void => {
    const b = box();
    // under the canvas in the host (z-index -1; the host is its own stacking context), and on a phone eased into the
    // void at its foot, where the strip's words begin
    el.style.cssText =
      `position:absolute;left:0;top:${b.top}px;width:100%;height:${b.h}px;overflow:hidden;pointer-events:none;z-index:-1` +
      (b.h < window.innerHeight ? ';-webkit-mask-image:linear-gradient(#000 86%,transparent);mask-image:linear-gradient(#000 86%,transparent)' : '');
  };
  const picture = (id: IslandId, m: Made, film: boolean, want?: Framing): Shown => {
    const framing = want ?? framingFor(m);
    const el = document.createElement('div');
    el.dataset.fallbackPicture = id;
    el.setAttribute('aria-hidden', 'true');
    const pic = document.createElement('picture');
    const sized = framing === 'poster' ? posterFiles(id, m) : null;
    for (const [ext, type] of sized
      ? [['avif', 'image/avif']]
      : [
          ['avif', 'image/avif'],
          ['webp', 'image/webp'],
        ]) {
      const s = document.createElement('source');
      s.type = type;
      s.srcset = sized ? sized.avif : url(id, framing, ext, m.v);
      pic.appendChild(s);
    }
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.setAttribute('fetchpriority', 'high');
    img.style.cssText = FILL;
    if (sized) {
      const wide = matchMedia(POSTER_WIDE);
      const fit = (): void => void (img.style.objectFit = wide.matches ? 'contain' : 'cover');
      fit();
      wide.addEventListener('change', fit);
      frameAsTheEye(img);
    }
    img.src = sized ? sized.jpg : url(id, framing, 'jpg', m.v);
    pic.appendChild(img);
    el.appendChild(pic);
    let video: HTMLVideoElement | null = null;
    if (film && m[framing]?.film && filmUrl(id, framing, m)) {
      video = document.createElement('video');
      video.muted = video.defaultMuted = true;
      video.playsInline = video.loop = true;
      video.preload = 'none';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.disablePictureInPicture = true;
      video.style.cssText = `${FILL};opacity:0`;
      el.appendChild(video);
    }
    place(el);
    return { id, el, img, video, framing, reason: 'forced' };
  };
  /** The film, once the still is up: shown at its first painted frame, over the still it starts from. */
  const roll = (s: Shown): void => {
    const v = s.video;
    if (!v || v.dataset.rolling) return;
    v.dataset.rolling = '1';
    const showIt = (): void => {
      v.style.transition = 'opacity 300ms ease';
      v.style.opacity = '1';
    };
    v.addEventListener(
      'playing',
      () => {
        const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
        if (rvfc) rvfc.call(v, showIt);
        else setTimeout(showIt, 100);
        askDescent(s); // the loop playing: its recorded Enter next, when the page is idle
      },
      { once: true },
    );
    v.src = filmUrl(s.id, s.framing, made[s.id]) ?? url(s.id, s.framing, 'mp4', made[s.id]?.v);
    v.preload = 'auto';
    v.play().catch(() => {
      /* autoplay refused (a phone's low-power mode): the still stays */
      askDescent(s);
    });
  };
  const inks = (s: Shot | undefined): void => {
    // with a treatment (chrome.ts) the page's light inks hold over everything
    if (root.dataset.chrome) s = undefined;
    if (s?.ink) root.style.setProperty('--ink', s.ink);
    else root.style.removeProperty('--ink');
    if (s?.muted) root.style.setProperty('--ink-muted', s.muted);
    else root.style.removeProperty('--ink-muted');
  };
  const offer = (on: boolean): void => {
    if (live) live.hidden = !on;
  };
  /** html[data-fallback] (islands.astro: no keys, prompts or controls line over a picture), from what is shown: a
   *  picture standing in for the island, never the poster over its live load. Its one writer, called as a picture is
   *  stood up (settle), as a live mount starts and as the island comes up over its poster (November 3: the reveal took
   *  the poster down but left the attribute a resize had set, and the live island came up with no keys). */
  const flag = (): void => {
    if (shown && shown.reason !== 'poster') root.dataset.fallback = shown.video ? 'film' : 'still';
    else delete root.dataset.fallback;
  };
  /** Stand the picture up as the island's, for the page (its inks, its styles, the offer, the film). */
  const settle = (s: Shown, reason: Reason): void => {
    s.reason = reason;
    shown = s;
    inks(made[s.id]?.[s.framing]);
    flag();
    // a computer whose live island failed: the picture says so by its offer, so it never passes for an island that
    // ignores the hand (the offer then asks for the page again)
    offer(reason === 'phone' || reason === 'software' || reason === 'failed' || (reason === 'forced' && phone.matches));
    if (s.video) roll(s);
    else askDescent(s);
  };

  live?.addEventListener('click', () => {
    if (shown?.reason === 'failed') {
      location.reload();
      return;
    }
    choseLive = true;
    store.set(KEY_LIVE, '1');
    offer(false);
    hooks.again();
  });

  // a turned phone or a resized window: the picture keeps to its box, and to the framing that fits it
  let resizing = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      const s = shown;
      const m = s && made[s.id];
      if (!s || !m || !host.contains(s.el) || descentEl || 'fbDoor' in root.dataset) return; // at the door the box is the door's
      const want = framingFor(m, s.reason === 'poster');
      if (want === s.framing) {
        place(s.el);
        return;
      }
      const next = picture(s.id, m, !!s.video, want);
      void decoded(next.img, 8000).then(() => {
        if (shown !== s) return;
        s.el.replaceWith(next.el);
        settle(next, s.reason);
      });
    });
  });

  // ---- the door
  /** His photograph, the least rendition that covers the window (as the engine's cut takes it: ../shot-width.ts), loaded and decoded
   *  unseen in the host; null if it does not come within `ms`. */
  const photo = (cover: { id: string; size: [number, number] }, ms = 2500): Promise<{ img: HTMLImageElement; src: string } | null> => {
    const had = photos.get(cover.id);
    if (had) return had;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const need = W * Math.min(window.devicePixelRatio || 1, 2) * Math.max(1, cover.size[0] / cover.size[1] / (W / H));
    let listed: number[] | undefined;
    try {
      listed = (JSON.parse(document.querySelector('[data-photo-widths]')?.textContent || '{}') as Record<string, number[]>)[cover.id];
    } catch {
      listed = undefined;
    }
    const widths = listed?.length ? [...listed].sort((a, b) => a - b) : [...WIDTHS];
    const src = `${BASE}/photos/${cover.id}/${widths[shotIndex(widths, need)]}.webp`;
    const img = document.createElement('img');
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.decoding = 'async';
    img.src = src;
    const p = new Promise<{ img: HTMLImageElement; src: string } | null>((done) => {
      const t = setTimeout(() => done(null), ms);
      img.decode().then(
        () => {
          clearTimeout(t);
          done({ img, src });
        },
        () => {
          clearTimeout(t);
          done(null);
        },
      );
    });
    photos.set(cover.id, p);
    void p.then((r) => {
      if (!r) photos.delete(cover.id);
    });
    return p;
  };
  const coverOf = (id: IslandId): { id: string; size: [number, number] } | null => {
    const [pid, w, h] = (document.querySelector<HTMLElement>(`[data-room-words="${id}"]`)?.dataset.cover ?? '').split(' ');
    return pid ? { id: pid, size: [Number(w), Number(h)] } : null;
  };
  // his photograph asked for as a hand comes to the door, so it is there when the door opens
  for (const a of document.querySelectorAll<HTMLElement>('[data-enter]')) {
    for (const type of ['pointerenter', 'focus', 'pointerdown']) {
      a.addEventListener(type, () => {
        const c = shown && shown.reason !== 'poster' && !colourDoor ? coverOf(shown.id) : null;
        if (c) void photo(c);
      });
    }
  }

  /** On a phone the picture stands in a box between the label's ground and the words' strip. At the door it opens to
   *  the whole window from the press, over the bars (html[data-fb-door] lifts the host above them, and their grounds
   *  hold under it as it opens: islands.astro), the film keeping its crop (object-fit: cover at the photograph's
   *  object-position), so no void shows where a bar was, the descent fills the window as a computer's does, and the
   *  recording's last frame is his photograph as it covers the window. A cut under reduced motion. */
  const openBox = (s: Shown): void => {
    const r = s.el.getBoundingClientRect();
    if (r.top < 1 && r.bottom > window.innerHeight - 1) return;
    root.dataset.fbDoor = '';
    const ease = 'cubic-bezier(0.65, 0, 0.35, 1)';
    s.el.style.transition = reduced.matches ? '' : `top ${OPEN_MS}ms ${ease}, height ${OPEN_MS}ms ${ease}`;
    s.el.style.setProperty('mask-image', 'none');
    s.el.style.setProperty('-webkit-mask-image', 'none');
    void s.el.offsetWidth;
    s.el.style.top = '0px';
    s.el.style.height = `${window.innerHeight}px`;
  };

  /** Enter on picture `s` with its recording come (THE DOOR): started in the press's own task (so play() has the press
   *  behind it); null where it cannot be tried, and resolving undefined, with nothing changed, where it does not show
   *  its first frame within START_MS (the caller then takes the photograph's fade). Else it resolves, in the task its
   *  last frame ends in, with his photograph laid over the window in the film's crop (or the colour, or null). */
  const playDescent = (s: Shown, d: Descent): Promise<ArrivalShown | null | undefined> | null => {
    const rec = descents.get(`${s.id}/${s.framing}`);
    if (!rec?.url || stillDoor()) return null;
    const at: [number, number] = d.at ?? [0.5, 0.5];
    const pos = `${at[0] * 100}% ${at[1] * 100}%`;
    const v = document.createElement('video');
    v.muted = v.defaultMuted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.disablePictureInPicture = true;
    // over the loop (and the still) in the picture's box, in the crop the photograph will have
    v.style.cssText = `${FILL};object-position:${pos};opacity:0`;
    v.src = rec.url;
    s.el.appendChild(v);
    const first = new Promise<boolean>((done) => {
      v.addEventListener(
        'playing',
        () => {
          const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
          if (rvfc) rvfc.call(v, () => done(true));
          else setTimeout(() => done(true), 50);
        },
        { once: true },
      );
    });
    const started = v.play().then(
      () => first,
      () => false,
    );
    const cover = d.photo ? { id: d.photo, size: d.size ?? coverOf(s.id)?.size ?? ([3, 2] as [number, number]) } : null;
    const got = cover ? photo(cover, 8000) : Promise.resolve(null);
    return (async (): Promise<ArrivalShown | null | undefined> => {
      if (!(await Promise.race([started, sleep(START_MS).then(() => false)]))) {
        v.remove();
        return undefined;
      }
      descentEl = v;
      doorWas = 'descent';
      v.style.transition = `opacity ${XFADE_MS}ms ease`;
      v.style.opacity = '1';
      const loop = s.video;
      setTimeout(() => loop?.pause(), XFADE_MS + 50);
      const dur = (): number => (Number.isFinite(v.duration) && v.duration > 0 ? v.duration : d.s);
      const ms = dur() * 1000;
      // the words go down into the void as in a live descent: its last third (page.ts, the door)
      const words = document.querySelector<HTMLElement>('[data-void]');
      if (words) {
        words.style.transition = `opacity ${Math.round(ms * 0.3)}ms ease ${Math.round(ms * 0.6)}ms`;
        words.style.opacity = '0';
      }
      // (on a phone the box has opened to the whole window at the press: openBox, in the door)
      await new Promise<void>((done) => {
        if (v.ended) return done();
        v.addEventListener('ended', () => done(), { once: true });
        setTimeout(done, ms + 4000); // a stalled film: on, as it stands
      });
      const ph = await got;
      if (!ph || !cover) {
        // the cover's colour it closed on (or the island's, where his photograph did not come), laid exactly
        const colour = d.colour ?? made[s.id]?.colour;
        if (!colour) return null;
        const layer = document.createElement('div');
        layer.style.cssText = `position:fixed;inset:0;z-index:1;pointer-events:none;background:${colour}`;
        host.appendChild(layer);
        doorEl = layer;
        return { colour };
      }
      // his photograph itself over the window, at once and in the same crop: the film's last frame, sharp
      ph.img.style.cssText = `${FILL};object-position:${pos};position:fixed;z-index:1`;
      host.appendChild(ph.img);
      doorEl = ph.img;
      const tone = toneOf(ph.img);
      return { photo: cover.id, src: ph.src, position: at, ...(tone ? { tone } : {}) };
    })();
  };

  const fb = {
    kind,
    /** Whether island `id` shows its picture rather than mounting (decided at each mount). */
    wants: (id: IslandId): boolean => !!made[id] && reasonFor(id) !== null,
    /** Show island `id`'s picture in the host (the page's fade brings the host up after). False if it cannot be. */
    show: async (id: IslandId): Promise<boolean> => {
      const m = made[id];
      const reason = reasonFor(id) ?? 'forced';
      if (!m) return false;
      // the picture already up for this island (its poster) stays
      if (shown && shown.id === id && host.contains(shown.el)) {
        settle(shown, reason);
        return true;
      }
      shown = null;
      const s = picture(id, m, kind === 'film');
      host.replaceChildren(s.el);
      if (!(await decoded(s.img, 8000))) {
        s.el.remove();
        return false;
      }
      if (!host.contains(s.el)) return false;
      settle(s, reason);
      return true;
    },
    /** Before a live mount: the engine asked for (beside the island's code); the host cleared, or holding the
     *  island's still while it loads (?poster=1, or going live from its picture). */
    beforeMount: (id: IslandId, o?: { poster?: boolean }): void => {
      void engine();
      offer(false);
      if (shown && shown.id === id && host.contains(shown.el)) {
        shown.reason = 'poster';
        flag();
        return;
      }
      shown = null;
      flag();
      host.replaceChildren();
      const m = made[id];
      // (no poster under an intro flight: its own first frame stands there, intro.ts)
      if (!poster || !m || o?.poster === false) {
        host.style.opacity = '0';
        return;
      }
      // the poster where there is one and the window is a computer's; else the framing the window takes
      const s = picture(id, m, false, framingFor(m, true));
      s.reason = 'poster';
      // the sketch drawn before the script ran (islands.astro) is for the address's island only: another island goes
      // over the void
      if (root.dataset.posterTiny !== id) delete root.dataset.posterTiny;
      host.replaceChildren(s.el);
      shown = s;
      inks(m[s.framing]); // the words' inks over its sky, until the island's own (frame.ts) take over
      void decoded(s.img, 8000).then(() => {
        if (shown === s) host.style.opacity = '1';
      });
    },
    /** After a live mount: true when the island comes up over its picture here (the page then leaves its canvas be). */
    reveal: (canvas: HTMLCanvasElement | null): boolean => {
      const s = shown;
      if (!s || s.reason !== 'poster' || !canvas || !host.contains(s.el)) return false;
      shown = null;
      flag();
      canvas.style.transition = 'none';
      canvas.style.opacity = '0';
      void canvas.offsetWidth;
      canvas.style.transition = `opacity ${REVEAL_MS}ms ease-in-out`;
      canvas.style.opacity = '1';
      setTimeout(() => {
        s.el.remove();
        delete root.dataset.posterTiny; // the sketch under it goes too: a later switch fades to the void
      }, REVEAL_MS + 100);
      return true;
    },
    /** A failed load or mount: true when its picture will take its place (the page goes round once more). */
    failed: (id: IslandId): boolean => {
      if (!made[id] || failed.has(id)) return false;
      failed.add(id);
      return true;
    },
    /** Enter on a picture: what the window shows when the room is to open on it (null: open the room plainly). */
    door: async (id: IslandId): Promise<ArrivalShown | null> => {
      if (!shown || shown.id !== id || shown.reason === 'poster') return null;
      openBox(shown);
      // the recorded descent, where it has come (started here, in the press's own task)
      const d = descentOf(shown);
      const played = d ? playDescent(shown, d) : null;
      if (played) {
        const r = await played;
        if (r !== undefined) return r;
      }
      const words = document.querySelector<HTMLElement>('[data-void]');
      if (words) {
        words.style.transition = `opacity ${DOOR_MS}ms ease`;
        words.style.opacity = '0';
      }
      const cover = colourDoor ? null : coverOf(id);
      const got = cover ? await photo(cover) : null;
      if (got && cover) {
        got.img.style.cssText = `${FILL};position:fixed;z-index:1;opacity:0;transition:opacity ${DOOR_MS}ms ease`;
        host.appendChild(got.img);
        doorEl = got.img;
        void got.img.offsetWidth;
        got.img.style.opacity = '1';
        await sleep(DOOR_MS + 50);
        doorWas = 'photo';
        const tone = toneOf(got.img);
        return { photo: cover.id, src: got.src, position: [0.5, 0.5], ...(tone ? { tone } : {}) };
      }
      const colour = made[id]?.colour;
      doorWas = colour ? 'colour' : 'plain';
      if (!colour) return null;
      const layer = document.createElement('div');
      layer.style.cssText = `position:fixed;inset:0;z-index:1;pointer-events:none;background:${colour};opacity:0;transition:opacity ${DOOR_MS}ms ease`;
      host.appendChild(layer);
      doorEl = layer;
      void layer.offsetWidth;
      layer.style.opacity = '1';
      await sleep(DOOR_MS + 50);
      return { colour };
    },
    /** Back from the room (the page as it was left): the picture again. */
    back: (): void => {
      doorEl?.remove();
      doorEl = null;
      descentEl?.remove();
      descentEl = null;
      delete root.dataset.fbDoor;
      if (shown && host.contains(shown.el)) place(shown.el); // the box as it was (a phone's opened at the door)
      void shown?.video?.play().catch(() => undefined);
    },
    /** A live island on a phone (the visitor chose "See this island live", or ?live=1): page.ts mounts it at the
     *  governor's floor (startTier 'floor'), from where it climbs if the phone holds it. */
    liveOnPhone: (): boolean => phone.matches && (choseLive || forcedLive),
    /** Once an island is live and the page idle: the posters of the islands either side asked for, quietly, so a
     *  switch shows its poster at once (a computer only; not on save-data). */
    warmPosters: (ids: IslandId[]): void => {
      if (!poster || phone.matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
      const idle = (fn: () => void): void => void ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
      idle(() => {
        for (const id of ids) {
          const m = made[id];
          const f = m && m.poster && posterFiles(id, m);
          if (!f || warmed.has(f.avif)) continue;
          warmed.add(f.avif);
          const i = new Image();
          i.setAttribute('fetchpriority', 'low');
          i.decoding = 'async';
          i.src = f.avif;
        }
      });
    },
    state: () => ({
      kind,
      shown: shown?.id ?? null,
      reason: shown?.reason ?? null,
      framing: shown?.framing ?? null,
      film: !!shown?.video && !shown.video.paused && shown.video.currentTime > 0,
      filmShown: shown?.video?.style.opacity === '1',
      phone: phone.matches,
      /** the shown island's recorded descent: none, asked for, come, or failed */
      descent: (() => {
        if (!shown || !descentOf(shown)) return 'none';
        const r = descents.get(`${shown.id}/${shown.framing}`);
        return !r ? 'none' : !r.done ? 'asked' : r.url ? 'ready' : 'failed';
      })(),
      /** the door taken at the last Enter on a picture */
      door: doorWas,
      poster,
      offered: live ? !live.hidden : false,
      engine: eng !== null,
    }),
  };
  (window as unknown as { __islandsFallback?: unknown }).__islandsFallback = fb;
  return fb;
}
