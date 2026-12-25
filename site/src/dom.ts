/** An element with its attributes and what is in it. Text goes in as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | ((e: never) => void)> = {}, ...inside: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') e.addEventListener(k.replace(/^on/, ''), v as unknown as EventListener);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false) e.setAttribute(k, v);
  }
  e.append(...inside.filter((x): x is Node | string => x !== null && x !== false));
  return e;
}
const PATH: Record<string, string> = {
  share: 'M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1',
  ride: 'M9.200 16a3.700 3.700 0 1 1-7.400 0 3.700 3.700 0 0 1 7.400 0zM22.200 16a3.700 3.700 0 1 1-7.400 0 3.700 3.700 0 0 1 7.400 0zM5.500 16l4-7.500h6l3 7.500M9.500 8.500l3.200 7.500 3-7.500M8 6h3M15.500 8.500L14.600 5.500h2.700',
  globe: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17',
  go: 'M5 12h14M13 6l6 6-6 6',
  shut: 'M6 6l12 12M18 6L6 18',
  more: 'M12 5v14M5 12h14',
  less: 'M5 12h14',
  here: 'M12 4v3M12 17v3M4 12h3M17 12h3M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  better: 'M4 20l1-4.500L16 4.500 19.500 8 8.500 19z M13.500 7l3.500 3.500',
};
export function icon(name: keyof typeof PATH | string): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATH[name]);
  s.append(p);
  return s;
}
/** Two fingers on a trackpad, and not the wheel of a mouse: a browser says it only by the numbers. (A pinch comes as a wheel with ctrlKey.) */
export function fingers(e: WheelEvent): boolean {
  if (e.deltaMode) return false;
  if (e.deltaY && e.deltaY % 4.000244140625 === 0) return false; // (what a mouse's wheel gives on a Mac)
  const old = (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY;
  if (old === undefined) return true; // (Firefox counts a wheel in lines)
  return e.deltaX !== 0 || old === -3 * e.deltaY || old % 120 !== 0;
}
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms: number): Promise<void> => new Promise((f) => setTimeout(f, ms));
