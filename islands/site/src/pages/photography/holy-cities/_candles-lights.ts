// The lights of the Holy Sepulchre that stand in front of Jerusalem's ground (_candles-ground.ts): oil lamps hanging on
// chains from the vault, trays of tapers standing in sand on the wall's ledges, and the tapers a visitor plants.
//
//   import { mountFloatLights } from './_candles-lights';
//   const h = mountFloatLights({ host, region, photos, avoid, railText, railRight, ledges, clickable });
//   h.entries(); h.drive(true); h.relayout(); h.destroy(); h.info();
//
// History. Jack, October 5, 2026 (third review) asked for small flames like the candles that float in Harry Potter, unobtrusive and tucked into the spaces, and they were built as candles floating in the black. On
// October 6 the room's ground became the church's stone lit by its candles, and the gate (the direction thread) asked
// that the lights be the church's own: in the Holy Sepulchre the lights are oil lamps hanging on chains, and tapers
// standing in sand trays (his DSC_7346 is a tray of them). So: lamps on chains in the air, trays on the ledges, and a
// click plants a taper on the ledge nearest below it.
//
// A layer laid in the page (absolute, in `host`, in the page's flow), so the scroll only moves the page. Each light is
// an element of two sprites drawn once on canvases at twice their largest size: the still parts (the chain, the
// lamp's bowl, the tray, the tapers) and the flame with the glow in its glass, which is the only part that flickers
// (driven from the ground's clock, so a flame and the light it throws on the stone flicker together; CSS's own
// flicker where nothing drives it). A lamp also swings, very slightly, from the top of its chain, on its own period.
//
// They stand only in open dark: in `region` (document px), never within CLEAR px of a photograph, its chain included,
// never in `avoid` (the candle scene's title and its stands), never within EDGE of the window's sides, and none in the
// rail's column. The rail's lines are pinned to the window while the lights go by, and a light there used to fade out
// as it came within reach of them (Jack, October 7, 2026: wall lanterns and candles vanished at random during his scroll). The lights are laid as they always were and those in the rail's
// column are then left out, so the others hang where they hung. Nothing is read or set as the page scrolls.
//
// A click on the open wall plants a taper in a small brass dish on the ledge nearest below the click (or just above
// it), where its flame is clear of photographs and of the trays; it kindles over a second and stays for the visit,
// not stored. A click on a photograph, a control, the rail's column or anywhere with no free ledge near does nothing.
//
// FLOAT_LIGHTS is the one knob for the lamps: 0 takes them away, 0.5 thins them, 1 is as built.
//
// The arch onto the nave (October 7, 2026): trays stand on its sill as on the ledges (`sill`), on the sill's front
// edge, which is the wall plane, so they ride the page like the rest. No lamp hangs across the opening (`avoid`): the
// few lamps seen through it hang in the nave and are _candles.ts's, drawn from this file's lamp (lampArt).
//
// The way out to the Western Wall (October 7, 2026; _candles-wall.ts dayPlan): the lights do not stop at the Holy
// Sepulchre's last row. They thin out: a tray or two on the church's last ledge, and two or three lamps hanging in
// the open wall round it, low enough that their chains clear the row above, so the lowest hang in the daylight that
// comes up from below and are still burning in it. These are laid in a pass of their own, after the church's and on
// their own numbers, so not one of the church's lights moves. None of them is in the rail's column.
//
// Elsewhere and the ending (October 7, 2026; _candles-wall.ts elsePlan): a second layer of these lights, mounted in
// the ending's track, for the wall that stands again from Elsewhere to the page's foot (`ending`). A click plants a
// taper anywhere on that wall as in Jerusalem. Of its own lights it has only the candles' return, where the glass's
// light goes: a tray or two on the one ledge in the open wall under Elsewhere's last row, two or three lamps hanging
// in that wall, and two trays on the sill of the ending's arch. None in the rail's column, none under the sill.
//
// Jerusalem's head (October 9, 2026: Jerusalem stands under Florence's dark plinth; `kindle`). The lights of the wall
// over the arch are not burning when the wall first comes into the window: each waits dark (its lamp or tray a faint
// shape) until its flame is first in the window, then kindles in its turn, one after another on the clock
// (_candles-ground.ts gives the turns and brings each one's light up on the stone with its flame). Once lit a light
// stays lit for the visit, whatever is laid out again. Nothing is read or set from the scroll position but that one
// test of whether a flame has yet been seen.

import { governor } from '../../../components/room/governor';
import { LEDGE_OUT, dayPlan, ledgeTop } from './_candles-wall';
import { cue } from '../../../sound/cue';

export const FLOAT_LIGHTS = 1;
/** Lamps per square px of open dark at FLOAT_LIGHTS = 1. */
const DENSITY = 1 / 110000;
const CLEAR = 40; // px from any photograph
const EDGE = 14;
/** The flames' light, per kind, before depth: what the ground (_candles-ground.ts) multiplies by. */
const GLASS: Record<string, { col: [number, number, number] }> = {
  red: { col: [1.0, 0.3, 0.13] },
  amber: { col: [1.0, 0.52, 0.2] },
  clear: { col: [1.0, 0.6, 0.28] },
};

