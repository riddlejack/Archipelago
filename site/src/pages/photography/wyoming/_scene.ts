// The Wyoming room's scene, in the browser: the one range canvas behind the page and everything that drives it.
//
// - The range (lab/_wyoming-range.ts) is created once on the fixed canvas of the `ground` slot. The ground controller
//   (lab/_wyoming-ground.ts) holds it at the instant of the part on screen, with that part's land, and plays a
//   passage's replay while the passage has the middle of the window.
// - The photograph in view is the one the rail's caption names. The shared room client (components/room/room-client.ts)
//   writes its id on the room as data-active; this file watches that attribute (it edits nothing shared) and gives the
//   controller that photograph's corrected instant.
// - Titles: each titled passage's title shows while the top of the window is in the passage's first half screen and
//   the passage has the whole window. Once up it stays at least HOLD_MS after it is fully shown, whatever the scroll;
//   if the page has run on under it meanwhile, it stands on a clean card of the ground's colour, then fades.
// - Haze under words: every [data-ground-text] block's place on the page is read at layout time (never in a scroll
//   handler); in the range's own frame the blocks on screen are placed from the scroll position and given to the
//   range as calm rectangles with haze, only while a block is over the range, the trees or the land (or while the sky
//   itself needs holding for the ink, at dusk and dawn). The rail's rectangles are set once per layout.
// - The caterpillar in its strip; the rail's instrument when its module exists (lab/_wyoming-day.ts).
import { governor } from '../../../components/room/governor';
import { createCaterpillar } from '../../lab/_wyoming-caterpillar';
import { mountGround, type GroundNow } from '../../lab/_wyoming-ground';
import { CALM_SLOTS, LAPSES, createRange, localMs, type CalmRect, type LapseName } from '../../lab/_wyoming-range';

/** the night the colophon stands on: local time at the ranch, well after the sun has gone (it set behind the range
 *  at 7:58 pm and below the true horizon about 8:35 pm) */
const NIGHT = '2025-08-10T21:24';
/** a title stays at least this long once it is fully shown */
const HOLD_MS = 1900;
/** the caterpillar's title (in the page, in its strip): readable at least this long, at the top of the column if need be */
const CAT_HOLD_MS = 1800;
const FADE_MS = 300;
/** the haze: how far it feathers above and below a block (CSS px at a 1,200 px window), how much further sideways */
const FEATHER = 96;
const SPREAD = 2.3;
const RAGGED = 0.8;
const PAD_X = 16;
const PAD_Y = 10;
/** slots of the range's calm rectangles: the rail's lines, its caption, its foot line, then the blocks on screen */
const SLOT_RAIL = 0;
const SLOT_NOW = 1;
const SLOT_FOOT = 2;
const SLOT_FIRST = 3;
/** What the rail's instrument says it is showing while a replay feeds it, and at the hours that are no photograph's.
 *  Drafts by the Wyoming thread (the instrument's own example is the sundown's). */
const REPLAY_LABEL: Record<LapseName, string> = {
  firstlight: 'Replaying first light, 9 August',
  afternoon: 'Replaying the day turning, 11 August',
  stretch: 'Replaying the afternoon, 11 August',
  sundown: 'Replaying sundown, 10 August',
};
const HOUR_LABEL: Record<string, string> = { evening: 'Before sundown, 10 August', dusk: 'After sundown, 10 August', colophon: 'After sundown, 10 August' };

interface SceneData {
  photos: Record<string, { ms: number; part: string }>;
  parts: Record<string, number>;
}
interface DayHandle {
  setInstant(ms: number, o?: { replay?: string; label?: string }): void;
  setInk(css: string): void;
  destroy(): void;
}
interface Block {
  el: HTMLElement;
  /** its text's box: page coordinates for a block that scrolls, the window's for one that is fixed */
  x: number;
  y: number;
  w: number;
  h: number;
  fixed: boolean;
  /** a title (fixed while it is up): haze only while it shows */
  title?: Title;
  ink: CalmRect['ink'];
  /** which of the range's inks its words wear now: the sky's, or, while it lies on the land, the land's under it */
  on: 'sky' | 'land-dark' | 'land-light';
  near: boolean;
  slot: number;
  lastY: number;
}
interface Title {
  name: LapseName;
  el: HTMLElement;
  passage: HTMLElement;
  /** the element whose z-order is lifted while the title is up */
  lift: HTMLElement;
  zone: HTMLElement;
  zoneTop: boolean;
  passTop: boolean;
  passBottom: boolean;
  visible: boolean;
  on: boolean;
  shown: boolean;
  holdUntil: number;
  timer: number;
  /** the passage's place on the page */
  top: number;
  height: number;
}

