// The Australia room's mountains layer (registered on the room's layer hook, components/room/layers.ts):
// - the fog passage from the coast into the mountains (_mountains-fog.ts);
// - the section's ground: wet blue-black with a little fern green low in it, darkening down the section by the sun's
//   computed altitude through the timed photographs to night after civil dusk (below);
// - the valley in fog: the arrival scene at the head of the section, then the section's backdrop, on that ground, to
//   its foot (_mountains-valley.ts; it also takes the rail away while the scene fills the screen);
// - the walk down and the shoes in the rail (_mountains-walk.ts), and the shoes again in the room's ending, the
//   section's last screen, as the valley goes to night (_ending.ts);
// - rain on the lens (lab/_australia-rain.ts, below): the one layer over the photographs.
// Each runs on its own clock and stops while it is off screen. Everything else is behind or between the photographs.
// (The exposure band, _mountains-falls*.ts and _Exposure.astro, is paused, October 2: nothing here mounts it.)
//
// Debug: ?dusk=0.8 holds the ground at that share of the way from the section's afternoon to night (0..1);
// ?rain=heavy (and the rest of lab/_australia-rain.ts's) for the rain.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { governor } from '../../../components/room/governor';
import { mountRain } from '../../lab/_australia-rain';
import { mountFog } from './_mountains-fog';
import type { RGB } from './_mountains-cloud';
import { minutesOf, sunAlt } from './_mountains-sun';
import { mountWalk } from './_mountains-walk';
import { mountEnding } from './_ending';
import { mountValley, type Hour, type ValleyData } from './_mountains-valley';
// The records come as separate fetches after first paint.
import valleyUrl from '../../../atmosphere/records/generated/australia/valley.json?url';

