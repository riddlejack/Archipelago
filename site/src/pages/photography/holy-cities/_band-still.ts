// A band's still (November 6, 2026; bead site-50o). The room's grounds that are drawn by script (Jerusalem's stone,
// Rome's fronds, Florence's marble) are each a band laid in the page, the window's height and a margin above and
// below, put back at the window by script every frame or picture. Between two of script's frames the band rides the
// page with the photographs, so a frame that script is late for (a slow laptop, a fling) brings the band's edge into
// the window, and past it the page's own flat ground: the Sepulchre's wall ending in a dark slab with a hard edge,
// the palms' fronds cut on a straight line. Jack: "We do want someone, no matter how shitty a computer, to be able to
// actually use the site without its performance dropping." (2026-10-07-rulings-governor-length-weight:11)
//
// The still is the same ground at rest, painted once while nothing moves, down the band's whole stretch at a few
// pixels to ten CSS px, in canvases laid in the page under the band: it rides the page as the photographs do and is
// never placed by script per scroll frame (the two-rate rule). Each tile is clipped (a rectangle, on the compositor)
// to where the band is not, as of the frame that last placed the band, so the two never double: at rest and on time
// the band covers the window and the still is not seen; on a late frame the window past the band's edge shows the
// same wall or the same fronds, softer and without the candles' flicker or the wind, until the band comes.
//
//   const still = bandStill({ name, parent, before, span, scale, paint });
//   still.show(top, height)   the band's rect on the page now (document px), or still.show(null) when it is put away
//   still.dirty(from, to)     paint these rows again at the next rest (a candle lit, a light kindled)
//   still.relayout()          the page's layout changed: every tile again
//
// The painting waits for the page to have been at rest STILL_MS and takes one tile (or one group of tiles) per idle
// callback, nearest the window first, so it never lands in a scrolling frame. ?bandstill=off leaves the stills out
// (the room exactly as it was); window.__bandStills lists each still's tiles and what it has painted.

export interface BandStillOptions {
  /** for the tools and the DOM: data-hc-still="<name>" */
  name: string;
  /** the band's own parent in the page (`.scroll`) */
  parent: HTMLElement;
  /** the still is put just before this child, so it is drawn under the band and over what is under the band */
  before: () => Node | null;
  /** the stretch of the page the band can show, document px [top, bottom), or null while there is none */
  span: () => [number, number] | null;
  /** the still's pixels to a CSS px */
  scale: () => number;
  /** the tiles' height, CSS px (less than the band's height less nothing: a tile then never holds the whole band) */
  tileH: () => number;
  /** how many tiles one paint call may fill (a GPU band paints a stretch at once): rows [top, top + n * tileH) */
  group?: number;
  /** Paint the document rows [top, top + h) into g (its canvas is the tiles' width by h * k device px; g is clear and
   *  untransformed). 'empty' leaves the tile clear; false tries again at the next rest. */
  paint: (g: CanvasRenderingContext2D, top: number, h: number, k: number, tiles: HTMLCanvasElement[]) => boolean | 'empty';
  /** the band's left edge in the parent, CSS px, and its width */
  box: () => { left: number; width: number; docTop: number };
}

export interface BandStillHandle {
  show(top: number | null, height?: number): void;
  dirty(from: number, to: number): void;
  relayout(): void;
  info(): Record<string, unknown>;
  destroy(): void;
}

const STILL_MS = 260;
const none: BandStillHandle = { show() {}, dirty() {}, relayout() {}, info: () => ({ off: true }), destroy() {} };

/** done: painted for the page as it is; ever: painted at all (a tile waiting to be painted again keeps showing what it
 *  had, which is better than the page's flat ground) */
interface Tile { c: HTMLCanvasElement; g: CanvasRenderingContext2D; top: number; h: number; done: boolean; ever: boolean; clip: string }

const all: { name: string; info: () => Record<string, unknown> }[] = [];
if (typeof window !== 'undefined') (window as unknown as { __bandStills?: () => Record<string, unknown>[] }).__bandStills = () => all.map((s) => ({ name: s.name, ...s.info() }));

