// The live kaleidoscope: Jack's two four-fold photographs folded live.
//
// How his exports are made (checked against the files, pixel by pixel): each is exactly twice the single frame
// in each direction, the frame in one quadrant and mirrored across the two centre lines into the other three.
// `biglibraryshot_plus_glow-Edit-Edit` holds Untitled-32 in its lower left quadrant; `lonelylibraryexpanded
// copy-2-Edit-Edit` holds Untitled-30 (itself already mirrored left to right) in its lower right. The quadrants
// are exact mirrors of one another (a mean difference of half a level, JPEG noise), but each export is graded
// and glowed differently from its single frame (a mean difference of 6 to 8 levels), so the live fold is folded
// from the export's own image: at the resting fold point it is the export, pixel for pixel.
//
// At rest the cell shows his JPEG itself. The canvas over it is used only while something moves:
// - On first arrival the single frame sits alone in its quadrant, then unfolds across one axis and then the
//   other, like a sheet opened out flat (about 1.6 s, once).
// - Under the pointer, hairline mirror axes appear and the fold point follows the pointer on a soft spring, so
//   the visitor folds the room; on leaving it eases back to his composition and the canvas steps aside.
// - Focused (the photograph's link), the arrow keys move the fold; on a touch screen a sideways drag does.
// A click still opens the viewer on his export. Reduced motion: his export, no unfold, no fold.
//
// Rendering: WebGL2 at device resolution, the export as a mipmapped, anisotropically filtered texture; the fold
// is an isometry, so the texture is sampled with the unfolded coordinates' own gradients (no seam, no shimmer
// at the axes).
//
// Debug: ?fold=0.3,0.6 pins the fold point (both cells); ?fold=unfold:0.5 pins the unfold's progress (0..1);
// ?fold=canvas shows the live canvas at his composition with no axes (to blink against the JPEG).

const VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main(){ vUv = vec2(aPos.x*0.5+0.5, 0.5-aPos.y*0.5); gl_Position = vec4(aPos,0.0,1.0); }`;

// vUv: 0..1 across the cell, y down. uSrc: the quadrant holding the single frame (x: 0 left / 1 right,
// y: 1 bottom). uF: the fold point. uU: unfold progress per axis (x, y), 1 = open. uAxes: hairline strength.
const FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uSrc;
uniform vec2 uF;
uniform vec2 uU;
uniform float uAxes;
uniform vec2 uPx;      // one device pixel in uv
uniform vec3 uGround;
uniform float uLod;     // gradient scale: matches the browser's own downscale of the JPEG
out vec4 o;
float mr(float t){ return 1.0 - abs(1.0 - mod(t, 2.0)); }
void main(){
  vec2 uv = vUv;
  vec2 g = vec2(dFdx(uv.x), dFdy(uv.y)) * uLod;
  bool srcLeft = uSrc.x < 0.5;
  bool srcBottom = uSrc.y > 0.5;
  float shade = 1.0;
  float covered = 1.0;
  // --- unfolding: the second axis (y) opens the whole lower half up over the upper ---
  float py = uU.y;
  if (py < 1.0) {
    float phi = (1.0 - py) * 1.5707963;       // 90° edge-on .. 0 flat
    float cp = max(cos(phi), 1e-4), sp = sin(phi);
    bool onFlap = srcBottom ? uv.y < 0.5 : uv.y > 0.5;
    if (onFlap) {
      float d = abs(uv.y - 0.5);              // projected distance from the hinge
      float s = d / cp;                       // distance on the flap
      if (s > 0.5) covered = 0.0;
      // the flap's lifted edge comes toward the eye: a slight perspective about the cell's middle
      float k = 1.0 + 0.32 * sp * (s / 0.5);
      uv.x = 0.5 + (uv.x - 0.5) / k;
      if (uv.x < 0.0 || uv.x > 1.0) covered = 0.0;
      uv.y = srcBottom ? 0.5 - s : 0.5 + s;
      shade *= mix(1.0, 0.42 + 0.58 * cp, 1.0);
      shade *= 1.0 - 0.35 * sp * exp(-s / 0.03);
    }
  }
  // --- the first axis (x): the single frame's mirror opens out sideways ---
  float px = uU.x;
  if (px < 1.0) {
    float phi = (1.0 - px) * 1.5707963;
    float cp = max(cos(phi), 1e-4), sp = sin(phi);
    bool onFlap = srcLeft ? uv.x > 0.5 : uv.x < 0.5;
    if (onFlap) {
      float d = abs(uv.x - 0.5);
      float s = d / cp;
      if (s > 0.5) covered = 0.0;
      float c = srcBottom ? 0.75 : 0.25;
      float k = 1.0 + 0.32 * sp * (s / 0.5);
      uv.y = c + (uv.y - c) / k;
      if (abs(uv.y - c) > 0.25) covered = 0.0;
      uv.x = srcLeft ? 0.5 - s : 0.5 + s;
      shade *= 0.42 + 0.58 * cp;
      shade *= 1.0 - 0.35 * sp * exp(-s / 0.03);
    }
  }
  // --- the live fold: the photograph stays put, the mirror moves (an isometry: the gradients are uv's own) ---
  vec2 f = uv;
  if (srcLeft) { if (f.x > uF.x) f.x = 2.0*uF.x - f.x; } else { if (f.x < uF.x) f.x = 2.0*uF.x - f.x; }
  if (srcBottom) { if (f.y < uF.y) f.y = 2.0*uF.y - f.y; } else { if (f.y > uF.y) f.y = 2.0*uF.y - f.y; }
  f = vec2(mr(f.x), mr(f.y));
  vec3 c = textureGrad(uTex, f, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
  c *= shade;
  c = mix(uGround, c, covered);
  // hairline axes, one device pixel, with a faint glow
  float ax = abs(vUv.x - uF.x) / uPx.x;
  float ay = abs(vUv.y - uF.y) / uPx.y;
  float line = max(1.0 - smoothstep(0.35, 1.0, ax), 1.0 - smoothstep(0.35, 1.0, ay));
  float glow = max(exp(-ax / 5.0), exp(-ay / 5.0)) * 0.18;
  c = mix(c, vec3(1.0, 0.93, 0.80), clamp((line * 0.5 + glow) * uAxes, 0.0, 1.0));
  o = vec4(c, 1.0);
}`;

