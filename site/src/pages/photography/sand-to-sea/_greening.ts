// The greening passage in the room: the drawn ground (lab/_sand-to-sea-greening.ts) mounted in the greening slot
// (_Greening.astro). One canvas, anchored to the page inside the slot's host and stretched to the window's left edge
// (under the rail, where the same ground goes on), following the window down the slot. Its first sand is the colour
// of the room's ground at the slot's top (the Atlas's sand, published by _ground.ts), warming to the dunes' own as the
// ripples come up; its last 0.4 of a screen fades to nothing over the room's own ground (_greening-field.ts), so its
// foot is Mallorca's sea. The ground is laid out round what the page holds: the Barcelona row and its label (a band of wet sand, pools
// above and below), the title under the row (a bar of wet sand), the four greenness marks (the valley's right flank).
// Those boxes are measured here on layout changes only, never on scroll. The pointer brings a drift of rain.
// The rail's instrument through the passage (the stop for each mark, the bars filling) is _ground.ts's, from the
// same marks. Reduced motion and phones: the passage's still frame. Debug: ?t=<s> pins the clock, ?tier=, ?still,
// ?debug=<n>, ?greening=off (the room's ground alone).
import { mountGreening, mountGreeningTitle, PASSAGE_SCREENS, WORDS, type GreeningLayout } from '../../lab/_sand-to-sea-greening';

const room = document.querySelector<HTMLElement>('.room[data-room="sand-to-sea"]');
const host = room?.querySelector<HTMLElement>('[data-sts-slot="greening"]') ?? null;
const pass = host?.parentElement ?? null;
if (room && host && pass && new URLSearchParams(location.search).get('greening') !== 'off') {
  const block = pass.querySelector<HTMLElement>('.sts-bcn')!;
  const row = pass.querySelector<HTMLElement>('.sts-bcn__row')!;
  const title = pass.querySelector<HTMLElement>('[data-sts-greening-title]')!;
  const heading = title.querySelector<HTMLElement>('h2')!;
  const readout = title.querySelector<HTMLElement>('[data-readout]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let pageTop = 0;
  let titleCtl: { reset(): void; rest(seconds: number): boolean; forget(): void } | null = null;
  let headTop = 0;
  let headH = 0;
  // where a held title may stand (page y): under the Barcelona row, over the passage, short of Mallorca's label
  let rowFoot = 0;
  let passFoot = 0;
  let titleH = 0;
  let lay: GreeningLayout = { width: innerWidth, left: 0, rail: 0, unit: innerHeight, view: innerHeight, row: [0, 0], title: [0, 0, 0, 0] };
  const measure = () => {
    const wasHeld = title.classList.contains('is-held');
    const was = headTop;
    title.classList.remove('is-held');
    const Y = window.scrollY;
    const pr = pass.getBoundingClientRect();
    const unit = pr.height / PASSAGE_SCREENS;
    const br = block.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    const hr = heading.getBoundingClientRect();
    // the title's text: the extent of its lines
    const rg = document.createRange();
    rg.selectNodeContents(title);
    const tr = rg.getBoundingClientRect();
    pageTop = pr.top + Y;
    headTop = hr.top + Y;
    headH = hr.height;
    rowFoot = rr.bottom + Y;
    passFoot = pr.bottom + Y;
    titleH = title.getBoundingClientRect().height;
    if (Math.abs(headTop - was) > 1) titleCtl?.reset();
    else if (wasHeld) title.classList.add('is-held');
    title.style.setProperty('--sts-held-left', `${title.getBoundingClientRect().left}px`);
    lay = {
      width: document.documentElement.clientWidth,
      left: host.getBoundingClientRect().left,
      rail: window.innerWidth >= 960 ? pr.left : 0,
      unit,
      view: window.innerHeight,
      row: [(br.top - pr.top) / unit, (rr.bottom - pr.top) / unit],
      title: [tr.left, tr.right, (tr.top - pr.top) / unit, (tr.bottom - pr.top) / unit],
    };
  };
  measure();

  // the room's ground at the slot's top (_ground.ts publishes it on the slot's gap): the passage's first sand is that
  // colour, so the hand-over is one colour and the ripples come up in it
  const gap = pass.closest<HTMLElement>('.ground-gap');
  let fromKey = '';
  let fromRGB: [number, number, number] | null = null;
  const from = () => {
    const k = gap?.dataset.stsFrom ?? '';
    if (k !== fromKey) {
      fromKey = k;
      const v = k.split(',').map(Number);
      fromRGB = v.length === 3 && v.every(isFinite) ? [v[0], v[1], v[2]] : null;
    }
    return fromRGB;
  };

  let lastHour = -1;
  const g = mountGreening(host, {
    getTop: () => pageTop - window.scrollY,
    from,
    layout: () => lay,
    anchored: 0.06,
    ends: 'fade',
    pointer: true,
    govern: true,
    reducedMotion: reduced,
    onFrame: (r) => {
      const h = Math.floor(r.hour);
      if (readout && h !== lastHour) {
        lastHour = h;
        readout.textContent = WORDS.readout(h, r.inches);
      }
    },
  });
  if (readout && !readout.textContent) readout.textContent = WORDS.readout(Math.floor(g.readout().hour), g.readout().inches);
  const again = () =>
    requestAnimationFrame(() => {
      measure();
      g.relayout();
    });
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  new IntersectionObserver(([e]) => {
    g.setVisible(e.isIntersecting);
    if (!e.isIntersecting) titleCtl?.forget();
  }, { rootMargin: '2px 0px' }).observe(pass);
  titleCtl = mountGreeningTitle(
    title,
    () => {
      const y = window.scrollY + 0.16 * window.innerHeight; // the held title's top (the page's .is-held: top 16vh)
      return { top: headTop - window.scrollY, height: headH, clear: y > rowFoot + 8 && y + titleH < passFoot + 20 };
    },
    reduced || window.innerWidth < 960,
  );
  // The page at rest (no scroll for REST_MS) with the passage over at least half the window and its title not yet seen
  // on this visit (flung past its place, or come to from below): the title comes up held at the head of the column
  // for REST_S, where that place is clear of the Barcelona row and of Mallorca (mountGreeningTitle's rest()).
  const REST_MS = 140, REST_S = 1.5;
  let restT = 0;
  window.addEventListener('scroll', () => {
    clearTimeout(restT);
    restT = window.setTimeout(() => {
      const y = window.scrollY, vh = window.innerHeight;
      const share = (Math.min(y + vh, passFoot) - Math.max(y, pageTop)) / vh;
      if (share >= 0.5) titleCtl?.rest(REST_S);
    }, REST_MS);
  }, { passive: true });
  (window as unknown as { __stsGreening: unknown }).__stsGreening = { g, layout: () => lay, pageTop: () => pageTop };
}
