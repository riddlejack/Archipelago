// The Wyoming room's ending (October 9, 2026; the simplest honest version, rough). At the page's foot the camera tilts
// back up, on a clock, to the range: the opening move's own machinery (_wyoming-room.ts: one path, a live perspective
// draw at half pixels) run backwards on a second path that starts from the ride's lens over the page's LAST window
// and ends at his bend pose's heading, pitch and lens, from an eye standing east of the page's foot.
//
// THE NIGHT IS A GRADE, NOT A LIGHTING: the island is not relit (its sun stays at his minute, 8 August, 4:08 pm; no
// edit under site/src/islands). The live picture is multiplied by the same colour the strips' night is
// (_wyoming-room-night.ts, the last stop), by a multiply layer inside the engine's window, so the hand-over from the
// night strips to the live scene changes no tone. The shade in it is therefore the afternoon sun's, not the moon's
// (the moon of 10 August at 11 pm stood at azimuth 116.9, behind this camera: it is not in the frame, rightly).
//
// The page is not held (it is the end of the page; since wyend, October 22, 2026, it is held for the tilt's first
// 1.5 s at the ground's last window: THE HOLD, below). Scrolling back up, the live picture is laid on the page over its
// last window and goes down with it, as the page's own pictures do (r10-wypolish; it went in a 0.35 s fade on a clock,
// the photographs above the foot and the range seen through each other, which does not count as a transition); once it is out
// of the window it is put away and the strips go on being made. ?wypolish=old: the fade.
// (wyfilm2, October 16) THE TILT FROM A FILM. Where a recorded film holds the window's part of every frame
// (_wyoming-room-film.ts mountEndFilm; tools/ship/wyfilm-capture.mjs --ending), the tilt is that film on the compositor
// in the engine's window, under the same grade, glow and link copy, with the same fade in: the engine draws nothing for
// it (the strips' making is not stopped). Fetched as the page comes within five windows of its foot; until it is here,
// and where none holds the window, the live tilt as before. Reduced motion: its last frame, faded in. The way up as
// the live one's (the window laid on the page goes down with it); a tilt cut short goes on from where it stood.
// ?endfilm=0 (or ?wyfilm=0): the live tilt; ?endfilm=<film name>.
// (endings, October 21, 2026) THE FOOT IS THE GROUND'S, NOT THE PAGE'S. The room's colophon and its way on now follow
// the ground (photography/wyoming/_Colophon.astro, on the plain olive), so "the page's last window" is the ground's
// last window (api.end: the ground's height; without it, the page's as before). Coming down, the tilt starts when the
// page reaches that window (or passes it between two scroll events) and plays on its clock; going on down, the picture
// laid on the page over that window goes up with it, still playing, and is put away once it is out of the window.
// Going up from it is as before (the tilt stops where it stands and goes down with the page). ?end=old: the page ends
// at the ground's foot again (the colophon hidden), so all of this is as it was.
// Switches: ?ending=0 ?endSecs=2 ?endBack= (the eye, metres east of the foot's middle; default as far as 2 m inside the sage's east end allows, at most 45, which was the default until r9-wyroom) ?endUp=5 (metres over the ground)
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getEvening } from './_wyoming-room-night';
import type { EndFilm, FootPath } from './_wyoming-room-film';
export interface EndingApi {
  host: HTMLElement;
  /** the strips' making stopped and finished; and started again with the engine back at the strips' size */
  pause: () => Promise<void>; resume: () => Promise<void>;
  /** the move's path: the room's opening one, or the foot's */
  setPath: (foot: boolean) => void;
  setMode: (move: boolean) => Promise<void>;
  place: (v: number) => void;
  drawOnce: () => Promise<void>;
  ready: () => boolean;
  q: URLSearchParams;
  /** (wyfilm2) the foot's path for this window (the film's crops) */
  foot?: () => FootPath;
  /** (endings) the ground's foot, document px: its last window is the ending's (default: the page's height) */
  end?: () => number;
  /** (the hand-over) the ground's rows y0..y1 (document px) as the page shows them now, drawn into `into` */
  picture?: (y0: number, y1: number, into?: HTMLCanvasElement) => HTMLCanvasElement | null;
}
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const NIGHT = 'rgb(51, 68, 105)'; // the night stop's multiplier (0.2, 0.265, 0.41): ?night=full only
// (tenth builder: no night on the page) THE SUNSET GRADE: a warm multiply, the strips' sunset colour at the foot of
// the window (so the hand-over from the sunset strips changes little) and a warm sky above; a second, soft-light
// layer lowers the land under the horizon so the range and the trees go toward silhouette against the sky.
const SUNSET = 'linear-gradient(to bottom, rgb(255, 170, 110) 0%, rgb(255, 196, 132) 30%, rgb(214, 150, 104) 46%, rgb(232, 176, 120) 100%)';

