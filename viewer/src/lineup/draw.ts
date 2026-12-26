// The world as the graphics card sees it when only shapes count: how far everything is, what kind of thing it is, which way it faces.
// Plain WebGL 2 on a canvas of its own, so that it runs in a worker, whatever the page itself is drawn with.
import { matrix } from './camera';
import type { Grid, House, Scene } from './types';
import type { Moved } from './settle';

export const AWAY = 'the graphics card went away';
export const SKY = 0, HOUSE = 1, GROUND = 2, OTHER = 3, /** what covers the ground, where the map tells it */ WATER = 4, WAY = 5, /** woods, hedges, single trees */ TREE = 6;
/** Whether that is ground of any sort. */
export const flat = (kind: number): boolean => kind === GROUND || kind === WATER || kind === WAY;
/** Distances are written as a number from 0 to 65535, even steps of the logarithm from 2 ** LOW to 2 ** (LOW + SPAN) meters. */
export const LOW = -1, SPAN = 17;
export const metres = Float32Array.from({ length: 65536 }, (_, i) => 2 ** (LOW + (i / 65535) * SPAN));

const VERTEX = `#version 300 es
layout(location=0) in vec3 at; uniform mat4 to; uniform vec3 eye; out vec3 p; out vec3 spot;
void main(){ p = at - eye; spot = at; gl_Position = vec4(at, 1.) * to; }`; // the matrix is handed over row by row
const FRAGMENT = `#version 300 es
precision highp float; in vec3 p; in vec3 spot; uniform vec3 back; uniform float kind, clear; uniform bool plan; uniform sampler2D cover0, cover1; uniform vec2 halves; uniform float sea; out vec4 o;
void main(){
  float d = length(p); if (d < clear) discard;
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  float v = plan ? clamp((p.y + 1000.) / 10000., 0., 1.) : clamp((log2(max(-dot(p, back), .001)) - float(${LOW})) / float(${SPAN}), 0., 1.);
  float q = floor(v * 65535. + .5), way = abs(n.y) > .7 ? 0. : 1. + floor(mod(atan(n.x, n.z) / 6.2831853 + 1., 1.) * 254.);
  float what = kind, far = max(abs(spot.x), abs(spot.z));
  if (kind == ${GROUND}. && !plan && far < halves.y) { vec2 c = far < halves.x ? texture(cover0, spot.xz / halves.x * .5 + .5).rg : texture(cover1, spot.xz / halves.y * .5 + .5).rg; if (c.r > .5) what = ${WATER}.; else if (c.g > .5) what = ${WAY}.; }
  else if (kind == ${GROUND}. && !plan && halves.y > 0. && spot.y < sea) what = ${WATER}.; // (the open sea, farther out than the map was asked)
  o = vec4(floor(q / 256.) / 255., mod(q, 256.) / 255., way / 255., what / 255.);
}`;

/** Which triangle it is: the number of its last corner, and of the shell it belongs to. */
const NAMED = `#version 300 es
layout(location=0) in vec3 at; uniform mat4 to; uniform vec3 eye; out vec3 p; flat out int name;
void main(){ p = at - eye; name = gl_VertexID; gl_Position = vec4(at, 1.) * to; }`;
const NAMES = `#version 300 es
precision highp float; precision highp int; in vec3 p; flat in int name; uniform float clear, shell; out vec4 o;
void main(){ if (length(p) < clear) discard; o = vec4(float(name & 255), float((name >> 8) & 255), float((name >> 16) & 255), shell) / 255.; }`;

