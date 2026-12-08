// The sound controller every page shares (the islands page and each room plug in the same way: a scene, and cues
// from the page's own input). Loaded only behind the switch (boot.ts).
//
// The rules (October 29, 2026):
// - On by default (Jack, October 30, 2026), quiet, and started as early as the browser allows (Jack, November 5:
//   "room to room, it's very inconsistent whether or not there's audio"). The context, the mix and the scene are made
//   as soon as the page is idle after loading, so its recordings are fetched and decoded before the visitor touches
//   anything. Chrome lets that context run at once when the visitor clicked on the page they came from on this site
//   (the islands page's Enter, a link in the site bar: the activation is carried over a same-origin navigation,
//   checked headless, tools/sound/default-check.mjs); any other arrival (an address typed, Safari) waits for the
//   visitor's first click, key or tap on this page, since a scroll or a hover does not count. A cue made before the
//   context runs (the click that starts it is often the touch itself: a stone in the lake) waits for it, up to a
//   second. The small speaker control shows it on; a click there turns it off for the visit (sessionStorage), and
//   nothing is made or fetched while it is off.
// - Mostly quiet: the mix's levels (mix.ts) are low by design, with a limiter at the end.
// - It fades out when the window loses focus or the tab hides, and back in when it returns.
// - Under reduced motion, no transition sounds (the scenes skip them, as the pages skip the motion); beds and the
//   visitor's own sounds stay.
// - The visitor's sounds come only from their own input (cue.ts is called from DOM listeners, never the ghost).
// - No default transition sound in a room (Jack, November 6, 2026, verbatim §10 of docs/ideation/2026-11-05-launch-
//   day-recording-and-site-review.verbatim.md: "I do not like the automatic scrolling transition noise audio that
//   plays. It's this big brush of air ... It should match the room, it shouldn't be a default"). A room's scene
//   crosses its beds as the scroll goes from one part to the next; a sound made for a transition belongs to that
//   room's own place and moment (a bell, say), and none plays for the scroll alone. (Abisko's whiteout rush, the
//   only one, is gone: scenes/abisko.ts.)
// - A room's link to another island's room (THE TRIP, islands/page/trip.ts) plays that island's Enter in the room's
//   own page: the room's sound goes at once (TRIP_OUT) and the island's comes in (trip.ts), and the room's comes back
//   if the trip is cancelled.
import { onCue, type CueDetail } from './cue';
import { createMix, LEVELS, type Mix } from './mix';

export interface SceneEnv {
  reducedMotion: boolean;
  query: URLSearchParams;
  /** a scene's choices among the candidates Jack is picking from, e.g. ?soundpick=crack:boom,aurora:fizz */
  picks: Record<string, string>;
}

export interface Scene {
  cue?(name: string, detail: CueDetail): void;
  /** page state the scene follows (the islands page: which island is awake, the descent) */
  set?(key: string, value: unknown): void;
  stop(): void;
}

export type SceneMaker = (m: Mix, env: SceneEnv) => Scene;

export interface SoundController {
  set(key: string, value: unknown): void;
  readonly on: boolean;
}

const ON_KEY = 'photo-sound-on';
const FADE = 0.35;
/** The room's sound out at a trip's click (s): at once, under 150 ms (Jack, November 6: "it should switch over"). At
 *  0.12, from the trip's layer, its master came to zero 122 to 173 ms after the click on a review build with the Mac
 *  loaded (the trip's own work at the click, the observer and the audio thread's lag on top); at 0.1 from the click
 *  itself (below), 96 to 157 ms: 0.08, still a fade, no click. trip.ts TRIP.out is the same. */
const TRIP_OUT = 0.08;

function picksOf(q: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (q.get('soundpick') ?? '').split(',')) {
    const [k, v] = part.split(':');
    if (k && v) out[k] = v;
  }
  return out;
}

