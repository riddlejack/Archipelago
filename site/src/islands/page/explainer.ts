// The islands page's first-visit explainer (October 28, 2026). Jack, that day, asked for a few click-through screens on a first visit to the photography section, explaining islands versus rooms and able to play without sound, and approved the proposed three cards, shown on a first visit only (docs/ideation/2026-10-28-photography-film-and-site.verbatim.md and
// 2026-10-28-photography-rulings-and-devices.verbatim.md). The cards are in the page's HTML (Explainer.astro), their
// words in explainer-words.ts, their clips in explainer-clips.json (made by tools/film/explainer/make.mjs).
//
// WHEN. Once per visitor (localStorage, read and written in a try: no storage, no record, and it shows on each visit),
// and only after the island answers the hand: the page sets data-live on <html> when its island is up (page.ts), and
// after the intro flight hands over where an island has one (page/intro.ts, the max-detail thread's), so the cards
// sit after that flight, never over it. Where a picture stands in for the island (a phone, fallback.ts: data-fallback)
// they open once that picture is up (the islands:up event). Not while the visitor is entering a room, and not over
// the About panel (they wait for it to close). Nothing of the explainer is asked for before then: its clips and
// posters are named in data attributes and fetched only when their card is shown, so the island's load never shares
// the network with them. "How this works" (islands.astro, [data-explainer-open]) opens it again at any time.
//
// WHILE OPEN. A modal <dialog>: the rest of the page is inert (no pointer, no focus, no wheel reaches the island, which
// keeps turning under the backdrop), and a key pressed anywhere is the dialog's: its window listener runs in the
// capture phase and stops every keydown there, so neither the camera's W A S D, Space and Shift, nor the page's arrows,
// Enter and R ever hear it (their own listeners are on the window, in the bubble phase); a key's default action still
// runs, so Tab moves the focus and Enter or Space presses the focused button. Key-ups pass, so a key held as it opened
// is let go. Left and right go back and on, Escape closes, as do Close and a click outside the card.
//
// THE CLIPS. Silent (no audio track), muted, looped, inline; the rendition chosen by the clip's shown width in device
// pixels; its poster first. Only the shown card's clip plays; the others are paused. The rooms' card names the room
// under its clip as each cut comes up (cues in the clip's manifest). Reduced motion or Save-Data: no clip plays by
// itself; the poster stands with a Play button. A Pause button sits on every clip (hover or focus shows it).
//
// Address: ?explainer=1 opens it on load whatever the record says (for review), ?explainer=0 never by itself. A headless
// or automated browser (navigator.webdriver) and the capture tools' addresses (?tier=) never get it by itself, so the
// recorders' and checks' frames stay clean. Checks: window.__explainer { state(), open(), close(), go(i) }.
import CLIPS from './explainer-clips.json';

const SEEN_KEY = 'islands-explainer-seen';
/** The site's base, for the clips' addresses (the manifest's are from the site's root). */
const BASE = (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
/** After the island answers the hand, ms before the cards come up: the island seen first. */
const GRACE_MS = 700;
/** A swipe on a touch screen: px across, and no more than this share of it down. */
const SWIPE_PX = 48;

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
  cues?: number[];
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

  // ---- the clips
  const videoOf = (card: HTMLElement): HTMLVideoElement | null => card.querySelector<HTMLVideoElement>('[data-explainer-video]');
  const clipOf = (v: HTMLVideoElement): Clip | undefined => clips[v.dataset.clip ?? ''];
  /** The poster asked for (its card is shown, or next). */
  const poster = (card: HTMLElement | undefined): void => {
    const v = card && videoOf(card);
    const c = v && clipOf(v);
    if (v && c && !v.getAttribute('poster')) v.setAttribute('poster', BASE + c.poster);
  };
  /** The rendition for the clip's shown width in device pixels up to 2x, as the engine draws (the smallest at least
   *  nine tenths of it): a phone at 3x takes the 720s, about 2 MB for the three cards instead of 4.7. */
  const source = (v: HTMLVideoElement, c: Clip): string => {
    const need = (v.clientWidth || 640) * Math.min(window.devicePixelRatio || 1, 2) * 0.9;
    const by = [...c.files].sort((a, b) => a.w - b.w);
    return BASE + (by.find((f) => f.w >= need) ?? by[by.length - 1]).src;
  };
  const playButton = (card: HTMLElement): HTMLButtonElement | null => card.querySelector<HTMLButtonElement>('[data-explainer-play]');
  const paused = (card: HTMLElement, on: boolean): void => {
    card.toggleAttribute('data-paused', on);
    const b = playButton(card);
    if (b) b.setAttribute('aria-label', on ? (b.dataset.play ?? 'Play') : (b.dataset.pause ?? 'Pause'));
  };
  const play = (card: HTMLElement): void => {
    const v = videoOf(card);
    const c = v && clipOf(v);
    if (!v || !c) return;
    poster(card);
    if (!v.getAttribute('src')) {
      v.src = source(v, c);
      v.load();
    }
    v.play().then(
      () => paused(card, false),
      () => paused(card, true),
    );
  };
  const pause = (card: HTMLElement): void => {
    const v = videoOf(card);
    if (v && !v.paused) v.pause();
    paused(card, true);
  };

  // the rooms' card: the caption follows the cut on screen (cues: the seconds each cut starts)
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

  // ---- the cards
  const go = (i: number, announce = true): void => {
    const to = Math.max(0, Math.min(cards.length - 1, i));
    at = to;
    cards.forEach((card, k) => {
      card.hidden = k !== to;
      if (k !== to) pause(card);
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
      const line = card.querySelector<HTMLElement>('.xp-card__line');
      const shown = line && ([...line.children].find((e) => getComputedStyle(e).display !== 'none') ?? line);
      said.textContent = [step?.textContent, card.querySelector('h3')?.textContent, shown?.textContent].map((t) => (t ?? '').trim()).filter(Boolean).join('. ');
    }
    if (still()) {
      poster(card);
      paused(card, true);
    } else play(card);
    poster(cards[to + 1]);
  };

  const show = (from: HTMLElement | null = null): void => {
    if (isOpen || root.hasAttribute('data-entering')) return;
    isOpen = true;
    store.mark();
    dialog.dataset.from = from ? 'link' : 'first';
    root.toggleAttribute('data-explaining', true);
    if (said) said.textContent = '';
    dialog.showModal();
    go(0, false);
    next?.focus({ preventScroll: true });
  };
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    for (const card of cards) pause(card);
    root.toggleAttribute('data-explaining', false);
    dialog.close();
  };

  // ---- the controls
  back?.addEventListener('click', () => go(at - 1));
  next?.addEventListener('click', () => (at === cards.length - 1 ? close() : go(at + 1)));
  for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-explainer-close]')) b.addEventListener('click', close);
  for (const card of cards) {
    const b = playButton(card);
    b?.addEventListener('click', () => {
      const v = videoOf(card);
      if (v && (v.paused || !v.getAttribute('src'))) play(card);
      else pause(card);
    });
  }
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
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(at + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(at - 1);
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
  const asked = q.get('explainer');
  const automated = !!(navigator as Navigator & { webdriver?: boolean }).webdriver || q.has('tier');
  const first = asked === '1' || (asked !== '0' && !automated && !store.seen());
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
    state: () => ({ open: isOpen, at, seen: store.seen(), first, clip: (() => { const v = videoOf(cards[at]); return v ? { src: v.currentSrc, paused: v.paused, t: v.currentTime } : null; })() }),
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
