// The islands page's first-visit explainer (October 28, 2026). Jack, that day, asked for a few click-through screens on a first visit to the photography section, explaining islands versus rooms and able to play without sound, and approved the proposed three cards, shown on a first visit only (docs/ideation/2026-10-28-photography-film-and-site.verbatim.md and
// 2026-10-28-photography-rulings-and-devices.verbatim.md). Reworked from his review of the first cut that night
// (2026-10-28-site-review-popup-and-water.verbatim.md): every clip plays once, slower, with a replay button at its
// lower left in place of the pause at its lower right; the first card a live island in place of the looped turn; the
// second a run of every island's descent, Mallorca last; the third the rooms' photographs before their pieces.
// The cards are in the page's HTML (Explainer.astro), their words in explainer-words.ts, their films in
// explainer-clips.json (made by tools/film/explainer/make.mjs).
//
// WHEN. Once per visitor (localStorage, read and written in a try: no storage, no record, and it shows on each visit),
// and only after the island answers the hand: the page sets data-live on <html> when its island is up (page.ts), and
// after the intro flight hands over where an island has one (page/intro.ts), so the cards sit after that flight, never
// over it. Where a picture stands in for the island (a phone, fallback.ts: data-fallback) they open once that picture
// is up (the islands:up event). Not while the visitor is entering a room, and not over the About panel (they wait for
// it to close). Nothing of the explainer is asked for before then: its films and posters are named in data attributes
// and fetched only when their card is shown, and the live island's frame is made then. "How this works"
// (islands.astro, [data-explainer-open]) opens it again at any time.
//
// WHILE OPEN. A modal <dialog>: the rest of the page is inert (no pointer, no focus, no wheel reaches the island), and
// the page's island holds still under the backdrop (the islands:hold event, page.ts), so the card's own island or film
// has the GPU. A key pressed anywhere is the dialog's: its window listener runs in the capture phase and stops every
// keydown there, so neither the camera's W A S D, Space and Shift (Q and E), nor the page's arrows, Enter and R ever
// hear it (their own listeners are on the window, in the bubble phase); a key's default action still runs, so Tab moves
// the focus and Enter or Space presses the focused button. Key-ups pass, so a key held as it opened is let go. Left and
// right go back and on, Escape closes, as do Close and a click outside the card; inside the live island's frame its
// page sends Escape and the arrows here.
//
// THE FIRST CARD: A LIVE ISLAND. Where the pointer is fine and the page's island is live at tier 1 or higher (a
// machine that is not already shedding: LIVE_TIER_MAX), the card frames
// lab/islands-mini (page/mini.ts): the Vatican, mounted at the card's size with its tier held, flying one even turn
// about a fixed point and in a little, then held, turned and zoomed by the hand within hard limits. Its frame is made
// when the card is first shown, paused while another card is, and removed (its GPU context with it) when the dialog
// closes. The island takes about 3.5 s to draw its first frame (Jack, October 29: the model was slow to start), so the card plays the same flight's film from the first instant, the
// frame see-through over it; once the island has drawn, it is told the film's place (its flight's second and its own
// clock there, from the manifest's sync) and, two frames later, comes up over the film in the card's fade, and the
// film stops under it: the turn goes on without a seam. If it fails, or has not come up in MINI_WAIT_MS, the film
// plays on. A phone, a touch screen, reduced motion and Save-Data take the film alone: the same flight, recorded
// (tools/film/explainer/mini-rec.mjs).
//
// THE FILMS. Silent (no audio track), muted, inline, played once; the rendition chosen by the box's shape, then by its
// width in device pixels; its poster first. Only the shown card's film plays; the others are paused. A card whose film
// is a run of places names the place under it as each cut comes up (cues in the manifest). The replay button (lower
// left) shows on hover or focus while a film plays, always once it has ended and on a touch screen; it plays the film
// or the island's flight again from the start. Reduced motion or Save-Data: no film plays by itself; the poster stands
// and the same button plays it.
//
// Address: ?explainer=1 opens it on load whatever the record says (for review), ?explainer=0 never by itself. A headless
// or automated browser (navigator.webdriver) and the capture tools' addresses (?tier=) never get it by itself, so the
// recorders' and checks' frames stay clean. Taste switches for Jack: ?xpisland=film (the first card's film in place of
// the live island), ?xpisland=<island> (another island live), ?xpwords=a|b|c (the third card's words).
// Checks: window.__explainer { state(), open(), close(), go(i) }.
import CLIPS from './explainer-clips.json';

