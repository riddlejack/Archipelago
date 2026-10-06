// The living sea in the room: the ground of the Mallorca and Cinque Terre acts and the room's ending
// (lab/_sand-to-sea-sea.ts, laid out by _sea-field.ts, mounted by _Sea.astro). One canvas in a host beside the room's
// ground layer (under the rail and the column, never over a photograph or a word), from the greening's beach to the foot of
// the ending, anchored to the page and following the window down it. Its top is the beach face the greening's ground
// ends on (the same sand, drawn here down to the waterline), then the swash, the shallows and the open sea, one water; under its foot the colophon stands on the colour the
// ending settles to (the foot's colour now while the sun goes down, then the blue hour's), a plain layer here.
// The rail's caption slot: the replayed wind while the window is on the Mallorca water and the sun's height in the
// ending, while no photograph is named there. The ending's title is held for its reading time after a fling, and
// "Back to the lighthouse" comes up at the blue hour. The pointer leaves a wake on the water and a click drops a stone
// (components/room/water-sim.ts); the photographs' boxes are its walls.
// Pixel ratio: see RATIO. Reduced motion, phones and the governor's last tier: still water in each stretch's colours,
// the ending a still at a low sun. Nothing is drawn while the sea is off screen or the page is hidden.
// Debug: ?sea=off, ?t=<s> pins the clock (and the ending's), ?sun=<degrees>, ?beam=<0..1>, ?seapx=<ratio>, ?tier=,
// ?still, ?perf.
import { mountSea, mountSeaTitle, SEA_FOOT, WORDS } from '../../lab/_sand-to-sea-sea';
import { measureSea, type SeaMeasure } from './_sea-field';

/** Canvas px per CSS px behind the photographs (the ending and the lighthouse stretch take the device's, up to 2).
 *  The device's own everywhere since October 5, 2026: at 1.5 on a 2x screen the water behind the galleries was
 *  drawn a third soft (Jack noticed it), and the canvas was resized mid-scroll at each change of stretch.
 *  The governor still steps it down if frames run long. 1.5 is the old value, if the galleries stutter. */
const RATIO = 2;

