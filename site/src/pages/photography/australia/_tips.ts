// One tooltip for the whole Australia room. Anything inside the room carrying data-tip shows it: the light meter's
// numbers, the plan, the chart's swell and sea level, the walk's heights, the valley's clock line. One small box in the
// room's own inks (light paper on a light ground, dark paper on a dark ground, read from the trigger's own ink colour),
// a hairline, 12.5 px text. About 150 ms in, out at once; keyboard focus shows it too. It never takes the pointer
// (pointer-events: none), so it cannot flap a hover under it. In the rail it stays inside the rail's column and below
// the room's title.

const ROOM = '.room[data-room="australia"]';
const DELAY_IN = 150;

let box: HTMLDivElement | null = null;
let current: Element | null = null;
let timer = 0;
let shownAt: { x: number; y: number } | null = null;

const ensure = (): HTMLDivElement => {
  if (box) return box;
  box = document.createElement('div');
  box.className = 'au-tipbox';
  box.setAttribute('role', 'tooltip');
  box.id = 'au-tipbox';
  box.hidden = true;
  document.body.appendChild(box);
  return box;
};

const tipOf = (t: EventTarget | null): Element | null =>
  t instanceof Element ? t.closest(`${ROOM} [data-tip]`) : null;

/** Light text means a dark ground: dark paper. */
const paperFor = (el: Element): 'light' | 'dark' => {
  const c = getComputedStyle(el).color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
  const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
  return lum > 0.55 ? 'dark' : 'light';
};

const place = (el: Element, at: { x: number; y: number } | null) => {
  const b = ensure();
  const tip = el.getAttribute('data-tip');
  if (!tip) return hide();
  b.textContent = tip;
  b.dataset.paper = paperFor(el);
  b.hidden = false;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // the column it may use: inside the rail, the rail's padded column; elsewhere the window less a margin
  const rail = el.closest('.rail__inner');
  let left = 8;
  let right = vw - 8;
  let floor = 8;
  if (rail && vw >= 960) {
    const rr = rail.getBoundingClientRect();
    const cs = getComputedStyle(rail);
    left = rr.left + parseFloat(cs.paddingLeft) - 4;
    right = rr.right - parseFloat(cs.paddingRight) + 4;
    const title = rail.querySelector('.rail__title, .rail__titles');
    if (title) floor = title.getBoundingClientRect().bottom + 4;
  }
  b.style.maxWidth = `${Math.max(160, Math.min(260, right - left))}px`;
  const w = b.offsetWidth;
  const h = b.offsetHeight;
  const ax = at ? at.x : r.left + Math.min(r.width, 60) / 2;
  const x = Math.round(Math.max(left, Math.min(right - w, ax - 24)));
  // below the pointer (or the element), above it when there is no room below; never over the title
  const below = (at ? at.y : r.bottom) + (at ? 18 : 6);
  const above = (at ? at.y - 12 : r.top - 6) - h;
  let y = below + h <= vh - 8 ? below : above;
  y = Math.max(floor, Math.min(vh - 8 - h, y));
  b.style.left = `${x}px`;
  b.style.top = `${Math.round(y)}px`;
  el.setAttribute('aria-describedby', b.id);
};

function hide() {
  window.clearTimeout(timer);
  if (current) current.removeAttribute('aria-describedby');
  current = null;
  shownAt = null;
  if (box) box.hidden = true;
}

const want = (el: Element, at: { x: number; y: number } | null) => {
  if (el === current) return;
  window.clearTimeout(timer);
  const wasShown = !!box && !box.hidden;
  if (current) current.removeAttribute('aria-describedby');
  current = el;
  shownAt = at;
  // moving from one number straight to the next: no second wait
  if (wasShown) place(el, at);
  else timer = window.setTimeout(() => current === el && place(el, shownAt), DELAY_IN);
};

let installed = false;
export function installTips(): void {
  if (installed) return;
  installed = true;
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      const t = tipOf(e.target);
      if (t) want(t, { x: e.clientX, y: e.clientY });
      else if (current) hide();
    },
    { passive: true },
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      // while waiting to show, aim at where the pointer is now
      if (current && box?.hidden && e.pointerType !== 'touch') shownAt = { x: e.clientX, y: e.clientY };
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', hide);
  document.addEventListener('focusin', (e) => {
    const t = tipOf(e.target);
    if (t && (e.target as Element).matches(':focus-visible')) want(t, null);
    else if (current) hide();
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
  // a tap on a number shows its tip (phones have no hover)
  document.addEventListener('click', (e) => {
    const t = tipOf(e.target);
    if (t && (e as PointerEvent).pointerType === 'touch') {
      current = null;
      want(t, null);
    }
  });
  window.addEventListener('scroll', () => current && hide(), { passive: true });
}
