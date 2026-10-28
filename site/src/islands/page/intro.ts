// THE INTRO FLIGHT (flight28, October 28, 2026; `?intro=film`, off by default: Jack's to rule on). Jack, that day: rather than a free start under WASD control, open on a view of all of the island, then a slow, pre-rendered camera move and zoom, smooth and without low-detail patches.
//
// WHAT. An island with an intro (./intros.json: written by tools/ship/flight-capture.mjs --publish intro, a flight
// recorded frame by frame at max detail from a far view of the whole island to the view live control starts from)
// opens on the film's first frame at once, in place of its poster, and plays the film while the live island loads
// unseen under it. The island is mounted at the film's last pose (endLine: page.ts puts it in the def's start view)
// with its rig locked. At the film's last frame the page hands over: the island's own clock set to the film's at that
// frame (handle.setClock: the ferry, the herds, anything moved by island time stands where the film left it), the eye
// set to the last pose exactly, one frame drawn, and the film's layer, holding its last frame, fades out over the live
// canvas (XFADE_MS); then the rig is unlocked and the keys come up (the page's `live`). The film's last frame is that
// same pose, light and detail (measured headless: flight-capture.mjs, the hand-over check).
// A key, a click or a drag (a press on the island) skips: straight to live if the island is up (SKIP_MS), else to the
// film's last frame, held with the loading line until it is. A film that has not come or will not play leaves its
// first frame up while the island loads, and the island comes up over it as over a poster.
//
// THE FILM is 2:1 (fallback-capture.mjs's poster's window), shown object-fit cover: fitted by its height in any window
// up to 2:1, as the live lens is (a vertical field of view), so the hand-over does not move; a wider window crops it
// top and bottom, and its live view is wider than the film's last frame (the fade shows it). Chosen by the window's
// height in the canvas's pixels (fallback.ts posterHeight's rule), HEVC where the browser says it plays it, else H.264.
//
// Lab: `?introhold=<ms>` holds the film's last frame that long before the hand-over (tools/page-checks/intro.mjs
// photographs it against the live island).
//
// NOT PLAYED: without `?intro=film`; under reduced motion or save-data; on a phone (the page's picture stands in);
// for an island with no intro. Checks: window.__intro.state().
import INTROS from './intros.json';
import type { IslandHandle } from '../types';
import type { IslandId } from './words';

interface Film {
  file: string;
  codec: 'hevc' | 'avc';
  w: number;
  h: number;
  bytes: number;
  mime: string;
}
interface Intro {
  /** the first and last poses as the page's lines */
  start: string;
  end: string;
  /** its length, s, and frames a second */
  s: number;
  fps: number;
  /** the window it was recorded for, CSS px, and its device pixels a CSS px */
  frame: [number, number];
  dpr: number;
  /** the island's own time at the last frame (handle.clock), or null, and what it keeps with it (handle.clockState) */
  clock: number | null;
  state?: Record<string, unknown> | null;
  films: Film[];
  /** the first and last frames as stills (AVIF) */
  first: string;
  last: string;
  /** a version for the addresses */
  v: string;
}

/** The film's layer fading out over the live island at its last frame. */
const XFADE_MS = 500;
/** ...and at a skip, from wherever the film was. */
const SKIP_MS = 300;
const PHONE = '(max-width: 719px)';
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
const FILL = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block;object-fit:cover;object-position:50% 50%;pointer-events:none';
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

type Phase = 'off' | 'still' | 'play' | 'hold' | 'end' | 'live';

