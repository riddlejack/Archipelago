// THE INTRO FLIGHT (flight28, October 28, 2026; on by default since October 29, `?intro=0` the way back). Jack, that day: rather than a free start under WASD control, open on a view of all of the island, then a slow, pre-rendered camera move and zoom, smooth and without low-detail patches. His rulings the same day (2026-10-28-photography-rulings-and-devices.verbatim.md):
// every island, about four seconds, on every visit to an island, started only when, by the flight's end, the visitor can move freely and nothing is still loading.
//
// WHAT. An island with an intro (./intros.json: tools/ship/flight-capture.mjs --publish renditions, a flight recorded
// frame by frame at max detail from a view of the whole island to the view live control starts from) opens on the
// film's first frame (its sketch until the frame is decoded), in place of its poster, on every arrival (the address,
// the strip, the arrows). The island loads and mounts unseen under it, at the film's last pose (endLine: page.ts puts
// it in the def's start view), its rig locked. THE START (November 5): the film plays once the island is up, its
// build done, so nothing of the build runs under it. (Until then it played once the island's load estimate,
// load-estimate.ts from ./load-profiles.json, said what was left was no more than the flight, so it ended as the island
// was ready; `?introstart=estimate` keeps that. Measured headless at his window, cold, unthrottled, every island twice:
// the island's shader modules and pipelines made under the film on the GPU process's main thread cost it 14 frames of
// 240 on average and a 'waiting' stall of up to 0.1 s in 8 of 12 runs; started at up, 0.6 frames and no stall in 12.
// The island also comes up sooner with no film decoding beside its build, so the flight's start at up added 1.1 s to the
// time to the keys on average, 0.1 to 2.2 s.) Jack's rule, October 28: it starts "once we know that once the intro
// flight ends, they will be able to move around on the island and it won't continue to load". THE HAND-OVER at its last frame: the
// island's own clock and what it keeps with it set to the film's at that frame (handle.setClock: the ferry, the
// morning's light), the eye set to the last pose exactly, one frame drawn, and the film's layer, holding its last
// frame, fades out over the live canvas (XFADE_MS); then the rig is unlocked and the keys come up (the page's `live`).
// Measured headless: the last frame against the live island, mean 2.4 levels (tools/page-checks/intro.mjs).
// UNDER THE FILM (November 5; Jack: Abisko "was smoother until... it stuttered once it transitioned over into the actual
// island"). From its mount to the hand-over the island's loop is paused (handle.pause), and it draws one frame every
// UNDER_MS (its late parts, chunks, textures and pipelines first seen, still come in under the film). Drawn at the screen's
// rate unseen, its frames cost the GPU process more than a period each, and with nothing on screen waiting for them
// nothing held the page back: at his window Abisko queued about 2 s of WebGPU work in the 4 s film, and the island froze
// 2.0 to 2.2 s at the hand-over while the GPU process worked it off (Mallorca 0.47 s); the same work took the GPU
// process's main thread from the film's own frames. Measured headless at his window and 1440 x 900 (both at 2), cold,
// every island (tools/page-checks/intro.mjs --watch 3000): the longest frame in the 3 s after the hand-over was over
// half a second in 14 of 36 runs before (Abisko 0.8 to 2.8 s, Mallorca to 1.6, Australia to 1.7), and at most 0.33 s
// in 60 runs after (median 50 ms). What then still cost the film frames on a cold load was the island's own build
// under it (its shader modules and pipelines made on the GPU process's main thread, 30 to 80 ms each): THE START.
// SLOW LINKS (November 5; Jack: "What if they're on crappy Wi-Fi?"). The film shares the link with the island's own
// files, so every byte of it still to come holds the island up by that byte's time on the link; and a film that comes
// after the island is given up at the island's arrival anyway (FILM_GRACE_MS), having slowed it down. So from PACE_MS
// after it was asked for, while it cannot play through and the island is not up, what is left of it (the share not yet
// buffered) over the link's rate since the arrival (every finished file's bytes and the film's so far) is the time it
// would still cost; over FILM_COST_MS it is given up there and then: its first frame stays as a still (drawn into a
// canvas in its place), its download stops, and the island comes up over the still as over a poster, at the film's
// last pose. A fast link has the film through before PACE_MS and is never judged. Measured headless on a
// Cloudflare-shaped server (tools/page-checks/tserve.mjs, one shared link, 40 ms) at his window, cold: at 25 Mbit/s the
// keys came up at 7.3, 13.1, 11.6, 11.2, 5.5 and 9.7 s (Mallorca, Abisko, High places, Australia, Holy Cities, Wyoming)
// where they came up at 8.2, 13.6, 18.1, 18.5, 5.9 and 12.0 (Abisko's 6.6 MB film still plays; the others' films had
// come too late to play, or after the island and then held it 4 s more); at 10 Mbit/s 13.5, 16.2, 24.0, 19.9, 5.6 and
// 20.0 s where they were 17.2, 23.3, 36.1, 27.5, 7.0 and 25.4. At 100 Mbit/s, 20 ms, all but Holy Cities' and Wyoming's
// films (26 and 54 MB) play. (November 5, speed: a film that would come too late gives way first to the lightest rung
// of THE LADDER that would come in time, behind(), then to the lightest rung's light copy (November 6: intro-films.ts
// liteFor, for a 1080p window's ladder of one), and is given up only where none would. November 6, site-a4j: no rung
// lighter than THE FLOOR, intro-films.ts MAX_RUNG_UP, so a loaded Mac's misread link no longer steps his window down to
// the 1080 drawn at 2.2x.)
// THE FILM'S PACE (November 5, evening; Jack: "even if my Mac is under moderate load, it causes stuttering"). The film
// is one rung of a ladder (intro-films.ts filmLadder: the film for this window, then each lighter one), and
// intro-pace.ts decides the rung: the one this visit last settled on, past any the browser says it cannot decode
// smoothly or in hardware (mediaCapabilities); while it plays, a half second of film with 4 frames dropped asks for the
// next rung down, put a little ahead and shown in its place at that frame (the same recording, so the same pose), and
// the visit's next film starts there (and one rung up after a film that played to its end with none heavy, November
// 6). `?introrung=<n>` starts at that rung; `?introdrops=<n>` the drops that make a
// half second heavy, 0 every one (lab).
// A key, a click or a drag on the island skips: straight to live if the island is up (SKIP_MS), else to the film's last
// frame, held with the loading line until it is. The page's door (Enter, by key or by a click on the room's words) and
// About's match take the island from the film the same way, at once (giveWay, November 3). A film that will not play
// leaves its first frame up while the island loads, and the island comes up over it as over a poster. If the island is
// not up when the film ends, its last frame holds with the loading line; if the island is up before its film can play
// through, the film has FILM_GRACE_MS, then the island comes up without it.
//
// THE FILM FOR THIS WINDOW (chooseFilm). Never stretched or letterboxed: a rendition at least as wide as the window,
// fitted by its height (object-fit cover), so only its sides are cropped, as the live lens crops (a vertical field of
// view, camera.ts); the narrowest such bucket (16:9, 8:3, 4:1) whose height covers the window's canvas
// (CSS height times its pixels, at most 2, as the engine draws) at no more than 1.12x; HEVC where the browser plays it,
// else H.264. A window wider than 12:5 is the live lens's 12:5 frame cropped top and bottom (../widest.ts): the film is
// laid in that frame (frameAsTheEye) and chosen for it. At 72 frames a second on a 144 Hz screen (each frame two
// refreshes; 60 fps there is 2, 3, 2, 2, 3), else 60 (60, 120 and 240 Hz hold each frame 1, 2 or 4; the screen's rate
// is tried first in either codec). No film fits (a frame taller than its tallest rendition by more than 1.12x): no
// intro; the island comes up as before.
//
// Lab: `?introhold=<ms>` holds the film's last frame that long before the hand-over (tools/page-checks/intro.mjs
// photographs it against the live island); `?introfilm=<file>` takes that film; `?introstart=now` plays at once;
// `?introstart=estimate` the start by the load estimate, as before November 5 (THE START).
//
// NOT PLAYED: under `?intro=0`; under reduced motion or save-data; on a phone (the page's picture stands in);
// for an island with no intro; under automation (navigator.webdriver) unless `?intro=film` asks, so the page checks'
// benches and the captures (tools/page-checks, tools/ship) see the island as before. Checks: window.__intro.state().
import INTROS from './intros.json';
import PROFILES from './load-profiles.json';
import { remainingMs, type Fetched, type LoadProfile } from './load-estimate';
import { filmLadder, fpsFor, liteFor, type Film } from './intro-films';
import { capsOf, saveRung, savedRung, startRung, stepTo, watchDrops, DROPS, STEP_LEFT_S, type Caps } from './intro-pace';
import { frameAsTheEye } from '../widest';
import { mediaHref } from '../../lib/media';
import type { IslandHandle } from '../types';
import type { IslandId } from './words';

