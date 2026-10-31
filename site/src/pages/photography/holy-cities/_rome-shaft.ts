// Rome's world: one elevation of Bernini's colonnade in rendered travertine that the room's camera goes down, from
// the overcast sky over the attic to the Tiber's wall (join-table row 6, "continuous": October 7, 2026,
// docs/photography-run/rooms/holy-cities-decisions.md, top section). Mounted by one line in _light.ts.
//
//   import { romeShaft } from './_rome-shaft';      // a LightGround
//
// (OCTOBER 9, 2026, LATER STILL: the far arm is painted once, into a texture at this canvas's pixels, when the head
// first comes near the band and again only when the window, the tier or the layout changes (arm() below, ARM_FS);
// a scroll frame fetches it. It is seen from inside its own circle, on its axis, so its middle is on the window's
// centre line and it leaves by both edges of the window: _rome-shaft-glsl.ts FAR_VIEW_DIST. ?romearm=off: without
// it. __rome.bench(1) then __rome.benchMs(): what this canvas's pass costs the graphics card at this scroll.)
// (OCTOBER 9, 2026: the far arm has left the far view. It rides the page, in this module's page-laid canvas, at a
// place on the page that no scroll changes: _rome-shaft-glsl.ts farArmAt. The fixed canvas below is the sky alone.)
// SINCE OCTOBER 8, 2026 THE FAR VIEW IS A SECOND CANVAS, FIXED TO THE WINDOW. The sky and the far arm of the colonnade
// (what moves at about a hundredth of the page's pace) are drawn in a canvas fixed to the window, inside a box laid
// in the page directly under this module's page-laid canvas and clipped to itself (a clip-path clips a fixed child on
// the compositor); the page-laid canvas is clear wherever its ray reaches the far view, so the two make the picture
// the one canvas made (at thirteen offsets, three pixels of 125 million differ by more than 8/255). Why: a canvas
// laid in the page and put back at the window by script trails the compositor's scroll by a frame or more, and a far
// thing in it stands that whole distance from its place (the far arm: 10 px at the median at 120 Hz in a 1,200 px/s
// scroll, 18 at worst); in a canvas fixed to the window it stands about nothing from it (0.3 px). The far canvas is
// redrawn when its picture changes (the cloud's clock, the eye's slow travel), not with the page, and is let go
// where the far view cannot show. ?far=script gives the one canvas as it was, to compare. What follows describes
// that one canvas and still holds for everything nearer than the far view.
//
// WHAT IT IS
//   One canvas laid in the page (in .scroll, under every section's photographs and the rail's text), the window's
//   size and a tenth above and below, at the screen's own pixels, moved with the page each frame and drawn for the
//   stretch it covers. It paints from the cover out of Jerusalem (its first tips where the cover is the fronds,
//   whose depth is drawn here; a line inside it where it is the cloud: _rome-head.ts) to the waterline
//   (LINES.waterline() of _elevator.ts as the layout has it) and nothing outside them.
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
// HOW THE HEIGHTS ARE LAID OUT (_rome-head.ts headLayout(), since the head was re-composed on October 7, 2026)
//   The top of the near balustrade's rail stands a quarter of a window over Palm Sunday's first photograph (300 px
//   at Jack's window), so the rail and the heads of its balusters stand in the open over the photograph and the
//   whole balustrade beside it. Downward from the rail the order is true size at PX_PER_M (balustrade 2.23 m,
//   entablature 3.15 m, column 12.85 m): at Jack's window the three steps then fall behind 21 April's last row and
//   the "Rome" label stands on the river wall's first courses, a metre lower than they were first laid (the
//   elevation was hung from its steps then). Upward from the rail: the fronds that rise from behind it, the open
//   sky with the far arm at the eye's level, and that sky on up to the page's top, behind the room's opener (Rome
//   is the room's first city since October 9, 2026; with ?cover=fronds or ?cover=cloud, one of the covers that came
//   down out of Jerusalem until then), on the lines _rome-head.ts gives. ?romesky=<windows> moves the whole
//   elevation as before: the sky from the opener's foot to a saint's height over the rail.
//   The page is shorter in a smaller window and longer in a larger one (the photographs scale with it): there the
//   elevation is scaled so that its steps meet the "Rome" label (info().scale; within a twelfth of true size it is
//   held at exactly 1).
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
// THE SAINTS of the near arm are not shown (SAINTS_SHOWN): see there; nor is the block one would stand on. The far
//   arm's are: the same three tracings, baked small into uFar, a few pixels high as they are at that distance.
//
// THE HEAD'S LICENCE, said once. The eye is taken as outside the near arm, looking in across the square (the
//   room's ruling, docs/photography-run/rooms/holy-cities-decisions.md). Of what truly lies beyond the near
//   balustrade only the sky, the far arm, the trees over it and the crowd at its foot are drawn: the near arm's own
//   roof and inner balustrade, the obelisk and the near half of the square are not (the fronds' depth stands where
//   the first two would show while the eye is within five metres of the rail; higher than that, pale air).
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
import { LINES, PX_PER_M, WALL_M, registerShaftGround } from './_elevator';
import { joinMode } from './_join';
import type { LightContext, LightHandle } from './_light';
import { LIGHTS, SAINTS } from './_rome-data';
import { CLOUD_LUM, mountRomeCloud, type RomeCloud } from './_rome-cloud';
import { coverKind, headLayout, restBox, type Head } from './_rome-head';
import { ARM_FS, DETAIL_FS, FAR_FOOT, FAR_FS, LEVELS, MASS_FS, MAX_PHOTOS, QUAD_VS, SAINT_CELLS, STAND_WHOLE, WORLD_FS, farArmBand } from './_rome-shaft-glsl';
import { sunPosition } from './_sun';
import { OBELISK } from './_sun-table';
import { lite } from './_titles';