interface Payload {
  sun: { mountains: { track: { local: string; altitude_deg: number }[]; events_local: Record<string, string> } };
  mountains: { hours: Record<string, number | string>[] };
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const mixRGB = (a: number[], b: number[], k: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as RGB;
// --- the ground -----------------------------------------------------------------------------------------
// Keyed by the sun's altitude (degrees): the top of the screen and the foot of it. The afternoon's colours are the
// wet rock of Untitled-8 and BlueMountainsLongExposure (its dark side, 5 16 25 to 9 29 45), lifted to a ground, and,
// low, the green of the fern frames held very dark; through sunset and civil dusk they sink to a blue-black night.
const KEYS: { alt: number; top: number[]; foot: number[] }[] = [
  { alt: 30, top: [14, 25, 35], foot: [16, 33, 27] },
  { alt: 8, top: [12, 22, 33], foot: [14, 29, 25] },
  { alt: 0, top: [10, 18, 31], foot: [11, 23, 23] },
  { alt: -6, top: [7, 12, 24], foot: [8, 15, 18] },
  { alt: -12, top: [4, 7, 15], foot: [5, 9, 11] },
];
function groundAt(alt: number): { top: RGB; foot: RGB } {
  if (alt >= KEYS[0].alt) return { top: KEYS[0].top as RGB, foot: KEYS[0].foot as RGB };
  for (let i = 1; i < KEYS.length; i++) {
    const a = KEYS[i - 1];
    const b = KEYS[i];
    if (alt >= b.alt) {
      const k = smooth((a.alt - alt) / (a.alt - b.alt));
      return { top: mixRGB(a.top, b.top, k), foot: mixRGB(a.foot, b.foot, k) };
    }
  }
  const z = KEYS[KEYS.length - 1];
  return { top: z.top as RGB, foot: z.foot as RGB };
}

/** A grey noise tile laid over the ground at a few percent: a dark gradient on an 8-bit screen bands without it. */
function grainUrl(): string {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const im = g.createImageData(128, 128);
  let s = 9781;
  for (let i = 0; i < im.data.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const v = (s >> 8) & 255;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
    im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

function mountGround(hosts: LayerHosts, data: Payload, fogDark: () => boolean) {
  const sky = hosts.sky;
  const room = hosts.room;
  if (!sky) return null;
  const el = document.createElement('div');
  el.className = 'au-mground';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'absolute', inset: '0', pointerEvents: 'none', opacity: '0', zIndex: '0' });
  const grain = document.createElement('div');
  Object.assign(grain.style, { position: 'absolute', inset: '0', backgroundImage: `url(${grainUrl()})`, backgroundSize: '128px 128px', opacity: '0.035', mixBlendMode: 'screen' });
  el.appendChild(grain);
  sky.prepend(el);
  const track = data.sun.mountains.track;
  const ev = data.sun.mountains.events_local;
  const q = new URLSearchParams(location.search).get('dusk');
  const pinned = q !== null && Number.isFinite(Number(q)) ? clamp01(Number(q)) : null;
  // anchors: document y -> local minute. The section's head is the first phone photograph at the falls (16:28);
  // Untitled-9 at 17:01 and Untitled-8 at 18:29 by their own corrected clocks; the section's foot is civil dusk, the
  // colophon nautical dusk and the end of the page astronomical dusk (all computed).
  let anchors: { y: number; min: number }[] = [];
  const docY = (sel: string, at = 0.5) => {
    const e = room.querySelector<HTMLElement>(sel);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return r.top + window.scrollY + r.height * at;
  };
  const measure = () => {
    const a: { y: number; min: number }[] = [];
    const top = docY('#mountains', 0);
    const u9 = docY('[data-visit] figure[data-photo="australia-20260319-001"]');
    const u8 = docY('[data-visit] figure[data-photo="australia-20260319-002"]');
    const foot = docY('#mountains', 1);
    const end = document.documentElement.scrollHeight;
    if (top !== null) a.push({ y: top, min: minutesOf('16:28') });
    if (u9 !== null) a.push({ y: u9, min: minutesOf('17:01') });
    if (u8 !== null) a.push({ y: u8, min: minutesOf('18:29') });
    if (foot !== null) a.push({ y: foot, min: minutesOf(ev.civil_dusk) });
    const col = docY('#colophon', 0);
    if (col !== null) a.push({ y: col + window.innerHeight * 0.5, min: minutesOf(ev.nautical_dusk) });
    a.push({ y: end, min: minutesOf(ev.astronomical_dusk ?? ev.nautical_dusk) });
    anchors = a.sort((p, q2) => p.y - q2.y);
  };
  const minuteAt = (y: number) => {
    if (!anchors.length) return minutesOf('16:28');
    if (y <= anchors[0].y) return anchors[0].min;
    for (let i = 1; i < anchors.length; i++) {
      if (y <= anchors[i].y) return anchors[i - 1].min + ((anchors[i].min - anchors[i - 1].min) * (y - anchors[i - 1].y)) / Math.max(1, anchors[i].y - anchors[i - 1].y);
    }
    return anchors[anchors.length - 1].min;
  };
  let dirty = true;
  window.addEventListener('resize', () => (dirty = true), { passive: true });
  window.addEventListener('load', () => (dirty = true));
  if ('ResizeObserver' in window) new ResizeObserver(() => (dirty = true)).observe(room);
  let alt = 30;
  let shown = 0;
  let lastCss = '';
  let last = performance.now();
  let moving = false;
  const state = { alt: 30, minute: minutesOf('16:28'), top: KEYS[0].top as RGB, foot: KEYS[0].foot as RGB, shown: 0 };
  return {
    state,
    frame(st: LayerState) {
      if (dirty) {
        measure();
        dirty = false;
      }
      const dt = Math.min(0.1, Math.max(0, (st.now - last) / 1000));
      last = st.now;
      // the minute at the middle of the screen; the ground eases toward it on its own (a second or so), so a
      // fast scroll never snaps the colour
      const min = pinned !== null ? minutesOf('16:28') + pinned * (minutesOf(ev.nautical_dusk) - minutesOf('16:28')) : minuteAt(st.scrollY + st.vh * 0.5);
      const target = sunAlt(track, min);
      const k = st.reducedMotion ? 1 : 1 - Math.exp(-dt / 0.9);
      if (Math.abs(target - alt) > 25) alt = target;
      else alt += (target - alt) * k;
      const want = fogDark() ? 1 : 0;
      shown = want; // it turns under the fog's full cover, at once
      moving = Math.abs(target - alt) > 0.02;
      const g = groundAt(alt);
      state.alt = alt;
      state.minute = min;
      state.top = g.top;
      state.foot = g.foot;
      state.shown = shown;
      const c = (v: number[], a = 1) => `rgb(${v.map((x) => x.toFixed(1)).join(' ')} / ${a})`;
      const mid = mixRGB(g.top, g.foot, 0.42);
      const css = `radial-gradient(130% 42% at 50% 112%, ${c(g.foot)} 0%, ${c(g.foot, 0.55)} 45%, ${c(mid, 0)} 100%), linear-gradient(to bottom, ${c(g.top)} 0%, ${c(mid)} 72%, ${c(mixRGB(mid, g.foot, 0.6))} 100%)`;
      if (css !== lastCss) {
        el.style.background = css;
        lastCss = css;
      }
      const o = shown.toFixed(3);
      if (el.style.opacity !== o) el.style.opacity = o;
    },
    wants: () => moving,
  };
}

// --- rain on the lens -----------------------------------------------------------------------------------
// Jack, October 2: he had to wipe the lens for nearly all of these, perhaps not the mountain view, nor the tree. Over the section from its first row of photographs to its foot, the rail's
// column included (under its texts), the drops refracting the photographs and, over the ground, the valley's
// backdrop; the first row (those two) stays dry. It waits while the valley's title scene holds (the valley's own
// state), then builds up over the first seconds. A glass element over the section's content, pointer-events none
// (the viewer is a modal dialog, never under it). Reduced motion and phones: the still scatter, over the ground only.
function mountLensRain(section: HTMLElement, valley: { state: { title: number; back: number }; canvas: HTMLCanvasElement | null }, scrollY: () => number) {
  const glass = document.createElement('div');
  glass.className = 'au-rain';
  glass.setAttribute('aria-hidden', 'true');
  Object.assign(glass.style, { position: 'absolute', top: '0', right: '0', bottom: '0', margin: '0', zIndex: '2', pointerEvents: 'none' });
  // across the rail's column where there is one (phones have none)
  const phone = matchMedia('(max-width: 959px)');
  const place = () => (glass.style.left = phone.matches ? '0' : 'calc(-1 * var(--rail))');
  place();
  phone.addEventListener('change', place);
  section.appendChild(glass);
  // the first row: PHOTO.fog (bluemountainsfog) and PHOTO.rainbow (bluemountainsfoggyrainbow), _room.ts
  const dry = ['australia-20260320-005', 'australia-20260320-006']
    .map((id) => section.querySelector<HTMLElement>(`figure[data-photo="${id}"]`))
    .filter((e): e is HTMLElement => !!e);
  const gov = governor();
  return mountRain(glass, {
    scope: section,
    skip: dry,
    from: dry[0]?.closest('.row') ?? dry[0] ?? null,
    screen: valley.canvas ? [valley.canvas] : [],
    ground: 'rgb(13, 22, 34)',
    // the title scene has gone and the backdrop begun
    gate: () => valley.state.title <= 0.002 && valley.state.back > 0.002,
    scrollY,
    tier: () => gov.tier,
  });
}

// ---------------------------------------------------------------------------------------------------------

let frames: ((st: LayerState) => void)[] = [];
let wantFns: ((st: LayerState) => boolean)[] = [];

registerRoomLayer('australia', {
  animate: true,
  wants(st) {
    return wantFns.some((f) => f(st));
  },
  mount(hosts, st) {
    const raw = document.querySelector('[data-australia-records]')?.textContent;
    if (!raw) return;
    const data = JSON.parse(raw) as Payload;
    let ground: ReturnType<typeof mountGround> = null;
    const fog = mountFog(hosts, st, () => (ground ? [...ground.state.top] as RGB : ([14, 25, 35] as RGB)));
    ground = mountGround(hosts, data, () => (fog ? fog.state.dark : st.ground.t < 0.5 && (st.sections.find((s) => s.id === 'mountains')?.top ?? 1e9) < st.scrollY + st.vh));
    if (fog) {
      frames.push(fog.frame);
      wantFns.push((s) => fog.near(s) || fog.busy());
    }
    if (ground) {
      const g = ground;
      frames.push(g.frame);
      wantFns.push(() => g.wants());
    }
    const dbg: Record<string, unknown> = { fog: fog?.state, ground: ground?.state };
    (window as unknown as { __mountains: unknown }).__mountains = dbg;
    // the walk down and the shoes, in the rail
    const walk = mountWalk(hosts.room);
    if (walk) {
      const isDark = (s: LayerState) => (fog ? fog.state.dark : s.ground.t < 0.5);
      frames.push((s) => walk.frame(s, isDark(s)));
      wantFns.push(() => walk.wants());
    }
    // the ending: the shoes on a step at night (its night is the valley's)
    mountEnding(hosts.room);
    // the valley
    const vHost = document.querySelector<HTMLElement>('[data-au-slot="valley"]');
    if (vHost) {
      fetch(valleyUrl)
        .then((r) => r.json())
        .then((vd: ValleyData) => {
          const v = mountValley(vHost, vd, {
            hours: data.mountains.hours as unknown as Hour[],
            track: data.sun.mountains.track,
            sky: hosts.sky,
            covered: () => !!fog?.state.covered,
            fogA: () => (fog ? fog.state.a : null),
            fogStill: () => !!fog?.state.still,
            // the section's clock: the ground's minute at the middle of the screen (the photographs' corrected times)
            sectionMinute: () => (ground ? ground.state.minute : null),
            rail: hosts.room.querySelector<HTMLElement>('.rail'),
          });
          if (!v) return;
          dbg.valley = v.state;
          frames.push(v.frame);
          wantFns.push(() => v.wants());
          v.frame(st);
          // the rain on the lens, on the room's own scroll offset (no read of its own per frame)
          let roomY = st.scrollY;
          frames.push((s) => (roomY = s.scrollY));
          const section = document.getElementById('mountains');
          if (section) dbg.rain = mountLensRain(section, v, () => roomY).state;
        })
        .catch((e) => console.warn('valley:', e));
    }
  },
  frame(st) {
    for (const f of frames) f(st);
  },
});