export function bandStill(o: BandStillOptions): BandStillHandle {
  if (typeof window === 'undefined' || new URLSearchParams(location.search).get('bandstill') === 'off') return none;
  const wrap = document.createElement('div');
  wrap.setAttribute('aria-hidden', 'true');
  wrap.dataset.hcStill = o.name;
  wrap.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:0;pointer-events:none;';
  let tiles: Tile[] = [];
  let laidFor = '';
  let spanTop = 0;
  let k = 0;
  let tileW = 0;
  let band: [number, number] | null = null;
  let lastScroll = performance.now();
  let idleQ = 0;
  let painted = 0;
  let failed = 0;
  let msMost = 0;
  const group = Math.max(1, o.group ?? 1);

  const place = () => {
    const ref = o.before();
    if (ref && ref.parentNode === o.parent) {
      if (wrap.nextSibling !== ref) o.parent.insertBefore(wrap, ref);
    } else if (!wrap.parentNode) o.parent.prepend(wrap);
  };

  /** lay the tiles for the stretch as it is now (none of them painted) */
  function lay(): void {
    const s = o.span();
    const b = o.box();
    const kk = o.scale();
    const th = Math.max(64, Math.round(o.tileH()));
    const key = s ? `${Math.round(s[0])}|${Math.round(s[1])}|${b.left}|${b.width}|${kk}|${th}` : '';
    if (key === laidFor) return;
    laidFor = key;
    for (const t of tiles) t.c.remove();
    tiles = [];
    if (!s || s[1] - s[0] < 2 || b.width < 2) {
      wrap.style.display = 'none';
      return;
    }
    k = kk;
    tileW = b.width;
    spanTop = s[0];
    wrap.style.display = '';
    wrap.style.left = `${b.left}px`;
    wrap.style.top = `${(s[0] - b.docTop).toFixed(2)}px`;
    wrap.style.width = `${b.width}px`;
    wrap.style.height = `${(s[1] - s[0]).toFixed(2)}px`;
    const cw = Math.max(1, Math.round(b.width * k));
    for (let y = s[0]; y < s[1]; y += th) {
      const h = Math.min(th, s[1] - y);
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = Math.max(1, Math.round(h * k));
      c.style.cssText = `position:absolute;left:0;top:${(y - s[0]).toFixed(2)}px;width:${b.width}px;height:${h.toFixed(2)}px;display:block;visibility:hidden`;
      wrap.appendChild(c);
      tiles.push({ c, g: c.getContext('2d')!, top: y, h, done: false, ever: false, clip: '' });
    }
    band = band ? [band[0], band[1]] : null;
    clipAll();
  }

  /** Each tile shows only where the band is not (and only once painted). A tile is shorter than the band, so it is
   *  outside it, inside it, or across one of its edges. */
  function clipAll(): void {
    for (const t of tiles) {
      let clip: string;
      if (!t.ever) clip = 'hide';
      else if (!band || t.top + t.h <= band[0] || t.top >= band[1]) clip = '';
      else if (t.top >= band[0] && t.top + t.h <= band[1]) clip = 'hide';
      else if (t.top < band[0]) clip = `inset(0 0 ${(t.top + t.h - band[0]).toFixed(2)}px 0)`;
      else clip = `inset(${(band[1] - t.top).toFixed(2)}px 0 0 0)`;
      if (clip === t.clip) continue;
      t.clip = clip;
      t.c.style.visibility = clip === 'hide' ? 'hidden' : '';
      t.c.style.clipPath = clip === 'hide' ? '' : clip;
    }
  }

  const resting = () => performance.now() - lastScroll >= STILL_MS && !document.hidden;
  const hasIdle = typeof window.requestIdleCallback === 'function';
  const idle = (f: () => void): number => (hasIdle ? window.requestIdleCallback(f, { timeout: 1500 }) : window.setTimeout(f, 120));
  const unidle = (q: number) => (hasIdle ? window.cancelIdleCallback(q) : window.clearTimeout(q));

  function step(): void {
    idleQ = 0;
    place();
    lay();
    const todo = tiles.filter((t) => !t.done);
    if (!todo.length) return;
    if (!resting()) {
      schedule();
      return;
    }
    // nearest the window first
    const mid = window.scrollY + window.innerHeight / 2;
    todo.sort((a, b) => Math.abs(a.top + a.h / 2 - mid) - Math.abs(b.top + b.h / 2 - mid));
    const first = todo[0];
    const i0 = tiles.indexOf(first);
    // a group: this tile and the next ones down that still want painting, as far as `group`
    const run = [first];
    for (let i = i0 + 1; i < tiles.length && run.length < group && !tiles[i].done; i++) run.push(tiles[i]);
    const top = run[0].top;
    const h = run.reduce((s, t) => s + t.h, 0);
    const a = performance.now();
    let res: boolean | 'empty' = false;
    if (run.length === 1) {
      first.g.setTransform(1, 0, 0, 1, 0, 0);
      first.g.clearRect(0, 0, first.c.width, first.c.height);
      res = o.paint(first.g, top, h, k, [first.c]);
    } else {
      // (one paint for the group, into a scratch canvas, handed out to the tiles)
      const sc = document.createElement('canvas');
      sc.width = run[0].c.width;
      sc.height = run.reduce((s, t) => s + t.c.height, 0);
      const sg = sc.getContext('2d')!;
      res = o.paint(sg, top, h, k, run.map((t) => t.c));
      if (res === true) {
        let y = 0;
        for (const t of run) {
          t.g.setTransform(1, 0, 0, 1, 0, 0);
          t.g.clearRect(0, 0, t.c.width, t.c.height);
          t.g.drawImage(sc, 0, y, sc.width, t.c.height, 0, 0, t.c.width, t.c.height);
          y += t.c.height;
        }
      }
      sc.width = sc.height = 0;
    }
    msMost = Math.max(msMost, performance.now() - a);
    if (res === false) {
      failed++;
      schedule(600);
      return;
    }
    for (const t of run) {
      if (res === 'empty') {
        t.g.setTransform(1, 0, 0, 1, 0, 0);
        t.g.clearRect(0, 0, t.c.width, t.c.height);
      }
      t.done = true;
      t.ever = true;
    }
    painted += run.length;
    clipAll();
    schedule();
  }
  function schedule(delay = 0): void {
    if (idleQ) return;
    if (delay) idleQ = window.setTimeout(() => { idleQ = 0; schedule(); }, delay);
    else idleQ = idle(step);
  }

  const onScroll = () => {
    lastScroll = performance.now();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const entry = { name: o.name, info: () => handle.info() };
  all.push(entry);

  const handle: BandStillHandle = {
    show(top, height = 0) {
      // (a stretch not laid yet, or laid at another scale or width: lay it again at the next rest)
      if (!idleQ && (!tiles.length || o.scale() !== k || Math.abs(o.box().width - tileW) > 0.5)) schedule();
      const b: [number, number] | null = top === null ? null : [top, top + height];
      if (b && band && Math.abs(b[0] - band[0]) < 0.01 && Math.abs(b[1] - band[1]) < 0.01) return;
      if (!b && !band) return;
      band = b;
      clipAll();
    },
    dirty(from, to) {
      let any = false;
      for (const t of tiles) {
        if (t.top + t.h <= from || t.top >= to || !t.done) continue;
        t.done = false;
        any = true;
      }
      if (any) schedule();
    },
    relayout() {
      laidFor = '';
      schedule();
    },
    info: () => ({
      tiles: tiles.length,
      painted: tiles.filter((t) => t.done).length,
      paints: painted,
      failed,
      msMost: Math.round(msMost * 10) / 10,
      px: k,
      megapixels: Math.round(tiles.reduce((s, t) => s + t.c.width * t.c.height, 0) / 1e4) / 100,
      span: tiles.length ? [Math.round(spanTop), Math.round(tiles[tiles.length - 1].top + tiles[tiles.length - 1].h)] : null,
      band,
      shown: tiles.filter((t) => t.c.style.visibility !== 'hidden').map((t) => Math.round(t.top)),
    }),
    destroy() {
      if (idleQ) {
        unidle(idleQ);
        window.clearTimeout(idleQ); // (a delayed one is a timeout)
      }
      window.removeEventListener('scroll', onScroll);
      all.splice(all.indexOf(entry), 1);
      wrap.remove();
    },
  };
  schedule();
  return handle;
}
