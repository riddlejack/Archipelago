// A mouse wheel, eased (every room; mounted once by room-client.ts). Jack, October 29, 2026: a trackpad was fine, but a mouse wheel in the High Places room stuttered once a photo opened. A wheel turns in notches: each moves the page a
// hundred px or so in one frame, and everything the rooms draw from the scroll (High places' opening photograph growing
// to the window, the climb, the dunes, the nave) jumps with it, where a trackpad's stream moves them a few px a frame.
//
// So a notch is not left to the browser: the page is eased to where the notches add up to, each frame closing
// 1 - exp(-dt / TAU) of what is left (within half a px in about a quarter of a second). The page itself moves, by
// scrollTo, so everything still moves with the page or stays fixed to the window, as the two-rate rule asks: nothing
// is drawn ahead of or behind the scroll. A trackpad is left alone, and so is everything else that scrolls:
//   - what is a notch: a wheel in lines or pages (deltaMode, Firefox), or a whole-number step after a pause of
//     PAUSE_MS, or the same size as the step before (a wheel spun repeats its step). A trackpad's stream is fractional
//     and varies from event to event; one fractional step within TRACKPAD_MS marks the input as a trackpad's.
//   - a wheel a room has already cancelled (Wyoming's arrival, Meteora's rock: their short holds) is theirs: this
//     listens after theirs (it is added once the page has loaded) and leaves any cancelled event alone.
//   - a wheel over something that scrolls itself in that direction (the rail, a panel, a dialog) is its own.
//   - the moment anything else moves the page (a key, the scrollbar, a trackpad, a room's own scrollTo, an anchor),
//     the easing lets go.
// Off under reduced motion (the notch then moves the page at once, as it always did). ?wheel=native: off.
// Debug: window.__wheelEase.state().

const TAU = 0.075;
const PAUSE_MS = 40;
const TRACKPAD_MS = 400;
const LINE_PX = 40;

export function easeWheel(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { __wheelEase?: unknown };
  if (w.__wheelEase) return;
  if (new URLSearchParams(location.search).get('wheel') === 'native') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let target: number | null = null;
  /** where this last put the page (to tell whether anything else has moved it since) */
  let set = -1;
  let raf = 0;
  let lastT = 0;
  let lastAt = -1e9;
  let prevDy = 0;
  let fractionalAt = -1e9;
  let notches = 0;

  const maxY = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const letGo = () => {
    target = null;
    set = -1;
    lastT = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const isNotch = (e: WheelEvent): boolean => {
    const now = e.timeStamp;
    const gap = now - lastAt;
    lastAt = now;
    const dy = e.deltaY;
    const same = Math.abs(Math.abs(dy) - Math.abs(prevDy)) < 0.01;
    prevDy = dy;
    if (e.deltaMode !== 0) return true;
    if (e.deltaX !== 0) return false;
    if (!Number.isInteger(dy)) {
      fractionalAt = now;
      return false;
    }
    if (now - fractionalAt < TRACKPAD_MS) return false;
    if (Math.abs(dy) < 4) return false;
    return gap > PAUSE_MS || same;
  };
  /** something under the pointer that scrolls itself in this direction */
  const scrollsItself = (t: EventTarget | null, dy: number): boolean => {
    let el = t instanceof Element ? t : null;
    while (el && el !== document.body && el !== document.documentElement) {
      if (el instanceof HTMLElement && el.scrollHeight > el.clientHeight + 1) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return true;
      }
      el = el.parentElement;
    }
    return false;
  };
  const step = (now: number) => {
    raf = 0;
    if (target === null) return;
    // (anything else has moved the page since: let it have the page)
    if (set >= 0 && Math.abs(window.scrollY - set) > 2) return letGo();
    const dt = lastT ? Math.min(0.05, Math.max(0, (now - lastT) / 1000)) : 1 / 60;
    lastT = now;
    const y = window.scrollY;
    let ny = y + (target - y) * (1 - Math.exp(-dt / TAU));
    if (Math.abs(target - ny) < 0.5) ny = target;
    // (instant: the rooms set html { scroll-behavior: smooth }, Room.astro, which would make each frame's step an
    // animation of its own that the next frame's reading of the page cuts short)
    window.scrollTo({ top: ny, behavior: 'instant' as ScrollBehavior });
    set = window.scrollY;
    if (ny === target || Math.abs(window.scrollY - target) < 0.5) return letGo();
    raf = requestAnimationFrame(step);
  };
  const onWheel = (e: WheelEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isNotch(e)) {
      // a trackpad (or a free spin's stream) takes over from any easing under way
      if (target !== null) letGo();
      return;
    }
    const dy = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? window.innerHeight : 1);
    if (Math.abs(dy) < 1 || scrollsItself(e.target, dy)) return;
    e.preventDefault();
    notches++;
    target = Math.min(maxY(), Math.max(0, (target ?? window.scrollY) + dy));
    if (set < 0) set = window.scrollY;
    if (!raf) raf = requestAnimationFrame(step);
  };
  const onKey = () => {
    if (target !== null) letGo();
  };

  // (after the rooms' own wheel listeners, so a wheel one of them has cancelled is seen as cancelled here)
  const add = () => {
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey, { passive: true });
    window.addEventListener('pointerdown', onKey, { passive: true });
  };
  if (document.readyState === 'complete') setTimeout(add, 0);
  else window.addEventListener('load', () => setTimeout(add, 0), { once: true });
  w.__wheelEase = { state: () => ({ target, set, notches, easing: raf !== 0 }) };
}
