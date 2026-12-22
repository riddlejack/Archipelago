// The page's one renderer, the frame's pipeline, and the void.
//
// Renderer: three's WebGPURenderer on its WebGPU backend, or on its WebGL2 backend when the browser has no
// WebGPU adapter or the address says ?webgl. It is made once and kept between islands (types.ts, MOUNTING).
//
// Depth: reversed-z in a 32-bit float buffer. On WebGPU that is always there; on WebGL2 it needs
// EXT_clip_control, which the engine looks for on the context it creates itself before three is told what to
// do, so three never has to warn and fall back. Without it: a logarithmic buffer when far / near is beyond
// what 24 bits hold, else the ordinary one.
//
// Frame: the scene is drawn into a half-float target with 4x MSAA (pass()), resolved, tone mapped (ACES
// filmic, or for an island that asks the Khronos neutral curve) and converted to sRGB in one output pass, and
// dithered there by half a code value either way so the void's slow gradient does not band in 8 bits.
//
// The antialias (Frame.antialias; an island's `def.antialias`, the governor's antialias step where it asks for one,
// ?aa= over both): 'msaa', four samples a pixel (WebGPU has no two); 'smaa' or 'fxaa', one sample a pixel and
// the edges smoothed on the output after the tone curve (three's SMAANode: three passes, edges found on luma,
// blended along them; FXAANode: one); 'none'. Without MSAA there is no alpha to coverage, so the frame takes
// over every material that asks for it (`alphaToCoverage`) while it has one sample: the material's alpha is cut
// against a threshold that stands for its coverage (COVERAGE below), and given back unchanged when MSAA returns.
// The frame can change its antialias while it runs (Frame.setAntialias): a new scene pass, and so every pipeline
// made again for one sample (made unseen first, Frame.compile, so the switch shows no frame without them).
//
// The depth read (Frame.readDepth): what is drawn under one pixel, as a world point. It is taken from the frame
// on the screen, whose depth stays in the scene pass's depth texture until the next frame: at once, a 1x1 float
// target is drawn by a quad that samples that texture at the pixel (the resolved one on WebGL2, sample 0 of the
// multisampled one on WebGPU), and read back without a stall (readRenderTargetPixelsAsync: resolved when the
// GPU has finished). Each frame keeps the camera it was drawn with (two matrix copies), so the depth goes to
// view z by the scheme in force (reversed-z, the ordinary one, logarithmic) and along that frame's ray to the
// world point; the far value (the void, the sky dome, which writes no depth) is no point. One read at a time; a
// newer request replaces one waiting. A request in an animation frame not yet drawn (inside the frame loop
// before the picture, or a frame the loop skipped) waits for the next drawn frame. Nothing else is drawn or read
// while nobody asks (the camera asks once at a wheel's or a pinch's start, camera.ts), but for one read at the
// first frame, which makes its pipeline.
//
// The lens (Frame.setLens): a photograph's radial distortion drawn over the frame, for the last part of a cut's
// flight (camera.ts, the flight; types.ts, DESCENT, THE CUT, `photo.k1`). His camera maps a ray of tangent (x, y)
// about its principal point to the photograph at f (x, y)(1 + k1 r^2), r^2 = x^2 + y^2; the camera draws the pinhole
// picture of a window (`drawn`, tangents) and the output pass shows the window `shown` (tangents of the photograph,
// distortion included): each pixel's (xd, yd) is taken back to its ray by solving r (1 + k1 r^2) = rd (three Newton
// steps from rd / (1 + k1 rd^2), under 1e-6 of a tangent for k1 r^2 up to 0.3) and the scene pass is sampled
// there. It is a second output pipeline beside the plain one, sharing its scene pass, used only on the frames the
// camera asks for it: with the lens off the frame is drawn exactly as before (the same pipeline, nothing added).
// It is made when the engine first asks for it (Frame.prepareLens, at mount for a cut with a k1) so that the
// frame's compile makes its pipelines unseen with the rest.
//
// The render scale (Frame.setScale; the governor's tiers 1 to 4, engine.ts): the canvas stays at device pixels and
// only the scene pass is drawn smaller (three's PassNode.setResolutionScale), so a step makes no new canvas, swap
// chain or pipeline; the pass's targets of each tier's size are made ahead of the step and swapped in by it, so the
// step makes nothing either (targets.ts). The output pass draws every canvas pixel from the
// smaller picture with a sharp upscale (UPSCALE below: Catmull-Rom, clamped to the four texels around the pixel so
// it cannot ring, then a small contrast-adaptive sharpen), in the output pipeline the frame always has: at scale 1
// a uniform skips it and the pixel is read as before. ?upscale=bilinear (lab): the plain bilinear read at every
// scale; ?scaler=canvas (engine.ts): the old step, the canvas itself made smaller and stretched by the browser.
// Over 1 (the governor's boosts, October 28: a screen drawn at under 2 pixels per CSS px given more) the picture is
// drawn larger and brought down by a box of four bilinear reads (sceneColour).
// What sizes itself by the picture drawn rather than by the canvas reads sceneSize() (the mirror's target).
//
// The two curves. ACES filmic is the default: a film's shoulder, which also bleaches bright colour toward
// white. That is wrong for one thing the islands need: ground whose colour is the subject. His sunlit sand at
// the Twelve Apostles is 245,209,178 on the screen; under ACES no real sand's albedo comes out there (it would
// take a scene colour of 1.66, 0.59, 0.30, a terracotta), and a sand-coloured albedo comes out 204,191,172, a
// grey beige. The neutral curve (Khronos PBR Neutral) leaves hue and saturation alone until 0.76 and only then
// rolls off, so an albedo read from the photograph comes out as the photograph. An island chooses with
// `def.light.tone`.
//
// The void: a dark slate radial gradient, rgb 30,34,40 at the window's centre to 9,11,14 in its corners as
// shown, whatever the exposure (an island may give its own two colours, and change them frame by frame). It is
// the scene's background (so an island's additive sky adds onto it), which puts it before tone mapping; the
// three colours it is drawn with are found by inverting the tone curve here.
import {
  ACESFilmicToneMapping,
  FloatType,
  Matrix4,
  NearestFilter,
  NeutralToneMapping,
  NoBlending,
  NodeMaterial,
  PCFShadowMap,
  QuadMesh,
  RGBAFormat,
  RenderPipeline,
  RenderTarget,
  SRGBColorSpace,
  Vector2,
  Vector3,
  Vector4,
  WebGLCoordinateSystem,
  WebGPURenderer,
  type Camera,
  type Scene,
} from 'three/webgpu';
import { Fn, If, asin, diffuseColor, float, floor, fwidth, interleavedGradientNoise, max, min, mix, pass, renderOutput, screenCoordinate, screenUV, sin, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import type { DepthScheme, TslNode } from './types';
import { passTargets, type Targets } from './targets';
import { WARM_PIPES } from './warm-pipelines';

export type Backend = 'webgpu' | 'webgl2';
export type Depth = Exclude<DepthScheme, 'auto'>;
export type Antialias = 'msaa' | 'smaa' | 'fxaa' | 'none';
export const ANTIALIASES: readonly Antialias[] = ['msaa', 'smaa', 'fxaa', 'none'];
/** How a material's alpha stands for coverage with one sample a pixel (COVERAGE, below). */
export type Coverage = 'half' | 'dither' | 'hash';

export interface SharedRenderer {
  renderer: WebGPURenderer;
  canvas: HTMLCanvasElement;
  backend: Backend;
  depth: Depth;
}

let shared: SharedRenderer | null = null;
let made = 0;

/** How many renderers this page has made. */
export const contextsMade = (): number => made;

/** The adapter's texture and sampler limits per shader stage, when WebGPU gives one (null: no adapter). */
let adapterLimits: { textures: number; samplers: number } | null = null;

async function hasWebGPU(): Promise<boolean> {
  type Adapter = { limits?: { maxSampledTexturesPerShaderStage?: number; maxSamplersPerShaderStage?: number } };
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: (o?: object) => Promise<Adapter | null> } }).gpu;
  if (!gpu) return false;
  try {
    const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return false;
    adapterLimits = { textures: adapter.limits?.maxSampledTexturesPerShaderStage ?? 16, samplers: adapter.limits?.maxSamplersPerShaderStage ?? 16 };
    return true;
  } catch {
    return false;
  }
}