export function mountEnding(api: EndingApi) {
  const { q, host } = api;
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const SECS = num('endSecs', 2), FADE = 0.35;
  const st = { phase: 'off' as 'off' | 'prep' | 'up' | 'held' | 'leaving' | 'back', v: 1, plays: 0, film: false, backs: 0 };
  if (q.get('ending') === '0') return st;
  const veil = document.createElement('div');
  const full = !!getEvening()?.full;
  veil.style.cssText = `position:absolute;inset:0;background:${full ? NIGHT : SUNSET};mix-blend-mode:multiply;display:none;pointer-events:none;z-index:2`;
  host.appendChild(veil);
  // the sunset's sky: a warm glow screened over the sky, strongest above the range and gone at the horizon (the range
  // and the land keep the multiply alone, so they stand darker against it)
  const glow = document.createElement('div');
  glow.style.cssText = `position:absolute;inset:0;background:linear-gradient(to bottom, rgba(255, 150, 92, 0.3) 0%, rgba(255, 158, 96, 0.46) 33%, rgba(255, 150, 90, 0.16) 41%, rgba(255, 150, 90, 0) 48%);mix-blend-mode:screen;display:none;pointer-events:none;z-index:2`;
  if (!full) host.appendChild(glow);
  // the link to the next room: the page's own (in its foot slot) is under the engine's window, so a copy stands in it
  // (the old ending's link, ?end=old only: hidden otherwise, and then no copy)
  const linkEl = document.querySelector<HTMLElement>('.wy-next');
  const link = linkEl && linkEl.getClientRects().length ? linkEl : null;
  let copy: HTMLElement | null = null;
  if (link) { copy = link.cloneNode(true) as HTMLElement; copy.style.cssText = `left:${Math.round(link.getBoundingClientRect().left)}px;z-index:3;display:none`; host.appendChild(copy); }
  const root = document.documentElement;
  /** the ground's foot and its last window's top, document px */
  const footEnd = (): number => api.end?.() ?? root.scrollHeight;
  const lastTop = (): number => footEnd() - root.clientHeight;
  // (wyfilm2) the film, asked for as the page nears its foot
  let film: EndFilm | null = null, asked = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const askFilm = (): void => {
    if (asked || !api.foot || q.get('endfilm') === '0' || q.get('wyfilm') === '0') return;
    if (window.scrollY < footEnd() - 6 * root.clientHeight) return;
    asked = true;
    void import('./_wyoming-room-film')
      .then((m) => m.mountEndFilm(host, { W: window.innerWidth, H: window.innerHeight, dpr: Math.min(window.devicePixelRatio || 1, 2) }, api.foot!(), q, { page: api.picture ? (above, into) => !!api.picture!(lastTop() - above, lastTop() + root.clientHeight, into) : undefined }))
      // (checks: __wyEndFilmDone once the answer is in, the film fetched and decoded or none; until then __wyEndFilm is unset)
      .then((f) => { film = f; (window as any).__wyEndFilm = f; (window as any).__wyEndFilmDone = true; })
      .catch((e) => { (window as any).__wyEndFilmDone = true; console.warn('the ending film:', e); });
  };
  const atFoot = (): boolean => Math.abs(window.scrollY - lastTop()) <= 2;
  /** below the ground's last window (into the colophon) */
  const pastFoot = (): boolean => window.scrollY > lastTop() + 2;
  /** whether any of the ground's last window is in the window */
  const footSeen = (): boolean => window.scrollY > lastTop() - root.clientHeight + 1 && window.scrollY < footEnd() - 1;
  /** the page at the ground's last window, or carried across it since the last scroll */
  let lastY = window.scrollY;
  const reached = (): boolean => { const y = window.scrollY, t = lastTop(), was = lastY; lastY = y; return atFoot() || (was - t) * (y - t) < 0; };
  const OLD = q.get('wypolish') === 'old';
  // (wyend, October 22, 2026) THE HOLD. Coming down, the page is held where it meets the ground's last window for the
  // tilt's first HOLD ms (1.5 s of its 2.2: three quarters of the way to the range), then let go by the clock alone;
  // the tilt finishes on its clock wherever the page goes (its picture laid on the page goes with it) and ends on its
  // finished frame. Going on down into the colophon the picture is kept, finished, so the way back up meets it as it
  // was left; it is put away only once the page has gone up off it (above the ground's last window), and the next
  // arrival from above plays it again on its clock, not held (the hold is the visit's first arrival's only). Coming up from below onto a ground whose ending has not played
  // (an address into the colophon), its finished frame is laid there at once, no tilt. Held as the room holds its
  // first screen (_wyoming-room.ts, the hold; photography/wyoming/_page.ts, holdArrival): a wheel, a touch or a key
  // that would scroll is cancelled, and a scroll that gets through is put back; and the page's own overflow is hidden
  // for the hold, so a fling or a trackpad's glide already under way (whose wheel events can no longer be cancelled)
  // stops where it is instead of fighting the put-back (headless, a fling's wheel events once held were none of them
  // cancelable: put back, the page stood up to 135 px off for a frame each; with the overflow hidden, never). The page
  // is held where the scroll met the window, not taken back to it (a jump of up to a frame's travel). Reduced motion:
  // no hold, the finished frame (the still). ?wyholdov=0: the overflow left alone (the put-back only).
  // ?wyhold=0: no hold, and the ending as before (it stopped where it stood on the way up, played on and was put
  // away on the way down); ?wyhold=<ms>: another hold.
  const HOLD = num('wyhold', 1500);
  const NEW = HOLD > 0 && !OLD;
  const HOLD_OV = q.get('wyholdov') !== '0';
  let holding = false, holdY = 0, holdTimer = 0, holdCap = 0, prevOverflow = '', prevGutter = '';
  const hs = { engaged: 0, started: 0, released: 0, y: 0, count: 0 };
  const HOLD_KEYS = new Set(['ArrowDown', 'PageDown', 'End', 'ArrowUp', 'PageUp', 'Home', 'Space']);
  const stopWheel = (e: WheelEvent): void => { if (!e.ctrlKey && e.cancelable) e.preventDefault(); };
  const stopTouch = (e: TouchEvent): void => { if (e.cancelable) e.preventDefault(); };
  const stopKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || !HOLD_KEYS.has(e.code)) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
  };
  const stay = (): void => { if (holding && Math.abs(window.scrollY - holdY) > 0.5) window.scrollTo(0, holdY); };
  const holdOff = (): void => {
    if (!holding) return;
    holding = false;
    window.clearTimeout(holdTimer); window.clearTimeout(holdCap);
    window.removeEventListener('wheel', stopWheel);
    window.removeEventListener('touchmove', stopTouch);
    window.removeEventListener('keydown', stopKey);
    window.removeEventListener('scroll', stay);
    if (HOLD_OV) {
      const s = root.style;
      s.overflow = prevOverflow;
      if (prevGutter) s.setProperty('scrollbar-gutter', prevGutter); else s.removeProperty('scrollbar-gutter');
    }
    delete root.dataset.wyHold;
    hs.released = performance.now();
    lastY = window.scrollY;
  };
  const holdOn = (): void => {
    if (holding) return;
    holding = true; holdY = window.scrollY;
    Object.assign(hs, { engaged: performance.now(), started: 0, released: 0, y: holdY, count: hs.count + 1 });
    window.addEventListener('wheel', stopWheel, { passive: false });
    window.addEventListener('touchmove', stopTouch, { passive: false });
    window.addEventListener('keydown', stopKey);
    window.addEventListener('scroll', stay, { passive: true });
    if (HOLD_OV) {
      const s = root.style;
      prevOverflow = s.overflow; prevGutter = s.getPropertyValue('scrollbar-gutter');
      // (a scrollbar that takes room keeps its gutter, so nothing moves sideways while the overflow is hidden)
      if (window.innerWidth > root.clientWidth) s.setProperty('scrollbar-gutter', 'stable');
      s.overflow = 'hidden';
    }
    root.dataset.wyHold = 'on';
    // a tilt slow to start (the live one's preparing) holds no longer than this
    holdCap = window.setTimeout(holdOff, HOLD + 1500);
  };
  /** the tilt started at t (performance.now()): the hold ends HOLD ms on */
  const holdFrom = (t: number): void => {
    if (!holding) return;
    hs.started = t;
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(holdOff, Math.max(0, t + HOLD - performance.now()));
  };
  let run = 0;
  /** put away: hidden, the grade and the link's copy off, the room's path and the strips' making back */
  const away = async (id: number): Promise<void> => {
    host.style.visibility = 'hidden'; host.style.opacity = '0';
    anchor(false);
    veil.style.display = 'none'; glow.style.display = 'none';
    if (copy) copy.style.display = 'none';
    if (st.film) { film?.off(); st.film = false; if (id === run) st.phase = 'off'; root.dataset.wyEnding = ''; return; }
    api.setPath(false);
    await api.resume();
    if (id === run) st.phase = 'off';
    root.dataset.wyEnding = '';
  };
  /** the old way up (?wypolish=old), and the way out of a play he scrolled away from before it showed: a fade */
  const leaveFade = async (): Promise<void> => {
    if (st.phase !== 'up' && st.phase !== 'held') return;
    const id = ++run;
    st.phase = 'leaving';
    const a = performance.now();
    await new Promise<void>((res) => { const f = (): void => { const u = Math.min(1, (performance.now() - a) / (FADE * 1000)); host.style.opacity = String(1 - u); if (u < 1) requestAnimationFrame(f); else res(); }; f(); });
    await away(id);
  };
  // (r10-wypolish) THE WAY UP. For the ending the engine's window is laid on the page over the page's last window
  // (absolute in its parent's box, the browser window's size), not fixed to the browser's window: at the foot that is
  // the same place, and scrolling up the browser moves it with the page, on the compositor from the first frame, so it
  // goes down and out at the bottom as the page above the foot comes in at the top, one edge between them and nothing
  // seen through anything. Put away (and fixed again) once it is out of the window; back at the foot, a tilt that
  // was cut short goes on from where it stood.
  let anchored = false;
  const anchor = (on: boolean): void => {
    if (on === anchored && !on) return;
    anchored = on;
    const s = host.style;
    if (!on) { for (const k of ['position', 'inset', 'top', 'left', 'width', 'height', 'transform']) s.removeProperty(k); return; }
    const pr = (host.parentElement ?? root).getBoundingClientRect();
    const top = lastTop() - window.scrollY - pr.top; // the ground's last window, in the parent's box
    // (the engine's own canvas is fixed in it: a transform makes the window the box it is fixed to, and clipped by)
    s.position = 'absolute'; s.inset = 'auto'; s.transform = 'translateZ(0)';
    s.left = `${-pr.left}px`; s.top = `${top}px`; s.width = `${root.clientWidth}px`; s.height = `${root.clientHeight}px`;
  };
  window.addEventListener('resize', () => { if (anchored) anchor(true); });
  const leave = async (): Promise<void> => {
    if (OLD || !anchored) return leaveFade();
    // (endings) on down into the colophon: the picture goes up with the page and plays on; away once out of the window
    if (pastFoot()) { if (!footSeen()) void away(++run); return; }
    if (st.phase !== 'up' && st.phase !== 'held') return;
    ++run; // (the tilt stops where it stands)
    if (st.film) film?.pause();
    st.phase = 'leaving';
    host.style.opacity = ''; // whole: a fade-in cut short was over the strips the live picture then matched (v near 1)
    slide();
  };
  /** on each scroll while it goes with the page */
  const slide = (hit = atFoot()): void => {
    if (st.phase !== 'leaving' || !anchored) return;
    if (hit) { if (st.film) { filmOn(); return; } if (st.v > 0.0005) tilt(false); else st.phase = 'held'; return; }
    if (footSeen()) return; // some of it still in the window
    void away(++run);
  };
  /** the u (s from the tilt's start) at which the tilt stands at v */
  const uOf = (v: number): number => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (1 - ease(m) > v) lo = m; else hi = m; } return FADE * 0.5 + lo * SECS; };
  /** the tilt up on its clock, from its start (with the window's fade in) or from where st.v stands */
  const tilt = (fadeIn: boolean): void => {
    const id = ++run;
    st.phase = 'up';
    const t0 = performance.now() - (fadeIn ? 0 : uOf(st.v) * 1000);
    let last = 0;
    const f = (now: number): void => {
      if (id !== run || st.phase !== 'up') return;
      const u = (performance.now() - t0) / 1000;
      if (fadeIn) host.style.opacity = String(Math.min(1, u / FADE));
      if (now - last > 12) { // a clean 60 on a fast display, as the opening move
        last = now;
        st.v = 1 - ease(Math.min(1, Math.max(0, (u - FADE * 0.5) / SECS)));
        api.place(st.v);
        void api.drawOnce();
      }
      if (u >= SECS + FADE) { st.phase = 'held'; host.style.opacity = ''; return; }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };
  /** (wyfilm2) the film's tilt (from its start, or on from where it was stopped), as tilt() runs the live one */
  const filmOn = (): void => {
    const id = ++run;
    st.phase = 'up';
    const go = (film as EndFilm).resume();
    void go.then(() => { if (id === run && st.phase === 'up') { st.phase = 'held'; st.v = 0; } });
  };
  // (wyfilm-max, October 29) THE TILT BACK. Jack: going back up over the recorded camera move did not reverse it; the frame was left sitting still beneath the photographs. Going up off the ground's last
  // window, the page is held there (as on the way down) while the tilt runs back on its clock to the strips' own view
  // (the reversed film, Film.back; else the live tilt backwards, from where it stands), then the picture is put away
  // over strips that show the same and the page is let go. Reduced motion, ?endturn=0, or ?wyhold=0: as before (the
  // picture goes down with the page).
  const TURN = q.get('endturn') !== '0' && !reduced;
  let turning = false;
  // (site-d9i, November 6, 2026; TASTE) A FLING UP SKIPS THE TURN BACK. Going up off the ground's last window the turn
  // back holds the page while it plays (2.2 s on its clock), and a fling's momentum is stopped dead under it: two
  // up-flings from the colophon stood at the window's top for 1.5 to 2.5 s (the proxy, laptop). Jack: "You're stuck,
  // held captive on the cover photo for a good solid second or two, even longer, 5 seconds plus"
  // (2026-10-09-wyoming-room-review:67). So a scroll leaving the window upward faster than FLING px/s (a fling's;
  // a wheel's notch or a slow drag is under 1,500) is not held: the finished picture goes down with the page and is
  // put away once out of the window, as the way up was before the turn back (wyfilm-max); a slower scroll still gets
  // the turn. The speed is the scroll's over its last events (at most 120 ms back). ?endfling=hold: the turn on every
  // way up, as before; ?endfling=<px/s>: another threshold.
  const FLING = q.get('endfling') === 'hold' ? Infinity : num('endfling', 2000);
  let upY = window.scrollY, upT = performance.now(), upV = 0;
  const upSpeed = (): number => {
    const t = performance.now(), y = window.scrollY, dt = t - upT;
    if (dt > 120) upV = 0;
    else if (dt > 0) upV = Math.max(upV * 0.5, ((upY - y) / dt) * 1000);
    upY = y; upT = t;
    return upV;
  };
  const fstat = { flings: 0, turns: 0, lastV: 0 };
  const tiltBack = (id: number): Promise<void> => new Promise((res) => {
    const u0 = uOf(st.v), t0 = performance.now();
    let last = 0;
    const f = (now: number): void => {
      if (id !== run) return res();
      const u = u0 - (performance.now() - t0) / 1000;
      if (now - last > 12) {
        last = now;
        st.v = 1 - ease(Math.min(1, Math.max(0, (u - FADE * 0.5) / SECS)));
        api.place(st.v);
        void api.drawOnce();
      }
      if (u <= FADE * 0.5) { st.v = 1; res(); return; }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const turnBack = async (): Promise<void> => {
    if (turning) return;
    turning = true;
    const id = ++run;
    holdOn();
    holdY = lastTop();
    window.scrollTo(0, holdY);
    st.phase = 'back';
    if (st.film && film?.canBack()) await film.back(pageInk);
    else if (!st.film) await tiltBack(id);
    st.backs++;
    if (id === run) await away(++run);
    holdOff();
    turning = false;
  };
  /** (the hand-over) the rail's ink by whose picture is under it, while the ending is up (put away: '') */
  const pageInk = (page: boolean): void => { if (root.dataset.wyEnding) root.dataset.wyEnding = page ? 'page' : 'on'; };
  /** (wyend) `cut`: its last frame at once (reduced motion, or laid as the page comes up onto it); `held`: the hold is on */
  const playFilm = async (cut = reduced, held = false): Promise<void> => {
    const f = film as EndFilm;
    const id = ++run;
    st.phase = 'up'; st.plays++; st.film = true; st.v = 1;
    // (sundown, November 6) a film recorded at the sundown carries its own grade and glow (wyfilm-capture.mjs --sunset)
    veil.style.display = f.graded ? 'none' : 'block'; glow.style.display = f.graded ? 'none' : 'block';
    if (copy) copy.style.display = '';
    if (!OLD) anchor(true);
    root.dataset.wyEnding = 'on';
    host.style.visibility = ''; host.style.opacity = '';
    // the fade in on the compositor (the live tilt's FADE: its first FADE / 2 the film's lead, its first frame held)
    const fade = host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE * 1000, easing: 'linear' });
    if (cut) f.cut();
    if (held) holdFrom(performance.now());
    // (the hand-over) while the page's own picture lies over the film, the rail's ink is the page's ('page': not the
    // ending's for _page.ts footInk), and the ending's from when it is half gone
    const run2 = cut ? Promise.resolve() : f.play(pageInk);
    void fade.finished.catch(() => undefined);
    await run2;
    if (id === run && st.phase === 'up') { st.phase = 'held'; st.v = 0; }
  };
  /** (wyend) how: 'tilt' (coming down: held, unless reduced motion, which has the finished frame) or 'cut' (the
   *  finished frame at once: the page come up onto a ground whose ending has not played) */
  const play = async (how: 'tilt' | 'cut' = 'tilt'): Promise<void> => {
    if (st.phase !== 'off' || !api.ready()) return;
    const cut = NEW && (how === 'cut' || reduced);
    const held = NEW && !cut && hs.count === 0;
    if (held) holdOn();
    if (film?.ready()) return playFilm(cut || reduced, held);
    const id = ++run;
    st.phase = 'prep';
    st.plays++;
    await api.pause();
    api.setPath(true);
    await api.setMode(true);
    api.place(cut ? 0 : 1);
    await api.drawOnce();
    // (endings) given up only if the ground's last window has left the window meanwhile (it is laid on the page)
    if (!(OLD ? atFoot() : footSeen()) || id !== run) {
      if (NEW) { holdOff(); if (id === run) void away(++run); return; }
      st.phase = 'held'; host.style.opacity = '0'; return void leaveFade();
    }
    veil.style.display = 'block'; glow.style.display = 'block';
    if (copy) copy.style.display = '';
    if (!OLD) anchor(true);
    host.style.visibility = ''; host.style.opacity = '0';
    root.dataset.wyEnding = 'on';
    if (cut) {
      st.v = 0; st.phase = 'held'; host.style.opacity = '';
      void host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE * 1000, easing: 'linear' }).finished.catch(() => undefined);
      return;
    }
    st.v = 1;
    tilt(true);
    if (held) holdFrom(performance.now());
  };
  window.addEventListener('scroll', () => {
    askFilm();
    const speedUp = upSpeed();
    if (NEW) {
      if (holding) return; // (held: the page is put back where it was; nothing moves)
      const y = window.scrollY, was = lastY, hit = reached();
      if (st.phase === 'off') {
        if (!footSeen()) return;
        // coming down onto the ground's last window (or carried past it by at most a quarter window since the last
        // scroll: a fling's frame), held; a jump further on into the colophon, or the page come up from under it, the
        // finished frame at once
        if (hit && y >= was && y - lastTop() <= 0.25 * root.clientHeight) void play('tilt');
        else if (y > lastTop() + 2) void play('cut');
        return;
      }
      // going up off the ground's last window: the tilt back (above)
      // (a film whose reversed file is not here yet: the picture goes down with the page, as before)
      if (TURN && (st.phase === 'held' || st.phase === 'up') && (!st.film || film?.canBack()) && y < lastTop() - 2 && was >= lastTop() - 2) {
        fstat.lastV = Math.round(speedUp);
        if (speedUp <= FLING) { fstat.turns++; void turnBack(); return; }
        fstat.flings++; // (site-d9i) a fling: no hold, the picture goes down with the page (below)
      }
      if (st.phase === 'prep' || st.phase === 'back' || footSeen() || pastFoot()) return; // laid on the page: it goes with it, and plays on
      void away(++run); // the page has gone up off it
      return;
    }
    const hit = reached();
    if (st.phase === 'off' && hit && footSeen()) void play();
    else if ((st.phase === 'up' || st.phase === 'held') && !atFoot()) void leave();
    else if (st.phase === 'leaving') slide(hit);
  }, { passive: true });
  askFilm();
  Object.assign(st, { film: false, filmInfo: () => film?.info() ?? null, footTop: lastTop, play, leave, hold: hs, holding: () => holding, fling: fstat, at: async (v: number) => { st.v = v; api.place(v); await api.drawOnce(); } });
  return st;
}
