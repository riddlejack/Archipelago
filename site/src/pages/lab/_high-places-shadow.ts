// NOT USED since the second pass on Meteora (4 October 2026): the cloud shadows read as blobs and were dropped; the pale
// field this module drew is now drawn by _high-places-haze.ts, with the haze staying on it. Left in place, unmounted.
//
// Meteora's ground (High places room, piece 4): a pale field in the photographs' own light, crossed by cloud shadow.
//
//   const ground = mount(host, { from: meteoraSection, startBelow: 0.85, feedGovernor: true, wait: () => haze.active() });
//
// `host` is the element the ground lies behind (in the room: the room itself, rail and column alike). It must be
// positioned and its content must stack above z-index 0. `from` is the element whose top is the ground's top; the
// ground runs to `to`'s foot (the host's own by default). mount() puts one layer in the host, under its content:
//   1. the ground as CSS gradients, the whole width of the host and the whole height of the ground: one continuous
//      field, the same under the rail and the column. High on the page it is the haze's blue-white (the sky of
//      DSC_7821 and the far ridges of DSC_7805, taken pale); down the page it goes to the valley's sunlit green-grey
//      (the brightest of the valley in DSC_7783); and at every height it takes the colours of the photographs beside
//      it (the left-edge colours of each row's first photograph, taken pale), a Gaussian-weighted mean in OKLab that
//      falls to the plain ground away from any photograph. It is measured when the layout changes, never on scroll,
//      and it scrolls with the page.
//   2. one WebGL canvas a window high plus a margin (the shaders are _high-places-shadow-glsl.ts), moved down the
//      page with the scroll in the same frame its picture is drawn for that place, so the shadows never slide
//      against the rows. It draws only shade: it is clear where the ground is in sun. Photographs stand over the
//      layer, so no shadow is ever on one.
//
// The record (records/generated/high-places/meteora.json, pipeline/high_places_meteora.py; Open-Meteo's archive of
// ECMWF IFS, modelled, not measured, the mean of 15:00 to 17:00 EEST on 4 May 2025):
// - the share of the ground in shadow is the modelled low and middle cloud cover (the level the field is cut at is
//   found from the field itself, so the share is the record's);
// - the shadows drift where the modelled wind at 100 m blew, with north up the page. Their pace on screen is that
//   wind's speed made visible (PACE): with clouds this far apart, a real shadow in that light air would take
//   about an hour to cross the window.
// The shade's colour: the ground's own, darker and turned to the blue of the far ridges (shade is lit by the sky).
//
// Inks: the ground is pale everywhere, in sun and in shade, so type on it is dark. The module works out a dark ink
// and the palest muted ink that still holds 4.6:1 on the darkest shaded ground it paints, and sets them on the
// host as --shadow-ink and --shadow-ink-muted.
//
// Still (reduced motion, below 960 px, ?shadow=still, the governor's last tier): the shadows held where a composed
// clock puts them (at the governor's last tier: where they had got to); one frame when the window has moved, none
// otherwise. Nothing is drawn, and the canvas holds one pixel, while the ground is off screen, while the page is
// hidden, or while `wait` says another heavy canvas is drawing. Without WebGL: the ground.
//
// Debug: ?shadow=<seconds> pins the clock; ?shadow=off draws the ground alone; ?shadow=still; ?shadowcover=<0..1>
// overrides the record's cover; ?tier=0..4 holds the governor (0: 2.5 MP; 1: 1.8; 2: 1.3; 3: 0.9 at 30 frames a
// second; 4: the still).
import record from '../../atmosphere/records/generated/high-places/meteora.json';
import { governor, TIER_MAX } from '../../components/room/governor';
import { FIELD_FRAG, FRAG, VERT } from './_high-places-shadow-glsl';

export type RGB = [number, number, number];
type Lch = [number, number, number];
type Lab = [number, number, number];