export interface FloatRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface FloatOptions {
  host: HTMLElement;
  region: () => { top: number; bottom: number }; // document px
  photos: () => FloatRect[]; // document px
  avoid?: () => FloatRect[]; // document px: no lamp here either
  railText: () => FloatRect[]; // WINDOW px (no longer read: no light hangs in the rail's column)
  railRight: () => number; // window px (0 where there is no rail column)
  ledges?: (top: number, bottom: number) => number[]; // the wall's ledges (middles, document px) where trays may stand (none given: none; the lab page's black)
  /** the arch's sill: its ledge's middle (document px) and the opening's sides (window px); trays stand on it between them */
  sill?: () => { ledge: number; left: number; right: number } | null;
  clickable?: (x: number, yDoc: number) => boolean; // a click here is this layer's (default: anywhere in the region)
  /** The ending's layer: no lamps or trays of the general plan in `region` (which is then only where a click may
   *  plant a taper); instead a tray or two on one ledge (its middle, document px; 0: none) and a few lamps hanging
   *  from `from` to `to` (document px), none in the rail's column, and two trays, not three, on the arch's sill. */
  ending?: () => { ledge: number; from: number; to: number } | null;
  /** The lights whose flames stand between these (document px) wait dark until they are first in the window, then
   *  kindle one after another (`wait`, `wake` on their entries; the ground's loop gives the turns). null: none. */
  kindle?: () => { top: number; bottom: number; dark?: number } | null;
}
/** One light, for the ground its light falls on. */
export interface FloatEntry {
  kind: 'lamp' | 'tray' | 'taper';
  x: number; // window px (the layer spans the window's width)
  yDoc: number; // the flame's middle, document px
  z: number; // its distance from the wall, px
  I: number; // its strength before flicker
  col: [number, number, number]; // its light's colour
  smoke: number; // 0..1
  flame: HTMLElement; // the flickering part
  born: number; // performance.now() when a visitor lit it, else -1
  seed: number;
  shown: number; // 0..1: always 1 (it was the fade near the rail's lines; the ground and the nave still read it)
  lamp?: number; // 1: a hanging lamp (its bowl shades the wall below it)
  sill?: boolean; // it stands on the arch's sill (its light also falls into the opening: _candles.ts)
  /** it has not been lit yet (Jerusalem's head): no light and no flame until the ground's loop gives it its turn,
   *  which sets `wait` false, `born` to the moment it kindles, and calls `wake` with the ms until then (under 0: it
   *  was passed, not watched, and is simply lit) */
  wait?: boolean;
  wake?: (delayMs: number) => void;
  /** how long it takes to come up once kindled, ms (default 1000) */
  kindleMs?: number;
}
export interface FloatHandle {
  relayout(): void;
  entries(): readonly FloatEntry[];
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

// ---- the sprites (drawn once, at K times the unit size) -----------------------------------------------------------
const K = 2.4;
type Sprite = { body: string; flame: string; w: number; h: number; fx: number; fy: number; art?: { body: HTMLCanvasElement; flame: HTMLCanvasElement } };
const sprites = new Map<string, Sprite>();
function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * K);
  c.height = Math.round(h * K);
  const g = c.getContext('2d')!;
  g.scale(K, K);
  return { c, g };
}
/** A flame: a teardrop with a bright core and a blue foot, standing on (fx, fy). */
function flameAt(g: CanvasRenderingContext2D, fx: number, fy: number, len: number, half: number) {
  const tear = (s: number, drop: number) => {
    const foot = fy - drop;
    const top = foot - len * s;
    const hw = half * s;
    g.beginPath();
    g.moveTo(fx, top);
    g.bezierCurveTo(fx + hw * 0.45, top + (foot - top) * 0.32, fx + hw, top + (foot - top) * 0.64, fx + hw * 0.74, foot - 0.3 * hw);
    g.quadraticCurveTo(fx, foot + 0.25 * hw, fx - hw * 0.74, foot - 0.3 * hw);
    g.bezierCurveTo(fx - hw, top + (foot - top) * 0.64, fx - hw * 0.45, top + (foot - top) * 0.32, fx, top);
    g.closePath();
  };
  g.save();
  g.shadowColor = 'rgba(255,140,40,0.6)';
  g.shadowBlur = half * 1.2;
  tear(1, 0);
  g.fillStyle = 'rgba(255,128,34,0.85)';
  g.fill();
  g.restore();
  tear(0.76, len * 0.04);
  g.fillStyle = 'rgba(255,196,110,0.97)';
  g.fill();
  tear(0.48, len * 0.08);
  g.fillStyle = 'rgba(255,246,226,1)';
  g.fill();
  g.fillStyle = 'rgba(70,100,230,0.45)';
  g.beginPath();
  g.ellipse(fx, fy - len * 0.09, half * 0.42, half * 0.3, 0, 0, Math.PI * 2);
  g.fill();
}
/** A chain from (x, y0) down to (x, y1): links alternately face-on and edge-on, lit towards its foot only. */
function chain(g: CanvasRenderingContext2D, x: number, y0: number, y1: number, lit: (y: number) => number, w = 3.2, link = 7) {
  for (let y = y1, i = 0; y > y0; y -= link * 0.82, i++) {
    const k = lit(y);
    if (k < 0.01) continue;
    const a = Math.min(1, k * 1.4);
    if (i % 2 === 0) {
      g.strokeStyle = `rgba(${Math.round(70 + 150 * k)},${Math.round(44 + 96 * k)},${Math.round(20 + 40 * k)},${a})`;
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(x, y - link / 2, w / 2, link / 2, 0, 0, Math.PI * 2);
      g.stroke();
    } else {
      g.fillStyle = `rgba(${Math.round(60 + 170 * k)},${Math.round(38 + 110 * k)},${Math.round(16 + 46 * k)},${a})`;
      g.fillRect(x - 0.6, y - link, 1.2, link);
    }
  }
}
/** A hanging oil lamp, as in the Holy Sepulchre: a metal bowl on three short chains from a ring, a glass cup of oil in
 *  it with a floating wick, a finial under it, and the chain up to the vault; 64 x 560 units, the flame at (32, 492). */
