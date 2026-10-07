// Rome's world: one elevation of Bernini's colonnade in rendered travertine that the room's camera goes down, from
// the overcast sky over the attic to the Tiber's wall (join-table row 6, "continuous": October 7, 2026,
// docs/photography-run/rooms/holy-cities-decisions.md, top section). Mounted by one line in _light.ts.
//
//   import { romeShaft } from './_rome-shaft';      // a LightGround
//
// WHAT IT IS
//   One canvas laid in the page (in .scroll, under every section's photographs and the rail's text), the window's
//   size and a tenth above and below, at the screen's own pixels, moved with the page each frame and drawn for the
//   stretch it covers. It paints from the foot of the Old City's last photograph to the waterline (LINES.oldCityFoot()
//   and LINES.waterline() of _elevator.ts, read from the layout: see box() below) and nothing outside them.
//   The picture is the colonnade as it stands (_rome-data.ts has every measure and its source), seen by the room's
//   camera: level, WALL_M off the wall plane, on the window's middle, its height a pure function of the page's scroll
//   (read in the frame that is drawn; nothing is eased). The near row of columns is the wall plane: the line of a
//   shaft nearest the camera lies in it and rides the page exactly, and the photographs hang in that plane; a
//   shaft's flanks, deeper, turn as a column's do when the eye goes past (its drum joints show it). Everything
//   deeper (the three rows behind on their radii, the beams, the vaults, the floor, the far side's daylight; over the
//   cornice the roof and the outer balustrade) is seen through the bays and over the attic in true perspective for
//   that height. The cornice, the abaci, the bases and the steps stand forward of the wall plane as they do in
//   stone, by a metre at most. The sky is at infinity and does not ride the page. The shader: _rome-shaft-glsl.ts.
//   One near column stands behind the rail's text; the next is 4.3 m along (toward the window's right edge at
//   2000 px); the bay between them opens behind the photographs' column.
//
// HOW THE HEIGHTS ARE LAID OUT (layout() below)
//   The stylobate (the top of the three steps) is put so the steps fall in the band under 21 April's last row, the
//   "Rome" label on the middle riser: 21 April's photographs all hang on the colonnade (Jack's ruling 11), Rome's
//   street on the river wall, which runs from the coping under the steps to the waterline. Upward from the stylobate
//   the order is true size at PX_PER_M (column 12.85 m, entablature 3.15 m, balustrade 2.23 m, saints 3.1 m: 21.4 m),
//   and what is left to the Old City's foot is sky: at Jack's window (2000 x 1200) a window and a twentieth of it.
//   So the attic stands in the open passage and the first photograph covers the balustrade; the entablature and the
//   capitals fall behind Palm Sunday's rows (they cannot stand in the passage at true size with the steps where they
//   are: the passage is 6 m, the attic and entablature 8.6 m). ?romesky=0.2 (in windows) sets the sky at the head
//   instead and lets the river wall take the difference, to see the other way.
//   The page is shorter in a smaller window and longer in a larger one (the photographs scale with it): there the
//   whole elevation is scaled to keep one window of sky, so nothing is cut and no part is stretched (info().scale;
//   1 within three percent is held at exactly 1).
//
// THE LIGHT
//   Overcast from above, no sun's shadow. Three lights down the page on the one stone: Palm Sunday's morning to the
//   middle of that section, flat noon by the dome's label and through it, the evening of the bridge frame from
//   Rome's label to the water; each change takes more than a screen. The sun's place behind the cloud is _sun.ts's
//   for LIGHTS in _rome-data.ts, looking north across the square (the bearing the palms scene looked).
//   Quiet under photographs: from the first photograph to Rome's last the stone's figure, its weather and the bay's
//   lights and darks are drawn down (QUIET), over three quarters of a screen at each end.
//   The rail's lines and the section labels are read in dark ink on these pixels: in the rail's column and under the
//   labels the stone's darks are held above the luminance 4.5:1 needs (the shader's last step), and the luminance is
//   registered with registerShaftGround.
//   On its own clock: the cloud's drift, and the overcast's light breathing on the stone by a twentieth. From 21
//   April's label to the foot of that section nothing moves (uStill), and nothing is redrawn but for the scroll.
//
// THE SAINTS are not shown (SAINTS_SHOWN): see there. The pedestals stand empty.
//
// HOUSE RULES KEPT
//   Idle off screen (the canvas hidden, its store given back, no frame). Under a photograph that has arrived nothing
//   is shaded (while it is arriving the stone is there under it). The shaders are compiled without holding the main
//   thread and the pipeline is built on one pixel before Rome is reached. The governor's tiers lower the canvas's
//   scale (1, 0.85, 0.7, 0.6); tier 4, reduced motion and windows under 960 px draw the still frame (the clock
//   stopped at STILL_T), again only when the page moves. The dither is still, so a frame at one scroll position and
//   one clock is the same frame however it was reached.
//   Debug: ?rome=off takes it away; ?rome=still stops the clock; ?rome=bare hides Rome's photographs to show the
//   world whole; ?t=12.5 pins the clock (the candles' switch); ?romelight=morning|noon|evening pins one light;
//   ?romesky=<windows>; ?romesaints=on stands the saints on their pedestals; ?tier=0..4. window.__rome.info().

