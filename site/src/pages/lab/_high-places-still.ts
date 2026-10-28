// Hold still (High places room, piece 1): the 68 frames of the Hallstatt lake stack as the lake itself.
//
// The frames play in the order they were taken, at the camera's own three frames a second, each crossfading
// into the next, so the water moves at about the speed it moved. When the visitor is still (no scroll, the
// pointer at rest) the average builds the way Jack stacked it: the mean of the first 2, 4, 8, 16, 32 and
// all 68 frames, then the finished photograph. Any movement lets the ripples back in.
//
// What is on screen, bottom to top (markup in _HighPlacesStill.astro):
//   1. an <img>: frame 1, the whole picture (the first paint; the village never changes between frames)
//   2. one WebGL canvas over the water only: the single frames and the means (pipeline/high_places_still.py
//      cut every frame to the band below the waterline, registered to the finished photograph)
//   3. an <img>: the finished photograph, in the same crop, faded in by opacity
//   4. the title and the counter
// Every image is already in the finished photograph's crop, so nothing moves when it comes in: only colour.
//
// The crossfade between two frames is not a plain mix. A plain mix of two different ripple patterns has less
// contrast half way than at either end, so the lake would pulse three times a second. The frames are mixed
// as differences from the all-frames mean, with weights scaled so the ripples' contrast stays level through
// the fade (the scale uses the measured correlation between the two frames' ripples, STILL.rho).
//
// Still for reduced motion and below 960 px: the finished photograph and the title, no canvas, no frames.
// No work off screen or while the page is hidden. Without JavaScript the markup shows the finished photograph.
// In a room (photography/high-places/_lake.ts): `mount(el, { over, vars })` takes the title and the counter from a
// box beside the scene instead of inside it (the room holds them still while it moves the scene), and puts the
// custom properties on a box that holds both. `glass(true)` on the handle eases the scene to the finished
// photograph and rests it there whatever the visitor does (the room does this at the top of the page, where the
// scene lies exactly over the opening photograph); `glass(false)` is a movement: the ripples come back.
//
// `auto` (the room): stillness is not asked for. The average builds once, on its own clock, and nothing the
// visitor does changes that clock (Jack, October 7, 2026, warned that scrolling could break it and asked for a slower start, building up a frame at a time; a scroll must never speed it up).
//   - The clock begins when three things hold: the page has said the scene has the window (`begin()`), the
//     frames have come in over the photograph (no release is running), and the means and the finished photograph
//     are in hand. Until then the ripples play. From then the build's place is the time since, and only that.
//   - The pace is a table of seconds, one entry a stretch (PACE_A, PACE_B): the ripples alone, each doubling of
//     the ladder, the finished photograph easing in. It is laid on the build's own time (the ladder's stops 0.9
//     apart, the photograph whole at FINAL_TO) piece by piece, so the ladder, the counter and the photograph's
//     fade work as they do for the lab. ?pace=b is the quicker table; ?pace=<2 to 12> is PACE_A in that many
//     seconds in all.
//   - It rests at the finished photograph for the rest of the visit. It starts again only if the page takes it
//     back to rest before it has finished (`glass(true)`, then the page must say `begin()` again), or if it
//     went off screen or the tab was hidden before it had finished. `finish()` completes it at once, unseen (the
//     page has gone on past it).
//   - `data-still-run` on the title's box says the build is running or has run: the page's styles bring the
//     title and the counter up on it. The title goes as the finished photograph arrives (this module's clock).
//
// Once the build is done (`auto`), two things follow, a moment after the finished photograph is whole:
//   - The stack's canvas is never drawn again (the photograph covers it for the rest of the visit), so its
//     context is let go: three frames and six means at 3600 x 968 (9 x 13.9 MB of textures), the canvas's own
//     buffers (3600 x 968, two of them) and the 74 files held to rebuild them.
//   - The finished photograph's own water answers the pointer (as Jack asked, October 7, 2026, the site's only photograph to do so): _high-places-reflect.ts, loaded then and not before, with one canvas of its
//     own over the water ([data-still-reflect]) that is shown only while the water moves. Until the build is done
//     the pointer does nothing; where the scene is the still photograph (reduced motion, below 960 px) it never
//     does. This module tells it where the picture lies (layout) and when the scene is the still.
// The lab's switch for that, ?reflect=1 (without `auto`): the scene is the finished photograph at once, no frames
// and no title, its water answering the pointer. ?reflect=0 keeps the water off (with `auto` too).
// Debug: ?still=ripple | glass | t:<seconds of stillness>;
// &at=<seconds> pins the ripples' own clock; &fps=<frames a second> and &ease=<0 to 1> try another pace;
// &cap=<megapixels> caps the canvas; &stilllog prints frame times; with `auto`, &pace= as above.

import type { ReflectHandle } from './_high-places-reflect';

// Printed by `pipeline/high_places_still.py --print-ts`; paste over the block in _high-places-still.ts.
export const STILL = {
  base: '/_lab/high-places-still',
  v: '1',
  w: 3600,
  h: 2264,
  bandTop: 1296,
  frames: 68,
  ladder: [2, 4, 8, 16, 32, 68],
  rho: [0.001, -0.157, -0.149, -0.113, -0.155, -0.159, -0.151, -0.158, -0.191, -0.143, -0.16, -0.143, -0.152, -0.174, -0.186, -0.191, -0.19, -0.127, -0.15, -0.152, -0.171, -0.18, -0.149, -0.125, -0.135, -0.152, -0.195, -0.173, -0.163, -0.143, -0.167, -0.168, -0.192, -0.177, -0.156, -0.146, -0.165, -0.173, -0.172, -0.178, -0.17, -0.178, -0.155, -0.149, -0.141, -0.151, -0.14, -0.047, -0.149, -0.136, -0.17, -0.182, -0.186, -0.01, -0.106, -0.112, -0.135, -0.13, -0.121, -0.129, -0.101, -0.094, -0.113, -0.123, -0.139, -0.093, -0.075, -0.062],
  open: [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0, 3.25, 3.5, 3.75, 4.0, 4.25, 4.5, 4.75, 5.0, 5.25, 5.5, 5.75, 6.0, 6.25, 6.5, 6.75, 7.0, 7.25, 7.5, 7.75, 8.0, 8.25, 8.5, 8.75, 9.0, 9.25, 9.5, 9.75, 10.0, 10.25, 10.5, 10.75, 11.0, 11.25, 11.5, 11.75, 12.0, 12.2, 12.4, 12.6, 12.8, 13.0, 13.2, 13.45, 13.7, 13.95, 14.2, 14.45, 14.7, 14.95, 15.2, 15.45, 15.7, 15.95, 16.2, 16.45, 16.7],
} as const;