const TIER_MP = [2.5, 1.8, 1.3, 0.9, 2.5];
const MARGIN = 140; // css px of canvas above and below the window
const STEP = 12; // css px between the field's stops
const CHUNK = 2400; // css px of ground per gradient
const SIGMA = 240; // px: how far a row's colours reach up and down the page
const STILL_CLOCK = 96;
/** the shadows' pace on screen, css px a second, for a wind in m/s */
export const PACE = (ms: number) => 10 + 11 * ms;
/** the spacing of the clouds, css px, for a window H high */
const SCALE = (H: number) => 720 * Math.min(1.1, Math.max(0.75, H / 1200));
/** half the shadow's soft edge, css px (for a window 1200 high) */
const EDGE_PX = 15;
/** shade: this much darker (OKLab L), and this far towards the ridges' blue */
const SHADE_L = 0.15;
const SHADE_C = 0.012;
const SHADE_HUE = 0.4;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const toLab = ([l, c, h]: Lch): Lab => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const mixLab = (p: Lab, r: Lab, t: number): Lab => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t, p[2] + (r[2] - p[2]) * t];
function labToRgb([L, a, b]: Lab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return lin.map((x) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(0, x), 1 / 2.4) - 0.055;
    return clamp(v, 0, 1) * 255;
  }) as RGB;
}
const lum = (c: RGB) => {
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const cssRgb = (c: RGB) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

// --- the ground's colours, from the record ---------------------------------------------------------------------
const REC = record as unknown as {
  mean: { shadow_cloud_pct: number; wind100: { ms: number; from: string; from_deg: number; to_east_ms: number; to_north_ms: number } };
  colours: {
    haze: { DSC_7805: { ridge_far: { oklch: Lch } }; DSC_7821: { sky_high: { oklch: Lch }; sky_horizon: { oklch: Lch } } };
    valley: { DSC_7783: { light: Lch }; DSC_7799: { light: Lch } };
  };
  photos: Record<string, { name: string; left: Lch[]; right: Lch[] }>;
};
const sky = REC.colours.haze.DSC_7821.sky_high.oklch;
const ridge = REC.colours.haze.DSC_7805.ridge_far.oklch;
const valley = REC.colours.valley.DSC_7783.light;
const midHue = (a: number, b: number, t = 0.5) => a + (((b - a + 540) % 360) - 180) * t;
/** haze blue-white: the sky's lightness taken pale, its hue half way to the ridges' */
const TOP: Lch = [0.905, Math.min(0.028, sky[1] * 0.85), midHue(sky[2], ridge[2])];
/** the valley's sunlit green-grey, taken pale (its chroma kept: it is a grey with green in it) */
const LOW: Lch = [0.915, Math.min(0.03, valley[1] * 1.5), midHue(valley[2], 140, 0.5)];
const RIDGE_HUE = ridge[2];

/** A photograph's edge colour as a tint of the pale ground. */
function tint([l, c, h]: Lch, ground: Lab): Lab {
  const L = clamp(ground[0] + (l - ground[0]) * 0.1, 0.885, 0.935);
  const C = Math.min(0.036, c * 0.55);
  const w = Math.min(1, c / 0.03);
  return [L, C * Math.cos((h * Math.PI) / 180) * w + ground[1] * (1 - w), C * Math.sin((h * Math.PI) / 180) * w + ground[2] * (1 - w)];
}
/** The ground in shade: darker, and turned towards the ridges' blue. */
function shaded([L, a, b]: Lab): Lab {
  const C = Math.hypot(a, b);
  const h = C > 1e-4 ? (Math.atan2(b, a) * 180) / Math.PI : RIDGE_HUE;
  const hh = midHue(h, RIDGE_HUE, SHADE_HUE);
  const cc = C * 0.85 + SHADE_C;
  return [L - SHADE_L, cc * Math.cos((hh * Math.PI) / 180), cc * Math.sin((hh * Math.PI) / 180)];
}

export interface ShadowOptions {
  /** the element whose top is the ground's top */
  from: HTMLElement;
  /** the element whose foot is the ground's foot (the host's, by default) */
  to?: HTMLElement;
  /** the shadows begin this many window heights below the ground's top, and come in over half a window */
  startBelow?: number;
  /** px over which they go above the ground's foot */
  fadeBottom?: number;
  /** report frame intervals to the room's governor (a lab page has no room loop to do it) */
  feedGovernor?: boolean;
  /** true while another heavy canvas is drawing: this one waits */
  wait?: () => boolean;
}
export interface ShadowHandle {
  destroy(): void;
  measure(): void;
  /** the ground's colour at its top, for whatever leads into it */
  top(): RGB;
  /** another canvas has started or stopped: look again */
  nudge(): void;
  /** hold the clock at a value, or let it run again (for the checks) */
  at(seconds: number | null): void;
  state(): Record<string, number | string | boolean>;
}

export function mount(host: HTMLElement, options: ShadowOptions): ShadowHandle {
  const q = new URLSearchParams(location.search);
  const dbg = q.get('shadow') ?? '';
  let pinClock: number | null = /^(\d+(\.\d+)?|\.\d+)$/.test(dbg) ? Number(dbg) : null;
  const cover = clamp(q.has('shadowcover') ? Number(q.get('shadowcover')) || 0 : REC.mean.shadow_cloud_pct / 100, 0, 0.9);
  const gov = governor();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  // the wind: where it blows to, with north up the page (east right, north up)
  const wind = REC.mean.wind100;
  const wn = Math.hypot(wind.to_east_ms, wind.to_north_ms) || 1;
  const pace = PACE(wind.ms);
  const vel: [number, number] = [(wind.to_east_ms / wn) * pace, (-wind.to_north_ms / wn) * pace];

  // --- the layer -------------------------------------------------------------------------------------------------
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.shadowGround = '';
  layer.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;z-index:0;pointer-events:none;overflow:hidden;overflow:clip';
  const ground = document.createElement('div');
  ground.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;left:0;top:0;display:block;will-change:transform;visibility:hidden';
  canvas.width = canvas.height = 1;
  layer.append(ground, canvas);
  host.prepend(layer);

  // --- GL ----------------------------------------------------------------------------------------------------------
  let gl: WebGLRenderingContext | null = null;
  let prog: WebGLProgram | null = null;
  let texGround: WebGLTexture | null = null;
  let lost = false;
  let level = 0.6;
  const U: Record<string, WebGLUniformLocation | null> = {};
  const initGL = (): boolean => {
    if (dbg === 'off') return false;
    try {
      gl = gl ?? (canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, depth: false, stencil: false }) as WebGLRenderingContext | null);
      if (!gl) return false;
      const g = gl;
      const program = (fs: string) => {
        const sh = (type: number, src: string) => {
          const s = g.createShader(type)!;
          g.shaderSource(s, src);
          g.compileShader(s);
          if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(`shadow shader: ${g.getShaderInfoLog(s)}`);
          return s;
        };
        const p = g.createProgram()!;
        g.attachShader(p, sh(g.VERTEX_SHADER, VERT));
        g.attachShader(p, sh(g.FRAGMENT_SHADER, fs));
        g.bindAttribLocation(p, 0, 'aPos');
        g.linkProgram(p);
        if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(`shadow program: ${g.getProgramInfoLog(p)}`);
        return p;
      };
      const buf = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
      const target = (n: number) => {
        const tex = g.createTexture()!;
        g.bindTexture(g.TEXTURE_2D, tex);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, n, n, 0, g.RGBA, g.UNSIGNED_BYTE, null);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.REPEAT);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        const fb = g.createFramebuffer()!;
        g.bindFramebuffer(g.FRAMEBUFFER, fb);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
        return { tex, fb };
      };
      // the level that puts the record's share of the ground in shadow: draw the field once over a wide stretch
      // of ground and read it back
      const F = 256;
      const field = program(FIELD_FRAG);
      const ft = target(F);
      g.viewport(0, 0, F, F);
      g.useProgram(field);
      g.uniform2f(g.getUniformLocation(field, 'uSize'), F, F);
      g.uniform1f(g.getUniformLocation(field, 'uScale'), 1);
      g.uniform1f(g.getUniformLocation(field, 'uTime'), STILL_CLOCK);
      g.uniform1f(g.getUniformLocation(field, 'uSpan'), 40);
      g.drawArrays(g.TRIANGLES, 0, 3);
      const px = new Uint8Array(F * F * 4);
      g.readPixels(0, 0, F, F, g.RGBA, g.UNSIGNED_BYTE, px);
      const hist = new Float64Array(256);
      for (let i = 0; i < px.length; i += 4) hist[px[i]]++;
      let acc = 0;
      level = 1;
      for (let v = 255; v >= 0; v--) {
        const next = acc + hist[v] / (F * F);
        if (next >= cover) {
          // within this bin, by its share; the target holds f + 0.5
          level = (v + 1 - (cover - acc) / Math.max(1e-9, next - acc)) / 255 - 0.5;
          break;
        }
        acc = next;
      }
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.deleteFramebuffer(ft.fb);
      g.deleteTexture(ft.tex);
      g.deleteProgram(field);
      texGround = g.createTexture();
      prog = program(FRAG);
      g.useProgram(prog);
      for (const u of ['uRes', 'uDpr', 'uDprX', 'uTop', 'uDrift', 'uLevel', 'uEnv', 'uEnd', 'uStops', 'uGround', 'uScale', 'uTime']) U[u] = g.getUniformLocation(prog, u);
      g.disable(g.BLEND);
      return true;
    } catch (e) {
      console.warn(e);
      return false;
    }
  };
  let ok = initGL();

  // --- layout: the ground's place, its field, the shade's colours ---------------------------------------------------
  type Mode = 'live' | 'still' | 'plain';
  let mode: Mode = 'plain';
  let W = 0;
  let H = 0;
  let hostTop = 0;
  let top = 0; // the ground's top, px below the host's
  let height = 0;
  let stops = 0;
  let sun: Lab[] = [];
  let topRgb: RGB = labToRgb(toLab(TOP));
  let floor = 1; // the darkest shaded ground's luminance
  let inks = { ink: '', muted: '', onSun: 0, onShade: 0, mutedOnShade: 0 };
  let tier = gov.tier;

  const fieldAt = (y: number, rows: { top: number; bottom: number; stops: Lch[] }[]): Lab => {
    const base = mixLab(toLab(TOP), toLab(LOW), smooth((y - H * 0.6) / Math.max(1, Math.min(height, H * 3.2))));
    let wsum = 0;
    const acc: Lab = [0, 0, 0];
    for (const r of rows) {
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d > SIGMA * 3) continue;
      const w = Math.exp(-0.5 * (d / SIGMA) ** 2);
      const u = clamp((y - r.top) / Math.max(1, r.bottom - r.top), 0, 1) * (r.stops.length - 1);
      const i = Math.min(r.stops.length - 2, Math.floor(u));
      const c = mixLab(tint(r.stops[i], base), tint(r.stops[i + 1], base), u - i);
      acc[0] += c[0] * w;
      acc[1] += c[1] * w;
      acc[2] += c[2] * w;
      wsum += w;
    }
    if (wsum <= 0) return base;
    // the ground's very top is the plain haze, whatever stands under it: what leads into it can match one colour
    const k = Math.min(1, wsum) * 0.85 * smooth(y / (H * 0.5));
    return mixLab(base, [acc[0] / wsum, acc[1] / wsum, acc[2] / wsum], k);
  };

  const measure = () => {
    W = host.clientWidth;
    H = window.innerHeight;
    const hr = host.getBoundingClientRect();
    hostTop = hr.top + window.scrollY;
    const fr = options.from.getBoundingClientRect();
    top = fr.top - hr.top;
    const foot = options.to ? options.to.getBoundingClientRect().bottom - hr.top : hr.height;
    height = Math.max(0, Math.round(foot - top));
    layer.style.top = `${Math.round(top)}px`;
    layer.style.height = `${height}px`;

    // each row's first photograph (the one beside the rail), with its left-edge colours
    const firsts = new Map<number, { left: number; top: number; bottom: number; stops: Lch[] }>();
    for (const el of host.querySelectorAll<HTMLElement>('[data-photo]')) {
      const rec = REC.photos[el.dataset.photo ?? ''];
      if (!rec) continue;
      const r = (el.querySelector('img') ?? el).getBoundingClientRect();
      if (r.height < 2) continue;
      const row = { left: r.left, top: r.top - hr.top - top, bottom: r.bottom - hr.top - top, stops: rec.left };
      const key = Math.round(row.top / 8);
      const was = firsts.get(key);
      if (!was || row.left < was.left) firsts.set(key, row);
    }
    const rows = [...firsts.values()];
    stops = Math.max(2, Math.ceil(height / STEP) + 1);
    sun = [];
    for (let i = 0; i < stops; i++) sun.push(fieldAt(i * STEP, rows));
    topRgb = labToRgb(sun[0]);

    // the page's own ground: gradients in chunks
    const parts: string[] = [];
    const per = Math.round(CHUNK / STEP);
    for (let i0 = 0; i0 < stops - 1; i0 += per) {
      const i1 = Math.min(stops - 1, i0 + per);
      const cs: string[] = [];
      for (let i = i0; i <= i1; i += 2) cs.push(`${cssRgb(labToRgb(sun[Math.min(i, i1)]))} ${(Math.min(i, i1) - i0) * STEP}px`);
      if ((i1 - i0) % 2) cs.push(`${cssRgb(labToRgb(sun[i1]))} ${(i1 - i0) * STEP}px`);
      parts.push(`<div style="position:absolute;left:0;right:0;top:${i0 * STEP}px;height:${(i1 - i0) * STEP}px;background:linear-gradient(to bottom,${cs.join(',')})"></div>`);
    }
    ground.innerHTML = parts.join('');

    // the shade, per stop, for the canvas; and the inks, from the darkest of it
    const tex = new Uint8Array(stops * 4);
    floor = 1;
    let pale = 0;
    for (let i = 0; i < stops; i++) {
      const s = labToRgb(shaded(sun[i]));
      tex[i * 4] = Math.round(s[0]);
      tex[i * 4 + 1] = Math.round(s[1]);
      tex[i * 4 + 2] = Math.round(s[2]);
      tex[i * 4 + 3] = 255;
      floor = Math.min(floor, lum(s));
      pale = Math.max(pale, lum(labToRgb(sun[i])));
    }
    if (ok && gl) {
      gl.bindTexture(gl.TEXTURE_2D, texGround);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, stops, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    // dark ink in the ridges' hue; the muted ink as pale as still holds 4.6:1 on the darkest shade
    const ink = labToRgb(toLab([0.22, 0.03, RIDGE_HUE]));
    let muted = ink;
    for (let L = 0.5; L >= 0.22; L -= 0.005) {
      const c = labToRgb(toLab([L, 0.025, RIDGE_HUE]));
      if (ratio(lum(c), floor) >= 4.6) {
        muted = c;
        break;
      }
    }
    inks = { ink: cssRgb(ink), muted: cssRgb(muted), onSun: ratio(lum(ink), pale), onShade: ratio(lum(ink), floor), mutedOnShade: ratio(lum(muted), floor) };
    host.style.setProperty('--shadow-ink', inks.ink);
    host.style.setProperty('--shadow-ink-muted', inks.muted);
    host.style.setProperty('--shadow-ground-top', cssRgb(topRgb));
    sized = '';
    winTop = NaN;
    dirty = true;
  };

  // --- the canvas window ---------------------------------------------------------------------------------------------
  let cssH = 0;
  let winTop = NaN; // the canvas's top, px below the ground's top, as placed
  let sx = 1;
  let sy = 1;
  let sized = '';
  let dirty = true;
  const layout = () => {
    if (!ok || !gl || mode === 'plain' || !W || !visible) return;
    cssH = H + 2 * MARGIN;
    const t = clamp(tier, 0, TIER_MAX);
    const k = Math.min(Math.min(2, window.devicePixelRatio || 1), Math.sqrt((TIER_MP[t] * 1e6) / (W * cssH)));
    const bw = Math.max(2, Math.round(W * k));
    const bh = Math.max(2, Math.round(cssH * k));
    const key = `${bw}x${bh}x${W}x${cssH}`;
    if (key === sized) return;
    sized = key;
    canvas.width = bw;
    canvas.height = bh;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${cssH}px`;
    sx = bw / W;
    sy = bh / cssH;
    winTop = NaN;
    dirty = true;
  };
  const place = (): boolean => {
    const want = Math.round(window.scrollY - hostTop - top - MARGIN);
    if (want === winTop) return false;
    winTop = want;
    canvas.style.transform = `translate3d(0,${winTop}px,0)`;
    return true;
  };
  const draw = (t: number) => {
    const g = gl!;
    g.viewport(0, 0, canvas.width, canvas.height);
    g.useProgram(prog);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, texGround);
    g.uniform1i(U.uGround, 0);
    g.uniform2f(U.uRes, canvas.width, canvas.height);
    g.uniform1f(U.uDpr, sy);
    g.uniform1f(U.uDprX, sx);
    g.uniform1f(U.uTop, winTop);
    g.uniform2f(U.uDrift, vel[0] * t, vel[1] * t);
    g.uniform2f(U.uLevel, level, EDGE_PX * Math.min(1.1, Math.max(0.75, H / 1200)));
    g.uniform3f(U.uEnv, (options.startBelow ?? 0) * H, H * 0.5, 1);
    g.uniform2f(U.uEnd, options.fadeBottom ? height : height + 1e6, Math.max(1, options.fadeBottom ?? 1));
    g.uniform2f(U.uStops, STEP, stops);
    g.uniform1f(U.uScale, SCALE(H));
    g.uniform1f(U.uTime, t);
    g.drawArrays(g.TRIANGLES, 0, 3);
    frames++;
  };

  // --- frames -------------------------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let clock = STILL_CLOCK;
  let frames = 0;
  let skip = false;
  let visible = false;
  let shown = false;
  const composed = () => reduce.matches || narrow.matches || dbg === 'still';
  const choose = () => {
    const want: Mode = !ok || lost ? 'plain' : reduce.matches || narrow.matches || dbg === 'still' || tier >= TIER_MAX ? 'still' : 'live';
    if (want === mode) return;
    mode = want;
    host.dataset.shadowMode = mode;
    sized = '';
    dirty = true;
    if (mode === 'plain') canvas.style.visibility = 'hidden';
  };
  const show = (v: boolean) => {
    if (v === shown) return;
    shown = v;
    canvas.style.visibility = v ? 'visible' : 'hidden';
  };
  const canRun = () => ok && !lost && visible && !document.hidden && mode !== 'plain';
  const frame = (ms: number) => {
    raf = 0;
    if (!canRun()) return;
    if (gov.tier !== tier) {
      tier = gov.tier;
      choose();
      layout();
    }
    // one heavy canvas at a time: while the other draws, this one is away, holds nothing, and looks again when
    // nudged
    if (options.wait?.()) {
      show(false);
      if (sized !== '') {
        canvas.width = canvas.height = 1;
        sized = '';
      }
      last = 0;
      return;
    }
    if (sized === '') layout();
    const now = ms / 1000;
    const dtReal = last ? now - last : 0;
    if (mode === 'still' || pinClock !== null) {
      // held: drawn when the window has moved, or something changed. Under reduced motion and on phones the
      // shadows stand where a composed clock puts them; at the governor's last tier, where they had got to
      if (place() || dirty) {
        draw(pinClock ?? (composed() ? STILL_CLOCK : clock));
        dirty = false;
        show(true);
      }
      last = 0;
      return;
    }
    if (options.feedGovernor && last) gov.frame(dtReal * 1000, ms);
    last = now;
    skip = tier >= 3 && !skip;
    if (!skip) {
      clock += Math.min(0.1, dtReal) * (tier >= 3 ? 2 : 1);
      place();
      draw(clock);
      dirty = false;
      show(true);
    }
    wake();
  };
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };

  // --- wiring -------------------------------------------------------------------------------------------------------
  const relayout = () => {
    measure();
    layout();
    wake();
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(relayout));
  ro.observe(host);
  cleanup.push(() => ro.disconnect());
  on(window, 'resize', relayout);
  on(window, 'load', () => requestAnimationFrame(relayout));
  const io = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        dirty = true;
        wake();
      } else {
        stop();
        // off screen it holds nothing
        show(false);
        if (ok && !lost) {
          canvas.width = canvas.height = 1;
          sized = '';
        }
      }
    },
    { rootMargin: '25% 0px' },
  );
  io.observe(layer);
  cleanup.push(() => io.disconnect());
  on(document, 'visibilitychange', () => {
    if (document.hidden) stop();
    else {
      dirty = true;
      wake();
    }
  });
  on(window, 'scroll', wake, { passive: true });
  on(reduce, 'change', () => {
    choose();
    relayout();
  });
  on(narrow, 'change', () => {
    choose();
    relayout();
  });
  gov.onChange(() => wake());
  on(canvas, 'webglcontextlost', (e: Event) => {
    e.preventDefault();
    lost = true;
    stop();
    show(false);
    choose();
  });
  on(canvas, 'webglcontextrestored', () => {
    lost = false;
    ok = initGL();
    choose();
    relayout();
  });

  choose();
  measure();
  layout();
  // one draw into the one-pixel canvas now, so the first frame of the ground does not wait for the graphics card
  // to build the shader
  if (ok && gl && mode !== 'plain') {
    try {
      draw(clock);
      frames = 0;
    } catch {
      /* the ground draws it again when it is reached */
    }
  }
  wake();

  return {
    destroy() {
      stop();
      for (const fn of cleanup) fn();
      for (const p of ['--shadow-ink', '--shadow-ink-muted', '--shadow-ground-top']) host.style.removeProperty(p);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      layer.remove();
    },
    measure: relayout,
    top: () => topRgb,
    nudge() {
      dirty = true;
      wake();
    },
    at(seconds) {
      pinClock = seconds;
      dirty = true;
      wake();
    },
    state() {
      return {
        mode,
        tier,
        running: raf !== 0,
        shown,
        frames,
        clock: Math.round((pinClock ?? (mode === 'still' && composed() ? STILL_CLOCK : clock)) * 100) / 100,
        canvas: `${canvas.width}x${canvas.height}`,
        mp: Math.round((canvas.width * canvas.height) / 1e4) / 100,
        density: Math.round(sy * 100) / 100,
        cover: Math.round(cover * 1000) / 1000,
        level: Math.round(level * 1000) / 1000,
        scale: Math.round(SCALE(H)),
        wind: `${wind.ms} m/s from ${wind.from_deg} (${wind.from})`,
        velocity: `${vel[0].toFixed(1)}, ${vel[1].toFixed(1)} px/s`,
        pace: Math.round(pace * 10) / 10,
        top: Math.round(top),
        height,
        stops,
        ground: cssRgb(topRgb),
        ink: inks.ink,
        muted: inks.muted,
        inkOnSun: Math.round(inks.onSun * 100) / 100,
        inkOnShade: Math.round(inks.onShade * 100) / 100,
        mutedOnShade: Math.round(inks.mutedOnShade * 100) / 100,
      };
    },
  };
}
