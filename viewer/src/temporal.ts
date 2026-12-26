// Temporal upscaling: the scene drawn small, one sample a pixel, and the picture built up over frames at the canvas's size.
//
// Each frame the camera is moved by a part of a pixel (a Halton pattern), so over a few frames the small picture's samples
// fall all over each of the canvas's pixels. The resolve keeps what earlier frames saw, follows it as the camera moves, and
// adds this frame's samples to it. At rest that is more samples a pixel than 4x MSAA takes, of the shading as well as the
// edges, for a quarter to a half of the pixels drawn.
//
// What it follows is the camera, from the depth drawn, and what tells of its own steps (WHAT MOVES). Other things that
// move by themselves (leaves, water, birds) are caught by four tests instead, so no material has to know:
//
//   the range       what was kept has to lie within the colours round the pixel now (their mean and spread, Salvi 2016);
//                   what does not is pulled to that range, and trusted less from then on, so a changed pixel is this
//                   frame's within a frame or two;
//   what was hidden a point that something nearer covered last frame has no past, and starts again;
//   what came       a pixel whose own sample is now nearer or farther than all four round it were last frame has something
//                   new in it, or has lost what it had, and starts again;
//   the weight      the past weighs as many samples as it holds, up to a most that falls with the speed of the picture.
//
// WHAT MOVES. Water changes within its own range of colours, so no test above sees it, and an average of many frames of
// ripples is a flat blue. A material that moves by itself may say so in the alpha it leaves in the scene's picture: 1 is
// still, under a half or over one and a half moves (markMoving does it to a material), and where it moves the past weighs `movers` samples at
// most. That is a handful of frames: smooth edges, and ripples that are this moment's.
// People and cars go too far in a frame for that: their past is not under them any more. They say how far they went (motion.ts), are looked for where
// they were, and keep as long a past as what stands still under a camera that moves. At an outline what counts is the step of the nearest thing there.
//
// FLICKER. A rail thinner than a sample is hit in one frame and missed in the next, and in the frames that miss it nothing
// round the pixel has its colour: held to the range alone, its past is pulled away and the rail goes, or breaks into dots. So
// each pixel also keeps a credit, and with it the past is believed through the misses. It is earned by coming back: each time
// the range holds the pixel's past beside something else again after a frame that missed it. A rail comes back every few
// frames and has its credit in ten or so; it falls slowly in the frames between. What passes by comes once, and leaves no
// trail; and speckled ground, a little out of range in many frames, is not counted as missed (MISS), or whatever crossed it
// would leave one. (To December 22 credit was earned in any frame that held the past, and lost at the first miss: a third of
// the test scene's rail posts were not there, and the cracks in Abisko's ice were rows of dots.)
//
// STILL. What `shade` lays over the picture (a photo, over water or leaves) does not move with what is under it. The alpha it
// gives back says how much of the pixel that is: over a half, and the pixel is a still one whatever the scene said.
//
// LONG EXPOSURES. shutter.ts shows the mean of many frames, drawn with the camera moved about in each, which is where their edges
// come smooth. That mean is not this frame's samples, and has no place in the pixel but its middle: begin's `averaged`.
//
// It stands alone, like finish.ts: three's WebGPURenderer on either backend, a pass() node with one sample, a camera.
//
//   const temporal = makeTemporal(scenePass, camera, { shade: (c, at) => vec4(finish.apply(c, at).rgb, 0) });
//   scenePass.contextNode = temporal.context;             // the materials' detail for the canvas's pixels (PIXEL SHARE)
//   pipeline.outputNode = renderOutput(temporal.picture(screenUV));
//   ... each frame: temporal.begin(renderer, width, height); pipeline.render(); temporal.end();
//
// `width` and `height` are the scene pass's own. begin() moves the camera's projection (whatever made it: an off-centre one
// keeps its crop) and end() puts it back exactly, so nothing outside the frame sees the pattern, and the picture that comes
// out is the unmoved camera's: a photograph laid over it lines up as over a plain frame.
//
// PIXEL SHARE. Materials choose their textures' level, and fade what is finer than a pixel, by derivatives across the pixels
// drawn. Drawn at half the canvas's size they would choose the half-size picture's detail, and no resolve can bring back
// what was never drawn. So inside the pass every derivative (dFdx, dFdy, fwidth) is given for the canvas's pixel, and every
// texture read that picks its own level is biased the same.
//
// SHOWN LATER. A picture of the world may take several of the screen's frames (pieces.ts). Until the next is whole the last one is shown from where the camera
// has gone since: each pixel looks along its own ray for what stood there, by the distances of that last picture, and what went by itself (motion.ts) is
// shown as far on as it will have gone. `late` says from where and how much later; `ahead` draws the passes without showing anything; `held` shows without
// drawing them. What nobody saw, beside a post as one passes it, is made up from what lies next to it.
//
// Passes, drawn once a frame before the output: `lit` (the scene's colour, shaded, with the log of its distance in alpha; the
// scene pass's size, this frame's and the last's) and `resolve` (the canvas's size, this frame's and the last's, and beside
// each two bytes a pixel: the samples it holds and its credit).
import {
  AddEquation,
  ContextNode,
  CustomBlending,
  HalfFloatType,
  LinearFilter,
  MathNode,
  Matrix4,
  NearestFilter,
  NoBlending,
  NormalBlending,
  NodeMaterial,
  NodeUpdateType,
  OneFactor,
  OneMinusSrcAlphaFactor,
  QuadMesh,
  RGBAFormat,
  RGFormat,
  RenderTarget,
  RendererUtils,
  SrcAlphaFactor,
  TempNode,
  TextureNode,
  UnsignedByteType,
  Vector2,
  Vector4,
  ZeroFactor,
  type Camera,
  type Material,
  type NodeFrame,
  type PassNode,
  type PerspectiveCamera,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import { FOLLOWED, beyond, further, last as before, packed, reach, unpacked } from './motion';
import { Fn, If, Loop, abs, bool, context, cos, dot, exp, exp2, float, floor, fract, int, ivec2, length, log2, max, min, mix, output, outputStruct, property, screenCoordinate, screenUV, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface TemporalSpec {
  /** The most samples the past weighs with the picture at rest. Default 24. */
  still?: number;
  /** ... and with it moving by eight of the canvas's pixels a frame or more. Default 8. */
  moving?: number;
  /** ... and where the material says it moves by itself (WHAT MOVES). Default 2.5. */
  movers?: number;
  /** How far from the mean of the colours round a pixel its past may lie, in their standard deviations. Default 1. */
  range?: number;
  /** 0..1: how much a past that had to be pulled into range is distrusted from then on. Default 1. */
  doubt?: number;
  /** 0..1: how much of a past out of range is kept where the pixel is known to come and go (FLICKER). Default 1. */
  flicker?: number;
  /** 0..1: how much of its past a pixel forgets when something comes to it or leaves it. Default 1. */
  moved?: number;
  /** Sharpening of the picture shown, 0 for none. Default 0.35. */
  sharpen?: number;
}
export const TEMPORAL_DEFAULTS: Required<TemporalSpec> = { still: 24, moving: 8, movers: 2.5, range: 1, doubt: 1, flicker: 1, moved: 1, sharpen: 0.35 };

export interface Temporal {
  /** The picture at `at` (0..1, from the top left), linear scene colour. */
  picture: (at: N) => N;
  /** For the scene pass's contextNode (PIXEL SHARE). */
  readonly context: N;
  /** 0..1, another each frame: for a material or a pass whose noise should average out over the frames. */
  readonly phase: { value: number };
  /** Before the frame is drawn: move the camera within the pixel. `width` and `height` are the scene pass's, pixels. */
  begin: (renderer: WebGPURenderer, width: number, height: number, averaged?: boolean) => void;
  /** After it: the camera as it was. */
  end: () => void;
  /** How far beside its place a pixel's sample lies that was worked out in an earlier frame, in the scene pass's pixels, right and down (reuse.ts). Set before the first frame. */
  aside: ((pixel: N) => N) | null;
  /** Forget the past (a cut, a frame drawn unseen): the next frame starts again. */
  reset: () => void;
  /** The built-up picture is shown and nothing drawn anew (SHOWN LATER). */
  held: boolean;
  /** Draw what is made of the scene's pass now, and not at the next picture: first its light, then what is built up. */
  ahead: { lit: (renderer: WebGPURenderer) => void; resolve: (renderer: WebGPURenderer) => void };
  /** Show the last picture from where `from` stands now, `steps` times as far on as what moves went in it. Null: as it was drawn. */
  late: (from: PerspectiveCamera | null, steps?: number) => void;
  /** How far the camera is from where the picture shown was seen: metres, and the turn in radians. */
  away: (camera: PerspectiveCamera) => { metres: number; turn: number };
  /** how far the window reaches out over the edge of the picture that is shown, seen from here, in halves of its width or height: 0 where all of it lies within */
  over: (camera: PerspectiveCamera) => number;
  /** Metres off the eye within which all goes with the eye, as one's own hands on the bars do, 0 for none. */
  own: number;
  /** The most pixels the built-up picture keeps (none unless set): past it the picture shown is drawn from a smaller one.
   *  For a weak machine behind a large screen. Its targets are made again at the next frame, and the past with them. */
  most: number;
  /** Frames drawn since the past was last forgotten. */
  readonly frames: number;
  /** Frames after which a picture at rest has settled, for a page that stops drawing. */
  readonly settle: number;
  readonly set: (spec: TemporalSpec) => void;
  readonly spec: Required<TemporalSpec>;
  dispose: () => void;
}

// ---- PIXEL SHARE: three's derivative and texture nodes, given the canvas's pixel where their pass asks for it
type Builder = { context: { pixelShare?: { share: N; bias: N } }; shaderStage: string | null; format: (s: string, from: string, to: string) => string; isUnfilterable?: (t: Texture) => boolean };
let patched = false;
function patchNodes(): void {
  if (patched) return;
  patched = true;
  const M = MathNode as unknown as { DFDX: string; DFDY: string; FWIDTH: string; prototype: { generate: (b: Builder, out: string) => string } };
  const generate = M.prototype.generate;
  M.prototype.generate = function (this: { method: string; getNodeType: (b: Builder) => string }, b: Builder, out: string): string {
    const ask = b.context.pixelShare;
    if (!ask || b.shaderStage !== 'fragment' || (this.method !== M.DFDX && this.method !== M.DFDY && this.method !== M.FWIDTH)) return generate.call(this, b, out);
    const type = this.getNodeType(b);
    return b.format(`( ${generate.call(this, b, type)} * ${ask.share.build(b, 'float')} )`, type, out);
  } as typeof generate;
  type Snippet = (b: Builder, property: string, uv: string, level: string | null, bias: string | null, depth: string | null, compare: string | null, grad: string[] | null, gather: string | null, ...rest: unknown[]) => string;
  const T = TextureNode.prototype as unknown as { generateSnippet: Snippet };
  const snippet = T.generateSnippet;
  T.generateSnippet = function (this: { sampler: boolean; value: Texture & { isDepthTexture?: boolean } }, b, property, uv, level, bias, depth, compare, grad, gather, ...rest) {
    const ask = b.context.pixelShare;
    const own = !level && !compare && !grad && !gather && this.sampler !== false;
    const biased = ask && own && b.shaderStage === 'fragment' && !this.value.isDepthTexture && this.value.generateMipmaps !== false && !b.isUnfilterable?.(this.value);
    const with_ = biased ? (bias ? `( ${bias} + ${ask.bias.build(b, 'float')} )` : (ask.bias.build(b, 'float') as string)) : bias;
    return snippet.call(this, b, property, uv, level, with_, depth, compare, grad, gather, ...rest);
  };
}

/**
 * A repair for three r186's shader building. A block of its own (each If's body: IsolateNode under a ContextNode) is set up in a
 * cache of its own, but the context handed what it built back to be set up again outside that cache, so an If inside an If was built
 * twice, one inside that four times, and so on. It is already built, so there is nothing to hand back. three r188 has a change to the
 * same effect: this goes with it.
 */
export function buildBlocksOnce(): void {
  if (once) return;
  once = true;
  const proto = ContextNode.prototype as unknown as { node: { isIsolateNode?: boolean }; setup: (builder: unknown) => unknown };
  const setup = proto.setup;
  proto.setup = function (this: typeof proto, builder) {
    const built = setup.call(this, builder);
    return this.node.isIsolateNode === true ? null : built;
  };
}
let once = false;

/** What detail materials draw, as a share of a pixel: in a picture of many frames to keep, and in the running one, which holds fewer. */
const CRISP = { kept: 0.5, live: 0.7 };

/** The Halton sequence's nth term in a base, 0..1. */
const halton = (n: number, base: number): number => {
  let f = 1;
  let r = 0;
  for (let i = n; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r;
};

/** The camera's places within the pixel, -0.5 to 0.5, their middle on the pixel's (the Halton terms alone lean to one side
 *  by a few hundredths, and the picture would with them). */
const centred = (n: number): [number, number][] => {
  const at = Array.from({ length: n }, (_, i): [number, number] => [halton(i + 1, 2), halton(i + 1, 3)]);
  const mid = [0, 1].map((k) => at.reduce((sum, p) => sum + p[k], 0) / n);
  return at.map((p) => [p[0] - mid[0], p[1] - mid[1]]);
};

/** Draws the passes once a frame, before whatever reads the picture. */
class TemporalPasses extends TempNode {
  static get type(): string {
    return 'TemporalPasses';
  }
  readonly draw: (renderer: WebGPURenderer) => void;
  held = false;
  constructor(draw: (renderer: WebGPURenderer) => void) {
    super('float');
    this.draw = draw;
    (this as unknown as { updateBeforeType: string }).updateBeforeType = NodeUpdateType.FRAME;
  }
  override updateBefore(frame: NodeFrame): boolean | undefined {
    if (this.held) return false;
    this.draw((frame as unknown as { renderer: WebGPURenderer }).renderer);
  }
  override setup(): N {
    return float(1);
  }
}

/** How many places are looked at for what lies past the edge of the last picture. */
const SOFT = 16;
/** Where beside a thing to look for what is behind it, and how far off, of the way that things near by have gone. */
/** corners and middles of a window's edges */
const RIM = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]] as const;
const BESIDE = [0.25, 0.7, 1.5].map((r) => [[1, 0, r], [-1, 0, r], [0, 1, r], [0, -1, r]] as const);
/** Where round a pixel to look for somebody who will have come to it, pixels. */
const AROUND = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [9, 0], [-9, 0], [18, 0], [-18, 0]] as const;
/** Added to the log of the distance of what moves before its sign is turned: over 14, the log of the nearest distance. */
const MOVED_BY = 16;
const farOf = (a: N): N => a.lessThan(-15).select(a.negate().sub(MOVED_BY), a);
/** The memory keeps the steps of what moves too: pixels, finer the shorter, 50 at the most, times `reach` (motion.ts). */
const SAID = FOLLOWED;
/** What somebody going by has just uncovered is a mean of what lies behind them. `?trail=off`: a copy of what is next to it */
const TRAIL = typeof location === 'undefined' || new URLSearchParams(location.search).get('trail') !== 'off';
const FAR_STEP = 50;
const inBytes = (step: N): N => sqrt(abs(step).div(reach.now.mul(FAR_STEP)).min(1)).mul(step.sign()).mul(127 / 255).add(128 / 255);
const ofBytes = (two: N): N => {
  const n: N = two.sub(128 / 255).mul(255 / 127).toVar();
  return n.mul(abs(n)).mul(reach.shown).mul(FAR_STEP);
};
/**
 * Whoever will have come from farther than AROUND looks. For squares of the picture, TILE pixels a side: the longest step told of within one; and then for each
 * square the nearest of those whose way within the next AHEAD steps leads through it, from SEEK squares off at the most.
 */