/** The church tower's left edge, in image px: the title keeps to the left of it. */
export const TOWER_LEFT = 1780;
/**
 * The image row the counter's line starts on: the pale, calm water under the far shore at the left. Measured
 * over all 68 frames, the mean and the finished photograph, it is the one strip of water (image x 90 to 600,
 * y 1370 to 1480) where one ink, the title's dark one, holds 4.5:1 on every pixel in every state; low in the
 * water white fails on the finished photograph (3.3:1) and dark fails on the ripples.
 */
export const COUNT_ROW = 1385;

/**
 * Where the picture is held when the box's shape crops it (the object-position of both images), by the box's
 * width over its height. Wide boxes lose top and bottom: up to Jack's 5:3 the spire keeps its air at the top;
 * wider than that the waterline is kept instead. Tall boxes (phones) lose the sides: the tower goes to the
 * right third, so the title has the lit mountainside to itself.
 */
export function anchor(aspect: number): { x: number; y: number } {
  const tx = Math.min(1, Math.max(0, (aspect - 0.9) / 0.35));
  const ty = Math.min(1, Math.max(0, (aspect - 1.7) / 0.5));
  return { x: 0.36 + 0.16 * tx, y: 0.35 + 0.27 * ty };
}

const FPS = 3; // the camera's rate inside its bursts (EXIF: three frames a second, a quarter of a second each)
const EASE = 0.25; // how far each crossfade leans from a straight ramp towards a cosine; more and the frames step
const WAIT = 0.6; // seconds of stillness before the average starts
const LADDER_S = 5.4; // one frame to all 68: six stops, 0.9 s each
const FINAL_FROM = 4.8; // the finished photograph eases in over the last of the ladder...
const FINAL_TO = 6.4; // ...and is whole here: seven seconds after the last movement
const TITLE_FROM = 5.0;
const TITLE_TO = 6.2;
const RELEASE = 0.5; // the ripples come back in this long
// `auto`: the pace, in seconds a stretch: the ripples alone, 1 frame to 2, 2 to 4, 4 to 8, 8 to 16, 16 to 32,
// 32 to 68, the finished photograph easing in. Slow enough at the start to see one frame, then two, then four,
// and only then gathering pace (Jack, October 7, 2026; the pace before it, by his word of October 5, had the first
// stops 0.3 s each, and he found the water turned reflective too fast). 4.5 s in all; PACE_B is 3.1 s.
const PACE_A = [0.8, 0.7, 0.7, 0.5, 0.4, 0.3, 0.3, 0.8];
const PACE_B = [0.6, 0.45, 0.45, 0.3, 0.25, 0.2, 0.2, 0.65];
const HELD = 0.5; // the share of the scene that must be on screen before stillness counts
const FEATHER_ROWS = 28; // rows at the top of the band (land, the same in every frame) where the canvas fades in
// The finished photograph is never at opacity 0 once it has loaded: Chrome does not draw a fully transparent
// layer, and the first frame in which this one (the whole window) is drawn came late (25 to 33 ms between
// presented frames, in a trace, where every other frame takes 16.7). At this opacity it changes no pixel by
// more than one level; its first drawing happens before the water starts to move, and none is late after.
const FINAL_FLOOR = 0.004;
const MAX_MP = 3.6; // the band at the source's own resolution is 3.48 MP; see the report for what it costs
const STOPS = [1, ...STILL.ladder];
// the build's own time at the ends of the pace's stretches: 0 while the ripples are alone, each stop of the
// ladder, the finished photograph whole
const PACE_AT = [0, ...STOPS.map((_, i) => (i * LADDER_S) / (STOPS.length - 1)), FINAL_TO];

const VERT = `
attribute vec2 p;
uniform vec4 uUv;
varying vec2 vUv;
void main() {
  vUv = mix(uUv.xy, uUv.zw, p);
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uA;   // the frame leaving
uniform sampler2D uB;   // the frame arriving
uniform sampler2D uM;   // the mean of all 68
uniform sampler2D uL0;  // the ladder's lower stop
uniform sampler2D uL1;  // the ladder's upper stop
uniform vec2 uW;        // the two frames' weights, on their differences from the mean
uniform float uLowRipple; // 1 while the ladder's lower stop is the single frames themselves
uniform float uMix;     // lower stop to upper stop
uniform float uBack;    // the ripples returning over whatever the ladder shows
uniform float uFeather;
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 m = texture2D(uM, vUv).rgb;
  vec3 ripple = m + uW.x * (texture2D(uA, vUv).rgb - m) + uW.y * (texture2D(uB, vUv).rgb - m);
  vec3 low = mix(texture2D(uL0, vUv).rgb, ripple, uLowRipple);
  vec3 c = mix(mix(low, texture2D(uL1, vUv).rgb, uMix), ripple, uBack);
  c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  float a = smoothstep(0.0, uFeather, vUv.y);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0) * a, a);
}`;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoother = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const url = (name: string) => `${STILL.base}/${name}.avif?v=${STILL.v}`;
const pad = (n: number) => String(n).padStart(2, '0');

/** The counter's words for n frames: the shutter time summed from the frames' EXIF, in the order taken. */
export function countText(n: number): string {
  const two = STILL.open[n - 1].toFixed(2); // 0.25, 1.25, 16.70: quarters of a second, shown without a trailing zero
  const open = two.endsWith('0') ? two.slice(0, -1) : two;
  return n <= 1 ? `1 frame · ${open} s` : `${n} frames · ${open} s open`;
}