function lampSprite(glass: 'red' | 'amber' | 'clear'): Sprite {
  const key = 'lamp-' + glass;
  const have = sprites.get(key);
  if (have) return have;
  const W = 64;
  const H = 560;
  const fx = 32;
  const fy = 494;
  const metal = glass === 'red' ? [196, 198, 200] : [206, 150, 72]; // silver for the red cups, brass for the others
  const m = (k: number, a = 1) => `rgba(${Math.round(metal[0] * k)},${Math.round(metal[1] * k)},${Math.round(metal[2] * k)},${a})`;
  const b = canvas(W, H);
  const g = b.g;
  // the chain to the vault, lit near the lamp and gone to the dark above
  const litUp = (y: number) => Math.pow(Math.max(0, Math.min(1, (y - 120) / (450 - 120))), 1.6);
  chain(g, fx, 0, 452, litUp);
  // the ring and the three short chains to the bowl's rim
  g.strokeStyle = m(0.75);
  g.lineWidth = 1.4;
  g.beginPath();
  g.ellipse(fx, 455, 4, 2.4, 0, 0, Math.PI * 2);
  g.stroke();
  for (const dx of [-17, 0, 17]) {
    g.strokeStyle = m(0.55 + 0.25 * (1 - Math.abs(dx) / 17), 0.95);
    g.lineWidth = 0.9;
    g.setLineDash([2.2, 1.4]);
    g.beginPath();
    g.moveTo(fx, 457);
    g.lineTo(fx + dx, 498);
    g.stroke();
  }
  g.setLineDash([]);
  // the bowl: a shallow cup of metal, lit from inside at its rim, dark below
  const bowl = g.createLinearGradient(0, 496, 0, 524);
  bowl.addColorStop(0, m(1));
  bowl.addColorStop(0.25, m(0.62));
  bowl.addColorStop(1, m(0.16));
  g.fillStyle = bowl;
  g.beginPath();
  g.moveTo(fx - 19, 498);
  g.quadraticCurveTo(fx - 18, 522, fx, 524);
  g.quadraticCurveTo(fx + 18, 522, fx + 19, 498);
  g.closePath();
  g.fill();
  // pierced work round the bowl: small dark holes
  g.fillStyle = 'rgba(10,6,3,0.75)';
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.ellipse(fx + i * 4.6, 508, 1.1, 1.8, 0, 0, Math.PI * 2);
    g.fill();
  }
  // the rim
  g.strokeStyle = m(1.15 > 1 ? 1 : 1.15);
  g.lineWidth = 1.3;
  g.beginPath();
  g.ellipse(fx, 498, 19, 2.6, 0, 0, Math.PI * 2);
  g.stroke();
  // the finial
  g.fillStyle = m(0.4);
  g.beginPath();
  g.moveTo(fx - 3, 524);
  g.quadraticCurveTo(fx, 540, fx, 548);
  g.quadraticCurveTo(fx, 540, fx + 3, 524);
  g.fill();
  g.beginPath();
  g.arc(fx, 549, 1.8, 0, Math.PI * 2);
  g.fill();

  // the flame's sprite: the glass cup lit through by it, and the flame
  const f = canvas(W, H);
  const h = f.g;
  const tint = glass === 'red' ? [222, 38, 22] : glass === 'amber' ? [236, 140, 40] : [240, 214, 160];
  const cup = h.createRadialGradient(fx, fy - 2, 1, fx, fy + 4, 20);
  cup.addColorStop(0, `rgba(${tint[0]},${Math.min(255, tint[1] + 80)},${tint[2] + 40},0.95)`);
  cup.addColorStop(0.5, `rgba(${tint[0]},${tint[1]},${tint[2]},0.75)`);
  cup.addColorStop(1, `rgba(${tint[0] * 0.5},${tint[1] * 0.4},${tint[2] * 0.4},0.35)`);
  h.fillStyle = cup;
  h.beginPath();
  h.moveTo(fx - 15, 482);
  h.lineTo(fx + 15, 482);
  h.quadraticCurveTo(fx + 15, 506, fx, 507);
  h.quadraticCurveTo(fx - 15, 506, fx - 15, 482);
  h.fill();
  // the glass's lip catching the light
  h.strokeStyle = `rgba(255,${Math.min(255, tint[1] + 120)},${tint[2] + 120},0.7)`;
  h.lineWidth = 0.9;
  h.beginPath();
  h.ellipse(fx, 482, 15, 1.8, 0, 0, Math.PI * 2);
  h.stroke();
  // the bowl's rim lit from inside (in front of the glass's foot)
  h.strokeStyle = m(1, 0.9);
  h.lineWidth = 1.1;
  h.beginPath();
  h.ellipse(fx, 498, 19, 2.6, 0, 0.1, Math.PI - 0.1);
  h.stroke();
  flameAt(h, fx, fy, 15, 4.2);
  const s: Sprite = { body: b.c.toDataURL('image/png'), flame: f.c.toDataURL('image/png'), w: W, h: H, fx, fy, art: { body: b.c, flame: f.c } };
  sprites.set(key, s);
  return s;
}
/** The hanging lamp's two drawings (its still parts; its flame and lit glass) as canvases, for the lamps that hang in
 *  the nave beyond the arch (_candles.ts draws them in its own perspective): `w` x `h` units, the flame at (fx, fy),
 *  the bowl 38 units across. */
