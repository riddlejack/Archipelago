// The rail's inks on the Wyoming room's painted ground (October 9, 2026). The shell (components/room) computes inks
// from one flat ground colour; this room's ground is a picture, so the inks are chosen here from the pixels under the
// rail and set on the rail itself (the shell's own values, on the room, are left alone and are inherited nowhere in
// the rail). No box, scrim or shadow: only the ink changes.
//
// Each strip of ground, as it is drawn, gives a BAND: the 3rd and 97th percentile of relative luminance of the pixels
// under the rail (measured at a quarter size, so about a letter's stroke) and their mean colour. The cover photograph
// gives one band for the first screen. Each band also holds the share of its pixels on which the light ink keeps
// 4.5:1 and the share on which the dark ink does. At a scroll position the bands under the window decide: the ink that
// holds on the larger share of the pixels; the choice is kept until the other holds on a tenth more (no flicker at a
// boundary). OVER THE RIVER (fifth builder) the water decides instead: the page gives `water()`, the share of the rail's
// block that stands over water deep enough for the slick (river.setCalm holds its tone under what light ink needs):
// light ink over the water, dark over the bar and the bank (and, where the waterline crosses the rail's block, each
// line takes the ink of what is under it: _page.ts sets the three properties on the line itself). window.__wyInk reports the choice, the shares, and the contrast it keeps at the 3rd/97th percentile.
// The chapter card (components/room/ChapterRail.astro), at the rail's foot in the same column, takes the same choice:
// its inks, and the side its names stand on (data-names), so its breath of a veil is the one toward that ink.
const lin = (c: number): number => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const lum = (r: number, g: number, b: number): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** (site-z6x7) the frame's colour (_Wyoming.astro --wy-frame: sage by default, ?wyframe=), as rgb 0-255 */
export function frameRGB(): [number, number, number] {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--wy-frame').trim();
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [96, 110, 87];
}

export interface Band { top: number; h: number; lo: number; hi: number; sl: number; sd: number; mean: [number, number, number] }

// (site-gi44, November 6, 2026) each ink's halo over the river (_page.ts, _Wyoming.astro [data-wy-halo]): a glyph-tight
// ring in the opposite tone, as a map's labels have over its imagery: the light ink's the river's deep blue-black, the
// dark ink's the bar's pale stone. It is drawn only while the rail's block stands over the river.
export const LIGHT = { ink: '#fdfbf3', muted: '#f1ede0', accent: '#fbf3d6', y: 0.96, ym: 0.84, halo: 'rgb(13 21 25 / 0.94)' };
export const DARK = { ink: '#0b0c08', muted: '#17180f', accent: '#11150a', y: 0.004, ym: 0.009, halo: 'rgb(238 234 222 / 0.94)' };

let scratch: CanvasRenderingContext2D | null = null;
/** The band of a source's region (source px), read at about a quarter size. */
export function measure(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, top: number, h: number): Band | null {
  const w = Math.max(8, Math.round(sw / 4)), hh = Math.max(4, Math.round(sh / 4));
  scratch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!scratch) return null;
  const c = scratch.canvas;
  if (c.width < w || c.height < hh) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, hh); }
  try {
    scratch.drawImage(src, sx, sy, sw, sh, 0, 0, w, hh);
    const d = scratch.getImageData(0, 0, w, hh).data;
    const ys = new Float32Array(w * hh);
    let r = 0, g = 0, b = 0;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { ys[j] = lum(d[i], d[i + 1], d[i + 2]); r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    ys.sort();
    const n = ys.length;
    // the muted inks' limits: light keeps 4.5:1 under this luminance, dark over that one
    const yl = (LIGHT.ym + 0.05) / 4.5 - 0.05, yd = 4.5 * (DARK.ym + 0.05) - 0.05;
    let sl = 0, sd = 0;
    for (let j = 0; j < n; j++) { if (ys[j] <= yl) sl++; if (ys[j] >= yd) sd++; }
    return { top, h, sl: sl / n, sd: sd / n, lo: ys[Math.floor(n * 0.03)], hi: ys[Math.min(n - 1, Math.floor(n * 0.97))], mean: [r / n, g / n, b / n] };
  } catch {
    return null;
  }
}