const TILE = 24, SEEK = 12, AHEAD = 2.5, SLOW = 6;
const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** The log of a distance nothing has: the sky's. */
const SKY = 40;
const SKY_FROM = 35;
/** How many pixels the past of what is seen beside an edge may lie from the edge's before each is looked for by itself. */
const APART = 3;
/** The least a frame's sample is worth to a pixel of something that moves, however far off its middle it fell. */
const MOVER_WORTH = 0.6;
/** The most samples a pixel's byte can hold. */
const MOST = 40;
/** A pixel's credit in its byte: its lower half, and the upper one from a miss until something is there again. */
const CREDIT = 255 / 126;
const MISSED = 128 / 255;
/** What was kept is missed where it lies this many deviations out: speckled ground is a little out in many frames, and is no rail. */
const MISS = 2.5;
/** The credit a pixel earns when what it kept is back after a miss. */
const RETURN = float(0.25);

type Marked = NodeMaterial & { outputNode: N };
/**
 * Have a material say that it moves (WHAT MOVES), and give back how it was. One that is blended over the picture takes the
 * alpha under it down by its own; one that is not writes 2, in the scene's pass alone. So under 1 the alpha is how much of what stands
 * in the depth shows through whatever hangs before it, and finish.ts shades the corners of no more than that. A
 * material whose blending is its own business (additive, multiplied) is left alone. Where only some of what it draws moves,
 * `userData.moves` says how much of it, 0 to 1. `userData.step` is how far it went, for motion.ts; `userData.under`: glass on something that tells its
 * step, which leaves standing what that says.
 */