export function makeIntro(host: HTMLElement, q: URLSearchParams) {
  const root = document.documentElement;
  const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const on = q.get('intro') === 'film' && !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia(PHONE).matches && !saveData;
  const of = (id: IslandId): Intro | null => (on ? ((INTROS as unknown as Record<string, Intro>)[id] ?? null) : null);
  const url = (id: IslandId, file: string, v: string): string => `${BASE}/_islands/${id}/intro/${file}?v=${v}`;
  const holdMs = Math.max(0, Number(q.get('introhold')) || 0);

  /** The film for this window: the smallest whose height covers the window's in the canvas's pixels, HEVC first. */
  const filmFor = (it: Intro): Film | null => {
    const probe = document.createElement('video');
    const need = Math.max(innerHeight, innerWidth / (it.frame[0] / it.frame[1])) * Math.min(devicePixelRatio || 1, 2);
    for (const codec of ['hevc', 'avc'] as const) {
      const fs = it.films.filter((f) => f.codec === codec && probe.canPlayType(f.mime) !== '').sort((a, b) => a.h - b.h);
      if (fs.length) return fs.find((f) => f.h >= need * 0.92) ?? fs[fs.length - 1];
    }
    return null;
  };

  let cur: {
    id: IslandId;
    it: Intro;
    el: HTMLDivElement;
    img: HTMLImageElement;
    video: HTMLVideoElement | null;
    film: Film | null;
    phase: Phase;
    ended: boolean;
    skipped: boolean;
    failed: boolean;
    handle: IslandHandle | null;
    live: (() => void) | null;
    t0: number;
    playedAt: number | null;
    handedAt: number | null;
  } | null = null;

  const setPhase = (p: Phase): void => {
    if (!cur) return;
    cur.phase = p;
    if (p === 'off' || p === 'live') delete root.dataset.intro;
    else root.dataset.intro = p;
  };

  const unwire = (): void => {
    window.removeEventListener('keydown', onKey, true);
    host.removeEventListener('pointerdown', onPress, true);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    skip();
  };
  const onPress = (): void => skip();

  /** The live island over the film: its clock and eye at the film's last frame, then the film's layer out. */
  const handOver = async (fast: boolean): Promise<void> => {
    const c = cur;
    if (!c || !c.handle || c.phase === 'live') return;
    setPhase('live');
    unwire();
    const h = c.handle;
    // the film's own last frame on screen when it ended; a skip from the middle goes straight to live
    if (c.it.clock !== null) h.setClock(c.it.clock, c.it.state);
    h.setPose(c.it.end);
    h.ctx.requestFrame();
    await frame();
    await frame();
    c.handedAt = performance.now();
    const ms = fast ? SKIP_MS : XFADE_MS;
    c.el.style.transition = `opacity ${ms}ms ease-in-out`;
    c.el.style.opacity = '0';
    h.ctx.rig.locked = false;
    c.live?.();
    setTimeout(() => {
      c.el.remove();
      c.video?.removeAttribute('src');
      c.video?.load();
    }, ms + 60);
  };

  /** The film is over (or skipped, or will not play): hand over now if the island is up, else hold. */
  const settle = (): void => {
    const c = cur;
    if (!c || c.phase === 'live') return;
    if (!c.handle) setPhase('hold');
    else if (holdMs && c.ended && !c.skipped) {
      setPhase('end');
      setTimeout(() => void handOver(false), holdMs);
    } else void handOver(c.skipped && !c.ended);
  };

  const skip = (): void => {
    const c = cur;
    if (!c || c.phase === 'live' || c.phase === 'off') return;
    c.skipped = true;
    if (!c.handle) {
      // the island not up yet: the film's last frame, held with the loading line until it is
      c.video?.pause();
      c.img.src = url(c.id, c.it.last, c.it.v);
      if (c.video) c.video.style.opacity = '0';
    }
    settle();
  };

  return {
    /** Whether island `id` opens with its intro (page.ts: its start view is then the film's last pose). */
    has: (id: IslandId): boolean => !!of(id),
    /** The pose live control starts from under the intro (the film's last), as a line. */
    endLine: (id: IslandId): string | null => of(id)?.end ?? null,
    /**
     * Before the island's mount: the film's first frame in the host at once, the film asked for and played as soon as
     * it can play through. True when the intro has the host (the page shows no poster then).
     */
    begin(id: IslandId): boolean {
      this.cancel();
      const it = of(id);
      if (!it) return false;
      const el = document.createElement('div');
      el.dataset.intro = id;
      el.setAttribute('aria-hidden', 'true');
      // over the canvas (the engine puts it in the host after this), which draws unseen under it until the hand-over
      el.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none;background:#000';
      const img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.setAttribute('fetchpriority', 'high');
      img.style.cssText = FILL;
      img.src = url(id, it.first, it.v);
      el.appendChild(img);
      const film = filmFor(it);
      let video: HTMLVideoElement | null = null;
      if (film) {
        video = document.createElement('video');
        video.muted = video.defaultMuted = true;
        video.playsInline = true;
        video.preload = 'auto';
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.disablePictureInPicture = true;
        video.style.cssText = `${FILL};opacity:0`;
        video.src = url(id, film.file, it.v);
        el.appendChild(video);
      }
      host.appendChild(el);
      cur = { id, it, el, img, video, film, phase: 'still', ended: false, skipped: false, failed: !video, handle: null, live: null, t0: performance.now(), playedAt: null, handedAt: null };
      const c = cur;
      setPhase('still');
      window.addEventListener('keydown', onKey, true);
      host.addEventListener('pointerdown', onPress, true);
      void img.decode().catch(() => undefined).then(() => {
        if (cur === c) host.style.opacity = '1';
      });
      if (video) {
        const v = video;
        const go = (): void => {
          if (cur !== c || c.skipped || c.playedAt !== null) return;
          c.playedAt = performance.now();
          v.style.opacity = '1';
          setPhase('play');
          v.play().catch(() => {
            // (will not play: its first frame stays up, and the island comes up over it as over a poster)
            c.failed = true;
            v.style.opacity = '0';
            if (c.handle) void handOver(true);
            else setPhase('still');
          });
        };
        v.addEventListener('canplaythrough', go, { once: true });
        v.addEventListener('ended', () => {
          if (cur !== c) return;
          c.ended = true;
          settle();
        });
        v.addEventListener('error', () => {
          if (cur !== c) return;
          c.failed = true;
          if (c.handle) void handOver(true);
        });
      }
      return true;
    },
    /**
     * After the mount (the canvas in the host, its first frame drawn): true when the intro holds the island (its rig
     * locked until the hand-over, which calls `live`).
     */
    reveal(id: IslandId, h: IslandHandle, live: () => void): boolean {
      const c = cur;
      if (!c || c.id !== id || c.phase === 'live') return false;
      c.handle = h;
      c.live = live;
      h.ctx.rig.locked = true;
      h.setPose(c.it.end);
      // the film over already, skipped, or never to play: hand over now
      if (c.ended || c.skipped || c.failed) settle();
      return true;
    },
    /** The intro gone at once (the island switched or disposed). */
    cancel(): void {
      const c = cur;
      if (!c) return;
      unwire();
      if (c.handle) c.handle.ctx.rig.locked = false;
      c.el.remove();
      c.video?.removeAttribute('src');
      c.video?.load();
      cur = null;
      delete root.dataset.intro;
    },
    state: () =>
      cur
        ? {
            id: cur.id, phase: cur.phase, film: cur.film?.file ?? null, ended: cur.ended, skipped: cur.skipped, failed: cur.failed, up: !!cur.handle,
            playedMs: cur.playedAt === null ? null : Math.round(cur.playedAt - cur.t0), handedMs: cur.handedAt === null ? null : Math.round(cur.handedAt - cur.t0),
            time: cur.video ? Math.round(cur.video.currentTime * 1000) / 1000 : null,
            quality: cur.video && 'getVideoPlaybackQuality' in cur.video ? (({ totalVideoFrames, droppedVideoFrames }) => ({ totalVideoFrames, droppedVideoFrames }))(cur.video.getVideoPlaybackQuality()) : null,
          }
        : null,
  };
}