export function createInks(rail: HTMLElement, card?: HTMLElement | null): { add: (k: number, b: Band | null) => void; setCover: (b: Band | null) => void; onCover: (on: boolean) => void; update: () => void; setWater: (f: () => number | null) => void } {
  const bands = new Map<number, Band>();
  let cover: Band | null = null, covering = true, polarity: 'light' | 'dark' | '' = '';
  let water: (() => number | null) | null = null;
  let ground = '';
  const state = { polarity: '' as string, lo: 0, hi: 0, light: 0, dark: 0, keeps: 0, keepsMuted: 0, shareLight: 0, shareDark: 0, deep: null as number | null, bands };
  const update = (): void => {
    // (not window.innerHeight: while the ground's strips are drawn lab/_wyoming-room.ts tells the engine the window is a
    // strip tall by answering for that property)
    const y0 = window.scrollY, y1 = y0 + document.documentElement.clientHeight;
    let lo = 1, hi = 0, n = 0, sl = 0, sd = 0;
    const mean = [0, 0, 0];
    if (covering && cover) { lo = cover.lo; hi = cover.hi; sl = cover.sl; sd = cover.sd; n = 1; }
    else for (const b of bands.values()) if (b.top < y1 && b.top + b.h > y0) { lo = Math.min(lo, b.lo); hi = Math.max(hi, b.hi); sl += b.sl; sd += b.sd; n++; if (b.mean) for (let i = 0; i < 3; i++) mean[i] += b.mean[i]; }
    if (!n) return;
    // (N43) the ground's own tone under the words, for the halo over the ride (_page.ts railHalo 'ride'): the band's
    // mean, lifted a little toward the dust's highlights; the pale stone where the ground is too dark to ring the dark
    // ink at 4.5:1
    if (!(covering && cover)) {
      const m = mean.map((c) => Math.round(Math.min(255, (c / n) * 1.06 + 6)));
      const tone = lum(m[0], m[1], m[2]) >= 0.22 ? `rgb(${m[0]} ${m[1]} ${m[2]} / 0.92)` : DARK.halo;
      if (tone !== ground) { ground = tone; for (const el of card ? [rail, card] : [rail]) el.style.setProperty('--wy-ground', tone); }
    }
    sl /= n; sd /= n;
    const light = (LIGHT.ym + 0.05) / (hi + 0.05), dark = (lo + 0.05) / (DARK.ym + 0.05);
    let want = polarity;
    if (!polarity) want = sl >= sd ? 'light' : 'dark';
    else if (polarity === 'light' && sd > sl + 0.1) want = 'dark';
    else if (polarity === 'dark' && sl > sd + 0.1) want = 'light';
    // over the river: the deep water's share of the rail's block (null: no water under it)
    const deep = covering || !water ? null : water();
    if (deep !== null) want = deep > 0.55 ? 'light' : deep < 0.45 ? 'dark' : polarity || 'dark';
    state.deep = deep;
    Object.assign(state, { lo, hi, light, dark, shareLight: sl, shareDark: sd, keeps: want === 'light' ? (LIGHT.y + 0.05) / (hi + 0.05) : (lo + 0.05) / (DARK.y + 0.05), keepsMuted: want === 'light' ? light : dark });
    if (want === polarity) return;
    polarity = want;
    state.polarity = want;
    const k = want === 'light' ? LIGHT : DARK;
    for (const el of card ? [rail, card] : [rail]) {
      el.style.setProperty('--ink', k.ink);
      el.style.setProperty('--ink-muted', k.muted);
      el.style.setProperty('--accent', k.accent);
      el.style.setProperty('--wy-halo', k.halo);
    }
    rail.dataset.wyInk = want;
    // (over the river _page.ts may have inked the card's names one by one, and says their side itself)
    if (card && !card.querySelector('[data-name-ink]')) card.dataset.names = want;
  };
  (window as unknown as Record<string, unknown>).__wyInk = state;
  return {
    add: (k, b) => { if (b) { bands.set(k, b); update(); } },
    setCover: (b) => { cover = b; update(); },
    onCover: (on) => { covering = on; update(); },
    update,
    setWater: (f) => { water = f; update(); },
  };
}