export function startSound(page: string, make: SceneMaker): SoundController {
  const q = new URLSearchParams(location.search);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const env: SceneEnv = { reducedMotion, query: q, picks: picksOf(q) };
  let wanted = true;
  try { wanted = sessionStorage.getItem(ON_KEY) !== '0'; } catch {}

  let ctx: AudioContext | null = null;
  let mix: Mix | null = null;
  let scene: Scene | null = null;
  const pending = new Map<string, unknown>();
  let focused = document.hasFocus() && document.visibilityState === 'visible';
  // a trip under way (the room's sound out, the island's in: trip.ts)
  let tripping = false;
  let trip: import('./trip').TripSound | null = null;

  const level = () => (wanted && focused && !tripping ? LEVELS.master : 0);
  const ramp = (seconds = FADE) => {
    if (!ctx || !mix) return;
    const t = ctx.currentTime;
    mix.master.gain.cancelScheduledValues(t);
    mix.master.gain.setValueAtTime(mix.master.gain.value, t);
    mix.master.gain.linearRampToValueAtTime(level(), t + seconds);
  };

  /** Make the context, the mix and the scene (once), and start or resume it. Inside a gesture it runs at once;
   *  outside one it may stay suspended until the next (unlock, below). */
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC({ latencyHint: 'playback' });
      const c = ctx;
      // running: the master comes up, at once when a touch is waiting (else the stone that started it plays under the
      // fade), and the waiting cues play
      c.addEventListener('statechange', () => { if (c.state === 'running') { clearTimeout(retry); ramp(queued.length ? 0.015 : FADE); flush(); } });
      mix = createMix(ctx, 'open', 0);
      scene = make(mix, env);
      for (const [k, v] of pending) scene.set?.(k, v);
      pending.clear();
    }
    if (ctx.state === 'suspended' && wanted && focused) wake();
    ramp();
  };

  /** Resume the context, and if it is still suspended a second later, try again, every second while the visitor wants
   *  it on, the window has its focus and no trip is under way (bead site-fqa8). A resume made outside a gesture (the
   *  focus coming back, the page made at idle) can fail or be lost: under load on November 6 the window's focus came
   *  back, the context's resume() came to nothing and it stayed suspended, the room silent, until the next click. A
   *  page the visitor has not acted on yet is left to its first click (unlock, below): the browser lets it run only
   *  then, so trying again before is no use. */
  let retry = 0;
  const wake = () => {
    clearTimeout(retry);
    if (!ctx || ctx.state !== 'suspended' || !wanted || !focused || tripping) return;
    void ctx.resume().catch(() => {});
    if (!activated()) return;
    retry = window.setTimeout(() => {
      if (!ctx || ctx.state !== 'suspended' || !wanted || !focused || tripping) return;
      retries++;
      wake();
    }, 1000);
  };
  let retries = 0;
  const activated = () => (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;

  // the browsers' rule: a context runs once the visitor has clicked, pressed a key or tapped, on this page or (Chrome)
  // on the page of this site they came from. Made or resumed inside such a gesture, it starts at once.
  const unlock = () => { if (wanted) ensure(); };
  for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, unlock, { capture: true, passive: true });
  const acted = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sound-toggle';
  button.dataset.sound = page;
  const show = () => {
    button.setAttribute('aria-pressed', String(wanted));
    button.setAttribute('aria-label', wanted ? 'Sound on' : 'Sound off');
    button.title = wanted ? 'Sound on (click to turn it off)' : 'Turn the sound on';
    button.innerHTML = icon(wanted);
  };
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    wanted = !wanted;
    try { sessionStorage.setItem(ON_KEY, wanted ? '1' : '0'); } catch {}
    show();
    trip?.level(wanted && focused ? 1 : 0);
    if (wanted) ensure();
    else if (ctx) {
      ramp();
      const c = ctx;
      setTimeout(() => { if (!wanted) void c.suspend().catch(() => {}); }, FADE * 1000 + 100);
    }
  });
  show();
  injectStyle();
  (document.querySelector('[data-sound-slot]') ?? document.body).appendChild(button);
  // A visitor who has acted already (navigator.userActivation: on this page, or carried from the last) hears it now;
  // otherwise it is made once the page is idle, so the page's own loading comes first, and runs if the browser lets it.
  if (wanted && acted) ensure();
  else if (wanted) {
    const later = () => { if (wanted) ensure(); };
    const ric = (window as Window & { requestIdleCallback?: (f: () => void, o: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(later, { timeout: 1500 });
    else setTimeout(later, 600);
  }

  // mute on blur, and on a hidden tab let the context sleep
  const refocus = () => {
    const was = focused;
    focused = document.hasFocus() && document.visibilityState === 'visible';
    if (was === focused || !ctx) return;
    trip?.level(wanted && focused ? 1 : 0);
    if (focused && wanted) { wake(); ramp(); }
    else {
      ramp();
      const c = ctx;
      setTimeout(() => { if (!focused) void c.suspend().catch(() => {}); }, FADE * 1000 + 100);
    }
  };
  addEventListener('blur', refocus);
  addEventListener('focus', refocus);
  document.addEventListener('visibilitychange', refocus);
  addEventListener('pagehide', () => { if (ctx) void ctx.suspend().catch(() => {}); });
  addEventListener('pageshow', (e) => {
    if (!(e as PageTransitionEvent).persisted) return;
    // back from the room a trip went to: this room as it was (the trip's layer is gone with it, trip.ts)
    tripOff();
    // (November 5) back from the back/forward cache: the choice may have been changed on another page meanwhile
    try { wanted = sessionStorage.getItem(ON_KEY) !== '0'; } catch {}
    show();
    focused = false;
    refocus();
  });

  // THE TRIP: its layer (div.trip) is laid on the page at the click on another island's room; it goes if the trip is
  // cancelled (Escape) or when the page comes back from the cache; otherwise the browser goes to that room
  let loading = false;
  function tripOn() {
    const id = (window as unknown as { __trip?: { state?: () => { trip?: { id?: string } | null } } }).__trip?.state?.().trip?.id;
    if (trip || loading || !wanted || !ctx || !mix || !id) return;
    if (!tripping) { tripping = true; ramp(TRIP_OUT); }
    loading = true;
    const c = ctx;
    void import('./trip').then(({ tripSound }) => {
      loading = false;
      if (!tripping) return;
      trip = tripSound(c, id, env, wanted && focused ? 1 : 0);
    }).catch(() => { loading = false; });
  }
  // The fade starts at the click itself, before the trip's own handler and the work it does at once (its layer, its
  // film asked for): waiting for the layer, the room's master came to zero up to 173 ms after the click on a loaded Mac.
  // A plain click on a link to another island's room (the rooms the trip knows, [data-trips]); the layer confirms it
  // (tripOn), and if none comes (no film for this window: the plain link) the page is leaving anyway, or, if it stays,
  // the room's sound comes back after half a second.
  let early = 0;
  const tripPaths = () => {
    try {
      const d = JSON.parse(document.querySelector('[data-trips]')?.textContent ?? '{}') as { islands?: { href: string }[] };
      return (d.islands ?? []).map((i) => new URL(i.href, location.href).pathname);
    } catch { return []; }
  };
  if (page !== 'islands') {
    addEventListener('click', (e) => {
      if (tripping || !wanted || !ctx || !mix || e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const to = new URL(a.href, location.href).pathname;
      if (to === location.pathname || !tripPaths().includes(to)) return;
      tripping = true;
      ramp(TRIP_OUT);
      clearTimeout(early);
      early = window.setTimeout(() => { if (!trip && !loading && !document.querySelector('body > div.trip')) tripOff(); }, 500);
    }, { capture: true });
  }
  function tripOff() {
    clearTimeout(early);
    if (!tripping) return;
    tripping = false;
    trip?.stop();
    trip = null;
    if (ctx?.state === 'suspended' && wanted && focused) wake();
    ramp();
  }
  if (page !== 'islands') {
    new MutationObserver((recs) => {
      for (const r of recs) {
        for (const n of r.addedNodes) if (n instanceof HTMLElement && n.classList.contains('trip')) tripOn();
        for (const n of r.removedNodes) if (n instanceof HTMLElement && n.classList.contains('trip')) tripOff();
      }
    }).observe(document.body, { childList: true });
  }

  let cues = 0;
  // cues made before the context runs, played when it does if they are under a second old (a few at most)
  const queued: { name: string; detail: CueDetail; at: number }[] = [];
  function flush() {
    const now = performance.now();
    for (const q of queued.splice(0)) if (now - q.at < 1000 && wanted && scene) { cues++; scene.cue?.(q.name, q.detail); }
  }
  onCue((name, detail) => {
    if (!wanted) return;
    if (!ctx || ctx.state !== 'running' || !scene) {
      queued.push({ name, detail, at: performance.now() });
      if (queued.length > 4) queued.shift();
      return;
    }
    cues++;
    scene.cue?.(name, detail);
  });

  const api: SoundController = {
    set(key, value) {
      if (scene) scene.set?.(key, value);
      else pending.set(key, value);
    },
    get on() { return wanted; },
  };
  (window as unknown as { __sound: unknown }).__sound = {
    state: () => ({ page, wanted, focused, ctx: ctx?.state ?? null, time: ctx?.currentTime ?? 0, cues, queued: queued.length, tripping, master: mix ? mix.master.gain.value : null, retries }),
    mix: () => mix,
  };
  return api;
}

/** A speaker; with sound on, two arcs of sound beside it. */
function icon(on: boolean): string {
  const arcs = on
    ? '<path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.4 5.6a9 9 0 0 1 0 12.8"/>'
    : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>';
  return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke-width="1.2"/>${arcs}</svg>`;
}

function injectStyle() {
  if (document.getElementById('sound-toggle-style')) return;
  const s = document.createElement('style');
  s.id = 'sound-toggle-style';
  // fixed in the window's lower right unless the page gives it a slot; white under difference, so it reads on the
  // night sky, the white lake and a photograph alike
  s.textContent = `
.sound-toggle{position:fixed;right:18px;bottom:18px;z-index:60;width:34px;height:34px;display:grid;place-items:center;
  padding:0;border:0;border-radius:50%;background:transparent;color:#fff;mix-blend-mode:difference;opacity:.55;
  cursor:pointer;transition:opacity .2s ease}
[data-sound-slot] .sound-toggle{position:static;mix-blend-mode:normal;color:inherit}
.sound-toggle:hover,.sound-toggle:focus-visible{opacity:1}
.sound-toggle[aria-pressed="true"]{opacity:.8}
.sound-toggle:focus-visible{outline:1.5px solid currentColor;outline-offset:2px}
@media print{.sound-toggle{display:none}}`;
  document.head.appendChild(s);
}