export function markMoving(material: Material): (() => void) | null {
  const m = material as Marked;
  if (m.transparent) {
    if (m.userData.tells) return null; // (it draws nothing but how far it went)
    if (m.blending !== NormalBlending && m.blending !== CustomBlending) return null;
    // light in the air (casters.ts `adds`) hides nothing: its whole square would else count as see-through, and shade be left out of it
    // (and so does a shade lying on the ground: `lies`)
    if (m.userData.adds || m.userData.lies) return null;
    const under = FOLLOWED && m.userData.under === true;
    const was = { blending: m.blending, blendSrc: m.blendSrc, blendDst: m.blendDst, blendEquation: m.blendEquation, blendSrcAlpha: m.blendSrcAlpha, blendDstAlpha: m.blendDstAlpha, blendEquationAlpha: m.blendEquationAlpha };
    if (m.blending === NormalBlending) {
      m.blendSrc = m.premultipliedAlpha ? OneFactor : SrcAlphaFactor;
      m.blendDst = OneMinusSrcAlphaFactor;
      m.blendEquation = AddEquation;
    }
    m.blendSrcAlpha = ZeroFactor;
    m.blendDstAlpha = under ? OneFactor : OneMinusSrcAlphaFactor;
    m.blendEquationAlpha = AddEquation;
    m.blending = CustomBlending;
    m.needsUpdate = true;
    return () => {
      Object.assign(m, was);
      m.needsUpdate = true;
    };
  }
  if (m.isNodeMaterial !== true) return null;
  const was = m.outputNode;
  // (in the scene's pass alone, known by its context: the lake's mirror reads this alpha as what stands before the sky)
  const own: N = was ?? output;
  m.outputNode = (Fn as N)((builder: Builder) => (builder.context.pixelShare ? vec4(own.rgb, FOLLOWED && m.userData.step ? packed(m.userData.step as N) : m.userData.moves ? float(1).add(m.userData.moves as N) : 2) : own))();
  m.needsUpdate = true;
  return () => {
    m.outputNode = was;
    m.needsUpdate = true;
  };
}

/** The alpha of what knows its own shade: over 1, for nothing shows through it, and under 1.5, for it does not move. */
export const OWN_SHADE = 1.25;
/**
 * Have a material say in the scene's pass that its corners are shaded already. A crown is: every leaf in it carries how much sky is left to it, counted
 * among all the others (crowns.py). Shaded again by what is seen before it in the picture, a tree in a house's shadow went black.
 */
export function keepsOwnShade(material: Material): void {
  const m = material as Marked, own: N = m.outputNode ?? output;
  m.outputNode = (Fn as N)((builder: Builder) => (builder.context.pixelShare ? vec4(own.rgb, OWN_SHADE) : own))();
}

/** Have a material say in the scene's pass how many times farther off than itself it is what one sees through it: a room behind its panes (motion.ts). */
export function seesBeyond(material: Material, times: N): void {
  const m = material as Marked, own: N = m.outputNode ?? output;
  m.outputNode = (Fn as N)((builder: Builder) => (builder.context.pixelShare ? vec4(own.rgb, beyond(times)) : own))();
}

