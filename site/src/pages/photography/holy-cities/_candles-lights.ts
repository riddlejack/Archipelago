// Small candles hanging in the dark of the Holy Sepulchre's gallery (Jack, October 5, 2026, his third review: something to give the black some character, small upright flames, like the candles that float in Harry Potter's Great Hall, unobtrusive, tucked into the spaces, dimly lit).
//
//   import { mountFloatLights } from './_candles-lights';
//   const h = mountFloatLights({ host, region, photos, railText, railRight });
//   h.relayout(); h.destroy(); h.info();
//
// A layer laid in the page (absolute, in `host`, which is in the page's flow), so the scroll only moves the page.
// Each light is a candle: a soft halo, its flame and the lit top of its taper, 22 to 150 px tall, sized and dimmed by its depth, each
// flickering and bobbing very slightly on its own clock (CSS animations: the compositor's, no script per frame).
// They stand only in open black: in `region` (document px), never within CLEAR px of a photograph (so never in the
// rows' gutters), never within EDGE of the window's sides. In the rail's column the rail's lines are pinned to the
// window while the lights go by with the page: a light there is faded out while it is within reach of them (the only
// script that runs as the page moves, and only while the layer is on screen).
//
// Brightness: the halo's brightest pixel about 110/255 at the nearest, the flame's core about 200 (no light is drawn
// above PEAK opacity), both dimmer with depth. Reduced motion and the governor's tier 4: still, no flicker, no bob. Idle off
// screen (the animations are paused).
//
// A click on open black (Jack, October 5, 2026) lights one more there, a near-to-middle one kindling over a second;
// it stays for the visit, not stored. A click on a photograph, in the rail's column or within CLEAR of a photograph
// does nothing.
//
// FLOAT_LIGHTS is the one knob: 0 takes them away, 0.5 thins them to half, 1 is as built.

import { governor } from '../../../components/room/governor';

export const FLOAT_LIGHTS = 1;
/** Lights per square px of open black at FLOAT_LIGHTS = 1 (about one to a 275 x 275 px patch). */
const DENSITY = 1 / 75000;
const CLEAR = 44; // px from any photograph
const EDGE = 14; // px from the window's sides
const PEAK = 0.8; // the nearest light's opacity (the executor's 0.48 read as faint sparks beside the photographs; raised by the orchestrator, October 5)