import { governor } from '../../../components/room/governor';
import { LINES, PX_PER_M, registerShaftGround } from './_elevator';
import type { LightContext, LightHandle } from './_light';
import { LIGHTS, ORDER_HEIGHT, SAINTS } from './_rome-data';
import { DETAIL_FS, LEVELS, MAX_PHOTOS, QUAD_VS, SAINT_CELLS, WORLD_FS } from './_rome-shaft-glsl';
import { sunPosition } from './_sun';
import { OBELISK } from './_sun-table';
import { lite } from './_titles';

/** The band the canvas covers: the window and this share of its height above and below. */
const MARGIN = 0.1;
/** At most this many device pixels in the canvas. */
const RENDER_PX = 12.5e6;
const TIER_K = [1, 0.85, 0.7, 0.6, 0.6];
const STILL_T = 40;
/** The sky at the head, in windows, that the scale is fitted to. */
const SKY_VH = 1;
/** How much of the stone's figure and the bay's contrast is left under photographs. */
const QUIET = 0.45;
/** Whether the saints are drawn without being asked for. Not yet: traced from a frame where they stand 160 px tall
 *  and drawn here 2,100 px tall, they read as soft dough (October 7, 2026); the pedestals stand empty until a larger
 *  source is found. The whole path (tracing, bake, shading) is kept and runs with ?romesaints=on. */
const SAINTS_SHOWN = false;
/** The way the view looks, degrees clockwise from north: across the square to its northern arm. */
const VIEW_BEARING = 0;
const RAD = Math.PI / 180;
const SECTIONS = ['palm-sunday', 'st-peters-dome', 'april-21', 'rome-street'];

interface Layout {
  top: number;
  styl: number;
  water: number;
  scale: number;
  quiet: [number, number, number, number];
  still: [number, number, number, number];
  light: [number, number, number, number];
}

interface Program {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}
/**
 * Compile and link without holding the main thread (KHR_parallel_shader_compile, polled; this shader takes the
 * compiler about a fifth of a second): `done` is called with the program, or with null and the log on the console.
 */
function program(gl: WebGL2RenderingContext, vs: string, fs: string, done: (p: Program | null) => void): void {
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const v = mk(gl.VERTEX_SHADER, vs);
  const f = mk(gl.FRAGMENT_SHADER, fs);
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  const finish = () => {
    if (gl.isContextLost()) return done(null);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('rome shaft program: ' + (gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p)));
      return done(null);
    }
    const u: Record<string, WebGLUniformLocation | null> = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    done({ p, u });
  };
  if (!par) {
    window.setTimeout(finish, 0);
    return;
  }
  const poll = () => (gl.isContextLost() || gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR) ? finish() : void window.setTimeout(poll, 40));
  // (never in the caller's own turn, even when the driver has the program cached: the caller is still setting up)
  window.setTimeout(poll, 0);
}

