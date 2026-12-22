// The islands page's About panel (October 21, 2026; ABOUT-PROPOSAL.md: "the strongest About is not a page of text.
// It is a button that flies the camera to your spot and lays your photograph over the live render"). The panels are
// in the page's HTML (AboutPanels.astro); this opens them and runs the match. page.ts wires it (wireAbout) and asks
// `open` before its own keys and its door.
//
// OPEN. The room's "How this was made" (islands.astro, .room__head, beside Enter) opens its island's panel over the
// island, which keeps turning: the page's words go down (200 ms) and the panel comes up in their place; the void is
// made inert, so nothing under it takes a click or the focus; the focus goes into the panel, and back to the control
// when it closes. Close or Escape closes it. A picture in the panel (or the word
// "Enlarge" under it) opens larger over the panel, at most its own size; a click anywhere or Escape puts it back. The words' band is not measured again
// (frame.ts frames the island once, at the mount) and the island's pointer orbit is untouched outside the column.
//
// THE MATCH. "Show the match" plays the island's descent path to his vantage (the engine's handle.match: the same
// flight as Enter, with no cover, no layer and no cut, the lens and the dip eased in as on a cut) after the panel has
// gone (nothing written over the flight), holds the camera there, and lays his photograph over the live canvas at
// half strength, in the crop the cut lays it; the slider beside the button sets its strength from 0 (the island) to
// 1 (the photograph). A second press ("Back to the island") flies back by the same path and the panel comes up again
// once the camera is at rest; Escape and Close fly back and close. Where an island's descent ends on a colour (no
// cut), the photograph is laid only where the island's last pose is fitted to it (LAY); elsewhere the button reads
// "Fly to where I stood" and no photograph is laid. Reduced motion: the engine cuts to the end pose and back.
// Where a picture stands in for the island (a phone, fallback.ts), the panel opens with its words and no button.
//
// Switches: ?match=0 hides the button (the panel alone), ?matchlay=0|1 overrides LAY.
// Checks: window.__about { state(), open(id), match(), back(), close(), blend(x) }.
import type { ArrivalPhoto, IslandHandle } from '../types';
import { MATCH_BACK, MATCH_FLY, MATCH_SHOW } from './about-words';
import type { IslandId } from './words';

/** Islands whose descent ends on a colour but whose last pose is fitted to the room's photograph covering the window
 *  about its middle, so that photograph can be laid over the render (the engine's `lay`). Sand to sea: its last pose
 *  puts the lamp where his photograph covering the window puts it, with his lens (sand-to-sea/descent-path.ts,
 *  roomFrame and aimAt). */
const LAY: Partial<Record<IslandId, boolean>> = { 'sand-to-sea': true };
/** The words' fade and the panel's, ms (the stylesheet's transitions read the same). */
const FADE_MS = 200;

export interface AboutHooks {
  /** The island whose picture is up now and whose words show (and not entering), or null. */
  current: () => IslandId | null;
  /** The mounted island's handle, or null where a picture stands in for it. */
  handle: () => IslandHandle | null;
  /** The island is the match's from the press: the intro flight, if it still holds it, gives way (page.ts; intro.ts,
   *  giveWay). November 3: a match flown under the film kept the film's lock as the one to give back, so the island
   *  came back from it deaf to the hand (STATE-AUDIT-2026-11-03.md's code-only suspect, seen headless that day). */
  take: () => void;
}

export interface About {
  /** the panel is open (in any state of the match) */
  readonly open: boolean;
  /** Close at once, no flight: the island is going (page.ts, before it is disposed). */
  dismiss: () => void;
}

