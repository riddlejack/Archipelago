// Glazed tiles and glazed brick, as Samarkand, Bukhara and Isfahan wear them (registan.py): cobalt, turquoise and white let into buff brick. Eight patterns are drawn once, as a
// setter lays them out, each a square that repeats; where a pattern leaves the brick bare the picture is empty, and the wall's own brick shows. Only a place that has tiles draws them.
import * as THREE from 'three/webgpu';
import { abs, dFdx, dFdy, exp2, float, floor, fract, int, min, mix, oneMinus, sin, smoothstep, step, texture, vec2, vec3 } from './nodes';
import { noiseTexture } from './noise';
import { LETTERS } from './writing';

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type N = any;

const S = 1024, LAYERS = 8;
/** metres to a square of each at scale one; a band is one high, and its square four long */
const EACH = [3.8, 1.9, 2.6, 2.4, 1, 1, 2.0, 1], BANDS = [0, 0, 0, 0, 1, 1, 0, 1];
const COBALT = '#1f3e8e', DEEP = '#1a2f69', TURQUOISE = '#369fae', WHITE = '#dedbd0', OCHRE = '#c5822f', RUST = '#a8552a', GREEN = '#2f7d62';

type Pen = OffscreenCanvasRenderingContext2D;

/** Bricks laid one by one, `many` to a side: `what` says the glaze of each, or none. */
function chart(g: Pen, many: number, tall: number, what: (x: number, y: number) => string | null): void {
  const w = S / many, h = S / tall, gap = Math.max(0.7, w * 0.05);
  for (let y = 0; y < tall; y++) for (let x = 0; x < many; x++) {
    const c = what(x, y);
    if (!c) continue;
    g.fillStyle = c;
    g.fillRect(x * w + gap / 2, y * h + gap / 2, w - gap, h - gap);
  }
}

/** Whatever `draw` draws, once more over every edge it crosses, so that the square repeats without a seam. */
function round(g: Pen, x: number, y: number, r: number, draw: () => void): void {
  for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
    if (x + dx + r < 0 || x + dx - r > S || y + dy + r < 0 || y + dy - r > S) continue;
    g.save(); g.translate(x + dx, y + dy); draw(); g.restore();
  }
}

function petals(g: Pen, many: number, r: number, wide: number, colour: string, from = 0): void {
  g.fillStyle = colour;
  for (let i = 0; i < many; i++) {
    g.save(); g.rotate((i / many) * Math.PI * 2);
    g.beginPath(); g.moveTo(from, 0); g.quadraticCurveTo((from + r) * 0.55, wide, r, 0); g.quadraticCurveTo((from + r) * 0.55, -wide, from, 0); g.fill();
    g.restore();
  }
}
const disc = (g: Pen, r: number, colour: string): void => { g.fillStyle = colour; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };

/** Lozenges of glazed brick, one in the other, with a square spiral in the heart of each. */
function maze(g: Pen): void {
  chart(g, 64, 64, (x, y) => {
    const a = x - 31.5, b = y - 31.5, d = Math.abs(a) + Math.abs(b), quarter = (a > 0 ? 0 : 1) ^ (b > 0 ? 0 : 1) ? (a > 0 ? 3 : 1) : a > 0 ? 0 : 2;
    const from = Math.abs(64 - d) < d ? 64 - d : d; // (the corners of the square are the middle of another)
    if (d >= 30 && d < 33.5) return TURQUOISE;
    if (d > 32) { const r = from; return r > 24 && r < 27 ? COBALT : r > 17 && r < 20 ? TURQUOISE : (r + quarter * 2) % 8 < 2 && r < 15 ? COBALT : null; }
    if (d > 24.5 && d < 27.5) return COBALT;
    if (d < 21) return (d + quarter * 2) % 8 < 2.2 ? COBALT : d < 2 ? TURQUOISE : null;
    return null;
  });
}

/** The smaller one on shafts and in panels: turquoise lines aslant, crossed by cobalt, a white brick where they meet. */
function lattice(g: Pen): void {
  chart(g, 32, 32, (x, y) => {
    const p = (x + y) % 16, q = (x - y + 32) % 16;
    if (p < 1 && q < 1 || p === 8 && q === 8) return WHITE;
    if (p < 1 || q < 1) return TURQUOISE;
    const a = Math.min(Math.abs(p - 8.5), 9), b = Math.min(Math.abs(q - 8.5), 9), r = Math.max(a, b);
    return r < 4 && r >= 3 ? COBALT : r < 1 ? COBALT : null;
  });
}