export function lampArt(glass: 'red' | 'amber' | 'clear'): { body: HTMLCanvasElement; flame: HTMLCanvasElement; w: number; h: number; fx: number; fy: number } {
  const s = lampSprite(glass);
  return { ...s.art!, w: s.w, h: s.h, fx: s.fx, fy: s.fy };
}
/** A tray of tapers standing in sand, as in DSC_7346: a shallow brass pan; tapers of the photograph's spread of
 *  heights; 150 x 120 units, its foot at y 120; the flames' middle about y 40. */
function traySprite(seed: number): Sprite & { flames: number } {
  const key = 'tray-' + (seed % 4);
  const have = sprites.get(key);
  if (have) return have as Sprite & { flames: number };
  const R = rng(9001 + (seed % 4) * 77);
  const W = 150;
  const H = 120;
  const b = canvas(W, H);
  const g = b.g;
  const f = canvas(W, H);
  const h = f.g;
  const n = 6 + Math.floor(R() * 4);
  const tapers: [number, number][] = [];
  for (let i = 0; i < n; i++) tapers.push([22 + (106 * (i + 0.5 + (R() - 0.5) * 0.7)) / n, 34 + R() * 52]);
  tapers.sort((a, c) => c[1] - a[1]); // tall ones behind
  for (const [x, len] of tapers) {
    const top = 108 - len;
    const tg = g.createLinearGradient(0, top, 0, 108);
    tg.addColorStop(0, 'rgba(240,186,120,1)');
    tg.addColorStop(0.12, 'rgba(214,138,70,1)');
    tg.addColorStop(0.5, 'rgba(140,66,24,0.98)');
    tg.addColorStop(1, 'rgba(70,30,10,0.95)');
    g.fillStyle = tg;
    g.fillRect(x - 2.2, top, 4.4, len);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x + 1.0, top, 1.2, len);
    g.fillStyle = 'rgba(255,220,170,0.9)';
    g.fillRect(x - 2.2, top, 4.4, 1.2);
    flameAt(h, x, top - 1, 11 + R() * 3, 3.1);
  }
  // the pan: its front, lit along the lip
  const pan = g.createLinearGradient(0, 104, 0, 120);
  pan.addColorStop(0, 'rgba(250,206,130,1)');
  pan.addColorStop(0.16, 'rgba(176,112,44,1)');
  pan.addColorStop(0.24, 'rgba(96,58,22,1)');
  pan.addColorStop(0.6, 'rgba(46,27,10,1)');
  pan.addColorStop(1, 'rgba(18,10,4,1)');
  g.fillStyle = pan;
  g.beginPath();
  g.moveTo(8, 106);
  g.lineTo(142, 106);
  g.lineTo(136, 118);
  g.lineTo(14, 118);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(30,18,8,1)';
  g.fillRect(30, 118, 6, 2);
  g.fillRect(114, 118, 6, 2);
  const flameTop = Math.min(...tapers.map((t) => 108 - t[1]));
  const s = { body: b.c.toDataURL('image/png'), flame: f.c.toDataURL('image/png'), w: W, h: H, fx: 75, fy: (flameTop + 108 - 34) / 2 - 6, flames: n };
  sprites.set(key, s);
  return s;
}
/** A taper planted by the visitor: in a small brass dish of sand; 30 x 120 units, its foot at y 120, its flame at y 30. */
function taperSprite(): Sprite {
  const have = sprites.get('taper');
  if (have) return have;
  const W = 30;
  const H = 120;
  const b = canvas(W, H);
  const g = b.g;
  const tg = g.createLinearGradient(0, 32, 0, 112);
  tg.addColorStop(0, 'rgba(244,196,130,1)');
  tg.addColorStop(0.15, 'rgba(214,140,72,1)');
  tg.addColorStop(1, 'rgba(90,40,14,1)');
  g.fillStyle = tg;
  g.fillRect(12.5, 32, 5, 80);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(16, 32, 1.5, 80);
  const dish = g.createLinearGradient(0, 110, 0, 120);
  dish.addColorStop(0, 'rgba(236,176,96,1)');
  dish.addColorStop(1, 'rgba(50,30,12,1)');
  g.fillStyle = dish;
  g.beginPath();
  g.moveTo(3, 111);
  g.lineTo(27, 111);
  g.lineTo(23, 120);
  g.lineTo(7, 120);
  g.closePath();
  g.fill();
  const f = canvas(W, H);
  flameAt(f.g, 15, 31, 14, 3.6);
  const s: Sprite = { body: b.c.toDataURL('image/png'), flame: f.c.toDataURL('image/png'), w: W, h: H, fx: 15, fy: 24 };
  sprites.set('taper', s);
  return s;
}