interface Master {
  fps: number;
  size: [number, number];
  /** the island's own time at the last frame (handle.clock), and what it keeps with it (handle.clockState) */
  clock: number | null;
  state: Record<string, unknown> | null;
}
interface Intro {
  /** the first and last poses as the page's lines */
  start: string;
  end: string;
  /** its length, s */
  s: number;
  films: Film[];
  masters: Record<string, Master>;
  /** its first frame at 48 x 27, for the page's first paint */
  tiny: string | null;
  /** a version for the addresses */
  v: string;
}

/** The film's layer fading out over the live island at its last frame. */
const XFADE_MS = 500;
/** THE LONGER DISSOLVE (November 6, site-hpd). A window under 2 px a CSS px (his Dell, 1920 x 1080 at 1x) draws the
 *  live island at a quarter of the Mac's pixels, so its last frame differs most from the film's (recorded at max detail
 *  and scaled down): Wyoming's hand-over there measured 6.6 levels (64 x 38) against 4.7 at his Mac. There the film's
 *  layer dissolves over XFADE_1X_MS, half the change a frame, so the sage settles into the live picture rather than
 *  rearranging; and the moment the visitor moves (a key, a press, the wheel) what is left of it goes in XFADE_CUT_MS,
 *  so a held frame never lies over a moving view. ?introfade=<ms> sets the fade at any window (?introfade=500 the
 *  Dell as before). */