/** Vines and flowers cut out of tiles, on cobalt. */
function flowers(g: Pen): void {
  let seed = 7; const lot = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = COBALT; g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  const spots: [number, number, number][] = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) spots.push([(i + 0.5 * (j % 2) + 0.25 + (lot() - 0.5) * 0.16) * S / 4, (j + 0.5 + (lot() - 0.5) * 0.16) * S / 4, (i + j) % 2 ? 1 : -1]);
  for (const [x, y, hand] of spots) round(g, x, y, S * 0.24, () => { // each stem winds into a round, and leaves go off it
    const turn = x * 0.02;
    g.rotate(turn);
    g.strokeStyle = TURQUOISE; g.lineWidth = 6;
    g.beginPath();
    for (let t = 0; t <= 60; t++) { const k = t / 60, r = S * 0.175 * (1 - 0.8 * k), a = hand * k * 8.2; t ? g.lineTo(r * Math.cos(a), r * Math.sin(a)) : g.moveTo(r * Math.cos(a), r * Math.sin(a)); }
    g.stroke();
    for (let t = 3; t < 60; t += 4) {
      const k = t / 60, r = S * 0.175 * (1 - 0.8 * k), a = hand * k * 8.2, out = t % 8 < 4 ? 1 : -1;
      g.save(); g.translate(r * Math.cos(a), r * Math.sin(a)); g.rotate(a + hand * (Math.PI / 2) + out * 0.9);
      g.fillStyle = t % 12 < 4 ? OCHRE : t % 12 < 8 ? TURQUOISE : GREEN;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(16, 13, 38, 0); g.quadraticCurveTo(16, -13, 0, 0); g.fill();
      g.restore();
    }
  });
  spots.forEach(([x, y], i) => round(g, x, y, 60, () => {
    g.rotate(i);
    if (i % 3 === 0) { petals(g, 8, 56, 26, RUST); petals(g, 8, 44, 18, OCHRE); disc(g, 13, WHITE); disc(g, 6, COBALT); }
    else { petals(g, 6, 40, 26, WHITE); disc(g, 12, OCHRE); }
  }));
  for (let i = 0; i < 46; i++) { const x = lot() * S, y = lot() * S; round(g, x, y, 24, () => { g.rotate(i); petals(g, 5, 21, 15, WHITE); disc(g, 6, i % 2 ? OCHRE : TURQUOISE); }); }
}

/** Rosettes of ten points in a net of small stars: white lines, cobalt and turquoise between them, bare brick for the ground. */
function stars(g: Pen): void {
  const R = S * 0.25;
  const rosette = (x: number, y: number, turn: number, a: string, b: string): void => round(g, x, y, R * 1.5, () => {
    g.rotate(turn);
    g.strokeStyle = WHITE; g.lineWidth = 7;
    for (let i = 0; i < 12; i++) { // petals like the blades of an oar
      g.save(); g.rotate((i / 12) * Math.PI * 2);
      g.beginPath(); g.moveTo(R * 0.40, 0); g.lineTo(R * 0.55, R * 0.125); g.lineTo(R * 0.93, R * 0.125); g.lineTo(R * 1.10, 0); g.lineTo(R * 0.93, -R * 0.125); g.lineTo(R * 0.55, -R * 0.125); g.closePath();
      g.fillStyle = i % 2 ? a : b; g.fill(); g.stroke();
      g.restore();
    }
    petals(g, 12, R * 0.42, R * 0.10, WHITE); disc(g, R * 0.24, a); petals(g, 6, R * 0.2, R * 0.07, WHITE);
  });
  rosette(S / 4, S / 4, 0, COBALT, TURQUOISE); rosette(S * 0.75, S * 0.75, 0, TURQUOISE, COBALT);
  for (const [x, y] of [[0.75, 0.25], [0.25, 0.75]]) round(g, x * S, y * S, R * 1.2, () => { petals(g, 8, R * 0.95, R * 0.19, COBALT, R * 0.1); petals(g, 8, R * 0.72, R * 0.11, WHITE, R * 0.1); disc(g, R * 0.24, OCHRE); petals(g, 8, R * 0.24, R * 0.09, COBALT); });
  for (const [x, y] of [[0.5, 0.25], [0.25, 0.5], [0, 0.25], [0.25, 0], [0.5, 0.75], [0.75, 0.5], [0, 0.75], [0.75, 0]]) round(g, x * S, y * S, 40, () => { petals(g, 5, 38, 20, TURQUOISE); disc(g, 9, WHITE); });
}

