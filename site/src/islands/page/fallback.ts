// The islands page's fallback (islands-ship-r6, October 10, 2026): where the live island cannot run well, a still or a
// short film of it stands in its place, with everything else on the page as it is (the words, Enter, the switch with
// its fade, the arrows, the swipe), so the page is never broken or empty. page.ts calls it at a few marked lines.
//
// THE PICTURES are made from the islands themselves, at their shipping addresses, by tools/ship/fallback-capture.mjs
// (a static build, headless, both at 2x), in two framings: wide (the page at 1440 x 900, the island framed as frame.ts
// frames it round the words) and tall (the page at 390 x 656: a phone's window above the words' strip, the island
// framed close in it, its middle at the picture's middle). Each has a film (H.264, a loop of 7 to 10 s without a jump:
// the eye held, the island's own motion running, the loop cut where its ends match and crossfaded there) and a still
// (AVIF, WebP, JPEG) that is the film's first frame at the film's sharpness, so the film fades in over it unseen.
// They are in site/public/_islands/<name>/fallback/ (not in git, like the islands' other data); which exist, the
// words' inks over each and the island's arrival colour are in ./fallbacks.json, which the script writes.
//
// WHEN. The first of these that holds decides, island by island:
//   its load or mount failed     its picture, in place of the fault line (which stays for an island with no picture)
//   ?live=1                      the live island (and a visitor's "See it live", below, for the rest of the visit)
//   ?fallback=still | film       the picture, every island: Jack's two links
//   nothing here can draw it     no WebGL2 in this browser (canDraw)
//   too slow here                a mounted island's governor missed its budget at its floor within WATCH_MS of the mount:
//                                its picture goes under the canvas, the canvas fades out, the island is disposed, and
//                                every island after it in the visit shows its picture. watch() reads the governor's
//                                floor miss (governor.ts settled(), onSettled).
//   a phone                      the page's own breakpoint (max-width 719 px), with one quiet line to go live (LIVE,
//                                words.ts)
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
// THE DOOR. Enter on a picture: his photograph (the room's cover, the page's [data-cover]) fades in over the window as
// the words go, and the room opens on it (the arrival note: page.ts, Room.astro), as after a descent that cuts to his
// photograph. Where the photograph does not come in time, the island's arrival colour; else the room opens plainly.
// `?fbdoor=colour` takes the colour always (for comparing the two).
//
// Checks: window.__islandsFallback.state(); tools/ship/fallback-check.mjs.
import type { ArrivalShown, IslandHandle } from '../types';
import MADE from './fallbacks.json';
import type { IslandId } from './words';

export type Kind = 'still' | 'film';
type Framing = 'wide' | 'tall';
type Reason = 'failed' | 'forced' | 'no-gl' | 'slow' | 'phone' | 'poster';

interface Shot {
  /** the page's window it was made at, CSS px */
  w: number;
  h: number;
  /** the words' inks over it (frame.ts, inkTheWords), where the island's sky set them */
  ink?: string;
  muted?: string;
  film?: boolean;
}
interface Made {
  /** a version, for the files' addresses */
  v?: string;
  /** the island's arrival colour (def.descent.colour) */
  colour?: string;
  wide?: Shot;
  tall?: Shot;
}

/** What shows when the address does not say: Jack's call between his two links. */
const KIND: Kind = 'film';
/** How long after a mount the governor's fall to its still counts as "too slow here". The governor judges nothing for
 *  its first 3 s and takes about 1.5 s a step (governor.ts), so its still comes 9 s after a mount at the soonest. */
const WATCH_MS = 20000;
/** The canvas going out over the picture (too slow); his photograph coming in at the door. */
const OUT_MS = 600;
const DOOR_MS = 600;
/** The island coming in over its picture (?poster=1, and going live from a picture). */
const REVEAL_MS = 700;
/** The shape between the two framings' (1440 / 900 and 390 / 656, by ratio): narrower takes the tall one. */
const TALL_BELOW = Math.sqrt((1440 / 900) * (390 / 656));
const PHONE = '(max-width: 719px)';
const KEY_SLOW = 'islands-fallback';
const KEY_LIVE = 'islands-live';
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
/** The engine's rendition widths, where the page does not list a photograph's own (engine.ts, loadShot). */
const WIDTHS = [480, 960, 1440, 2200, 3200];
const FILL = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block;object-fit:cover;object-position:50% 50%;pointer-events:none';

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
/** Whether anything here could draw an island: a WebGL2 context made and let go. Every island runs on WebGL2 (the
 *  phones probe, all six on WebKit's); a browser offering WebGPU without it is not met in practice, and a WebGPU
 *  object with no adapter behind it (seen: Chrome with WebGL turned off) would only fail its mount after the island's
 *  data had come. */