const STYLE = `
.hc-float{position:absolute;pointer-events:none;overflow:visible;z-index:0}
.hc-float>i{position:absolute;display:block;transform-origin:50% 0;will-change:transform}
.hc-float>i.hc-lamp{animation:hc-lamp-swing var(--sw-t) ease-in-out var(--sw-d) infinite alternate;animation-play-state:var(--hc-float-play,running)}
.hc-float>i>b,.hc-float>i>u{position:absolute;inset:0;display:block;background-size:100% 100%;background-repeat:no-repeat;text-decoration:none}
.hc-float>i>u{animation:hc-float-flick var(--fl-t) linear var(--fl-d) infinite;animation-play-state:var(--hc-float-play,running)}
@keyframes hc-lamp-swing{from{transform:rotate(calc(var(--sw) * -1))}to{transform:rotate(var(--sw))}}
@keyframes hc-float-flick{0%{opacity:1}17%{opacity:.9}31%{opacity:.97}46%{opacity:.87}62%{opacity:1}78%{opacity:.93}100%{opacity:1}}
.hc-float--still>i,.hc-float--still>i.hc-lamp,.hc-float--still>i>u{animation:none}
.hc-float--driven>i>u{animation:none}
@media (prefers-reduced-motion: reduce){.hc-float>i,.hc-float>i.hc-lamp,.hc-float>i>u{animation:none}}
`;