interface Cell {
  fig: HTMLElement;
  frame: HTMLElement;
  img: HTMLImageElement;
  link: HTMLAnchorElement | null;
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  prog: WebGLProgram;
  tex: WebGLTexture | null;
  texSrc: string;
  src: [number, number];
  // state
  F: [number, number];
  V: [number, number];
  T: [number, number];
  axes: number;
  axesT: number;
  hover: boolean;
  focus: boolean;
  touch: boolean;
  touchUntil: number;
  unfold: number; // seconds since the unfold began, or -1 not yet, or Infinity done
  unfoldPrimed: boolean;
  showing: boolean;
  dirty: boolean;
  w: number;
  h: number;
  loc: Record<string, WebGLUniformLocation | null>;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const UNFOLD_S = 1.6;
const LOD = Number(new URLSearchParams(location.search).get('foldlod') ?? 0.6);
const GROUND: [number, number, number] = [0.012, 0.011, 0.012];

function compile(gl: WebGL2RenderingContext): WebGLProgram {
  const sh = (t: number, s: string) => {
    const x = gl.createShader(t)!;
    gl.shaderSource(x, s);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader');
    return x;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  return p;
}

export function mountFolds(defs: { id: string; src: [number, number] }[], opts: { reduced: boolean; debug: string | null; wake?: () => void }) {
  const wake = opts.wake ?? (() => {});
  const cells: Cell[] = [];
  const debug = opts.debug ?? '';
  const pinF = /^[\d.]+,[\d.]+$/.test(debug) ? (debug.split(',').map(Number) as [number, number]) : debug === 'canvas' ? ([0.5, 0.5] as [number, number]) : null;
  const pinAxes = debug === 'canvas' ? 0 : 1;
  const pinU = debug.startsWith('unfold:') ? Number(debug.slice(7)) : null;
  if (opts.reduced && !pinF && pinU === null) return { frame() {}, wants: () => false };

  for (const d of defs) {
    const fig = document.querySelector<HTMLElement>(`figure[data-photo="${d.id}"]`);
    const frame = fig?.querySelector<HTMLElement>('.photo__frame');
    const img = frame?.querySelector<HTMLImageElement>('img');
    if (!fig || !frame || !img) continue;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'au-fold';
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', opacity: '0', display: 'block' });
    if (getComputedStyle(frame).position === 'static') frame.style.position = 'relative';
    frame.appendChild(canvas);
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) {
      canvas.remove();
      continue;
    }
    let prog: WebGLProgram;
    try {
      prog = compile(gl);
    } catch (e) {
      console.warn('fold', e);
      canvas.remove();
      continue;
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const loc: Record<string, WebGLUniformLocation | null> = {};
    for (const n of ['uTex', 'uSrc', 'uF', 'uU', 'uAxes', 'uPx', 'uGround', 'uLod']) loc[n] = gl.getUniformLocation(prog, n);
    const c: Cell = {
      fig, frame, img, link: fig.querySelector('a.photo__open'), canvas, gl, prog, tex: null, texSrc: '', src: d.src,
      F: [0.5, 0.5], V: [0, 0], T: [0.5, 0.5], axes: 0, axesT: 0, hover: false, focus: false, touch: false, touchUntil: 0,
      unfold: opts.reduced ? Infinity : -1, unfoldPrimed: false, showing: false, dirty: true, w: 0, h: 0, loc,
    };
    if (pinU !== null) c.unfold = -1;
    cells.push(c);
    const uvOf = (e: PointerEvent): [number, number] => {
      const r = frame.getBoundingClientRect();
      return [Math.min(0.94, Math.max(0.06, (e.clientX - r.left) / r.width)), Math.min(0.94, Math.max(0.06, (e.clientY - r.top) / r.height))];
    };
    frame.style.touchAction = 'pan-y';
    frame.addEventListener('pointerenter', (e) => {
      wake();
      if (opts.reduced) return;
      if (e.pointerType === 'touch') return;
      c.hover = true;
      c.T = uvOf(e);
    });
    frame.addEventListener('pointermove', (e) => {
      wake();
      if (opts.reduced) return;
      if (e.pointerType === 'touch') {
        c.touch = true;
        c.touchUntil = performance.now() + 1400;
      } else c.hover = true;
      c.T = uvOf(e);
    });
    frame.addEventListener('pointerleave', (e) => {
      wake();
      if (e.pointerType !== 'touch') c.hover = false;
    });
    frame.addEventListener('pointercancel', () => (c.touchUntil = performance.now() + 600));
    c.link?.addEventListener('focus', () => {
      if (opts.reduced) return;
      if (c.link!.matches(':focus-visible')) c.focus = true;
    });
    c.link?.addEventListener('blur', () => {
      wake();
      c.focus = false;
      c.T = [0.5, 0.5];
    });
    c.link?.addEventListener('keydown', (e) => {
      if (opts.reduced) return;
      const k: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = k[e.key];
      if (!d) return;
      e.preventDefault();
      wake();
      c.focus = true;
      c.T = [Math.min(0.94, Math.max(0.06, c.T[0] + d[0] * 0.04)), Math.min(0.94, Math.max(0.06, c.T[1] + d[1] * 0.04))];
    });
  }

  const upload = (c: Cell) => {
    const img = c.img;
    if (!img.complete || !img.naturalWidth) return false;
    const src = img.currentSrc || img.src;
    if (c.tex && c.texSrc === src) return true;
    const gl = c.gl;
    const tex = c.tex ?? gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    c.tex = tex;
    c.texSrc = src;
    c.dirty = true;
    return true;
  };

  const draw = (c: Cell, U: [number, number]) => {
    const gl = c.gl;
    const r = c.frame.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (w !== c.w || h !== c.h) {
      c.canvas.width = c.w = w;
      c.canvas.height = c.h = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(c.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, c.tex);
    gl.uniform1i(c.loc.uTex, 0);
    gl.uniform2f(c.loc.uSrc, c.src[0], c.src[1]);
    gl.uniform2f(c.loc.uF, c.F[0], c.F[1]);
    gl.uniform2f(c.loc.uU, U[0], U[1]);
    gl.uniform1f(c.loc.uAxes, c.axes);
    gl.uniform2f(c.loc.uPx, 1 / w, 1 / h);
    gl.uniform3f(c.loc.uGround, GROUND[0], GROUND[1], GROUND[2]);
    gl.uniform1f(c.loc.uLod, LOD);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    c.dirty = false;
  };

  let last = performance.now();
  let busy = false;
  const api = {
    frame(st: { now: number; vh: number; reducedMotion: boolean }) {
      const t = st.now;
      const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
      last = t;
      busy = false;
      for (const c of cells) {
        const r = c.frame.getBoundingClientRect();
        const near = r.top < st.vh * 2 && r.bottom > -st.vh;
        if (near) upload(c);
        if (!c.tex) continue;
        // --- the unfold, once, on first arrival ---
        let U: [number, number] = [1, 1];
        if (pinU !== null) {
          const p = Math.min(1, Math.max(0, pinU));
          U = [ease(Math.min(1, p * 2)), ease(Math.max(0, p * 2 - 1))];
          c.showing = true;
          c.dirty = true;
        } else if (c.unfold < 0) {
          // primed (the single frame alone) while it approaches, before any of it shows
          if (!c.unfoldPrimed && r.top > st.vh * 1.02 && r.top < st.vh * 1.8) c.unfoldPrimed = true;
          if (c.unfoldPrimed && r.top > st.vh) {
            U = [0, 0];
            c.showing = true;
            c.dirty = true;
          } else if (c.unfoldPrimed && r.top < st.vh * 0.9) {
            c.unfold = 0;
          } else if (c.unfoldPrimed) {
            U = [0, 0];
            c.showing = true;
          } else if (r.top < st.vh) {
            // it came into view before the texture was ready (or the page opened on it): no unfold
            c.unfold = Infinity;
          }
        }
        if (c.unfold >= 0 && c.unfold < Infinity && pinU === null) {
          c.unfold += dt;
          const p = Math.min(1, c.unfold / UNFOLD_S);
          const a = Math.min(1, p / 0.5);
          const b = Math.max(0, (p - 0.5) / 0.5);
          U = [ease(a), ease(b)];
          c.showing = true;
          c.dirty = true;
          busy = true;
          if (p >= 1) c.unfold = Infinity;
        }
        // --- the live fold ---
        if (c.touch && t > c.touchUntil) c.touch = false;
        const engaged = c.hover || c.focus || c.touch;
        if (pinF) {
          c.F = [...pinF] as [number, number];
          c.axes = pinAxes;
          c.showing = true;
          c.dirty = true;
        } else {
          const T: [number, number] = engaged ? c.T : [0.5, 0.5];
          // a soft spring (about 0.35 s to settle, slightly under-damped)
          const w0 = 11;
          const z = 0.8;
          for (let i = 0; i < 2; i++) {
            const a = w0 * w0 * (T[i] - c.F[i]) - 2 * z * w0 * c.V[i];
            c.V[i] += a * dt;
            c.F[i] += c.V[i] * dt;
          }
          c.axesT = engaged ? 1 : 0;
          c.axes += (c.axesT - c.axes) * (1 - Math.exp(-dt / (engaged ? 0.12 : 0.25)));
          const off = Math.hypot(c.F[0] - 0.5, c.F[1] - 0.5) + Math.hypot(c.V[0], c.V[1]) * 0.1;
          const moving = off > 0.0004 || c.axes > 0.004;
          if (moving) {
            c.showing = true;
            c.dirty = true;
            busy = true;
          } else if (c.unfold === Infinity && c.showing) {
            // back at his composition: the JPEG itself again
            c.F = [0.5, 0.5];
            c.V = [0, 0];
            c.axes = 0;
            c.showing = false;
          }
        }
        if (c.showing && c.dirty) draw(c, U);
        c.canvas.style.opacity = c.showing ? '1' : '0';
        if (c.unfoldPrimed && c.unfold < 0) busy = true;
      }
    },
    wants() {
      return busy;
    },
  };
  (window as unknown as { __fold?: unknown }).__fold = cells;
  return api;
}
