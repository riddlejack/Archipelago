// The page's chrome (round eight; Jack's review of October 13, 2026, docs/ideation/2026-10-13-islands-review-8.verbatim.md):
// the words readable over whatever the island shows behind them, and the keys on screen.
//
// THE WORDS. He could not make out the island names over some views, which left a visitor lost. Until now the page chose one pair of inks per island from the sky
// behind the words at the mount (frame.ts, inkTheWords: dark ink on a light sky), so a visitor who looked down read
// dark words on sage, rock or crowd. Three treatments, each with the page's light inks always (his rule from the Australia room: white words stay white, and no box behind a title, JACKS-BAR.md):
//   halo    each word carries a soft dark glow of its own, nothing else
//   shade   the window's top darkens softly toward its edge, as a graduated filter does a sky (and the lower left
//           corner under the keys), with a lighter glow on the words
//   bar     the row of names on a frosted band across the top; the room's words under it with the glow
// `?chrome=halo|shade|bar|ink` chooses (`ink`: the page as it was); a plain address gets DEFAULT, the shade, the
// page thread's pick (round eight, October 13), kept by Jack in review 9 (October 15). The look is all in
// islands.astro under html[data-chrome]; the inline script there sets the attribute before the first paint.
//
// THE KEYS. "a little WASD thing in the bottom left corner, plus maybe even a Shift and Spacebar or something, so
// that it's clear that someone should move around." Key caps at the lower left, each lit while its key is held;
// once the visitor has flown for a while (LEARNED_MS of keys held, in all) they step back for the rest of the visit
// (sessionStorage, so the next island does not teach them again). Shown with any treatment, never over a picture
// (the fallback's still or film does not fly) and not on a touch screen (islands.astro).

/** The treatments, and the one a plain address gets. */
export const CHROMES = ['halo', 'shade', 'bar'] as const;
export type Chrome = (typeof CHROMES)[number] | 'ink';
export const DEFAULT: Chrome = 'shade';

/** The loading state over the poster (Jack, 15:30: so no one takes the coarse first picture for the finished site, perhaps repositioned), `?loading=`: `center` a pill in the window's middle with a
 *  moving rule, `veil` the poster dimmed under a larger line, `corner` the line at the lower left (as it was). The
 *  first is the default: Jack kept every default the review picker showed (review 9, October 15, 2026), and the picker is gone; the others stay behind the switch. */
export const LOADINGS = ['center', 'veil', 'corner'] as const;
/** Enter (Jack worried visitors would miss the upper-left control and never reach the rooms), `?enter=`: `foot` a filled button at the window's foot, `solid` filled where it
 *  was, `pill` the outline as it was. The first is the default (kept in review 9). A computer's window only; a phone
 *  keeps its strip. */
export const ENTERS = ['foot', 'solid', 'pill'] as const;
/** The page's layout (round two; Jack's review of October 23, 2026, docs/ideation/2026-10-23-site-review-1.verbatim.md: too crowded), `?landing=`. Both calm ones drop the row of six names, the standing line (it goes to the
 *  rooms), the room's dates and the colophon's link (it goes into each island's How this was made panel), set his
 *  name smaller, and give Enter back its round pill; they differ in where the room's words and How this was made sit:
 *    caption  the room's name, its glance line and the two doors (Enter, How this was made) together at the foot
 *    header   the room's name and glance line under his name; How this was made at the top right, where the row was
 *    r1       the page as round one left it (October 23, main f8ccff9b to e92f7312)
 *  The first is the default. The look is in islands.astro under html[data-calm] and html[data-landing]; the inline
 *  script there sets both before the first paint. */
export const LANDINGS = ['caption', 'header', 'r1'] as const;

export function chromeOf(q: URLSearchParams): Chrome {
  const c = q.get('chrome');
  return c === 'ink' || (CHROMES as readonly string[]).includes(c ?? '') ? (c as Chrome) : DEFAULT;
}

/** Keys held this long in all (ms), and the caps step back for the visit. */
const LEARNED_MS = 2500;
const LEARNED_KEY = 'islands-keys-learned';

/** The caps answer the keys the camera flies by (camera.ts, KEYS): W A S D, Space up, Shift down. */
export function wireKeys(root: HTMLElement): void {
  const caps = [...document.querySelectorAll<HTMLElement>('[data-key]')];
  if (!caps.length) return;
  const capFor = (code: string): HTMLElement | undefined => caps.find((c) => c.dataset.key!.split(' ').includes(code));
  let learned = false;
  try {
    learned = sessionStorage.getItem(LEARNED_KEY) === '1';
  } catch {
    /* no storage: they teach again on each visit */
  }
  if (learned) root.dataset.keysLearned = '';
  const held = new Map<string, number>();
  let total = 0;
  const release = (code: string, now: number): void => {
    const t = held.get(code);
    if (t === undefined) return;
    held.delete(code);
    capFor(code)?.removeAttribute('data-down');
    total += now - t;
    if (!learned && total >= LEARNED_MS) {
      learned = true;
      root.dataset.keysLearned = '';
      try {
        sessionStorage.setItem(LEARNED_KEY, '1');
      } catch {
        /* as above */
      }
    }
  };
  const typing = (t: EventTarget | null): boolean => {
    const el = t as HTMLElement | null;
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  };
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || typing(e.target)) return;
    const cap = capFor(e.code);
    if (!cap || held.has(e.code)) return;
    held.set(e.code, e.timeStamp);
    cap.dataset.down = '';
  });
  window.addEventListener('keyup', (e) => release(e.code, e.timeStamp));
  window.addEventListener('blur', () => {
    const now = performance.now();
    for (const code of [...held.keys()]) release(code, now);
  });
}