const XFADE_1X_MS = 1000;
const XFADE_CUT_MS = 150;
/** ...and at a skip, from wherever the film was. */
const SKIP_MS = 300;
/** The island up and its film not yet able to play through: this long, ms, then live without it. */
const FILM_GRACE_MS = 1000;
/** How often the start rule looks at the estimate, ms. */
const LOOK_MS = 100;
/** SLOW LINKS: the film's cost is judged from this long after it was asked for, ms... */
const PACE_MS = 1000;
/** ...and given up when what is left of it would hold the island up longer than this, ms. */
const FILM_COST_MS = 1500;
/** THE START waits at most this long after the island is up for its full maps (textures.ts `island:maps-in`), ms. */
const MAPS_MS = 1500;
/** Under the film, the island draws a frame this often, ms (UNDER THE FILM). */
const UNDER_MS = 250;
const PHONE = '(max-width: 719px)';
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
const FILL = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block;object-fit:cover;object-position:50% 50%;pointer-events:none';
const frame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));

/** The display's refresh period, ms: the median of a dozen animation frames' intervals. */
async function displayPeriod(): Promise<number> {
  const ts: number[] = [];
  for (let i = 0; i < 13; i++) ts.push(await frame());
  const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)] || 1000 / 60;
}
type Phase = 'off' | 'still' | 'play' | 'hold' | 'end' | 'live';
type Count = { totalVideoFrames: number; droppedVideoFrames: number };