function canDraw(): boolean {
  if (drawable !== null) return drawable;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    (gl?.getExtension('WEBGL_lose_context') as { loseContext(): void } | null)?.loseContext();
    drawable = !!gl;
  } catch {
    drawable = false;
  }
  return drawable;
}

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
  /** Dispose this island and keep its room as the one shown (its picture has taken its place). False when the page is
   *  in a switch or at the door, or this is no longer the island mounted. */
  release(h: IslandHandle): Promise<boolean>;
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
  const poster = q.get('poster') === '1';
  const colourDoor = q.get('fbdoor') === 'colour';
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const kind: Kind = forcedKind ?? (reduced.matches || saveData ? 'still' : KIND);
  const made = (MADE as { islands: Partial<Record<string, Made>> }).islands;
  const strip = document.querySelector<HTMLElement>('[data-strip]');
  const live = document.querySelector<HTMLButtonElement>('[data-live]');
  /** islands whose load or mount failed in this visit (and that have a picture) */
  const failed = new Set<string>();
  let choseLive = store.get(KEY_LIVE) === '1';
  let shown: Shown | null = null;
  /** his photograph or the colour over the window at the door */
  let doorEl: HTMLElement | null = null;
  const photos = new Map<string, Promise<{ img: HTMLImageElement; src: string } | null>>();

  const reasonFor = (id: IslandId): Reason | null => {
    if (failed.has(id)) return 'failed';
    if (forcedLive || choseLive) return null;
    if (forcedKind) return 'forced';
    if (!canDraw()) return 'no-gl';
    if (store.get(KEY_SLOW) === 'slow') return 'slow';
    if (phone.matches) return 'phone';
    return null;
  };

  // ---- the picture
  /** Where the picture goes: the window, or on a phone the window above the words' strip. */
  const box = (): { w: number; h: number } => {
    const w = window.innerWidth;
    let h = window.innerHeight;
    if (phone.matches && strip) {
      const top = strip.getBoundingClientRect().top;
      if (top > h * 0.4 && top < h) h = top;
    }
    return { w, h };
  };
  const framingFor = (m: Made): Framing => {
    const b = box();
    const tall = b.w / b.h < TALL_BELOW;
    if (tall ? m.tall : m.wide) return tall ? 'tall' : 'wide';
    return m.wide ? 'wide' : 'tall';
  };
  const url = (id: IslandId, framing: Framing, ext: string, v?: string): string => `${BASE}/_islands/${id}/fallback/${framing}.${ext}${v ? `?v=${v}` : ''}`;
  const place = (el: HTMLElement): void => {
    const b = box();
    // under the canvas in the host (z-index -1; the host is its own stacking context), and on a phone eased into the
    // void at its foot, where the strip's words begin
    el.style.cssText =
      `position:absolute;left:0;top:0;width:100%;height:${b.h}px;overflow:hidden;pointer-events:none;z-index:-1` +
      (b.h < window.innerHeight ? ';-webkit-mask-image:linear-gradient(#000 86%,transparent);mask-image:linear-gradient(#000 86%,transparent)' : '');
  };
  const picture = (id: IslandId, m: Made, film: boolean): Shown => {
    const framing = framingFor(m);
    const el = document.createElement('div');
    el.dataset.fallbackPicture = id;
    el.setAttribute('aria-hidden', 'true');
    const pic = document.createElement('picture');
    for (const [ext, type] of [
      ['avif', 'image/avif'],
      ['webp', 'image/webp'],
    ]) {
      const s = document.createElement('source');
      s.type = type;
      s.srcset = url(id, framing, ext, m.v);
      pic.appendChild(s);
    }
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.setAttribute('fetchpriority', 'high');
    img.style.cssText = FILL;
    img.src = url(id, framing, 'jpg', m.v);
    pic.appendChild(img);
    el.appendChild(pic);
    let video: HTMLVideoElement | null = null;
    if (film && m[framing]?.film) {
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
      },
      { once: true },
    );
    v.src = url(s.id, s.framing, 'mp4', made[s.id]?.v);
    v.preload = 'auto';
    v.play().catch(() => {
      /* autoplay refused (a phone's low-power mode): the still stays */
    });
  };
  const inks = (s: Shot | undefined): void => {
    if (s?.ink) root.style.setProperty('--ink', s.ink);
    else root.style.removeProperty('--ink');
    if (s?.muted) root.style.setProperty('--ink-muted', s.muted);
    else root.style.removeProperty('--ink-muted');
  };
  const offer = (on: boolean): void => {
    if (live) live.hidden = !on;
  };
  /** Stand the picture up as the island's, for the page (its inks, its styles, the offer, the film). */
  const settle = (s: Shown, reason: Reason): void => {
    s.reason = reason;
    shown = s;
    inks(made[s.id]?.[s.framing]);
    root.dataset.fallback = s.video ? 'film' : 'still';
    offer(reason === 'phone' || (reason === 'forced' && phone.matches));
    if (s.video) roll(s);
  };

  live?.addEventListener('click', () => {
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
      if (!s || !m || !host.contains(s.el)) return;
      if (framingFor(m) === s.framing) {
        place(s.el);
        return;
      }
      const next = picture(s.id, m, !!s.video);
      void decoded(next.img, 8000).then(() => {
        if (shown !== s) return;
        s.el.replaceWith(next.el);
        settle(next, s.reason);
      });
    });
  });

  // ---- too slow here
  const drop = async (h: IslandHandle, id: IslandId): Promise<void> => {
    const m = made[id];
    if (!m) return;
    store.set(KEY_SLOW, 'slow');
    const s = picture(id, m, kind === 'film');
    host.prepend(s.el);
    if (!(await decoded(s.img, 8000))) {
      s.el.remove();
      return;
    }
    const canvas = host.querySelector('canvas');
    if (canvas) {
      canvas.style.transition = `opacity ${OUT_MS}ms ease-in-out`;
      canvas.style.opacity = '0';
    }
    await sleep(OUT_MS);
    if (!(await hooks.release(h))) {
      s.el.remove();
      if (canvas) canvas.style.opacity = '1';
      return;
    }
    host.replaceChildren(s.el); // whatever the island left
    settle(s, 'slow');
  };

  // ---- the door
  /** His photograph, the least rendition that covers the window (as the engine's cut takes it), loaded and decoded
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
    const widths = listed?.length ? [...listed].sort((a, b) => a - b) : WIDTHS;
    let i = widths.findIndex((w) => w >= need);
    if (i < 0) i = widths.length - 1;
    const src = `${BASE}/photos/${cover.id}/${widths[i]}.webp`;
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
    beforeMount: (id: IslandId): void => {
      void engine();
      delete root.dataset.fallback;
      offer(false);
      if (shown && shown.id === id && host.contains(shown.el)) {
        shown.reason = 'poster';
        return;
      }
      shown = null;
      host.replaceChildren();
      const m = made[id];
      if (!poster || !m) {
        host.style.opacity = '0';
        return;
      }
      const s = picture(id, m, false);
      s.reason = 'poster';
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
      canvas.style.transition = 'none';
      canvas.style.opacity = '0';
      void canvas.offsetWidth;
      canvas.style.transition = `opacity ${REVEAL_MS}ms ease-in-out`;
      canvas.style.opacity = '1';
      setTimeout(() => s.el.remove(), REVEAL_MS + 100);
      return true;
    },
    /** A failed load or mount: true when its picture will take its place (the page goes round once more). */
    failed: (id: IslandId): boolean => {
      if (!made[id] || failed.has(id)) return false;
      failed.add(id);
      return true;
    },
    /** After a live mount: too slow here? (WHEN, above.) */
    watch: (h: IslandHandle, id: IslandId): void => {
      const g = h.ctx.governor;
      if (forcedLive || choseLive || g.forced !== null || !made[id]) return;
      const t0 = performance.now();
      // The governor's own word (governor.ts, settled() and onSettled; types.ts, IslandHandle.governor): a floor miss
      // is the governor at its floor and still over budget (tier 3 with heavy windows for 5 s on end, or its still,
      // tier 4, reached by stepping); never while the tier is forced (?tier, reduced motion)
      const stop = g.onSettled((s) => {
        if (!s.floorMiss || s.forced) return;
        stop();
        if (performance.now() - t0 <= WATCH_MS) void drop(h, id);
      });
      setTimeout(stop, WATCH_MS);
    },
    /** Enter on a picture: what the window shows when the room is to open on it (null: open the room plainly). */
    door: async (id: IslandId): Promise<ArrivalShown | null> => {
      if (!shown || shown.id !== id || shown.reason === 'poster') return null;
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
        const tone = toneOf(got.img);
        return { photo: cover.id, src: got.src, position: [0.5, 0.5], ...(tone ? { tone } : {}) };
      }
      const colour = made[id]?.colour;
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
      void shown?.video?.play().catch(() => undefined);
    },
    state: () => ({
      kind,
      shown: shown?.id ?? null,
      reason: shown?.reason ?? null,
      framing: shown?.framing ?? null,
      film: !!shown?.video && !shown.video.paused && shown.video.currentTime > 0,
      filmShown: shown?.video?.style.opacity === '1',
      slow: store.get(KEY_SLOW) === 'slow',
      phone: phone.matches,
      poster,
      offered: live ? !live.hidden : false,
      engine: eng !== null,
    }),
  };
  (window as unknown as { __islandsFallback?: unknown }).__islandsFallback = fb;
  return fb;
}
