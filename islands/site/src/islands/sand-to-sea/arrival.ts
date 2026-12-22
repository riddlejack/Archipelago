// Sand to sea island: the door (the manual in types.ts, DESCENT). Enter on the islands page, and the Enter key on the
// lab page, play the engine's descent with this island's `def.descent`: the camera comes down from wherever the orbit
// stands to the hill above the lighthouse where Jack stood on 6 April 2025, looking at the lighthouse all the way,
// while the day goes to that evening (the sun down its track, a dusk sky over a sea out to the horizon, the lamp lit
// with its turning beams, the light trails running on the hairpins), and as the camera comes to rest on his lens his
// photograph dissolves in over the live island, lamp on lamp (the engine's dissolve: types.ts, THE DISSOLVE), and the
// room opens on it as on every other island (Room.astro's arrival, his photograph). The approved seam (October 7): "the
// camera descends to the hill above the lighthouse, day goes to the night of 6 April, the beam turns, the photograph
// is there". Until December 7 the night's dark closed over the window as the camera came to rest, the lamp's flare the
// last light, the window the cover colour at progress 1 and the room clearing it to his photograph (the director, Oct
// 8: never a held 3D match beside his photograph). Jack, December 7, after the photography film's opening: "nothing
// interrupting the transition is much cooler... remove the dark screen and transition moment and just have it, like,
// transition naturally" (and a dark cut "cuts directly against what we were saying in the video about the agents hiding
// the transition spot"). `?dissolve=off` (or `?arrival=cover`, or the room's kept `?arrival=old`): the dark, as before.
//
//   descent-path.ts   the camera: the flight about his vantage, the line it comes in on, the last pose
//   descent-seam.ts   the light and the cover, as functions of one progress (MARKS), and the cover colour
//
// Switches: `?descent=literal` (the engine's) plays the same flight and light with no dark and no cover, and holds the
// 3D world at his vantage, for comparison. The old lab switch stays: `?arrive=1` plays the same code on its own clock
// 1.5 s after the island is up and the lab page lays his photograph under the dark, lamp first (`lighten`);
// `?arriveAt=0..1` holds it. Checks: `window.__sandToSeaDescent.probe()`.
import type { IslandContext, IslandDescent } from '../types';
import { createDescentPath, OLD_ARRIVAL, PHOTO, type DescentPath } from './descent-path';
import { COVER_HEX, SECONDS, createSeam, type Seam, type SeamEnding, type SeamOptions } from './descent-seam';

/** The photograph the arrival ends on, and what was measured in it (the file as the room shows it, 3200 x 2129). */
export const ARRIVAL_PHOTO = { src: '/photos/mallorca-20250406-013/3200.webp', ...PHOTO };
/** The photograph the door dissolves into: the room's opener (Arrakis), covering the window about its middle, where the
 *  last pose puts its lamp (descent-path.ts, roomFrame). */
const DOOR_PHOTO = { id: 'mallorca-20250406-013', size: [3200, 2129] as [number, number], position: [0.5, 0.5] as [number, number] };
export { COVER_HEX, SECONDS as DESCENT_SECONDS };

export type ArrivalOptions = SeamOptions;

/** One seam and one path per mounted island, whichever of the door and the lab switch asks first. */
interface Parts {
  seam: Seam;
  path: DescentPath;
  /** the lab switch's own clock is driving the camera (the recorder rests) */
  lab: boolean;
}
const made = new WeakMap<IslandContext, Parts>();

function partsFor(o: SeamOptions): Parts {
  const have = made.get(o.ctx);
  if (have) return have;
  const { ctx } = o;
  const boxes = (ctx.def.camera?.colliders ?? [])
    .map((c) => ('box' in c ? c.box : null))
    .filter((b): b is [number, number, number, number, number, number] => b !== null);
  const parts: Parts = {
    seam: createSeam(o),
    path: createDescentPath({ ctx, vantage: o.vantage, lamp: o.lamp, seconds: SECONDS, boxes }),
    lab: false,
  };
  made.set(ctx, parts);
  // where the camera stands, and how it moves, on every frame outside a flight: the flight starts from there
  ctx.onFrame((dt) => {
    if (ctx.descent === 0 && !parts.lab) parts.path.record(dt);
  });
  (window as unknown as { __sandToSeaDescent?: unknown }).__sandToSeaDescent = {
    probe: () => ({ ...parts.path.probe(), ...parts.seam.probe() }),
    pose: (p: number) => parts.path.pose(p),
    lines: () => parts.path.lines(),
  };
  return parts;
}

/**
 * The island's `def.descent`, made before the mount; `attach` in `build` gives it the places (his vantage is known
 * only once the lighthouse stands). The engine reads `position`, `target` and `fov` when Enter is pressed: they are
 * kept to the last pose for the window as it is.
 */