/** The band the canvas covers: the window and this share of its height above and below. */
const MARGIN = 0.1;
/** At most this many device pixels in the canvas. */
const RENDER_PX = 12.5e6;
const TIER_K = [1, 0.85, 0.7, 0.6, 0.6];
const STILL_T = 40;
/** In the cloud's version the world's sky begins this far (windows) under the line the cover is whole from. */
const SKY_UNDER_CLOUD = 0.35;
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
/** What the rail's inks are told of the head's grounds: the least luminance painted behind the rail's lines where
 *  the fronds stand (theirs here and the drawn ones over them, both held pale there), and under the cloud. */
const FROND_LUM = 0.26;
/** The far view's canvas (the sky; the far arm was in it until October 9, 2026, and now rides the page in the world's
 *  canvas, _rome-shaft-glsl.ts farArmAt, so nothing in this one changes with the eye), fixed to the window. Kept (its store taken, its box shown) while its
 *  stretch of the page is within FAR_KEEP of a window of the window. Painted for the rows of the window the stretch
 *  has and FAR_REACH of a window more each way (the compositor moves the page before script runs again), and again
 *  when its sky's clock is due and when the page has come to rest: FAR_EVERY ms apart at the least. */
const FAR_KEEP = 0.5;
/**
 * Letting a canvas's pixels go. Setting its size to 2x2 is not enough: the buffers of its last presented frames
 * (three or four of them: 130 to 180 MB for the world's canvas, measured October 9, 2026) stay with the browser
 * until the canvas has presented again, and a hidden canvas never does; nor is one frame enough, the old buffers
 * come back to the canvas after it and are only dropped at the frame after that. So: the caller sets 2x2 and
 * clears (one frame), this clears again LET_GO_MS later (a second), and hides the canvas LET_GO_MS after that.
 * `gone` says the canvas is still let go; a canvas that has been taken up again in between is left alone.
 * `place`, for a canvas laid in the page: put it in the window before the second clear (off the window nothing is presented).
 */
const LET_GO_MS = 250;
function letGoCanvas(g: WebGL2RenderingContext, gone: () => boolean, hide: () => void, place?: () => void): void {
  window.setTimeout(() => {
    if (!gone()) return;
    place?.();
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.clear(g.COLOR_BUFFER_BIT);
    window.setTimeout(() => {
      if (gone()) hide();
    }, LET_GO_MS);
  }, LET_GO_MS);
}
const FAR_REACH = 0.25;
const FAR_EVERY = 33;