export function mountScene(): void {
  const root = document.querySelector<HTMLElement>('.room[data-room="wyoming"]');
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-wy-range]');
  const raw = document.querySelector('[data-wy-scene]')?.textContent;
  if (!root || !canvas || !raw) return;
  const data = JSON.parse(raw) as SceneData;
  const q = new URLSearchParams(location.search);
  const hazeOn = q.get('haze') !== '0';
  const pinTitle = q.get('title');
  const html = document.documentElement;
  const stillMq = matchMedia('(prefers-reduced-motion: reduce), (max-width: 959px)');
  const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const gov = governor();

  // ---- the rail's instrument (another module, mounted when it exists)
  let day: DayHandle | null = null;
  let replayNow: LapseName | undefined;
  let partNow = '';
  let lastSky = '';
  const syncInk = () => {
    // the range writes its inks on <html>; a held title's card follows the sky's (the instrument takes the rail's
    // own colour, which is that ink)
    const sky = html.style.getPropertyValue('--range-ink-sky');
    if (!sky || sky === lastSky) return;
    lastSky = sky;
    html.dataset.wySky = sky === '#0f1828' ? 'dark' : 'light';
  };
  /** the instrument at the scene's instant: labelled as a replay while one feeds it (the dusk's run is the sundown's) */
  const feedDay = (ms: number) => {
    if (!day) return;
    if (replayNow) day.setInstant(ms, { replay: REPLAY_LABEL[replayNow] });
    else if (range.stats().running) day.setInstant(ms, { replay: REPLAY_LABEL.sundown });
    else if (HOUR_LABEL[partNow]) day.setInstant(ms, { label: HOUR_LABEL[partNow] });
    else day.setInstant(ms);
  };

  const range = createRange(canvas, {
    mode: 'ground',
    horizon: 0.66,
    finder: false,
    reportFrames: true,
    inkTarget: html,
    // what answers the pointer itself, besides the range's own list (photographs, links, controls, the viewer)
    pull: { ignore: '.wy-swap, [data-caterpillar], [data-wy-day], details' },
    onInstant: (ms) => {
      syncInk();
      feedDay(ms);
    },
  });

  // ---- the controller: parts hold the range at their hour, passages play their replays
  const part = (id: string) => document.getElementById(id)!;
  const passage = (name: string) => document.querySelector<HTMLElement>(`[data-wy-passage="${name}"]`)!;
  const dusk = document.querySelector<HTMLElement>('[data-wy-dusk]')!;
  const groundLine = document.querySelector<HTMLElement>('[data-wy-ground-line]');
  const showGroundLine = () => {
    if (!groundLine || !groundLine.hidden) return;
    groundLine.hidden = false;
    measureSoon();
  };
  const onChange = (now: GroundNow) => {
    html.dataset.wyNow = `${now.kind}:${now.id}`;
    replayNow = now.kind === 'passage' ? now.replay : undefined;
    partNow = now.kind === 'part' ? now.id : '';
    feedDay(range.stats().instant);
    // from the stretch on, the rail says the ground stretches (also for a visitor who arrives below it)
    if (['flat', 'evening', 'dusk', 'colophon'].includes(now.id)) showGroundLine();
  };
  const ground = mountGround(range, {
    parts: [
      { el: part('opener'), id: 'opener', land: 'opener', instant: data.parts.opener },
      { el: part('river'), id: 'river', land: 'river', instant: data.parts.river },
      { el: part('ridge'), id: 'ridge', land: 'ridge', instant: data.parts.ridge },
      { el: part('flat'), id: 'flat', land: 'flat', instant: data.parts.flat },
      // the evening has no photographs: its divider stands at the replay's first minute
      { el: part('evening'), id: 'evening', land: 'evening', instant: LAPSES.sundown.from, fixed: true },
      // the dusk: the clock runs on from wherever the replay stands to night, so the light is never cut
      { el: dusk, id: 'dusk', land: 'evening', instant: localMs(NIGHT), arrive: 'run', runSeconds: 4.5, fixed: true },
      // (and sooner once the colophon itself has the middle of the window)
      { el: part('colophon'), id: 'colophon', land: 'evening', instant: localMs(NIGHT), arrive: 'run', runSeconds: 1.4, fixed: true },
    ],
    passages: [
      { el: passage('firstlight'), id: 'firstlight', replay: 'firstlight', land: 'river' },
      { el: passage('afternoon'), id: 'afternoon', replay: 'afternoon', land: 'ridge' },
      { el: passage('stretch'), id: 'stretch', replay: 'stretch', land: 'flat' },
      { el: passage('sundown'), id: 'sundown', replay: 'sundown', land: 'evening' },
    ],
    onChange,
  });

  // The colophon stands on the night in the pale ink. Once it is about to come into the window after the sundown,
  // the dusk does not take its time: night within a second and a half, so its words meet the dark.
  const colophon = part('colophon');
  new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      if (replayNow === 'sundown' || ['evening', 'dusk', 'colophon'].includes(partNow)) range.runTo(localMs(NIGHT), 1.4);
    },
    { rootMargin: '0px 0px 18% 0px' },
  ).observe(colophon);

  // ---- the photograph in view: the one the rail's caption names (room-client.ts writes data-active on the room)
  let activeTimer = 0;
  const syncActive = () => {
    const id = root.dataset.active;
    const p = id ? data.photos[id] : undefined;
    ground.setPhoto(p ? p.ms : null, p?.part);
  };
  new MutationObserver(() => {
    // (a moment's rest, so a fling through a row does not start a cross-fade for every photograph it passes)
    clearTimeout(activeTimer);
    activeTimer = window.setTimeout(syncActive, 160);
    // the caption has come or gone: the rail's rectangles again
    measureSoon();
  }).observe(root, { attributes: true, attributeFilter: ['data-active'] });
  syncActive();

  // ---- the caterpillar, in its strip under the river row; still at the governor's last tier too, taken up while
  // the strip is off screen (never a moving caterpillar swapped for a still one in view)
  const catHost = document.querySelector<HTMLElement>('[data-caterpillar]');
  let catTitle: HTMLElement | null = null;
  let catSeen = false;
  if (catHost) {
    const cat = createCaterpillar(catHost, { title: true, still: gov.tier >= 4 });
    catTitle = catHost.querySelector<HTMLElement>('.wy-cat__title');
    if (catTitle) {
      catTitle.setAttribute('data-ground-text', '');
      if (catHost.hasAttribute('data-draft')) {
        const d = document.createElement('p');
        d.className = 'wy-cat__draft';
        d.setAttribute('data-draft-badge', '');
        d.textContent = 'Draft words';
        catTitle.append(d);
      }
    }
    let catWant = gov.tier >= 4;
    let catIs = catWant;
    const applyCat = () => {
      if (catSeen || catWant === catIs) return;
      catIs = catWant;
      cat.setStill(catIs);
    };
    new IntersectionObserver(([e]) => {
      catSeen = e.isIntersecting;
      applyCat();
    }).observe(catHost);
    gov.onChange((t) => {
      catWant = t >= 4;
      applyCat();
    });
  }

  // ---- words on the scene: their places, read at layout time
  // (Room's own words too: the dividers, and the photographs' captions, which are drawn only under 960 px)
  for (const el of root.querySelectorAll<HTMLElement>('.visit__label, .scroll .photo__caption')) el.setAttribute('data-ground-text', '');
  const blocks: Block[] = [];
  const titles: Title[] = [];
  const textRange = document.createRange();
  /** the box of an element's own text (its lines, not its blocks' widths or padding), in the window */
  const textBox = (el: HTMLElement): { left: number; top: number; right: number; bottom: number; width: number; height: number } => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      textRange.selectNodeContents(n);
      for (const r of textRange.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        x0 = Math.min(x0, r.left);
        y0 = Math.min(y0, r.top);
        x1 = Math.max(x1, r.right);
        y1 = Math.max(y1, r.bottom);
      }
    }
    if (!(x1 > x0 && y1 > y0)) {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    }
    return { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 };
  };
  for (const el of root.querySelectorAll<HTMLElement>('[data-ground-text]')) {
    const name = el.dataset.wyTitle as LapseName | undefined;
    let title: Title | undefined;
    if (name) {
      // (the whole open section, the sundown's dusk included: the scene is under the title all the way down it)
      const p = el.closest<HTMLElement>('.wy-passage')!;
      title = {
        name,
        el,
        passage: p,
        lift: p,
        zone: p.querySelector<HTMLElement>('[data-wy-zone]')!,
        zoneTop: false,
        passTop: false,
        passBottom: false,
        visible: false,
        on: false,
        shown: false,
        holdUntil: 0,
        timer: 0,
        top: 0,
        height: 0,
      };
      titles.push(title);
    }
    // the colophon stands on the night: the light ink, whatever the minute
    const ink: CalmRect['ink'] = el.dataset.groundText === 'night' ? 'light' : 'sky';
    blocks.push({ el, x: 0, y: 0, w: 0, h: 0, fixed: false, title, ink, on: 'sky', near: false, slot: -1, lastY: NaN });
  }

  let still = stillMq.matches;
  let vw = innerWidth;
  let vh = innerHeight;
  const rail = root.querySelector<HTMLElement>('.rail');
  const railInner = root.querySelector<HTMLElement>('.rail__inner');
  const measure = () => {
    still = stillMq.matches;
    vw = innerWidth;
    vh = innerHeight;
    const sy = window.scrollY;
    for (const b of blocks) {
      // (held away from its place: its place is as it was last read)
      if (b.el.hasAttribute('data-held')) continue;
      // words that are not drawn (a caption clipped away on a wide screen) take no haze
      if (b.el.offsetWidth <= 2 || b.el.offsetHeight <= 2) {
        b.w = b.h = 0;
        continue;
      }
      // a title is fixed to the window while the page moves (in the stills it is in the page, and scrolls)
      b.fixed = !!b.title && !still;
      const r = textBox(b.el);
      b.x = r.left;
      // (a title's place while it is up: the pinned top, wherever the page happens to be now)
      b.y = b.fixed ? parseFloat(getComputedStyle(b.el).top) + (r.top - b.el.getBoundingClientRect().top) : r.top + sy;
      b.w = r.width;
      b.h = r.height;
      b.lastY = NaN;
      if (b.title) {
        const pr = b.title.passage.getBoundingClientRect();
        b.title.top = pr.top + sy;
        b.title.height = pr.height;
      }
    }
    // the rail (fixed at 960 px and wider): a rectangle for its lines (the title to the instrument's last line), one
    // for the caption while it names a photograph, and one for the line at its foot, which stands on the land in
    // the land's own ink. Tight to the words, so the Grand Teton behind the rail keeps as much of itself as it can.
    if (hazeOn && rail && railInner && vw >= 960) {
      const box = (els: (HTMLElement | null)[]) => {
        let x0 = Infinity;
        let x1 = 0;
        let y0 = Infinity;
        let y1 = 0;
        for (const k of els) {
          if (!k || !k.offsetHeight) continue;
          // (the instrument by its own box: the words of its closed About have boxes of their own, unseen)
          const r = k.hasAttribute('data-slot') ? k.getBoundingClientRect() : textBox(k);
          if (!r.width) continue;
          x0 = Math.min(x0, r.left);
          x1 = Math.max(x1, r.right);
          y0 = Math.min(y0, r.top);
          y1 = Math.max(y1, r.bottom);
        }
        return y1 > y0 ? { x: x0 - 10, y: y0 - 6, w: x1 - x0 + 20, h: y1 - y0 + 12 } : null;
      };
      const lines = box([railInner.querySelector<HTMLElement>('.rail__title'), ...railInner.querySelectorAll<HTMLElement>('.wy-rail > :not([data-wy-ground-line])')]);
      const now = railInner.querySelector<HTMLElement>('[data-room-now]');
      const caption = box([now && now.dataset.empty === undefined ? now : null]);
      const look = { feather: 46, spread: 1.15, ragged: RAGGED, haze: 0.85, ink: 'sky' as const };
      range.setCalm(SLOT_RAIL, lines ? { ...lines, ...look } : null);
      range.setCalm(SLOT_NOW, caption ? { ...caption, ...look } : null);
      if (groundLine && !groundLine.hidden) {
        const r = textBox(groundLine);
        range.setCalm(SLOT_FOOT, { x: r.left - PAD_X, y: r.top - 18, w: r.width + 2 * PAD_X, h: r.height + 36, feather: 110, spread: 1.6, ragged: RAGGED, ink: 'auto' });
      } else range.setCalm(SLOT_FOOT, null);
    } else {
      range.setCalm(SLOT_RAIL, null);
      range.setCalm(SLOT_NOW, null);
      range.setCalm(SLOT_FOOT, null);
    }
    range.wake();
  };
  let measureQueued = false;
  function measureSoon(): void {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => {
      measureQueued = false;
      measure();
    });
  }

  // which blocks are near the window (so only those are placed each frame)
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const b = blocks.find((x) => x.el === e.target);
        if (b) b.near = e.isIntersecting;
      }
      range.wake();
    },
    { rootMargin: '25% 0px 25% 0px' },
  );
  for (const b of blocks) near.observe(b.el);

  // ---- titles
  const liftTitle = (t: Title, on: boolean) => {
    t.el.toggleAttribute('data-title-up', on);
    t.lift.toggleAttribute('data-title-up', on);
  };
  const hideTitle = (t: Title) => {
    clearTimeout(t.timer);
    if (!t.on) return;
    t.on = false;
    t.el.removeAttribute('data-on');
    if (t.name === 'stretch') showGroundLine();
    // its card and its lift go once it has faded
    t.timer = window.setTimeout(() => {
      if (t.on) return;
      t.el.removeAttribute('data-card');
      liftTitle(t, false);
      range.wake();
    }, FADE_MS + 40);
    range.wake();
  };
  const showTitle = (t: Title) => {
    clearTimeout(t.timer);
    if (!t.on) {
      // one title at the top of the column at a time: the newest (a visitor flinging on meets the next scene's)
      for (const o of titles) if (o !== t && o.on) hideTitle(o);
      if (catHold.held && !catHold.below) catHold.until = 0;
      t.on = true;
      t.shown = true;
      t.holdUntil = performance.now() + FADE_MS + HOLD_MS;
      t.el.setAttribute('data-on', '');
      liftTitle(t, true);
      range.wake();
    }
  };
  let dirDown = true;
  const updateTitle = (t: Title) => {
    if (still) return;
    if (pinTitle) {
      if (pinTitle === t.name) showTitle(t);
      return;
    }
    const now = performance.now();
    // the scene has the whole window, and the page is in the title's zone
    if (t.zoneTop && t.passBottom) return showTitle(t);
    // a fling that never rested in the zone, arriving from above: the title all the same, for its hold
    if (!t.on && !t.shown && dirDown && t.visible && !t.zoneTop) {
      const y = window.scrollY;
      if (t.passTop || (t.top < y && t.top + t.height < y + vh)) showTitle(t);
    }
    if (t.on) {
      const left = t.holdUntil - now;
      clearTimeout(t.timer);
      if (left <= 0) hideTitle(t);
      else t.timer = window.setTimeout(() => updateTitle(t), left + 8);
    }
    // armed again once its passage has left the window altogether
    if (!t.visible && !t.on) t.shown = false;
  };
  const topLine = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        for (const t of titles) {
          if (e.target === t.zone) t.zoneTop = e.isIntersecting;
          else if (e.target === t.passage) t.passTop = e.isIntersecting;
          else continue;
          updateTitle(t);
        }
    },
    { rootMargin: '0px 0px -100% 0px', threshold: 0 },
  );
  const bottomLine = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        for (const t of titles)
          if (e.target === t.passage) {
            t.passBottom = e.isIntersecting;
            updateTitle(t);
          }
    },
    { rootMargin: '-100% 0px 0px 0px', threshold: 0 },
  );
  const inWindow = new IntersectionObserver((entries) => {
    for (const e of entries)
      for (const t of titles)
        if (e.target === t.passage) {
          t.visible = e.isIntersecting;
          updateTitle(t);
        }
  });
  for (const t of titles) {
    topLine.observe(t.zone);
    topLine.observe(t.passage);
    bottomLine.observe(t.passage);
    inWindow.observe(t.passage);
  }

  // ---- the frame: place the blocks from the scroll position (no layout read), keep the titles' cards
  const free: number[] = [];
  for (let i = CALM_SLOTS - 1; i >= SLOT_FIRST; i--) free.push(i);
  const release = (b: Block) => {
    if (b.slot < 0) return;
    range.setCalm(b.slot, null);
    free.push(b.slot);
    b.slot = -1;
    b.lastY = NaN;
  };
  let lastScrollAt = 0;
  let lastY = window.scrollY;
  const tracker = (now: number): boolean => {
    const y = window.scrollY;
    if (y !== lastY) {
      dirDown = y > lastY;
      lastY = y;
      lastScrollAt = now;
    }
    const L = range.layout();
    const k = Math.max(0.7, vh / 1200);
    // the top of the highest ground on the canvas (the Grand's summit stands 5.4 degrees up)
    const bandTop = range.skySafe() ? L.horizonY - 5.6 * L.pxPerDegY : -Infinity;
    for (const b of blocks) {
      const t = b.title;
      // a small block (a divider's one line) takes a small mist, a paragraph a deeper one
      // (a title stands in the sky: a short mist, so the range under it keeps its faces)
      const feather = (t && b.fixed ? 40 : Math.min(FEATHER, 34 + b.h * 0.7)) * k;
      let top = b.fixed ? b.y : b.y - y;
      let want = hazeOn && b.w > 2 && b.h > 2 && (b.fixed ? !!t && (t.on || t.el.hasAttribute('data-title-up')) : b.near);
      if (want && (top + b.h + feather < bandTop || top - feather > vh)) want = false;
      // a title held over the page stands on its card: no haze under a card
      if (want && t && t.el.hasAttribute('data-card')) want = false;
      if (want && b.el === catTitle && b.el.hasAttribute('data-held')) want = false;
      if (!want) {
        release(b);
        continue;
      }
      if (b.slot < 0) {
        if (!free.length) continue;
        b.slot = free.pop()!;
      }
      top = Math.round(top);
      // On the land its words take the land's own ink (dark on the pale sage, pale on the dark ridge or the dusk), so
      // the land is not lifted or darkened for them; above it, the sky's. The change eases, in the page and the scene.
      const on = b.ink === 'sky' && !b.fixed && top + b.h * 0.5 > L.landTopY + 6 ? (`land-${range.landInkAt(b.x - PAD_X, b.x + b.w + PAD_X)}` as const) : 'sky';
      if (on !== b.on) {
        b.on = on;
        if (on === 'sky') b.el.removeAttribute('data-wy-on');
        else b.el.setAttribute('data-wy-on', on);
        b.lastY = NaN;
      }
      if (top !== b.lastY) {
        b.lastY = top;
        // (one line of small capitals: a long low streak of mist, not a patch the size of the line)
        const line = b.h < 40;
        range.setCalm(b.slot, { x: b.x - PAD_X, y: top - PAD_Y, w: b.w + 2 * PAD_X, h: b.h + 2 * PAD_Y, feather, spread: line ? 7 : SPREAD, ragged: line ? 1 : RAGGED, haze: 1, ink: b.on === 'sky' ? b.ink : 'land' });
      }
    }
    // a title that is up while its passage no longer lies under it (the page has run on): its card
    for (const t of titles) {
      if (!t.on || still) continue;
      const b = blocks.find((x) => x.title === t)!;
      const top = t.top - y;
      const under = top + t.height < b.y + b.h + 20 || top > b.y - 20;
      if (under !== t.el.hasAttribute('data-card')) t.el.toggleAttribute('data-card', under);
    }
    // the caterpillar's title is in the page; flung past before its hold has run, it is held at the top of the column
    if (catBlock && catTitle && !still) {
      const top = catBlock.y - y;
      const inWindow = top >= 0 && top + catBlock.h <= vh;
      if (inWindow && !catHold.started) {
        catHold.started = true;
        catHold.until = now + CAT_HOLD_MS;
      }
      if (catHold.started && !catHold.held && !inWindow && now < catHold.until - 250) {
        catHold.held = true;
        // under a passage's title if one is up, never over it
        const up = titles.find((o) => o.on);
        const ub = up && blocks.find((b) => b.title === up);
        catHold.below = !!ub;
        if (ub) catTitle.style.setProperty('--wy-held-top', `${Math.round(ub.y + ub.h + 48)}px`);
        else catTitle.style.removeProperty('--wy-held-top');
        catTitle.removeAttribute('data-out');
        catTitle.setAttribute('data-held', '');
        catHost?.setAttribute('data-title-up', '');
        release(catBlock);
      }
      if (catHold.held && now >= catHold.until && !catHold.out) {
        catHold.out = true;
        catTitle.setAttribute('data-out', '');
        window.setTimeout(() => {
          catTitle!.removeAttribute('data-held');
          catTitle!.removeAttribute('data-out');
          catHost?.removeAttribute('data-title-up');
          catHold.held = catHold.out = false;
          range.wake();
        }, FADE_MS + 40);
      }
      // armed again once the strip has left the window
      if (!catSeen && !catHold.held && now >= catHold.until) catHold.started = false;
    }
    return now - lastScrollAt < 240 || (catHold.held && !catHold.out);
  };
  const catBlock = catTitle ? blocks.find((b) => b.el === catTitle) : undefined;
  const catHold = { started: false, held: false, out: false, below: false, until: 0 };
  range.setTracker(tracker);
  addEventListener(
    'scroll',
    () => {
      lastScrollAt = performance.now();
      range.wake();
    },
    { passive: true },
  );

  // ---- layout changes: read everything again (never in a scroll handler)
  measure();
  addEventListener('resize', measureSoon, { passive: true });
  addEventListener('load', measureSoon);
  stillMq.addEventListener('change', () => {
    for (const t of titles) {
      clearTimeout(t.timer);
      t.on = false;
      t.el.removeAttribute('data-on');
      t.el.removeAttribute('data-card');
      liftTitle(t, false);
    }
    measureSoon();
  });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(measureSoon);
    const scroll = root.querySelector('.scroll');
    if (scroll) ro.observe(scroll);
    if (railInner) ro.observe(railInner);
  }
  document.fonts?.ready.then(measureSoon);
  const lineWords = groundLine?.querySelector<HTMLElement>('[data-wy-line]');
  if (lineWords && coarse) lineWords.textContent = lineWords.dataset.coarse ?? lineWords.textContent;

  // ---- the rail's instrument: mounted when its module exists (it is built separately)
  const dayHost = document.querySelector<HTMLElement>('[data-slot="rail-day"]');
  const dayModules = import.meta.glob('../../lab/_wyoming-day.ts');
  const loadDay = dayModules['../../lab/_wyoming-day.ts'];
  if (dayHost && loadDay) {
    loadDay()
      .then((m) => {
        const create = (m as { createDay?: (host: HTMLElement, opts?: Record<string, unknown>) => DayHandle }).createDay;
        if (!create) return;
        dayHost.setAttribute('data-wy-day', '');
        day = create(dayHost, {});
        if (lastSky) day.setInk(lastSky);
        feedDay(range.stats().instant);
        measureSoon();
      })
      .catch((e) => console.error(e));
  }

  Object.assign(window as unknown as Record<string, unknown>, { __range: range, __ground: ground, __wyBlocks: blocks, __wyTitles: titles });
}