/** Sampled textures and samplers a shader stage may use: WebGPU's default is 16 of each, which the islands' ground
 *  stages reach (Australia's at 15 with one sand set, Abisko's grown cut at 16: CORE-REQUESTS, October 8 and 9), so
 *  the device asks for what the adapter offers, up to TEXTURES_WANTED. Measured on this Mac (Metal): 32 textures, but
 *  samplers stay at 16, the adapter's most, and three r186 binds one sampler to every filterable texture
 *  (WGSLNodeBuilder: `<name>_sampler`). So a stage still holds at most 16 filtered textures; past that a texture must
 *  be read without a sampler (`textureLoad`: an unfilterable or `.sampler = false` texture node) or several packed
 *  into one array texture. WebGL2 stays at the context's own units (16 on this Mac). */
const TEXTURES_WANTED = 32;

/**
 * A repair for three r186's WebGL2 backend under reversed depth. A pass's depth texture is then a 32-bit float
 * one (PassNode.setup), but the multisampled renderbuffer it is resolved from is made 24-bit: the test meant to
 * make it float compares three's FloatType with gl.FLOAT (webgl-fallback/utils/WebGLTextureUtils.js,
 * setupRenderBufferStorage), which never match. The resolve is then refused on every frame ("glBlitFramebuffer:
 * Depth/stencil buffer format combination not allowed for blit"), the scene's depth never reaches its texture,
 * and the depth the frame is drawn with is 24-bit fixed point, which is not what reversed-z is for.
 * So on the context the engine creates, a multisampled 24-bit depth buffer is made a 32-bit float one. The WebGPU
 * backend needs nothing. An island's own multisampled target must give its depth texture FloatType, as three's do.
 */
function floatMultisampledDepth(gl: WebGL2RenderingContext): void {
  const make = gl.renderbufferStorageMultisample.bind(gl);
  gl.renderbufferStorageMultisample = (target, samples, format, width, height) =>
    make(target, samples, format === gl.DEPTH_COMPONENT24 ? gl.DEPTH_COMPONENT32F : format, width, height);
}

/**
 * The page's renderer, made on first use. `depth` 'auto' takes reversed-z where it can be had; `farOverNear`
 * decides between the logarithmic and the ordinary buffer where it cannot.
 */
export async function acquireRenderer(want: { webgl: boolean; depth: DepthScheme; farOverNear: number }): Promise<SharedRenderer> {
  const backend: Backend = !want.webgl && (await hasWebGPU()) ? 'webgpu' : 'webgl2';
  if (shared && shared.backend === backend && (want.depth === 'auto' || want.depth === shared.depth)) return shared;
  if (shared) await releaseRenderer();

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none';
  let depth: Depth;
  let context: WebGL2RenderingContext | undefined;
  if (backend === 'webgpu') {
    depth = want.depth === 'auto' ? 'reversed' : want.depth;
  } else {
    // the same attributes three would ask for: the canvas itself is neither multisampled nor read back
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, depth: true, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('island: this browser gives neither a WebGPU adapter nor a WebGL2 context');
    context = gl;
    const clip = gl.getExtension('EXT_clip_control') !== null;
    if (want.depth === 'auto' || (want.depth === 'reversed' && !clip)) depth = clip ? 'reversed' : want.farOverNear > 2e4 ? 'logarithmic' : 'standard';
    else depth = want.depth;
    if (depth === 'reversed') floatMultisampledDepth(gl);
  }
  const renderer = new WebGPURenderer({
    canvas,
    context,
    forceWebGL: backend === 'webgl2',
    antialias: false,
    alpha: true,
    powerPreference: 'high-performance',
    reversedDepthBuffer: depth === 'reversed',
    logarithmicDepthBuffer: depth === 'logarithmic',
    requiredLimits:
      backend === 'webgpu' && adapterLimits
        ? {
            maxSampledTexturesPerShaderStage: Math.min(TEXTURES_WANTED, Math.max(16, adapterLimits.textures)),
            maxSamplersPerShaderStage: Math.min(TEXTURES_WANTED, Math.max(16, adapterLimits.samplers)),
          }
        : undefined,
  } as ConstructorParameters<typeof WebGPURenderer>[0]);
  await renderer.init();
  sendOnChangeOnly(renderer);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  made++;
  shared = { renderer, canvas, backend, depth };
  return shared;
}

/**
 * A buffer is sent to the GPU when its data has changed (its version moved: `needsUpdate`), and only then. three
 * (r186) also sends every buffer marked DynamicDrawUsage whole each time it is drawn, changed or not, and again in
 * each pass that draws it, its update ranges spent on the first: the audit (October 10) found Sand to sea's maquis
 * sending 13 MB a frame standing still (two 6 MB instance buffers written whole), Wyoming's sage and trees 3.7 MB,
 * Australia's heath 0.3 MB. Every island that marks a buffer dynamic also sets `needsUpdate` when it writes it, so
 * what is drawn is the same. ?dynamic=three keeps three's rule (lab).
 */
function sendOnChangeOnly(renderer: WebGPURenderer): void {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('dynamic') === 'three') return;
  type Versioned = { version: number };
  type Attrs = {
    update: (attribute: unknown, type: number) => void;
    get: (attribute: unknown) => { version?: number };
    _getBufferAttribute: (attribute: unknown) => Versioned;
    backend: { updateAttribute: (attribute: unknown) => void };
  };
  const attrs = (renderer as unknown as { _attributes?: Attrs })._attributes;
  if (!attrs || typeof attrs.update !== 'function' || typeof attrs._getBufferAttribute !== 'function') return;
  const made = attrs.update.bind(attrs);
  attrs.update = (attribute: unknown, type: number): void => {
    const data = attrs.get(attribute);
    // the first sight (the buffer made) is three's own
    if (data.version === undefined) return made(attribute, type);
    const b = attrs._getBufferAttribute(attribute);
    if (data.version < b.version) {
      attrs.backend.updateAttribute(attribute);
      data.version = b.version;
    }
  };
}

/** Destroy the page's renderer and its context (a page that is done with islands, or a change of depth scheme). */
export async function releaseRenderer(): Promise<void> {
  if (!shared) return;
  const s = shared;
  shared = null;
  s.canvas.remove();
  await s.renderer.dispose();
}

// ---------------------------------------------------------------------------------------------------------
// the void

/** The void as shown, sRGB 0..255: the window's centre, halfway out, the corners. */
const VOID_SRGB: [number, number, number][] = [
  [30, 34, 40],
  [17.5, 20.5, 25],
  [9, 11, 14],
];
/** The default void's centre and corner, sRGB 0..255. */
export const VOID_CENTRE: readonly number[] = VOID_SRGB[0];
export const VOID_CORNER: readonly number[] = VOID_SRGB[2];
/** Where the halfway colour lies between the corner's and the centre's, per channel: the default void's own shape. */
const VOID_MID = VOID_SRGB[1].map((m, c) => (m - VOID_SRGB[2][c]) / (VOID_SRGB[0][c] - VOID_SRGB[2][c]));

const srgbToLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** three's ACES filmic curve (nodes/display/ToneMappingFunctions.js, acesFilmicToneMapping), in numbers. `open`: its
 *  output not clamped to 0..1 (for the solve's fallback in beforeToneMapping only; what is shown is clamped). */
function aces(rgb: number[], exposure: number, open = false): number[] {
  const s = exposure / 0.6;
  const r = rgb[0] * s;
  const g = rgb[1] * s;
  const b = rgb[2] * s;
  const fit = (x: number): number => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  const i0 = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const i1 = fit(0.076 * r + 0.90834 * g + 0.01566 * b);
  const i2 = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const clamp = open ? (x: number): number => x : (x: number): number => Math.min(1, Math.max(0, x));
  return [
    clamp(1.60475 * i0 - 0.53108 * i1 - 0.07367 * i2),
    clamp(-0.10208 * i0 + 1.10813 * i1 - 0.00605 * i2),
    clamp(-0.00327 * i0 - 0.07276 * i1 + 1.07602 * i2),
  ];
}

/** three's neutral curve (the same file, neutralToneMapping: Khronos PBR Neutral), in numbers. */
function neutral(rgb: number[], exposure: number): number[] {
  const c = rgb.map((v) => v * exposure);
  const x = Math.min(c[0], c[1], c[2]);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  for (let k = 0; k < 3; k++) c[k] -= offset;
  const peak = Math.max(c[0], c[1], c[2]);
  const start = 0.8 - 0.04;
  if (peak < start) return c;
  const d = 1 - start;
  const newPeak = 1 - (d * d) / (peak + d - start);
  const g = 1 - 1 / (0.15 * (peak - newPeak) + 1);
  return c.map((v) => (v * newPeak) / peak + (newPeak - (v * newPeak) / peak) * g);
}

export type Tone = 'aces' | 'neutral';
let tone: Tone = 'aces';
/** The curve in force (the last island's choice). */
export const toneInForce = (): Tone => tone;
/** Choose the curve for the island about to be mounted; its frame (makeFrame) is built with it. */
export function setTone(renderer: WebGPURenderer, t: Tone): void {
  tone = t;
  renderer.toneMapping = t === 'neutral' ? NeutralToneMapping : ACESFilmicToneMapping;
}

const linearToSrgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

/** A scene-linear colour as the screen shows it under the curve in force at this exposure, sRGB 0..255. */
export function shownFromScene(rgb: readonly number[], exposure: number): [number, number, number] {
  const out = (tone === 'neutral' ? neutral : aces)(rgb as number[], exposure);
  return [0, 1, 2].map((k) => 255 * linearToSrgb(Math.min(1, Math.max(0, out[k])))) as [number, number, number];
}

const inv3 = (m: number[][]): number[][] => {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
};
const ACES_IN_INV = inv3([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]]);
const ACES_OUT_INV = inv3([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]]);
const mul3 = (m: number[][], v: number[]): number[] => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);

/**
 * The scene-linear colour that comes out as `srgb` (0..255) under the curve in force, in closed form (no
 * iteration): for many colours at once (a sky map's every texel). Colours at the curve's ceiling are taken just
 * under it. Agrees with beforeToneMapping to a few thousandths where both apply.
 */
export function sceneFromShown(srgb: readonly number[], exposure: number): [number, number, number] {
  const o = [0, 1, 2].map((k) => Math.min(0.995, srgbToLinear(Math.min(255, Math.max(0, srgb[k])) / 255)));
  if (tone === 'aces') {
    const v = mul3(ACES_OUT_INV, o);
    const x = v.map((y) => {
      const t = Math.min(1.0, Math.max(0, y));
      // (x^2 + 0.0245786 x - 0.000090537) / (0.983729 x^2 + 0.432951 x + 0.238081) = t, solved for x
      const a = 1 - 0.983729 * t;
      const b = 0.0245786 - 0.432951 * t;
      const c = -(0.000090537 + 0.238081 * t);
      return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
    });
    const rgb = mul3(ACES_IN_INV, x);
    return rgb.map((c) => Math.max(0, (c * 0.6) / exposure)) as [number, number, number];
  }
  // neutral: undo the shoulder (the peak channel fixes it), then the toe
  const c = o.slice();
  const peakOut = Math.max(c[0], c[1], c[2]);
  const start = 0.8 - 0.04;
  const d = 1 - start;
  if (peakOut >= start) {
    const newPeak = Math.min(peakOut, 0.9999);
    const peak = start - d + (d * d) / (1 - newPeak);
    const g = 1 - 1 / (0.15 * (peak - newPeak) + 1);
    for (let k = 0; k < 3; k++) c[k] = ((c[k] - newPeak * g) * peak) / (newPeak * (1 - g));
  }
  const least = Math.min(c[0], c[1], c[2]);
  const m = least < 0.04 ? Math.sqrt(Math.max(0, least) / 6.25) : least + 0.04;
  return c.map((v) => Math.max(0, (v - least + m) / exposure)) as [number, number, number];
}

/** Newton on all three channels at once (the curve mixes them), from 0.03 each, the Jacobian by small steps. `open`:
 *  the step relative to the value's size either side of 0 and no floor while it runs (0 at the end), for a curve
 *  given unclamped. */
function newton(curve: (rgb: number[], exposure: number) => number[], want: number[], exposure: number, open: boolean): [number, number, number] {
  const x = [0.03, 0.03, 0.03];
  for (let it = 0; it < 60; it++) {
    const y = curve(x, exposure);
    const e = [want[0] - y[0], want[1] - y[1], want[2] - y[2]];
    if (Math.max(Math.abs(e[0]), Math.abs(e[1]), Math.abs(e[2])) < 1e-9) break;
    // the Jacobian by small steps: J[row][col] = d out[row] / d in[col]
    const J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let c = 0; c < 3; c++) {
      const h = Math.max(1e-6, (open ? Math.abs(x[c]) : x[c]) * 1e-3);
      const xs = x.slice();
      xs[c] += h;
      const ys = curve(xs, exposure);
      for (let r = 0; r < 3; r++) J[r][c] = (ys[r] - y[r]) / h;
    }
    const det =
      J[0][0] * (J[1][1] * J[2][2] - J[1][2] * J[2][1]) -
      J[0][1] * (J[1][0] * J[2][2] - J[1][2] * J[2][0]) +
      J[0][2] * (J[1][0] * J[2][1] - J[1][1] * J[2][0]);
    if (Math.abs(det) < 1e-12) break;
    // Cramer's rule for J d = e
    const col = (k: number): number => {
      const M = J.map((row, r) => row.map((v, c) => (c === k ? e[r] : v)));
      return (
        (M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) -
          M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) +
          M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0])) /
        det
      );
    };
    const d = [col(0), col(1), col(2)];
    for (let c = 0; c < 3; c++) x[c] = open ? x[c] + d[c] : Math.max(1e-6, x[c] + d[c]);
  }
  return open ? [Math.max(0, x[0]), Math.max(0, x[1]), Math.max(0, x[2])] : [x[0], x[1], x[2]];
}

/** How far, in sRGB levels (0..255), the colour shown for scene-linear `x` is from `srgb` at its worst channel. */
function shownOff(curve: (rgb: number[], exposure: number) => number[], x: number[], exposure: number, srgb: number[]): number {
  const y = curve(x, exposure);
  let worst = 0;
  for (let c = 0; c < 3; c++) {
    const v = Math.min(1, Math.max(0, y[c]));
    const enc = 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
    worst = Math.max(worst, Math.abs(enc - srgb[c]));
  }
  return worst;
}

/** The scene-linear colour that the tone curve turns into `srgb` (0..255) at this exposure: Newton on all three channels at once (the curve mixes them).
 *  (December 7, 2026) Under ACES the clamped curve has no slope in a channel it clamps, and for a colour whose red is
 *  near nothing (Sand to sea's dusk sea at the horizon, descent-seam.ts SKY.C seaH 3 34 72, at exposures under about
 *  1.1) the solve stopped at its first step, the colour shown 13 to 30 levels too blue, and the sea at the horizon
 *  jumped about 17 levels bluer in one frame at progress 0.777 (the film's builder's measure). Where the solve leaves the colour
 *  shown more than 0.01 of a level off, it is solved again with the curve unclamped (the photography film's
 *  filmtone.patch: no floor while it runs, the step relative either side of 0, 0 at the end) and that answer is kept
 *  only if what it shows is nearer: so no colour is shown further off than before (a grid of 34,992 colours and
 *  exposures: 4,065 now shown within half a level that were not, none further off, none that was within half a level
 *  moved by half a level or more). */
