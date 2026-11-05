// The sound controller every page shares (the islands page and each room plug in the same way: a scene, and cues
// from the page's own input). Loaded only behind the switch (boot.ts).
//
// The rules (October 29, 2026):
// - On by default (Jack, October 30, 2026), quiet, starting at the visitor's first click, key or tap on the page:
//   browsers let no page start sound before one, and a scroll does not count. Nothing is made or fetched before it.
//   The small speaker control shows it on; a click there turns it off for the visit (sessionStorage), so a room
//   reached from an island keeps the choice. Each new page starts again at its own first click, key or tap.
// - Mostly quiet: the mix's levels (mix.ts) are low by design, with a limiter at the end.
// - It fades out when the window loses focus or the tab hides, and back in when it returns.
// - Under reduced motion, no transition sounds (the scenes skip them, as the pages skip the motion); beds and the
//   visitor's own sounds stay.
// - The visitor's sounds come only from their own input (cue.ts is called from DOM listeners, never the ghost).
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

  const level = () => (wanted && focused ? LEVELS.master : 0);
  const ramp = () => {
    if (!ctx || !mix) return;
    const t = ctx.currentTime;
    mix.master.gain.cancelScheduledValues(t);
    mix.master.gain.setValueAtTime(mix.master.gain.value, t);
    mix.master.gain.linearRampToValueAtTime(level(), t + FADE);
  };

  /** Make the context, the mix and the scene (once), and start or resume it. Inside a gesture it runs at once;
   *  outside one it may stay suspended until the next (unlock, below). */
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC({ latencyHint: 'playback' });
      mix = createMix(ctx, 'open', 0);
      scene = make(mix, env);
      for (const [k, v] of pending) scene.set?.(k, v);
      pending.clear();
    }
    if (ctx.state === 'suspended' && wanted && focused) void ctx.resume().catch(() => {});
    ramp();
  };

  // the sound waits for this page's first click, key or tap (the browsers' rule); made inside it, the context starts
  // at once. A page whose visitor has already acted on it (navigator.userActivation) starts now.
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
  if (wanted && acted) ensure();

  // mute on blur, and on a hidden tab let the context sleep
  const refocus = () => {
    const was = focused;
    focused = document.hasFocus() && document.visibilityState === 'visible';
    if (was === focused || !ctx) return;
    if (focused && wanted) { void ctx.resume().catch(() => {}); ramp(); }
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
    // (November 5) back from the back/forward cache: the choice may have been changed on another page meanwhile
    try { wanted = sessionStorage.getItem(ON_KEY) !== '0'; } catch {}
    show();
    focused = false;
    refocus();
  });

  let cues = 0;
  onCue((name, detail) => {
    if (!wanted || !ctx || ctx.state !== 'running' || !scene) return;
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
    state: () => ({ page, wanted, focused, ctx: ctx?.state ?? null, time: ctx?.currentTime ?? 0, cues }),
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
