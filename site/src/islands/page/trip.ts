// THE TRIP (r8-trip, October 13, 2026): from one room to another through that island's recorded descent. Jack, 15:30, asked that a click to another room turn first to that island (from Wyoming to Holy Cities, the Vatican), play the descent to where he stood among the crowd, then open the room, the same for every room so no island goes unseen. Placed in every room by components/Trip.astro (Room.astro), which hands this the
// six islands' pictures from ./fallbacks.json in a [data-trips] script.
//
// WHAT. A plain click on a link to another island's room (the site bar's names, its phone fold, a room's own "Next"
// at its foot: any <a> whose address is one of the six rooms) does not navigate at once. The window turns to that
// island's poster (his start view at 2:1, the islands page's first picture, cached when that page has been visited;
// its 48 x 24 sketch, blurred, under it until it comes), fading in over the room (TURN_MS); then the island's own
// Enter, recorded from the poster's eye (tools/ship/fallback-capture.mjs --framings trip: trip-<h>.mp4, 2:1, H.264),
// plays over it (its first frame held and crossfaded in over the poster, XFADE_MS, where the sea has moved on since
// the poster; then it plays); its last frame is his
// photograph as the engine's cut lays it, and his photograph itself, decoded, is laid there at once (or the cover's
// colour, Sand to sea). A window that is not 2:1 shows the film cropped as the poster is (object-fit cover, centred),
// so his photograph then moves, over ZOOM_MS, from where the film's crop shows it to where the islands page's cut
// shows it (covering the window at the descent's object-position); then the arrival note is written as page.ts
// writes it (sessionStorage 'island-arrival', the time the window first showed that frame) and the browser goes to
// the room, which arrives exactly as from the islands page (Room.astro, the arrival). No live 3D.
//
// FAST TO START. The film is asked for on intent (a pointer resting on such a link, focus, or a press), the stills at
// idle; it plays once it can play through (the browser's own estimate, readyState 4; or its buffered end growing
// faster than it plays; or all of it there); until
// then the poster holds with the islands page's loading pill (`?loading=center`'s look; WAKING, words.ts). Not
// playing START_MS after the click (or failing): the room opens plainly. Escape before the room opens: back to the
// room the visitor was in.
//
// WHERE NOT. The current room's own name; a modified click (cmd, ctrl, shift, alt, a middle button) or a target; the
// visitor asking for less motion or to save data; `?trip=0` in a room's address (kept for the visit; `?trip=1` undoes
// it), Jack's switch to compare the old instant links. A phone (the page's own breakpoint, 719 px) takes the phone's
// recorded descent (tall-descent.mp4, the phones' picture's eye) over the phone's still the same way, where it has
// one; else the plain link.
//
// Checks: window.__trip.state(); tools/page-checks/trip.mjs.
import { WAKING } from './words';

/** One island's pictures, as components/Trip.astro hands them over. */
interface Film {
  /** the film's file name in the island's fallback folder ('trip-{h}.mp4': one a height, chosen for this window
   *  below), its heights (device px) and each one's bytes */
  sizes?: number[];
  bytes?: number[];
  file?: string;
  /** the film's frame, width / height */
  aspect: number;
  /** its length, s */
  s: number;
  photo?: string;
  size?: [number, number];
  at?: [number, number];
  colour?: string;
  /** the still it opens on: its file names (an AVIF and a JPEG), by height where it has several */
  still: { sizes?: number[]; avif: string; jpg: string };
  tiny?: string;
}
interface Island {
  id: string;
  href: string;
  v: string;
  /** the computer's (the poster's eye) and the phone's (the phones' picture's eye) */
  wide: Film | null;
  tall: Film | null;
  /** his photograph's rendition widths */
  widths: Record<string, number[]>;
}
interface Data {
  current: string;
  base: string;
  islands: Island[];
}