export function beforeToneMapping(srgb: number[], exposure: number): [number, number, number] {
  const want = srgb.map((c) => srgbToLinear(c / 255));
  if (tone === 'neutral') {
    // Below the curve's shoulder it only takes a toe off the least channel: out = c - (m - 6.25 m^2) for m, the
    // least, under 0.08, so the least comes out 6.25 m^2 and the others keep their distance from it.
    const least = Math.min(want[0], want[1], want[2]);
    if (Math.max(want[0], want[1], want[2]) < 0.7 && least < 0.04) {
      const m = Math.sqrt(least / 6.25);
      return [(want[0] - least + m) / exposure, (want[1] - least + m) / exposure, (want[2] - least + m) / exposure];
    }
    return newton(neutral, want, exposure, false);
  }
  const x = newton(aces, want, exposure, false);
  const off = shownOff(aces, x, exposure, srgb);
  if (off <= 0.01) return x;
  const y = newton((v, e) => aces(v, e, true), want, exposure, true);
  return shownOff(aces, y, exposure, srgb) < off ? y : x;
}

/** A depth read's answer: the world point drawn under the pixel (null where the depth is the far value), and the
 *  pixel's ray in the frame the depth was read from. */
export interface DepthHit {
  point: Vector3 | null;
  origin: Vector3;
  dir: Vector3;
}

export interface Frame {
  render: () => void;
  /**
   * Make every pipeline the frame draws with before it is shown (engine.ts, the reveal): one frame drawn unseen
   * (`before` first: the patches' choice, the mirror) in which three asks for each pipeline asynchronously
   * (createRenderPipelineAsync, or WebGL2's parallel compile) and all at once, so they are made side by side off
   * the GPU's queue; whatever is not ready is left out of that frame, which nobody sees (the caller redraws the
   * shadow map after). It covers what three's compileAsync does not: the shadow map's pipelines, the passes, the
   * pick, the output. Resolves with the number of pipelines made, when all are.
   * (compileAsync itself was tried, October 8: before the pass's first frame its target still had a 24-bit depth,
   * so none of its pipelines were the frame's; it awaits each pipeline in turn; and it misses the shadow map's.
   * Holy Cities: 95 made by it, 150 more by the first frame, the reveal 0.8 s later.)
   * `after` runs once that frame is drawn, before anything else is drawn or awaited (the engine hides again there
   * what it showed for the compile).
   * `pre` runs first, with three's pipelines asked for asynchronously as in that frame, and is not counted in
   * `compileMs.build`: the islands' compile hooks (ctx.forCompile), some of which draw what they show from their own
   * camera (water/bedbake.ts). Drawn before this path was in force, each such pipeline was made at once on the page's
   * thread, and Chrome compiled it on the GPU process's own thread before anything after it: on Australia, cold,
   * seven of the ground's shaders one after another, about 5 s in which the frame's own pipelines waited (round
   * eight, r8-cold). With `only`, `pre` alone is run and its pipelines awaited, no frame drawn: the hooks' draws
   * again once the compile has made their pipelines (a draw whose pipeline is not yet made is left out).
   */
  compile: (before: () => void, after?: () => void, steps?: { pre?: () => void; only?: boolean }) => Promise<number>;
  /** ms spent in compile so far: the unseen frames' own time (mostly three building shaders) and the wait after. */
  compileMs: { build: number; wait: number };
  /**
   * What is drawn under the window's point (u, v), each 0..1 from the top left, in the frame on the screen: null
   * if a newer request replaced this one while it waited, or the read failed.
   */
  readDepth: (u: number, v: number) => Promise<DepthHit | null>;
  /**
   * The picture as shown (tone mapped, sRGB 0..1; before the antialias's post pass and the dither) at TONE_W x TONE_H
   * points evenly over the window's part (u0, v0) to (u1, v1), each 0..1 from the top left, in the frame on the
   * screen: RGBA floats, row by row, or null if a newer request replaced this one or the read failed. Read back as
   * the depth is, without a stall. (October 29, 2026: the islands page's label, ?labelink=auto, page/label-ink.ts.)
   */
  readTone: (u0: number, v0: number, u1: number, v1: number) => Promise<Float32Array | null>;
  /** The window's shape changed. */
  setAspect: (aspect: number) => void;
  /**
   * The exposure or the void's colours changed: draw the void so that it comes out as `centre` at the window's
   * centre and `corner` in its corners (sRGB 0..255 as shown; the default slate when left out).
   */
  setVoid: (exposure: number, centre?: readonly number[], corner?: readonly number[]) => void;
  /** The antialias in force. */
  readonly antialias: Antialias;
  /** The render scale in force: the scene pass's resolution against the canvas's (the render scale, above). */
  readonly scale: number;
  /** Draw the scene pass at `s` times the canvas's pixels (1: full) and upscale it to the canvas, from the next
   *  frame. Makes nothing where that size's targets were made ahead (targets.ts: the tiers next to the one in force). */
  setScale: (s: number) => void;
  /**
   * Change the antialias: a new scene pass and output, whose pipelines `compileAll` makes unseen (the engine's
   * own wrapper of compile: while a change is under way compile draws the frame being changed to, then the one in
   * force over it), then put in force with the materials' coverage taken over or given back. Resolves when the
   * last antialias asked is in force; a later call wins.
   */
  setAntialias: (aa: Antialias, compileAll: () => Promise<unknown>, coverage?: Coverage) => Promise<void>;
  /** Take over the coverage of materials added since the antialias was set (an island that builds in parts);
   *  nothing under MSAA. Frame.compile does it too. */
  adopt: () => void;
  /** Make the lens's output pipeline (the lens, above) for the antialias in force and any made later, so that
   *  compile makes it unseen. */
  prepareLens: () => void;
  /** The lens for the next frames (null: off, the plain output). Prepares it if it was not. */
  setLens: (lens: Lens | null) => void;
  dispose: () => void;
}

/** The scale each renderer's scene pass is drawn at (Frame.setScale), for sceneSize(). */
const sceneScales = new WeakMap<WebGPURenderer, number>();
/**
 * The size in pixels of the picture the scene pass draws: the drawing buffer's times the frame's render scale (the
 * render scale, above). Whatever sizes itself to the picture drawn (a mirror's target, a pixel's angle) reads this,
 * not getDrawingBufferSize, which stays at device pixels whatever the tier.
 */
export function sceneSize(renderer: WebGPURenderer, out: Vector2): Vector2 {
  renderer.getDrawingBufferSize(out);
  const s = sceneScales.get(renderer) ?? 1;
  if (s !== 1) out.set(Math.max(1, Math.floor(out.x * s)), Math.max(1, Math.floor(out.y * s)));
  return out;
}

/** UPSCALE: how much the contrast-adaptive sharpen adds after the Catmull-Rom (0: none; ?sharpen=<n>, lab). */
const SHARPEN = 0.25;
/** The tone read's points across and down (Frame.readTone): 32 across is a row of 512 bytes, which WebGPU reads back
 *  unpadded (a row is padded to 256 bytes; the read below takes each row's own points either way). */
const TONE_W = 32;
const TONE_H = 8;

/** A photograph's radial distortion over the frame (the lens, above): k1 in tangent units, the window shown (the
 *  photograph's tangents) and the window the camera drew (pinhole tangents), each [left, right, bottom, top]. */
export interface Lens {
  k: number;
  shown: readonly [number, number, number, number];
  drawn: readonly [number, number, number, number];
}

/** The pinhole radius whose distorted radius is rd: r (1 + k r^2) = rd, by Newton from rd / (1 + k rd^2). */
export function undistortRadius(rd: number, k: number): number {
  let r = rd / (1 + k * rd * rd);
  for (let i = 0; i < 4; i++) r -= (r + k * r * r * r - rd) / Math.max(0.1, 1 + 3 * k * r * r);
  return r;
}

/** The pinhole window that holds every ray of a window of photograph tangents under radial distortion k: the box
 *  round its edges taken back to their rays (24 points an edge). */
