// The way up to where he stood (November 6; Jack, November 5: "I do like the idea of actually having the spot
// accessible that I took the picture, if not even having myself taking it"; "having the exact spot where people
// actually take pictures here"). The lookout (lookout.ts) sits up on the clifftop 44 m behind his start view, and
// nothing told a visitor it was there. Lookout cut only.
//
// WHAT A VISITOR MEETS
//   the label   while the lookout is in view (and not hidden behind the cliff), a small chip in the site's type over
//               the spot, "Where I stood", on a short stem down to it (the key caps' white and ink: lab/islands.astro,
//               .keys kbd). A press on it, or a click on the decks near the spot (the bay at the foot of the steps,
//               the first of the boardwalk and the steps) or on him, starts the visit.
//   hovering    the decks near the spot or him: the boards round his feet warm, as if a little sun had come out on
//               them (one extra draw of the deck's own mesh, additive, only while hovered), and the pointer is a hand.
//   the offer   (?visit=offer, the default) the spot is behind the start view, so a visitor who never turns round
//               never sees the label: a few seconds after the island is theirs, the same words wait at the lower
//               right, over the islands strip, "Where I stood ->", until the first visit (or the label is on screen).
//
// THE VISIT. Every move is the rig's own flight (camera.ts beginFlight, fly, endFlight), as the descent's is:
//   1. from wherever the eye is to a stop over the steps three metres behind him and to his right, a little over
//      his eye, looking where he looks (the rig's own path: over the brink in an arc where it would meet the cliff),
//      in the descent's 3.5 s; the eye is the visitor's again if they take it (press, wheel, a fly key) on the way;
//   2. a short hold: him at the rail with his camera up, his view beyond;
//   3. a step to his eye (a flight through a path of this file's: up and forward over his right shoulder, round to a
//      hand's breadth in front of his lens, where all of him is behind the picture, and back into it, so nothing of him
//      is ever in the frame close up), landing on the cut's own
//      last frame: his photograph's crop for this window, his lens's distortion and its roll, the horizon dipped for
//      his height (engine.ts horizonDip, from the rig's frameRamp), exactly as the descent lands for the cut;
//   4. his photograph over the window (the cut's own rendition and crop), held a moment, then dissolved into the live
//      island: the stacks stay where they are, the sea starts to move. The proof that this is the spot;
//   5. the same step flown back, so the lens eases out and he comes back into the frame from the side, and the eye is
//      the visitor's at the stop, free to look round from the rail.
//   From step 2 to 5 (about six seconds) the rig is locked, as under the descent; a press, the wheel or a fly key
//   hurries it to its end (three times as fast, the photograph out at once). Escape (from the visit or from the stop)
//   flies back to where the visitor was when they clicked; R is the page's, back to the start view (page.ts home),
//   and ends any of it; Enter's descent and the About panel's match start from the camera as it is (camera.ts,
//   settleFlight) and end it. Reduced motion and the still tier: the same stops, cut to instead of flown.
//
// WHO IS THERE. The photographer session stands a figure of him with his camera at this vantage, his lens on the
// door's eye (touches/photographer.ts, not on this branch when this was written). The stop is behind and beside him and
// the step passes over his shoulder, never through him, so nothing here hides or moves him; behind him, he does not
// glance round (photographer.ts GLANCE_BEHIND). Nothing else in the scene changes.
//
// THE START VIEW is unchanged: the label stands over the spot, which is behind the camera at his start view, and the
// offer comes in OFFER_DELAY after the rig is let go (the intro's hand-over), so the film's last frame is the island's.
//
// COST. Nothing drawn until hovered (the warm boards, one draw of the deck's triangles, visible only then). A frame:
// one projection and a march of the line of sight over heightAt for the label (only while the spot is in front of
// the camera and within LABEL_FAR), and, while the pointer moves, one ray against the decks' outlines (no raycast of
// the mesh). The photograph is fetched at the click.
//
// SHARED (November 6, later): the visit itself is touches/visit.ts, the same on every island; this file gives it what
// is Australia's (his feet on the deck under the door's eye, the stop over the steps, the decks a click counts on and
// the deck's warm boards), and its frames are the same as before at every step of the visit (the where-i-stood
// thread's evidence, visit/NOTES.md: the camera's matrices equal at every 0.1 s step).
//
// Lab: ?visit=offer (the default) | label (the label and hover, no offer) | hover (nothing until the pointer is over
// the decks near the spot or him: then the warm boards and the label) | off. ?visitstop=<back>,<left>,<up>[,<dip>,
// <turn>] moves the stop (metres from his eye along his line of sight, to his left, up; degrees down and left). window.__visit: state(), start(), back(),
// at() (the stop, his eye, his feet), hit(x, y) (what a click there would do).
import { Vector3 } from 'three/webgpu';
import type { IslandContext } from '../types';
import { addVisit, type VisitSite } from '../touches/visit';
import { VANTAGE } from './arrival';
import walkFile from './lookout-walk.json';