export interface FloatRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface FloatOptions {
  host: HTMLElement; // positioned, in the page's flow
  region: () => { top: number; bottom: number }; // document px
  photos: () => FloatRect[]; // document px
  railText: () => FloatRect[]; // WINDOW px (empty where the rail is not pinned)
  railRight: () => number; // window px: the rail column's right edge (0 where there is none)
}
/** One hanging candle, for the ground that its light falls on (_candles-ground.ts). */
export interface FloatEntry {
  x: number; // window px (the layer spans the window's width)
  yDoc: number; // its flame's middle, document px
  depth: number; // 0 near the viewer, 1 far (near the wall)
  a: number; // its opacity at rest
  flame: HTMLElement; // the sprite (its opacity and sway are the ground's to drive, with drive(true))
  born: number; // performance.now() when a visitor lit it, else -1
  seed: number;
  inRail: boolean;
  shown: number; // 0..1: faded out near the rail's lines
}
export interface FloatHandle {
  relayout(): void;
  /** the candles laid now */
  entries(): readonly FloatEntry[];
  /** true: the flames' flicker is driven from script (the ground's clock), so flame and light flicker together */
  drive(on: boolean): void;
  info(): Record<string, unknown>;
  destroy(): void;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let sprite = '';
/** The sprite's width as a share of its height (the halo is wider than the taper). */
const SPRITE_AR = 0.8;
/**
 * One floating candle, drawn once at 320 x 400 and shown at 22 to 150 px tall: a warm soft halo round the flame, about
 * four flame-heights across, falling off to nothing (most of what makes a candle read at a distance); the
 * flame, an outer tongue and a bright core, a blue foot and the wick; the taper below it, its top lit warm by its own
 * flame and darkening down its length, rounded by the light, gone to the dark at its foot.
 */
function candleSprite(): string {
  if (sprite) return sprite;
  const w = 320;
  const h = 400;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const fx = w / 2;
  const fTip = 116;
  const fFoot = 194; // the flame from fTip to fFoot: 78 px, a fifth of the sprite; the halo whole inside it
  const fl = fFoot - fTip;
  // the halo
  const hy = fTip + fl * 0.58;
  const R = fl * 2; // four flame-heights across
  const halo = g.createRadialGradient(fx, hy, 0, fx, hy, R);
  // (October 6, 2026: smaller and fainter than before, now that the candle's real light falls on the stone behind
  // it, _candles-ground.ts; this is only the glow in the air round the flame)
  halo.addColorStop(0, 'rgba(255,152,64,0.34)');
  halo.addColorStop(0.12, 'rgba(255,140,54,0.24)');
  halo.addColorStop(0.3, 'rgba(244,122,44,0.11)');
  halo.addColorStop(0.55, 'rgba(226,104,36,0.035)');
  halo.addColorStop(0.8, 'rgba(210,94,30,0.008)');
  halo.addColorStop(1, 'rgba(200,90,30,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);
  // the taper
  const tw = 22;
  const tTop = fFoot + 3;
  const taper = () => {
    g.beginPath();
    g.moveTo(fx - tw / 2, tTop + 4);
    g.quadraticCurveTo(fx - tw / 2, tTop, fx - tw / 2 + 4, tTop);
    g.lineTo(fx + tw / 2 - 4, tTop);
    g.quadraticCurveTo(fx + tw / 2, tTop, fx + tw / 2, tTop + 4);
    g.lineTo(fx + tw / 2, h);
    g.lineTo(fx - tw / 2, h);
    g.closePath();
  };
  const tg = g.createLinearGradient(0, tTop, 0, h);
  tg.addColorStop(0, 'rgba(238,176,112,1)');
  tg.addColorStop(0.1, 'rgba(206,128,66,1)');
  tg.addColorStop(0.35, 'rgba(132,62,24,0.95)');
  tg.addColorStop(0.7, 'rgba(66,26,9,0.7)');
  tg.addColorStop(1, 'rgba(36,14,5,0)');
  taper();
  g.fillStyle = tg;
  g.fill();
  // rounded: darker at its edges, a little light down one side
  g.save();
  taper();
  g.clip();
  const side = g.createLinearGradient(fx - tw / 2, 0, fx + tw / 2, 0);
  side.addColorStop(0, 'rgba(0,0,0,0.55)');
  side.addColorStop(0.3, 'rgba(0,0,0,0.05)');
  side.addColorStop(0.62, 'rgba(0,0,0,0)');
  side.addColorStop(1, 'rgba(0,0,0,0.6)');
  g.fillStyle = side;
  g.fillRect(fx - tw / 2, tTop, tw, h - tTop);
  g.restore();
  // the melted rim under the flame catches its light
  g.fillStyle = 'rgba(255,214,160,0.85)';
  g.beginPath();
  g.ellipse(fx, tTop + 1.5, tw / 2 - 2, 2.2, 0, 0, Math.PI * 2);
  g.fill();
  // the wick
  g.strokeStyle = 'rgba(30,14,8,0.9)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(fx, tTop + 1);
  g.lineTo(fx + 1, fFoot - 14);
  g.stroke();
  // the flame
  const tear = (s: number, drop = 0) => {
    g.beginPath();
    const foot = fFoot - drop;
    const top = foot - fl * s;
    const half = 15 * s;
    g.moveTo(fx, top);
    g.bezierCurveTo(fx + half * 0.45, top + (foot - top) * 0.32, fx + half, top + (foot - top) * 0.64, fx + half * 0.74, foot - 5 * s);
    g.quadraticCurveTo(fx, foot + 4 * s, fx - half * 0.74, foot - 5 * s);
    g.bezierCurveTo(fx - half, top + (foot - top) * 0.64, fx - half * 0.45, top + (foot - top) * 0.32, fx, top);
    g.closePath();
  };
  g.save();
  g.shadowColor = 'rgba(255,140,40,0.55)';
  g.shadowBlur = 16;
  tear(1);
  g.fillStyle = 'rgba(255,132,36,0.78)';
  g.fill();
  g.restore();
  g.save();
  g.shadowColor = 'rgba(255,190,110,0.5)';
  g.shadowBlur = 8;
  tear(0.78, 2);
  g.fillStyle = 'rgba(255,190,104,0.95)';
  g.fill();
  g.restore();
  tear(0.5, 5);
  g.fillStyle = 'rgba(252,240,216,1)';
  g.fill();
  g.fillStyle = 'rgba(70,100,230,0.5)';
  g.beginPath();
  g.ellipse(fx, fFoot - 6, 7, 5, 0, 0, Math.PI * 2);
  g.fill();
  sprite = c.toDataURL('image/png');
  return sprite;
}

const STYLE = `
.hc-float{position:absolute;pointer-events:none;overflow:visible;z-index:0}
.hc-float>i{position:absolute;display:block;will-change:transform;animation:hc-float-bob var(--bob-t) ease-in-out var(--bob-d) infinite alternate;animation-play-state:var(--hc-float-play,running)}
.hc-float>i>b{display:block;width:100%;height:100%;background-position:center;background-size:100% 100%;background-repeat:no-repeat;transform-origin:50% 39%;animation:hc-float-flick var(--fl-t) linear var(--fl-d) infinite;animation-play-state:var(--hc-float-play,running)}
@keyframes hc-float-bob{from{transform:translate3d(0,calc(var(--bob) * -1),0)}to{transform:translate3d(0,var(--bob),0)}}
@keyframes hc-float-flick{0%{opacity:1}17%{opacity:.88}31%{opacity:.97}46%{opacity:.84}62%{opacity:1}78%{opacity:.91}100%{opacity:1}}
.hc-float--still>i,.hc-float--still>i>b{animation:none}
.hc-float--driven>i>b{animation:none}
@media (prefers-reduced-motion: reduce){.hc-float>i,.hc-float>i>b{animation:none}}
`;

export function mountFloatLights(o: FloatOptions): FloatHandle {
  if (FLOAT_LIGHTS <= 0) return { relayout() {}, entries: () => [], drive() {}, info: () => ({ off: true }), destroy() {} };
  if (!document.querySelector('style[data-hc-float]')) {
    const st = document.createElement('style');
    st.dataset.hcFloat = '';
    st.textContent = STYLE + `.hc-float>i>b{background-image:url("${candleSprite()}")}`;
    document.head.appendChild(st);
  }
  const gov = governor();
  const layer = document.createElement('div');
  layer.className = 'hc-float';
  layer.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(o.host).position === 'static') o.host.style.position = 'relative';
  o.host.appendChild(layer);

  interface Light { el: HTMLElement; x: number; y: number; w: number; h: number; inRail: boolean; a: number; shown: number; depth: number; born: number; seed: number }
  let lights: Light[] = [];
  let layerTop = 0; // document px
  let signature = '';
  // the layer's state for free(): its width and height, the photographs, the rail's right edge
  let LW = 0;
  let LH = 0;
  let photos: FloatRect[] = [];
  let railR = 0;
  /** Is a light's box (x, y as laid: its top y - 0.3 h) open black: inside the layer, CLEAR from every photograph, off the rail's edge? */
  const free = (x: number, y: number, w: number, h: number) => {
    if (x - w / 2 < EDGE || x + w / 2 > LW - EDGE || y - h * 0.3 - 4 < 0 || y + h * 0.7 + 4 > LH) return false;
    const dy = y + layerTop;
    for (const p of photos) if (x + w / 2 > p.left - CLEAR && x - w / 2 < p.right + CLEAR && dy + h * 0.7 + 4 > p.top - CLEAR && dy - h * 0.3 - 4 < p.bottom + CLEAR) return false;
    if (railR > 0 && x + w / 2 > railR - 30 && x - w / 2 < railR + 30) return false;
    return true;
  };
  /** One light at (x, y) in the layer, at `depth` (0 near, 1 far): its size, brightness, bob and flicker. */
  function addLight(x: number, y: number, depth: number, R: () => number, kindle = false): Light {
    const h = 22 + 128 * Math.pow(1 - depth, 1.3); // the sprite's height, px: the near ones' candle and halo show 60 to 110 px of it, the far ones a glow and a dot
    const w = h * SPRITE_AR;
    const el = document.createElement('i');
    const a = PEAK * (0.4 + 0.6 * Math.pow(1 - depth, 1.2));
    el.style.cssText =
      `left:${(x - w / 2).toFixed(1)}px;top:${(y - h * 0.3).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;opacity:${kindle ? 0 : a.toFixed(3)};` +
      `--bob:${(0.8 + 2.6 * (1 - depth)).toFixed(2)}px;--bob-t:${(3.8 + 4 * R()).toFixed(2)}s;--bob-d:${(-8 * R()).toFixed(2)}s`;
    const b = document.createElement('b');
    b.style.cssText = `--fl-t:${(1.3 + 1.6 * R()).toFixed(2)}s;--fl-d:${(-3 * R()).toFixed(2)}s`;
    el.appendChild(b);
    layer.appendChild(el);
    if (kindle) {
      // it kindles: up from nothing over a second
      el.getBoundingClientRect();
      el.style.transition = 'opacity 1s ease-out';
      el.style.opacity = a.toFixed(3);
    }
    const l: Light = { el, x, y, w, h, inRail: railR > 0 && x < railR, a, shown: 1, depth, born: kindle ? performance.now() : -1, seed: Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 };
    lights.push(l);
    return l;
  }
  // the visitor's: where they were lit (document px) and at what depth; kept for the visit, laid again with the rest
  const lit: { x: number; yDoc: number; depth: number }[] = [];

  function layout() {
    const hr = o.host.getBoundingClientRect();
    const hostTop = hr.top + window.scrollY;
    const W = document.documentElement.clientWidth;
    const reg = o.region();
    photos = o.photos();
    railR = o.railRight();
    const sig = [W, Math.round(reg.top), Math.round(reg.bottom), Math.round(hr.left), ...photos.map((p) => `${Math.round(p.left)},${Math.round(p.top)},${Math.round(p.right)},${Math.round(p.bottom)}`)].join('|');
    if (sig === signature) return;
    signature = sig;
    layerTop = reg.top;
    const H = Math.max(0, reg.bottom - reg.top);
    LW = W;
    LH = H;
    layer.style.cssText = `left:${-hr.left}px;top:${reg.top - hostTop}px;width:${W}px;height:${H}px`;
    layer.replaceChildren();
    lights = [];
    // the open black: a point is open if a light's box round it stays CLEAR from every photograph
    const R = rng(7346 + W);
    // how much of the region is open: sampled
    let open = 0;
    const S = 4000;
    for (let i = 0; i < S; i++) if (free(R() * W, R() * H, 2, 2)) open++;
    const area = (open / S) * W * H;
    const n = Math.round(area * DENSITY * FLOAT_LIGHTS);
    const placed: { x: number; y: number; h: number }[] = [];
    for (let tries = 0; placed.length < n && tries < n * 60; tries++) {
      const depth = Math.pow(R(), 1.15); // 0 near, 1 far; a few more of them near
      const h = 22 + 128 * Math.pow(1 - depth, 1.3); // the sprite's height, px: the near ones' candle and halo show 60 to 110 px of it, the far ones a glow and a dot
      const w = h * SPRITE_AR;
      const x = R() * W;
      const y = R() * H;
      if (!free(x, y, w, h)) continue;
      let near = false;
      for (const q of placed) if (Math.hypot(q.x - x, (q.y - y) * 0.8) < 60 + 0.6 * (q.h + h)) { near = true; break; }
      if (near) continue;
      placed.push({ x, y, h });
      addLight(x, y, depth, R);
    }
    for (const c of lit) {
      const h = 22 + 128 * Math.pow(1 - c.depth, 1.3);
      const y = c.yDoc - layerTop;
      if (free(c.x, y, h * SPRITE_AR, h)) addLight(c.x, y, c.depth, R);
    }
    mask();
  }

  // In the rail's column: out while within reach of the rail's pinned lines.
  let railBottom = 0;
  function mask() {
    if (!lights.some((l) => l.inRail)) return;
    const texts = o.railText();
    railBottom = texts.length ? Math.max(...texts.map((t) => t.bottom)) : 0;
    const sy = window.scrollY;
    for (const l of lights) {
      if (!l.inRail) continue;
      const top = layerTop + l.y - l.h * 0.3 - sy; // window px
      const t = Math.min(1, Math.max(0, (top - railBottom - 36) / 60));
      const k = t * t * (3 - 2 * t);
      if (Math.abs(k - l.shown) > 0.01 || (k === 0) !== (l.shown === 0)) {
        l.shown = k;
        l.el.style.opacity = (l.a * k).toFixed(3);
        l.el.style.visibility = k <= 0 ? 'hidden' : '';
      }
    }
  }

  let visible = false;
  let queued = false;
  const onScroll = () => {
    if (!visible || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      // (the gallery may have moved since the lights were laid; layout() returns at once when nothing has)
      layout();
      mask();
    });
  };
  // A click on open black lights one more, a near-to-middle one, its flame where the pointer is (Jack, October 5, 2026: a click sets a new candle back in the dark); not on a photograph, not
  // in the rail's column, not within CLEAR of a photograph. Not stored.
  const CLICK_DEPTH = 0.25;
  let lastClick = '';
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || e.defaultPrevented) return;
    const t = e.target as Element | null;
    if (t?.closest?.('a, button, summary, input, textarea, select, label, img, picture, video, svg, dialog, .rail, [data-no-candle]')) { lastClick = 'on a photograph or a control'; return; }
    const sel = window.getSelection?.();
    if (sel && !sel.isCollapsed) return;
    const lr = layer.getBoundingClientRect();
    const x = e.clientX - lr.left;
    const yl = e.clientY - lr.top;
    if (x < 0 || x > LW || yl < 0 || yl > LH) { lastClick = 'outside the gallery'; return; }
    if (railR > 0 && x < railR + 30) { lastClick = 'in the rail'; return; }
    const h = 22 + 128 * Math.pow(1 - CLICK_DEPTH, 1.3);
    const y = yl - 0.09 * h; // its flame (0.39 of the sprite down) under the pointer
    if (!free(x, y, h * SPRITE_AR, h)) { lastClick = 'too near a photograph or the edge'; return; }
    if (lit.length >= 80) lit.shift();
    lit.push({ x, yDoc: y + layerTop, depth: CLICK_DEPTH });
    addLight(x, y, CLICK_DEPTH, rng(Math.floor(e.clientX * 31 + e.clientY * 17 + lit.length * 101)), true);
    lastClick = 'lit';
  };
  window.addEventListener('click', onClick);
  const still = () => gov.tier >= 4;
  const play = () => {
    layer.classList.toggle('hc-float--still', still());
    layer.style.setProperty('--hc-float-play', visible ? 'running' : 'paused');
  };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; play(); onScroll(); }) : null;
  io?.observe(layer);
  if (!io) visible = true;
  window.addEventListener('scroll', onScroll, { passive: true });
  const onResize = () => { signature = ''; layout(); };
  window.addEventListener('resize', onResize);
  // the column's photographs settling (a font, a caption) move the gallery: lay the lights again
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
  ro?.observe(o.host.closest('.scroll') ?? document.body);
  gov.onChange(play);
  layout();
  play();

  return {
    relayout: () => layout(),
    entries: () =>
      lights.map((l) => ({ x: l.x, yDoc: layerTop + l.y + 0.09 * l.h, depth: l.depth, a: l.a, flame: l.el.firstElementChild as HTMLElement, born: l.born, seed: l.seed, inRail: l.inRail, shown: l.shown })),
    drive: (on: boolean) => layer.classList.toggle('hc-float--driven', on),
    info: () => ({ lights: lights.length, inRail: lights.filter((l) => l.inRail).length, lit: lit.length, lastClick, visible, railBottom }),
    destroy() {
      io?.disconnect();
      ro?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('click', onClick);
      layer.remove();
    },
  };
}
