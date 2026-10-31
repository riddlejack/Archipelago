// The rain in the mountains section: which photographs it rained on, the visitor's switch for the water on them, and
// the note that says why it is there (_RainNote.astro). Jack, October 3 (Message 6): a visitor could miss the note under the waterfall, so a small switch at the left, the water on at first; anyone can turn it off to see the photographs clean.
//
// WET is the include list the rain's glass is made of (_mountains.ts mounts lab/_australia-rain.ts on these
// figures) and the note's cue: the note comes into the rail, under the walk (it is rendered inside the walk's
// figure, so the rail's stage shows it with the walk, in the mountains only), when the first of them comes on screen,
// and stays for the rest of the section; above that row it is gone. Below 960 px the rail is a header at the top of
// the page with no instruments, so there the note stands in the column above the first wet row instead.
// The switch: one checkbox, on by default; the choice holds for the visit (sessionStorage, read when the rain
// mounts) and is announced as RAIN_EVENT (detail: on), which _mountains.ts passes to the rain's setEnabled.

/** The photographs it rained on (_room.ts PHOTO): mainFalls (Wentworth Falls, several frames averaged), silk (The
 *  falls in long exposure), longExposure (A long exposure, falling water), tripod (The tripod standing in the
 *  stream), zoomed (A long exposure, closer in). A photograph added later is dry. */
export const WET = ['australia-20260320-001', 'australia-20260319-002', 'australia-20260320-003', 'australia-20260319-003', 'australia-20260320-008'];

export const RAIN_EVENT = 'au-rain';
const KEY = 'au-rain';

/** the visitor's choice for this visit: true unless they turned the water off */
export function rainWanted(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function setRainWanted(on: boolean) {
  try {
    sessionStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: it holds for this page only */
  }
  document.dispatchEvent(new CustomEvent<boolean>(RAIN_EVENT, { detail: on }));
}

export function mountRainNote() {
  const note = document.querySelector<HTMLElement>('[data-au-rain-note]');
  const section = document.getElementById('mountains');
  if (!note || !section) return;
  const box = note.querySelector<HTMLInputElement>('[data-rain-box]');
  const hint = note.querySelector<HTMLElement>('[data-rain-hint]');

  // --- the switch -------------------------------------------------------------------------------------------------
  const say = () => {
    if (hint && box) hint.textContent = box.checked ? 'Untick to see the photographs dry.' : 'Tick to bring the rain back.';
  };
  if (box) {
    box.checked = rainWanted();
    say();
    box.addEventListener('change', () => {
      setRainWanted(box.checked);
      say();
    });
  }

  // --- where it stands: in the rail under the walk, or (no rail beside the photographs) above the first wet row ---
  const first = WET.map((id) => section.querySelector<HTMLElement>(`figure[data-photo="${id}"]`))
    .filter((e): e is HTMLElement => !!e)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
  // (rendered inside the walk's figure, _Profile.astro, so it goes wherever the rail puts the walk)
  const walk = document.querySelector<HTMLElement>('[data-walk]');
  const phone = window.matchMedia('(max-width: 959px)');
  const place = () => {
    if (phone.matches && first) {
      const row = first.closest<HTMLElement>('.row-wrap, .row') ?? first;
      const at = row.parentElement === section ? row : first;
      if (note.nextElementSibling !== at) at.before(note);
      note.dataset.place = 'column';
    } else if (walk) {
      if (note.parentElement !== walk) walk.appendChild(note);
      note.dataset.place = 'rail';
    }
  };
  place();
  phone.addEventListener('change', place);

  // --- when it shows in the rail: from the moment the first wet photograph is a little way onto the screen, for the
  // rest of the section (the rail's stage takes the walk, and the note with it, away outside the section)
  if (!first) return;
  new IntersectionObserver(
    (es) => {
      const e = es[es.length - 1];
      const on = e.isIntersecting || e.boundingClientRect.top < (e.rootBounds?.top ?? 0);
      if (on !== (note.dataset.shown !== undefined)) note.toggleAttribute('data-shown', on);
    },
    { rootMargin: '0px 0px -8% 0px' },
  ).observe(first);
}