/** Letters built of bricks, as the builders of Samarkand wrote round their portals, in two lines: signs as angular as theirs, but no words. */
function angular(g: Pen): void {
  const signs = ['1111 1..1 1.11 1.1. 1111', '1..1 1..1 1..1 1..1 1111', '1111 ...1 1111 1... 1111', '1.1. 1.1. 1.1. 1.1. 1111', '1111 1..1 1..1 1111 1...', '...1 ...1 ...1 ...1 1111', '1111 1... 1.11 1..1 1111', '.1.. .1.. 11.1 .1.1 1111'].map((q) => q.split(' '));
  chart(g, 80, 16, (x, y) => {
    const line = y < 8 ? 0 : 1, row = (y % 8) - 1, at = (x + line * 3) % 80, k = Math.floor(at / 5), sign = signs[(k * 5 + line * 3 + Math.floor(k / 3)) % 8];
    if (y === 0 || y === 15) return x % 2 ? DEEP : WHITE;
    if (row < 0 || row > 4) return null;
    return at % 5 < 4 && sign[row][at % 5] === '1' || row === 4 && k % 4 !== 3 ? (line ? TURQUOISE : DEEP) : null;
  });
}

/** A narrow border: a chain of small panels between white lines. */
function chain(g: Pen): void {
  g.fillStyle = COBALT; g.fillRect(0, 0, S, S);
  g.fillStyle = WHITE; g.fillRect(0, S * 0.07, S, S * 0.06); g.fillRect(0, S * 0.87, S, S * 0.06);
  for (let i = 0; i < 4; i++) for (const half of [0, 0.5]) {
    const x = (i + 0.25 + half) * S / 4;
    g.save(); g.translate(x, S / 2); g.scale(0.25, 1); // (the square is four times as long as it is high)
    if (half) { petals(g, 4, S * 0.34, S * 0.2, WHITE); petals(g, 4, S * 0.25, S * 0.13, RUST); disc(g, S * 0.06, OCHRE); }
    else { g.fillStyle = WHITE; g.beginPath(); g.ellipse(0, 0, S * 0.42, S * 0.27, 0, 0, 7); g.fill(); g.fillStyle = i % 2 ? OCHRE : TURQUOISE; g.beginPath(); g.ellipse(0, 0, S * 0.36, S * 0.21, 0, 0, 7); g.fill(); petals(g, 6, S * 0.17, S * 0.09, i % 2 ? COBALT : WHITE); }
    g.restore();
  }
}

/** The skin of a dome: glazed bricks, no two of one turquoise, a darker one here and there, and some whose glaze has gone. */
function skin(g: Pen): void {
  let seed = 11; const lot = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rows = 40, long = 10;
  for (let y = 0; y < rows; y++) for (let x = 0; x < long; x++) {
    const k = lot(), l = lot();
    if (k > 0.985) continue;
    g.fillStyle = k > 0.95 ? '#2a5f8c' : `hsl(${181 + l * 11} ${42 + lot() * 14}% ${32 + lot() * 11}%)`;
    const w = S / long, h = S / rows, x0 = (x + (y % 2) / 2) * w;
    for (const dx of [0, -S]) g.fillRect(x0 + dx + 1.5, y * h + 1.5, w - 3, h - 3);
  }
}

/** Writing in white on cobalt over a fine turquoise scroll (writing.ts says what it reads). */
function script(g: Pen): void {
  g.fillStyle = DEEP; g.fillRect(0, 0, S, S);
  g.strokeStyle = TURQUOISE; g.lineWidth = 6;
  for (let i = 0; i < 16; i++) { const x = ((i + 0.5) * S) / 16; g.save(); g.translate(x, S * (i % 2 ? 0.36 : 0.64)); g.scale(0.25, 1); g.beginPath(); for (let t = 0; t < 40; t++) { const r = S * 0.2 * (1 - t / 48), a = t * 0.2 * (i % 2 ? 1 : -1); t ? g.lineTo(r * Math.cos(a), r * Math.sin(a)) : g.moveTo(r * Math.cos(a), r * Math.sin(a)); } g.stroke(); g.restore(); }
  g.save(); g.translate(0, S * 0.12); g.scale(S / 1024, (S * 0.76) / 256); g.beginPath(); g.rect(0, 0, 1024, 256); g.clip(); g.translate(-280, 0); g.fillStyle = g.strokeStyle = WHITE; g.lineWidth = 3; const p = new Path2D(LETTERS); g.fill(p); g.stroke(p); g.restore();
  g.save(); g.translate(0, S / 2); g.scale(0.25, 1); disc(g, S * 0.4, WHITE); disc(g, S * 0.35, COBALT); petals(g, 8, S * 0.3, S * 0.12, OCHRE); g.translate(S * 4, 0); disc(g, S * 0.4, WHITE); disc(g, S * 0.35, COBALT); petals(g, 8, S * 0.3, S * 0.12, OCHRE); g.restore();
  for (const y of [0.02, 0.92]) { g.fillStyle = TURQUOISE; g.fillRect(0, S * y, S, S * 0.06); g.fillStyle = WHITE; g.fillRect(0, S * (y + 0.022), S, S * 0.016); }
}