type State = 'closed' | 'open' | 'flying' | 'held' | 'back' | 'closing';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function wireAbout(hooks: AboutHooks): About {
  const root = document.documentElement;
  const layer = document.querySelector<HTMLElement>('[data-about-layer]');
  const voidEl = document.querySelector<HTMLElement>('[data-void]');
  const controls = [...document.querySelectorAll<HTMLButtonElement>('[data-about-open]')];
  const q = new URLSearchParams(location.search);
  const noMatch = q.get('match') === '0';
  const layAsked = q.get('matchlay');
  let state: State = 'closed';
  let id: IslandId | null = null;
  let panel: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  /** the island the panel was opened on (a switch or a dispose while open closes it) */
  let on: IslandHandle | null = null;
  let voidTimer: ReturnType<typeof setTimeout> | null = null;

  // ---- the viewer: a picture of the panel larger, over it
  const viewer = layer?.querySelector<HTMLElement>('[data-about-viewer]') ?? null;
  const viewerImg = viewer?.querySelector<HTMLImageElement>('[data-about-viewer-img]') ?? null;
  const viewerCaption = viewer?.querySelector<HTMLElement>('[data-about-viewer-caption]') ?? null;
  /** the picture's own button, for the focus to go back to */
  let zoomedFrom: HTMLElement | null = null;
  const zoomed = (): boolean => !!viewer && !viewer.hidden;
  const zoom = (fig: HTMLElement): void => {
    const img = fig.querySelector<HTMLImageElement>('img');
    if (!viewer || !viewerImg || !img) return;
    const w = Number(img.getAttribute('width')) || img.naturalWidth;
    const h = Number(img.getAttribute('height')) || img.naturalHeight;
    viewerImg.src = img.currentSrc || img.src;
    viewerImg.alt = img.alt;
    if (w && h) {
      viewerImg.width = w;
      viewerImg.height = h;
    }
    viewerImg.style.setProperty('--w', `${w}px`);
    if (viewerCaption) viewerCaption.textContent = fig.querySelector('[data-about-caption]')?.textContent?.trim() ?? '';
    zoomedFrom = fig.querySelector<HTMLElement>('.about-panel__zoom');
    viewer.hidden = false;
    void viewer.offsetWidth;
    viewer.toggleAttribute('data-on', true);
    viewer.querySelector<HTMLElement>('[data-about-unzoom]')?.focus({ preventScroll: true });
  };
  const unzoom = (): void => {
    if (!viewer || viewer.hidden) return;
    viewer.toggleAttribute('data-on', false);
    viewer.hidden = true;
    viewerImg?.removeAttribute('src');
    const back = zoomedFrom;
    zoomedFrom = null;
    if (back && document.contains(back)) back.focus({ preventScroll: true });
  };

  /** the state as it is now (read after an await: what was true before it may not be) */
  const now = (): State => state;
  const set = (s: State): void => {
    state = s;
    if (s === 'closed') delete root.dataset.aboutPanel;
    else root.dataset.aboutPanel = s === 'back' || s === 'closing' ? 'flying' : s;
  };
  const part = <T extends HTMLElement>(sel: string): T | null => panel?.querySelector<T>(sel) ?? null;
  /** The room's cover, as page.ts offers it to a cut (islands.astro, data-cover). */
  const coverOf = (room: IslandId): ArrivalPhoto | undefined => {
    const [pid, w, h] = (document.querySelector<HTMLElement>(`[data-room-words="${room}"]`)?.dataset.cover ?? '').split(' ');
    return pid ? { id: pid, size: [Number(w), Number(h)] } : undefined;
  };
  const lays = (room: IslandId): boolean => (layAsked === '1' ? true : layAsked === '0' ? false : !!LAY[room]);
  /** The words of the page down (the panel's place) or up again. */
  const words = (show: boolean): void => {
    if (!voidEl) return;
    if (voidTimer !== null) clearTimeout(voidTimer);
    voidEl.style.transition = `opacity ${FADE_MS}ms ease`;
    voidEl.style.opacity = show ? '' : '0';
    voidEl.inert = !show;
    voidTimer = setTimeout(() => {
      voidTimer = null;
      if (show) voidEl.style.transition = '';
    }, FADE_MS + 50);
  };
  /** The button for the island as it is now: hidden where nothing can fly (a picture stands in, no descent, ?match=0). */
  const label = (): void => {
    const row = part<HTMLElement>('[data-about-match-row]');
    const go = part<HTMLButtonElement>('[data-about-match]');
    const blend = part<HTMLElement>('[data-about-blend]');
    const m = on?.match;
    if (row) row.hidden = noMatch || !m;
    if (!go || !m || !id) return;
    if (state === 'held') go.textContent = MATCH_BACK;
    else go.textContent = m.cuts || lays(id) ? MATCH_SHOW : MATCH_FLY;
    if (blend) blend.hidden = !(state === 'held' && m.laid());
  };

  async function openPanel(room: IslandId, from: HTMLElement | null): Promise<void> {
    if (state !== 'closed' || !layer || hooks.current() !== room) return;
    const p = layer.querySelector<HTMLElement>(`[data-about-for="${room}"]`);
    if (!p) return;
    id = room;
    panel = p;
    opener = from;
    on = hooks.handle();
    for (const s of layer.querySelectorAll<HTMLElement>('[data-about-for]')) s.hidden = s !== p;
    const body = part<HTMLElement>('[data-about-body]');
    if (body) body.scrollTop = 0;
    const strength = part<HTMLInputElement>('[data-about-strength]');
    if (strength) strength.value = '0.5';
    layer.hidden = false;
    void layer.offsetWidth; // its transparent state styled once, so the fade runs
    set('open');
    label();
    words(false);
    p.focus({ preventScroll: true });
  }

  async function closePanel(): Promise<void> {
    if (state === 'closed' || state === 'closing') return;
    if (state === 'flying' || state === 'held' || state === 'back') {
      set('closing');
      await on?.match?.back();
    }
    finish();
  }
  /** The panel down, the words up, the focus back where it came from. */
  function finish(): void {
    if (state === 'closed') return;
    unzoom();
    set('closed');
    words(true);
    const l = layer;
    setTimeout(() => {
      if (state === 'closed' && l) l.hidden = true;
    }, FADE_MS + 50);
    const back = opener;
    id = null;
    panel = null;
    on = null;
    opener = null;
    if (back && document.contains(back)) back.focus({ preventScroll: true });
  }

  async function showMatch(): Promise<void> {
    const m = on?.match;
    if (state !== 'open' || !m || !id) return;
    const room = id;
    hooks.take();
    set('flying');
    await sleep(FADE_MS); // the panel goes before the camera moves: nothing written over the flight
    if (now() !== 'flying' || on?.match !== m) return;
    const laid = await m.fly({ photo: coverOf(room), lay: lays(room) });
    if (now() !== 'flying') return; // closed meanwhile: closePanel flies back
    set('held');
    const strength = part<HTMLInputElement>('[data-about-strength]');
    if (laid && strength) m.blend(Number(strength.value));
    label();
    part<HTMLButtonElement>('[data-about-match]')?.focus({ preventScroll: true });
  }

  async function backFromMatch(): Promise<void> {
    const m = on?.match;
    if (state !== 'held' || !m) return;
    set('back');
    await m.back();
    if (now() !== 'back') return;
    set('open');
    label();
    part<HTMLButtonElement>('[data-about-match]')?.focus({ preventScroll: true });
  }

  // ---- hands
  for (const c of controls) {
    c.addEventListener('click', (e) => {
      e.preventDefault();
      const room = c.dataset.aboutOpen as IslandId;
      if (state === 'closed') void openPanel(room, c);
      else void closePanel();
    });
  }
  layer?.addEventListener('click', (e) => {
    const t = e.target as Element | null;
    if (zoomed()) {
      unzoom();
      return;
    }
    const fig = t?.closest<HTMLElement>('[data-about-zoom]')?.closest<HTMLElement>('figure');
    if (fig && state === 'open') zoom(fig);
    else if (t?.closest('[data-about-close]')) void closePanel();
    else if (t?.closest('[data-about-match]')) {
      if (state === 'open') void showMatch();
      else if (state === 'held') void backFromMatch();
    }
  });
  layer?.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement | null;
    if (t?.matches('[data-about-strength]') && state === 'held') on?.match?.blend(Number(t.value));
  });
  // Escape closes (and flies back first). Keys typed in the panel are the panel's: none reaches the page's switch,
  // its door or R (page.ts asks `open`); the camera's keys still fly where nothing in the panel has the focus.
  window.addEventListener(
    'keydown',
    (e) => {
      if (state === 'closed' || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (zoomed()) unzoom();
      else void closePanel();
    },
    true,
  );

  const api: About = {
    get open() {
      return state !== 'closed';
    },
    dismiss: () => {
      if (state === 'closed') return;
      // the island is going: whatever the match held goes with it (the engine's dispose)
      finish();
    },
  };

  // ---- checks
  (window as unknown as { __about?: unknown }).__about = {
    state: () => ({ state, id, laid: on?.match?.laid() ?? false, match: on?.match?.state() ?? null }),
    open: (room: IslandId) => openPanel(room, controls.find((c) => c.dataset.aboutOpen === room) ?? null),
    match: () => showMatch(),
    back: () => backFromMatch(),
    close: () => closePanel(),
    blend: (x: number) => {
      const s = part<HTMLInputElement>('[data-about-strength]');
      if (s) s.value = String(x);
      on?.match?.blend(x);
    },
  };
  return api;
}