/** Triangles that lie together, in as many versions as COARSE has cells: where each begins in the list, and how many corners it has. */
interface Lot { box: Float64Array; from: number[]; count: number[]; kind: number }
interface Part { vao: WebGLVertexArrayObject; lots: Lot[]; kind: number; buffer: WebGLBuffer }
/** The triangles as they came in, with the house each belongs to. */
export interface Shell { position: Float32Array; index: Uint32Array; part: Uint32Array | null; /** by corner: the house, where there are any */ of: Int32Array | null; corners: { from: Uint32Array; list: Uint32Array } | null }
export interface Tile { x: number; y: number; w: number; h: number; matrix: Float32Array; eye: [number, number, number]; back: [number, number, number]; /** pixels to a radian at its middle */ f: number; /** pixels that may be lost */ fine: number }
/** Corners closer together than this many meters are drawn as one, once that is less than a pixel or two (`fine`). */
const COARSE = [0, 0.6, 1.2, 2.5, 5, 12, 30, 80, 200, 500];

export class Draw {
  readonly gl: WebGL2RenderingContext;
  readonly shells: Shell[] = []; private named: { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> } | null = null; private bent = new Set<number>();
  private parts: Part[] = []; private at: Record<string, WebGLUniformLocation | null> = {}; private target: WebGLFramebuffer; private store: WebGLRenderbuffer | null = null; private program: WebGLProgram; /** what `tiles` drew last */ sheet: WebGLTexture | null = null;
  private many: { multiDrawElementsWEBGL(mode: number, counts: Int32Array, co: number, type: number, offsets: Int32Array, oo: number, n: number): void } | null;
  private counts = new Int32Array(4096); private offsets = new Int32Array(4096);
  private cover: WebGLTexture[] = []; private halves = [0, 0]; private sea: number;
  private w = 0; private h = 0; triangles = 0; drawn = 0; /** seconds the card took, waiting included */ busy = 0;
  constructor(scene: Scene, private middle: [number, number], far = 9000) {
    const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: 4, height: 4 }) : new OffscreenCanvas(4, 4);
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('no WebGL 2');
    this.gl = gl; this.many = gl.getExtension('WEBGL_multi_draw');
    const program = this.program = this.made(VERTEX, FRAGMENT); gl.useProgram(program);
    for (const n of ['to', 'eye', 'back', 'kind', 'clear', 'plan', 'cover0', 'cover1', 'halves', 'sea']) this.at[n] = gl.getUniformLocation(program, n);
    this.target = gl.createFramebuffer()!;
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.DITHER); gl.clearColor(0, 0, 0, 0);
    if (scene.houses?.length) { const m = blocks(scene.houses, middle, far); this.add(m.position, m.index, HOUSE, m.part); }
    for (const s of scene.solids ?? []) this.add(s.position, s.index, s.kind === 'house' ? HOUSE : s.kind === 'ground' ? GROUND : OTHER, s.part);
    if (scene.trees) { const m = crowns(scene.trees, scene.ground); if (m.index.length) this.add(m.position, m.index, TREE); }
    this.cover = (scene.cover ?? []).slice(0, 2).map(({ n, px }) => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, n, n, 0, gl.RG, gl.UNSIGNED_BYTE, px); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); return t; });
    this.sea = scene.sea ?? -1e9;
    this.halves = [this.cover[0] ? scene.cover![0].half : 0, this.cover[0] ? (scene.cover![1] ?? scene.cover![0]).half : 0];
    scene.ground.forEach((g, i) => { const m = sheet(g, scene.ground.slice(0, i), 0.4 * i); if (m.index.length) this.add(m.position, m.index, GROUND); });
  }
  private made(vertex: string, fragment: string): WebGLProgram {
    const gl = this.gl, program = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); gl.attachShader(program, s); }
    gl.linkProgram(program); return program;
  }
  private add(position: Float32Array, index: Uint32Array, kind: number, part: Uint32Array | null = null): void {
    this.shells.push({ position, index, part, of: null, corners: null });
    const gl = this.gl, vao = gl.createVertexArray()!, { index: all, lots } = sorted(position, index, this.middle, kind);
    gl.bindVertexArray(vao);
    const buffer = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, position, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
    this.parts.push({ vao, lots, kind, buffer }); this.triangles += index.length / 3;
  }
  /** The lots a tile can see, each as coarse as it may be. */
  private lots(p: Part, t: Tile): number {
    const m = t.matrix, [x, y, z] = t.eye; let n = 0;
    for (const { box, from, count } of p.lots) {
      let out = 63;
      for (let c = 0; c < 8 && out; c++) {
        const X = box[c & 1 ? 3 : 0], Y = box[c & 2 ? 4 : 1], Z = box[c & 4 ? 5 : 2], w = m[12] * X + m[13] * Y + m[14] * Z + m[15], a = m[0] * X + m[1] * Y + m[2] * Z + m[3], b = m[4] * X + m[5] * Y + m[6] * Z + m[7];
        out &= (a < -w ? 1 : 0) | (a > w ? 2 : 0) | (b < -w ? 4 : 0) | (b > w ? 8 : 0) | (w < 0 ? 16 : 0);
      }
      if (out) continue;
      const far = Math.hypot(Math.max(box[0] - x, 0, x - box[3]), Math.max(box[1] - y, 0, y - box[4]), Math.max(box[2] - z, 0, z - box[5]));
      let l = 0; while (l < from.length - 1 && COARSE[l + 1] * t.f < t.fine * far) l++;
      if (!count[l]) continue;
      if (n === this.counts.length) { const a = new Int32Array(n * 2), b = new Int32Array(n * 2); a.set(this.counts); b.set(this.offsets); this.counts = a; this.offsets = b; }
      this.counts[n] = count[l]; this.offsets[n++] = from[l] * 4; this.drawn += count[l] / 3;
    }
    return n;
  }
  private size(w: number, h: number): void {
    if (w <= this.w && h <= this.h) return;
    const gl = this.gl; this.w = Math.max(w, this.w); this.h = Math.max(h, this.h);
    if (this.sheet) gl.deleteTexture(this.sheet); if (this.store) gl.deleteRenderbuffer(this.store);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    this.sheet = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.sheet); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.w, this.h);
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sheet, 0);
    this.store = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.store); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.w, this.h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.store);
  }
  get widest(): number { return Math.min(4096, this.gl.getParameter(this.gl.MAX_RENDERBUFFER_SIZE) as number); }
  /** Many small pictures at once, side by side on one sheet: four bytes a pixel (distance along the view in two, facing, kind), lowest row first. */
  tiles(list: Tile[], w: number, h: number, clear = 14, plan = false): Uint8Array {
    const begun = performance.now(), gl = this.gl, out = new Uint8Array(w * h * 4);
    this.lay(list, w, h, clear, plan); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    if (gl.isContextLost()) throw new Error(AWAY);
    this.busy += (performance.now() - begun) / 1000;
    return out;
  }
  /** The same, left on the card in `sheet`. */
  lay(list: Tile[], w: number, h: number, clear = 14, plan = false): void {
    const gl = this.gl, at = this.at;
    this.size(w, h); gl.useProgram(this.program); gl.enable(gl.DEPTH_TEST); gl.enable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, w, h); gl.scissor(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(at.plan, plan ? 1 : 0); gl.uniform2f(at.halves, this.halves[0], this.halves[1]); gl.uniform1f(at.sea, this.sea); gl.uniform1i(at.cover0, 0); gl.uniform1i(at.cover1, 1);
    [1, 0].forEach((k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, this.cover[k] ?? this.cover[0] ?? null); });
    for (const p of this.parts) {
      gl.bindVertexArray(p.vao); gl.uniform1f(at.kind, p.kind); gl.uniform1f(at.clear, p.kind === OTHER ? clear : p.kind === TREE ? Math.min(clear, 6) : p.kind === HOUSE ? Math.min(clear, 2) : 0);
      for (const t of list) {
        gl.viewport(t.x, t.y, t.w, t.h); gl.scissor(t.x, t.y, t.w, t.h);
        gl.uniformMatrix4fv(at.to, false, t.matrix); gl.uniform3fv(at.eye, t.eye); gl.uniform3fv(at.back, t.back);
        const n = this.lots(p, t);
        if (this.many) this.many.multiDrawElementsWEBGL(gl.TRIANGLES, this.counts, 0, gl.UNSIGNED_INT, this.offsets, 0, n); else for (let i = 0; i < n; i++) gl.drawElements(gl.TRIANGLES, this.counts[i], gl.UNSIGNED_INT, this.offsets[i]);
      }
    }
  }
  /** The corners of every house of a shell. */
  private corners(shell: number): { from: Uint32Array; list: Uint32Array } {
    const s = this.shells[shell]; if (s.corners) return s.corners;
    const of = s.of = new Int32Array(s.position.length / 3).fill(-1); let most = 0; s.part!.forEach((p, t) => { if (p > most) most = p; for (let k = 0; k < 3; k++) of[s.index[t * 3 + k]] = p; });
    const from = new Uint32Array(most + 2); for (const p of of) if (p >= 0) from[p + 1]++; for (let i = 1; i < from.length; i++) from[i] += from[i - 1];
    const put = from.slice(), list = new Uint32Array(from[most + 1]); of.forEach((p, i) => { if (p >= 0) list[put[p]++] = i; }); return (s.corners = { from, list });
  }
  private heights = new Map<number, [number, number]>();
  /** Foot and roof of a house. */
  spans(shell: number, part: number): [number, number] {
    const key = shell * 1e7 + part, had = this.heights.get(key); if (had) return had;
    const { from, list } = this.corners(shell), P = this.shells[shell].position; let low = Infinity, high = -Infinity; for (let i = from[part]; i < from[part + 1]; i++) { const y = P[list[i] * 3 + 1]; if (y < low) low = y; if (y > high) high = y; }
    this.heights.set(key, [low, high]); return [low, high];
  }
  /** Some houses stand a little elsewhere from now on; whatever is not named goes back to its place. */
  bend(moved: Map<number, Moved>): void {
    const gl = this.gl, now = new Set([...moved.keys()].map((k) => Math.floor(k / 1e7)));
    for (const shell of new Set([...now, ...this.bent])) {
      const { position } = this.shells[shell]; let P = position;
      if (now.has(shell)) { P = position.slice(); for (const [key, m] of moved) { if (Math.floor(key / 1e7) !== shell) continue; const { from, list } = this.corners(shell), part = key % 1e7, [foot, roof] = this.spans(shell, part); for (let i = from[part]; i < from[part + 1]; i++) { const o = list[i] * 3; P[o] += m.x; P[o + 1] += m.roof * Math.max(0, Math.min(1, (P[o + 1] - foot) / Math.max(1, roof - foot))); P[o + 2] += m.z; } } }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.parts[shell].buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, P);
    }
    this.bent = now;
  }
  /** One picture, whole and fine: how far everything is along the view (Infinity for the sky), which house it is (-1 for none), and which way it faces. Highest row first. */
  survey(eye: [number, number, number], r: number[], f: number, w: number, h: number, moved: Map<number, Moved>): { depth: Float32Array; part: Int32Array; way: Uint8Array } {
    const gl = this.gl, t: Tile = { x: 0, y: 0, w, h, matrix: matrix(...eye, r, [-w / 2 / f, w / 2 / f, -h / 2 / f, h / 2 / f]), eye, back: [r[2], r[5], r[8]], f, fine: 0 }; if (moved.size || this.bent.size) this.bend(moved);
    const a = this.tiles([t], w, h), b = new Uint8Array(w * h * 4), n = w * h, depth = new Float32Array(n), part = new Int32Array(n).fill(-1), way = new Uint8Array(n);
    const { program, at } = (this.named ??= (() => { const program = this.made(NAMED, NAMES); return { program, at: Object.fromEntries(['to', 'eye', 'clear', 'shell'].map((k) => [k, gl.getUniformLocation(program, k)])) }; })());
    gl.useProgram(program); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(at.to, false, t.matrix); gl.uniform3fv(at.eye, eye);
    this.parts.forEach((p, i) => {
      gl.bindVertexArray(p.vao); gl.uniform1f(at.shell, i + 1); gl.uniform1f(at.clear, p.kind === OTHER ? 14 : p.kind === TREE ? 6 : p.kind === HOUSE ? 2 : 0); const k = this.lots(p, t);
      if (this.many) this.many.multiDrawElementsWEBGL(gl.TRIANGLES, this.counts, 0, gl.UNSIGNED_INT, this.offsets, 0, k); else for (let q = 0; q < k; q++) gl.drawElements(gl.TRIANGLES, this.counts[q], gl.UNSIGNED_INT, this.offsets[q]);
    });
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); if (gl.isContextLost()) throw new Error(AWAY);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0, q = (h - 1 - y) * w * 4; x < w; x++, o++, q += 4) {
      depth[o] = a[q + 3] === SKY ? Infinity : metres[a[q] * 256 + a[q + 1]]; way[o] = a[q + 2]; const shell = b[q + 3] - 1;
      if (shell >= 0 && this.shells[shell].part) { if (!this.shells[shell].of) this.corners(shell); part[o] = shell * 1e7 + this.shells[shell].of![b[q] + b[q + 1] * 256 + b[q + 2] * 65536]; }
    }
    return { depth, part, way };
  }
  close(): void { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** Meters to the side of a lot: within 1 km of the middle, within 8, within 40, and beyond. */
const LOTS = [200, 1000, 5000, 20000];
/** Triangles put in order by where they lie, in lots that grow with the distance from the middle, and thinned out for being seen from afar. */
export function sorted(P: Float32Array, index: Uint32Array, [mx, mz]: [number, number], kind: number): { index: Uint32Array; lots: Lot[] } {
  const n = index.length / 3, where = new Uint32Array(n), names = new Map<number, number>(), sizes: number[] = [];
  for (let t = 0; t < n; t++) {
    const a = index[t * 3] * 3, x = P[a] - mx, z = P[a + 2] - mz, far = Math.max(Math.abs(x), Math.abs(z)), l = far < 1000 ? 0 : far < 8000 ? 1 : far < 40000 ? 2 : 3, s = LOTS[l], key = (l * 1000 + Math.floor(x / s) + 500) * 1000 + Math.floor(z / s) + 500;
    let k = names.get(key); if (k === undefined) { k = names.size; names.set(key, k); sizes.push(0); } where[t] = k; sizes[k]++;
  }
  const from: number[] = []; let sum = 0; for (const s of sizes) { from.push(sum); sum += s; }
  const put = from.slice(), order = new Uint32Array(index.length);
  for (let t = 0; t < n; t++) { const o = put[where[t]]++ * 3; order[o] = index[t * 3]; order[o + 1] = index[t * 3 + 1]; order[o + 2] = index[t * 3 + 2]; }
  const lots: Lot[] = from.map((f, i) => { const box = new Float64Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); for (let k = f * 3; k < (f + sizes[i]) * 3; k++) for (let c = 0; c < 3; c++) { const v = P[order[k] * 3 + c]; if (v < box[c]) box[c] = v; if (v > box[c + 3]) box[c + 3] = v; } return { box, from: [f * 3], count: [sizes[i] * 3], kind }; });
  const all = [order]; let at = order.length, before = order, left = P.length / 3;
  const met = new Met(sizes.reduce((a, b) => Math.max(a, b), 0));
  for (const cell of COARSE.slice(1)) {
    // where hardly any corners fall together, the list before this one does as well
    const one = together(P, cell); let alone = 0; for (let i = 0; i < one.length; i++) if (one[i] === i) alone++;
    if (alone > 0.8 * left) { for (const l of lots) { l.from.push(l.from[l.from.length - 1]); l.count.push(l.count[l.count.length - 1]); } continue; }
    left = alone; const next = new Uint32Array(before.length); let k = 0;
    for (const l of lots) {
      const s = l.from[l.from.length - 1] - (at - before.length), begin = k;
      for (let t = s; t < s + l.count[l.count.length - 1]; t += 3) { const a = one[before[t]], b = one[before[t + 1]], c = one[before[t + 2]]; if (a !== b && b !== c && a !== c && met.add(a, b, c)) { next[k++] = a; next[k++] = b; next[k++] = c; } }
      met.clear();
      l.from.push(at + begin); l.count.push(k - begin);
    }
    before = next.slice(0, k); all.push(before); at += k;
  }
  const out = new Uint32Array(at); let o = 0; for (const a of all) { out.set(a, o); o += a.length; }
  return { index: out, lots };
}
/** Which triangles have been met already, whichever way round. */
class Met {
  private a: Int32Array; private b: Int32Array; private c: Int32Array; private used: number[] = []; private size: number;
  constructor(most: number) { this.size = 2 ** Math.ceil(Math.log2(most * 2 + 2)); this.a = new Int32Array(this.size).fill(-1); this.b = new Int32Array(this.size); this.c = new Int32Array(this.size); }
  add(p: number, q: number, r: number): boolean {
    const a = Math.min(p, q, r), c = Math.max(p, q, r), b = p + q + r - a - c; let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0; h = (h ^ (h >>> 15)) & (this.size - 1);
    while (this.a[h] >= 0) { if (this.a[h] === a && this.b[h] === b && this.c[h] === c) return false; h = (h + 1) & (this.size - 1); }
    this.a[h] = a; this.b[h] = b; this.c[h] = c; this.used.push(h); return true;
  }
  clear(): void { for (const h of this.used) this.a[h] = -1; this.used.length = 0; }
}
/** For every corner the first one that lies in the same cell of space. */
function together(P: Float32Array, cell: number): Uint32Array {
  const n = P.length / 3, bits = Math.max(4, Math.ceil(Math.log2(n * 2 + 1))), size = 2 ** bits, table = new Int32Array(size).fill(-1), out = new Uint32Array(n), X = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) X[i] = Math.floor(P[i] / cell);
  for (let i = 0; i < n; i++) {
    const a = X[i * 3], b = X[i * 3 + 1], c = X[i * 3 + 2]; let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0; h = (h ^ (h >>> 15)) & (size - 1);
    for (;;) { const t = table[h]; if (t < 0) { table[h] = i; out[i] = i; break; } if (X[t * 3] === a && X[t * 3 + 1] === b && X[t * 3 + 2] === c) { out[i] = t; break; } h = (h + 1) & (size - 1); }
  }
  return out;
}
/** White blocks: every outline drawn up from its foot to its roof. */
export function blocks(houses: House[], middle: [number, number], far: number): { position: Float32Array; index: Uint32Array; part: Uint32Array } {
  const P: number[] = [], I: number[] = [], part: number[] = [];
  for (const [k, { ring, foot, roof }] of houses.entries()) {
    const n = ring.length >> 1;
    if (n < 3 || Math.hypot(ring[0] - middle[0], ring[1] - middle[1]) > far) continue;
    const b = P.length / 3, low = foot - 1.5; // the foot goes a little into the ground, which may slope
    for (let i = 0; i < n; i++) P.push(ring[i * 2], low, ring[i * 2 + 1], ring[i * 2], roof, ring[i * 2 + 1]);
    for (let i = 0; i < n; i++) { const a = b + i * 2, c = b + ((i + 1) % n) * 2; I.push(a, c, a + 1, a + 1, c, c + 1); }
    for (const t of ears(ring)) I.push(b + t * 2 + 1);
    while (part.length < I.length / 3) part.push(k);
  }
  return { position: new Float32Array(P), index: new Uint32Array(I), part: new Uint32Array(part) };
}
/** An outline cut into triangles, one ear after the other. */
export function ears(ring: ArrayLike<number>): number[] {
  const n = ring.length >> 1, out: number[] = [], left = Array.from({ length: n }, (_, i) => i), X = (i: number) => ring[i * 2], Z = (i: number) => ring[i * 2 + 1];
  let area = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) area += X(j) * Z(i) - X(i) * Z(j);
  const s = area < 0 ? -1 : 1, turn = (a: number, b: number, c: number) => s * ((X(b) - X(a)) * (Z(c) - Z(a)) - (Z(b) - Z(a)) * (X(c) - X(a)));
  for (let tries = 0; left.length > 3 && tries < left.length;) {
    const k = tries % left.length, a = left[(k + left.length - 1) % left.length], b = left[k], c = left[(k + 1) % left.length];
    if (turn(a, b, c) > 0 && !left.some((p) => p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0)) { out.push(a, b, c); left.splice(k, 1); tries = 0; } else tries++;
  }
  if (left.length === 3) out.push(...left);
  return out;
}
/** The ground as a sheet, without the squares that a finer one covers. */
export function sheet(g: Grid, finer: Grid[], lower: number): { position: Float32Array; index: Uint32Array } {
  const { w, h, step, x0, z0, height } = g, P = new Float32Array(w * h * 3), I: number[] = [];
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { P[k * 3] = x0 + i * step; P[k * 3 + 1] = height[k] - lower; P[k * 3 + 2] = z0 + j * step; }
  const covered = (x: number, z: number) => finer.some((f) => x >= f.x0 && z >= f.z0 && x + step <= f.x0 + (f.w - 1) * f.step && z + step <= f.z0 + (f.h - 1) * f.step && Number.isFinite(level(f, x + step / 2, z + step / 2)));
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i;
    if (Number.isNaN(height[a] + height[a + 1] + height[a + w] + height[a + w + 1]) || covered(x0 + i * step, z0 + j * step)) continue;
    I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  for (let k = 1; k < P.length; k += 3) if (Number.isNaN(P[k])) P[k] = 0;
  return { position: P, index: new Uint32Array(I) };
}
/** The height of a grid at a point, between its four neighbours; NaN outside. */
export function level(g: Grid, x: number, z: number): number {
  const u = (x - g.x0) / g.step, v = (z - g.z0) / g.step, i = Math.min(Math.floor(u), g.w - 2), j = Math.min(Math.floor(v), g.h - 2);
  if (u < 0 || v < 0 || u > g.w - 1 || v > g.h - 1) return NaN;
  const a = u - i, b = v - j, k = j * g.w + i, H = g.height;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + g.w] * (1 - a) + H[k + g.w + 1] * a) * b;
}
/** The tops of the trees as a second sheet over the ground, coming down to it round every wood, hedge and tree. */
function crowns(t: Grid, ground: Grid[]): { position: Float32Array; index: Uint32Array } {
  const { w, h, step, x0, z0, height } = t, name = new Int32Array(w * h).fill(-1), P: number[] = [], I: number[] = [], LOWEST = 2.5;
  const corner = (k: number): number => { if (name[k] < 0) { const x = x0 + (k % w) * step, z = z0 + Math.floor(k / w) * step; let y = NaN; for (const g of ground) if (Number.isNaN(y)) y = level(g, x, z); name[k] = P.length / 3; P.push(x, (Number.isNaN(y) ? -1e4 : y) + (height[k] > LOWEST ? height[k] : -0.5), z); } return name[k]; };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; if (!(Math.max(height[a], height[a + 1], height[a + w], height[a + w + 1]) > LOWEST)) continue; const [p, q, r, s] = [a, a + 1, a + w, a + w + 1].map(corner); I.push(p, r, q, q, r, s); }
  return { position: new Float32Array(P), index: new Uint32Array(I) };
}