/** Toward the sun in the picture's own axes (x right, y up, z into the picture) for a UTC instant. */
function sunDir(utc: string): [number, number, number] {
  const s = sunPosition(OBELISK.lat, OBELISK.lon, utc);
  const az = (s.azimuth - VIEW_BEARING) * RAD;
  const alt = Math.max(s.altitude, 0) * RAD;
  return [Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt)];
}

/**
 * The saints as a relief, baked once into one float texture (SAINT_CELLS cells of 384 x 768): r the figure's depth
 * (its outline blown up like a cushion, thick where the figure is broad, and let down where the traced shadows lie:
 * a fold, the hollow under an arm), g the outline (the figure's cover, softened: 0.5 on the outline), b the traced
 * shade itself (0 light to 1 deep), a the same less softened (for the edge of a deep fold).
 */
const SAINT_W = 512;
const SAINT_H = 1024;
function bakeSaints(): Float32Array {
  const CW = SAINT_W;
  const CH = SAINT_H;
  const N = CW * CH;
  const out = new Float32Array(CW * SAINT_CELLS * CH * 4);
  const X = (x: number) => (x / 0.75 + 0.5) * CW;
  const Y = (y: number) => (1 - (y * 0.94 + 0.03)) * CH;
  const blur = (src: Float32Array, sigma: number): Float32Array => {
    const r = Math.max(1, Math.ceil(sigma * 2.6));
    const k = new Float32Array(2 * r + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma));
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    const tmp = new Float32Array(N);
    const dst = new Float32Array(N);
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) v += k[i + r] * src[y * CW + Math.min(CW - 1, Math.max(0, x + i))];
        tmp[y * CW + x] = v;
      }
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) v += k[i + r] * tmp[Math.min(CH - 1, Math.max(0, y + i)) * CW + x];
        dst[y * CW + x] = v;
      }
    return dst;
  };
  const cv = document.createElement('canvas');
  cv.width = CW;
  cv.height = CH;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const path = (pts: number[]) => {
    for (let i = 0; i < pts.length; i += 2) {
      if (i === 0) g.moveTo(X(pts[i]), Y(pts[i + 1]));
      else g.lineTo(X(pts[i]), Y(pts[i + 1]));
    }
    g.closePath();
  };
  const read = (): Float32Array => {
    const d = g.getImageData(0, 0, CW, CH).data;
    const f = new Float32Array(N);
    for (let i = 0; i < N; i++) f[i] = d[i * 4] / 255;
    return f;
  };
  /** the grey a traced tone is drawn in (1 the figure's own light) */
  const GREY = [0.8, 0.58, 0.36, 0.16];
  for (let c = 0; c < SAINT_CELLS; c++) {
    const saint = SAINTS[c % SAINTS.length];
    // the figure's cover
    g.fillStyle = '#000';
    g.fillRect(0, 0, CW, CH);
    g.fillStyle = '#fff';
    g.beginPath();
    path(saint.outline);
    g.fill();
    const mask = read();
    const cover = blur(mask, 2.2);
    const K = CW / 384; // (the blurs below are in 384ths of the cell's width)
    // the traced shade: light, and each deeper tone laid inside the last
    g.fillStyle = '#fff';
    g.fillRect(0, 0, CW, CH);
    saint.tones.forEach((tone, i) => {
      const v = Math.round(255 * (GREY[i] ?? 0.16));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      for (const poly of tone.polys) path(poly);
      g.fill('evenodd');
    });
    const tone0 = read();
    const sharp = blur(tone0, 1.0 * K);
    const tone = blur(tone0, 2.6 * K);
    const broad = blur(tone0, 9 * K);
    // the fullness: the outline blown up (a membrane under even pressure), solved at a quarter of the size
    const QW = CW / 4;
    const QH = CH / 4;
    let h = new Float32Array(QW * QH);
    let h2 = new Float32Array(QW * QH);
    const inQ = new Uint8Array(QW * QH);
    for (let y = 0; y < QH; y++) for (let x = 0; x < QW; x++) inQ[y * QW + x] = mask[(y * 4 + 2) * CW + x * 4 + 2] > 0.5 ? 1 : 0;
    for (let it = 0; it < 500; it++) {
      for (let y = 1; y < QH - 1; y++)
        for (let x = 1; x < QW - 1; x++) {
          const i = y * QW + x;
          h2[i] = inQ[i] ? 0.25 * (h[i - 1] + h[i + 1] + h[i - QW] + h[i + QW] + 1) : 0;
        }
      const sw = h;
      h = h2;
      h2 = sw;
    }
    let hmax = 0;
    for (let i = 0; i < h.length; i++) hmax = Math.max(hmax, h[i]);
    const depth0 = new Float32Array(N);
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        const fx = Math.min(QW - 1.001, Math.max(0, (x - 1.5) / 4));
        const fy = Math.min(QH - 1.001, Math.max(0, (y - 1.5) / 4));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const q = (h[y0 * QW + x0] * (1 - tx) + h[y0 * QW + x0 + 1] * tx) * (1 - ty) + (h[(y0 + 1) * QW + x0] * (1 - tx) + h[(y0 + 1) * QW + x0 + 1] * tx) * ty;
        const i = y * CW + x;
        // (the square root makes the cushion round at its edge)
        const round = Math.sqrt(Math.max(0, q / hmax));
        // where the frame is dark the stone is deep: broadly (the body's turn into shade) and closely (a fold)
        depth0[i] = round * (0.42 + 0.58 * broad[i]) - 0.16 * Math.max(0, broad[i] - tone[i]) * round;
      }
    const depth = blur(depth0, 1.6 * K);
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        const i = y * CW + x;
        const o = (c * CW + x + y * CW * SAINT_CELLS) * 4;
        out[o] = depth[i];
        out[o + 1] = cover[i];
        out[o + 2] = Math.max(0, 1 - tone[i]);
        out[o + 3] = Math.max(0, 1 - sharp[i]);
      }
  }
  return out;
}

