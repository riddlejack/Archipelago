// The greening passage in the room: the drawn ground (lab/_sand-to-sea-greening.ts) mounted in the greening slot
// (_Greening.astro). One canvas, anchored to the page inside the slot's host and stretched to the window's left edge
// (under the rail, where the same ground goes on), following the window down the slot. Its first sand is the colour
// of the room's ground at the slot's top (the Atlas's sand, published by _ground.ts), warming to the dunes' own as the
// ripples come up; it ends on a beach, and from the beach down the picture is the sea's canvas
// (_sea.ts, which begins there: _sea-field.ts; the shore's shape and sand are shared, lab/_sand-to-sea-greening-glsl.ts). The ground is laid out round what the page holds: the Barcelona row and its label (a band of wet sand, pools
// above and below), the title under the row (a bar of wet sand), the four greenness marks (the valley's right flank).
// Those boxes are measured here on layout changes only, never on scroll.
// The rail's instrument through the passage (the stop for each mark, the bars filling) is _ground.ts's, from the
// same marks. Reduced motion and phones: the passage's still frame. Debug: ?t=<s> pins the clock, ?tier=, ?still,
// ?debug=<n>, ?greening=off (the room's ground alone).
import { mountGreening, PASSAGE_SCREENS, type GreeningLayout } from '../../lab/_sand-to-sea-greening';

/** The one row the passage was laid out round: three photographs, 3:2 each. */
const ONE_ROW = 4.5;

/** No title stands in the passage any more (Jack, October 5: no words on screen while it plays): its box is nowhere, so the ground keeps no bar of wet sand for it. */
const NO_TITLE: [number, number, number, number] = [-9999, -9999, -9, -9];

const room = document.querySelector<HTMLElement>('.room[data-room="sand-to-sea"]');
const host = room?.querySelector<HTMLElement>('[data-sts-slot="greening"]') ?? null;
const pass = host?.parentElement ?? null;
if (room && host && pass && new URLSearchParams(location.search).get('greening') !== 'off') {
  const block = pass.querySelector<HTMLElement>('.sts-bcn')!;
  const row = pass.querySelector<HTMLElement>('.sts-bcn__row')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pageTop = 0;
  let lay: GreeningLayout = { width: innerWidth, left: 0, rail: 0, unit: innerHeight, view: innerHeight, row: [0, 0], title: NO_TITLE };
  // The Barcelona rows (October 28, 2026: two rows, bigger, where there was one row of three): the passage is laid
  // out round the one row it had, so it is made longer by as much as the rows are taller than that row would be at
  // this width, and that stretch is inserted at the one row's foot (the module's heldU): the rain's ground goes on
  // beside the rows, and the greening begins under them as it did. The page's other modules read the stretch from the
  // passage's box (data-ins: from and length in screens, and px; insertOf in the module).
  const cells = [...row.querySelectorAll<HTMLElement>('.sts-bcn__cell')];
  // The water comes up to the photographs' edges (Jack, November 6: "there's now gaps between the water and the
  // photos"): the ground stands clear of it only under the frames and behind the label's words. ?bcnband=wide: the
  // broad band of wet sand round the row and its label, as before.
  const label = block.querySelector<HTMLElement>('.sts-bcn__label');
  const wideBand = new URLSearchParams(location.search).get('bcnband') === 'wide';
  const tightOf = (passTop: number, unit: number): GreeningLayout['tight'] => {
    let x0 = Infinity, x1 = -Infinity;
    for (const c of cells) {
      const r = c.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      x0 = Math.min(x0, r.left);
      x1 = Math.max(x1, r.right);
    }
    if (!isFinite(x0)) return undefined;
    let lb: [number, number, number, number] = [-9999, -9999, -9, -9];
    if (label) {
      const range = document.createRange();
      range.selectNodeContents(label);
      const t = range.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      if (t.width > 0) lb = [t.left, t.right, (t.top - passTop) / unit, (box.bottom - passTop) / unit];
    }
    return { x: [x0, x1], label: lb };
  };
  let extra = -1;
  const measure = () => {
    const Y = window.scrollY;
    const wide = window.innerWidth >= 960;
    const rr = row.getBoundingClientRect();
    const cs = getComputedStyle(row);
    const inner = rr.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const oneRow = (inner - 2 * 12) / ONE_ROW; // whatever the rows are now (the arranging page: tools/arrange)
    const ex = wide ? Math.max(0, Math.round(rr.height - oneRow)) : 0;
    if (ex !== extra) {
      extra = ex;
      pass.style.setProperty('--bcn-extra', `${ex}px`);
    }
    const pr = pass.getBoundingClientRect();
    const unit = (pr.height - ex) / PASSAGE_SCREENS;
    const br = block.getBoundingClientRect();
    const foot = (rr.bottom - pr.top - ex) / unit;
    pageTop = pr.top + Y;
    pass.dataset.ins = ex > 0 ? `${foot.toFixed(4)},${(ex / unit).toFixed(4)},${ex}` : '';
    lay = {
      width: document.documentElement.clientWidth,
      left: host.getBoundingClientRect().left,
      rail: wide ? pr.left : 0,
      unit,
      view: window.innerHeight,
      row: [(br.top - pr.top) / unit, foot],
      ins: ex > 0 ? [foot, ex / unit] : undefined,
      title: NO_TITLE,
      tight: wideBand ? undefined : tightOf(pr.top, unit),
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

  const g = mountGreening(host, {
    getTop: () => pageTop - window.scrollY,
    from,
    layout: () => lay,
    anchored: 0.06,
    ends: 'fade',
    // the rain falls everywhere by itself; the pointer brings none (Jack, October 5)
    pointer: false,
    govern: true,
    reducedMotion: reduced,
  });
  const again = () =>
    requestAnimationFrame(() => {
      measure();
      g.relayout();
    });
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  new IntersectionObserver(([e]) => g.setVisible(e.isIntersecting), { rootMargin: '2px 0px' }).observe(pass);
  (window as unknown as { __stsGreening: unknown }).__stsGreening = { g, layout: () => lay, pageTop: () => pageTop };
}