const ARRIVAL_KEY = 'island-arrival';
const KEY_OFF = 'island-trip';
/** The room going to the island's poster. */
const TURN_MS = 450;
/** The film coming in over the poster as it starts. */
const XFADE_MS = 250;
/** The loading pill shows once the film has kept the poster waiting this long past the turn. */
const PILL_MS = 250;
/** From the click: not playing by then, the room opens plainly. */
const START_MS = 4000;
/** His photograph moving from the film's crop to the window's (a window that is not the film's shape). */
const ZOOM_MS = 420;
/** A link too slow for the window's film: after this long of its download, a wait still over DOWN_WAIT ms takes a
 *  smaller one (DOWN_WAIT: what the poster may hold with its pill before the descent). */
const DOWN_AFTER = 600;
const DOWN_WAIT = 2000;
/** A pointer resting on a link this long asks for its film. */
const DWELL_MS = 90;
/** At most this long for the frame with his photograph to be presented (page.ts, presentMark, PRESENT_MS). */
const PRESENT_MS = 1000;
const PHONE = '(max-width: 719px)';
const LAYER = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none;display:block;object-fit:cover;object-position:50% 50%;pointer-events:none';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<number> => new Promise((r) => requestAnimationFrame(r));
const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const slashed = (p: string): string => p.replace(/\/?$/, '/');
const store = {
  get: (k: string): string | null => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null): void => {
    try {
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      /* no storage: this page only */
    }
  },
};

/** The height to ask for among `sizes` (device px), as the islands page asks for its poster (fallback.ts,
 *  posterHeight; islands.astro): the smallest that fills the window's height at min(dpr, 2) for a 2:1 picture fitted
 *  by its height up to 2:1 and by its width beyond. */
function heightFor(sizes: readonly number[], aspect: number): number {
  const need = Math.max(innerHeight, innerWidth / aspect) * Math.min(devicePixelRatio || 1, 2);
  return sizes.find((h) => h >= need * 0.92) ?? sizes[sizes.length - 1];
}

/** A decoded image's mean colour, as the engine takes its photograph's tone (fallback.ts, toneOf). */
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

/** When the frame now being changed has been presented, as a Date time (page.ts, presentMark: Element Timing on a
 *  1 px image put in the layout in this task; else three animation frames and 100 ms); null after PRESENT_MS. */
function presented(): Promise<number | null> {
  const timed = typeof PerformanceObserver !== 'undefined' && (PerformanceObserver.supportedEntryTypes ?? []).includes('element');
  const mark = new Image(1, 1);
  mark.alt = '';
  mark.setAttribute('aria-hidden', 'true');
  mark.setAttribute('elementtiming', 'island-trip');
  mark.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none';
  mark.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  let observer: PerformanceObserver | null = null;
  const seen = timed
    ? new Promise<number>((done) => {
        observer = new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & { element?: Element | null; renderTime?: number; loadTime?: number })[]) {
            if (e.element === mark) done(e.renderTime || e.loadTime || performance.now());
          }
        });
        observer.observe({ type: 'element', buffered: true });
      })
    : Promise.all([frame().then(frame).then(frame), sleep(100)]).then(() => performance.now());
  document.body.appendChild(mark);
  return Promise.race([seen, sleep(PRESENT_MS).then(() => null)]).then((at) => {
    (observer as PerformanceObserver | null)?.disconnect();
    mark.remove();
    return at === null ? null : Date.now() - (performance.now() - at);
  });
}