const SEEN_KEY = 'islands-explainer-seen';
/** The site's base, for the films' addresses (the manifest's are from the site's root). */
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
/** After the island answers the hand, ms before the cards come up: the island seen first. */
const GRACE_MS = 700;
/** A swipe on a touch screen: px across, and no more than this share of it down. */
const SWIPE_PX = 48;
/** The live island's first frame may take this long before the film stands in, ms. */
const MINI_WAIT_MS = 20000;
const ISLANDS = ['sand-to-sea', 'abisko', 'high-places', 'australia', 'holy-cities', 'wyoming'];
/** The live island goes only where the page's own island holds this tier or a higher one (governor.ts: tier 1 draws the
 *  window at three quarters): a machine already shedding takes the film. At the card's size the Vatican costs about
 *  what the page's island does at the whole window (8 ms a frame on Jack's Mac, October 29), and the page's is held
 *  still meanwhile. */
const LIVE_TIER_MAX = 1;
/** The live island's fade over the film (Explainer.astro, .xp-card__live: --dur-3), ms. */
const FADE_MS = 320;

export interface Explainer {
  readonly open: boolean;
}

interface ClipFile {
  w: number;
  h: number;
  src: string;
}
interface Clip {
  files: ClipFile[];
  poster: string;
  /** the first frame in a phone's 4:3 box, where the film has its own shape there (the island's) */
  posterPhone?: string;
  cues?: number[];
  /** the live island's flight second and its own clock at the film's first frame (the island's film: mini.ts) */
  sync?: { t: number; clock: number | null };
}
const clips = (CLIPS as { clips: Record<string, Clip> }).clips;

const store = {
  seen(): boolean {
    try {
      return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  },
  mark(): void {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* no storage: it shows again next visit */
    }
  },
};

/** What a card's film or island is doing: its poster standing (with Play), the live island coming up under its poster
 *  (no button), playing, ended (or the hand has the island). */
type State = 'poster' | 'loading' | 'playing' | 'ended';

