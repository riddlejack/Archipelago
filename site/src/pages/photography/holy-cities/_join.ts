// Rome to Florence: the join (the sixth thread, October 9, 2026; Jack wanted a link between the Vatican and the Duomo, the bare gap seeming odd).
//
// ?join=haze (the default). No water. Rome's river wall ends as a built thing: a base course standing proud of the
//   wall, its weathered top catching the sky, its face in long stones, its foot undercut and in its own shade
//   (_rome-shaft-glsl.ts, the M_RIVER stone itself: the same travertine, the same light, in Rome's own canvas; Rome
//   ends on Florence's track's top). Under it, the evening's haze of his bridge photograph (EVE: that frame's own sky,
//   sampled), which is whole for a few inches under the stone and thins down the page until it is gone: what it
//   thins over is Florence's own sky, window-fixed behind it, so there is one air and no second ground. The passage
//   is an elevator's: out of Rome's overcast evening, down through its underside into the clear air over Florence
//   the morning after a night's travel. The haze is ONE element laid in the page (a div with a gradient, in the
//   head of Florence's track, over Florence's canvases and under its title): the compositor carries it; no canvas,
//   no texture, nothing drawn by script after mount, nothing on a clock.
//   The title of Florence waits until the haze has thinned off its lines (_duomo.ts asks titleFloor()); the rail's
//   inks are told the haze's luminance (registerShaftGround).
// ?join=off: the room as it was (Rome's wall cut by a line, Florence's sky under it).
// ?join=tiber: NOT BUILT in this round (see the status file): it shows the haze.
//
// Lengths: the page is not a pixel longer. The haze lies inside the head of Florence's track.

import { LINES, registerShaftGround, shaftLumAt } from './_elevator';

export type JoinMode = 'haze' | 'off';
export function joinMode(): JoinMode {
  if (typeof location === 'undefined') return 'haze';
  const q = new URLSearchParams(location.search).get('join');
  return q === 'off' ? 'off' : 'haze';
}

/** The haze, in screens of the window: whole for `whole` under the stone, gone by `reach`. */
export const HAZE = { whole: 0.07, reach: 0.6 } as const;
/** The lip (Rome's base course), metres: _rome-shaft-glsl.ts reads these. The wall is at 420 px to the metre and
 *  there are 120 px of it under the last photograph: the lip is 71 px and at most 109 (where one of the wall's bed
 *  joints would lie within `merge` over its top, its top is that joint). */
export const LIP = { height: 0.17, merge: 0.09, bevel: 0.03, under: 0.032 } as const;
/** The evening's haze (sRGB 0 to 255), down the page: under the stone it has the stone's warmth in it (the haze is
 *  lit by what it lies against); then the sky of the bridge frame; then, thinning, the cooler grey-blue that frame's
 *  sky has toward its top, so what is left of it over Florence's blue is not milk. */
const TONES: [number, [number, number, number]][] = [[0, [206, 211, 214]], [0.16, [190, 205, 218]], [0.45, [164, 190, 213]], [1, [120, 158, 196]]];

const lin8 = (v: number) => (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum8 = (c: readonly number[]) => 0.2126 * lin8(c[0]) + 0.7152 * lin8(c[1]) + 0.0722 * lin8(c[2]);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
function toneAt(k: number): [number, number, number] {
  for (let i = 1; i < TONES.length; i++) {
    if (k <= TONES[i][0]) {
      const [a, ca] = TONES[i - 1], [b, cb] = TONES[i];
      const t = clamp01((k - a) / (b - a));
      return [0, 1, 2].map((j) => ca[j] + (cb[j] - ca[j]) * t) as [number, number, number];
    }
  }
  return TONES[TONES.length - 1][1];
}
/** How much of the haze there is, k from 0 (the stone's foot) to 1 (its reach): whole, then a long soft shoulder and
 *  a longer tail (no knee to see at either end). */
function cover(k: number): number {
  const w = HAZE.whole / HAZE.reach;
  if (k <= w) return 1;
  const t = clamp01((k - w) / (1 - w));
  const s = 1 - t;
  // smootherstep's shoulder at the head, a squared tail at the foot
  return s * s * s * (s * (s * 6 - 15) + 10) * (0.35 + 0.65 * s);
}

/** The reach of the haze in px for this window. */
const reachPx = () => Math.round(HAZE.reach * window.innerHeight);

/** The lowest scroll offset at which a title pinned with its foot `titleBottom` px down the window stands on a sky the
 *  haze has all but left (a twentieth of it). 0 when there is no haze. */
export function titleFloor(titleBottom: number): number {
  if (joinMode() !== 'haze') return 0;
  let k = 1;
  while (k > 0 && cover(k - 0.01) < 0.05) k -= 0.01;
  return LINES.florenceTop() + k * reachPx() - titleBottom;
}

let mounted = false;
/** Lay the haze in the head of Florence's track. Call once, when the room's light mounts. */
export function mountJoin(room: HTMLElement): () => void {
  const track = room.querySelector<HTMLElement>('[data-hc-passage="duomo"]');
  if (mounted || !track || joinMode() !== 'haze') return () => {};
  mounted = true;
  const haze = document.createElement('div');
  haze.dataset.hcJoin = 'haze';
  const N = 48;
  const stops: string[] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, c = toneAt(k), a = cover(k);
    stops.push(`rgba(${c.map((v) => Math.round(v)).join(',')},${a.toFixed(4)}) ${(k * 100).toFixed(2)}%`);
  }
  // (from the window's left edge to its right, whatever the track's own box: the same field under the rail as under
  // the photographs' column)
  haze.style.cssText = `position:absolute;z-index:-1;top:0;height:0;pointer-events:none;background:linear-gradient(to bottom,${stops.join(',')});`;
  const place = () => {
    const r = track.getBoundingClientRect();
    // (from the device pixel's row the track's top is in: Rome's stone ends on that row and Florence's sky begins on it)
    const dp = devicePixelRatio || 1, top = r.top + window.scrollY;
    haze.style.top = `${Math.floor(top * dp) / dp - top}px`;
    haze.style.left = `${-r.left}px`;
    haze.style.width = `${document.documentElement.clientWidth}px`;
    haze.style.height = `${reachPx()}px`;
  };
  place();
  // over the track's canvases (their holder is z-index -1 in the track's own stack, hung when the scene mounts), under
  // its title and every photograph: the same level, later in the track
  track.appendChild(haze);
  const mo = new MutationObserver(() => {
    if (track.lastElementChild !== haze) track.appendChild(haze);
  });
  mo.observe(track, { childList: true });
  addEventListener('resize', place);
  // the rail's inks: what is behind the rail's lines through the haze
  let asking = false;
  const unregister = registerShaftGround({
    id: 'join-haze',
    lumAt(docY: number): number | null {
      if (asking) return null;
      const top = LINES.florenceTop(), k = (docY - top) / reachPx();
      if (k < 0 || k >= 1) return null;
      const a = cover(k);
      if (a < 0.02) return null;
      asking = true;
      const under = shaftLumAt(docY) ?? 0.03;
      asking = false;
      return a * lum8(toneAt(k)) + (1 - a) * under;
    },
  });
  return () => {
    mo.disconnect();
    removeEventListener('resize', place);
    unregister();
    haze.remove();
    mounted = false;
  };
}