export function startTrips(): void {
  const el = document.querySelector('[data-trips]');
  if (!el) return;
  let data: Data;
  try {
    data = JSON.parse(el.textContent || '') as Data;
  } catch {
    return;
  }
  // Jack's switch: ?trip=0 the old instant links, for the visit; ?trip=1 the trip again
  const said = new URLSearchParams(location.search).get('trip');
  if (said === '0') store.set(KEY_OFF, '0');
  else if (said === '1') store.set(KEY_OFF, null);
  const off = store.get(KEY_OFF) === '0';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia(PHONE);
  const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const byPath = new Map(data.islands.map((i) => [slashed(i.href), i]));
  const url = (i: Island, file: string): string => `${data.base}/_islands/${i.id}/fallback/${file}${i.v ? `?v=${i.v}` : ''}`;

  /** The film this window takes for island `i` (the phone's on a phone), and its files. */
  const filmOf = (i: Island): { f: Film; film: string; k: number; at: (k: number) => string; still: string; jpg: string } | null => {
    const f = phone.matches ? i.tall : i.wide;
    if (!f || !f.file) return null;
    const file = f.file;
    const at = (k: number): string => url(i, f.sizes?.length ? file.replace('{h}', String(f.sizes[k])) : file);
    const k = f.sizes?.length ? f.sizes.indexOf(heightFor(f.sizes, f.aspect)) : 0;
    const sh = f.still.sizes?.length ? heightFor(f.still.sizes, f.aspect) : 0;
    return { f, film: at(k), k, at, still: url(i, f.still.avif.replace('{h}', String(sh))), jpg: url(i, f.still.jpg) };
  };
  /** His photograph's address: the least rendition that covers the window (fallback.ts, photo; engine.ts, loadShot). */
  const photoSrc = (i: Island, f: Film): string | null => {
    if (!f.photo) return null;
    const size = f.size ?? [3, 2];
    const need = innerWidth * Math.min(devicePixelRatio || 1, 2) * Math.max(1, size[0] / size[1] / (innerWidth / innerHeight));
    const widths = [...(i.widths[f.photo] ?? [480, 960, 1440, 2200, 3200])].sort((a, b) => a - b);
    const w = widths.find((x) => x >= need) ?? widths[widths.length - 1];
    return `${data.base}/photos/${f.photo}/${w}.webp`;
  };
  const islandOf = (a: HTMLAnchorElement): Island | null => {
    try {
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.hash) return null;
      const i = byPath.get(slashed(u.pathname));
      return i && i.id !== data.current ? i : null;
    } catch {
      return null;
    }
  };
  const ok = (): boolean => !off && !reduced.matches && !saveData;

  // ---- asked for ahead: the film on intent, the stills at idle
  interface Warm {
    film: string;
    /** when its download was asked for (performance time) */
    asked: number;
    v: HTMLVideoElement;
    photo: Promise<HTMLImageElement | null> | null;
    photoSrc: string | null;
  }
  const warm = new Map<string, Warm>();
  const images = new Map<string, Promise<HTMLImageElement | null>>();
  /** An image asked for and decoded (null if it fails); one request a source. */
  const image = (src: string, priority: 'high' | 'low' | 'auto' = 'auto'): Promise<HTMLImageElement | null> => {
    let p = images.get(src);
    if (!p) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = priority;
      img.src = src;
      p = img.decode().then(
        () => img,
        () => null,
      );
      images.set(src, p);
      void p.then((r) => {
        if (!r) images.delete(src);
      });
    }
    return p;
  };
  const ask = (i: Island): Warm | null => {
    const m = filmOf(i);
    if (!m) return null;
    let w = warm.get(i.id);
    if (w && w.film === m.film) return w;
    // one film asked for at a time: a hand moving on lets the last one go, unless it is all there
    for (const [id, o] of warm) {
      if (id === i.id) continue;
      const done = o.v.buffered.length > 0 && o.v.duration > 0 && o.v.buffered.end(o.v.buffered.length - 1) >= o.v.duration - 0.05;
      if (!done) {
        o.v.removeAttribute('src');
        o.v.load();
        warm.delete(id);
      }
    }
    const v = document.createElement('video');
    v.muted = v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.disablePictureInPicture = true;
    v.preload = 'auto';
    v.src = m.film;
    v.load();
    const ps = photoSrc(i, m.f);
    w = { film: m.film, asked: performance.now(), v, photo: null, photoSrc: ps };
    warm.set(i.id, w);
    void image(m.still, 'high');
    return w;
  };
  const photoOf = (w: Warm): Promise<HTMLImageElement | null> | null => (w.photoSrc ? (w.photo ??= image(w.photoSrc)) : null);

  // ---- the trip
  const state = {
    trip: null as null | {
      id: string;
      href: string;
      film: string;
      click: number;
      turned?: number;
      ready?: number;
      xfade?: number;
      first?: number;
      /** the height the film was changed to on a slow link */
      down?: number;
      ended?: number;
      photo?: number;
      left?: number;
      how?: 'film' | 'plain' | 'cancelled';
      why?: string;
      waits: number;
      pill?: number;
    },
  };
  let layer: HTMLElement | null = null;
  let cancel: (() => void) | null = null;

  const go = async (i: Island, href: string): Promise<void> => {
    const m = filmOf(i);
    const w = m ? ask(i) : null;
    if (!m || !w) {
      location.assign(href);
      return;
    }
    const f = m.f;
    const t0 = performance.now();
    const trip: NonNullable<typeof state.trip> = { id: i.id, href, film: m.film, click: 0, waits: 0 };
    state.trip = trip;
    const since = (): number => Math.round(performance.now() - t0);
    let cancelled = false;

    // the layer: the sketch (blurred), the still, the film, the pill
    const root = document.createElement('div');
    root.className = 'trip';
    root.setAttribute('aria-hidden', 'true');
    root.style.opacity = '0';
    if (f.tiny) {
      const sk = document.createElement('div');
      sk.className = 'trip__sketch';
      sk.style.backgroundImage = `url(${f.tiny})`;
      root.appendChild(sk);
    }
    const still = document.createElement('img');
    still.alt = '';
    still.style.cssText = `${LAYER};opacity:0`;
    root.appendChild(still);
    const v = w.v;
    v.style.cssText = `${LAYER};opacity:0`;
    root.appendChild(v);
    const pill = document.createElement('p');
    pill.className = 'trip__pill';
    pill.textContent = WAKING;
    root.appendChild(pill);
    document.body.appendChild(root);
    layer = root;
    const fade = (e: HTMLElement, ms: number, to: number): void => {
      e.style.transition = `opacity ${ms}ms ease-in-out`;
      e.style.opacity = String(to);
    };
    // the still: at once if it is there (the islands page's poster, cached), else fading in over the sketch
    void image(m.still, 'high')
      .then((img) => img ?? image(m.jpg, 'high'))
      .then((img) => {
        if (!img || cancelled) return;
        still.src = img.src;
        if (performance.now() - t0 < 60) still.style.opacity = '1';
        else fade(still, 200, 1);
      });
    const photo = photoOf(w);
    void root.offsetWidth;
    fade(root, TURN_MS, 1);
    const turned = sleep(TURN_MS).then(() => (trip.turned = since()));

    cancel = () => {
      cancelled = true;
      trip.how = 'cancelled';
      v.pause();
      fade(root, 250, 0);
      setTimeout(() => {
        root.remove();
        if (layer === root) layer = null;
      }, 300);
      state.trip = trip;
      cancel = null;
    };
    const plain = (why: string): void => {
      if (cancelled) return;
      trip.how = 'plain';
      trip.why = why;
      trip.left = since();
      cancel = null;
      location.assign(href);
    };

    // playable: the download suspended with enough there (readyState 4 and the network idle: the browser has stopped
    // fetching because it holds enough, as on a fast link or from the cache), all of it there, or its buffered end
    // growing fast enough over the last second that the rest comes before the film reaches it. Chrome's readyState 4
    // alone is not trusted: at 20 Mb/s it said so 0.75 s after the click on Holy Cities' 15 MB film, which then
    // stalled five times and ran 7.1 s for its 4 (tools/page-checks/trip.mjs, October 13).
    let k = m.k;
    let down = false;
    const playable = (): Promise<boolean> =>
      new Promise((done) => {
        const seen: [number, number][] = [];
        const check = (): boolean => {
          if (v.error) return done(false), true;
          const D = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : f.s;
          const b = v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
          const now = performance.now();
          seen.push([now, b]);
          while (seen.length > 2 && now - seen[1][0] >= 1000) seen.shift();
          const [t1, b1] = seen[0];
          const rate = now - t1 >= 300 ? (b - b1) / ((now - t1) / 1000) : 0;
          const held = v.readyState >= 4 && v.networkState === v.NETWORK_IDLE;
          const all = v.readyState >= 3 && b >= D - 0.05;
          const coming = v.readyState >= 3 && rate > 0 && (D - b) / rate < (D - v.currentTime) * 0.85;
          if (held || all || coming) return done(true), true;
          // A link too slow for this film (DOWN_AFTER ms into its download, a wait still over DOWN_WAIT ms): the
          // tallest smaller one that would start within it, from the link's rate so far (its bytes a second, from the
          // film's seconds a second and its bytes), or the smallest
          const by = f.bytes;
          if (!down && by && k > 0 && now - w.asked >= DOWN_AFTER && b > 0) {
            const bps = (b / ((now - w.asked) / 1000)) * (by[k] / D);
            const wait = (j: number, got: number): number => ((by[j] - got) / bps - D * 0.85) * 1000;
            if (wait(k, (b / D) * by[k]) > DOWN_WAIT) {
              let j = k - 1;
              while (j > 0 && wait(j, 0) > DOWN_WAIT) j--;
              down = true;
              k = j;
              trip.down = f.sizes?.[j];
              trip.film = m.at(j);
              v.src = m.at(j);
              v.load();
              w.film = m.at(j);
              w.asked = performance.now();
              seen.length = 0;
            }
          }
          return false;
        };
        if (check()) return;
        const id = setInterval(() => {
          if (cancelled || check()) clearInterval(id);
        }, 50);
        v.addEventListener('error', () => (clearInterval(id), done(false)), { once: true });
      });
    const ready = playable().then((r) => ((trip.ready = since()), r));
    // the pill, once the film keeps the poster waiting
    void turned.then(async () => {
      await sleep(PILL_MS);
      if (!cancelled && trip.xfade === undefined && trip.how === undefined) {
        trip.pill = since();
        pill.classList.add('is-on');
      }
    });
    const can = await Promise.race([Promise.all([ready, turned]).then(([r]) => r), sleep(START_MS).then(() => null)]);
    if (cancelled) return;
    if (can !== true) return plain(can === null ? 'not playable in time' : 'the film failed');

    // the film's first frame, held, comes in over the poster (they differ by 3 to 8 levels: the sea and the sky have
    // moved on since the poster), and then it plays: the window turns to the island, then the descent goes
    pill.classList.remove('is-on');
    if (v.currentTime !== 0) v.currentTime = 0;
    if (v.readyState < 2 || v.seeking) await Promise.race([new Promise((r) => v.addEventListener('seeked', r, { once: true })), new Promise((r) => v.addEventListener('loadeddata', r, { once: true })), sleep(300)]);
    if (cancelled) return;
    trip.xfade = since();
    fade(v, XFADE_MS, 1);
    await sleep(XFADE_MS);
    if (cancelled) return;
    const first = new Promise<boolean>((done) => {
      const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback;
      v.addEventListener(
        'playing',
        () => {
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
    const left = Math.max(400, START_MS - (performance.now() - t0));
    if (!(await Promise.race([started, sleep(left).then(() => false)]))) return plain('did not start');
    if (cancelled) return;
    trip.first = since();
    v.addEventListener('waiting', () => trip.waits++);
    const D = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : f.s;
    await new Promise<void>((done) => {
      if (v.ended) return done();
      v.addEventListener('ended', () => done(), { once: true });
      setTimeout(done, D * 1000 + 4000); // a stalled film: on, as it stands
    });
    if (cancelled) return;
    trip.ended = since();
    trip.how = 'film';
    cancel = null; // past the film, the room opens

    // his photograph where the film's last frame shows it, then where the islands page's cut shows it
    const img = photo ? await Promise.race([photo, sleep(1500).then(() => null)]) : null;
    const path = new URL(href, location.href).pathname;
    let note: Record<string, unknown> | null = null;
    if (img && f.photo) {
      const W = innerWidth;
      const H = innerHeight;
      const pw = img.naturalWidth || f.size?.[0] || 3;
      const ph = img.naturalHeight || f.size?.[1] || 2;
      const at = f.at ?? [0.5, 0.5];
      // the film's frame (aspect x 1) covering the window, centred; the photograph covering the film's frame at `at`
      const S = Math.max(W / f.aspect, H);
      const fx = (W - f.aspect * S) / 2;
      const fy = (H - S) / 2;
      const s1 = Math.max((f.aspect * S) / pw, S / ph);
      const from = { x: fx + (f.aspect * S - pw * s1) * at[0], y: fy + (S - ph * s1) * at[1], w: pw * s1, h: ph * s1 };
      const s2 = Math.max(W / pw, H / ph);
      const to = { x: (W - pw * s2) * at[0], y: (H - ph * s2) * at[1], w: pw * s2, h: ph * s2 };
      const shot = img;
      shot.style.cssText = `position:absolute;left:${from.x}px;top:${from.y}px;width:${from.w}px;height:${from.h}px;max-width:none;max-height:none;display:block;pointer-events:none`;
      root.appendChild(shot);
      v.style.visibility = 'hidden';
      trip.photo = since();
      if (Math.abs(from.w - to.w) > 1 || Math.abs(from.h - to.h) > 1 || Math.abs(from.x - to.x) > 1 || Math.abs(from.y - to.y) > 1) {
        const z0 = performance.now();
        for (;;) {
          const now = await frame();
          const k = Math.min(1, (now - z0) / ZOOM_MS);
          const e = ease(k);
          const lerp = (a: number, b: number): number => a + (b - a) * e;
          shot.style.left = `${lerp(from.x, to.x)}px`;
          shot.style.top = `${lerp(from.y, to.y)}px`;
          shot.style.width = `${lerp(from.w, to.w)}px`;
          shot.style.height = `${lerp(from.h, to.h)}px`;
          if (k >= 1) break;
        }
      }
      const tone = toneOf(shot);
      note = { path, photo: f.photo, src: new URL(shot.src).pathname, position: at, ...(tone ? { tone } : {}) };
    } else if (f.colour) {
      const c = document.createElement('div');
      c.style.cssText = `position:absolute;inset:0;background:${f.colour}`;
      root.appendChild(c);
      note = { path, colour: f.colour };
    }
    // as page.ts: the frame with the picture presented first, so the navigation holds it; the room's hold counts from it
    const at = note ? await presented() : null;
    try {
      if (note) store.set(ARRIVAL_KEY, JSON.stringify({ ...note, t: Math.min(Date.now(), at ?? Date.now()) }));
    } catch {
      /* the room opens plainly */
    }
    trip.how = 'film';
    trip.left = since();
    location.assign(href);
  };

  // ---- the links
  if (ok()) {
    let dwell = 0;
    const linkOf = (e: Event): HTMLAnchorElement | null => (e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null);
    document.addEventListener(
      'pointerover',
      (e) => {
        const a = linkOf(e);
        const i = a && islandOf(a);
        clearTimeout(dwell);
        if (i) dwell = window.setTimeout(() => ask(i), DWELL_MS);
      },
      { passive: true },
    );
    for (const type of ['pointerdown', 'focusin'] as const) {
      document.addEventListener(
        type,
        (e) => {
          const a = linkOf(e);
          const i = a && islandOf(a);
          if (i) ask(i);
        },
        { passive: true },
      );
    }
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = linkOf(e);
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const i = islandOf(a);
      if (!i || !filmOf(i)) return; // the plain link
      e.preventDefault();
      if (layer && state.trip && state.trip.how !== 'cancelled') return; // one trip at a time
      void go(i, a.href);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && cancel) cancel();
    });
    // the stills at idle, for this window: the islands page's posters (or the phone's stills)
    const idle = (window as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const stills = (): void => {
      for (const i of data.islands) {
        if (i.id === data.current) continue;
        const m = filmOf(i);
        if (m) void image(m.still, 'low');
      }
    };
    addEventListener(
      'load',
      () => {
        setTimeout(() => (idle ? idle(stills, { timeout: 4000 }) : stills()), 1500);
      },
      { once: true },
    );
  }
  // back to this page from the room the trip went to (the back/forward cache): the room as it was
  addEventListener('pageshow', (e) => {
    if (!e.persisted || !layer) return;
    layer.remove();
    layer = null;
    cancel = null;
    state.trip = null;
  });

  (window as unknown as { __trip: unknown }).__trip = {
    state: () => ({ on: ok(), off, phone: phone.matches, current: data.current, trip: state.trip ? { ...state.trip } : null, warm: [...warm.keys()] }),
    /** what this window would play for island `id` */
    film: (id: string) => {
      const i = data.islands.find((x) => x.id === id);
      const m = i && filmOf(i);
      return m ? { film: m.film, still: m.still, photo: photoSrc(i, m.f) } : null;
    },
  };
}
