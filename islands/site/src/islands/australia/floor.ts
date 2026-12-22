// Australia's own sheds at the floor (round seven, r7-au-floor; governor.ts, THE FLOOR). Jack wants the islands to run, and move, on even the slowest computer. On a weak machine the
// governor steps to tier 3 (the floor: 0.375 of the pixels a side, 1024 shadows), takes the floor's antialias and a
// 30 Hz lock, and then turns `ctx.governor.floor` true; the engine's own sheds come first (the sea at half its steps,
// the plant kit, which the heath is, at half its budget and 0.7 of its size, the gulls stood down). Then each part of
// Australia sheds a line's worth here, undone when the floor turns false. At a quarter of a side's pixels the frame
// is no longer per-pixel work: the triangles and their vertices are what is left, so the sheds are geometry.
//
// Each shed shows what already exists (a coarser level of the same material, made at the reveal or in the worker as
// before), never a new material: nothing makes a pipeline when the floor turns (checked by flying and toggling it).
// With the governor free on a strong machine the floor never turns on, and nothing here runs.
//
//   cliff/kit.ts   the scanned rock's levels nearer: no fine level, the far level past KIT_FLOOR.far (70 m). Triangles
//                  drawn at ?tier=3&floor=on, 1920x1080 device px, without and with it (thousands; r7-au-floor, October
//                  12): the start view 3,791 to 3,562, his vantage (P1) 4,960 to 4,059, P2 3,012 to 2,497, P3 (12 m off
//                  the wall) 3,781 to 3,092, P5 3,506 to 2,898. At the floor's 720x405 the fine level's relief is under a
//                  pixel at 12 m; the far level everywhere (?kitfloor=0,0) was tried and is not used: up close its 0.2 m
//                  simplification shows as flat facets and a few holes.
//   Not shed here: the heath is the plant kit's, which the engine already sheds (kit/plants, FLOOR_KIT); the stacks'
//   kit draws nothing at the start view and his vantage (the loft alone past FAR_M), and its fine level within 40 m is
//   the cheaper of its two materials, so dropping it would trade triangles for dearer pixels; it was left alone.
//
// Lab: ?aufloor=0 leaves Australia's own sheds out (the engine's still run; ?floorshed= for those);
// ?kitfloor=<near>,<far> other distances for the cliff's; window.__aufloor(on) turns Australia's sheds alone, the
// governor's floor left as it is (for timing them against the engine's, on one page).
import type { IslandContext } from '../types';

/** Calls fn(on) whenever the island's floor turns (and once at the mount if it is on already), unless ?aufloor=0. */
export function onAustraliaFloor(ctx: IslandContext, fn: (on: boolean) => void): void {
  if (ctx.query.get('aufloor') === '0') return;
  const g = ctx.governor;
  if (!g || typeof g.onFloor !== 'function') return;
  ctx.onDispose(g.onFloor((on) => fn(on)));
  if (g.floor) fn(true);
  if (typeof window !== 'undefined' && /\/lab\//.test(window.location?.pathname ?? '')) {
    const w = window as unknown as { __aufloor?: (on: boolean) => void };
    const prev = w.__aufloor;
    const mine = (on: boolean): void => {
      prev?.(on);
      fn(on);
    };
    w.__aufloor = mine;
    ctx.onDispose(() => {
      if (w.__aufloor === mine) delete w.__aufloor;
    });
  }
}
