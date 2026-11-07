// The review switchboard's hooks for the site's own code (November 7, 2026, bead site-7mu0; the panel is board.ts,
// the registry registry/README.md). Both do nothing where the panel isn't built (lib/devtools.ts REVIEW_BOARD off: every PUBLISH=1 build).
//
//   onReviewSwitch(name, apply)  a switch this page can change in place: the panel puts the new value in the address
//                                (replaceState) and calls apply(value), value null for the bare address. apply returns
//                                false when it cannot (a part the load never built), and the panel reloads instead.
//   carryOnReload(fn)            what a reload into the same view must keep besides the eye and the scroll: fn returns
//                                address parameters (Hallstatt's replayed morning: its minute), set on the reload's
//                                address only.
import { REVIEW_BOARD } from '../lib/devtools';

export type LiveApply = (value: string | null) => boolean | void;
export type Carry = () => Record<string, string>;

export interface ReviewHooks {
  live: Record<string, LiveApply>;
  carry: Carry[];
}

/** The page's hooks, on window so the panel (a separate chunk, loaded later) and the islands share one set. */
export function reviewHooks(): ReviewHooks {
  const w = window as unknown as { __reviewHooks?: ReviewHooks };
  return (w.__reviewHooks ??= { live: {}, carry: [] });
}

export function onReviewSwitch(name: string, apply: LiveApply): void {
  if (!REVIEW_BOARD || typeof window === 'undefined') return;
  reviewHooks().live[name.toLowerCase()] = apply;
}

export function carryOnReload(fn: Carry): () => void {
  if (!REVIEW_BOARD || typeof window === 'undefined') return () => undefined;
  const hooks = reviewHooks();
  hooks.carry.push(fn);
  return () => {
    const i = hooks.carry.indexOf(fn);
    if (i >= 0) hooks.carry.splice(i, 1);
  };
}