interface Layout {
  top: number;
  styl: number;
  water: number;
  scale: number;
  /** the stretch where the far view can show: from, to (document px, on whole device pixels) */
  far: [number, number];
  head: Head;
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

/**
 * The far arm's saints: the same three tracings, small (a figure is some thirty device pixels high across the
 * square): r the figure's cover, g its traced shade (0 its light to 1 its deepest fold). Three cells of 144 x 192.
 */
const FAR_W = 144;
const FAR_H = 192;
function bakeFarSaints(): Uint8Array {
  const out = new Uint8Array(FAR_W * 3 * FAR_H * 4);
  const cv = document.createElement('canvas');
  cv.width = FAR_W;
  cv.height = FAR_H;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const X = (x: number) => (x / 0.75 + 0.5) * FAR_W;
  const Y = (y: number) => (1 - (y * 0.94 + 0.03)) * FAR_H;
  const path = (pts: number[]) => {
    for (let i = 0; i < pts.length; i += 2) {
      if (i === 0) g.moveTo(X(pts[i]), Y(pts[i + 1]));
      else g.lineTo(X(pts[i]), Y(pts[i + 1]));
    }
    g.closePath();
  };
  const GREY = [0.8, 0.58, 0.36, 0.16];
  for (let c = 0; c < 3; c++) {
    const saint = SAINTS[c % SAINTS.length];
    g.fillStyle = '#000';
    g.fillRect(0, 0, FAR_W, FAR_H);
    g.fillStyle = '#fff';
    g.beginPath();
    path(saint.outline);
    g.fill();
    const cover = g.getImageData(0, 0, FAR_W, FAR_H).data;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, FAR_W, FAR_H);
    saint.tones.forEach((tone, i) => {
      const v = Math.round(255 * (GREY[i] ?? 0.16));
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      for (const poly of tone.polys) path(poly);
      g.fill('evenodd');
    });
    const tone = g.getImageData(0, 0, FAR_W, FAR_H).data;
    for (let y = 0; y < FAR_H; y++)
      for (let x = 0; x < FAR_W; x++) {
        const i = (y * FAR_W + x) * 4;
        const o = (y * FAR_W * 3 + c * FAR_W + x) * 4;
        out[o] = cover[i];
        out[o + 1] = 255 - tone[i];
        out[o + 3] = 255;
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
  /** ?far=script: the far view drawn in the page-laid canvas and put back at the window by script with the rest, as
   *  it was until October 8, 2026 (to compare). Chosen once as the page loads. */
  const farFixed = query.get('far') !== 'script';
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
  // over the room's other page-laid ground, under every section; and under the drawn fronds' own layer and the
  // cloud's (_rome-fronds.ts, _rome-cloud.ts: divs, wherever they were mounted)
  let ref = scroll.firstElementChild;
  while (ref && ref.tagName === 'CANVAS') ref = ref.nextElementSibling;
  scroll.insertBefore(canvas, ref);
  const cover = coverKind();
  // the cloud out of Jerusalem, where that is the cover: its own canvas over this one, drawn in this module's frame
  const cloud: RomeCloud | null = cover === 'cloud' ? mountRomeCloud(scroll, canvas.nextSibling as Element | null) : null;
  // the far view: a canvas fixed to the window, in a box laid in the page directly under the world's canvas and
  // clipped to itself (a clip-path clips a fixed child, on the compositor). The box is the stretch of the page where
  // the far view can show (size() places it); the compositor carries it past the canvas, and script moves neither.
  const farBox = document.createElement('div');
  farBox.setAttribute('aria-hidden', 'true');
  farBox.dataset.hcRomeFar = '';
  farBox.style.cssText = 'position:absolute;left:0;top:0;z-index:0;pointer-events:none;clip-path:inset(0);visibility:hidden;';
  const farCanvas = document.createElement('canvas');
  farCanvas.style.cssText = 'position:fixed;left:0;top:0;display:block;pointer-events:none;';
  farBox.appendChild(farCanvas);
  const fgl = farFixed ? farCanvas.getContext('webgl2', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' }) : null;
  if (fgl) scroll.insertBefore(farBox, canvas);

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
  let massP: Program | null = null;
  let armP: Program | null = null;
  let ready = false;
  let dead = false;
  // (?romearm=off: the room without the far arm, to measure what it costs)
  if (query.get('romearm') !== 'off')
    program(gl, QUAD_VS, ARM_FS, (a) => {
      if (dead) return;
      armP = a;
      lastKey = '';
      request();
    });
  program(gl, QUAD_VS, MASS_FS, (m) => {
    if (dead) return;
    massP = m;
    lastKey = '';
    request();
  });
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
  // the far arm's saints: small, baked now, for this canvas (a blade's edge over the far view) and for the far view's own
  let farSaints: Uint8Array | null = null;
  try {
    farSaints = bakeFarSaints();
  } catch (err) {
    console.error('holy cities: the far saints were not baked', err);
  }
  const farTexture = (g: WebGL2RenderingContext): WebGLTexture => {
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (farSaints) {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, FAR_W * 3, FAR_H, 0, g.RGBA, g.UNSIGNED_BYTE, farSaints);
      g.generateMipmap(g.TEXTURE_2D);
    } else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
    return tex;
  };
  const farTex = farTexture(gl);
  // the far view's own pass, on its own canvas: until it is ready (and if it never is) the world's canvas draws
  // the far view itself, as with ?far=script
  let farP: Program | null = null;
  let farVao: WebGLVertexArrayObject | null = null;
  let farOwnTex: WebGLTexture | null = null;
  if (fgl) {
    fgl.bindBuffer(fgl.ARRAY_BUFFER, fgl.createBuffer()!);
    fgl.bufferData(fgl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), fgl.STATIC_DRAW);
    farVao = fgl.createVertexArray()!;
    fgl.bindVertexArray(farVao);
    fgl.enableVertexAttribArray(0);
    fgl.vertexAttribPointer(0, 2, fgl.FLOAT, false, 0, 0);
    fgl.bindVertexArray(null);
    farOwnTex = farTexture(fgl);
    program(fgl, QUAD_VS, FAR_FS, (p) => {
      if (!p || dead) return;
      // (as the world's: the pipeline built now, on one pixel)
      fgl.viewport(0, 0, 1, 1);
      fgl.useProgram(p.p);
      fgl.bindVertexArray(farVao);
      fgl.drawArrays(fgl.TRIANGLE_STRIP, 0, 4);
      fgl.bindVertexArray(null);
      fgl.flush();
      farP = p;
      lastKey = '';
      request();
    });
  }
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
  const box = restBox;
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
  let lay: Layout = { top: 0, styl: 0, water: 0, scale: 1, far: [0, 0], head: headLayout(ctx.room, skyQ, lite()), quiet: [0, 0, 0, 0], still: [0, 0, 0, 0], light: [0, 0, 0, 0] };
  function layout(): Layout {
    const vh = window.innerHeight;
    // the head's lines, the elevation's scale and the stylobate: _rome-head.ts (the fronds and the cloud stand on the same)
    const head = headLayout(ctx.room, skyQ, lite());
    const romeFoot = photoSpan('rome-street')[1] || docBottom(ctx.section('rome-street'));
    // (the join into Florence, _join.ts: Rome ends on the head of Florence's track, on a device pixel, in a built lip)
    const flo = LINES.florenceTop();
    const lipped = joinMode() !== 'off' && flo > romeFoot;
    const water = lipped ? Math.floor(flo * (window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1) : romeFoot + 0.3 * vh;
    const [firstTop] = photoSpan('palm-sunday');
    const dome = ctx.section('st-peters-dome');
    const april = ctx.section('april-21');
    const street = ctx.section('rome-street');
    const palm = ctx.section('palm-sunday');
    const palmTop = docTop(palm);
    const first = Number.isFinite(firstTop) ? firstTop : palmTop;
    // the first row this canvas paints: the page's top (the open head, the default: the opener photograph stands on
    // this sky); with a cover, its first tips where it is the fronds (their depth is drawn here) and, under the
    // cloud, a line well inside it, where the sky begins
    const top = cover === 'open' ? 0 : cover === 'fronds' ? head.fringe : head.c0 + SKY_UNDER_CLOUD * vh;
    const dpr = window.devicePixelRatio || 1;
    const onPixel = (y: number) => Math.round(y * dpr) / dpr;
    return {
      top,
      styl: head.styl,
      water,
      scale: head.scale,
      // The far view can show from where the cover's air ends (the fronds' is whole to past the head's cd; under
      // the cloud, from this canvas's first row, behind the deck) to where the stand's air is whole (STAND_WHOLE
      // under the head's dense line). Above and below, the fronds' depth hides it.
      far: [onPixel(cover === 'fronds' ? head.cd : top), onPixel(head.dense + STAND_WHOLE * head.scale)],
      head,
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
  /** the far view's canvas: its own pixels while it is kept (38 MB a buffer at 2x) */
  let fw = 2;
  let fh = 2;
  let farOn = false;
  /** what it was last painted for: the layout (farKey), the scroll, the clock, the instant, and the rows of the window it holds (css px) */
  let farKey = '';
  let farSy = NaN;
  let farClock = NaN;
  let farAt = 0;
  let farRows: [number, number] = [0, 0];
  let farMs = 0;
  let farDraws = 0;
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
    if (fgl) {
      farBox.style.left = `${-r.left}px`;
      farBox.style.top = `${lay.far[0] - scrollDoc.top}px`;
      farBox.style.width = `${W}px`;
      farBox.style.height = `${Math.max(0, lay.far[1] - lay.far[0])}px`;
      farCanvas.style.width = `${W}px`;
      farCanvas.style.height = `${vh}px`;
      fw = Math.max(2, Math.round(W * px));
      fh = Math.max(2, Math.round(vh * px));
      farKey = '';
    }
    cloud?.layout(lay.head, W, scrollDoc.top, r.left);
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

  // ---- the fronds' depth, kept: a ring of the page's rows at the canvas's own pixels (MASS_FS). A row is shaded
  // once, when it comes into the band; the ring is begun again when the page, the window or the tier changes.
  let massTex: WebGLTexture | null = null;
  let massFb: WebGLFramebuffer | null = null;
  let massH = 0;            // the ring's height, device px (0: none)
  let massW = 0;
  let massKey = '';
  let massFrom = 0;         // the rows of the page it holds now: from, to (device px)
  let massTo = 0;
  let massRows = 0;         // (rows shaded in the last frame, for info())
  const freeMass = () => {
    if (massTex) gl.deleteTexture(massTex);
    if (massFb) gl.deleteFramebuffer(massFb);
    massTex = null;
    massFb = null;
    massH = massW = 0;
    massKey = '';
  };
  /** The lowest row of the page where the world's pass reads the fronds' depth (document px): where a ray still
   *  clears the cornice at the colonnade's front (the shader's yAtFront). That is the cornice's own line on the page
   *  but for the lens over the front's set-back, a sixth of a metre in the tallest window. (Until October 8, 2026 the
   *  ring was kept two windows under the rail, a pass a frame for rows nothing read.) */
  const massFoot = () => lay.styl - (LEVELS.cornice - 0.25) * PX_PER_M * lay.scale;
  /** Whether a stretch of the page (document px) has any of the fronds' depth in it. */
  const hasMass = (a: number, b: number): boolean => {
    const h = lay.head;
    return (b > h.tips - 10 && a < massFoot()) || (cover === 'fronds' && b > h.fringe && a < h.c1 + 8);
  };
  /** Bring the ring up to the band that begins at `bandTop`: shade the rows it does not yet hold. */
  function mass(bandTop: number): boolean {
    if (!massP || !hasMass(bandTop, bandTop + BH)) { massRows = 0; return false; }
    const h = lay.head;
    const key = `${cw}|${ch}|${px}|${W}|${railRight}|${cover}|${h.scale}|${h.fringe}|${h.c0}|${h.cd}|${h.c1}|${h.rail}|${h.dense}|${h.tips}`;
    if (!massTex || massW !== cw || massH !== ch) {
      freeMass();
      massTex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, massTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      massFb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, massFb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, massTex, 0);
      massW = cw;
      massH = ch;
      massKey = '';
    }
    const b0 = Math.round(bandTop * px);
    const b1 = Math.max(b0, Math.min(b0 + ch, Math.ceil(massFoot() * px)));
    if (key !== massKey || b0 >= massTo || b1 <= massFrom) {
      massKey = key;
      massFrom = massTo = b0;
    }
    const todo: [number, number][] = [];
    if (b0 < massFrom) todo.push([b0, massFrom]);
    if (b1 > massTo) todo.push([massTo, b1]);
    massRows = 0;
    if (todo.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, massFb);
      gl.disable(gl.BLEND);
      gl.useProgram(massP.p);
      gl.bindVertexArray(vao);
      gl.uniform4f(massP.u.uGeo, W, px, lay.scale, railRight);
      gl.uniform4f(massP.u.uCov, h.fringe, h.c0, h.cd, h.c1);
      gl.uniform4f(massP.u.uHead, cover === 'fronds' ? 1 : 0, h.rail, h.dense, h.tips);
      const rect = (r: number, k: number, n: number) => {
        gl.viewport(0, k, cw, n);
        gl.uniform2f(massP!.u.uRow, r, k);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      for (const [r0, r1] of todo) {
        const k0 = ((r0 % massH) + massH) % massH;
        const n = r1 - r0;
        const first = Math.min(n, massH - k0);
        rect(r0, k0, first);
        if (n > first) rect(r0 + first, 0, n - first);
        massRows += n;
      }
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    massFrom = b0;
    massTo = b1;
    return true;
  }

  // ---- the far arm, painted once (ARM_FS): the rows of the page it stands in, at the canvas's own pixels. Painted
  // when the band first comes within a window of it, and again only when the window, the tier or the layout changes;
  // let go when the band is two windows from it. A scroll frame fetches it and does none of its column maths.
  let armTex: WebGLTexture | null = null;
  let armKey = '';
  let armRow0 = 0;          // the page's row its row 0 holds, device px
  let armRows = 0;          // (0: none)
  let armMs = -1;
  const freeArm = () => {
    if (armTex) gl.deleteTexture(armTex);
    armTex = null;
    armKey = '';
    armRows = 0;
  };
  function arm(bandTop: number): boolean {
    if (!armP) return false;
    const h = lay.head;
    const vh = window.innerHeight;
    const foot = h.tips + (h.dense - h.tips) * FAR_FOOT;
    const [a, b] = farArmBand(W, foot);
    if (bandTop + BH < a - vh || bandTop > b + vh) {
      if (bandTop + BH < a - 2 * vh || bandTop > b + 2 * vh) freeArm();
      return false;
    }
    const r0 = Math.floor(a * px);
    const rows = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, Math.ceil(b * px) - r0);
    const key = `${cw}|${px}|${W}|${r0}|${rows}|${foot}|${lay.light.join(',')}|${lightPin}`;
    if (key === armKey && armTex) return true;
    const t0 = performance.now();
    freeArm();
    armTex = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, armTex);
    // (sRGB-coded: the crowd's darks and the haze's pale steps both keep their levels in eight bits)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, cw, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, armTex, 0);
    gl.viewport(0, 0, cw, rows);
    gl.disable(gl.BLEND);
    gl.useProgram(armP.p);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, farTex);
    gl.uniform1i(armP.u.uFar, 2);
    gl.uniform4f(armP.u.uGeo, W, px, foot, r0);
    gl.uniform2f(armP.u.uRes, W, vh);
    gl.uniform4f(armP.u.uLightY, ...lay.light);
    gl.uniform3fv(armP.u.uSun, suns);
    gl.uniform4f(armP.u.uDbg, lightPin, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    armKey = key;
    armRow0 = r0;
    armRows = rows;
    armMs = performance.now() - t0;
    return true;
  }

  // ---- the far view's canvas
  const farIdle = () => {
    if (!farOn) return;
    farOn = false;
    // (let go as the world's canvas is, in frame(): presented at 2x2 before its box is hidden)
    farCanvas.width = farCanvas.height = 2;
    if (fgl) {
      fgl.bindFramebuffer(fgl.FRAMEBUFFER, null);
      fgl.disable(fgl.SCISSOR_TEST);
      fgl.clear(fgl.COLOR_BUFFER_BIT);
    }
    if (fgl) letGoCanvas(fgl, () => !farOn, () => {
      farBox.style.visibility = 'hidden';
    });
    else farBox.style.visibility = 'hidden';
    farKey = '';
  };
  /**
   * Keep the far view's canvas for this frame and paint it if it is due (FAR_KEEP and what follows it). Returns
   * whether the canvas holds the far view, so that the world's leaves it clear. `runs`: its sky's clock is running;
   * `rested`: the page has not moved since the last frame.
   */
  function farFrame(now: number, sy: number, vh: number, t: number, runs: boolean, rested: boolean): boolean {
    const [a, b] = lay.far;
    if (!fgl || !farP || b <= a || sy + vh < a - FAR_KEEP * vh || sy > b + FAR_KEEP * vh) {
      farIdle();
      return false;
    }
    if (!farOn) {
      farOn = true;
      farBox.style.visibility = '';
    }
    if (farCanvas.width !== fw || farCanvas.height !== fh) {
      farCanvas.width = fw;
      farCanvas.height = fh;
      farKey = '';
    }
    const reach = FAR_REACH * vh;
    const need0 = Math.max(0, a - sy - reach);
    const need1 = Math.min(vh, b - sy + reach);
    if (need1 <= need0) return true; // (kept, and none of its stretch near the window yet)
    const key = `${fw}|${fh}|${W}|${vh}|${px}|${a}|${b}|${lay.styl}|${lay.scale}|${railRight}|${lay.light}|${lay.still}`;
    let due = key !== farKey || farRows[0] > need0 || farRows[1] < need1;
    if (!due && now - farAt >= FAR_EVERY) due = (runs && t !== farClock) || (rested && sy !== farSy);
    if (due) {
      const started = performance.now();
      const row0 = Math.floor(Math.max(0, a - sy - 2 * reach) * px);
      const row1 = Math.min(fh, Math.ceil(Math.min(vh, b - sy + 2 * reach) * px));
      fgl.viewport(0, 0, fw, fh);
      fgl.enable(fgl.SCISSOR_TEST);
      fgl.scissor(0, fh - row1, fw, row1 - row0);
      fgl.disable(fgl.BLEND);
      fgl.useProgram(farP.p);
      fgl.bindVertexArray(farVao);
      fgl.activeTexture(fgl.TEXTURE0);
      fgl.bindTexture(fgl.TEXTURE_2D, farOwnTex);
      fgl.uniform1i(farP.u.uFar, 0);
      fgl.uniform2f(farP.u.uRes, W, vh);
      // (the world's dither is still in its own canvas: the same grain here, row for row, with the page at rest)
      fgl.uniform4f(farP.u.uView, sy, vh, ch - fh + Math.round(Math.round((sy - MARGIN * vh) * px) - sy * px), t);
      fgl.uniform4f(farP.u.uLay, lay.top, lay.styl, lay.water, lay.scale);
      fgl.uniform4f(farP.u.uCol, colX, px, QUIET, railRight);
      fgl.uniform4f(farP.u.uStill, ...lay.still);
      fgl.uniform4f(farP.u.uLightY, ...lay.light);
      fgl.uniform3fv(farP.u.uSun, suns);
      fgl.uniform4f(farP.u.uDbg, lightPin, 0, 0, 0);
      fgl.drawArrays(fgl.TRIANGLE_STRIP, 0, 4);
      fgl.bindVertexArray(null);
      farKey = key;
      farSy = sy;
      farClock = t;
      farAt = now;
      farRows = [row0 / px, row1 / px];
      farMs = performance.now() - started;
      farDraws++;
    }
    // (painted for another place of the page: one more frame, so that it rests exactly where the page does)
    if (sy !== farSy) request();
    return true;
  }

  // ---- the loop
  const t0 = performance.now();
  const clock = () => (pinT !== null ? pinT : (performance.now() - t0) / 1000);
  const still = () => forceStill || rmQuery.matches || gov.tier >= 4 || lite();
  const suns = [sunDir(LIGHTS.morning), sunDir(LIGHTS.noon), sunDir(LIGHTS.evening)].flat();
  let raf = 0;
  let visible = false;
  let moving = false;
  let cloudMoving = false;
  let lastDraw = 0;
  let lastKey = '';
  let lastSy = NaN;
  let drawn: Record<string, unknown> = {};
  let benchN = 0;
  let benchMs = -1;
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
    const rested = sy === lastSy;
    lastSy = sy;
    // the cloud first: its head stands over Jerusalem's stone, above where this canvas begins
    const cloudStill = still();
    cloud?.frame(sy, vh, cloudStill ? STILL_T : clock(), cloudStill, gov.tier);
    cloudMoving = !!cloud && !cloudStill && pinT === null && !document.hidden && cloud.onScreen(sy, vh);
    if (cloudMoving) request();
    // the band's top on a whole device pixel, so the canvas is never resampled
    const bandTop = Math.round((sy - MARGIN * vh) * px) / px;
    visible = !document.hidden && bandTop + BH > lay.top && bandTop < lay.water && lay.water > lay.top;
    if (!visible) {
      // (let go: see letGoCanvas())
      if (canvas.width > 2) {
        canvas.width = canvas.height = 2;
        // (it rides the page, and a canvas that has left the window presents nothing: the clear 2x2 one is put
        // under the window for its two frames. Nothing of it can be seen)
        const under = () => {
          canvas.style.transform = `translate3d(0,${Math.round(window.scrollY - scrollDoc.top)}px,0)`;
        };
        under();
        gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        letGoCanvas(gl!, () => canvas.width <= 2, () => {
          canvas.style.visibility = 'hidden';
        }, under);
      }
      freeMass(); freeArm();
      farIdle();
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
    // the far view on its own canvas, where it has one: this canvas is then clear of it between lay.far's lines
    const farHeld = farFrame(now, sy, vh, t, moving, rested);
    const key = `${sy}|${vh}|${W}|${px}|${lay.styl}|${lay.top}|${lay.water}|${saintsReady}|${settledCount}|${massP ? 1 : 0}|${armP ? 1 : 0}|${farHeld ? 1 : 0}`;
    // (with the far view's own pass on the page the sky is that canvas's everywhere it is seen: nothing in this one
    // moves faster than the light on the stone)
    const every = hasSky && !farP ? 30 : 110;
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

    // the fronds' depth for the rows that have come into the band
    const ring = mass(bandTop);
    const armed = arm(bandTop);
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
    gl!.activeTexture(gl!.TEXTURE2);
    gl!.bindTexture(gl!.TEXTURE_2D, farTex);
    gl!.uniform1i(worldP.u.uFar, 2);
    gl!.activeTexture(gl!.TEXTURE3);
    gl!.bindTexture(gl!.TEXTURE_2D, ring ? massTex : null);
    gl!.uniform1i(worldP.u.uMass, 3);
    gl!.uniform3i(worldP.u.uRing, Math.round(bandTop * px), canvas.height, ring ? massH : 0);
    gl!.activeTexture(gl!.TEXTURE4);
    gl!.bindTexture(gl!.TEXTURE_2D, armed ? armTex : null);
    gl!.uniform1i(worldP.u.uArmTex, 4);
    gl!.uniform2i(worldP.u.uArm, armRow0, armed ? armRows : 0);
    gl!.uniform4f(worldP.u.uCov, lay.head.fringe, lay.head.c0, lay.head.cd, lay.head.c1);
    gl!.uniform4f(worldP.u.uHead, cover === 'fronds' ? 1 : 0, lay.head.rail, lay.head.dense, lay.head.tips);
    gl!.uniform2f(worldP.u.uRes, W, BH);
    gl!.uniform4f(worldP.u.uView, sy, vh, bandTop, t);
    gl!.uniform4f(worldP.u.uLay, lay.top, lay.styl, lay.water, lay.scale);
    gl!.uniform4f(worldP.u.uCol, colX, px, QUIET, railRight);
    gl!.uniform4f(worldP.u.uQuiet, ...lay.quiet);
    gl!.uniform1f(worldP.u.uLip, joinMode() === 'haze' ? 1 : joinMode() === 'mist' ? 2 : 0);
    gl!.uniform4f(worldP.u.uStill, ...lay.still);
    gl!.uniform4f(worldP.u.uLightY, ...lay.light);
    gl!.uniform3fv(worldP.u.uSun, suns);
    gl!.uniform4fv(worldP.u.uP, uP);
    gl!.uniform1i(worldP.u.uNP, np);
    gl!.uniform4f(worldP.u.uDbg, lightPin, saintsOn && saintsReady ? 1 : 0, 0, 0);
    gl!.uniform3f(worldP.u.uFarY, farHeld ? lay.far[0] : 0, farHeld ? lay.far[1] : 0, farP ? 1 : 0);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    if (benchN > 0) {
      // (__rome.bench: this frame's world pass again benchN times, the graphics card made to finish before and
      // after: what one scroll frame of this canvas costs it here)
      const one = new Uint8Array(4);
      gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, one);
      const b0 = performance.now();
      for (let i = 0; i < benchN; i++) gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
      gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, one);
      benchMs = (performance.now() - b0) / benchN;
      benchN = 0;
    }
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
      // the head, over the rail: the fronds (the cover's, and the stand's from its highest tips to the rail: under
      // the rail's lines they are drawn pale, none of their pixels under 0.25); the cloud; the sky between
      if (docY < lay.head.rail && !saintsOn) {
        // (from a little inside the cover's foot down, the frame's left wing stands behind the rail's lines, pale as
        // every frond there is: _rome-fronds.ts. Before the frame the sky was said from c1 to the tips: 0.72.)
        // (the open head: the sky from the page's top to the opening's, behind the rail's lines beside the opener)
        if (cover === 'open') return docY < lay.head.c1 ? 0.72 : FROND_LUM;
        if (docY < lay.head.c1 - 0.45 * lay.head.vh) return cover === 'fronds' ? FROND_LUM : CLOUD_LUM;
        return FROND_LUM;
      }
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
    bench: (n = 20) => {
      benchN = n;
      benchMs = -1;
      lastKey = '';
      request();
    },
    benchMs: () => benchMs,
    info: () => ({ canvas: [canvas.width, canvas.height], megapixels: (cw * ch) / 1e6, arm: { rows: armRows, row0: armRow0, ms: armMs }, px, mountMs, readyMs, tier: gov.tier, still: still(), visible, moving, scale: lay.scale, layout: lay, cover, column: colX, saints: saintsReady, cloud: cloud?.info(), massRows, ...drawn, far: fgl ? { canvas: [farCanvas.width, farCanvas.height], ready: !!farP, kept: farOn, rows: farRows, at: farSy, ms: farMs, draws: farDraws } : null }),
    bake,
  };

  return {
    relayout,
    onScreen: () => (visible && moving) || cloudMoving,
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
      cloud?.destroy();
      freeMass(); freeArm();
      gl!.deleteTexture(farTex);
      gl!.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      fgl?.getExtension('WEBGL_lose_context')?.loseContext();
      farBox.remove();
    },
  };
}