export function startExplainer(): Explainer {
  const root = document.documentElement;
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-explainer]');
  const none: Explainer = { open: false };
  if (!dialog || typeof dialog.showModal !== 'function') return none;
  const q = new URLSearchParams(location.search);
  const cards = [...dialog.querySelectorAll<HTMLElement>('[data-explainer-card]')];
  const back = dialog.querySelector<HTMLButtonElement>('[data-explainer-back]');
  const next = dialog.querySelector<HTMLButtonElement>('[data-explainer-next]');
  const step = dialog.querySelector<HTMLElement>('[data-explainer-step]');
  const said = dialog.querySelector<HTMLElement>('[data-explainer-said]');
  const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  let at = 0;
  let isOpen = false;

  // the third card's words, where Jack is shown the drafts side by side (?xpwords=b)
  const words = q.get('xpwords');
  if (words) {
    for (const w of dialog.querySelectorAll<HTMLElement>('[data-words]')) w.hidden = w.dataset.words !== words;
    if (![...dialog.querySelectorAll<HTMLElement>('[data-words]')].some((w) => !w.hidden)) for (const w of dialog.querySelectorAll<HTMLElement>('[data-words]')) w.hidden = w.dataset.words !== 'a';
  }

  // ---- the films
  const videoOf = (card: HTMLElement): HTMLVideoElement | null => card.querySelector<HTMLVideoElement>('[data-explainer-video]');
  const clipOf = (v: HTMLVideoElement): Clip | undefined => clips[v.dataset.clip ?? ''];
  const setState = (card: HTMLElement, s: State): void => {
    card.dataset.state = s;
    const b = card.querySelector<HTMLButtonElement>('[data-explainer-again]');
    if (b) b.setAttribute('aria-label', s === 'poster' ? (b.dataset.play ?? 'Play') : (b.dataset.again ?? 'Play again'));
  };
  /** The poster asked for (its card is shown, or next). */
  const poster = (card: HTMLElement | undefined): void => {
    const v = card && videoOf(card);
    const c = v && clipOf(v);
    if (!v || !c || v.getAttribute('poster')) return;
    const tall = c.posterPhone && v.clientWidth > 0 && v.clientWidth / Math.max(1, v.clientHeight) < 1.45;
    v.setAttribute('poster', BASE + (tall ? c.posterPhone! : c.poster));
  };
  /** The rendition for the box: the shape nearest the box's, then the smallest at least nine tenths of its width in
   *  device pixels up to 2x, as the engine draws (a phone at 3x takes the small ones). */
  const source = (v: HTMLVideoElement, c: Clip): string => {
    const w = v.clientWidth || 640;
    const box = w / (v.clientHeight || w * 0.625);
    const need = w * Math.min(window.devicePixelRatio || 1, 2) * 0.9;
    const off = (f: ClipFile): number => Math.round(Math.abs(Math.log(f.w / f.h / box)) * 20);
    const best = Math.min(...c.files.map(off));
    const by = c.files.filter((f) => off(f) === best).sort((a, b) => a.w - b.w);
    return BASE + (by.find((f) => f.w >= need) ?? by[by.length - 1]).src;
  };
  const playFilm = (card: HTMLElement, fromStart: boolean): void => {
    const v = videoOf(card);
    const c = v && clipOf(v);
    if (!v || !c) return;
    poster(card);
    if (!v.getAttribute('src')) {
      v.src = source(v, c);
      v.load();
    } else if (fromStart || v.ended) v.currentTime = 0;
    v.play().then(
      () => setState(card, 'playing'),
      () => setState(card, 'poster'),
    );
  };
  for (const card of cards) {
    const v = videoOf(card);
    v?.addEventListener('ended', () => {
      if (!mini || mini.card !== card || mini.failed || !mini.shown) setState(card, 'ended');
    });
  }

  // a film that is a run of places: the caption follows the cut on screen (cues: the seconds each cut starts)
  for (const card of cards) {
    const v = videoOf(card);
    const c = v && clipOf(v);
    const cap = card.querySelector<HTMLElement>('[data-explainer-caption]');
    const names = [...card.querySelectorAll<HTMLElement>('[data-explainer-cue]')].map((e) => e.textContent ?? '');
    if (!v || !c?.cues?.length || !cap || names.length < 2) continue;
    const cues = c.cues;
    const follow = (t: number): void => {
      let i = 0;
      while (i + 1 < cues.length && t >= cues[i + 1]) i++;
      const name = names[Math.min(i, names.length - 1)];
      if (cap.textContent !== name) cap.textContent = name;
    };
    type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, m: { mediaTime: number }) => void) => number };
    const fv = v as FrameVideo;
    if (fv.requestVideoFrameCallback) {
      const tick = (_: number, m: { mediaTime: number }): void => {
        follow(m.mediaTime);
        fv.requestVideoFrameCallback!(tick);
      };
      fv.requestVideoFrameCallback(tick);
    } else v.addEventListener('timeupdate', () => follow(v.currentTime));
    v.addEventListener('seeked', () => follow(v.currentTime));
  }

  // ---- the live island (page/mini.ts, in a frame)
  const asked = q.get('xpisland');
  const liveIsland = asked && ISLANDS.includes(asked) ? asked : null;
  /** The page's island's tier as the dialog opened (page.ts answers islands:hold): null with none mounted. */
  let pageTier: number | null = null;
  const liveOK = (): boolean =>
    asked !== 'film' &&
    !still() &&
    !root.hasAttribute('data-fallback') &&
    pageTier !== null &&
    pageTier <= LIVE_TIER_MAX &&
    matchMedia('(hover: hover) and (pointer: fine)').matches &&
    innerWidth >= 640;
  /** up: the island has drawn (unseen); shown: it stands over the film, which is stopped under it */
  let mini: { card: HTMLElement; frame: HTMLIFrameElement; up: boolean; shown: boolean; failed: boolean; timer: ReturnType<typeof setTimeout> | null } | null = null;
  const tell = (type: string, more: Record<string, unknown> = {}): void => {
    if (mini?.frame.contentWindow && !mini.failed) mini.frame.contentWindow.postMessage({ xp: type, ...more }, location.origin);
  };
  /** The island is told where the film is (its flight's second, its clock there); a film not playing is at its first
   *  frame, the poster's. */
  const sync = (card: HTMLElement): void => {
    const v = videoOf(card);
    const s = (v && clipOf(v)?.sync) ?? { t: 0, clock: null };
    const at = v && !v.paused ? v.currentTime : 0;
    tell('sync', { t: s.t + at, clock: s.clock === null ? null : s.clock + at });
  };
  const dropMini = (): void => {
    if (!mini) return;
    if (mini.timer !== null) clearTimeout(mini.timer);
    mini.frame.remove();
    mini.card.querySelector('.xp-card__clip')?.removeAttribute('data-live-up');
    mini = null;
  };
  let stopFilm: ReturnType<typeof setTimeout> | null = null;
  /** The frame gave up, or never came: the film plays in its place, on this card, for the rest of this opening. */
  const miniFailed = (): void => {
    if (!mini || mini.failed) return;
    const card = mini.card;
    if (mini.timer !== null) clearTimeout(mini.timer);
    mini.failed = true;
    mini.frame.remove();
    card.querySelector('.xp-card__clip')?.removeAttribute('data-live-up');
    // the film plays on where it was (it has been playing since the card was shown)
    const v = videoOf(card);
    if (isOpen && cards[at] === card && (!v || v.paused)) playFilm(card, !!v?.ended);
  };
  const showMini = (card: HTMLElement): boolean => {
    const box = card.querySelector<HTMLElement>('[data-live-island]');
    if (!box || !liveOK()) return false;
    if (mini?.card === card) {
      if (mini.failed) return false;
      tell('resume');
      // not yet over the film: the film plays on, and the island is told its place once it has drawn
      if (!mini.shown) {
        playFilm(card, false);
        if (mini.up) sync(card);
      }
      return true;
    }
    dropMini();
    poster(card);
    // at most 1.5 device pixels a CSS pixel: tier 1 (three quarters of the canvas's 2x) on a 2x screen, else tier 0
    const tier = Math.min(window.devicePixelRatio || 1, 2) > 1.5 ? 1 : 0;
    const frame = document.createElement('iframe');
    frame.className = 'xp-card__live';
    frame.title = box.dataset.liveTitle ?? '';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    // ?xpcrowd=0: the square without its Palm Sunday crowd (2.6 of its 4.3 million triangles: about 5 ms a frame for 8)
    frame.src = `${BASE}/lab/islands-mini/?island=${liveIsland ?? box.dataset.liveIsland}&tier=${tier}${q.get('xpcrowd') === '0' ? '&probe=none' : ''}`;
    box.appendChild(frame);
    mini = { card, frame, up: false, shown: false, failed: false, timer: setTimeout(() => miniFailed(), MINI_WAIT_MS) };
    setState(card, 'loading');
    // the same flight, filmed, from the first instant: the island comes up over it at its place
    playFilm(card, true);
    return true;
  };
  window.addEventListener('message', (e) => {
    if (!mini || e.origin !== location.origin || e.source !== mini.frame.contentWindow) return;
    const type = (e.data as { xp?: string; key?: string } | null)?.xp;
    const card = mini.card;
    if (type === 'up') {
      mini.up = true;
      if (mini.timer !== null) clearTimeout(mini.timer);
      mini.timer = null;
      if (!isOpen || cards[at] !== card) tell('pause');
      else sync(card);
    } else if (type === 'synced') {
      if (mini.shown || !isOpen || cards[at] !== card) return;
      mini.shown = true;
      // over the film in the card's fade; the film stops under it once it is covered
      card.querySelector('.xp-card__clip')?.setAttribute('data-live-up', '');
      setState(card, 'playing');
      const v = videoOf(card);
      if (stopFilm !== null) clearTimeout(stopFilm);
      stopFilm = setTimeout(() => {
        stopFilm = null;
        if (mini?.shown && mini.card === card) v?.pause();
      }, FADE_MS + 100);
    } else if (type === 'ended' || type === 'hand') {
      if (mini.shown) setState(card, 'ended');
    } else if (type === 'fail') miniFailed();
    else if (type === 'key') key((e.data as { key?: string }).key ?? '');
  });

  // ---- a card shown, and left
  const enter = (card: HTMLElement): void => {
    if (showMini(card)) return;
    if (still()) {
      poster(card);
      if (card.dataset.state !== 'ended') setState(card, 'poster');
      return;
    }
    // a film already played through stays on its last frame until asked again; else from where it was
    const v = videoOf(card);
    if (v && v.ended) setState(card, 'ended');
    else playFilm(card, false);
  };
  const leave = (card: HTMLElement): void => {
    const v = videoOf(card);
    if (v && !v.paused) v.pause();
    if (mini?.card === card) tell('pause');
  };
  const again = (card: HTMLElement): void => {
    if (mini?.card === card && !mini.failed && mini.shown) {
      tell('replay');
      setState(card, 'playing');
      return;
    }
    // the film from its start (the island, still coming up, takes it up from there)
    playFilm(card, true);
  };

  // ---- the cards
  const go = (i: number, announce = true): void => {
    const to = Math.max(0, Math.min(cards.length - 1, i));
    const from = at;
    at = to;
    cards.forEach((card, k) => {
      card.hidden = k !== to;
      if (k !== to && (k === from || !isOpen)) leave(card);
    });
    const card = cards[to];
    dialog.setAttribute('aria-describedby', card.id);
    if (back) {
      // Back on the first card is gone; the focus, if it was there, goes on to Next
      if (to === 0 && document.activeElement === back) next?.focus({ preventScroll: true });
      back.toggleAttribute('data-off', to === 0);
      back.disabled = to === 0;
    }
    if (next) next.textContent = to === cards.length - 1 ? (next.dataset.done ?? 'Done') : (next.dataset.next ?? 'Next');
    if (step) step.textContent = (step.dataset.of ?? '{i} of {n}').replace('{i}', String(to + 1)).replace('{n}', String(cards.length));
    if (!isOpen) return;
    // a screen reader hears the new card (the dialog's description says the first as it opens)
    if (said && announce) {
      const shownOf = (sel: string): HTMLElement | undefined => [...card.querySelectorAll<HTMLElement>(sel)].find((e) => !e.hidden && e.getClientRects().length > 0);
      const line = shownOf('.xp-card__line');
      const lineShown = line && ([...line.children].find((e) => getComputedStyle(e).display !== 'none') ?? line);
      said.textContent = [step?.textContent, shownOf('.xp-card__h')?.textContent, lineShown?.textContent].map((t) => (t ?? '').trim()).filter(Boolean).join('. ');
    }
    enter(card);
    poster(cards[to + 1]);
  };

  const show = (from: HTMLElement | null = null): void => {
    if (isOpen || root.hasAttribute('data-entering')) return;
    isOpen = true;
    store.mark();
    dialog.dataset.from = from ? 'link' : 'first';
    root.toggleAttribute('data-explaining', true);
    const hold = { on: true, tier: null as number | null };
    window.dispatchEvent(new CustomEvent('islands:hold', { detail: hold }));
    pageTier = hold.tier ?? null;
    if (said) said.textContent = '';
    dialog.showModal();
    // each opening starts each card from its beginning
    for (const card of cards) {
      const v = videoOf(card);
      if (v?.getAttribute('src')) {
        v.pause();
        v.currentTime = 0;
      }
      setState(card, 'poster');
    }
    go(0, false);
    next?.focus({ preventScroll: true });
  };
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    for (const card of cards) leave(card);
    dropMini();
    root.toggleAttribute('data-explaining', false);
    dialog.close();
    window.dispatchEvent(new CustomEvent('islands:hold', { detail: { on: false } }));
  };
  const key = (k: string): void => {
    if (k === 'Escape') close();
    else if (k === 'ArrowRight') go(at + 1);
    else if (k === 'ArrowLeft') go(at - 1);
  };

  // ---- the controls
  back?.addEventListener('click', () => go(at - 1));
  next?.addEventListener('click', () => (at === cards.length - 1 ? close() : go(at + 1)));
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-explainer-close]')) b.addEventListener('click', close);
  for (const card of cards) card.querySelector<HTMLButtonElement>('[data-explainer-again]')?.addEventListener('click', () => again(card));
  // a click on the backdrop (the dialog element itself, outside its box) closes it
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  // the browser's own close (Escape, a close request): the same close
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  // every key is the dialog's while it is open (capture phase on the window: before the camera and the page)
  window.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen) return;
      e.stopPropagation();
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        key(e.key);
      }
    },
    { capture: true },
  );
  // a swipe across a card on a touch screen
  let sx = 0;
  let sy = 0;
  let sid: number | null = null;
  dialog.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    sid = e.pointerId;
    sx = e.clientX;
    sy = e.clientY;
  });
  dialog.addEventListener('pointerup', (e) => {
    if (e.pointerId !== sid) return;
    sid = null;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dy) < Math.abs(dx) * 0.6) go(at + (dx < 0 ? 1 : -1));
  });
  dialog.addEventListener('pointercancel', () => (sid = null));

  // the link that opens it again
  for (const b of document.querySelectorAll<HTMLElement>('[data-explainer-open]')) {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      show(b);
    });
  }

  // ---- the first visit
  const askedOpen = q.get('explainer');
  const automated = !!(navigator as Navigator & { webdriver?: boolean }).webdriver || q.has('tier');
  const first = askedOpen === '1' || (askedOpen !== '0' && !automated && !store.seen());
  if (first) {
    let up = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ready = (): boolean => up && (root.hasAttribute('data-live') || root.hasAttribute('data-fallback')) && !root.hasAttribute('data-about-panel');
    const watch = new MutationObserver(() => check());
    const check = (): void => {
      if (isOpen || root.hasAttribute('data-entering')) {
        // entering a room: the cards are for the next arrival on this page
        if (root.hasAttribute('data-entering')) stop();
        return;
      }
      if (!ready()) {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        return;
      }
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        if (ready() && !root.hasAttribute('data-entering')) {
          stop();
          show(null);
        }
      }, GRACE_MS);
    };
    const onUp = (): void => {
      up = true;
      check();
    };
    const stop = (): void => {
      watch.disconnect();
      window.removeEventListener('islands:up', onUp);
    };
    watch.observe(root, { attributes: true, attributeFilter: ['data-live', 'data-fallback', 'data-about-panel', 'data-entering'] });
    window.addEventListener('islands:up', onUp);
  }

  go(0, false);
  (window as unknown as { __explainer?: unknown }).__explainer = {
    state: () => ({
      open: isOpen,
      at,
      seen: store.seen(),
      first,
      card: cards[at]?.dataset.state ?? null,
      clip: (() => {
        const v = videoOf(cards[at]);
        return v ? { src: v.currentSrc, paused: v.paused, ended: v.ended, t: v.currentTime } : null;
      })(),
      live: mini ? { card: cards.indexOf(mini.card), up: mini.up, shown: mini.shown, failed: mini.failed, src: mini.frame.getAttribute('src') } : null,
    }),
    open: () => show(null),
    close,
    go: (i: number) => go(i),
  };
  return {
    get open() {
      return isOpen;
    },
  };
}