export interface StillOptions {
  /** the box the title and the counter are in, when a page keeps them beside the scene (default: the scene) */
  over?: HTMLElement;
  /** the box that takes --still-position, --still-tower, --still-shore and --still-title-max (default: the scene) */
  vars?: HTMLElement;
  /**
   * The average builds by itself (Jack, October 5, 2026: the pointer and the scroll must never undo it; October 7:
   * nor hurry it). Once the page has said `begin()` it runs once on its own clock, at the pace's table, to the
   * finished photograph and stays there. Nothing sends it back and nothing changes its speed.
   */
  auto?: boolean;
  /**
   * The finished photograph at once, as the lab's ?reflect=1 has it: no frames, no title, no counter, its water
   * answering the pointer. The room without the stack (October 28, 2026, Jack saw no need for the stack; photography/high-places/_lake.ts, ?stack=on for the stack). Takes the place of `auto`.
   */
  photo?: boolean;
}
export interface StillHandle {
  destroy(): void;
  /** What the scene is doing now (for the checks). */
  state(): Record<string, number | string | boolean>;
  /** true: ease to the finished photograph (in RELEASE seconds) and rest there, whatever the visitor does;
   *  false: a movement, and the ripples come back. With `auto`, true before the build has finished also takes
   *  it back to its start: the page says `begin()` again. */
  glass(on: boolean): void;
  /** `auto` only: the scene has the window. The build's clock begins once the frames are in over the photograph
   *  and the files are in hand. Saying it again changes nothing. */
  begin(): void;
  /** `auto` only: the finished photograph at once and for good (the page has gone on past the scene). */
  finish(): void;
  /** `auto` only: how long the build takes once its clock has begun, seconds. */
  length(): number;
  /** `auto` only: everything the build needs is loaded and it is running or has run. */
  ready(): boolean;
  /** `auto` only: the build has reached the finished photograph (it does not leave it again). */
  done(): boolean;
  /** The finished photograph's water (_high-places-reflect.ts), once it is mounted: its state, for the checks. */
  water(): Record<string, unknown> | null;
}