export function makeIntro(host: HTMLElement, q: URLSearchParams) {
  const root = document.documentElement;
  const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  // on by default; under automation (navigator.webdriver: the page checks' and captures' headless Chrome) only when the
  // address asks (?intro=film), so their benches and recordings see the island as before
  const asks = q.get('intro') === 'film' || (q.get('intro') !== '0' && !navigator.webdriver);
  // (November 5) not where the address names a view (?eye=, a copied line; ?start=def): the film ends on the start view,
  // and its hand-over put the eye there, so a copied view link opened on the default view
  const view = q.has('eye') || q.get('start') === 'def';
  const on = asks && !view && !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia(PHONE).matches && !saveData;
  const of = (id: IslandId): Intro | null => (on ? ((INTROS as unknown as Record<string, Intro>)[id] ?? null) : null);
  // (a rendition over Pages' 25 MiB from the media host, lib/media.ts; with none in a published build it is passed
  // over for one under it)
  const url = (id: IslandId, film: Film, v: string): string | null => {
    const href = mediaHref(`/_islands/${id}/intro/${film.file}`, film.bytes);
    return href ? `${href}?v=${v}` : null;
  };
  const holdMs = Math.max(0, Number(q.get('introhold')) || 0);
  const fadeAsked = q.has('introfade') ? Math.max(0, Number(q.get('introfade')) || 0) : null;
  const fadeFor = (): number => fadeAsked ?? ((window.devicePixelRatio || 1) < 2 ? XFADE_1X_MS : XFADE_MS);
  let fadeMs: number | null = null;
  const drops = q.has('introdrops') ? Math.max(0, Number(q.get('introdrops')) || 0) : DROPS;
  const asked = q.get('introfilm');
  const now = q.get('introstart') === 'now';
  const atUp = !now && q.get('introstart') !== 'estimate';
  const probe = document.createElement('video');
  const plays = (mime: string): boolean => probe.canPlayType(mime) !== '';
  // the display's period, measured once (a window moved to another screen keeps it for the visit)
  let period: Promise<number> | null = null;
  // THE START's maps: when the engine last mounted and when its full maps were last all in (textures.ts)
  let mountMark = -1;
  let mapsMark = -2;
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        if (e.name === 'island:mount') mountMark = e.startTime;
        else if (e.name === 'island:maps-in') mapsMark = e.startTime;
      }
    }).observe({ type: 'mark', buffered: true });
  } catch {
    // no marks: the film waits MAPS_MS
  }

  let cur: {
    id: IslandId;
    it: Intro;
    el: HTMLDivElement;
    video: HTMLVideoElement | null;
    film: Film | null;
    /** THE FILM'S PACE (intro-pace.ts): the films this window can take, the one playing, what the browser said of each,
     *  the steps down taken, the drop watch's stop, and the playback's count when the film was last seen */
    ladder: Film[];
    /** SLOW LINKS' last resort: the lightest rung's light copy, if it has one (intro-films.ts liteOf) */
    lite: Film | null;
    rung: number;
    caps: (Caps | null)[];
    steps: number;
    /** heavy windows seen while it played (none to its end: the visit's rung goes up one) */
    heavies: number;
    stepping: boolean;
    unwatch: (() => void) | null;
    seen: Count | null;
    /** the frames of the films stepped down from */
    prior: Count;
    /** SLOW LINKS: times a lighter rung was asked for in place of one that would come too late */
    paced?: number;
    /** THE START: the island's full maps in and a frame drawn with them asked for */
    warm?: boolean;
    phase: Phase;
    ended: boolean;
    skipped: boolean;
    failed: boolean;
    handle: IslandHandle | null;
    /** the page has taken the island (giveWay): what is left of the hand-over writes neither its eye nor its lock */
    taken: boolean;
    live: (() => void) | null;
    /** the arrival, ms (the page's clock) */
    t0: number;
    playedAt: number | null;
    endedAt: number | null;
    upAt: number | null;
    handedAt: number | null;
    /** the estimate when the film started, ms */
    estimate: number | null;
    stalls: number;
    timer: number;
    /** the island's loop paused under the film: the slow frames' timer (UNDER THE FILM), 0 when not */
    under: number;
    /** when the film was asked for (the page's clock), and whether it was given up for its pace (SLOW LINKS) */
    askedAt: number;
    slow: boolean;
  } | null = null;

  /** The island's own loop again (the hand-over, a cancel). */
  const unhush = (c: NonNullable<typeof cur>): void => {
    if (!c.under || !c.handle) return;
    clearInterval(c.under);
    c.under = 0;
    c.handle.resume();
  };

  const setPhase = (p: Phase): void => {
    if (!cur) return;
    cur.phase = p;
    if (p === 'off' || p === 'live') delete root.dataset.intro;
    else root.dataset.intro = p;
  };

  /** The film's frames so far, every rung it played (getVideoPlaybackQuality). */
  const count = (c: NonNullable<typeof cur>): Count => {
    const v = c.video;
    const q = v && 'getVideoPlaybackQuality' in v ? v.getVideoPlaybackQuality() : { totalVideoFrames: 0, droppedVideoFrames: 0 };
    return { totalVideoFrames: c.prior.totalVideoFrames + q.totalVideoFrames, droppedVideoFrames: c.prior.droppedVideoFrames + q.droppedVideoFrames };
  };
  /** ...kept for state() when the film goes. */
  const keepCount = (c: NonNullable<typeof cur>): void => {
    if (c.video) c.seen = count(c);
  };
  const unwatch = (c: NonNullable<typeof cur>): void => {
    c.unwatch?.();
    c.unwatch = null;
  };

  /** THE STEP (intro-pace.ts): a heavy window of the film playing; the visit's rung lowered, and the next film down
   *  asked for and shown in its place where there is film enough left. */
  const heavy = (c: NonNullable<typeof cur>): void => {
    if (cur !== c || c.phase !== 'play' || c.stepping) return;
    c.heavies++;
    const next = c.ladder[c.rung + 1];
    saveRung(Math.min(c.rung + 1, c.ladder.length - 1));
    const v = c.video;
    if (!next || !v || c.steps >= 2 || !Number.isFinite(v.duration) || v.duration - v.currentTime < STEP_LEFT_S) return;
    const href = url(c.id, next, c.it.v);
    if (!href) return;
    c.stepping = true;
    const v2 = filmVideo(href);
    v2.style.opacity = '0';
    c.el.appendChild(v2);
    void stepTo(v, v2, next.fps).then((ok) => {
      c.stepping = false;
      if (cur !== c || c.video !== v || !ok) {
        v2.remove();
        v2.removeAttribute('src');
        v2.load();
        return;
      }
      c.prior = count(c);
      unwatch(c);
      wire(c, v2);
      c.video = v2;
      c.film = next;
      c.rung++;
      c.steps++;
      c.unwatch = watchDrops(v2, () => heavy(c), drops);
      v.remove();
      v.removeAttribute('src');
      v.load();
    });
  };

  /** A film's video element, muted, inline, laid as the eye (frameAsTheEye), its address set. */
  const filmVideo = (href: string): HTMLVideoElement => {
    const v = document.createElement('video');
    v.muted = v.defaultMuted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.disablePictureInPicture = true;
    // (its first frame up as soon as it is decoded, under the sketch's blur no more)
    v.style.cssText = FILL;
    frameAsTheEye(v);
    v.src = href;
    return v;
  };
  /** The film's ends, stalls and faults, while `v` is the film. */
  const wire = (c: NonNullable<typeof cur>, v: HTMLVideoElement): void => {
    v.addEventListener('ended', () => {
      if (cur !== c || c.video !== v) return;
      keepCount(c);
      unwatch(c);
      // played to its end with no heavy window: the visit's next film one rung up (THE RUNG TO START ON)
      if (!c.skipped && !c.heavies && c.playedAt !== null) saveRung(Math.max(0, c.rung - 1));
      c.ended = true;
      c.endedAt = performance.now();
      settle();
    });
    v.addEventListener('waiting', () => {
      if (cur === c && c.video === v && c.phase === 'play') c.stalls++;
    });
    v.addEventListener('error', () => {
      if (cur !== c || c.video !== v) return;
      c.failed = true;
      clearInterval(c.timer);
      if (c.handle) void handOver(true);
    });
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
    clearInterval(c.timer);
    if (!c.ended) keepCount(c);
    unwatch(c);
    const h = c.handle;
    unhush(c);
    const m = c.film ? c.it.masters[c.film.master] : null;
    if (m && m.clock !== null) h.setClock(m.clock, m.state);
    h.setPose(c.it.end);
    h.ctx.requestFrame();
    await frame();
    await frame();
    c.handedAt = performance.now();
    const ms = fast ? SKIP_MS : fadeFor();
    fadeMs = ms;
    c.el.style.transition = `opacity ${ms}ms ease-in-out`;
    c.el.style.opacity = '0';
    // THE LONGER DISSOLVE: the visitor's first move takes what is left of the film's layer away in XFADE_CUT_MS
    if (!fast && ms > XFADE_CUT_MS * 2) {
      const el = c.el;
      const evs = ['keydown', 'pointerdown', 'wheel'] as const;
      const off = (): void => { for (const e of evs) window.removeEventListener(e, cut, true); };
      const cut = (): void => {
        off();
        const o = getComputedStyle(el).opacity;
        el.style.transition = 'none';
        el.style.opacity = o;
        void el.offsetWidth;
        el.style.transition = `opacity ${XFADE_CUT_MS}ms ease-out`;
        el.style.opacity = '0';
      };
      for (const e of evs) window.addEventListener(e, cut, { capture: true, passive: true });
      setTimeout(off, ms);
    }
    if (!c.taken) h.ctx.rig.locked = false; // (taken: the descent or the match holds the lock now; giveWay let it go)
    c.live?.();
    setTimeout(() => {
      c.el.remove();
      c.video?.removeAttribute('src');
      c.video?.load();
      delete root.dataset.posterTiny; // the first paint's sketch under the host (islands.astro) goes too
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
    clearInterval(c.timer);
    if (!c.handle && c.video) {
      // the island not up yet: the film's last frame, held with the loading line until it is
      const v = c.video;
      v.pause();
      v.style.opacity = '1';
      if (Number.isFinite(v.duration)) v.currentTime = Math.max(0, v.duration - 0.001);
    }
    settle();
  };

  /** SLOW LINKS: whether what is left of the film would hold the island up longer than FILM_COST_MS. */
  const behind = (c: NonNullable<typeof cur>, v: HTMLVideoElement, t: number): boolean => {
    if (t - c.askedAt < PACE_MS || !c.film || now) return false;
    const have = v.buffered.length > 0 && Number.isFinite(v.duration) && v.duration > 0 ? Math.min(1, v.buffered.end(v.buffered.length - 1) / v.duration) : 0;
    // the link's rate since the arrival: every file finished over the network, and the film's bytes so far
    let net = have * c.film.bytes;
    // (November 5, speed) and over only the time bytes were arriving (the union of each file's response), the larger:
    // on a loaded machine the page's own slowness between requests read as a slow link, and Holy Cities' and Abisko's
    // films were given up on a link of hundreds of Mbit/s (4 of 24 loaded runs)
    let got = 0;
    const spans: [number, number][] = [];
    for (const f of performance.getEntriesByType('resource') as unknown as (Fetched & { responseStart?: number })[]) {
      if (f.responseEnd < c.t0 || f.transferSize <= 0) continue;
      net += f.transferSize;
      got += f.transferSize;
      spans.push([Math.max(c.t0, f.responseStart || f.startTime), f.responseEnd]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    let busy = 0;
    let end = -Infinity;
    for (const [a, b] of spans) {
      if (b <= end) continue;
      busy += b - Math.max(a, end);
      end = b;
    }
    const rate = Math.max(net / Math.max(0.05, (t - c.t0) / 1000), busy > 50 ? got / (busy / 1000) : 0);
    if (rate > 0 && (((1 - have) * c.film.bytes) / rate) * 1000 <= FILM_COST_MS) return false;
    // (November 5, speed) a lighter rung of the ladder that would come in time takes its place, from its start (none
    // has played yet): Wyoming's 54 MB film at his window was given up on any link under about 300 Mbit/s, where its
    // 2160 (23 MB) or 1440 (9 MB) would play. Judged again from PACE_MS after it is asked for.
    const r = rate > 0 ? c.ladder.findIndex((f, k) => k > c.rung && (f.bytes / rate) * 1000 <= FILM_COST_MS) : -1;
    // (November 6) where no rung would, the lightest rung's light copy (intro-films.ts liteOf): a 1080p window's ladder
    // is one rung, its film 5 to 23 MB since the 1x renditions' CRF went down (flight-capture.mjs ONE_X)
    const lite = c.lite && c.film !== c.lite && (c.lite.bytes / rate) * 1000 <= FILM_COST_MS ? c.lite : null;
    const next = r > 0 ? c.ladder[r] : rate > 0 ? lite : null;
    const href = next ? url(c.id, next, c.it.v) : null;
    if (!next || !href) return true;
    c.rung = r > 0 ? r : c.ladder.length - 1;
    c.film = next;
    c.paced = (c.paced ?? 0) + 1;
    v.src = href;
    c.askedAt = t;
    return false;
  };
  /** SLOW LINKS: the film given up; its first frame stays as a still (once it is decoded, if it is not yet: the
   *  island's sketch alone, blurred, would stand for the whole load) and its download stops. */
  const giveUp = (c: NonNullable<typeof cur>, v: HTMLVideoElement): void => {
    c.failed = c.slow = true;
    clearInterval(c.timer);
    v.preload = 'metadata';
    const stop = (): void => {
      if (cur !== c || c.video !== v || c.phase === 'live') return;
      if (v.videoHeight > 0) {
        const still = document.createElement('canvas');
        const k = Math.min(1, (c.el.clientHeight * Math.min(devicePixelRatio || 1, 2)) / v.videoHeight);
        still.width = Math.round(v.videoWidth * k);
        still.height = Math.round(v.videoHeight * k);
        still.getContext('2d')?.drawImage(v, 0, 0, still.width, still.height);
        still.style.cssText = FILL;
        frameAsTheEye(still);
        c.el.appendChild(still);
      }
      c.video = null;
      v.remove();
      v.removeAttribute('src');
      v.load();
    };
    if (v.readyState >= 2) stop();
    else v.addEventListener('loadeddata', stop, { once: true });
  };

  /** The film can play through: the browser's own estimate, or all of it here. */
  const playsThrough = (v: HTMLVideoElement): boolean =>
    v.readyState >= 4 || (v.buffered.length > 0 && Number.isFinite(v.duration) && v.buffered.end(v.buffered.length - 1) >= v.duration - 0.05);

  /** THE START: the film plays once the island is up (under `?introstart=estimate`, once the estimate says the island
   *  will be ready by its end, or the island is up). */
  const look = (): void => {
    const c = cur;
    if (!c || c.phase !== 'still' || !c.video || c.failed || c.skipped) return;
    const v = c.video;
    const through = playsThrough(v);
    const t = performance.now();
    if (!through) {
      if (!c.handle && behind(c, v, t)) giveUp(c, v);
      return;
    }
    if (atUp && !c.handle) return;
    // (November 5, speed) and once its full maps are in and drawn: "up" is the first frame drawn from the maps'
    // previews (textures.ts), and the full maps were fetched, decoded and put in under the film's first half second
    // (Australia 14 MB of WebP at +0.1 s, uploaded with their mips in the next frames); under load that cost the
    // film 10 to 24 frames. Then one frame draws them (the uploads), and the film plays from the next look. At most
    // MAPS_MS after the island is up.
    if (atUp && c.handle && !now && !c.warm) {
      if (mapsMark < mountMark && t - (c.upAt ?? t) < MAPS_MS) return;
      c.warm = true;
      c.handle.ctx.requestFrame();
      return;
    }
    const profile = (PROFILES as unknown as Record<string, LoadProfile>)[c.id];
    let est: number | null = null;
    if (profile && !c.handle && !now) {
      const files = performance.getEntriesByType('resource') as unknown as Fetched[];
      const downlink = (navigator as Navigator & { connection?: { downlink?: number } }).connection?.downlink ?? null;
      est = remainingMs(profile, c.id, c.t0, t, files, 0, downlink).ms;
      if (est > c.it.s * 1000) return;
    }
    c.estimate = est;
    c.playedAt = t;
    clearInterval(c.timer);
    v.style.opacity = '1';
    setPhase('play');
    c.unwatch = watchDrops(v, () => heavy(c), drops);
    v.play().catch(() => {
      // (will not play: its first frame stays up, and the island comes up over it as over a poster)
      c.failed = true;
      if (c.handle) void handOver(true);
      else setPhase('still');
    });
  };

  return {
    /** Whether island `id` opens with its intro (page.ts: its start view is then the film's last pose). */
    has: (id: IslandId): boolean => !!of(id),
    /** The pose live control starts from under the intro (the film's last), as a line. */
    endLine: (id: IslandId): string | null => of(id)?.end ?? null,
    /**
     * Before the island's mount: the film's first frame in the host at once (its sketch until it is decoded), the
     * film for this window asked for, and the start rule set going. True when the intro has the host (the page shows
     * no poster then).
     */
    begin(id: IslandId): boolean {
      this.cancel();
      const it = of(id);
      if (!it) return false;
      const el = document.createElement('div');
      el.dataset.intro = id;
      el.setAttribute('aria-hidden', 'true');
      // over the canvas (the engine puts it in the host after this), which draws unseen under it until the hand-over
      el.style.cssText = `position:absolute;inset:0;z-index:1;pointer-events:none;background:#000${it.tiny ? ` url(${it.tiny}) center/cover` : ''}`;
      host.appendChild(el);
      cur = { id, it, el, video: null, film: null, ladder: [], lite: null, rung: 0, caps: [], steps: 0, heavies: 0, stepping: false, unwatch: null, seen: null, prior: { totalVideoFrames: 0, droppedVideoFrames: 0 }, phase: 'still', ended: false, skipped: false, failed: false, handle: null, taken: false, live: null, t0: performance.now(), playedAt: null, endedAt: null, upAt: null, handedAt: null, estimate: null, stalls: 0, timer: 0, under: 0, askedAt: 0, slow: false };
      const c = cur;
      setPhase('still');
      host.style.opacity = '1';
      window.addEventListener('keydown', onKey, true);
      host.addEventListener('pointerdown', onPress, true);
      void (period ??= displayPeriod()).then(async (p) => {
        if (cur !== c) return;
        const films = it.films.filter((f) => url(id, f, it.v) !== null);
        // THE FILM'S PACE (intro-pace.ts): the ladder for this window, and the rung to start on
        const pick = asked ? films.find((f) => f.file === asked) : null;
        const ladder = pick ? [pick] : filmLadder(films, innerWidth, innerHeight, devicePixelRatio, fpsFor(p), plays);
        const caps = pick ? [] : await Promise.all(ladder.map((f) => capsOf(f, it.s)));
        if (cur !== c) return;
        c.ladder = ladder;
        c.lite = pick ? null : liteFor(films, ladder, innerWidth, innerHeight, devicePixelRatio);
        c.caps = caps;
        c.rung = pick ? 0 : startRung(caps, savedRung(q));
        const film = ladder[c.rung] ?? null;
        c.film = film;
        if (!film) {
          // no rendition fits this window: no film; the island comes up as over a poster
          c.failed = true;
          if (c.handle) void handOver(true);
          return;
        }
        const v = filmVideo(url(id, film, it.v)!);
        c.askedAt = performance.now();
        el.appendChild(v);
        c.video = v;
        wire(c, v);
        c.timer = window.setInterval(look, LOOK_MS);
        look();
      });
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
      c.upAt = performance.now();
      h.ctx.rig.locked = true;
      h.setPose(c.it.end);
      // under the film until the hand-over: a frame every UNDER_MS, not every period (UNDER THE FILM)
      if (!c.ended && !c.skipped && !c.failed) {
        h.pause();
        // (?introunder=<ms>, lab: another period; 0, none drawn until the hand-over's)
        const under = q.has('introunder') ? Number(q.get('introunder')) : UNDER_MS;
        c.under = window.setInterval(() => h.ctx.requestFrame(), under > 0 ? under : 2 ** 30);
      }
      // the film over already, skipped, or never to play: hand over now; still waiting on its start: start it now, or, if
      // it cannot play through yet, give it FILM_GRACE_MS and then go live without it (waiting on the film would add the
      // wait the start rule is there to avoid)
      if (c.ended || c.skipped || c.failed) settle();
      else {
        look();
        if (c.phase === 'still') {
          setTimeout(() => {
            // (a film that can play through and waits on the island's maps, THE START, is not given up)
            if (cur !== c || c.phase !== 'still' || (c.video && !c.failed && playsThrough(c.video))) return;
            c.failed = true;
            clearInterval(c.timer);
            void handOver(true);
          }, FILM_GRACE_MS);
        }
      }
      return true;
    },
    /**
     * The page takes the island from the film (page.ts: Enter, by key or click; about.ts: the match), in the task that
     * takes it: the film goes at once, as at a skip, and the island is handed over here, its eye at the film's last
     * pose and its rig let go, so the descent (or the match) starts from there and finds the lock as live control
     * would. What the hand-over still has to do after that (its frames, the film's layer out, the keys) writes neither
     * the eye nor the lock. November 3: a click on Enter while the film played ran the descent unseen under it, and the
     * hand-over at the film's end then set the pose (the camera back at the start view, the photograph gone) and let
     * the lock go (STATE-AUDIT-2026-11-03.md, 1). Nothing while the island is not mounted: the door then goes straight
     * to the room, and nothing else can take it.
     */
    giveWay(): void {
      const c = cur;
      if (!c || !c.handle || c.taken || c.handedAt !== null) return;
      c.taken = true;
      if (c.phase !== 'live') skip();
      c.handle.ctx.rig.locked = false;
    },
    /** The intro gone at once (the island switched or disposed). */
    cancel(): void {
      const c = cur;
      if (!c) return;
      unwire();
      clearInterval(c.timer);
      unwatch(c);
      unhush(c);
      if (c.handle) c.handle.ctx.rig.locked = false;
      c.el.remove();
      c.video?.removeAttribute('src');
      c.video?.load();
      cur = null;
      delete root.dataset.intro;
    },
    state: () => {
      const c = cur;
      if (!c) return null;
      const at = (t: number | null): number | null => (t === null ? null : Math.round(t - c.t0));
      const v = c.video;
      return {
        id: c.id, phase: c.phase, film: c.film ? { file: c.film.file, w: c.film.w, h: c.film.h, fps: c.film.fps, bytes: c.film.bytes } : null,
        ended: c.ended, skipped: c.skipped, failed: c.failed, up: !!c.handle, taken: c.taken, slow: c.slow,
        // ms from the arrival
        playedMs: at(c.playedAt), endedMs: at(c.endedAt), upMs: at(c.upAt), handedMs: at(c.handedAt), fadeMs, estimate: c.estimate === null ? null : Math.round(c.estimate), stalls: c.stalls,
        time: v ? Math.round(v.currentTime * 1000) / 1000 : null,
        quality: c.seen ?? (v && 'getVideoPlaybackQuality' in v ? count(c) : null),
        // THE FILM'S PACE: the rung played (0 the film for this window), the ladder, what the browser said of each, steps
        rung: c.rung, steps: c.steps, paced: c.paced ?? 0, ladder: c.ladder.map((f) => f.file), caps: c.caps, codec: c.film?.codec ?? null, mime: c.film?.mime ?? null,
      };
    },
  };
}