type V2 = [number, number];
type V3 = [number, number, number];

/** The stop: metres from his eye back along his line of sight, to his left (negative: his right), and up; over the
 *  steps' edge, behind his right shoulder. From there he stands at the left third with his camera up (clear of the
 *  page's words at the top left), the stacks over his right shoulder and the cliff beyond (stills in the build's
 *  evidence folder, stops*.jpg: nearer, he filled the frame; to his left, the steps' handrail did). */
const STOP: V3 = [2.9, -0.7, 0.55];
/** The stop looks where his photograph's frame looks, STOP_DIP degrees lower and STOP_TURN to the left, so he is in
 *  the frame with his view. */
const STOP_DIP = 3;
const STOP_TURN = 8;
/** A click counts on the decks within this many metres of his feet; on him within this radius, m. */
const HOT_R = 7;
const HIM_R = 0.5;
/** The warm boards' radius about his feet, m. */
const WARM_R = 2.4;

interface DeckRec {
  name: string;
  kind: 'bay' | 'walk' | 'steps';
  pts: V2[];
  y: number[];
  le: V2[];
  re: V2[];
}
const walk = walkFile as unknown as { decks: DeckRec[]; levels: Record<string, number> };

/** Whether (x, z) lies in a polygon (even-odd). */
function inside(poly: V2[], x: number, z: number): boolean {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) on = !on;
  }
  return on;
}

export function buildVisit(ctx: IslandContext): void {
  if (!ctx.world.getObjectByName('lookout deck') || !ctx.def.descent) return;
  // his feet on the deck under the door's eye (the lookout's first bay), his head a little over his eye
  const eye = new Vector3(...VANTAGE);
  const deckY = walk.levels.bay1 ?? eye.y - 1.32;
  const feet = new Vector3(eye.x, deckY, eye.z);
  // the decks near the spot a click counts on (the bay at the steps' foot, the first of the boardwalk, the steps)
  const near = walk.decks
    .filter((d) => d.le.length > 1)
    .map((d) => ({ name: d.name, poly: [...d.le, ...[...d.re].reverse()] as V2[], y: d.y.reduce((a, b) => Math.min(a, b), Infinity) }));
  const site: VisitSite = {
    stop: STOP,
    dip: STOP_DIP,
    turn: STOP_TURN,
    // the stop as given, over the steps' edge
    over: 0,
    him: () => ({ feet, top: eye.y + 0.35, axis: feet, r: HIM_R, shown: true }),
    // the decks: the ray at each deck's level, inside its outline, within HOT_R of his feet
    hot: (o, d, at, clear) => {
      for (const k of near) {
        const s = (k.y - o.y) / d.y;
        if (s <= 0) continue;
        const x = o.x + d.x * s;
        const z = o.z + d.z * s;
        if (Math.hypot(x - at.x, z - at.z) > HOT_R) continue;
        if (!inside(k.poly, x, z)) continue;
        if (clear(s)) return true;
      }
      return false;
    },
    // the boards round his feet warm: the deck's own mesh drawn again
    warm: { mesh: 'lookout deck', r: WARM_R },
  };
  addVisit(ctx, site);
}