/** All patterns, one behind the other; or nothing, for a place without tiles. */
export function tileSheet(any: boolean): THREE.DataArrayTexture | null {
  if (!any) return null;
  const data = new Uint8Array(S * S * 4 * LAYERS);
  [maze, lattice, flowers, stars, angular, chain, skin, script].forEach((draw, i) => {
    const g = new OffscreenCanvas(S, S).getContext('2d', { willReadFrequently: true })!;
    g.translate(0, S); g.scale(1, -1); // (up is up)
    draw(g);
    const px = g.getImageData(0, 0, S, S).data;
    for (let q = 0; q < px.length; q += 4) for (let c = 0; c < 3; c++) px[q + c] *= px[q + 3] / 255; // so that a brick's edge blurs into the next one and not into black
    data.set(px, i * S * S * 4);
  });
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));

/** One spot of such a wall. `size` fiftieths: which pattern times sixteen, and its scale; 128 more where the pattern runs upward. `s` metres along the wall, `y` metres over the pattern's foot. */
export function tiled(sheet: THREE.DataArrayTexture, at: { s: N; y: N; px: N; tone: N; size: N; run: N; cloud: N }, out: { col: N; tilt: N; ao: N; rough: N }): void {
  const code = floor(at.size.mul(50).add(0.5)).toVar(), up = step(127.5, code).toVar(), rest = code.sub(up.mul(128)).toVar(), layer = floor(rest.div(16)).toVar(), bare = up.mul(step(abs(layer.sub(6)), 0.5)).toVar() /* a dome's skin never runs upward: so it says there is no tile at all */, k = rest.sub(layer.mul(16)).toVar();
  const pick = (list: number[]): N => list.reduce((a: N, v, i) => a.add(step(abs(layer.sub(i)), 0.5).mul(v)), float(0));
  const band = pick(BANDS).toVar(), each = exp2(k.sub(8).div(4)).mul(pick(EACH)).toVar();
  const st = mix(vec2(at.s, at.y), vec2(at.y, at.s), up).toVar(), uv = st.div(each).mul(vec2(mix(float(1), float(0.25), band), 1)).toVar();
  const px = at.px, close = smoothstep(0.03, 0.008, px).toVar(), some = smoothstep(0.14, 0.04, px).toVar();
  // the brick under it and between it: thin courses, each brick burnt its own shade
  const row = floor(at.y.div(0.065)).toVar(), bx = at.s.div(0.25).add(fract(row.mul(0.5))).toVar(), one = h2(floor(bx), row).toVar();
  const ey = min(fract(at.y.div(0.065)), oneMinus(fract(at.y.div(0.065)))).mul(0.065), ex = min(fract(bx), oneMinus(fract(bx))).mul(0.25), joint = smoothstep(0.009, 0.003, min(ex, ey)).mul(close).toVar();
  const old = texture(noiseTexture(), vec2(at.s, at.y).div(3.1)).toVar(), fine = texture(noiseTexture(), vec2(at.s, at.y).div(0.43)).toVar();
  const brick = vec3(at.tone).mul(mix(float(1), one.mul(0.42).add(0.79), some)).mul(old.r.sub(0.5).mul(0.22).add(1)).mul(fine.b.sub(0.5).mul(0.24).mul(close).add(1)).toVar();
  brick.assign(mix(brick, brick.mul(vec3(1.28, 1.26, 1.20)), joint.mul(0.6)));
  // and the glaze on it, gone here and there where frost got under it
  const t = (texture(sheet, uv) as N).depth(int(layer)).grad(dFdx(uv), dFdy(uv)).toVar();
  const lost = smoothstep(0.735, 0.76, old.b.mul(0.55).add(fine.r.mul(0.45))).mul(0.8).toVar(), held = oneMinus(lost).mul(oneMinus(bare)).toVar(), glaze = t.a.mul(held).toVar();
  const cell = vec2(floor(at.s.div(0.12)), floor(at.y.div(0.12))).toVar(), who = h2(cell.x, cell.y).toVar(), who2 = h2(cell.y.add(3.7), cell.x).toVar();
  const ink = t.rgb.mul(held).mul(mix(float(1), who.mul(0.30).add(0.85), some)).toVar();
  out.col.assign(brick.mul(oneMinus(glaze)).add(ink));
  out.col.mulAssign(oneMinus(smoothstep(0.55, 0.9, at.run).mul(0.16))).mulAssign(at.cloud.sub(0.5).mul(0.12).add(1));
  out.tilt.assign(vec2(who.sub(0.5), who2.sub(0.5)).mul(0.055).mul(glaze).mul(smoothstep(0.10, 0.02, px)).add(vec2(fine.r.sub(0.5), fine.b.sub(0.5)).mul(0.22).mul(close).mul(oneMinus(glaze))));
  out.ao.mulAssign(oneMinus(joint.mul(oneMinus(glaze)).mul(0.25)));
  out.rough.assign(mix(float(0.92), mix(float(0.40), float(0.27), close), glaze));
}