export function romeShaft(ctx: LightContext): LightHandle {
  const query = new URLSearchParams(location.search);
  const none: LightHandle = { relayout() {}, onScreen: () => false, destroy() {} };
  ctx.host.remove(); // (this ground is laid in the page, not in the fixed host)
  if (query.get('rome') === 'off') return none;
  const scroll = ctx.room.querySelector<HTMLElement>('.scroll');
  if (!scroll) return none;
  const pinT = query.get('t') !== null && Number.isFinite(Number(query.get('t'))) ? Number(query.get('t')) : null;
  const flags = (query.get('rome') ?? '').split(',');
  const forceStill = flags.includes('still');
  /** ?rome=bare: the world with the photographs taken away (for looking at it whole) */
  const bare = flags.includes('bare');
  const skyQ = query.get('romesky') !== null && Number.isFinite(Number(query.get('romesky'))) ? Math.max(0, Number(query.get('romesky'))) : null;
  /** The saints stand on their pedestals only when asked for: ?romesaints=on (see SAINTS_SHOWN below). */
  const saintsOn = SAINTS_SHOWN || query.get('romesaints') === 'on';
  const lightPin = ({ morning: 1, noon: 2, evening: 3 } as Record<string, number>)[query.get('romelight') ?? ''] ?? 0;
  const rmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const mountAt = performance.now();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.hcRome = '';
  canvas.style.cssText = 'position:absolute;left:0;top:0;z-index:0;display:block;pointer-events:none;will-change:transform;visibility:hidden;';
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
  if (!gl) return none;
  if (bare) {
    const st = document.createElement('style');
    st.textContent = SECTIONS.map((id) => `section.visit[id="${id}"] figure[data-photo]{visibility:hidden!important}`).join('');
    document.head.appendChild(st);
  }
  // over the room's other page-laid ground, under every section
  let ref = scroll.firstElementChild;
  while (ref && ref.tagName === 'CANVAS') ref = ref.nextElementSibling;
  scroll.insertBefore(canvas, ref);

  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // the travertine's surface, baked once (when its program is ready), with its mipmaps
  const detail = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, detail);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1024, 1024, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  let worldP: Program | null = null;
  let ready = false;
  let dead = false;
  program(gl, QUAD_VS, DETAIL_FS, (detailP) => {
    if (!detailP || dead) return;
    const S = 1024;
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, detail, 0);
    gl.viewport(0, 0, S, S);
    gl.useProgram(detailP.p);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.bindTexture(gl.TEXTURE_2D, detail);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.deleteProgram(detailP.p);
    program(gl, QUAD_VS, WORLD_FS, (w) => {
      if (!w || dead) return;
      worldP = w;
      // The first draw with a program is when the graphics card's pipeline for it is built (nearly half a second
      // for this one): spend that now, on one pixel, not on the frame Rome comes into view.
      gl.viewport(0, 0, 1, 1);
      gl.useProgram(w.p);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.flush();
      ready = true;
      readyMs = performance.now() - mountAt;
      lastKey = '';
      request();
    });
  });
  let readyMs = -1;
  // the saints: nothing until they are baked (while the page is idle, long before Rome is reached)
  const saints = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, saints);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  let saintsReady = false;
  const bake = () => {
    if (saintsReady) return;
    saintsReady = true;
    try {
      const data = bakeSaints();
      gl.bindTexture(gl.TEXTURE_2D, saints);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, SAINT_W * SAINT_CELLS, SAINT_H, 0, gl.RGBA, gl.FLOAT, data);
      request();
    } catch (err) {
      console.error('holy cities: the saints were not baked', err);
    }
  };
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (saintsOn) {
    if (ric) ric(bake, { timeout: 1500 });
    else setTimeout(bake, 600);
  }
  const mountMs = performance.now() - mountAt;

  // ---- the page's lines
  // Read from the layout, not from the boxes on screen: a row that has not arrived yet is drawn 28 px low
  // (room-client's [data-arrive='pending'] transform), and its box on screen with it. These are the places the rows
  // rest at, which is where _elevator.ts's LINES put them once every row is in.
  const box = (el: Element | null | undefined): { left: number; top: number; right: number; bottom: number } => {
    let x = 0;
    let y = 0;
    const h = el as HTMLElement | null | undefined;
    if (!h) return { left: 0, top: 0, right: 0, bottom: 0 };
    for (let e: HTMLElement | null = h; e; e = e.offsetParent as HTMLElement | null) {
      x += e.offsetLeft;
      y += e.offsetTop;
    }
    return { left: x, top: y, right: x + h.offsetWidth, bottom: y + h.offsetHeight };
  };
  const docTop = (el: Element | null | undefined): number => box(el).top;
  const docBottom = (el: Element | null | undefined): number => box(el).bottom;
  const photoSpan = (id: string): [number, number] => {
    let a = Infinity;
    let b = 0;
    ctx.section(id)?.querySelectorAll('figure[data-photo]').forEach((f) => {
      a = Math.min(a, docTop(f));
      b = Math.max(b, docBottom(f));
    });
    return [a, b];
  };
  let lay: Layout = { top: 0, styl: 0, water: 0, scale: 1, quiet: [0, 0, 0, 0], still: [0, 0, 0, 0], light: [0, 0, 0, 0] };
  function layout(): Layout {
    const vh = window.innerHeight;
    // LINES.oldCityFoot(), LINES.romeFoot() and LINES.waterline(), at rest (see box() above)
    const top = photoSpan('old-city')[1] || LINES.oldCityFoot();
    const romeFoot = photoSpan('rome-street')[1] || LINES.romeFoot();
    const water = romeFoot + 0.3 * vh;
    const [firstTop] = photoSpan('palm-sunday');
    const [, aprilFoot] = photoSpan('april-21');
    // the steps under 21 April's last row, the label "Rome" (the next section's) on the middle riser
    const label = ctx.section('rome-street')?.querySelector('.visit__label');
    const fit = (styl: number) => (styl - top - SKY_VH * vh) / (ORDER_HEIGHT * PX_PER_M);
    let scale = 1;
    let styl = aprilFoot + 8;
    for (let i = 0; i < 3; i++) {
      // (a phone's page, its photographs stacked, is more than twice as long: the elevation is let grow with it
      // rather than leave Rome's rows hanging on a long sky)
      scale = Math.min(lite() ? 3.2 : 1.3, Math.max(0.35, fit(styl)));
      if (Math.abs(scale - 1) < 0.03) scale = 1;
      const rise = -LEVELS.pave / 3;
      styl = label ? (docTop(label) + docBottom(label)) / 2 - 1.5 * rise * PX_PER_M * scale : aprilFoot + 8;
    }
    if (skyQ !== null) styl = top + skyQ * vh + ORDER_HEIGHT * PX_PER_M * scale;
    const dome = ctx.section('st-peters-dome');
    const april = ctx.section('april-21');
    const street = ctx.section('rome-street');
    const palm = ctx.section('palm-sunday');
    const palmTop = docTop(palm);
    const first = Number.isFinite(firstTop) ? firstTop : palmTop;
    return {
      top,
      styl,
      water,
      scale,
      quiet: [first - 0.35 * vh, first + 0.4 * vh, romeFoot - 0.1 * vh, romeFoot + 0.25 * vh],
      still: [docTop(april) - 0.35 * vh, docTop(april), docBottom(april), docBottom(april) + 0.35 * vh],
      light: [palmTop + 0.45 * (docBottom(palm) - palmTop), docTop(dome), docTop(april), docTop(street)],
    };
  }

  // ---- geometry
  let W = 0;
  let BH = 0;
  let px = 1;
  let scrollDoc = { left: 0, top: 0 };
  let tierSeen = -1;
  let colX = 0;
  /** the right edge of the rail's text, css px (0 with no rail): left of it the stone's darks are held light enough for the inks */
  let railRight = 0;
  /** the canvas's own pixels while it is on screen (off screen its store is given back: 46 MB a buffer at 2x) */
  let cw = 2;
  let ch = 2;
  function size() {
    const vh = window.innerHeight;
    W = document.documentElement.clientWidth;
    BH = Math.round(vh * (1 + 2 * MARGIN));
    const dpr = Math.min(window.devicePixelRatio || 1, lite() ? 1.5 : 2);
    const tierK = TIER_K[Math.min(4, gov.tier)];
    px = Math.min(dpr, Math.sqrt(RENDER_PX / Math.max(1, W * BH))) * tierK;
    tierSeen = gov.tier;
    cw = Math.max(2, Math.round(W * px));
    ch = Math.max(2, Math.round(BH * px));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${BH}px`;
    const r = scroll!.getBoundingClientRect();
    scrollDoc = { left: r.left, top: r.top + window.scrollY };
    canvas.style.left = `${-r.left}px`;
    lay = layout();
    // the near column behind the rail's text column; with no rail (a phone), off the window's left edge
    const rail = ctx.railText();
    let at = -0.1 * W;
    railRight = 0;
    if (rail.length) {
      let a = Infinity;
      let b = -Infinity;
      for (const r of rail) {
        a = Math.min(a, r.left);
        b = Math.max(b, r.right);
      }
      // (left of the text's middle: the camera's axis is the window's middle, so the shaft is seen from its right and
      // shows from the window's left edge to well past the text)
      if (b > a) {
        at = (a + b) / 2 - 0.3 * (b - a);
        railRight = b;
      }
    }
    // the column's nearest line (the one in the wall plane) stands there
    colX = (at - W / 2) / (PX_PER_M * lay.scale);
  }

  // the photographs: where they rest (document px), and whether each has arrived (a row comes in over 0.9 s: the
  // stone must be there under it until it has)
  let frames: { el: HTMLElement; target: HTMLElement | null; left: number; top: number; right: number; bottom: number }[] = [];
  const settled = new WeakSet<HTMLElement>();
  const waiting = new WeakSet<HTMLElement>();
  let settledCount = 0; // (a photograph settling changes what is shaded: counted into the frame's key)
  const markSettled = (target: HTMLElement) => {
    if (settled.has(target)) return;
    settled.add(target);
    settledCount++;
  };
  const settle = (target: HTMLElement, after: number) => {
    if (waiting.has(target)) return;
    waiting.add(target);
    window.setTimeout(() => {
      markSettled(target);
      request();
    }, after);
  };
  function readFrames() {
    frames = SECTIONS.flatMap((s) => [...(ctx.section(s)?.querySelectorAll<HTMLElement>('figure[data-photo] .photo__frame') ?? [])]).map((el) => {
      const r = box(el);
      const target = el.closest<HTMLElement>('[data-arrive-target]');
      if (target && !settled.has(target)) {
        if (target.dataset.arrive === undefined) markSettled(target);
        else if (target.dataset.arrive === 'in') settle(target, 1300);
      }
      return { el, target, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
  }
  const arrivals = new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target as HTMLElement;
      if (el.dataset.arrive === 'in' && !settled.has(el)) settle(el, 1300 + (parseFloat(el.style.transitionDelay) || 0));
    }
  });
  arrivals.observe(scroll, { attributes: true, attributeFilter: ['data-arrive'], subtree: true });

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => forceStill || rmQuery.matches || gov.tier >= 4 || lite();
  const suns = [sunDir(LIGHTS.morning), sunDir(LIGHTS.noon), sunDir(LIGHTS.evening)].flat();
  let raf = 0;
  let visible = false;
  let moving = false;
  let lastDraw = 0;
  let lastKey = '';
  let drawn: Record<string, unknown> = {};
  const uP = new Float32Array(MAX_PHOTOS * 4);
  const request = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  function frame(now: number) {
    raf = 0;
    const vh = window.innerHeight;
    const sy = window.scrollY;
    if (!ready || !worldP) return;
    if (gov.tier !== tierSeen) size();
    // the band's top on a whole device pixel, so the canvas is never resampled
    const bandTop = Math.round((sy - MARGIN * vh) * px) / px;
    visible = !document.hidden && bandTop + BH > lay.top && bandTop < lay.water && lay.water > lay.top;
    if (!visible) {
      canvas.style.visibility = 'hidden';
      if (canvas.width > 2) canvas.width = canvas.height = 2;
      moving = false;
      lastKey = '';
      return;
    }
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      lastKey = '';
    }
    const isStill = still();
    // what moves on the clock: the sky, wherever it shows, at every other frame; the light's breathing on the stone,
    // slower; nothing at all where the band lies wholly in the still stretch
    const skyFoot = lay.styl - LEVELS.rail * PX_PER_M * lay.scale;
    const hasSky = bandTop < skyFoot;
    const allStill = bandTop >= lay.still[1] && bandTop + BH <= lay.still[2];
    moving = !isStill && pinT === null && !allStill;
    if (moving) request();
    const t = isStill ? STILL_T : clock();
    const key = `${sy}|${vh}|${W}|${px}|${lay.styl}|${lay.top}|${lay.water}|${saintsReady}|${settledCount}`;
    const every = hasSky ? 30 : 110;
    if (key === lastKey && (!moving || now - lastDraw < every)) return;
    lastKey = key;
    lastDraw = now;
    const started = performance.now();
    canvas.style.visibility = '';
    canvas.style.transform = `translate3d(0,${(bandTop - scrollDoc.top).toFixed(3)}px,0)`;

    // the photographs on the band that have arrived
    let np = 0;
    for (const f of frames) {
      if (bare || f.bottom < bandTop || f.top > bandTop + BH || np >= MAX_PHOTOS) continue;
      if (f.target && !settled.has(f.target)) continue;
      uP.set([(f.left + f.right) / 2, (f.top + f.bottom) / 2 - bandTop, (f.right - f.left) / 2, (f.bottom - f.top) / 2], np * 4);
      np++;
    }

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.BLEND);
    gl!.useProgram(worldP.p);
    gl!.bindVertexArray(vao);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, detail);
    gl!.uniform1i(worldP.u.uDetail, 0);
    gl!.activeTexture(gl!.TEXTURE1);
    gl!.bindTexture(gl!.TEXTURE_2D, saints);
    gl!.uniform1i(worldP.u.uSaints, 1);
    gl!.uniform2f(worldP.u.uRes, W, BH);
    gl!.uniform4f(worldP.u.uView, sy, vh, bandTop, t);
    gl!.uniform4f(worldP.u.uLay, lay.top, lay.styl, lay.water, lay.scale);
    gl!.uniform4f(worldP.u.uCol, colX, px, QUIET, railRight);
    gl!.uniform4f(worldP.u.uQuiet, ...lay.quiet);
    gl!.uniform4f(worldP.u.uStill, ...lay.still);
    gl!.uniform4f(worldP.u.uLightY, ...lay.light);
    gl!.uniform3fv(worldP.u.uSun, suns);
    gl!.uniform4fv(worldP.u.uP, uP);
    gl!.uniform1i(worldP.u.uNP, np);
    gl!.uniform4f(worldP.u.uDbg, lightPin, saintsOn && saintsReady ? 1 : 0, 0, 0);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    gl!.bindVertexArray(null);
    drawn = { ms: performance.now() - started, photos: np, t, bandTop, eye: (lay.styl - (sy + vh / 2)) / (PX_PER_M * lay.scale) };
  }
  // ---- the rail's inks: the luminance of what is painted behind the rail's text at a document y
  const unregister = registerShaftGround({
    id: 'rome-shaft',
    lumAt(docY: number): number | null {
      if (docY < lay.top || docY >= lay.water || lay.water <= lay.top) return null;
      const m = PX_PER_M * lay.scale;
      const y = (lay.styl - docY) / m;
      const sm = (a: number, b: number, x: number) => {
        const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
        return k * k * (3 - 2 * k);
      };
      const evening = sm(lay.light[2], lay.light[3], docY);
      const noon = sm(lay.light[0], lay.light[1], docY) * (1 - evening);
      const k = 1 + 0.14 * noon - 0.25 * evening;
      // (measured on the painted pixels behind the rail's lines, October 7, 2026, tools: scratch contrast.mjs)
      // the sky (a saint against it, if they are shown); the pedestal; the entablature in the cornice's shade; the
      // shaft; the base and the steps; the river wall
      if (y > LEVELS.feet) return saintsOn && y < LEVELS.head + 0.2 ? 0.36 : 0.72;
      const base = y > LEVELS.cornice ? 0.42 : y > LEVELS.column - 0.8 ? 0.31 : y > LEVELS.shaft0 ? 0.48 : y > LEVELS.coping ? 0.46 : 0.42;
      return Math.min(0.9, base * k);
    },
  });

  const onScroll = () => request();
  let resizeQ = 0;
  const relayout = () => {
    cancelAnimationFrame(resizeQ);
    resizeQ = requestAnimationFrame(() => {
      size();
      readFrames();
      lastKey = '';
      request();
    });
  };
  const onVis = () => {
    lastKey = '';
    request();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', onVis);
  rmQuery.addEventListener('change', onVis);
  gov.onChange(() => request());
  const ro = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  ro?.observe(scroll);
  size();
  readFrames();
  request();

  (window as unknown as { __rome?: unknown }).__rome = {
    info: () => ({ canvas: [canvas.width, canvas.height], megapixels: (cw * ch) / 1e6, px, mountMs, readyMs, tier: gov.tier, still: still(), visible, moving, scale: lay.scale, layout: lay, column: colX, saints: saintsReady, ...drawn }),
    bake,
  };

  return {
    relayout,
    onScreen: () => visible && moving,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(resizeQ);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', relayout);
      document.removeEventListener('visibilitychange', onVis);
      rmQuery.removeEventListener('change', onVis);
      arrivals.disconnect();
      ro?.disconnect();
      unregister();
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    },
  };
}