export function mount(el: HTMLElement, options: StillOptions = {}): StillHandle {
  const over = options.over ?? el;
  const vars = options.vars ?? el;
  const auto = options.auto === true && options.photo !== true;
  const base = el.querySelector<HTMLImageElement>('[data-still-base]')!;
  const final = el.querySelector<HTMLImageElement>('[data-still-final]')!;
  const canvas = el.querySelector<HTMLCanvasElement>('[data-still-water]')!;
  const waterEl = el.querySelector<HTMLCanvasElement>('[data-still-reflect]');
  const title = over.querySelector<HTMLElement>('[data-still-title]')!;
  const count = over.querySelector<HTMLElement>('[data-still-count]')!;
  // (the markup carries a first crop on the scene itself: the box that takes the properties now says where it is held)
  if (vars !== el) el.style.removeProperty('--still-position');
  /** the scene's state, where the styles read it (and on the box beside it, if there is one) */
  const mark = (state: string) => {
    el.dataset.still = state;
    if (over !== el) over.dataset.still = state;
  };
  const N = STILL.frames;
  const q = new URLSearchParams(location.search);
  const dbg = q.get('still') ?? '';
  let pin: number | null = null; // a pinned build time (seconds after the wait), from ?still=
  if (dbg === 'ripple') pin = 0;
  else if (dbg === 'glass') pin = FINAL_TO;
  else if (/^t:[\d.]+$/.test(dbg)) pin = Math.max(0, Number(dbg.slice(2)) - WAIT);
  const pinClock = q.has('at') ? Math.max(0, Number(q.get('at')) || 0) : null;
  const capMP = Math.min(MAX_MP, Number(q.get('cap')) || MAX_MP);
  const log = q.has('stilllog');
  const reflectQ = q.get('reflect');
  /** the lab's switch, or the room's without the stack: the scene is the finished photograph at once, its water
   *  answering the pointer */
  const photoOnly = options.photo === true || (!auto && reflectQ === '1');
  const fps = Math.min(12, Math.max(0.5, Number(q.get('fps')) || FPS));
  const ease = q.has('ease') ? clamp01(Number(q.get('ease')) || 0) : EASE;
  // `auto`: the pace's table, its length, and the build's own time at a time on its clock
  const paceQ = (q.get('pace') ?? '').toLowerCase();
  const paceN = Number(paceQ);
  const pace = paceQ === 'b' ? PACE_B : paceN >= 2 && paceN <= 12 ? PACE_A.map((s) => (s * paceN) / PACE_A.reduce((a, c) => a + c, 0)) : PACE_A;
  const paceS = pace.reduce((a, c) => a + c, 0);
  const paceAt = (t: number) => {
    let from = 0;
    for (let i = 0; i < pace.length; i++) {
      if (t < from + pace[i]) return PACE_AT[i] + ((t - from) / pace[i]) * (PACE_AT[i + 1] - PACE_AT[i]);
      from += pace[i];
    }
    return FINAL_TO;
  };

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 959px)');
  const cleanup: Array<() => void> = [];
  const on = (t: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions) => {
    t.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => t.removeEventListener(type, fn as EventListener, opts));
  };

  // --- what is shown, written only when it changes -------------------------------------------------
  let shownFinal = -1;
  let shownTitle = -1;
  let shownCount = -1;
  const show = (finalA: number, titleA: number, n: number) => {
    const f = Math.max(finalReady ? FINAL_FLOOR : 0, Math.round(finalA * 1000) / 1000);
    if (f !== shownFinal) {
      final.style.opacity = String(f);
      shownFinal = f;
    }
    const t = Math.round(titleA * 1000) / 1000;
    if (t !== shownTitle) {
      title.style.opacity = String(t);
      shownTitle = t;
    }
    if (n !== shownCount) {
      count.textContent = countText(n);
      shownCount = n;
    }
  };

  // --- the still: reduced motion, phones, no WebGL, or no AVIF ------------------------------------
  let mode: 'idle' | 'still' | 'live' = 'idle';
  const goStill = () => {
    mode = 'still';
    mark('still');
    canvas.style.visibility = 'hidden';
    final.style.opacity = '0';
    if (!base.src.includes('/final.')) base.src = url('final');
    title.style.opacity = '1';
    count.style.opacity = '';
    count.textContent = countText(N);
    shownFinal = shownTitle = shownCount = -1;
    // (the still photograph does not answer the pointer)
    reflect?.enable(false);
  };

  // --- the finished photograph's own water (_high-places-reflect.ts), and the stack let go ------------------------
  let reflect: ReflectHandle | null = null;
  let reflectAsked = false;
  let freed = photoOnly; // the stack's canvas has been let go (the lab's switch never makes it)
  let dead = false;
  /** the stage's box, the picture's corner in it and its size, as last laid out */
  let geo: [number, number, number, number, number] | null = null;
  const startReflect = () => {
    if (reflectAsked || dead || !waterEl || reflectQ === '0') return;
    reflectAsked = true;
    void import('./_high-places-reflect').then(({ mountReflect }) => {
      if (dead) return;
      reflect = mountReflect({ stage: el, canvas: waterEl, photo: final });
      if (!reflect) return;
      if (geo) reflect.place(...geo);
      reflect.enable(mode === 'live');
    });
  };
  /** Once the build has arrived for good the stack's canvas is never drawn again (the finished photograph covers
   *  it from then on): its context is let go, and with it its nine textures, its own buffers and the files held
   *  to rebuild them. */
  const freeStack = () => {
    if (freed) return;
    freed = true;
    lost = true;
    uploads.length = 0;
    canvas.style.visibility = 'hidden';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
    texA = texB = texN = null;
    texL.fill(null);
    canvas.width = 1;
    canvas.height = 1;
    blobs.fill(null);
    ladderBlobs.fill(null);
  };
  /** The build is done, the finished photograph is in and the scene is live: a moment later (the photograph has
   *  been presented whole by then) the stack is let go and the photograph's water is mounted. */
  let arriving = false;
  const arrived = () => {
    if (arriving || dead || !done || !finalReady || mode !== 'live' || (freed && reflectAsked)) return;
    arriving = true;
    window.setTimeout(() => {
      arriving = false;
      if (dead || mode !== 'live') return;
      freeStack();
      startReflect();
    }, 400);
  };

  // --- the canvas ----------------------------------------------------------------------------------
  let gl: WebGLRenderingContext | null = null;
  let uni: Record<string, WebGLUniformLocation | null> = {};
  let texA: WebGLTexture | null = null;
  let texB: WebGLTexture | null = null;
  let texN: WebGLTexture | null = null; // the frame after B, uploaded ahead
  const texL: Array<WebGLTexture | null> = STILL.ladder.map(() => null); // the means; the last is the mean of all
  let uv = [0, 0, 1, 1];
  let lost = false;

  const makeTex = (g: WebGLRenderingContext) => {
    const t = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    return t;
  };
  const upload = (t: WebGLTexture | null, bmp: ImageBitmap) => {
    if (!gl || !t) return;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    bmp.close();
  };
  const initGL = (): boolean => {
    const g = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!g) return false;
    const sh = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      return s;
    };
    const prog = g.createProgram()!;
    g.attachShader(prog, sh(g.VERTEX_SHADER, VERT));
    g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) return false;
    g.useProgram(prog);
    const buf = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
    const loc = g.getAttribLocation(prog, 'p');
    g.enableVertexAttribArray(loc);
    g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
    uni = {};
    for (const name of ['uUv', 'uA', 'uB', 'uM', 'uL0', 'uL1', 'uW', 'uLowRipple', 'uMix', 'uBack', 'uFeather']) uni[name] = g.getUniformLocation(prog, name);
    ['uA', 'uB', 'uM', 'uL0', 'uL1'].forEach((name, i) => g.uniform1i(uni[name], i));
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.disable(g.BLEND);
    g.clearColor(0, 0, 0, 0);
    gl = g;
    texA = makeTex(g);
    texB = makeTex(g);
    texN = makeTex(g);
    for (let i = 0; i < texL.length; i++) texL[i] = makeTex(g);
    return true;
  };

  // --- geometry: the canvas sits exactly on the band of the cover-fitted image ------------------------
  let boxW = 0;
  let boxH = 0;
  const layout = () => {
    if (!boxW || !boxH) return;
    const s = Math.max(boxW / STILL.w, boxH / STILL.h); // CSS px per image px
    const at = anchor(boxW / boxH);
    const x0 = (boxW - STILL.w * s) * at.x;
    const y0 = (boxH - STILL.h * s) * at.y;
    vars.style.setProperty('--still-position', `${(at.x * 100).toFixed(2)}% ${(at.y * 100).toFixed(2)}%`);
    vars.style.setProperty('--still-tower', `${Math.round(x0 + TOWER_LEFT * s)}px`);
    vars.style.setProperty('--still-shore', `${Math.round(y0 + COUNT_ROW * s)}px`);
    // the title's measure follows the picture's size, so in a smaller window it stays on the pale haze
    vars.style.setProperty('--still-title-max', `${Math.round(Math.min(560, Math.max(330, 0.3 * STILL.w * s)))}px`);
    geo = [boxW, boxH, x0, y0, s];
    reflect?.place(...geo);
    if (mode !== 'live' || freed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const top = Math.max(0, Math.floor((y0 + STILL.bandTop * s) * dpr) / dpr);
    const hCss = boxH - top;
    if (hCss <= 0) return;
    let k = Math.min(dpr, 1 / s); // backing px per CSS px: the screen's, but never more than the image holds
    const mp = (boxW * k * hCss * k) / 1e6;
    if (mp > capMP) k *= Math.sqrt(capMP / mp);
    const bw = Math.max(2, Math.round(boxW * k));
    const bh = Math.max(2, Math.round(hCss * k));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    canvas.style.top = `${top}px`;
    canvas.style.height = `${hCss}px`;
    const bandH = STILL.h - STILL.bandTop;
    uv = [-x0 / (STILL.w * s), ((top - y0) / s - STILL.bandTop) / bandH, (boxW - x0) / (STILL.w * s), ((boxH - y0) / s - STILL.bandTop) / bandH];
    dirty = true;
    wake();
  };

  // --- loading: nothing until the scene is within a screen; then frame 1 whole (the first paint, alone), then
  //     the finished photograph (drawn once, unseen, before anything moves), the mean of all frames and the
  //     first frames (the water starts), the ladder, and the rest of the frames in order -----------------
  const blobs: Array<Blob | null> = Array.from({ length: N }, () => null);
  const ladderBlobs: Array<Blob | null> = STILL.ladder.map(() => null);
  let avail = 0; // frames loaded without a gap from frame 1
  let started = false; // the canvas has its first frames and is drawing
  const ladderOk: boolean[] = STILL.ladder.map(() => false); // means uploaded
  const ladderUp = () => ladderOk.filter(Boolean).length;
  let finalReady = false;
  let finalPainted = false;
  let readyAt = Infinity; // when the means and the finished photograph were all in hand
  let loading = false;

  const decode = async (b: Blob): Promise<ImageBitmap> => {
    try {
      return await createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      return createImageBitmap(b);
    }
  };
  const get = async (name: string): Promise<Blob> => {
    const r = await fetch(url(name));
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return r.blob();
  };
  const uploads: Array<() => void> = []; // texture uploads waiting for a frame: one per frame, so none runs long

  const load = async () => {
    if (loading || photoOnly) return;
    loading = true;
    // the first paint is one image, and it goes first: nothing else is asked for until it is in
    base.fetchPriority = 'high';
    await new Promise<void>((done) => {
      base.addEventListener('load', () => done(), { once: true });
      base.addEventListener('error', () => done(), { once: true });
      base.src = url('scene-01');
    });
    if (dead || mode !== 'live') {
      loading = false;
      return;
    }
    type Job = () => Promise<void>;
    const frameJob = (i: number): Job => async () => {
      const blob = await get(`water/${pad(i + 1)}`);
      if (freed) return;
      blobs[i] = blob;
      while (avail < N && blobs[avail]) avail++;
      if (started) prepareNext();
      else maybeStart();
    };
    const meanJob = (j: number): Job => async () => {
      const blob = await get(`mean/${STILL.ladder[j]}`);
      if (freed) return;
      ladderBlobs[j] = blob;
      if (started && j !== texL.length - 1) void uploadLadder(j);
      else maybeStart();
    };
    const finalJob: Job = async () => {
      final.src = url('final');
      await final.decode();
      finalReady = true;
      // painted now, while nothing is moving yet (whole, if the page has completed the build meanwhile)
      shownFinal = done ? 1 : FINAL_FLOOR;
      final.style.opacity = String(shownFinal);
      wake(); // (a scene held at the photograph has stopped its loop: one frame to show it whole)
      await new Promise((done) => setTimeout(done, 300)); // room for that first drawing before anything moves
      finalPainted = true;
      checkReady();
      maybeStart();
      arrived(); // (a build the page completed before the photograph was in)
    };
    const jobs: Job[] = [finalJob, meanJob(texL.length - 1), frameJob(0), frameJob(1), frameJob(2), frameJob(3)];
    for (let j = 0; j < texL.length - 1; j++) jobs.push(meanJob(j));
    for (let i = 4; i < N; i++) jobs.push(frameJob(i));
    let next = 0;
    const worker = async () => {
      // (once the stack has been let go no more of its frames are asked for)
      while (next < jobs.length && !dead && !freed) {
        const job = jobs[next++];
        try {
          await job();
        } catch (e) {
          // a frame that cannot be fetched or decoded: the scene falls back to the still
          if (!dead && !freed && mode === 'live') {
            console.warn('hold still:', e);
            fail();
          }
          return;
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  };
  // the water starts once the finished photograph's layer has had its first painting, the mean of all
  // frames is in (the crossfade is measured from it) and the first three frames are
  const maybeStart = () => {
    if (!freed && !started && !starting && finalPainted && avail >= 3 && ladderBlobs[texL.length - 1]) void start();
  };
  const fail = () => {
    stop();
    goStill();
  };
  const checkReady = () => {
    if (readyAt === Infinity && finalReady && ladderOk.every(Boolean)) {
      readyAt = performance.now() / 1000;
      wake();
    }
  };
  const uploadLadder = async (j: number) => {
    const b = ladderBlobs[j];
    if (!b || freed) return;
    const bmp = await decode(b);
    if (freed) return bmp.close();
    uploads.push(() => {
      upload(texL[j], bmp);
      ladderOk[j] = true;
      dirty = true;
      checkReady();
    });
    wake();
  };

  // --- the frames in play ----------------------------------------------------------------------------
  let iA = 0; // index of the frame in texA
  let iB = 1;
  let iN = 2;
  let nextReady = false;
  let nextBusy = false;
  let step = 0; // whole frames played
  let clock = 0; // the ripples' own time, seconds; it runs only while they are in the picture
  let starting = false;

  const prepareNext = () => {
    if (nextReady || nextBusy || !started || lost) return;
    const b = blobs[iN];
    if (!b) return;
    nextBusy = true;
    const want = iN;
    void decode(b).then((bmp) => {
      if (freed) return bmp.close();
      uploads.push(() => {
        nextBusy = false;
        if (want !== iN) {
          bmp.close();
          prepareNext();
          return;
        }
        upload(texN, bmp);
        nextReady = true;
      });
      wake();
    });
  };
  const start = async () => {
    if (freed) return;
    starting = true;
    try {
      if (!gl && !initGL()) return fail();
      if (pinClock !== null) {
        // a pinned clock needs its own two frames: wait for every frame, then seek
        while (avail < N && !dead) await new Promise((r) => setTimeout(r, 30));
        step = Math.floor(pinClock * fps);
        iA = step % N;
        iB = (iA + 1) % N;
        iN = (iB + 1) % N;
        clock = pinClock;
      }
      const [m, a, b] = await Promise.all([decode(ladderBlobs[texL.length - 1]!), decode(blobs[iA]!), decode(blobs[iB]!)]);
      if (dead || freed) return;
      upload(texL[texL.length - 1], m);
      ladderOk[texL.length - 1] = true;
      upload(texA, a);
      upload(texB, b);
      started = true;
      for (let j = 0; j < texL.length - 1; j++) if (ladderBlobs[j]) void uploadLadder(j);
      prepareNext();
      checkReady();
      dirty = true;
      wake();
    } catch (e) {
      console.warn('hold still:', e);
      fail();
    }
  };

  // --- stillness -------------------------------------------------------------------------------------
  let visible = false;
  let held = false;
  let heldSince = Infinity;
  let lastMove = 0; // seconds (performance.now), the last scroll or real pointer movement
  let building = false;
  let buildStart = 0;
  let b = 0; // seconds into the build
  let releasing = false;
  let relStart = 0;
  let relFrom = 0; // the build time on screen when the visitor moved
  let px = NaN;
  let py = NaN;
  // glass(true): the scene is held at the finished photograph; on its way there it is `settling`
  let hold = false;
  let settling = false;
  let setStart = 0;
  let setFrom = 1; // the ripples' share on screen when the hold began
  // ...the build time the water is held at while the photograph comes in over it, and the photograph's own share
  // when the hold began (`auto`, held part-way through its build: the water stays as it was, nothing jumps)
  let setB = FINAL_TO;
  let setFinal0 = 0;

  // `auto`: whether the page has said the scene has the window, when the build's clock began (seconds; 0: it has
  // not), the time on that clock, and whether the build has arrived
  let asked = false;
  let beganAt = 0;
  let played = 0;
  let done = false;
  let running = false; // data-still-run is on the title's box
  /** `auto`: say on the title's box whether the build is running or has run (the page's styles read it). */
  const run = (on: boolean) => {
    if (!auto || on === running) return;
    running = on;
    over.toggleAttribute('data-still-run', on);
  };
  /** `auto`: the build's clock back to its start; it begins again when its three conditions hold. */
  const rewind = () => {
    beganAt = 0;
    played = 0;
    run(false);
  };
  const finish = (now: number) => {
    done = true;
    hold = true;
    settling = false;
    releasing = false;
    building = true;
    buildStart = now - FINAL_TO;
    b = FINAL_TO;
    run(true);
    // (the page's styles take the counter off the finished photograph a moment after it is whole)
    over.toggleAttribute('data-still-done', true);
    arrived();
  };

  /** The ripples come back over whatever is on screen. */
  const release = () => {
    lastMove = performance.now() / 1000;
    if (pin !== null || hold) return;
    rewind();
    if (building) {
      building = false;
      if (b > 0) {
        releasing = true;
        relStart = lastMove;
        relFrom = b;
      }
    }
    wake();
  };
  /** A scroll or a real pointer movement: with `auto` it changes nothing. */
  const moved = () => {
    if (auto) return;
    release();
  };
  // Chrome sends a mousemove with unchanged coordinates when the page moves or changes under a resting
  // pointer; only a change of place on the screen is movement. The first event only tells where it is.
  const pointer = (e: PointerEvent) => {
    const same = e.screenX === px && e.screenY === py;
    const first = Number.isNaN(px);
    px = e.screenX;
    py = e.screenY;
    if (!same && !first) moved();
  };

  // --- the frame ---------------------------------------------------------------------------------------
  let raf = 0;
  let last = 0;
  let dirty = true;
  let revealed = false;
  const times: number[] = [];
  let worst = 0;

  const ladderAt = (bb: number) => {
    const p = clamp01(bb / LADDER_S) * (STOPS.length - 1);
    const k = Math.min(STOPS.length - 2, Math.floor(p));
    const frac = p - k;
    return { k, frac, n: Math.round(STOPS[k] + frac * (STOPS[k + 1] - STOPS[k])) };
  };

  const frame = (ms: number) => {
    raf = 0;
    if (dead || mode !== 'live') return;
    const now = ms / 1000;
    const dt = last ? Math.min(0.1, Math.max(0, now - last)) : 0;
    if (log && last) {
      const d = (now - last) * 1000;
      times.push(d);
      if (d > worst) worst = d;
    }
    last = now;

    const up = uploads.shift();
    if (up) up();

    // where the build stands
    if (hold && pin === null && !settling && !building) {
      // held at the finished photograph with nothing on the way (a first frame, a return to the screen): there at once
      releasing = false;
      building = true;
      buildStart = now - FINAL_TO;
    }
    if (pin !== null) {
      b = pin;
    } else if (settling) {
      if (now - setStart >= RELEASE) {
        settling = false;
        building = true;
        buildStart = now - FINAL_TO;
        b = FINAL_TO;
      }
    } else if (releasing) {
      if (now - relStart >= RELEASE) {
        releasing = false;
        b = 0;
      }
    } else if (building) {
      b = Math.min(FINAL_TO, now - buildStart);
    } else if (auto) {
      // by itself. The clock begins once the page has said the scene has the window, the frames are in over the
      // photograph (no release is running here) and the means and the finished photograph are in hand; from
      // there the build's place is the time since, whatever the page or the pointer does
      if (!beganAt && asked && started && now >= readyAt) {
        beganAt = now;
        run(true);
      }
      played = beganAt ? now - beganAt : 0;
      b = paceAt(played);
      if (played >= paceS) finish(now);
    } else {
      b = 0;
      const since = Math.max(lastMove, heldSince, readyAt);
      if (held && now - since >= WAIT) {
        building = true;
        buildStart = since + WAIT;
        b = Math.min(FINAL_TO, now - buildStart);
      }
    }
    const back = settling ? setFrom * (1 - smoother((now - setStart) / RELEASE)) : releasing ? smoother((now - relStart) / RELEASE) : 0;
    const bb = settling ? setB : releasing ? relFrom : b;
    const { k, frac, n } = ladderAt(bb);
    const finalA = settling ? setFinal0 + (1 - setFinal0) * smoother((now - setStart) / RELEASE) : smoother((bb - FINAL_FROM) / (FINAL_TO - FINAL_FROM)) * (1 - back);
    const titleA = 1 - smoother((bb - TITLE_FROM) / (TITLE_TO - TITLE_FROM)) * (1 - back);
    const count1 = Math.max(1, Math.round(n + (1 - n) * back));
    // (`auto`: until the build's clock has begun the counter is out of sight, or on its way out, and is left as it
    // is: it is never seen to run back)
    show(finalA, titleA, auto && pin === null && !beganAt && !done && shownCount > 0 ? shownCount : count1);

    // the ripples run while any of them is in the picture
    const rippling = k === 0 || back > 0;
    if (rippling && pinClock === null && started) {
      clock += dt;
      while (clock * fps >= step + 1) {
        if (!nextReady) {
          clock = (step + 1) / fps - 1e-4; // the next frame is not decoded yet: rest on this one
          break;
        }
        const t = texA;
        texA = texB;
        texB = texN;
        texN = t;
        iA = iB;
        iB = iN;
        const span = avail >= 4 ? avail : N; // until every frame is in, loop over those that are
        iN = (iN + 1) % span;
        nextReady = false;
        step++;
        prepareNext();
      }
    }

    const covered = finalA >= 1; // the finished photograph hides the canvas entirely
    if (started && gl && !lost && (!covered || dirty)) {
      const u0 = clamp01(clock * fps - step);
      const u = u0 + ease * (u0 * u0 * (3 - 2 * u0) - u0);
      const rho = STILL.rho[iA] ?? 0;
      const norm = Math.sqrt((1 - u) * (1 - u) + u * u + 2 * rho * u * (1 - u));
      gl.viewport(0, 0, canvas.width, canvas.height);
      const bind = (unit: number, t: WebGLTexture | null) => {
        gl!.activeTexture(gl!.TEXTURE0 + unit);
        gl!.bindTexture(gl!.TEXTURE_2D, t);
      };
      const all = texL[texL.length - 1];
      const have = (j: number) => (ladderOk[j] ? texL[j] : all);
      bind(0, texA);
      bind(1, texB);
      bind(2, all);
      bind(3, k === 0 ? all : have(k - 1));
      bind(4, have(k));
      gl.uniform4f(uni.uUv, uv[0], uv[1], uv[2], uv[3]);
      gl.uniform2f(uni.uW, (1 - u) / norm, u / norm);
      gl.uniform1f(uni.uLowRipple, k === 0 ? 1 : 0);
      gl.uniform1f(uni.uMix, frac);
      gl.uniform1f(uni.uBack, back);
      gl.uniform1f(uni.uFeather, FEATHER_ROWS / (STILL.h - STILL.bandTop));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      dirty = false;
      if (!revealed) {
        canvas.style.visibility = 'visible';
        revealed = true;
        mark('live');
      }
    }

    // again next frame unless nothing can change: the glass is whole, or the picture is pinned and still
    const settled = (building && b >= FINAL_TO) || (pin !== null && (pin >= LADDER_S / (STOPS.length - 1) || pinClock !== null));
    if (!settled || uploads.length || (!started && !freed)) wake();
    else last = 0;
  };
  const canRun = () => mode === 'live' && visible && !document.hidden && !dead && !photoOnly;
  function wake() {
    if (!raf && canRun()) raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };
  /** Off screen or hidden: back to the ripples, so every arrival starts the same. A build that has finished
   *  stays finished. */
  const reset = () => {
    dirty = true;
    if (done) return;
    building = false;
    releasing = false;
    settling = false;
    b = 0;
    rewind();
    if (pin === null && mode === 'live' && !hold) show(0, 1, 1);
  };
  /** The time into a release at which the ripples' share is `back` (the inverse of the release's curve). */
  const releaseTime = (back: number) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const m = (lo + hi) / 2;
      if (smoother(m) < back) lo = m;
      else hi = m;
    }
    return ((lo + hi) / 2) * RELEASE;
  };
  const glass = (on: boolean) => {
    if (on === hold || done) return;
    const now = performance.now() / 1000;
    if (on) {
      hold = true;
      // (`auto`: at rest before it had finished, the build is back at its start, and waits to be told again. What
      // it had built stays on the water while the photograph comes in over it)
      const mid = auto && beganAt > 0;
      asked = false;
      rewind();
      // an average already building runs on to its end; ripples on screen ease out of the picture
      if (pin === null && mode === 'live' && !building) {
        setFrom = mid ? 0 : releasing ? smoother((now - relStart) / RELEASE) : 1;
        setB = mid ? b : FINAL_TO;
        setFinal0 = mid ? Math.max(0, shownFinal) : 1 - setFrom;
        releasing = false;
        if (revealed && visible) {
          settling = true;
          setStart = now;
        }
      }
      wake();
      return;
    }
    hold = false;
    if (settling) {
      // on its way to the photograph: back from where it has got to
      const back = setFrom * (1 - smoother((now - setStart) / RELEASE));
      settling = false;
      releasing = true;
      relFrom = FINAL_TO;
      relStart = now - releaseTime(back);
      lastMove = now;
      wake();
      return;
    }
    release();
  };

  // --- going live ------------------------------------------------------------------------------------------
  let near = false;
  /** The lab's switch (?reflect=1): the finished photograph at once, nothing over it, its water live. */
  const goPhoto = () => {
    mark('live');
    done = true;
    hold = true;
    canvas.style.visibility = 'hidden';
    title.style.opacity = '0';
    count.style.opacity = '0';
    final.style.opacity = finalReady ? '1' : '0';
    reflect?.enable(true);
    if (final.src) return;
    base.src = url('final');
    final.src = url('final');
    void final
      .decode()
      .catch(() => {})
      .then(() => {
        if (dead) return;
        finalReady = true;
        if (mode === 'live') final.style.opacity = '1';
        startReflect();
      });
  };
  const goLive = () => {
    mode = 'live';
    if (photoOnly) return goPhoto();
    reflect?.enable(true);
    arrived();
    mark('loading');
    count.textContent = countText(1);
    shownCount = 1;
    if (near) void load();
    layout();
  };
  const choose = () => {
    const wantStill = reduce.matches || narrow.matches;
    if (wantStill && mode !== 'still') {
      stop();
      if (near) goStill();
      else mode = 'idle';
    } else if (!wantStill && mode !== 'live') {
      if (mode === 'still' && !photoOnly) {
        // a window widened past 960 px: the first frame under the canvas again
        base.src = url('scene-01');
        canvas.style.visibility = revealed && !freed ? 'visible' : 'hidden';
      }
      goLive();
      reset();
      wake();
    }
  };

  const ro = new ResizeObserver((entries) => {
    const r = entries[entries.length - 1].contentRect;
    boxW = r.width;
    boxH = r.height;
    layout();
  });
  ro.observe(el);
  cleanup.push(() => ro.disconnect());

  const nearIO = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting || near) return;
      near = true;
      if (reduce.matches || narrow.matches) goStill();
      else if (mode === 'live') void load();
    },
    { rootMargin: '100% 0px 100% 0px' },
  );
  nearIO.observe(el);
  cleanup.push(() => nearIO.disconnect());

  const seeIO = new IntersectionObserver(
    ([e]) => {
      const was = visible;
      // a scene whose edge only touches the window's (directly under a full-screen opener) is not on screen
      visible = e.isIntersecting && e.intersectionRatio > 0;
      const h = e.intersectionRatio >= HELD;
      if (h && !held) heldSince = performance.now() / 1000;
      if (!h) heldSince = Infinity;
      held = h;
      if (!visible && was) {
        stop();
        reset();
      } else if (!held && building && !auto) moved();
      wake();
    },
    { threshold: [0, 0.002, HELD] },
  );
  seeIO.observe(el);
  cleanup.push(() => seeIO.disconnect());

  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      stop();
      reset();
    } else {
      lastMove = performance.now() / 1000;
      wake();
    }
  });
  on(window, 'scroll', moved, { passive: true, capture: true });
  on(window, 'wheel', moved, { passive: true });
  on(window, 'touchstart', moved, { passive: true });
  on(window, 'touchmove', moved, { passive: true });
  on(window, 'pointermove', pointer, { passive: true });
  on(canvas, 'webglcontextlost', (e: Event) => {
    if (!freed) e.preventDefault();
    lost = true;
    canvas.style.visibility = 'hidden';
  });
  on(canvas, 'webglcontextrestored', () => {
    if (freed) return;
    // textures are gone: build them again from the blobs still in memory
    gl = null;
    if (!initGL()) return fail();
    lost = false;
    ladderOk.fill(false);
    nextReady = false;
    nextBusy = false;
    void Promise.all([decode(ladderBlobs[texL.length - 1]!), decode(blobs[iA]!), decode(blobs[iB]!)]).then(([m, a, bb2]) => {
      upload(texL[texL.length - 1], m);
      ladderOk[texL.length - 1] = true;
      upload(texA, a);
      upload(texB, bb2);
      for (let j = 0; j < texL.length - 1; j++) void uploadLadder(j);
      prepareNext();
      canvas.style.visibility = 'visible';
      dirty = true;
      wake();
    });
  });
  on(reduce, 'change', choose);
  on(narrow, 'change', choose);
  on(base, 'error', () => {
    // no AVIF: nothing of the scene can be shown from these files; say so once
    console.warn('hold still: the image could not be decoded (AVIF)');
    mark('failed');
  });

  if (reduce.matches || narrow.matches) mode = 'idle';
  else goLive();

  if (log) {
    const report = setInterval(() => {
      if (!times.length) return;
      const s = [...times].sort((x, y) => x - y);
      console.log(`hold still: ${times.length} frames, median ${s[s.length >> 1].toFixed(1)} ms, p99 ${s[Math.floor(s.length * 0.99)].toFixed(1)} ms, worst ${worst.toFixed(1)} ms`);
    }, 2000);
    cleanup.push(() => clearInterval(report));
  }

  return {
    destroy() {
      dead = true;
      stop();
      for (const fn of cleanup) fn();
      reflect?.destroy();
      const ext = gl?.getExtension('WEBGL_lose_context');
      ext?.loseContext();
    },
    glass,
    begin() {
      if (!auto || asked) return;
      asked = true;
      wake();
    },
    finish() {
      if (!auto || done || pin !== null) return;
      finish(performance.now() / 1000);
      // (the frame loop is stopped off screen: what is shown is set here, so the scene comes back as the photograph)
      if (mode === 'live') show(1, 0, N);
      dirty = true;
      wake();
    },
    length: () => paceS,
    ready: () => mode === 'live' && (done || (started && performance.now() / 1000 >= readyAt)),
    done: () => done,
    water: () => reflect?.state() ?? null,
    state() {
      return {
        hold, settling, auto, done, asked, begun: beganAt > 0, played: Math.round(played * 1000) / 1000, pace: Math.round(paceS * 1000) / 1000,
        mode, started, avail, ladderUp: ladderUp(), finalReady, visible, held, building, releasing,
        b: Math.round(b * 1000) / 1000, clock: Math.round(clock * 1000) / 1000, frameA: iA + 1, frameB: iB + 1,
        final: shownFinal, title: shownTitle, count: shownCount, freed, reflect: reflect !== null,
        canvas: `${canvas.width}x${canvas.height}`, mp: Math.round((canvas.width * canvas.height) / 1e4) / 100,
        frames: times.length, worst: Math.round(worst * 10) / 10, running: raf !== 0,
        times: log ? times.map((t) => Math.round(t * 10) / 10).join(',') : '',
      };
    },
  };
}
