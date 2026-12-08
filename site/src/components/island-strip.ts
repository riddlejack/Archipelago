// The island strip's script (IslandStrip.astro): the "you are here" marker under the current island's name, which
// follows the pointer and the keyboard's focus along the strip and springs back (the band's own behaviour,
// components/kit/glide.ts, here also following the current island as the islands page switches it without leaving:
// page.ts marks the current link with aria-current), and the loops, which turn always on the islands page and under a
// pointer in a room. The loops are asked for only once the page is otherwise done (the islands page: once its island
// is up), so they never compete with the island's own files.

const canHover = matchMedia('(hover: hover)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

/** Where the marker stands under an item: the name's own words, or the island when the name is not shown. */
function boxOf(item: HTMLElement): DOMRect {
  const name = item.querySelector<HTMLElement>('.isles__name');
  if (name) {
    const r = document.createRange();
    r.selectNodeContents(name);
    const b = r.getBoundingClientRect();
    if (b.width > 4) return b;
  }
  return (item.querySelector<HTMLElement>('.isles__turn') ?? item).getBoundingClientRect();
}

function wireMarker(row: HTMLElement): void {
  const items = [...row.querySelectorAll<HTMLElement>('[data-isle]')];
  const line = row.querySelector<HTMLElement>('[data-isles-line]');
  if (!line) return;
  const here = (): HTMLElement | null => items.find((a) => a.hasAttribute('aria-current')) ?? null;
  const put = (at: HTMLElement | null): void => {
    if (!at) {
      line.removeAttribute('data-on');
      line.removeAttribute('data-lit');
      return;
    }
    const box = boxOf(at);
    const base = row.getBoundingClientRect();
    const fresh = !line.hasAttribute('data-on');
    if (fresh) line.setAttribute('data-jump', '');
    line.style.setProperty('--x', `${(box.left - base.left).toFixed(2)}px`);
    line.style.setProperty('--y', `${(box.top - base.top).toFixed(2)}px`);
    line.style.setProperty('--w', `${box.width.toFixed(2)}px`);
    line.style.setProperty('--h', `${box.height.toFixed(2)}px`);
    if (fresh) {
      void line.offsetWidth;
      line.removeAttribute('data-jump');
    }
    line.setAttribute('data-on', '');
    line.dataset.at = at.dataset.isle ?? '';
  };
  let over: HTMLElement | null = null;
  const rest = (): void => {
    over = null;
    put(here());
    line.removeAttribute('data-lit');
  };
  const toward = (el: HTMLElement): void => {
    over = el;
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
  // the islands page switches the island in place: the marker goes with the current one (unless a pointer holds it)
  new MutationObserver(() => {
    if (!over) rest();
  }).observe(row, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  const replace = (): void => {
    if (!line.hasAttribute('data-on')) return;
    const at = items.find((a) => a.dataset.isle === line.dataset.at) ?? null;
    line.setAttribute('data-jump', '');
    put(at);
    void line.offsetWidth;
    line.removeAttribute('data-jump');
  };
  rest();
  row.setAttribute('data-live', '');
  document.fonts?.ready.then(replace);
  new ResizeObserver(replace).observe(row);
}

/** The one film of the six turns (tools/ship/nav-turns.mjs: the islands side by side, 240 x 160 each), played by
 *  one hidden video for the whole page, each island's part of every frame drawn into the canvases that want it. Six
 *  films playing at once halved the island's frame rate; one decoder and six small draws a frame did not. */
const TILE: [number, number] = [240, 160];
const wants = new Set<HTMLCanvasElement>();
let film: HTMLVideoElement | null = null;
function player(src: string): HTMLVideoElement {
  if (film) return film;
  const v = document.createElement('video');
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('aria-hidden', 'true');
  v.tabIndex = -1;
  // in the page (a hidden film is not decoded everywhere), a pixel out of the way
  v.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  v.src = src;
  document.body.appendChild(v);
  const draw = (): void => {
    for (const c of wants) {
      const t = Number(c.dataset.tile);
      const g = c.getContext('2d');
      if (!g || !(t >= 0)) continue;
      g.drawImage(v, t * TILE[0], 0, TILE[0], TILE[1], 0, 0, c.width, c.height);
      if (!c.hasAttribute('data-on')) c.setAttribute('data-on', '');
    }
  };
  const rvfc = (v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }).requestVideoFrameCallback?.bind(v);
  if (rvfc) {
    const each = (): void => {
      draw();
      rvfc(each);
    };
    rvfc(each);
  } else {
    const each = (): void => {
      if (!v.paused) draw();
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  }
  film = v;
  return v;
}
function want(src: string, c: HTMLCanvasElement, on: boolean): void {
  if (on) wants.add(c);
  else wants.delete(c);
  const v = on || film ? player(src) : null;
  if (!v) return;
  if (wants.size && v.paused) void v.play().catch(() => undefined);
  else if (!wants.size && !v.paused) v.pause();
}

/** The loops. `always`: each turns from when the page is ready while its strip is shown; `hover`: one turns while a
 *  pointer (or the focus) is on it and stops where it is when it leaves. Never under reduced motion. Nothing loads
 *  before `ready`. */
function wireLoops(nav: HTMLElement, ready: Promise<void>): void {
  const src = nav.dataset.turns;
  if (!src) return;
  const always = nav.dataset.play === 'always';
  const canvases = [...nav.querySelectorAll<HTMLCanvasElement>('canvas[data-tile]')];
  if (always) {
    // only while the strip is shown (the ring's wheel says when it opens and closes: isles:open, isles:close; a strip
    // left out by a switch never plays)
    const shown = (): boolean =>
      typeof nav.checkVisibility === 'function' ? nav.checkVisibility({ visibilityProperty: true } as CheckVisibilityOptions) : nav.offsetParent !== null;
    let isReady = false;
    const all = (): void => {
      const on = isReady && shown() && !reduced.matches;
      for (const c of canvases) want(src, c, on);
    };
    void ready.then(() => {
      isReady = true;
      all();
    });
    nav.addEventListener('isles:open', all);
    nav.addEventListener('isles:close', all);
    reduced.addEventListener('change', all);
    return;
  }
  let armed = false;
  void ready.then(() => (armed = true));
  for (const c of canvases) {
    const item = c.closest<HTMLElement>('[data-isle]');
    if (!item) continue;
    const on = (): void => {
      if (armed && !reduced.matches) want(src, c, true);
    };
    item.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && canHover.matches) on();
    });
    item.addEventListener('focus', on);
    const off = (): void => want(src, c, false);
    item.addEventListener('pointerleave', off);
    item.addEventListener('blur', off);
  }
}