const room = document.querySelector<HTMLElement>('.room[data-room="sand-to-sea"]');
const first = room ? measureSea(room) : null;
if (room && first && new URLSearchParams(location.search).get('sea') !== 'off') {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const end = room.querySelector<HTMLElement>('[data-sts-sea-end]')!;
  const title = end.querySelector<HTMLElement>('[data-sts-sea-title]')!;
  const back = end.querySelector<HTMLElement>('[data-sts-sea-back]');
  const sunEl = end.querySelector<HTMLElement>('[data-sts-sea-sun]');
  const readout = room.querySelector<HTMLElement>('[data-sts-sea-readout]');
  const colophon = room.querySelector<HTMLElement>('.sts-colophon');

  const host = document.createElement('div');
  host.className = 'sts-sea';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;left:0;right:0;z-index:0;pointer-events:none;overflow:hidden';
  const foot = document.createElement('div');
  foot.className = 'sts-sea-foot';
  foot.setAttribute('aria-hidden', 'true');
  foot.style.cssText = `position:absolute;left:0;right:0;bottom:0;z-index:0;pointer-events:none;background:${SEA_FOOT}`;
  const ground = room.querySelector('.sts-ground') ?? room.querySelector('.room-rise') ?? room.firstElementChild!;
  ground.after(host, foot);

  let M: SeaMeasure = first;
  // The photographs the water is left out under: all of them, whatever their arrival state (in this room a photograph
  // is opaque from its first frame: _SandToSea.astro switches the skeleton's arrival fade off).
  const arrived = new WeakSet<HTMLElement>();
  const here = (_a: HTMLElement | null) => true;
  const cut = () => {
    M.layout.photos = M.photos.filter((p) => here(p.arrive)).map((p) => p.box);
  };
  cut();
  let roomTop = 0;
  const place = () => {
    const rr = room.getBoundingClientRect();
    roomTop = rr.top + window.scrollY;
    host.style.top = `${M.top - roomTop}px`;
    host.style.height = `${M.layout.length}px`;
    foot.style.top = `${M.bottom - roomTop - 1}px`;
    title.style.setProperty('--sts-held-left', `${M.heading.left}px`);
  };
  place();

  // the caption slot's line: which stretch the window's middle is on (read from the scroll position, no layout)
  let line = '', shown = '', lastWind = '', lastSun = '', lastFoot = '', lastBlue = false, lastInk = '';
  const show = () => {
    if (!readout) return;
    const s = room.dataset.active === undefined ? line : '';
    if (s !== shown) { shown = s; readout.textContent = s; }
  };
  const lumHex = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const MUTED = lumHex('#a8a39a');

  const sea = mountSea(host, {
    getTop: () => M.top - window.scrollY,
    layout: () => M.layout,
    anchored: 0.12,
    fade: true,
    ratio: RATIO,
    pointer: true,
    govern: true,
    reducedMotion: reduced,
    onFrame: (r) => {
      const mid = window.scrollY + M.layout.view / 2 - M.top;
      const endR = M.layout.regimes[M.layout.regimes.length - 1];
      const kind = mid < 0 ? '' : (M.layout.regimes.find((g) => mid >= g.from && mid < g.to)?.kind ?? '');
      const sn = WORDS.sun(r.alt);
      if (sn !== lastSun) { lastSun = sn; if (sunEl) sunEl.textContent = sn; }
      const onEnd = window.scrollY + M.layout.view - M.top > endR.from + 0.4 * M.layout.view;
      let l = '';
      if (onEnd) l = sn;
      else if (kind === 'mallorca') {
        const w = WORDS.wind(r.hour, r.mph, r.from, r.gust);
        if (w !== lastWind) lastWind = w;
        l = lastWind;
      }
      if (l !== line) { line = l; show(); }
      // under the sea's foot: the foot's colour now (the colophon stands on it), and inks that read on it
      if (r.foot !== lastFoot) {
        lastFoot = r.foot;
        foot.style.background = r.foot;
        const ink = (MUTED + 0.05) / (lumHex(r.foot) + 0.05) >= 4.8 ? '' : 'white';
        if (colophon && ink !== lastInk) {
          lastInk = ink;
          for (const k of ['--ink', '--ink-muted']) { if (ink) colophon.style.setProperty(k, '#ffffff'); else colophon.style.removeProperty(k); }
        }
      }
      if (r.blueHour !== lastBlue) { lastBlue = r.blueHour; back?.classList.toggle('is-on', r.blueHour); }
    },
  });
  if (sunEl && !sunEl.textContent) sunEl.textContent = WORDS.sun(sea.readout().alt);
  // the still ending (reduced motion, phones) never reaches the blue hour: the way back is there from the start
  if (reduced || window.innerWidth < 960) back?.classList.add('is-on');
  new MutationObserver(show).observe(room, { attributes: true, attributeFilter: ['data-active'] });

  // Held (after a fling past it) only below the last photograph, never over one. A fling to the page's foot leaves it
  // over the colophon's place: the colophon waits, unseen, until the title has had its time, then comes up.
  const heldBox = () => {
    const e = M.layout.regimes[M.layout.regimes.length - 1], c = M.layout.calm;
    const y = window.scrollY + 0.17 * window.innerHeight - M.top; // the held title's top (.is-held: top 17vh), sea px
    return { y, foot: y + (c ? c[3] - c[2] : 0), e };
  };
  const titleCtl = mountSeaTitle(
    title,
    () => {
      const h = heldBox();
      return { top: M.heading.top - window.scrollY, height: M.heading.height, clear: h.y > h.e.from + 12 };
    },
    reduced || window.innerWidth < 960,
  );
  let waiting = false;
  const wait = () => {
    const h = heldBox();
    const w = title.classList.contains('is-held') && h.foot > h.e.to - 24;
    if (w !== waiting) { waiting = w; colophon?.classList.toggle('is-waiting', w); }
  };
  new MutationObserver(wait).observe(title, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('scroll', () => { if (waiting || title.classList.contains('is-held')) wait(); }, { passive: true });
  let rz = 0;
  const again = () => {
    clearTimeout(rz);
    rz = window.setTimeout(() => {
      const was = M.heading.top - M.top;
      const m = measureSea(room);
      if (!m) return;
      M = m;
      cut();
      place();
      sea.relayout();
      if (Math.abs(M.heading.top - M.top - was) > 1) titleCtl.reset();
    }, 60);
  };
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  // a photograph has finished arriving: its box is cut from the water (the layout object is the mounted sea's own)
  const settle = (a: HTMLElement) => {
    if (arrived.has(a)) return;
    arrived.add(a);
    cut();
    sea.update();
  };
  room.addEventListener('transitionend', (e) => {
    const a = e.target as HTMLElement;
    if (e.propertyName === 'transform' && a.dataset?.arrive === 'in') settle(a);
  });
  new MutationObserver((ms) => {
    for (const m of ms) {
      const a = m.target as HTMLElement;
      if (a.dataset.arrive === 'in') window.setTimeout(() => settle(a), 2400);
    }
  }).observe(room, { attributes: true, attributeFilter: ['data-arrive'], subtree: true });
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  new IntersectionObserver(([e]) => sea.setVisible(e.isIntersecting), { rootMargin: '40px 0px' }).observe(host);
  (window as unknown as { __stsSea: unknown }).__stsSea = { sea, measure: () => M };
}