export function makeTemporal(scenePass: PassNode, camera: Camera, options: { shade?: (colour: N, at: N) => N; spec?: TemporalSpec } = {}): Temporal {
  patchNodes();
  let aside: ((pixel: N) => N) | null = null;
  const spec: Required<TemporalSpec> = { ...TEMPORAL_DEFAULTS, ...options.spec };
  const target = (name: string, filter: typeof LinearFilter | typeof NearestFilter): RenderTarget => {
    const t = new RenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = `temporal ${name}`;
    return t;
  };
  const lit = [target('lit a', NearestFilter), target('lit b', NearestFilter)];
  const kept = ['a', 'b'].map((k) => {
    const t = new RenderTarget(1, 1, { count: 2, type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.textures[0].name = `temporal picture ${k}`;
    t.textures[1].name = `temporal memory ${k}`;
    t.textures[1].type = UnsignedByteType;
    t.textures[1].format = SAID ? RGBAFormat : RGFormat;
    t.textures[1].minFilter = t.textures[1].magFilter = NearestFilter;
    return t;
  });

  const uIn = uniform(new Vector2(1, 1));
  const uOut = uniform(new Vector2(1, 1));
  /** the sample's place in its pixel, from the middle, in the scene pass's pixels (right and down) */
  const uJitter = uniform(new Vector2(0, 0));
  const uJitterWas = uniform(new Vector2(0, 0));
  /** the unmoved projection: P00, P11 and the off-centre terms */
  const uProj = uniform(new Vector4(1, 1, 0, 0));
  const uNF = uniform(new Vector2(0.1, 1000));
  const uScheme = uniform(1);
  /** this frame's view space to the last frame's clip space */
  const uBack = uniform(new Matrix4());
  /** 0: no past at all; 1: a past; 2: and the last frame's distances at this size */
  /** the size of the picture kept from the last frame: another than this one's when the governor has just changed the sharpness. It is read all the same: begun anew, every edge stood in steps for a quarter of a second */
  const uHad = uniform(new Vector2(1, 1));
  const uPast = uniform(0);
  const uExposure = uniform(1);
  /** metres off the eye within which all goes with the eye: one's own hands on the bars */
  const uOwn = uniform(0);
  const uShare = uniform(1);
  const uBias = uniform(0);
  const uPhase = uniform(0);
  const u = { still: uniform(spec.still), moving: uniform(spec.moving), movers: uniform(spec.movers), range: uniform(spec.range), doubt: uniform(spec.doubt), flicker: uniform(spec.flicker), sharpen: uniform(spec.sharpen), moved: uniform(spec.moved) };

  const material = (name: string, node: N, outputs: N = null): QuadMesh => {
    const m = new NodeMaterial();
    m.name = `temporal ${name}`;
    if (outputs) {
      m.colorNode = node;
      m.outputNode = outputs;
    } else m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    const q = new QuadMesh(m);
    q.name = `temporal ${name}`;
    return q;
  };

  // ---- lit: the scene's colour as the finish leaves it, and how far it is
  const depthNode: N = scenePass.getTextureNode('depth');
  const colourNode: N = scenePass.getTextureNode('output');
  const litQ = material(
    'lit',
    (Fn(() => {
      const c: N = colourNode.sample(screenUV);
      const done: N = options.shade ? options.shade(c, screenUV).toVar() : vec4(c.rgb, 0);
      const d: N = depthNode.sample(screenUV).x;
      const near = uNF.x;
      const far = uNF.y;
      const reversed = near.mul(far).div(far.sub(near).mul(d).add(near));
      const plain = near.mul(far).div(far.sub(far.sub(near).mul(d)));
      const log = near.mul(exp2(log2(far.div(near)).mul(d)));
      const z: N = uScheme.equal(1).select(reversed, uScheme.equal(2).select(log, plain));
      const none = uScheme.equal(1).select(d.lessThanEqual(1e-7), d.greaterThanEqual(1 - 1e-7));
      // (max with 0 first: a NaN from a material becomes 0 here and does not spread)
      const far1: N = none.select(float(SKY), log2(max(z, 1e-4))).toVar();
      // (what is seen through a pane is as far off as it seems, and not as far as the pane: motion.ts)
      const behind = further(c.a), beside: N = behind.said.toVar();
      If(beside, () => { far1.addAssign(behind.by); });
      // (what moves: the distance under zero, shifted so that its own sign is not lost)
      return vec4(min(max(done.rgb, vec3(0)), vec3(512)), c.a.lessThan(0.5).or(c.a.greaterThan(1.5)).and(beside.not()).and(done.a.lessThan(0.5)).select(far1.add(MOVED_BY).negate(), far1));
    }) as N)(),
  );

  // ---- the resolve
  const litNow: N = texture(lit[0].texture);
  const litWas: N = texture(lit[1].texture);
  const past: N = texture(kept[1].textures[0]);
  const memory: N = texture(kept[1].textures[1]);
  /** A colour with its brightness bounded (Karis 2013), so one glint does not outweigh every other sample; and back. */
  const squeeze = (c: N): N => c.div(dot(c, LUMA).mul(uExposure).add(1));
  const open = (c: N): N => c.div(max(float(1).sub(dot(c, LUMA).mul(uExposure)), 1 / 512));
  const seen: N = property('vec4');
  const noted: N = property('vec4');
  const resolveQ = material(
    'resolve',
    (Fn(() => {
      const at: N = screenUV;
      // where this pixel's middle falls among the samples: texel m's sample is at m + 0.5 + the jitter
      const p: N = at.mul(uIn).sub(uJitter).toVar();
      const base: N = floor(p).toVar();
      const f: N = p.sub(base).sub(0.5).toVar();
      const last: N = ivec2(uIn).sub(1);
      // (from the place its sample was worked out for)
      const from0: N = aside ? f.sub(aside((ivec2(base) as N).clamp(ivec2(0), last))).toVar() : f;
      const taps: { x: number; y: number; c: N }[] = [];
      const m1: N = vec3(0).toVar();
      const m2: N = vec3(0).toVar();
      const lo: N = vec3(1e6).toVar();
      const hi: N = vec3(0).toVar();
      const z: N = float(SKY).toVar();
      const own: N = float(SKY).toVar();
      const moves: N = bool(false).toVar();
      const who: N = ivec2(base).toVar();
      const goes: N = bool(false).toVar();
      const led: N = bool(false).toVar();
      const gone: N = vec2(0).toVar();
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          const here: N = (ivec2(base).add(ivec2(x, y)) as N).clamp(ivec2(0), last).toVar();
          const s: N = litNow.load(here).toVar();
          const c: N = squeeze(s.rgb).toVar();
          taps.push({ x, y, c });
          m1.addAssign(c);
          m2.addAssign(c.mul(c));
          lo.assign(min(lo, c));
          hi.assign(max(hi, c));
          const d: N = farOf(s.a).toVar();
          if (FOLLOWED)
            If(d.lessThan(z), () => {
              who.assign(here);
              goes.assign(s.a.lessThan(-15));
            });
          z.assign(min(z, d));
          if (!x && !y) {
            own.assign(d);
            moves.assign(s.a.lessThan(-15));
          }
        }

      // where the nearest thing here was in the last frame
      const past1 = (far: N): { clip: N; was: N } => {
        const none: N = far.greaterThan(SKY_FROM), off: N = none.select(float(1), exp2(far));
        const view: N = (vec3 as N)(at.x.mul(2).sub(1).add(uProj.z).div(uProj.x).mul(off), float(1).sub(at.y.mul(2)).add(uProj.w).div(uProj.y).mul(off), off.negate());
        const clip: N = uBack.mul(vec4(view, none.select(float(0), float(1)))).toVar();
        return { clip, was: vec2(clip.x.div(clip.w).mul(0.5).add(0.5), float(0.5).sub(clip.y.div(clip.w).mul(0.5))).toVar() };
      };
      const { clip, was } = past1(z);
      // Whoever rides at an iron gate comes a metre nearer from one frame to the next, and what is seen between its bars was not where the bars were: followed with
      // them, a bridge across the river ran down the picture in streaks. Where the two ways part, each goes its own.
      If(goes.not().and(own.greaterThan(z.add(0.1))), () => {
        const mine = past1(own);
        If(length(mine.was.sub(was).mul(uOut)).greaterThan(APART), () => { z.assign(own); clip.assign(mine.clip); was.assign(mine.was); });
      });
      const sky: N = z.greaterThan(SKY_FROM).toVar();
      const dist: N = sky.select(float(1), exp2(z)).toVar();
      // ... and by how much it went there itself, where that is known
      if (FOLLOWED)
        If(goes, () => {
          const told = unpacked(colourNode.load(who).a);
          If(told.known, () => {
            was.subAssign(told.step.div(before.size));
            gone.assign(told.step);
            moves.assign(bool(false));
            led.assign(bool(true));
          });
        });
      If(sky.not().and(dist.lessThan(uOwn)), () => {
        was.assign(at);
        moves.assign(bool(false));
        led.assign(bool(true));
        gone.assign(vec2(0));
      });
      const speed: N = was.sub(at).mul(uOut).length().toVar();
      const held: N = float(0).toVar();
      const credit: N = float(0).toVar();
      const missed: N = bool(false).toVar();
      const old: N = vec3(0).toVar();
      If(uPast.greaterThan(0.5).and(clip.w.greaterThan(0)).and(was.x.greaterThan(0)).and(was.x.lessThan(1)).and(was.y.greaterThan(0)).and(was.y.lessThan(1)), () => {
        // five reads of a Catmull-Rom (Jimenez 2016): the past is read between its pixels as the camera moves, and a plain
        // bilinear read would blur it a little more every frame. At rest it reads the pixel itself.
        const q: N = was.mul(uHad);
        const t1: N = floor(q.sub(0.5)).add(0.5).toVar();
        const g: N = q.sub(t1).toVar();
        const g2: N = g.mul(g);
        const g3: N = g2.mul(g);
        const w0: N = g2.sub(g3.mul(0.5)).sub(g.mul(0.5)).toVar();
        const w1: N = g3.mul(1.5).sub(g2.mul(2.5)).add(1);
        const w2: N = g3.mul(-1.5).add(g2.mul(2)).add(g.mul(0.5)).toVar();
        const w3: N = g3.mul(0.5).sub(g2.mul(0.5)).toVar();
        const w12: N = w1.add(w2).toVar();
        const a: N = t1.sub(1).div(uHad).toVar();
        const b: N = t1.add(w2.div(w12)).div(uHad).toVar();
        const e: N = t1.add(2).div(uHad).toVar();
        const mid: N = past.sample(b).toVar();
        const own1: N = squeeze(mid.rgb).toVar();
        const least: N = own1.toVar();
        const top: N = own1.toVar();
        const sum: N = own1.mul(w12.x.mul(w12.y)).toVar();
        const all: N = w12.x.mul(w12.y).toVar();
        for (const [uv, w] of [
          [vec2(b.x, a.y), w12.x.mul(w0.y)],
          [vec2(a.x, b.y), w0.x.mul(w12.y)],
          [vec2(e.x, b.y), w3.x.mul(w12.y)],
          [vec2(b.x, e.y), w12.x.mul(w3.y)],
        ] as [N, N][]) {
          const c: N = squeeze(past.sample(uv).rgb).toVar();
          least.assign(min(least, c));
          top.assign(max(top, c));
          sum.addAssign(c.mul(w));
          all.addAssign(w);
        }
        // (held to the five reads: its overshoot would grow frame by frame where no range holds the past, a white line along a rail)
        old.assign(min(max(sum.div(all), least), top));
        const kept2: N = memory.sample(was).toVar();
        held.assign(kept2.x.mul(MOST));
        // (over a half: what was kept has been missed since it was last seen)
        missed.assign(kept2.y.greaterThan(0.5));
        credit.assign(missed.select(kept2.y.sub(MISSED), kept2.y).mul(CREDIT).clamp(0, 1));
        // (credit is for what stands and comes and goes. Whoever walks would lend theirs to the ground they leave, and flecks of a coat would stay on it)
        if (FOLLOWED) credit.assign(led.select(float(0), credit));
        // hidden last frame: the farthest of the four samples there is still nearer than this
        If(uPast.greaterThan(1.5), () => {
          const c4: N = ivec2(floor(was.mul(uIn).sub(uJitterWas).sub(0.5)) as N);
          const far: N = float(0).toVar();
          const near: N = float(SKY).toVar();
          far.assign(-20);
          const stirs: N = moves.toVar();
          for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
            const said: N = litWas.load(c4.add(ivec2(x, y)).clamp(ivec2(0), last)).a.toVar();
            const d: N = farOf(said).toVar();
            stirs.assign(stirs.or(said.lessThan(-15)));
            far.assign(max(far, d));
            near.assign(min(near, d));
          }
          const wanted: N = sky.select(float(SKY_FROM), log2(max(clip.w, 1e-4)).sub(0.06));
          If(far.lessThan(wanted), () => {
            held.assign(0);
            credit.assign(0);
          });
          // something came or went: what is here now is nearer or farther than all four. An edge that stands does this too, as its samples shift, so it
          // counts only where one of them moves: what somebody has just walked past would start anew in every other frame, and stand in steps until it
          // had its credit. So would the outline of whoever is followed; their past was looked for where they were, and the range keeps out what isn't theirs.
          const mine: N = own.greaterThan(SKY_FROM).select(own, own.add(sky.select(float(0), log2(max(clip.w, 1e-4)).sub(z))));
          const came: N = mine.lessThan(near.sub(0.06)).or(mine.greaterThan(far.add(0.06)));
          held.mulAssign((FOLLOWED ? came.and(stirs).and(led.not()) : came).select(mix(float(1).sub(u.moved), float(1), smoothstep(float(0.6), float(0.95), credit)), float(1)));
        });
      });

      // the range
      const mean: N = m1.div(9).toVar();
      const spread: N = sqrt(max(m2.div(9).sub(mean.mul(mean)), vec3(0))).mul(u.range).add(1 / 1024).toVar();
      const from: N = old.sub(mean).toVar();
      const over: N = abs(from).div(spread);
      const most: N = max(max(over.x, over.y), over.z).toVar();
      const pulled: N = min(max(mean.add(from.div(max(most, 1))), lo), hi).toVar();
      const trust: N = moves.select(float(0), smoothstep(float(0.4), float(0.7), credit).mul(u.flicker)).toVar();
      const inside: N = mix(pulled, old, trust).toVar();
      const off: N = smoothstep(float(1), float(3), most).mul(float(1).sub(trust));
      const asked: N = held.toVar();
      held.mulAssign(float(1).sub(off.mul(u.doubt)));
      // (what is followed goes by the past that is left to it, or a spoke would be seen where samples fell on it and not between, as rows of dots)
      if (FOLLOWED) asked.assign(led.select(held, asked));

      // this frame's colour here: with no past a soft read of the samples round the pixel, with one only what falls in it
      const ratio: N = uOut.div(uIn).toVar();
      const fine: N = ratio.x.mul(ratio.x).mul(2.29).toVar();
      const fall: N = moves.select(float(1.8), mix(float(1.8), fine, smoothstep(float(0), float(4), asked))).toVar();
      const sum: N = vec3(0).toVar();
      const w: N = float(0).toVar();
      for (const t of taps) {
        const d: N = t.x || t.y ? vec2(t.x, t.y).sub(f) : from0;
        const k: N = exp(dot(d, d).mul(fall).negate()).toVar();
        sum.addAssign(t.c.mul(k));
        w.addAssign(k);
      }
      const now: N = sum.div(max(w, 1e-6)).toVar();
      // ... and what it is worth: a whole sample if one fell on the pixel's middle, little if none came near
      // (of what moves, never little: with so short a past, a glint would show in the pixels its samples fell on and not
      // between them, as rows of dots along the sea)
      const worth: N = exp(dot(from0, from0).mul(fine).negate()).clamp(moves.select(float(MOVER_WORTH), FOLLOWED ? led.select(mix(float(MOVER_WORTH), float(0.04), smoothstep(float(1), float(5), asked)), float(0.04)) : float(0.04)), 1).toVar();

      const holds: N = most.lessThan(1.5).and(dot(hi.sub(lo), LUMA).mul(uExposure).greaterThan(0.04));
      const earned: N = holds.select(credit.add(missed.select(RETURN, float(0))).min(1), credit.mul(0.95));
      held.assign(min(held, moves.select(u.movers, mix(u.still, u.moving, speed.div(8).clamp(0, 1)))));
      const total: N = held.add(worth).toVar();
      const c: N = held.lessThanEqual(0).select(now, mix(inside, now, worth.div(total)));
      seen.assign(vec4(open(c), 1));
      noted.assign(vec4(total.div(MOST).add(0.4 / 255), (FOLLOWED ? led.select(float(0), earned) : earned).div(CREDIT).add(most.greaterThan(MISS).or(missed.and(holds.not())).select(float(MISSED), float(0))), ...(SAID ? [inBytes(gone)] : [0, 1])));
      return vec4(0);
    }) as N)(),
    outputStruct(seen, noted),
  );

  // ---- the picture shown: the resolve's, sharpened by its difference from its four neighbours, less across an edge
  const shown: N = texture(kept[0].textures[0]);
  // (draw is below: the passes are asked for once a frame, long after)
  const ran: N = new TemporalPasses((renderer) => draw(renderer));
  const shownDeep: N = texture(lit[0].texture);
  const shownNote: N = texture(kept[0].textures[1]);
  /** 0: as it was drawn; 1: seen from elsewhere. The ray of a pixel now; how the picture was seen; from here to there and back. */
  const uLate = uniform(0);
  const uNow = uniform(new Vector4(1, 1, 0, 0));
  const uThen = uniform(new Vector4(1, 1, 0, 0));
  const uThere = uniform(new Matrix4());
  const uHere = uniform(new Matrix4());
  const uDeep = uniform(new Vector2(1, 1));
  const uSteps = uniform(0);
  // ---- who will have come from far: only for a picture that is shown later than it was drawn
  const tile = (name: string): RenderTarget => target(name, NearestFilter), [goers, comers] = SAID ? [tile('who goes'), tile('who comes')] : [null, null];
  const uTiles = uniform(new Vector2(1, 1));
  const goesQ = goers && material('who goes', (Fn(() => {
    const from: N = screenCoordinate.floor().mul(TILE).toVar(), most: N = float(SLOW).toVar(), out: N = vec4(0).toVar();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const p: N = ivec2(from.add(vec2((x + 0.5) * (TILE / 4), (y + 0.5) * (TILE / 4))).min(uOut.sub(1))).toVar(), s: N = ofBytes(shownNote.load(p).zw).toVar(), l: N = length(s).toVar();
      If(l.greaterThan(most), () => { most.assign(l); out.assign(vec4(s, farOf(shownDeep.load(ivec2(vec2(p).add(0.5).div(uOut).mul(uDeep))).a), 1)); });
    }
    return out;
  }) as N)());
  const comesQ = goers && material('who comes', (Fn(() => {
    const here: N = ivec2(screenCoordinate).toVar(), best: N = float(1e9).toVar(), out: N = vec4(0).toVar();
    Loop({ start: int(-SEEK), end: int(SEEK), condition: '<=', name: 'j' } as N, { start: int(-SEEK), end: int(SEEK), condition: '<=', name: 'i' } as N, (({ i, j }: N) => {
      const q: N = here.add(ivec2(i, j)).toVar();
      If(q.x.greaterThanEqual(0).and(q.y.greaterThanEqual(0)).and(q.x.lessThan(int(uTiles.x))).and(q.y.lessThan(int(uTiles.y))), () => {
        const s: N = texture(goers.texture).load(q).toVar();
        If(s.w.greaterThan(0.5).and(s.z.lessThan(best)), () => {
          const d: N = vec2(here.sub(q)).mul(TILE).toVar(), on: N = dot(d, s.xy).div(dot(s.xy, s.xy)).clamp(0, AHEAD), off: N = abs(d.sub(s.xy.mul(on)));
          If(max(off.x, off.y).lessThan(TILE), () => { best.assign(s.z); out.assign(s); });
        });
      });
    }) as N);
    return out;
  }) as N)());
  const quads = [litQ, resolveQ, ...(goesQ ? [goesQ, comesQ!] : [])];
  /** where in the picture that there is, 0..1 from the top left, to look for what is to be seen at `at` */
  const found = (at: N): { u: N; past: N; trail: N; mine: N; whose: N } => {
    const u: N = vec2(at).toVar();
    /** how far past the edge of that picture it lies, 0 within it */
    const past: N = vec2(0).toVar();
    /** where a mover has left: the way it came by, in the picture, and its step */
    const trail: N = vec2(0).toVar(), mine: N = vec2(0).toVar();
    /** what is wanted along it: nothing nearer than this many metres, and (below 0) only what goes along */
    const whose: N = float(0).toVar();
    If(uLate.greaterThan(0.5), () => {
      const said = (p: N): N => shownDeep.load((ivec2(p.mul(uDeep) as N) as N).clamp(ivec2(0), (ivec2(uDeep) as N).sub(1))).a;
      const metres = (a: N): N => exp2(farOf(a).min(20));
      const ray: N = vec3(at.x.mul(2).sub(1).add(uNow.z).div(uNow.x), float(1).sub(at.y.mul(2)).add(uNow.w).div(uNow.y), -1).toVar();
      const z: N = metres(said(at)).toVar();
      // where what stands so far along the ray was to be seen, and how far along it what was seen there is now
      const lies = (far: N): N => {
        const p: N = uThere.mul(vec4(ray.mul(far), 1)).toVar();
        const w: N = p.z.negate().max(1e-3);
        return vec2(p.x.div(w).mul(uThen.x).sub(uThen.z).mul(0.5).add(0.5), float(0.5).sub(p.y.div(w).mul(uThen.y).sub(uThen.w).mul(0.5)));
      };
      const was = (far: N): N => lies(far).clamp(0, 1);
      const now = (q: N): N => {
        const p: N = vec3(q.x.mul(2).sub(1).add(uThen.z).div(uThen.x), float(1).sub(q.y.mul(2)).add(uThen.w).div(uThen.y), -1).mul(metres(said(q)));
        return uHere.mul(vec4(p, 1)).z.negate().max(0.02);
      };
      // (Where something has gone from before what now comes out behind it, that never settles: there stood a post before a sky, as far off as the post is one sees a house, as far off as the house
      // the sky, and where the sky was stood the post. The house was then shown before the sky, in a strip beside the post's old place. It is the farthest of them that comes out)
      const top: N = float(0).toVar();
      for (let i = 0; i < 3; i++) { z.assign(now(was(z))); top.assign(max(top, z)); }
      If(length(lies(now(was(z))).sub(lies(z)).mul(uDeep)).greaterThan(1.5), () => { z.assign(top); });
      // A lamp post is nowhere near where one looks for it by the distance of the sky behind it. So the way that things nearer than that have gone is searched too, out to
      // what stands two and a half metres off, for something that by now is seen just here; the nearest is what is seen.
      const far: N = was(float(1e6)).toVar();
      const way: N = was(float(2.5)).sub(far).toVar();
      If(length(way.mul(uDeep)).greaterThan(0.75), () => {
        const near: N = float(1e9).toVar();
        for (const k of [0.04, 0.1, 0.2, 0.36, 0.6, 1]) near.assign(min(near, now(far.add(way.mul(k)))));
        If(near.lessThan(z.mul(0.93)), () => {
          near.assign(now(was(near)));
          const q: N = was(near).toVar();
          const n2: N = now(q).toVar();
          If(abs(n2.sub(near)).lessThan(near.mul(0.04)).and(n2.lessThan(z.mul(0.93))).and(length(lies(n2).sub(lies(near)).mul(uDeep)).lessThan(1)), () => { z.assign(n2); });
        });
      });
      u.assign(lies(z));
      past.assign(u.sub(u.clamp(0, 1)));
      u.assign(u.clamp(0, 1));
      // what is to be seen now was behind something then: nobody knows what it looks like, and what lies beside that will do
      const before: N = now(u).toVar();
      If(before.lessThan(z.mul(0.88)), () => {
        // (a meadow seen along its length is an eighth farther off with the next row of pixels, and nothing stands before it: that row it is, and not the dark wood behind)
        const deep: N = float(1e9).toVar();
        const next: N = u.toVar();
        const out: N = vec2(0).toVar();
        for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const q: N = u.add(vec2(x, y).div(uDeep)).clamp(0, 1).toVar();
          const d: N = now(q).toVar();
          If(d.greaterThan(z.mul(0.88)).and(d.lessThan(deep)), () => { deep.assign(d); next.assign(q); out.assign(vec2(x, y)); });
        }
        // What stood before it has gone on from here by as much as the two ways differ, and on the side that it left the picture shows what lies behind: as far beyond that edge as
        // this is within it, so that a wall or a sky goes on over the edge as it comes to it. (Looked for all round, the wall on the other side of a tower came out in scraps before the
        // sky. A flight past a dome in Chicago on GitHub's Mac, 2026-12-26.
        // Straight across or straight up and down, whichever is more of it, and else the other: rows of windows stay level that way.)
        const gone: N = lies(before).sub(u).toVar(), across: N = abs(gone.x.mul(uDeep.x)).greaterThan(abs(gone.y.mul(uDeep.y))).toVar();
        If(deep.greaterThan(1e8).and(length(gone.mul(uDeep)).greaterThan(1)), () => {
          for (const first of [true, false]) If(deep.greaterThan(1e8), () => {
            const go: N = (first ? across : across.not()).select(vec2(gone.x, 0), vec2(0, gone.y)).toVar(), long: N = length(go.mul(uDeep)).toVar();
            const inside: N = float(0).toVar(), beyond: N = float(0).toVar();
            // (and as far as what is looked for: between a post and a far wall stood a dome, which came out before the wall in a square)
            const clears = (k: N): N => now(u.add(go.mul(k)).clamp(0, 1)).greaterThan(max(before.mul(1.12), z.mul(0.7)));
            If(long.greaterThan(0.5), () => {
              for (const k of [0.5, 1, 1.35, 2, 3]) If(beyond.equal(0), () => { If(clears(float(k)), () => { beyond.assign(k); }).Else(() => { inside.assign(k); }); });
            });
            If(beyond.greaterThan(0), () => {
              for (let i = 0; i < 5; i++) { const k: N = inside.add(beyond).mul(0.5).toVar(); If(clears(k), () => { beyond.assign(k); }).Else(() => { inside.assign(k); }); }
              const edge: N = u.add(go.mul(beyond.add(float(2).div(long)))).clamp(0, 1).toVar(), over: N = edge.add(go.mul(beyond)).clamp(0, 1).toVar();
              // (as far off as what is at the edge, or it is another thing, which would stand there twice)
              const at1: N = now(edge).toVar(), at2: N = now(over).toVar();
              next.assign(at2.greaterThan(at1.mul(0.7)).and(at2.lessThan(at1.mul(1.4))).and(at2.greaterThan(before.mul(1.12))).select(over, edge));
              deep.assign(before);
            });
          });
        });
        If(deep.greaterThan(1e8), () => {
          const side: N = length(way.mul(uOut)).clamp(2, max(40, uOut.y.mul(0.06))).toVar();
          deep.assign(before.mul(1.12));
          const none: N = before.mul(1.12).toVar();
          // (the nearest that lies behind. Taken was the farthest of all, which made white scraps of a roof beyond on the towers of Chicago)
          for (const ring of BESIDE) {
            If(deep.lessThanEqual(none), () => {
              for (const [x, y, r] of ring) {
                const q: N = u.add(vec2(x, y).mul(side.mul(r)).div(uOut)).clamp(0, 1).toVar();
                const d: N = now(q).toVar();
                If(d.greaterThan(deep), () => { deep.assign(d.mul(1.05)); next.assign(q); out.assign(vec2(x, y)); });
              }
            });
          }
        });
        // The pixel at the edge itself has a share of the color of what stands before: taken from there, every tower in a flight over Chicago had a dotted line beside its edge,
        // and another where the hole began (GitHub's Mac, 2026-12-25). So two pixels farther on.
        const on: N = next.add(out.mul(2).div(uDeep)).clamp(0, 1).toVar();
        If(now(on).greaterThan(before.mul(1.12)), () => { next.assign(on); });
        u.assign(next);
      }).ElseIf(length(way.mul(uDeep)).greaterThan(1.5), () => {
        // (likewise for who stood right beside that edge)
        const off: N = vec2(0).toVar();
        for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) If(now(u.add(vec2(x, y).div(uDeep)).clamp(0, 1)).lessThan(z.mul(0.88)), () => { off.subAssign(vec2(x, y)); });
        If(dot(off, off).greaterThan(0.5), () => {
          const on: N = u.add(off.mul(2).div(uDeep)).clamp(0, 1).toVar();
          If(now(on).greaterThan(z.mul(0.88)), () => { u.assign(on); });
        });
      });
      if (SAID) {
        // what goes by itself: whoever will have come here by now, the nearest of them; and where they have left, what lies behind them
        const best: N = float(1e9).toVar();
        const there: N = u.toVar();
        mine.assign(ofBytes(shownNote.sample(u).zw));
        for (const by of [...AROUND, null]) {
          const s: N = (!by ? texture(comers!.texture).load(ivec2(u.mul(uOut).div(TILE)) as N).xy : by[0] || by[1] ? ofBytes(shownNote.sample(u.add(vec2(by[0], by[1]).div(uOut))).zw) : mine).toVar();
          If(max(abs(s.x), abs(s.y)).greaterThan(0.1), () => {
            // (what is found there says by itself how far it goes: a car's far side goes less than its near one)
            const c: N = u.sub(s.mul(uSteps).div(uOut)).toVar(), own: N = ofBytes(shownNote.sample(c).zw).toVar(), off: N = own.sub(s).toVar();
            If(dot(off, off).lessThan(dot(s, s).mul(0.12).add(0.05)), () => { s.assign(own); c.assign(u.sub(s.mul(uSteps).div(uOut))); });
            const t: N = ofBytes(shownNote.sample(c).zw).sub(s).toVar();
            const d: N = metres(said(c)).toVar();
            If(dot(t, t).lessThan(dot(s, s).mul(0.12).add(0.05)).and(d.lessThan(best)), () => { best.assign(d); there.assign(c); });
          });
        }
        // (a post that stands nearer stays before a car that has come behind it)
        const before: N = max(abs(mine.x), abs(mine.y)).lessThan(0.1).and(metres(said(u)).lessThan(best.mul(0.97)));
        If(best.lessThan(1e8), () => {
          // (at the edge of who stands before it a pixel is half theirs, and went along with the car: a bright line round nobody. Two pixels farther from them)
          const off: N = vec2(0).toVar();
          for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) If(metres(said(there.add(vec2(x, y).mul(1.5).div(uDeep)).clamp(0, 1))).lessThan(best.mul(0.88)), () => { off.subAssign(vec2(x, y)); });
          If(dot(off, off).greaterThan(0.5), () => { const on: N = there.add(off.mul(2.5).div(uDeep)).clamp(0, 1).toVar(), d: N = metres(said(on)).toVar(); If(d.greaterThan(best.mul(0.88)).and(d.lessThan(best.mul(1.12))), () => { there.assign(on); }); });
          u.assign(before.select(u, there));
        }).ElseIf(max(abs(mine.x), abs(mine.y)).greaterThan(0.1), () => {
          // (not if that is somebody who stands before it: of a car that goes by behind them nobody knows what came out, and it was they themselves, so that everybody at the kerb stood there twice, and
          // the lamp post with them. The car as it was here will do. GitHub's Mac, Times Square, 2026-12-26)
          const c: N = u.sub(mine.mul(uSteps).div(uOut)).clamp(0, 1).toVar();
          If(metres(said(c)).greaterThan(metres(said(u)).mul(0.93)), () => { trail.assign(c.sub(u)); whose.assign(metres(said(u)).mul(0.93)); u.assign(c); })
            // (and what comes out from behind them is more of the car, not its lamps over again: a mean of what is seen of it farther on)
            .Else(() => { trail.assign(u.sub(c)); whose.assign(metres(said(u)).mul(-0.93)); });
        });
      }
      // (nor is a piece of one's own hands to be seen where they are not)
      If(uOwn.greaterThan(0).and(min(metres(said(at)), metres(said(u))).lessThan(uOwn)), () => { u.assign(at); });
      u.assign(u.clamp(0, 1));
    });
    return { u, past, trail, mine, whose };
  };
  const picture = (where: N): N =>
    (Fn(() => {
      const go: N = ran.toVar();
      const { u: at, past, trail, mine, whose } = found(where);
      const px: N = vec2(1).div(uOut).toVar();
      const mid: N = squeeze(shown.sample(at).rgb).toVar();
      const round: N[] = ([[0, -1], [-1, 0], [1, 0], [0, 1]] as const).map(([x, y]) => squeeze(shown.sample(at.add(px.mul(vec2(x, y)))).rgb).toVar());
      const lo: N = min(min(min(round[0], round[1]), min(round[2], round[3])), mid).toVar();
      const hi: N = max(max(max(round[0], round[1]), max(round[2], round[3])), mid).toVar();
      const mean: N = round[0].add(round[1]).add(round[2]).add(round[3]).mul(0.25);
      const contrast: N = hi.sub(lo).div(hi.add(lo).add(1e-4)).toVar();
      const gain: N = float(1).sub(max(max(contrast.x, contrast.y), contrast.z)).clamp(0, 1).mul(u.sharpen).mul(go);
      const seen: N = mid.add(mid.sub(mean).mul(gain)).clamp(lo, hi).toVar();
      // Whoever turns faster than worlds are drawn looks past the edge of the last. Its last row of pixels, drawn out to there, was bars across a fifth of the screen (Chicago on
      // GitHub's Mac beside other work, 2026-12-25). What lies as far within the edge stands there instead, the softer the farther out.
      const out: N = max(abs(past.x), abs(past.y)).toVar();
      // (from the first pixel on: mixed in little by little, the strips of a hundredth of the window that are let through still had bars in them, on the water at Skógafoss)
      If(out.greaterThan(1e-4), () => {
        const sum: N = vec3(0).toVar(), wide: N = vec2(uOut.y.div(uOut.x), 1).mul(out.mul(0.45).min(0.12)).toVar(), turn: N = fract(fract(where.mul(uOut).floor().dot(vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(6.2832);
        for (let i = 0; i < SOFT; i++) {
          const a = turn.add(i * 2.39996), q: N = at.sub(past).add(vec2(cos(a), sin(a)).mul(wide).mul(Math.sqrt((i + 0.5) / SOFT))).toVar();
          sum.addAssign(squeeze(shown.sample(abs(float(1).sub(abs(float(1).sub(q)))).clamp(0, 1)).level(0).rgb));
        }
        seen.assign(mix(seen, sum.div(SOFT), smoothstep(1e-4, 8e-4, out)));
      });
      // Behind a cyclist going by, what comes out was not seen by anybody, and taken from beside it were the passers-by beyond, who stood there twice, and a second wheel (Times Square on GitHub's
      // Mac, 2026-12-26). So it is a mean along the way the cyclist came, without the cyclist: soft for as long as a world takes, and nobody's likeness.
      if (TRAIL) If(length(trail.mul(uOut)).greaterThan(3), () => {
        const sum: N = vec4(0).toVar(), turn: N = fract(fract(where.mul(uOut).floor().dot(vec2(0.06711056, 0.00583715))).mul(52.9829189));
        for (let i = 0; i < SOFT; i++) {
          const q: N = at.add(trail.mul(turn.add(i).div(SOFT).mul(1.4))).toVar(), t: N = ofBytes(shownNote.sample(q).zw).sub(mine).toVar();
          const same: N = dot(t, t).lessThanEqual(dot(mine, mine).mul(0.12).add(0.05)), far: N = exp2(farOf(shownDeep.load((ivec2(q.mul(uDeep) as N) as N).clamp(ivec2(0), (ivec2(uDeep) as N).sub(1))).a).min(20));
          If(whose.lessThan(0).select(same, same.not()).and(far.greaterThan(abs(whose))).and(q.x.greaterThan(0)).and(q.x.lessThan(1)), () => { sum.addAssign(vec4(squeeze(shown.sample(q).level(0).rgb), 1)); });
        }
        If(sum.w.greaterThan(0.5), () => { seen.assign(mix(seen, sum.rgb.div(sum.w), smoothstep(3, 8, length(trail.mul(uOut))))); });
      });
      return vec4(open(seen), 1);
    }) as N)();

  // ---- the frame
  let turn = 0;
  let step = 0;
  let count = 0;
  let forget = true;
  let moved = false;
  const plain = new Matrix4();
  const plainInverse = new Matrix4();
  const viewProjWas = new Matrix4();
  const viewProj = new Matrix4();
  const size = new Vector2();
  let state: ReturnType<typeof RendererUtils.resetRendererState> | undefined;
  let most = Infinity;
  let pattern: [number, number][] = [];
  /** the built-up picture's size: the canvas's, up to `most` pixels */
  const outSize = (renderer: WebGPURenderer): void => {
    renderer.getDrawingBufferSize(size);
    const k = Math.min(1, Math.sqrt(most / Math.max(1, size.x * size.y)));
    if (k < 1) size.set(Math.max(1, Math.round(size.x * k)), Math.max(1, Math.round(size.y * k)));
  };

  const begin = (renderer: WebGPURenderer, width: number, height: number, averaged = false): void => {
    outSize(renderer);
    before.size.value.copy(size);
    const ratio = Math.max(1, size.y / Math.max(1, height));
    const length = Math.max(8, Math.min(64, Math.round(8 * ratio * ratio)));
    step = (step + 1) % length;
    if (pattern.length !== length) pattern = centred(length);
    const [jx, jy] = pattern[step];
    uJitter.value.set(averaged ? 0 : jx, averaged ? 0 : jy);
    uPhase.value = (uPhase.value + 0.61803398875) % 1;
    // Shown is the mean of frames drawn a part of a pixel aside, and that mean is what keeps detail finer than a pixel from sparkling. A picture softened for
    // one frame alone would be softened twice: the finest grain of rock came out with a third of its contrast in photographs
    const share = Math.min(1, height / Math.max(1, size.y)) * (averaged ? CRISP.kept : CRISP.live);
    uShare.value = share;
    uBias.value = Math.log2(share);
    // three turns a camera's projection to the renderer's kind of depth in its first render: before that there is nothing yet to move
    const cam = camera as PerspectiveCamera & { _reversedDepth: boolean };
    if (cam.coordinateSystem !== renderer.coordinateSystem || cam._reversedDepth !== renderer.reversedDepthBuffer) {
      cam.coordinateSystem = renderer.coordinateSystem;
      cam._reversedDepth = renderer.reversedDepthBuffer;
      cam.updateProjectionMatrix();
    }
    plain.copy(camera.projectionMatrix);
    plainInverse.copy(camera.projectionMatrixInverse);
    // (a projection's third column is what the lens looks past its middle by: the picture moves the other way)
    const e = camera.projectionMatrix.elements;
    e[8] += (2 * jx) / width;
    e[9] -= (2 * jy) / height;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    moved = true;
  };
  const end = (): void => {
    if (!moved) return;
    moved = false;
    camera.projectionMatrix.copy(plain);
    camera.projectionMatrixInverse.copy(plainInverse);
    uJitter.value.set(0, 0);
  };

  const go = (renderer: WebGPURenderer, q: QuadMesh, t: RenderTarget): void => {
    renderer.setRenderTarget(t);
    q.render(renderer);
  };
  let same = false;
  let sized = false;
  const light = (renderer: WebGPURenderer): void => {
    const cam = camera as PerspectiveCamera;
    state = RendererUtils.resetRendererState(renderer, state as never);
    renderer.getDrawingBufferSize(size);
    // the scene pass's size as this frame draws it (its own setSize)
    const scale = (scenePass as unknown as { getResolutionScale: () => number }).getResolutionScale();
    const w = Math.max(1, Math.floor(size.x * scale));
    const h = Math.max(1, Math.floor(size.y * scale));
    outSize(renderer);
    same = lit[1 - turn].width === w && lit[1 - turn].height === h;
    sized = kept[1 - turn].width === size.x && kept[1 - turn].height === size.y;
    lit[turn].setSize(w, h);
    uIn.value.set(w, h);
    uExposure.value = renderer.toneMappingExposure;
    uNF.value.set(cam.near, cam.far);
    uScheme.value = renderer.reversedDepthBuffer === true ? 1 : (renderer as unknown as { logarithmicDepthBuffer?: boolean }).logarithmicDepthBuffer === true ? 2 : 0;
    go(renderer, litQ, lit[turn]);
    RendererUtils.restoreRendererState(renderer, state as never);
  };
  const resolve = (renderer: WebGPURenderer): void => {
    state = RendererUtils.resetRendererState(renderer, state as never);
    outSize(renderer);
    uHad.value.set(kept[1 - turn].width, kept[1 - turn].height);
    kept[turn].setSize(size.x, size.y);
    uOut.value.set(size.x, size.y);
    const unmoved = moved ? plain : camera.projectionMatrix;
    const p = unmoved.elements;
    uProj.value.set(p[0], p[5], p[8], p[9]);
    // (after the scene is drawn: its render is what brings the camera's view matrix up to date)
    viewProj.multiplyMatrices(unmoved, camera.matrixWorldInverse);
    uBack.value.multiplyMatrices(viewProjWas, camera.matrixWorld);
    uPast.value = forget ? 0 : same && sized ? 2 : 1;
    // Whoever rides fast past what is near, or on a computer that draws few frames, goes a metre and more from one to the next. Then most of what stood beside the way a frame ago is
    // nowhere now, and what was kept of it lay over the road in torn strips: it is believed for two or three frames, and only where it fits.
    const e = camera.matrixWorld.elements, w = seenFrom.elements, stride = Math.min(1, Math.max(0, (Math.hypot(e[12] - w[12], e[13] - w[13], e[14] - w[14]) - 0.25) / 0.6));
    u.moving.value = spec.moving + (Math.min(spec.moving, 2.2) - spec.moving) * stride;
    u.flicker.value = spec.flicker * (1 - stride);
    litNow.value = lit[turn].texture;
    litWas.value = lit[1 - turn].texture;
    past.value = kept[1 - turn].textures[0];
    memory.value = kept[1 - turn].textures[1];
    go(renderer, resolveQ, kept[turn]);
    shown.value = kept[turn].textures[0];
    shownNote.value = kept[turn].textures[1];
    shownDeep.value = lit[turn].texture;
    uDeep.value.copy(uIn.value);
    reach.shown.value = reach.now.value;
    if (goers && later) {
      uTiles.value.set(Math.ceil(size.x / TILE), Math.ceil(size.y / TILE));
      for (const [q, t] of [[goesQ!, goers], [comesQ!, comers!]] as const) { t.setSize(uTiles.value.x, uTiles.value.y); go(renderer, q, t); }
    }
    uThen.value.copy(uProj.value);
    seenFrom.copy(camera.matrixWorld);
    seenTo.copy(camera.matrixWorldInverse);
    RendererUtils.restoreRendererState(renderer, state as never);
    uJitterWas.value.copy(uJitter.value);
    viewProjWas.copy(viewProj);
    before.clip.value.copy(viewProj);
    count = uPast.value === 0 ? 1 : count + 1;
    forget = false;
    turn = 1 - turn;
  };
  const draw = (renderer: WebGPURenderer): void => {
    light(renderer);
    resolve(renderer);
  };
  /** where the picture shown was seen from */
  const seenFrom = new Matrix4();
  const seenTo = new Matrix4();
  /** whether pictures are shown later than they were drawn at all */
  let later = false;
  const late = (from: PerspectiveCamera | null, steps = 0): void => {
    uLate.value = from ? 1 : 0;
    if (!from) return;
    later = true;
    const p = from.projectionMatrix.elements;
    uNow.value.set(p[0], p[5], p[8], p[9]);
    uThere.value.multiplyMatrices(seenTo, from.matrixWorld);
    uHere.value.multiplyMatrices(from.matrixWorldInverse, seenFrom);
    uSteps.value = steps;
  };
  const away = (camera: PerspectiveCamera): { metres: number; turn: number } => {
    const a = camera.matrixWorld.elements, b = seenFrom.elements;
    return { metres: Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]), turn: Math.acos(Math.min(1, Math.max(-1, a[8] * b[8] + a[9] * b[9] + a[10] * b[10]))) };
  };
  const spin = new Matrix4();
  const over = (camera: PerspectiveCamera): number => {
    const a = camera.projectionMatrix.elements, b = uThen.value, m = spin.multiplyMatrices(seenTo, camera.matrixWorld).elements;
    let most = 0;
    for (const [i, j] of RIM) {
      const x = (i + a[8]) / a[0], y = (j + a[9]) / a[5], z = -(m[2] * x + m[6] * y - m[10]);
      if (z < 0.05) return 9;
      most = Math.max(most, Math.abs((b.x * (m[0] * x + m[4] * y - m[8])) / z - b.z) - 1, Math.abs((b.y * (m[1] * x + m[5] * y - m[9])) / z - b.w) - 1);
    }
    return most;
  };

  return {
    picture,
    context: context({ pixelShare: { share: uShare, bias: uBias } } as object),
    phase: uPhase as unknown as { value: number },
    begin,
    end,
    get held() {
      return ran.held;
    },
    set held(h: boolean) {
      ran.held = h;
    },
    ahead: { lit: light, resolve },
    get own() {
      return uOwn.value;
    },
    set own(m: number) {
      uOwn.value = m;
    },
    late,
    away,
    over,
    reset: () => {
      forget = true;
      count = 0;
    },
    get aside() {
      return aside;
    },
    set aside(f) {
      aside = f;
    },
    get most() {
      return most;
    },
    set most(n: number) {
      most = Math.max(1, n);
    },
    get frames() {
      return count;
    },
    get settle() {
      const r = uOut.value.y / Math.max(1, uIn.value.y);
      return Math.ceil(Math.max(12, Math.min(48, 10 * r * r)));
    },
    spec,
    set: (s) => {
      Object.assign(spec, s);
      for (const k of Object.keys(u) as (keyof typeof u)[]) u[k].value = spec[k];
    },
    dispose: () => {
      for (const t of [...lit, ...kept]) t.dispose();
      for (const q of quads) (q.material as NodeMaterial).dispose();
      ran.dispose();
    },
  };
}