export function undistortWindow(b: readonly [number, number, number, number], k: number): [number, number, number, number] {
  if (k === 0) return [b[0], b[1], b[2], b[3]];
  const out: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  const N = 24;
  const add = (xd: number, yd: number): void => {
    const rd = Math.hypot(xd, yd);
    const s = rd > 1e-12 ? undistortRadius(rd, k) / rd : 1;
    const x = xd * s;
    const y = yd * s;
    if (x < out[0]) out[0] = x;
    if (x > out[1]) out[1] = x;
    if (y < out[2]) out[2] = y;
    if (y > out[3]) out[3] = y;
  };
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = b[0] + (b[1] - b[0]) * t;
    const y = b[2] + (b[3] - b[2]) * t;
    add(x, b[2]);
    add(x, b[3]);
    add(b[0], y);
    add(b[1], y);
  }
  return out;
}

// COVERAGE. Alpha to coverage turns a material's alpha into the share of a pixel's four samples it covers, so
// an edge drawn as an alpha ramp a pixel wide (Wyoming's sage and trees, High places' and Abisko's trees,
// Australia's heath) comes out as a smooth edge. With one sample a pixel the hardware does nothing with it, and
// three keeps only its discard of alpha 0 (NodeMaterial, the alpha test): every ramp's whole width is drawn
// solid (edges half a pixel fat) and a material with no alpha test draws its whole card. So while the frame has
// one sample, each such material's alpha is cut against a threshold instead (`alphaTestNode`, the material's
// alpha to coverage off): where three would have covered the share s = smoothstep(t, t + fwidth(a), a) of the
// pixel (t its alpha test; s = a where it has none), the pixel is drawn where s passes the threshold d:
//   'half'     d = 0.5: the edge at the middle of its ramp, crisp, stair-stepped, then smoothed by the post pass
//              like any other edge;
//   'dither'   d from interleaved gradient noise on the pixel, fixed on the screen: the covered share is kept on
//              average (a sub-pixel twig is drawn in some pixels rather than none), at the price of a grain the
//              post pass does not remove.
// (the inverse of the smoothstep is taken exactly, so s > d is a > t + fwidth(a) * x(d), x = 0.5 - sin(asin(1 -
// 2d) / 3).) The shadow pass is untouched: three copies a material's alpha test number to the shadow's, not
// its node.
//   'hash'     three's hashed alpha test (Wyman and McGuire 2017: the threshold a hash of the object-space point at
//              the pixel's scale, so it stays on the surface as the camera moves rather than on the screen)
//              against the material's alpha as it is, after its own alpha test.
// ?coverage=half|dither|hash (default half).
type CoverageMaterial = {
  alphaToCoverage: boolean;
  alphaHash: boolean;
  alphaTest: number;
  alphaTestNode: unknown;
  needsUpdate: boolean;
};
function coverageThreshold(t: number | TslNode, mode: Coverage): TslNode {
  const d = mode === 'half' ? float(0.5) : interleavedGradientNoise(screenCoordinate.xy).clamp(0.02, 0.98);
  if (typeof t === 'number' && t <= 0) return d as unknown as TslNode;
  const x = float(0.5).sub(sin(asin(float(1).sub(d.mul(2))).div(3)));
  return float(t as number).add(fwidth(diffuseColor.a).mul(x)) as unknown as TslNode;
}

/**
 * The frame's pipeline for a scene and a camera, with the void as the scene's background, or `background` (the
 * sky dome, sky.ts) in its place: then setVoid draws nothing.
 */
