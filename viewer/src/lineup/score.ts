// The same two sums as Finder.alike and Finder.along, done on the graphics card where the drawings lie: only a few numbers for every
// 16 by 16 pixels come back, and not the pictures themselves. Without float targets there is no Judge, and the page does the sums.
import { AWAY, type Draw, HOUSE, GROUND, LOW, SKY, SPAN } from './draw';
import type { Fine, Small } from './find';

/** The network draws the borders of sky and houses a little beside the true ones: pixels that are forgiven for the sky and for a step in depth, and how
 *  much each further one counts. */
export const SLACK = [2.5, 5, 1, 0.5];

/** How far the depths of one drawing spread, or 0 where it is all one wall or all sky. Such a drawing is like no photo; and with a spread of next to nothing to divide by,
 *  the graphics card's rounding alone made it out to be thousands of times too alike (c98 from a town typed, 2026-12-25: a 'yes' far off). */
export const spread = (sum: number, squares: number, n: number): number => { const s = squares - (sum * sum) / n; return s < n * 1e-3 ? 0 : Math.sqrt(s); };

const B = 16, START = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D sheet; uniform ivec2 size, cells; uniform int wide; uniform float jump;
int code(vec4 p){ return int(p.r * 255. + .5) * 256 + int(p.g * 255. + .5); }
int kind(vec4 p){ return int(p.a * 255. + .5); }
`, INSIDE = `
  ivec2 cell = ivec2(gl_FragCoord.xy); int part = cell.x / wide; cell.x -= part * wide; ivec2 tile = cell / cells, from = (cell - tile * cells) * ${B};`;
const PASS = `#version 300 es
void main(){ gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const ALIKE = `${START}uniform sampler2D photo, lines, goes; uniform int last, afar;
out vec4 o;
int far(vec4 p){ return kind(p) == ${SKY} ? last : min(last, code(p)); }
bool step_(ivec2 at){ int k = far(texelFetch(sheet, at, 0)); return abs(float(k - far(texelFetch(sheet, at + ivec2(0, 1), 0)))) > jump || abs(float(k - far(texelFetch(sheet, at - ivec2(1, 0), 0)))) > jump; }
const ivec2 ROUND[8] = ivec2[8](ivec2(1, 0), ivec2(0, 1), ivec2(-1, 0), ivec2(0, -1), ivec2(1, 1), ivec2(-1, 1), ivec2(-1, -1), ivec2(1, -1));
void main(){ ${INSIDE}
  vec4 a = vec4(0.), b = a, c = a, d = a;
  for (int j = 0; j < ${B}; j++) for (int i = 0; i < ${B}; i++) {
    int x = from.x + i, y = from.y + j; if (x >= size.x || y >= size.y) continue;
    ivec2 at = ivec2(tile.x * size.x + x, tile.y * size.y + size.y - 1 - y);
    vec4 p = texelFetch(sheet, at, 0), q = texelFetch(photo, ivec2(x, y), 0); int k = far(p);
    bool none = kind(p) == ${SKY}; float v = log((none ? 0. : exp2(-(float(k) / 65535. * float(${SPAN}) + float(${LOW})))) + .004);
    a += vec4(v, v * v, none ? 1. : 0., none ? q.a : 0.); b.xyz += v * q.xyz;
    vec4 g = texelFetch(goes, ivec2(x, y), 0); d.x += none ? g.x : kind(p) == ${HOUSE} ? g.y : k > afar ? g.w : g.z;
    if (x > 0 && y > 0 && (abs(float(k - far(texelFetch(sheet, at + ivec2(0, 1), 0)))) > jump || abs(float(k - far(texelFetch(sheet, at - ivec2(1, 0), 0)))) > jump)) { b.w += 1.; c.xy += texelFetch(lines, ivec2(x, y), 0).xy; }
    // and the other way round: has the photo's own step or skyline one of the world close by?
    if (x > 6 && y > 6 && x < size.x - 6 && y < size.y - 6 && texelFetch(lines, ivec2(x, y), 0).z > .5) {
      float best = step_(at) ? 1. : 0.;
      for (int r = 1; r <= 4 && best == 0.; r++) for (int t = 0; t < 8; t++) if (step_(at + ROUND[t] * r)) { best = exp(-float(r) / 2.5); break; }
      c.zw += vec2(best, 1.);
    }
  }
  o = part == 0 ? a : part == 1 ? b : part == 2 ? c : d;
}`;
const MARK = `${START}out vec4 o;
float mark(vec4 a, vec4 b){
  int p = kind(a), q = kind(b);
  if (p != q && (p == ${SKY} || q == ${SKY})) return 10.;
  if (p == ${SKY} || (p == ${GROUND} && q == ${GROUND})) return 0.;
  if (abs(float(code(a) - code(b))) > jump) return 5.;
  if (p != ${HOUSE} || q != ${HOUSE}) return 0.;
  float u = floor(a.b * 255. + .5), v = floor(b.b * 255. + .5);
  if (u == v) return 0.;
  if (u == 0. || v == 0.) return 3.;
  float s = abs(u - v); return min(s, 254. - s) > 32. ? 3. : 0.;
}
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy), in_ = at - at / size * size; vec4 p = texelFetch(sheet, at, 0);
  o = vec4(in_.x > 0 ? mark(texelFetch(sheet, at - ivec2(1, 0), 0), p) : 0., in_.y < size.y - 1 ? mark(texelFetch(sheet, at + ivec2(0, 1), 0), p) : 0., 0., 0.) / 255.;
}`;
const ALONG = `${START}uniform sampler2D ways0, ways1, rims; uniform float reach; out vec4 o;
void main(){ ${INSIDE}
  o = vec4(0.);
  for (int j = 0; j < ${B}; j++) for (int i = 0; i < ${B}; i++) {
    int x = from.x + i, y = from.y + j; if (x < 3 || y < 3 || x >= size.x - 3 || y >= size.y - 3) continue;
    ivec2 at = ivec2(tile.x * size.x + x, tile.y * size.y + size.y - 1 - y); vec4 p = floor(texelFetch(sheet, at, 0) * 255. + .5);
    float m = max(p.r, p.g); if (m == 0.) continue;
    float gx = 0., gy = 0.;
    if (p.r > 0.) for (int q = -2; q <= 2; q++) { if (texelFetch(sheet, at + ivec2(q, 2), 0).r > 0.) gx -= float(q); if (texelFetch(sheet, at + ivec2(q, -2), 0).r > 0.) gx += float(q); }
    if (p.g > 0.) for (int q = -2; q <= 2; q++) { if (texelFetch(sheet, at + ivec2(-2, -q), 0).g > 0.) gy -= float(q); if (texelFetch(sheet, at + ivec2(2, -q), 0).g > 0.) gy += float(q); }
    float angle = p.r > 0. && !(p.g > 0. && abs(gy) < abs(gx)) ? atan(-gx / 4., 1.) : atan(1., -gy / 4.), turn = fract(angle / 3.14159265 + 1.);
    int w = min(7, int(turn * 8.)); vec4 d = texelFetch(w < 4 ? ways0 : ways1, ivec2(x, y), 0); 
    float off = d[w & 3] * 25.5; vec2 rim = texelFetch(rims, ivec2(x, y), 0).xy * 25.5;
    if (m == 10.) off = max(off, (rim.x - float(${SLACK[0]})) * float(${SLACK[2]})); else if (m == 5.) off = max(off, (rim.y - float(${SLACK[1]})) * float(${SLACK[3]}));
    o.xy += m * vec2(1., exp(-off / reach));
  }
}`.replace('texelFetch(w < 4 ? ways0 : ways1, ivec2(x, y), 0)', 'w < 4 ? texelFetch(ways0, ivec2(x, y), 0) : texelFetch(ways1, ivec2(x, y), 0)');

export class Judge {
  private programs: Record<string, { p: WebGLProgram; at: Record<string, WebGLUniformLocation | null> }> = {}; private none: WebGLVertexArrayObject;
  private photo: WebGLTexture; private edge: WebGLTexture; private ways: WebGLTexture[]; private rims: WebGLTexture; private goes: WebGLTexture; private own: { sums: number; squares: number }[] = [];
  private marks: WebGLTexture | null = null; private markFrame: WebGLFramebuffer; private markSize = [0, 0]; private out: WebGLTexture | null = null; private outFrame: WebGLFramebuffer; private outSize = [0, 0];
  static made(draw: Draw, small: Small, fine: Fine): Judge | null { try { return draw.gl.getExtension('EXT_color_buffer_float') ? new Judge(draw, small, fine) : null; } catch { return null; } }
  private constructor(private draw: Draw, private small: Small, private fine: Fine) {
    const gl = draw.gl; this.none = gl.createVertexArray()!; this.markFrame = gl.createFramebuffer()!; this.outFrame = gl.createFramebuffer()!;
    for (const [name, text] of Object.entries({ ALIKE, MARK, ALONG })) {
      const p = gl.createProgram()!; for (const [type, t] of [[gl.VERTEX_SHADER, PASS], [gl.FRAGMENT_SHADER, text]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, t); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p); this.programs[name] = { p, at: {} };
    }
    for (const q of Object.values(this.programs)) { if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error('judge'); for (const n of ['sheet', 'size', 'cells', 'wide', 'jump', 'photo', 'lines', 'last', 'afar', 'goes', 'ways0', 'ways1', 'rims', 'reach']) q.at[n] = gl.getUniformLocation(q.p, n); }
    const { w, h, near, sky, steps, lines } = small, n = w * h, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) a[i * 4 + c] = near ? near[c][i] : 0; a[i * 4 + 3] = sky[i]; const q = Math.floor(i / w) * 4 * w + (i % w) * 2; b[i * 4] = steps ? steps[q] : 0; b[i * 4 + 1] = lines[q]; b[i * 4 + 2] = small.own[i]; }
    if (near) this.own = near.map((v) => { let sums = 0, squares = 0; for (const x of v) { sums += x; squares += x * x; } return { sums, squares }; });
    this.photo = this.texture(gl.RGBA32F, w, h, gl.FLOAT, a); this.edge = this.texture(gl.RGBA32F, w, h, gl.FLOAT, b);
    const g = new Float32Array(n * 4); if (small.goes) small.goes.forEach((m, k) => { for (let i = 0; i < n; i++) g[i * 4 + k] = m[i]; }); this.goes = this.texture(gl.RGBA32F, w, h, gl.FLOAT, g);
    this.ways = [0, 4].map((o) => { const c = new Uint8Array(fine.w * fine.h * 4); for (let i = 0; i < fine.w * fine.h; i++) for (let k = 0; k < 4; k++) c[i * 4 + k] = Math.min(255, Math.round(fine.far[o + k][i] * 10)); return this.texture(gl.RGBA8, fine.w, fine.h, gl.UNSIGNED_BYTE, c); });
    const c = new Uint8Array(fine.w * fine.h * 4); [fine.sky, fine.steps].forEach((q, k) => { if (q) for (let i = 0; i < q.length; i++) c[i * 4 + k] = Math.min(255, Math.round(q[i] * 10)); }); this.rims = this.texture(gl.RGBA8, fine.w, fine.h, gl.UNSIGNED_BYTE, c);
  }
  private texture(format: number, w: number, h: number, type: number, data: ArrayBufferView | null): WebGLTexture {
    const gl = this.draw.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, data);
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    return t;
  }
  private pass(name: string, into: WebGLFramebuffer, W: number, H: number, textures: Record<string, WebGLTexture>): Record<string, WebGLUniformLocation | null> {
    const gl = this.draw.gl, { p, at } = this.programs[name];
    gl.useProgram(p); gl.bindVertexArray(this.none); gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, H);
    Object.entries(textures).forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at[n], i); }); gl.activeTexture(gl.TEXTURE0);
    return at;
  }
  /** Sums over every tile, `parts` times four numbers each. The parts lie side by side, because every reading back is a journey of its own. */
  private sums(name: string, parts: number, sheet: WebGLTexture, textures: Record<string, WebGLTexture>, w: number, h: number, across: number, count: number, set: (at: Record<string, WebGLUniformLocation | null>) => void): Float64Array[] {
    const gl = this.draw.gl, cw = Math.ceil(w / B), ch = Math.ceil(h / B), wide = across * cw, W = wide * parts, H = Math.ceil(count / across) * ch;
    if (W > this.outSize[0] || H > this.outSize[1]) {
      this.outSize = [Math.max(W, this.outSize[0]), Math.max(H, this.outSize[1])]; if (this.out) gl.deleteTexture(this.out);
      this.out = this.texture(gl.RGBA32F, this.outSize[0], this.outSize[1], gl.FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.outFrame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.out, 0);
    }
    const at = this.pass(name, this.outFrame, W, H, { sheet, ...textures });
    gl.uniform2i(at.size, w, h); gl.uniform2i(at.cells, cw, ch); gl.uniform1i(at.wide, wide); set(at); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = Array.from({ length: count }, () => new Float64Array(parts * 4)), px = new Float32Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, px);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const q = Math.floor(x / wide), o = out[Math.floor(y / ch) * across + Math.floor((x - q * wide) / cw)]; if (o) for (let c = 0; c < 4; c++) o[q * 4 + c] += px[i + c]; }
    if (gl.isContextLost()) throw new Error(AWAY);
    return out;
  }
  /** For every drawing how alike it is, what share of the photo's own steps and skyline it explains, and how well what the photo shows goes with it. */
  alike(count: number, across: number, jump: number, last: number, afar: number): [shape: number, told: number, kinds: number][] {
    const { w, h, near, skies, steps } = this.small, n = w * h;
    return this.sums('ALIKE', 4, this.draw.sheet!, { photo: this.photo, lines: this.edge, goes: this.goes }, w, h, across, count, (at) => { const gl = this.draw.gl; gl.uniform1f(at.jump, jump); gl.uniform1i(at.last, last); gl.uniform1i(at.afar, afar); }).map(([s1, s2, ns, both, a0, a1, a2, edge, d1, d2, told, own, kinds]) => {
      const g = spread(s1, s2, n); let c = near ? -1 : 0;
      if (near && g) [a0, a1, a2].forEach((ab, k) => { const { sums: a, squares } = this.own[k]; c = Math.max(c, (ab - (a * s1) / n) / (Math.sqrt(Math.max(1e-9, squares - (a * a) / n)) * g)); });
      const s = skies > 20 && skies < n - 20 && ns > 0 && ns < n ? (both - (ns * skies) / n) / Math.sqrt((ns - (ns * ns) / n) * (skies - (skies * skies) / n)) : 0;
      const e = edge < 30 ? -1 : steps ? 1 - (d1 / edge / 16 + d2 / edge / 6) : 1 - d2 / edge / 3;
      return [(near ? c + 0.8 * s : 1.5 * s) + 0.8 * e, own > 20 ? told / own : 0.5, kinds / n];
    });
  }
  along(count: number, across: number, jump: number, reach: number): number[] {
    const gl = this.draw.gl, { w, h } = this.fine, W = across * w, H = Math.ceil(count / across) * h;
    if (W > this.markSize[0] || H > this.markSize[1]) {
      this.markSize = [Math.max(W, this.markSize[0]), Math.max(H, this.markSize[1])]; if (this.marks) gl.deleteTexture(this.marks);
      this.marks = this.texture(gl.RGBA8, this.markSize[0], this.markSize[1], gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.markFrame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.marks, 0);
    }
    const at = this.pass('MARK', this.markFrame, W, H, { sheet: this.draw.sheet! }); gl.uniform2i(at.size, w, h); gl.uniform1f(at.jump, jump); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.sums('ALONG', 1, this.marks!, { ways0: this.ways[0], ways1: this.ways[1], rims: this.rims }, w, h, across, count, (to) => gl.uniform1f(to.reach, reach)).map(([all, sum]) => (all < 750 ? 0 : sum / all));
  }
}