export function sandToSeaDescent(q = new URLSearchParams(location.search)) {
  const literal = q.get('descent') === 'literal';
  // the end: the dissolve into his photograph (December 7), or the night's dark as before (`?dissolve=off`,
  // `?arrival=cover`; the room's kept `?arrival=old`, whose last pose is fitted to the room's column, not the window)
  const ending: SeamEnding = q.get('dissolve') === 'off' || q.get('arrival') === 'cover' || OLD_ARRIVAL ? 'dark' : 'open';
  let parts: Parts | null = null;
  const spec: IslandDescent = {
    position: [0, 0, 0],
    target: [0, 0, -1],
    fov: 30,
    roll: 0,
    seconds: SECONDS,
    colour: COVER_HEX,
    ...(ending === 'open' ? { arrival: 'dissolve' as const, photo: DOOR_PHOTO } : {}),
    cover: (p, ctx) => {
      if (!parts || made.get(ctx) !== parts) return;
      if (p <= 0) {
        parts.path.reset();
        parts.seam.apply(0);
        keepEnd();
        return;
      }
      parts.seam.apply(p, ending);
      parts.seam.placeCamera(parts.path.pose(p));
    },
    // the contract's flight through a model (ACCEPTED: until the engine flies it, `cover` places the camera with it)
    path: (p) => parts!.path.pose(p),
  };
  const keepEnd = () => {
    if (!parts) return;
    const e = parts.path.end();
    spec.position = e.position;
    spec.target = e.target;
    spec.fov = e.fov;
  };
  const attach = (o: SeamOptions) => {
    parts = partsFor(o);
    const { ctx } = o;
    const mine = parts;
    let was = 0;
    ctx.onFrame(() => {
      const p = ctx.descent;
      if (p === 0) keepEnd();
      // ?descent=literal: the engine calls no cover, so the same flight and light are driven from here, with no dark
      if (literal && !mine.lab && (p > 0 || was > 0)) {
        if (p > 0) {
          mine.seam.apply(p, 'literal');
          mine.seam.placeCamera(mine.path.pose(p));
        } else {
          mine.path.reset();
          mine.seam.apply(0);
        }
      }
      was = p;
    });
    keepEnd();
  };
  return { spec, attach };
}

// ---- the old lab switch, `?arrive=1` and `?arriveAt=`: the same seam and path on the switch's own clock

export interface ArrivalCover {
  progress: number;
  /** the photograph's own light, 0 (dark) to 1 (as he made it) */
  photo: number;
  /** nothing is drawn any more: the photograph alone */
  done: boolean;
  /** there was no move (the still tier, reduced motion): the photograph is simply shown */
  still: boolean;
}

export interface Arrival {
  readonly progress: number | null;
  /** Play it once from where the camera stands. False when the island is a still: the page shows the photograph. */
  play: () => boolean;
  /** Hold it at a progress, for looking. */
  hold: (p: number) => void;
  /** The page's part: called on every frame of the arrival with the photograph's light. */
  onCover: (fn: (c: ArrivalCover) => void) => void;
  /** For the checks. */
  probe: () => Record<string, unknown>;
}

export function createArrival(o: ArrivalOptions): Arrival {
  const { ctx } = o;
  const parts = partsFor(o);
  let progress: number | null = null;
  let held = false;
  let t0: number | null = null;
  let done = false;
  const listeners: ((c: ArrivalCover) => void)[] = [];
  const emit = (c: ArrivalCover) => { for (const fn of listeners) fn(c); };

  ctx.onFrame((_dt, t) => {
    if (progress === null || done) return;
    if (!held) {
      if (t0 === null) t0 = t;
      progress = Math.min(1, Math.max(0, (t - t0) / SECONDS));
    }
    parts.seam.apply(progress);
    parts.seam.placeCamera(parts.path.pose(progress));
    emit({ progress, photo: parts.seam.photoAt(progress), done: !held && progress >= 1, still: false });
    if (!held && progress >= 1) done = true;
  });

  const take = () => {
    if (!parts.lab) parts.path.reset();
    parts.lab = true;
    ctx.rig.locked = true;
  };

  return {
    get progress() { return progress; },
    play: () => {
      if (ctx.governor.spec.still) {
        emit({ progress: 1, photo: 1, done: true, still: true });
        return false;
      }
      take();
      held = false;
      done = false;
      t0 = null;
      progress = 0;
      return true;
    },
    hold: (p: number) => {
      take();
      held = true;
      done = false;
      progress = Math.min(1, Math.max(0, p));
      ctx.requestFrame();
    },
    onCover: (fn) => { listeners.push(fn); },
    probe: () => ({ progress, held, done, ...parts.path.probe(), ...parts.seam.probe() }),
  };
}
