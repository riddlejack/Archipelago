// The ring's script (IslandRing.astro): open and close, the wheel kept inside the window, the keys. Its loops are the
// strip's (island-strip.ts wires every [data-isles] with data-play="always"; they are asked for once the page is ready).

const canHover = matchMedia('(hover: hover)');
/** The pointer may leave the control and the ring for this long (ms) before the ring closes. */
const GRACE = 280;

function wire(ring: HTMLElement): void {
  const open = ring.querySelector<HTMLButtonElement>('[data-ring-open]');
  const wheel = ring.querySelector<HTMLElement>('[data-ring-wheel]');
  if (!open || !wheel) return;
  const isles = [...wheel.querySelectorAll<HTMLAnchorElement>('[data-isle]')];
  let timer = 0;
  let shown = false;
  /** the wheel's middle over the control, kept inside the window's sides */
  const place = (): void => {
    const cs = getComputedStyle(ring);
    const r = parseFloat(cs.getPropertyValue('--ring-r')) || 168;
    const disc = parseFloat(cs.getPropertyValue('--disc')) || 132;
    const box = ring.getBoundingClientRect();
    const ctl = open.getBoundingClientRect();
    const half = r + disc / 2 + 16;
    const narrow = innerWidth < 720;
    const want = narrow ? innerWidth / 2 : ctl.left + ctl.width / 2;
    const x = Math.min(innerWidth - half, Math.max(half, want));
    wheel.style.setProperty('--cx', `${(x - box.left).toFixed(1)}px`);
  };
  const show = (focus: HTMLElement | null = null): void => {
    clearTimeout(timer);
    if (!shown) {
      shown = true;
      place();
      wheel.hidden = false;
      void wheel.offsetWidth;
      wheel.setAttribute('data-open', '');
      open.setAttribute('aria-expanded', 'true');
      document.documentElement.setAttribute('data-ring-open', ''); // what stands where the ring opens steps back
      wheel.dispatchEvent(new Event('isles:open'));
    }
    focus?.focus();
  };
  const hide = (back = false): void => {
    clearTimeout(timer);
    if (!shown) return;
    shown = false;
    wheel.removeAttribute('data-open');
    open.setAttribute('aria-expanded', 'false');
    document.documentElement.removeAttribute('data-ring-open');
    const was = wheel;
    setTimeout(() => {
      if (shown) return;
      was.hidden = true;
      was.dispatchEvent(new Event('isles:close'));
    }, 220);
    if (back) open.focus();
  };
  const later = (): void => {
    clearTimeout(timer);
    timer = window.setTimeout(() => hide(), GRACE);
  };
  const current = (): HTMLElement => isles.find((a) => a.hasAttribute('aria-current')) ?? isles[0];

  for (const el of [open, wheel]) {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && canHover.matches) show();
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && canHover.matches) later();
    });
  }
  open.addEventListener('click', () => {
    if (shown && !canHover.matches) hide();
    else show();
  });
  open.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      show(current());
    }
  });
  wheel.addEventListener('keydown', (e) => {
    const i = isles.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hide(true);
    } else if (i >= 0 && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      isles[(i + step + isles.length) % isles.length].focus();
    }
  });
  ring.addEventListener('focusout', (e) => {
    if (!ring.contains(e.relatedTarget as Node | null)) hide();
  });
  document.addEventListener('click', (e) => {
    if (shown && !ring.contains(e.target as Node)) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (shown && e.key === 'Escape') hide(ring.contains(document.activeElement));
  });
  // a choice closes it (on the islands page the page switches in place; a room's link leaves)
  for (const a of isles) a.addEventListener('click', () => hide());
  // the current island's name in the bar follows the islands page's switch
  const hereName = ring.querySelector<HTMLElement>('.ring__here-name');
  const hereImg = ring.querySelector<HTMLImageElement>('.ring__here-turn img');
  const sync = (): void => {
    const at = current();
    // (its markup: on the islands page the place and the room's name, one of them shown, IslandRing.astro)
    const name = at.querySelector('.ring__name')?.innerHTML;
    if (hereName && name && hereName.innerHTML !== name) hereName.innerHTML = name;
    const src = at.querySelector('img')?.getAttribute('src')?.replace('/turn.webp', '/turn-120.webp');
    if (hereImg && src && hereImg.getAttribute('src') !== src) hereImg.src = src;
  };
  sync();
  new MutationObserver(sync).observe(wheel, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  addEventListener('resize', () => shown && place(), { passive: true });
}

let wired = false;
export function wireRings(): void {
  if (wired) return;
  wired = true;
  for (const ring of document.querySelectorAll<HTMLElement>('[data-ring]')) wire(ring);
}
