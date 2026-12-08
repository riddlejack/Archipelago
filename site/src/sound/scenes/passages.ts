// A room's passages in sound (November 5, 2026): where the middle of the window stands on the page, against marks
// taken from the room's own elements, as one weight a passage, 0..1, read four times a second (never in a scroll
// handler). A passage comes in over one stretch of the page, is whole over the next and goes over a third, so the
// beds cross-fade with the scroll; the fades are equal-power (sine), so two beds crossing do not dip.

/** In from `a` to `b`, whole to `c`, out to `d` (document px; -Infinity or Infinity for a page's ends). */
export interface Span { a: number; b: number; c: number; d: number }

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (u: number) => Math.sin((Math.PI / 2) * clamp01(u));

export function weightAt(y: number, s: Span): number {
  if (y <= s.a || y >= s.d) return 0;
  if (y < s.b && Number.isFinite(s.a)) return ease((y - s.a) / Math.max(1, s.b - s.a));
  if (y <= s.c || !Number.isFinite(s.d)) return 1;
  return ease((s.d - y) / Math.max(1, s.d - s.c));
}

/** An element's top and bottom on the page (document px), or null when it is not there. */
export function onPage(el: Element | null): { top: number; bottom: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { top: r.top + scrollY, bottom: r.bottom + scrollY };
}

/** The middle of the window on the page, and the window's height. */
export const middle = () => ({ y: scrollY + innerHeight / 2, vh: innerHeight || 1 });

/** Each element's share of the window (0..1). */
export function shareOf(el: Element | null): number {
  if (!el) return 0;
  const r = el.getBoundingClientRect(), vh = innerHeight || 1;
  return Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top)) / vh;
}

/** fn now and every `ms` after; returns the stop. */
export function every(fn: () => void, ms = 250): () => void {
  fn();
  const id = window.setInterval(fn, ms);
  return () => clearInterval(id);
}
