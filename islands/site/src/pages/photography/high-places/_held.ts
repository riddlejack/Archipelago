// One held title at a time, for the whole room.
//
// A title the visitor flings past stays for the rest of its time (each module's own hold, counted from when it
// could first be read): on its scene while its place there is in the window, then at the top of the column on a
// card. Every such title in the room (the lake's two, _lake.ts; Meteora's, lab/_high-places-haze.ts; the rock's,
// _meteora.ts; the afternoon's, _night.ts; the dusk's and the climb's, lab/_high-places-climb.ts) has a place here,
// and asks here for the card, so that:
//   - there is one card at most. Asking makes the title that has it let go at once (its own fade), and the one
//     that asked has it when that fade has run: it comes in over IN_MS then, not simply there;
//   - a card lets go as soon as another title is up in its own place where a card stands (the top HELD_ZONE of the
//     window: a title low in the window does not send it off), and none is given while one is;
//   - the page only goes on: a title that asked while a later one was up, or had the card, has lost its turn and
//     is not held again in this pass, so no card comes up screens after its place has gone;
//   - nothing is held while the visitor is going up: turning up lets the card go, and up() tells a title that is
//     held on its own scene to end its hold too.
// A title held alone, on the way down, is held exactly as its module holds it: nothing here changes that. No layout
// is read: the scroll position, on scroll.
// Debug: ?held=off gives every title the card whenever it asks (as it was before there was one card), for comparing.

/** The part of the window a held card stands in, from its top, as a share of its height: a title up in its own
 *  place there would stand under the card. */
export const HELD_ZONE = 0.4;
/** px against the way the page was going before the visitor counts as having turned */
const TURN = 4;
/** a card that had to wait comes in over this, ms */
const IN_MS = 200;
/** a title told to let go that has not given the card up by now has lost it, ms (its fade is 400) */
const GONE_MS = 900;

export interface HeldTitle {
  /** Say whether the title is up in its own place where a card would stand: on its scene at the top of the window,
   *  or in the page with its heading in the top HELD_ZONE of the window. */
  here(on: boolean): void;
  /** Ask for the card, on every frame it is wanted. 0: not now (ask again); else the card's opacity, 1 unless it
   *  had to wait. */
  take(): number;
  /** The card is not wanted: its fade has run, or its own place is what shows. */
  drop(): void;
  /** The visitor is going up: nothing is held, on a card or on its own scene. */
  up(): boolean;
}

interface Place {
  letGo: () => void;
  here: boolean;
  /** when it was told to let go (0: it was not) */
  going: number;
  /** when it first asked for the card, since it last gave it up (0: it has not) */
  asked: number;
  /** it asked when the page had gone on to another title: not again until it has given the card up */
  spent: boolean;
  waited: boolean;
  since: number;
}

const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('held') === 'off';
/** No title is held on a card (Jack, October 5, 2026: the card covered the photograph in view; the text should stay put and scroll away with the page). ?held=on brings the cards back, for comparing. */
const NONE = typeof location === 'undefined' || new URLSearchParams(location.search).get('held') !== 'on';
const places: Place[] = [];
let owner: Place | null = null;
let goingUp = false;
let edge = 0;
let wired = false;

const dismiss = () => {
  if (!owner || owner.going) return;
  owner.going = performance.now();
  owner.letGo();
};

function wire() {
  if (wired || typeof window === 'undefined') return;
  wired = true;
  edge = window.scrollY;
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      if (goingUp) {
        if (y < edge) edge = y;
        else if (y > edge + TURN) {
          goingUp = false;
          edge = y;
        }
      } else if (y > edge) edge = y;
      else if (y < edge - TURN) {
        goingUp = true;
        edge = y;
        dismiss();
      }
    },
    { passive: true },
  );
}

/** A title's place among the room's held titles. `letGo` is called when it has the card and must give it up now:
 *  it ends its hold, goes by its own fade, and calls drop() when that has run. */
export function heldTitle(letGo: () => void): HeldTitle {
  if (NONE && !OFF) return { here() {}, take: () => 0, drop() {}, up: () => false };
  if (OFF) return { here() {}, take: () => 1, drop() {}, up: () => false };
  wire();
  const me: Place = { letGo, here: false, going: 0, asked: 0, spent: false, waited: false, since: 0 };
  places.push(me);
  return {
    here(on) {
      if (on === me.here) return;
      me.here = on;
      if (on && owner !== me) dismiss();
    },
    take() {
      const now = performance.now();
      if (owner === me) return me.waited ? Math.min(1, Math.max(0.02, (now - me.since) / IN_MS)) : 1;
      if (goingUp || me.spent) return 0;
      if (!me.asked) me.asked = now;
      // (the page has gone on: another title is up in its place, or one that asked after this has the card)
      if (places.some((p) => p !== me && p.here) || (owner && me.asked < owner.asked)) {
        me.spent = true;
        return 0;
      }
      if (owner) {
        dismiss();
        if (now - owner.going < GONE_MS) {
          me.waited = true;
          return 0;
        }
        owner.going = 0;
        owner = null;
      }
      owner = me;
      me.going = 0;
      me.since = now;
      return me.waited ? 0.02 : 1;
    },
    drop() {
      if (owner === me) owner = null;
      me.going = 0;
      me.asked = 0;
      me.spent = false;
      me.waited = false;
    },
    up: () => goingUp,
  };
}