export function makeFrame(renderer: WebGPURenderer, scene: Scene, camera: Camera, antialias: Antialias, background: TslNode | null = null, coverage: Coverage = 'half'): Frame {
  const stops = [uniform(new Vector3()), uniform(new Vector3()), uniform(new Vector3())];
  const aspect = uniform(1);
  // 0 at the window's centre, 1 in its corners
  const p = screenUV.sub(0.5).mul(vec2(aspect, 1));
  const t = p.length().div(vec2(aspect, 1).mul(0.5).length()).clamp(0, 1);
  // the curve through the three colours at t = 0, 0.5, 1
  const w0 = t.sub(0.5).mul(t.sub(1)).mul(2);
  const w1 = t.mul(t.sub(1)).mul(-4);
  const w2 = t.mul(t.sub(0.5)).mul(2);
  const voidNode = stops[0].mul(w0).add(stops[1].mul(w1)).add(stops[2].mul(w2)).max(0);
  scene.backgroundNode = background ?? voidNode;

  // half a code value either way, a different pattern in each channel
  const n = vec3(
    interleavedGradientNoise(screenCoordinate.xy),
    interleavedGradientNoise(screenCoordinate.xy.add(vec2(47, 17))),
    interleavedGradientNoise(screenCoordinate.xy.add(vec2(101, 59))),
  );
  const storeAll = typeof location !== 'undefined' && new URLSearchParams(location.search).get('msaastore') === 'all';

  // ---- the lens (above): the window shown and the window drawn, as tangents, and k1
  const lensK = uniform(0);
  const lensShown = uniform(new Vector4(0, 1, 0, 1));
  const lensDrawn = uniform(new Vector4(0, 1, 0, 1));
  /** where this pixel's ray falls in the scene pass (screenUV's convention: 0,0 top left) */
  const lensUv = (): TslNode => {
    const xd = mix(lensShown.x, lensShown.y, screenUV.x);
    const yd = mix(lensShown.w, lensShown.z, screenUV.y);
    const rd = vec2(xd, yd).length();
    let r = rd.div(lensK.mul(rd).mul(rd).add(1));
    for (let i = 0; i < 3; i++) r = r.sub(r.add(lensK.mul(r).mul(r).mul(r)).sub(rd).div(lensK.mul(r).mul(r).mul(3).add(1).max(0.1)));
    const sc = rd.greaterThan(1e-9).select(r.div(rd.max(1e-9)), float(1));
    const x = xd.mul(sc);
    const y = yd.mul(sc);
    return vec2(x.sub(lensDrawn.x).div(lensDrawn.y.sub(lensDrawn.x)), lensDrawn.w.sub(y).div(lensDrawn.w.sub(lensDrawn.z)));
  };
  let lensWanted = false;
  let lensOn = false;

  // ---- the render scale and the upscale (the render scale, and UPSCALE, above)
  const q0 = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const upscaleOn = q0.get('upscale') !== 'bilinear';
  const sharpAsked = Number(q0.get('sharpen'));
  let scale = 1;
  /** 1 while the scene is drawn smaller than the canvas and the upscale is on */
  const uUp = uniform(0);
  /** 1 while the scene is drawn larger than the canvas (the governor's boosts), brought down by four bilinear reads */
  const uDown = uniform(0);
  /** a quarter of a canvas pixel, in uv (the four reads' offsets) */
  const uQuarter = uniform(new Vector2(0, 0));
  const canvasPx = new Vector2();
  /** the scene pass's picture, pixels (as PassNode.setSize makes it: the drawing buffer times the scale, floored) */
  const uSize = uniform(new Vector2(1, 1));
  const uSharp = uniform(q0.get('sharpen') !== null && Number.isFinite(sharpAsked) ? sharpAsked : SHARPEN);
  sceneScales.set(renderer, 1);
  /**
   * The scene pass's colour at this canvas pixel. At scale 1 (uUp 0) the texel under it, as the frame always read it.
   * Below 1: Catmull-Rom over the 4x4 texels around it in nine bilinear reads (the weights of the middle two texels
   * a side folded into one read between them), clamped to the four nearest texels so an edge cannot ring (the sun's
   * disc is 30 or more against 0.1 beside it), then sharpened by its difference from those four's mean, less where
   * they differ the most (a contrast-adaptive gain: fine texture gains, a hard edge already as sharp as the clamp
   * allows is left alone), clamped again.
   * Over 1 (a boost, uDown 1): the mean of four bilinear reads a quarter of a canvas pixel from its middle each way, a
   * box over the pixel's footprint (at 2 exactly the 2x2 texels under it; at 1.41 or 1.6 a little wider).
   */
  const sceneColour = (sp: ReturnType<typeof pass>): TslNode => {
    const tex = sp.getTextureNode('output');
    return (Fn(() => {
      const c = vec4(tex.sample(screenUV)).toVar();
      If(uDown.greaterThan(0.5), () => {
        const o = uQuarter;
        const a = tex.sample(screenUV.sub(o));
        const b = tex.sample(screenUV.add(vec2(o.x, o.y.negate())));
        const d = tex.sample(screenUV.add(vec2(o.x.negate(), o.y)));
        const e = tex.sample(screenUV.add(o));
        c.assign(a.add(b).add(d).add(e).mul(0.25));
      });
      If(uUp.greaterThan(0.5), () => {
        const inv = vec2(1, 1).div(uSize);
        const p = screenUV.mul(uSize);
        const t1 = floor(p.sub(0.5)).add(0.5);
        const f = p.sub(t1);
        const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5));
        const w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
        const w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5));
        const w3 = f.mul(f).mul(f.mul(0.5).sub(0.5));
        const w12 = w1.add(w2);
        const at = [t1.sub(1).mul(inv), t1.add(w2.div(w12)).mul(inv), t1.add(2).mul(inv)];
        const wt = [w0, w12, w3];
        let acc: TslNode | null = null;
        for (let j = 0; j < 3; j++)
          for (let i = 0; i < 3; i++) {
            const tap = tex.sample(vec2(at[i].x, at[j].y)).mul(wt[i].x.mul(wt[j].y));
            acc = acc ? acc.add(tap) : tap;
          }
        const a = tex.sample(t1.mul(inv));
        const b = tex.sample(t1.add(vec2(1, 0)).mul(inv));
        const d = tex.sample(t1.add(vec2(0, 1)).mul(inv));
        const e = tex.sample(t1.add(vec2(1, 1)).mul(inv));
        const lo = min(min(a, b), min(d, e)).toVar();
        const hi = max(max(a, b), max(d, e)).toVar();
        const cr = (acc as TslNode).clamp(lo, hi).toVar();
        const mean = a.add(b).add(d).add(e).mul(0.25);
        // the gain: full where the four agree, none where the brightest is twice the darkest or more
        const spread = hi.rgb.sub(lo.rgb).div(hi.rgb.add(lo.rgb).add(1e-4));
        const gain = float(1).sub(max(max(spread.x, spread.y), spread.z).mul(3)).clamp(0, 1).mul(uSharp);
        c.assign(cr.add(cr.sub(mean).mul(gain)).clamp(lo, hi));
      });
      return c;
    })() as unknown) as TslNode;
  };

  /** The scene pass and the output for one antialias (and the lens's output beside it, when it is wanted). */
  type Output = { pipeline: RenderPipeline; post: { dispose?: () => void } | null };
  type Built = { scenePass: ReturnType<typeof pass>; pipeline: RenderPipeline; post: { dispose?: () => void } | null; lens: Output | null; targets: Targets };
  /** The output pass for a scene pass: tone mapped, sRGB, the antialias's post pass, dithered. */
  const output = (aa: Antialias, colour: TslNode): Output => {
    let shown = renderOutput(colour);
    const post = aa === 'fxaa' ? fxaa(shown) : aa === 'smaa' ? smaa(shown) : null;
    if (post) shown = post as unknown as typeof shown;
    const dithered = vec4(shown.rgb.add(n.sub(0.5).mul(float(1 / 255))), 1);
    const pl = new RenderPipeline(renderer, dithered);
    pl.outputColorTransform = false;
    return { pipeline: pl, post: post as unknown as Output['post'] };
  };
  const lensOutput = (aa: Antialias, sp: ReturnType<typeof pass>): Output => output(aa, sp.getTextureNode('output').sample(lensUv()));
  const build = (aa: Antialias): Built => {
    const sp = pass(scene, camera, { samples: aa === 'msaa' ? 4 : 0 });
    sp.setResolutionScale(scale);
    // The multisampled colour is not written back to memory after the pass: what is read later is its resolve
    // (the output). three then makes it a transient attachment (on a tiled GPU it never leaves the tile; at 4000
    // x 2400 the 4x half-float colour is 307 MB a frame). The depth stays stored: on WebGPU it cannot be
    // resolved, and the pick reads sample 0 of it (a depth made transient may never be stored, so it cannot be
    // kept for a pick's frame alone: tried, a validation error on that frame). ?msaastore=all (lab) stores the
    // colour too, as before.
    sp.renderTarget.storeMultisampledColorBuffer = storeAll;
    const plain = output(aa, sceneColour(sp));
    // each render scale's targets of its own, made ahead of a step (targets.ts)
    const targets = passTargets(renderer, sp, storeAll);
    return { scenePass: sp, pipeline: plain.pipeline, post: plain.post, lens: lensWanted ? lensOutput(aa, sp) : null, targets };
  };
  const drop = (b: Built): void => {
    b.pipeline.dispose();
    b.lens?.pipeline.dispose();
    b.lens?.post?.dispose?.();
    b.targets.dispose();
    b.scenePass.dispose();
    b.post?.dispose?.();
  };
  let current = antialias;
  let { scenePass, pipeline, post, lens, targets } = build(current);

  // ---- the coverage (COVERAGE above): materials taken over while the frame has one sample a pixel
  const taken = new Map<CoverageMaterial, { node: unknown; hash: boolean }>();
  let coverageMode = coverage;
  const adoptFor = (aa: Antialias): void => {
    if (aa === 'msaa') return;
    scene.traverse((o) => {
      const mat = (o as { material?: CoverageMaterial | CoverageMaterial[] }).material;
      if (!mat) return;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        if (!m || m.alphaToCoverage !== true || taken.has(m)) continue;
        taken.set(m, { node: m.alphaTestNode, hash: m.alphaHash });
        if (coverageMode === 'hash') m.alphaHash = true;
        else m.alphaTestNode = coverageThreshold((m.alphaTestNode as TslNode | null) ?? m.alphaTest, coverageMode);
        m.alphaToCoverage = false;
        m.needsUpdate = true;
      }
    });
  };
  const giveBack = (): void => {
    for (const [m, was] of taken) {
      m.alphaTestNode = was.node;
      m.alphaHash = was.hash;
      m.alphaToCoverage = true;
      m.needsUpdate = true;
    }
    taken.clear();
  };
  /** the materials as an antialias needs them */
  const coverFor = (aa: Antialias): void => {
    if (aa === 'msaa') giveBack();
    else adoptFor(aa);
  };
  const adopt = (): void => adoptFor(current);
  adopt();
  /** a change of antialias under way: its pass and output, made unseen by the next compile, then put in force */
  let changing: (Built & { aa: Antialias }) | null = null;

  // ---- the tone read (Frame.readTone): a TONE_W x TONE_H target drawn by a quad that samples the scene pass's colour
  // at the middle of each of its cells over the asked part of the window, four reads a cell a quarter cell from its
  // middle, through the output's tone mapping and colour space; read back as the depth is (below). One at a time; a
  // newer request replaces one waiting, and it waits for a drawn frame as the depth's does.
  const toneRect = uniform(new Vector4(0, 0, 1, 1));
  let toneTarget: RenderTarget | null = null;
  let toneQuad: QuadMesh | null = null;
  let toneMaterial: NodeMaterial | null = null;
  let toneWanted: { rect: [number, number, number, number]; done: (t: Float32Array | null) => void } | null = null;
  let toneReading = false;
  const toneWarm = typeof location === 'undefined' || new URLSearchParams(location.search).get('tonewarm') !== 'off';

  // ---- the depth read
  const pickUv = uniform(new Vector2(0.5, 0.5));
  let pickTarget: RenderTarget | null = null;
  let pickQuad: QuadMesh | null = null;
  let pickMaterial: NodeMaterial | null = null;
  let wanted: { u: number; v: number; done: (h: DepthHit | null) => void } | null = null;
  let reading = false;
  let gone = false;
  /** the last drawn frame: its camera, its drawing buffer's size (0 before the first) and three's frame id */
  const shot = { world: new Matrix4(), projInv: new Matrix4(), near: 0.1, far: 1000, gl: false, w: 0, h: 0, frame: -1 };
  /** three's frame id: it moves on at every animation frame, drawn or not, and a pass whose texture is sampled
   *  in a frame it has not been drawn in is drawn again first (the whole scene) */
  const nodes = (renderer as unknown as { _nodes?: { nodeFrame?: { frameId: number } } })._nodes;
  const frameId = (): number => nodes?.nodeFrame?.frameId ?? renderer.info.frame;
  const drawingBuffer = new Vector2();
  /** The pixel's depth (raw, 0..1) to the world: view z by the scheme, then along the pixel's ray. */
  const toWorld = (d: number, su: number, sv: number, world: Matrix4, projInv: Matrix4, near: number, far: number, gl: boolean): DepthHit => {
    const origin = new Vector3().setFromMatrixPosition(world);
    // a point on the pixel's ray in view space (any depth inside the frustum will do)
    const ray = new Vector3(su * 2 - 1, 1 - sv * 2, gl ? 0 : 0.5).applyMatrix4(projInv);
    const dir = ray.clone().normalize().transformDirection(world);
    const reversed = renderer.reversedDepthBuffer === true;
    const log = (renderer as unknown as { logarithmicDepthBuffer?: boolean }).logarithmicDepthBuffer === true;
    const atFar = reversed ? d <= 1e-7 : d >= 1 - 1e-7;
    if (!Number.isFinite(d) || atFar || !(ray.z < 0)) return { point: null, origin, dir };
    let viewZ: number;
    if (reversed) viewZ = (near * far) / ((near - far) * d - near);
    else if (log) viewZ = -near * Math.pow(far / near, d);
    else viewZ = (near * far) / ((far - near) * d - far);
    const point = ray.multiplyScalar(viewZ / ray.z).applyMatrix4(world);
    return { point, origin, dir };
  };
  /** Draw the wanted pixel's depth, from the last drawn frame (still in the pass's depth texture), into the 1x1
   *  target, and start its read. Only in the animation frame that frame was drawn in (after it, or between it and
   *  the next): otherwise the request waits for the next drawn frame, so the scene is never drawn twice for it,
   *  and a request made inside a frame before its picture (a pinch, read in the rig's update) gets that picture. */
  /** The pick's 1x1 target and quad, made once (and again after an antialias change: the pass's depth is another). */
  const ensurePick = (): { target: RenderTarget; quad: QuadMesh } => {
    if (!pickTarget || !pickQuad) {
      pickTarget ??= new RenderTarget(1, 1, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
      pickTarget.texture.name = 'island depth pick';
      const m = new NodeMaterial();
      m.name = 'island depth pick';
      m.fragmentNode = vec4(scenePass.getTextureNode('depth').sample(pickUv).x, 0, 0, 1);
      m.blending = NoBlending;
      m.depthTest = false;
      m.depthWrite = false;
      m.toneMapped = false;
      pickMaterial = m;
      pickQuad = new QuadMesh(m);
    }
    return { target: pickTarget, quad: pickQuad };
  };
  const readPick = (): void => {
    if (!wanted || reading || gone || shot.w === 0 || frameId() !== shot.frame) return;
    renderer.getDrawingBufferSize(drawingBuffer);
    if (drawingBuffer.x !== shot.w || drawingBuffer.y !== shot.h) return;
    const w = wanted;
    wanted = null;
    const pk = ensurePick();
    const W = shot.w;
    const H = shot.h;
    const su = (Math.min(W - 1, Math.max(0, Math.floor(w.u * W))) + 0.5) / W;
    const sv = (Math.min(H - 1, Math.max(0, Math.floor(w.v * H))) + 0.5) / H;
    pickUv.value.set(su, sv);
    const world = shot.world.clone();
    const projInv = shot.projInv.clone();
    const { near, far, gl } = shot;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(pk.target);
    pk.quad.render(renderer);
    renderer.setRenderTarget(was);
    reading = true;
    renderer.readRenderTargetPixelsAsync(pk.target, 0, 0, 1, 1).then(
      (raw) => {
        reading = false;
        w.done(gone ? null : toWorld((raw as unknown as Float32Array)[0], su, sv, world, projInv, near, far, gl));
        readPick();
      },
      () => {
        reading = false;
        w.done(null);
        readPick();
      },
    );
  };
  /** the tone read's target, quad and material, made once (at the reveal's compile unless ?tonewarm=off, else at the
   *  first read) */
  const ensureTone = (): { target: RenderTarget; quad: QuadMesh } => {
    if (!toneTarget || !toneQuad) {
      toneTarget ??= new RenderTarget(TONE_W, TONE_H, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
      toneTarget.texture.name = 'island tone read';
      const tex = scenePass.getTextureNode('output');
      const m = new NodeMaterial();
      m.name = 'island tone read';
      const at = toneRect.xy.add(screenUV.mul(toneRect.zw.sub(toneRect.xy)));
      const q = toneRect.zw.sub(toneRect.xy).div(vec2(TONE_W * 4, TONE_H * 4));
      const four = tex
        .sample(at.sub(q))
        .add(tex.sample(at.add(q)))
        .add(tex.sample(at.add(vec2(q.x, q.y.negate()))))
        .add(tex.sample(at.add(vec2(q.x.negate(), q.y))))
        .mul(0.25);
      // the canvas's tone mapping and colour space named: drawn into a target, the output node would take neither
      // (a target is linear, untoned), and the read was the scene's light before exposure
      m.fragmentNode = vec4(renderOutput(four, renderer.toneMapping, renderer.outputColorSpace).rgb, 1);
      m.blending = NoBlending;
      m.depthTest = false;
      m.depthWrite = false;
      m.toneMapped = false;
      toneMaterial = m;
      toneQuad = new QuadMesh(m);
    }
    return { target: toneTarget, quad: toneQuad };
  };
  const readToneNow = (): void => {
    if (!toneWanted || toneReading || gone || shot.w === 0 || frameId() !== shot.frame) return;
    renderer.getDrawingBufferSize(drawingBuffer);
    if (drawingBuffer.x !== shot.w || drawingBuffer.y !== shot.h) return;
    const w = toneWanted;
    toneWanted = null;
    const { target: toneT, quad: toneQ } = ensureTone();
    toneRect.value.set(...w.rect);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(toneT);
    toneQ.render(renderer);
    renderer.setRenderTarget(was);
    toneReading = true;
    renderer.readRenderTargetPixelsAsync(toneT, 0, 0, TONE_W, TONE_H).then(
      (raw) => {
        toneReading = false;
        // each row as read back may be padded past its points (WebGPU's 256-byte rows): its own points only
        const flat = raw as unknown as Float32Array;
        const row = Math.floor(flat.length / TONE_H);
        const out = new Float32Array(TONE_W * TONE_H * 4);
        for (let y = 0; y < TONE_H; y++) out.set(flat.subarray(y * row, y * row + TONE_W * 4), y * TONE_W * 4);
        w.done(gone ? null : out);
        readToneNow();
      },
      () => {
        toneReading = false;
        w.done(null);
        readToneNow();
      },
    );
  };
  const readTone = (u0: number, v0: number, u1: number, v1: number): Promise<Float32Array | null> =>
    new Promise<Float32Array | null>((done) => {
      if (gone) {
        done(null);
        return;
      }
      toneWanted?.done(null);
      toneWanted = { rect: [u0, v0, u1, v1], done };
      readToneNow();
    });
  const readDepth = (u: number, v: number): Promise<DepthHit | null> =>
    new Promise<DepthHit | null>((done) => {
      if (gone) {
        done(null);
        return;
      }
      wanted?.done(null);
      wanted = { u, v, done };
      readPick();
    });
  let warmed = false;

  /** three's pipeline cache (Renderer._pipelines): its render path asks for a pipeline with no promise list (made
   *  at once, a stall at first sight); given a list it makes the pipeline asynchronously and pushes its promise. */
  type PipeCache = { getForRender: (ro: unknown, promises?: Promise<unknown>[] | null) => unknown; updateForRender: (ro: unknown) => void; caches: Map<string, unknown> };
  const pipes = (renderer as unknown as { _pipelines?: PipeCache })._pipelines;
  /** ms spent in compile: drawing the unseen frame (the shaders built on this thread), and waiting for the GPU's pipelines */
  const compileMs = { build: 0, wait: 0 };
  const compile = async (before: () => void, after?: () => void, steps?: { pre?: () => void; only?: boolean }): Promise<number> => {
    const pre = steps?.pre;
    const only = !!steps?.only;
    const n0 = pipes?.caches.size ?? 0;
    if (!pipes || typeof pipes.getForRender !== 'function' || typeof pipes.updateForRender !== 'function') {
      pre?.();
      return 0;
    }
    const pending: Promise<unknown>[] = [];
    pipes.updateForRender = (ro: unknown): void => {
      pipes.getForRender(ro, pending);
    };
    let t0 = performance.now();
    const next = changing;
    try {
      if (pre) {
        pre();
        t0 = performance.now();
      }
      if (!only) before();
      if (only) {
        /* the hooks' draws alone */
      } else if (next) {
        // the antialias being changed to: its frame drawn with the materials as it needs them, then put back as
        // the frame in force needs them (their cache keys go back to what its pipelines were made with)
        coverFor(next.aa);
        next.targets.ensure(scale);
        next.lens?.pipeline.render();
        next.pipeline.render();
        next.targets.tick(scale, frameId(), false);
        coverFor(current);
      } else {
        adopt();
        targets.ensure(scale);
        lens?.pipeline.render();
        pipeline.render();
        targets.tick(scale, frameId(), false);
        // before the first frame shown (the reveal's compile): the next tiers' targets made whole now (targets.ts)
        if (shot.frame === -1) targets.primeAll(scale);
        // and the tone read's pipeline made with the rest (asynchronously, as these are), not at the page's first read
        // after the intro's hand-over, where its compile held a frame (Mallorca, November 6: 100 to 217 ms)
        if (toneWarm && !toneQuad) {
          const tone = ensureTone();
          const was = renderer.getRenderTarget();
          renderer.setRenderTarget(tone.target);
          tone.quad.render(renderer);
          renderer.setRenderTarget(was);
        }
        // and the depth pick's (speed build, lever 3: the first frame's pick made it on the page's thread); drawn into
        // its own 1x1 target, which is read only on a request. ?warmpipes=off: not
        if (WARM_PIPES) {
          const pick = ensurePick();
          const was = renderer.getRenderTarget();
          renderer.setRenderTarget(pick.target);
          pick.quad.render(renderer);
          renderer.setRenderTarget(was);
        }
      }
    } finally {
      delete (pipes as Partial<PipeCache>).updateForRender;
      after?.();
    }
    // that frame was drawn to the canvas: draw the one in force over it, so it is never shown
    if (next && !only) pipeline.render();
    const t1 = performance.now();
    await Promise.allSettled(pending);
    compileMs.build += t1 - t0;
    compileMs.wait += performance.now() - t1;
    return pipes.caches.size - n0;
  };

  /** Put a prepared antialias in force (Frame.setAntialias). */
  const commit = (next: NonNullable<typeof changing>): void => {
    const was = { scenePass, pipeline, post, lens, targets };
    current = next.aa;
    ({ scenePass, pipeline, post, lens, targets } = next);
    coverFor(current);
    // the pick's quad reads the old pass's depth: made again at the next read
    pickMaterial?.dispose();
    pickMaterial = null;
    pickQuad = null;
    toneMaterial?.dispose();
    toneMaterial = null;
    toneQuad = null;
    shot.w = 0;
    warmed = false;
    drop(was);
  };
  let switching: Promise<void> | null = null;
  const setAntialias = (aa: Antialias, compileAll: () => Promise<unknown>, cov: Coverage = coverageMode): Promise<void> => {
    if (cov !== coverageMode) {
      // (for measuring: the materials made again at the next frame, on this thread)
      giveBack();
      coverageMode = cov;
      adopt();
    }
    const run = async (): Promise<void> => {
      // a later call wins: what is asked last when a compile ends is put in force, or prepared next
      while (!gone && wantedAA !== current) {
        const mine = { aa: wantedAA, ...build(wantedAA) };
        changing = mine;
        try {
          await compileAll();
        } finally {
          changing = null;
        }
        if (!gone && mine.aa === wantedAA) commit(mine);
        else drop(mine);
      }
    };
    wantedAA = aa;
    if (!switching) switching = run().finally(() => (switching = null));
    return switching;
  };
  let wantedAA = current;

  return {
    get antialias() {
      return current;
    },
    setAntialias,
    adopt,
    compile,
    compileMs,
    prepareLens: () => {
      if (lensWanted) return;
      lensWanted = true;
      if (!lens) lens = lensOutput(current, scenePass);
    },
    setLens: (l) => {
      lensOn = l !== null && l.k !== 0;
      if (!l || !lensOn) return;
      if (!lensWanted) {
        lensWanted = true;
        lens = lensOutput(current, scenePass);
      }
      lensK.value = l.k;
      lensShown.value.set(l.shown[0], l.shown[1], l.shown[2], l.shown[3]);
      lensDrawn.value.set(l.drawn[0], l.drawn[1], l.drawn[2], l.drawn[3]);
    },
    get scale() {
      return scale;
    },
    setScale: (sc) => {
      if (!(sc > 0) || sc === scale) return;
      scale = sc;
      sceneScales.set(renderer, sc);
      scenePass.setResolutionScale(sc);
      changing?.scenePass.setResolutionScale(sc);
      uUp.value = sc < 1 && upscaleOn ? 1 : 0;
      uDown.value = sc > 1 ? 1 : 0;
    },
    render: () => {
      if (uUp.value) sceneSize(renderer, uSize.value);
      if (uDown.value) {
        renderer.getDrawingBufferSize(canvasPx);
        uQuarter.value.set(0.25 / Math.max(1, canvasPx.x), 0.25 / Math.max(1, canvasPx.y));
      }
      targets.ensure(scale);
      (lensOn && lens ? lens.pipeline : pipeline).render();
      targets.tick(scale, frameId(), true);
      // the camera this frame was drawn with, for a depth read before the next one (two matrix copies)
      shot.world.copy(camera.matrixWorld);
      shot.projInv.copy(camera.projectionMatrixInverse);
      const persp = camera as Camera & { near?: number; far?: number };
      shot.near = persp.near ?? 0.1;
      shot.far = persp.far ?? 1000;
      shot.gl = camera.coordinateSystem === WebGLCoordinateSystem && renderer.reversedDepthBuffer !== true;
      renderer.getDrawingBufferSize(drawingBuffer);
      shot.w = drawingBuffer.x;
      shot.h = drawingBuffer.y;
      shot.frame = frameId();
      if (toneWanted) readToneNow();
      if (wanted) readPick();
      else if (!warmed) {
        // the read's pipeline is made once, at the first frame, so a gesture's first read is not slowed by it
        warmed = true;
        void readDepth(0.5, 0.5);
      }
    },
    readDepth,
    readTone,
    setAspect: (a) => {
      aspect.value = a;
    },
    setVoid: (e, centre = VOID_CENTRE, corner = VOID_CORNER) => {
      const mid = VOID_MID.map((t, c) => corner[c] + (centre[c] - corner[c]) * t);
      [centre, mid, corner].forEach((c, i) => stops[i].value.fromArray(beforeToneMapping(c as number[], e)));
    },
    dispose: () => {
      gone = true;
      sceneScales.delete(renderer);
      wanted?.done(null);
      wanted = null;
      pickMaterial?.dispose();
      pickTarget?.dispose();
      toneWanted?.done(null);
      toneWanted = null;
      toneMaterial?.dispose();
      toneTarget?.dispose();
      drop({ scenePass, pipeline, post, lens, targets });
      if (changing) drop(changing);
      changing = null;
      giveBack();
      voidNode.dispose();
      scene.backgroundNode = null;
    },
  };
}
