// The chapter card's client (ChapterRail.astro). Nothing here listens to the scroll or reads layout per frame of it:
// which chapter is marked and whether the card shows come from IntersectionObservers, a MutationObserver on the room's
// rail and a ResizeObserver on its content; the only per-frame work is the glide a click starts, which is a scroll.
//
// The mark: one observer whose root runs from far above the window down to 43% of its height (the lower edge of
// Wong's band, 38 to 43%). A chapter's anchor is inside that root once its top has come up past the line, and stays
// inside it however far above the window it goes, so a fling or a glide can never carry an anchor across the line
// unseen, and a scroll back up hands the mark to the chapter before at once. The marked chapter is the last one whose
// anchor has passed the line; none before the first.
//
// The card shows when none of these holds: no chapter is marked yet; the room's opener is in the window; the room's
// foot has come into the window (its top is above the window's foot: in view, or passed above it, as when an About
// opened in the colophon has carried the foot up out of the window); a ground gap (a passage) passes under the card's
// own band of the window; the room has taken its rail away (its
// passages set visibility: hidden on .rail, _coast.ts, _library-entry.ts, _mountains-valley.ts: the room's rule that
// the rail is wholly readable or wholly gone), or has faded out the rail's line the card is told to follow (`follow`:
// High places' passages take the lines away by their opacity); the rail's content reaches down to the card (an About
// opened inline);
// one of the room's `avoid` things is shown under the card's own rectangle (a drawing held at the rail's foot).
// While a glide runs it stays shown, the mark moving through the chapters on the way, except while a ground gap is
// anywhere in the window or one of the room's `avoid` things is under it: a glide crosses a passage in a fraction of
// a second, and the room changes its inks from day to night (or back) somewhere in that crossing, so the card would
// go over the new ground for a moment in the old ground's fill and ink (a pale box flashing over the dark, or pale
// words on a pale box). Gliding, it comes and goes quickly (data-gliding, ChapterRail.astro).
//
// Following a line of the rail (`follow`), the card also takes that line's ink: a room whose rail is inked block by
// block over what lies under it (High places: pure white or black by the water under each line) inks the card as its
// rail. The line's computed opacity and colour are read when the room writes to the rail (a MutationObserver on its
// attributes) and when a transition there ends: never from the scroll.
//
// The glide: an eased scroll (easeInOutCubic) to the anchor's top, less the site bar's height when the glide goes up
// (the bar comes back down over the window on a scroll up, SiteBar.astro; on a scroll down it goes away), in
// min(2.8 s, 1.15 s + distance / window height x 0.16), driven by requestAnimationFrame on scrollTo. The target is
// measured again each frame, so a layout that settles on the way is followed. A wheel, a touch, a key or a press
// stops it where it is. The photographs where it lands are asked for at its start, and those on its way are let in
// from the room's arrival fade, so nothing is blank or half faded on the way or when it ends.
// Reduced motion: a plain jump. Without requestAnimationFrame: the browser's own smooth scroll.
// A room's scenes can tell a glide from a visitor's own scroll: the window hears a "chapterglide" event when one starts
// and when it ends or is stopped (detail: { phase: 'start' | 'end', chapter }). Abisko's ice title listens (_day.ts).