export function mountFloatLights(o: FloatOptions): FloatHandle {
  if (FLOAT_LIGHTS <= 0) return { relayout() {}, entries: () => [], drive() {}, info: () => ({ off: true }), destroy() {} };
  if (!document.querySelector('style[data-hc-float]')) {
    const st = document.createElement('style');
    st.dataset.hcFloat = '';
    st.textContent = STYLE;
    document.head.appendChild(st);
  }
  const gov = governor();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const layer = document.createElement('div');
  layer.className = 'hc-float';
  layer.setAttribute('aria-hidden', 'true');
  if (getComputedStyle(o.host).position === 'static') o.host.style.position = 'relative';
  o.host.appendChild(layer);

  interface Light extends FloatEntry {
    el: HTMLElement;
    box: FloatRect; // in the layer, px (sprite's box)
    inRail: boolean;
    a: number;
  }
  let lights: Light[] = [];
  /** Jerusalem's head: a chain comes out of the dark over this many px under the `dark` line */
  const CHAIN_DARK = 110;
  /** the lights already kindled (Jerusalem's head), by kind and place: they stay lit when the layer is laid again */
  const woken = new Set<string>();
  let kindleIn: { top: number; bottom: number; dark?: number } | null = null;
  let layerTop = 0;
  let signature = '';
  let LW = 0;
  let LH = 0;
  /** The layer's height with the way out to the Wall under the church's region (LH where there is none). */
  let LHway = 0;
  let photos: FloatRect[] = [];
  let avoid: FloatRect[] = [];
  let railR = 0;
  /** Is this box (layer px) open: inside the layer and the window, CLEAR of every photograph, off the rail's edge, out of `avoid`? */
  const free = (l: number, t: number, r: number, b: number, clear = CLEAR, foot = LH) => {
    if (l < EDGE || r > LW - EDGE || b > foot + 4) return false;
    const dt = t + layerTop;
    const db = b + layerTop;
    for (const p of photos) if (r > p.left - clear && l < p.right + clear && db > p.top - clear && dt < p.bottom + clear) return false;
    for (const p of avoid) if (r > p.left && l < p.right && db > p.top && dt < p.bottom) return false;
    if (railR > 0 && r > railR - 24 && l < railR + 24) return false;
    return true;
  };
  function add(kind: Light['kind'], sp: Sprite, s: number, x: number, flameYLayer: number, extra: Partial<Light>, R: () => number, kindle = false): Light {
    const w = sp.w * s;
    const h = sp.h * s;
    const left = x - sp.fx * s;
    const top = flameYLayer - sp.fy * s;
    const el = document.createElement('i');
    if (kind === 'lamp') el.className = 'hc-lamp';
    const a = 1;
    el.style.cssText =
      `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px;opacity:${kindle ? 0 : a};` +
      (kind === 'lamp' ? `--sw:${(0.25 + 0.35 * R()).toFixed(2)}deg;--sw-t:${(3.6 + 2.6 * R()).toFixed(2)}s;--sw-d:${(-6 * R()).toFixed(2)}s;` : '');
    const body = document.createElement('b');
    body.style.backgroundImage = `url("${sp.body}")`;
    const flame = document.createElement('u');
    flame.style.backgroundImage = `url("${sp.flame}")`;
    flame.style.cssText += `;--fl-t:${(1.3 + 1.6 * R()).toFixed(2)}s;--fl-d:${(-3 * R()).toFixed(2)}s`;
    // (Jerusalem's head: no chain runs up into the foot of the building above; each is lost in the dark under `dark`)
    const dark = kindleIn?.dark;
    if (kind === 'lamp' && dark !== undefined && layerTop + top < dark + CHAIN_DARK) {
      // (the chain alone: the lamp and its glow are whole wherever it hangs, so none is a dim shape with half a flame)
      const a1 = Math.min(dark - (layerTop + top) + CHAIN_DARK, (sp.fy - 70) * s);
      const a0 = Math.min(dark - (layerTop + top), a1 - 40);
      const mask = `linear-gradient(to bottom, transparent ${a0.toFixed(0)}px, #000 ${a1.toFixed(0)}px)`;
      el.style.setProperty('-webkit-mask-image', mask);
      el.style.setProperty('mask-image', mask);
    }
    el.append(body, flame);
    layer.appendChild(el);
    if (kindle) {
      el.getBoundingClientRect();
      el.style.transition = 'opacity 1s ease-out';
      el.style.opacity = String(a);
    }
    const l: Light = {
      kind, x, yDoc: layerTop + flameYLayer, z: 40, I: 1, col: [1, 0.55, 0.22], smoke: 0, flame, born: kindle ? performance.now() : -1,
      seed: Math.abs(Math.sin(x * 12.9898 + flameYLayer * 78.233) * 43758.5453) % 1, shown: 1,
      el, box: { left, top, right: left + w, bottom: top + h }, inRail: railR > 0 && x < railR, a, ...extra,
    };
    // Jerusalem's head: not burning until it has been seen (the still tiers are lit: nothing kindles where nothing moves)
    if (kindleIn && !kindle && kind !== 'taper' && l.yDoc >= kindleIn.top && l.yDoc < kindleIn.bottom && gov.tier < 4 && !reduced.matches) {
      const key = `${kind}:${Math.round(x)}:${Math.round(l.yDoc)}`;
      if (!woken.has(key)) {
        l.wait = true;
        l.kindleMs = 1500;
        // (unlit it is not there at all: in this dark a lamp is seen by its own flame, and a faint body read as a grey ghost)
        body.style.opacity = '0';
        flame.style.opacity = '0';
        l.wake = (delayMs: number) => {
          woken.add(key);
          const how = delayMs < 0 ? 'none' : `opacity 1500ms ease-out ${Math.round(delayMs)}ms`;
          // (the metal is seen by the flame: it comes up behind it, never a dim body with no light in it)
          body.style.transition = delayMs < 0 ? 'none' : `opacity 1500ms ease-in ${Math.round(delayMs)}ms`;
          body.style.opacity = '1';
          // (where no ground drives the flame, it comes up with the body)
          if (!layer.classList.contains('hc-float--driven')) {
            flame.style.transition = how;
            flame.style.opacity = '';
          }
        };
      }
    }
    lights.push(l);
    return l;
  }
  const lampFits = (x: number, fy: number, s: number, sp: Sprite, foot = LH) => {
    // the bowl and the flame's glow, and the chain above it as far as it shows (about 300 units)
    const bw = 26 * s;
    if (!free(x - bw, fy - 40 * s, x + bw, fy + 60 * s, CLEAR, foot)) return false;
    return free(x - 8 * s, fy - (sp.fy - 150) * s, x + 8 * s, fy - 40 * s, CLEAR * 0.6, foot);
  };
  const lit: { x: number; yDoc: number }[] = [];

  function layout() {
    const hr = o.host.getBoundingClientRect();
    const hostTop = hr.top + window.scrollY;
    const W = document.documentElement.clientWidth;
    const reg = o.region();
    photos = o.photos();
    avoid = o.avoid?.() ?? [];
    railR = o.railRight();
    const sl = o.sill?.() ?? null;
    const way = dayPlan();
    const own = o.ending?.() ?? null;
    kindleIn = o.kindle?.() ?? null;
    const sig = [W, kindleIn ? `k${Math.round(kindleIn.top)},${Math.round(kindleIn.bottom)},${Math.round(kindleIn.dark ?? 0)}` : '', Math.round(reg.top), Math.round(reg.bottom), Math.round(hr.left), own ? `e${Math.round(own.ledge)},${Math.round(own.from)},${Math.round(own.to)}` : '', way ? `${Math.round(way.ledge)},${Math.round(way.sepFoot)},${Math.round(way.wallTop)},${way.vh}` : '', sl ? `${Math.round(sl.ledge)},${Math.round(sl.left)},${Math.round(sl.right)}` : '', ...photos.map((p) => `${Math.round(p.left)},${Math.round(p.top)},${Math.round(p.right)},${Math.round(p.bottom)}`), ...avoid.map((p) => `${Math.round(p.top)},${Math.round(p.bottom)}`)].join('|');
    if (sig === signature) return;
    signature = sig;
    layerTop = reg.top;
    const H = Math.max(0, reg.bottom - reg.top);
    LW = W;
    LH = H;
    LHway = way ? Math.max(H, way.wallTop - reg.top) : H;
    layer.style.cssText = `left:${-hr.left}px;top:${reg.top - hostTop}px;width:${W}px;height:${LHway}px`;
    layer.replaceChildren();
    lights = [];
    const R = rng(7346 + W);
    // the trays, on the ledges, where a tray and its flames stand clear (a few to each ledge's open stretches)
    for (const ly of own ? [] : o.ledges?.(reg.top, reg.bottom) ?? []) {
      const foot = ledgeTop(ly) - layerTop;
      let lastX = -1e9;
      for (let x = EDGE + 60; x < W - EDGE - 60; x += 24) {
        if (x - lastX < 260) continue;
        const s = 0.95 + 0.3 * R();
        const sp = traySprite(Math.floor(R() * 4));
        if (!free(x - 75 * s - 6, foot - 120 * s - 40, x + 75 * s + 6, foot + 2)) continue;
        if (R() < 0.35) { lastX = x; continue; }
        lastX = x;
        const t = traySprite(Math.floor(R() * 4));
        add('tray', t, s, x, foot - (120 - t.fy) * s, { z: 36, I: 0.55 + 0.05 * t.flames, col: [1, 0.55, 0.22], smoke: R() < 0.4 ? 1 : 0 }, R);
      }
    }
    // the trays on the arch's sill: one in each outer third of the opening, the middle left open to the nave
    if (sl && ledgeTop(sl.ledge) > reg.top && sl.ledge < reg.bottom) {
      const foot = ledgeTop(sl.ledge) - layerTop;
      const span = sl.right - sl.left;
      for (const [u, s, v] of [[0.2, 1.16, 1], [0.775, 1.04, 2], [0.93, 0.9, 3]] as const) {
        if (v === 3 && (span < 900 || own)) continue;
        const t = traySprite(v);
        add('tray', t, s, sl.left + u * span, foot - (120 - t.fy) * s, { z: 36, I: 0.55 + 0.05 * t.flames, col: [1, 0.55, 0.22], smoke: 0, sill: true }, R);
      }
    }
    // the lamps, hanging in the open dark at different depths (0 near the viewer, 1 near the wall)
    let open = 0;
    const S = 4000;
    for (let i = 0; i < S; i++) {
      const px = R() * W;
      const py = R() * H;
      if (free(px, py, px + 2, py + 2)) open++;
    }
    const area = (open / S) * W * H;
    const n = own ? 0 : Math.round(area * DENSITY * FLOAT_LIGHTS);
    const placed: { x: number; y: number; s: number }[] = [];
    const kinds: ('red' | 'amber' | 'clear')[] = ['amber', 'amber', 'red', 'clear', 'red', 'amber'];
    for (let tries = 0; placed.length < n && tries < n * 80; tries++) {
      const depth = Math.pow(R(), 0.9);
      const s = 1.12 - 0.5 * depth; // the lamp's scale: its bowl 43 down to 24 px across
      const glass = kinds[Math.floor(R() * kinds.length)];
      const sp = lampSprite(glass);
      const x = R() * W;
      const y = R() * H;
      if (!lampFits(x, y, s, sp)) continue;
      let near = false;
      for (const q of placed) if (Math.hypot(q.x - x, (q.y - y) * 0.7) < 120 + 90 * (q.s + s)) { near = true; break; }
      if (near) continue;
      placed.push({ x, y, s });
      add('lamp', sp, s, x, y, { z: 34 + 120 * (1 - depth), I: 1.0, col: GLASS[glass].col, smoke: 0, lamp: 1 }, R);
    }
    // the way out to the Wall: the last lights, on their own numbers (so the church's above are as they were)
    if (way && way.ledge > reg.bottom) {
      const vh = window.innerHeight;
      const top = ledgeTop(way.ledge);
      const Rw = rng(8632 + W);
      const left = Math.max(EDGE, railR + 24);
      const wide = W - left > 1300;
      // a tray or two on the last ledge, clear of the row above
      const foot = top - layerTop;
      const stood: number[] = [];
      for (let tries = 0; stood.length < (wide ? 2 : 1) && tries < 60; tries++) {
        const s = 0.92 + 0.2 * Rw();
        const x = left + 110 + Rw() * (W - left - 220);
        const t = traySprite(Math.floor(Rw() * 4));
        if (stood.some((q) => Math.abs(q - x) < 420)) continue;
        if (!free(x - 75 * s - 6, foot - 120 * s - 40, x + 75 * s + 6, foot + 2, CLEAR, LHway)) continue;
        stood.push(x);
        add('tray', t, s, x, foot - (120 - t.fy) * s, { z: 36, I: 0.55 + 0.05 * t.flames, col: [1, 0.55, 0.22], smoke: stood.length === 1 ? 1 : 0 }, Rw);
      }
      // two or three lamps in the open wall: the first low, under the ledge, in the daylight; the others where their
      // chains clear the row above. None lower than a lamp's own height over the Wall's label.
      const hung: { x: number; y: number; s: number }[] = [];
      const want = wide ? 3 : 2;
      const lowest = way.wallTop - 24 - layerTop;
      for (let tries = 0; hung.length < want && tries < 400; tries++) {
        const depth = Math.pow(Rw(), 0.9);
        const s = 1.12 - 0.5 * depth;
        const glass = kinds[Math.floor(Rw() * kinds.length)];
        const sp = lampSprite(glass);
        const x = left + 60 + Rw() * (W - left - 120);
        const from = hung.length === 0 ? foot + LEDGE_OUT + 0.1 * vh : way.sepFoot - layerTop;
        const y = from + Rw() * (lowest - 60 * s - from);
        if (y + 60 * s > lowest || !lampFits(x, y, s, sp, LHway)) continue;
        if (stood.some((q) => Math.abs(q - x) < 140)) continue; // (not hanging, nor its chain, in front of a tray)
        if (hung.some((q) => Math.hypot(q.x - x, (q.y - y) * 0.7) < 120 + 150 * (q.s + s))) continue;
        hung.push({ x, y, s });
        add('lamp', sp, s, x, y, { z: 34 + 120 * (1 - depth), I: 1.0, col: GLASS[glass].col, smoke: 0, lamp: 1 }, Rw);
      }
    }
    // the ending: the candles come back where the glass's light goes. A tray or two on the one ledge of the open wall
    // under Elsewhere's last row, and two or three lamps hanging in that wall, on their own numbers; none in the
    // rail's column
    if (own) {
      const Re = rng(9406 + W);
      const left = Math.max(EDGE, railR + 24);
      const wide = W - left > 1300;
      const stood: number[] = [];
      if (own.ledge > 0) {
        const foot = ledgeTop(own.ledge) - layerTop;
        for (let tries = 0; stood.length < (wide ? 2 : 1) && tries < 80; tries++) {
          const s = 0.92 + 0.2 * Re();
          const x = left + 130 + Re() * (W - left - 260);
          const t = traySprite(Math.floor(Re() * 4));
          if (stood.some((q) => Math.abs(q - x) < 460)) continue;
          if (!free(x - 75 * s - 6, foot - 120 * s - 40, x + 75 * s + 6, foot + 2)) continue;
          stood.push(x);
          add('tray', t, s, x, foot - (120 - t.fy) * s, { z: 36, I: 0.55 + 0.05 * t.flames, col: [1, 0.55, 0.22], smoke: stood.length === 1 ? 1 : 0 }, Re);
        }
      }
      const hung: { x: number; y: number; s: number }[] = [];
      const want = wide ? 3 : 2;
      const lo = own.from - layerTop;
      const hi = own.to - layerTop;
      for (let tries = 0; hung.length < want && tries < 600; tries++) {
        const depth = Math.pow(Re(), 0.9);
        const s = 1.12 - 0.5 * depth;
        const glass = kinds[Math.floor(Re() * kinds.length)];
        const sp = lampSprite(glass);
        const x = left + 60 + Re() * (W - left - 120);
        const y = lo + Re() * (hi - 60 * s - lo);
        if (y + 60 * s > hi || !lampFits(x, y, s, sp)) continue;
        if (stood.some((q) => Math.abs(q - x) < 140)) continue; // (not hanging, nor its chain, in front of a tray)
        if (hung.some((q) => Math.hypot(q.x - x, (q.y - y) * 0.7) < 120 + 150 * (q.s + s))) continue;
        hung.push({ x, y, s });
        add('lamp', sp, s, x, y, { z: 34 + 120 * (1 - depth), I: 1.0, col: GLASS[glass].col, smoke: 0, lamp: 1 }, Re);
      }
    }
    for (const c of lit) {
      const sp = taperSprite();
      add('taper', sp, 1.1, c.x, c.yDoc - layerTop, { z: 16, I: 0.62, col: [1, 0.56, 0.22], smoke: 1 }, R);
    }
    // none in the rail's column: laid with the rest (so the rest hang where they hung), then left out
    lights = lights.filter((l) => {
      if (!l.inRail) return true;
      l.el.remove();
      return false;
    });
  }

  let visible = false;
  // A click on the open wall plants a taper on the ledge nearest below it (or just above it).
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
    if (x < 0 || x > LW || yl < 0 || yl > LHway) { lastClick = 'outside the gallery'; return; }
    if (railR > 0 && x < railR + 24) { lastClick = 'in the rail'; return; }
    const yDoc = yl + layerTop;
    if (o.clickable && !o.clickable(e.clientX, yDoc)) { lastClick = 'not the wall'; return; }
    const sp = taperSprite();
    const s = 1.1;
    const cands = (o.ledges?.(yDoc - 260, yDoc + 380) ?? []).map((ly) => ledgeTop(ly)).sort((a, b) => {
      const da = a >= yDoc ? a - yDoc : (yDoc - a) * 1.8;
      const db = b >= yDoc ? b - yDoc : (yDoc - b) * 1.8;
      return da - db;
    });
    for (const foot of cands) {
      const fl = foot - layerTop;
      if (!free(x - 16 * s, fl - 120 * s - 24, x + 16 * s, fl + 2, 24, LHway)) continue;
      if (lights.some((l) => l.kind !== 'lamp' && Math.abs(l.x - x) < (l.box.right - l.box.left) / 2 + 14 && Math.abs(l.yDoc - (foot - 96 * s)) < 80)) continue;
      if (lit.length >= 80) lit.shift();
      const fy = fl - (120 - sp.fy) * s;
      lit.push({ x, yDoc: fy + layerTop });
      add('taper', sp, s, x, fy, { z: 16, I: 0.62, col: [1, 0.56, 0.22], smoke: 1 }, rng(Math.floor(e.clientX * 31 + e.clientY * 17 + lit.length * 101)), true);
      lastClick = 'lit';
      // (the sound's cue, sound/cue.ts: nothing unless sound is on)
      cue('candle', { x: e.clientX });
      return;
    }
    lastClick = 'no free ledge near';
  };
  window.addEventListener('click', onClick);
  const still = () => gov.tier >= 4;
  const play = () => {
    layer.classList.toggle('hc-float--still', still());
    layer.style.setProperty('--hc-float-play', visible ? 'running' : 'paused');
  };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; play(); if (visible) layout(); }) : null;
  io?.observe(layer);
  if (!io) visible = true;
  const onResize = () => { signature = ''; layout(); };
  window.addEventListener('resize', onResize);
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => layout()) : null;
  ro?.observe(o.host.closest('.scroll') ?? document.body);
  gov.onChange(play);
  layout();
  play();

  return {
    relayout: () => layout(),
    entries: () => lights,
    drive: (on: boolean) => layer.classList.toggle('hc-float--driven', on),
    info: () => ({ waiting: lights.filter((l) => l.wait).length, lights: lights.length, lamps: lights.filter((l) => l.kind === 'lamp').length, trays: lights.filter((l) => l.kind === 'tray').length, tapers: lit.length, inRail: lights.filter((l) => l.inRail).length, lastClick, visible }),
    destroy() {
      io?.disconnect();
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('click', onClick);
      layer.remove();
    },
  };
}