/** When the page is otherwise done: the islands page says so when its island is up (page.ts dispatches
 *  `islands:up`); elsewhere, the load event and an idle moment after it. */
function pageReady(): Promise<void> {
  const idle = (): Promise<void> =>
    new Promise((r) => {
      const ric = (window as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) ric(() => r(), { timeout: 2500 });
      else setTimeout(r, 600);
    });
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise<void>((r) => addEventListener('load', () => r(), { once: true }));
  if (document.querySelector('[data-void]')) {
    return new Promise((r) => {
      let done = false;
      let waiting = false;
      // (November 5, speed) not under the intro film: `islands:up` comes as the island is mounted unseen under it
      // (page/intro.ts), and the turns' film (software-decoded, 1440 x 160 being under the hardware decoder's least
      // size) and its six draws a frame started there, in the film's first second, beside the island's late
      // pipelines. Now AFTER_INTRO_MS after the film has handed over (html[data-intro] gone): started at the hand-over
      // itself, their first draws (the decoder, six canvases' first frames) took the live island's first frames
      // (Australia's worst 50 to 100 ms there).
      const root = document.documentElement;
      const AFTER_INTRO_MS = 1500;
      let held = false;
      const go = (): void => {
        if (done || waiting) return;
        if (root.hasAttribute('data-intro')) {
          waiting = held = true;
          const mo = new MutationObserver(() => {
            if (root.hasAttribute('data-intro')) return;
            mo.disconnect();
            waiting = false;
            go();
          });
          mo.observe(root, { attributes: true, attributeFilter: ['data-intro'] });
          return;
        }
        done = true;
        if (held) setTimeout(() => void idle().then(r), AFTER_INTRO_MS);
        else void idle().then(r);
      };
      addEventListener('islands:up', go, { once: true });
      // a page whose island never comes up (a fault, a picture standing in) still gets its loops
      void loaded.then(() => setTimeout(go, 8000));
    });
  }
  return loaded.then(idle);
}

let wired = false;
export function wireStrips(): void {
  if (wired) return;
  wired = true;
  const ready = pageReady();
  for (const nav of document.querySelectorAll<HTMLElement>('[data-isles]')) {
    const row = nav.querySelector<HTMLElement>('[data-isles-row]');
    if (row) wireMarker(row);
    wireLoops(nav, ready);
  }
}
