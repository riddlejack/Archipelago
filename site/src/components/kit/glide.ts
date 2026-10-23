// What travels along a row of links under the pointer (round two, October 23, 2026): the nav's and the footer's
// (components/kit/Nav.astro, Footer.astro). A row marked data-glide holds its links (data-glide-item) and up to two
// drawn things the script places under or behind one of them:
//   [data-glide-line]  a line under the words. In the nav it rests under the page you are on (aria-current) and is
//                      the "you are here" marker; under ?hover=a (the default) it follows the pointer and the
//                      keyboard's focus along the row and springs back when they leave.
//   [data-glide-fill]  a quiet fill behind the words; under ?hover=c it follows the pointer instead, and the line
//                      stays at rest.
// Under ?hover=b neither travels: the row's CSS fades and softens the names that are not under the pointer.
//
// The script only measures and sets four numbers on each drawn thing (--x, --y, --w, --h: the words' own box, from
// the row's corner, so a row that wraps on a phone still works); the CSS moves it, on --spring-snap, with the fade over --dur-1. The first time a thing appears it
// is placed before it fades in, so it never flies in from the row's start. Pointer only under (hover: hover); the
// keyboard always. Reduced motion: the CSS drops the travel, the script is the same.

const canHover = matchMedia('(hover: hover)');

function mode(): string {
  const h = document.documentElement.getAttribute('data-hover');
  return h === 'b' || h === 'c' ? h : 'a';
}

/** The words' box: the text and the arrow, not the link's padding (the room each side for the focus ring). */
function wordsBox(el: HTMLElement): DOMRect {
  const r = document.createRange();
  r.selectNodeContents(el);
  return r.getBoundingClientRect();
}

function wire(row: HTMLElement) {
  const items = [...row.querySelectorAll<HTMLElement>('[data-glide-item]')];
  const line = row.querySelector<HTMLElement>('[data-glide-line]');
  const fill = row.querySelector<HTMLElement>('[data-glide-fill]');
  const here = items.find((a) => a.getAttribute('aria-current') === 'page') ?? null;

  const put = (thing: HTMLElement | null, at: HTMLElement | null) => {
    if (!thing) return;
    if (!at) {
      thing.removeAttribute('data-on');
      return;
    }
    const box = wordsBox(at);
    const base = row.getBoundingClientRect();
    const fresh = !thing.hasAttribute('data-on');
    if (fresh) thing.setAttribute('data-jump', ''); // placed, not flown, the first time
    thing.style.setProperty('--x', `${(box.left - base.left).toFixed(2)}px`);
    thing.style.setProperty('--y', `${(box.top - base.top).toFixed(2)}px`);
    thing.style.setProperty('--w', `${box.width.toFixed(2)}px`);
    thing.style.setProperty('--h', `${box.height.toFixed(2)}px`);
    if (fresh) {
      void thing.offsetWidth;
      thing.removeAttribute('data-jump');
    }
    thing.setAttribute('data-on', '');
    thing.setAttribute('data-at', at.dataset.glideItem ?? '');
  };

  /** Where everything stands with nothing under the pointer or the focus. */
  const rest = () => {
    put(line, here);
    put(fill, null);
  };
  const toward = (el: HTMLElement) => {
    const m = mode();
    if (m === 'a') put(line, el);
    if (m === 'c') put(fill, el);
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
    for (const t of [line, fill]) {
      if (!t?.hasAttribute('data-on')) continue;
      const at = items.find((a) => a.dataset.glideItem === t.getAttribute('data-at')) ?? null;
      t.setAttribute('data-jump', '');
      put(t, at);
      void t.offsetWidth;
      t.removeAttribute('data-jump');
    }
  };
  rest();
  row.setAttribute('data-glide-live', '');
  document.fonts?.ready.then(replace);
  new ResizeObserver(replace).observe(row);
}

for (const row of document.querySelectorAll<HTMLElement>('[data-glide]')) wire(row);