const EASE = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const LINE = 0.43; // the line, as a share of the window's height from its top
const FAR = 1e6; // px of root above the window (a room is far shorter)
const FADE_GAP = 12; // px kept between the rail's content and the card
/** The relative luminance of a computed colour (rgb(), rgba() or color(srgb ...)); 1 when it cannot be read. */
const luminance = (c: string): number => {
  const n = (c.replace(/^color\(\S+/, '').match(/[\d.]+/g) ?? []).map(Number);
  if (n.length < 3) return 1;
  const k = c.startsWith('color(') ? 1 : 255;
  const lin = (v: number) => ((v /= k) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(n[0]) + 0.7152 * lin(n[1]) + 0.0722 * lin(n[2]);
};
type Place = 'foot' | 'left' | 'right';

export function mountChapterRail(nav: HTMLElement): void {
  let asked: string | null = null;
  try {
    asked = new URLSearchParams(location.search).get('chapters');
  } catch {
    /* the default */
  }
  if (asked === 'off') {
    nav.remove();
    return;
  }
  const room = nav.closest<HTMLElement>('.room');
  const rail = room?.querySelector<HTMLElement>(':scope > .rail') ?? null;
  const railInner = rail?.querySelector<HTMLElement>('.rail__inner') ?? null;
  const place: Place = asked === 'right' || asked === 'left' || asked === 'foot' ? asked : rail ? 'foot' : 'left';
  nav.dataset.place = place;

  const scope: ParentNode = room ?? document;
  const find = (sel: string | undefined): HTMLElement | null => {
    if (!sel) return null;
    try {
      return /^[\w-]+$/.test(sel) ? document.getElementById(sel) : scope.querySelector<HTMLElement>(sel);
    } catch {
      return null;
    }
  };
  const links = [...nav.querySelectorAll<HTMLAnchorElement>('[data-chapter]')];
  const chapters = links.map((a) => ({ a, el: find(a.dataset.anchor), offset: Number(a.dataset.offset ?? 0) || 0 }));
  for (const c of chapters) if (!c.el) c.a.closest('li')?.remove();
  const live = chapters.filter((c): c is { a: HTMLAnchorElement; el: HTMLElement; offset: number } => !!c.el);
  if (live.length < 2) {
    nav.remove();
    return;
  }
  // an anchor given as a selector, on an element with no id, takes the chapter's (where no other element has it), so
  // the link's address (ChapterRail.astro: #<chapter id>) goes there when it is copied or opened in a new tab
  for (const c of live) {
    const id = c.a.dataset.chapter ?? '';
    if (id && !c.el.id && !document.getElementById(id) && c.a.getAttribute('href') === `#${id}`) c.el.id = id;
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  // a room's own list of its chapters (data-list, links in its rail): its links take the mark and the glide, and the
  // card stays out of sight unless ?chapters= asks for it (card, or a placement)
  const own: (HTMLAnchorElement | null)[] =
    nav.dataset.list && !asked ? live.map((c) => [...scope.querySelectorAll<HTMLAnchorElement>(nav.dataset.list!)].find((a) => a.getAttribute('href') === c.a.dataset.anchor) ?? null) : [];
  if (own.some(Boolean)) nav.style.display = 'none';

  // --- whether it shows -----------------------------------------------------------------------------------------
  const block = { none: true, opener: false, foot: false, gap: false, avoid: false, rail: false, faded: false, crowded: false };
  let gliding = false;
  /** a ground gap anywhere in the window (what keeps the card away during a glide) */
  let gapInWindow = false;
  const show = (): void => {
    const why = (Object.keys(block) as (keyof typeof block)[]).filter((k) => block[k]);
    // (what keeps it away, for the page checks)
    nav.dataset.away = why.join(' ');
    if (gliding ? !(gapInWindow || block.avoid) : !why.length) nav.dataset.shown = '';
    else delete nav.dataset.shown;
  };

  // --- the mark ------------------------------------------------------------------------------------------------
  const passed = new Map<Element, boolean>();
  let current = -2;
  const mark = (): void => {
    let k = -1;
    live.forEach((c, i) => passed.get(c.el) && (k = i));
    if (k === current) return;
    current = k;
    live.forEach((c, i) => (i === k ? c.a.setAttribute('aria-current', 'true') : c.a.removeAttribute('aria-current')));
    own.forEach((a, i) => a && (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    block.none = k < 0;
    show();
  };
  const lineIo = new IntersectionObserver(
    (entries) => {
      for (const e of entries) passed.set(e.target, e.isIntersecting);
      mark();
    },
    { rootMargin: `${FAR}px 0px -${Math.round((1 - LINE) * 100)}% 0px` },
  );
  for (const c of live) lineIo.observe(c.el);

  // --- what keeps it away ---------------------------------------------------------------------------------------
  const opener = find(nav.dataset.opener) ?? room?.querySelector<HTMLElement>('.visit') ?? null;
  const foot = find(nav.dataset.foot);
  const inView = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.target === opener) block.opener = e.isIntersecting;
    show();
  });
  if (opener) inView.observe(opener);
  // the foot: from when its top comes up into the window, however far above the window it then goes (a root reaching
  // far above the window, as the mark's): the page at or below the foot's top
  if (foot) {
    new IntersectionObserver(
      (entries) => {
        for (const e of entries) block.foot = e.isIntersecting;
        show();
      },
      { rootMargin: `${FAR}px 0px 0px 0px` },
    ).observe(foot);
  }

  // the passages under the card: the ground gaps, against the card's own band of the window; and the room's own
  // things that stand in the card's place at times, against the card's rectangle (both rebuilt on a resize)
  const gaps = [...scope.querySelectorAll<HTMLElement>('[data-ground-gap]')];
  // data-over: a gap the room lets the card stand over while what data-over-while names (a chapter's photographs
  // inside the passage) is in the window; the rest of the passage keeps the card away as any gap does
  const pick = (sel: string | undefined): HTMLElement[] => {
    try {
      return sel ? [...scope.querySelectorAll<HTMLElement>(sel)] : [];
    } catch {
      return [];
    }
  };
  const overGaps = new Set<Element>(pick(nav.dataset.over));
  const overWhile = pick(nav.dataset.overWhile);
  let overNow = false;
  const blocking = (set: Set<Element>): boolean => [...set].some((g) => !(overNow && overGaps.has(g)));
  const avoid = ((): HTMLElement[] => {
    try {
      return nav.dataset.avoid ? [...scope.querySelectorAll<HTMLElement>(nav.dataset.avoid)] : [];
    } catch {
      return [];
    }
  })();
  const under = new Set<Element>();
  const covered = new Set<Element>();
  let gapIo: IntersectionObserver | null = null;
  let avoidIo: IntersectionObserver | null = null;
  const band = (): DOMRect | null => {
    const r = nav.getBoundingClientRect();
    return r.height > 0 ? r : null;
  };
  const px = (n: number) => `-${Math.max(0, Math.floor(n))}px`;
  const watchGaps = (): void => {
    gapIo?.disconnect();
    avoidIo?.disconnect();
    gapIo = avoidIo = null;
    under.clear();
    covered.clear();
    block.gap = block.avoid = false;
    const b = band();
    if (!b) return show();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    if (gaps.length) {
      gapIo = new IntersectionObserver(
        (entries) => {
          for (const e of entries) e.isIntersecting ? under.add(e.target) : under.delete(e.target);
          block.gap = blocking(under);
          show();
        },
        { rootMargin: `${px(b.top)} 0px ${px(vh - b.bottom)} 0px` },
      );
      for (const g of gaps) gapIo.observe(g);
    }
    if (avoid.length) {
      avoidIo = new IntersectionObserver(
        (entries) => {
          for (const e of entries) e.isIntersecting ? covered.add(e.target) : covered.delete(e.target);
          block.avoid = covered.size > 0;
          show();
        },
        { rootMargin: `${px(b.top)} ${px(vw - b.right)} ${px(vh - b.bottom)} ${px(b.left)}` },
      );
      for (const el of avoid) avoidIo.observe(el);
    }
    show();
  };

  // the ground gaps anywhere in the window (only a glide asks), but for the strip under the site bar: a glide up to a
  // chapter that starts under a gap lands with the gap's last pixels there, behind the bar, the ground under the
  // card and the rail unchanged
  if (gaps.length) {
    const seen = new Set<Element>();
    const bar = document.querySelector<HTMLElement>('[data-sitebar]')?.offsetHeight ?? 56;
    const windowIo = new IntersectionObserver(
      (entries) => {
        for (const e of entries) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
        gapInWindow = blocking(seen);
        if (gliding) show();
      },
      { rootMargin: `-${bar + 2}px 0px 0px 0px` },
    );
    for (const g of gaps) windowIo.observe(g);
    if (overGaps.size && overWhile.length) {
      const inside = new Set<Element>();
      const whileIo = new IntersectionObserver((entries) => {
        for (const e of entries) e.isIntersecting ? inside.add(e.target) : inside.delete(e.target);
        overNow = inside.size > 0;
        block.gap = blocking(under);
        gapInWindow = blocking(seen);
        show();
      });
      for (const el of overWhile) whileIo.observe(el);
    }
  }

  // the room's rail taken away by a passage (inline visibility on .rail)
  if (rail) {
    const read = (): void => {
      block.rail = rail.style.visibility === 'hidden';
      show();
    };
    new MutationObserver(read).observe(rail, { attributes: true, attributeFilter: ['style'] });
    read();
  }
  // the rail's line the card follows: faded out by the room (its opacity, with its ancestors' in the rail), and its ink
  // (the card's own --ink, --ink-muted and --accent): read when the room writes to the rail and when a transition there
  // ends
  const line = ((): HTMLElement | null => {
    try {
      return nav.dataset.follow && rail ? rail.querySelector<HTMLElement>(nav.dataset.follow) : null;
    } catch {
      return null;
    }
  })();
  if (rail && line) {
    let queued = false;
    let ink = '';
    nav.dataset.inked = '';
    const fade = (): void => {
      queued = false;
      const c = getComputedStyle(line).color;
      if (c !== ink) {
        ink = c;
        nav.style.setProperty('--ink', c);
        nav.style.setProperty('--ink-muted', `color-mix(in srgb, ${c} 64%, transparent)`);
        nav.style.setProperty('--accent', c);
        // (the card's fill holds its ink: pale under a dark one, dark under a light one; ChapterRail.astro)
        nav.dataset.tone = luminance(c) < 0.18 ? 'dark' : 'light';
      }
      let o = 1;
      for (let e: HTMLElement | null = line; e && o > 0; e = e === rail ? null : e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') o = 0;
        else o *= parseFloat(cs.opacity) || 0;
      }
      const faded = o < 0.5;
      if (faded !== block.faded) {
        block.faded = faded;
        show();
      }
    };
    const queue = (): void => {
      if (queued) return;
      queued = true;
      queueMicrotask(fade);
    };
    new MutationObserver(queue).observe(rail, { attributes: true, subtree: true });
    rail.addEventListener('transitionend', queue, { passive: true });
    fade();
  }
  // the rail's content reaching down to the card at its foot (the site bar's 56 px when it is back over the window)
  const crowd = (): void => {
    if (place !== 'foot' || !railInner) return;
    const b = band();
    const bar = document.querySelector<HTMLElement>('[data-sitebar]')?.offsetHeight ?? 56;
    const pad = parseFloat(getComputedStyle(railInner).paddingBottom) || 0;
    block.crowded = !!b && railInner.offsetHeight - pad + bar + FADE_GAP > b.top;
    show();
  };
  if (railInner && 'ResizeObserver' in window) new ResizeObserver(crowd).observe(railInner);

  let resizeTimer = 0;
  addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => (watchGaps(), crowd()), 150);
    },
    { passive: true },
  );
  watchGaps();
  crowd();

  // --- the glide -------------------------------------------------------------------------------------------------
  let raf = 0;
  let glidingTo = '';
  const stopEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const onInput = (e: Event): void => {
    if (e instanceof KeyboardEvent && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    stop();
  };
  const stop = (): void => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    for (const t of stopEvents) removeEventListener(t, onInput, { capture: true } as EventListenerOptions);
    if (gliding) {
      gliding = false;
      delete nav.dataset.gliding;
      show();
      dispatchEvent(new CustomEvent('chapterglide', { detail: { phase: 'end', chapter: glidingTo } }));
    }
  };
  /** The photographs in the first screen and a half where the glide lands are fetched now, not as it arrives; and
   *  the photographs the glide will pass, still held back by the room's arrival (room-client.ts, data-arrive), come
   *  in now, off screen, so the glide passes them whole rather than a fraction into their fade. */
  const ask = (from: number, y: number): void => {
    const vh = window.innerHeight;
    for (const img of scope.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) {
      const t = img.getBoundingClientRect().top + scrollY;
      if (t > y - vh * 0.25 && t < y + vh * 1.5) img.loading = 'eager';
    }
    const lo = Math.min(from, y);
    const hi = Math.max(from, y) + vh * 1.5;
    for (const el of scope.querySelectorAll<HTMLElement>('[data-arrive="pending"]')) {
      const r = el.getBoundingClientRect();
      const t = r.top + scrollY;
      if (t + r.height > lo && t < hi) {
        el.style.transitionDelay = '0ms';
        el.dataset.arrive = 'in';
      }
    }
  };
  const go = (c: (typeof live)[number], fromKeyboard: boolean): void => {
    stop();
    const bar = document.querySelector<HTMLElement>('[data-sitebar]')?.offsetHeight ?? 56;
    const from = scrollY;
    const max = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const top = () => c.el.getBoundingClientRect().top + scrollY + c.offset * window.innerHeight;
    const up = top() < from;
    const dest = () => Math.min(max(), Math.max(0, Math.round(top() - (up ? bar : 0))));
    const end = (): void => {
      if (!fromKeyboard) return;
      if (!c.el.hasAttribute('tabindex')) c.el.setAttribute('tabindex', '-1');
      c.el.setAttribute('data-chapter-target', '');
      c.el.focus({ preventScroll: true });
    };
    let to = dest();
    ask(from, to);
    if (reduce.matches) {
      window.scrollTo({ top: to, behavior: 'instant' as ScrollBehavior });
      end();
      return;
    }
    if (typeof requestAnimationFrame !== 'function') {
      window.scrollTo({ top: to, behavior: 'smooth' });
      end();
      return;
    }
    const ms = Math.min(2800, 1150 + (Math.abs(to - from) / window.innerHeight) * 160);
    gliding = true;
    glidingTo = c.a.dataset.chapter ?? '';
    nav.dataset.gliding = '';
    show();
    dispatchEvent(new CustomEvent('chapterglide', { detail: { phase: 'start', chapter: glidingTo } }));
    for (const t of stopEvents) addEventListener(t, onInput, { capture: true, passive: true });
    const t0 = performance.now();
    const step = (now: number): void => {
      const k = Math.min(1, (now - t0) / ms);
      to = dest();
      window.scrollTo({ top: from + (to - from) * EASE(k), behavior: 'instant' as ScrollBehavior });
      if (k < 1) {
        raf = requestAnimationFrame(step);
        return;
      }
      raf = 0;
      stop();
      end();
    };
    raf = requestAnimationFrame(step);
  };
  live.forEach((c, i) => {
    for (const a of [c.a, own[i]]) {
      a?.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        go(c, e.detail === 0);
      });
    }
  });
}
