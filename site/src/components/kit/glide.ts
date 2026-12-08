// What travels along a row of links under the pointer (round two, October 23, 2026; the line alone since round three):
// the nav's and the footer's (components/kit/Nav.astro, Footer.astro). A row marked data-glide holds its links
// (data-glide-item) and a line ([data-glide-line]) the script places under one of them. In the nav it rests under the
// page you are on (aria-current) and is the "you are here" marker; it follows the pointer and the keyboard's focus
// along the row, lit (data-lit: --glide-line-lit), and springs back when they leave.
//
// The script only measures and sets four numbers on the line (--x, --y, --w, --h: the words' own box, from the row's
// corner, so a row that wraps on a phone still works); the CSS moves it, on --spring-snap, with the fade over --dur-1,
// its leading end first (the inchworm, November 6: data-dir says which end leads).
// The first time it appears it is placed before it fades in, so it never flies in from the row's start. Pointer only
// under (hover: hover); the keyboard always. Reduced motion: the CSS drops the travel, the script is the same.

const canHover = matchMedia('(hover: hover)');

/** The words' box: the text and the arrow, not the link's padding (the room each side for the focus ring). */
function wordsBox(el: HTMLElement): DOMRect {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect();
}

function wire(row: HTMLElement) {
  const items = [...row.querySelectorAll<HTMLElement>('[data-glide-item]')];
  const line = row.querySelector<HTMLElement>('[data-glide-line]');
  if (!line) return;
  const here = items.find((a) => a.getAttribute('aria-current') === 'page') ?? null;

  const put = (at: HTMLElement | null) => {
    if (!at) {
      line.removeAttribute('data-on');
      line.removeAttribute('data-lit');
      return;
    }
    const box = wordsBox(at);
    const base = row.getBoundingClientRect();
    const fresh = !line.hasAttribute('data-on');
    if (fresh) line.setAttribute('data-jump', ''); // placed, not flown, the first time
    const x = box.left - base.left;
    // the inchworm (Page.astro): the end on the side it travels toward leads
    const was = parseFloat(line.style.getPropertyValue('--x'));
    if (!fresh && Number.isFinite(was) && Math.abs(x - was) > 0.5) line.setAttribute('data-dir', x > was ? 'r' : 'l');
    line.style.setProperty('--x', `${x.toFixed(2)}px`);
    line.style.setProperty('--y', `${(box.top - base.top).toFixed(2)}px`);
    line.style.setProperty('--w', `${box.width.toFixed(2)}px`);
    line.style.setProperty('--h', `${box.height.toFixed(2)}px`);
    if (fresh) {
      void line.offsetWidth;
      line.removeAttribute('data-jump');
    }
    line.setAttribute('data-on', '');
    line.setAttribute('data-at', at.dataset.glideItem ?? '');
  };

  /** Where it stands with nothing under the pointer or the focus. */
  const rest = () => {
    put(here);
    line.removeAttribute('data-lit');
  };
  const toward = (el: HTMLElement) => {
    put(el);
    line.setAttribute('data-lit', '');
  };

  for (const el of items) {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && canHover.matches) toward(el);
    });
    el.addEventListener('focus', () => {
      if (el.matches(':focus-visible')) toward(el);
    });
  }
  row.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !row.contains(document.activeElement)) rest();
  });
  row.addEventListener('focusout', (e) => {
    if (!row.contains(e.relatedTarget as Node | null)) rest();
  });

  // placed where it rests now, and again whenever the words move (the faces arriving, a resize, a switch)
  const replace = () => {
    if (!line.hasAttribute('data-on')) return;
    const at = items.find((a) => a.dataset.glideItem === line.getAttribute('data-at')) ?? null;
    line.setAttribute('data-jump', '');
    put(at);
    void line.offsetWidth;
    line.removeAttribute('data-jump');
  };
  rest();
  row.setAttribute('data-glide-live', '');
  document.fonts?.ready.then(replace);
  new ResizeObserver(replace).observe(row);
}

for (const row of document.querySelectorAll<HTMLElement>('[data-glide]')) wire(row);
