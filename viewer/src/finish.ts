// The finish: what light does between things, added to a drawn picture before its tone curve.
//
// The islands' materials know the sun, its shadow map and their own baked shade, but not each other: nothing darkens
// where a bush meets the sand, a wall its street or one crown the next, and a sunlit beach throws no colour into the
// shade beside it. This module reads the scene pass's colour and depth and adds four things:
//
//   occlusion   horizon-based ambient occlusion (the GTAO integral, Jimenez et al. 2016, "Practical Real-Time
//               Strategies for Accurate Indirect Occlusion") from the depth alone. Its reach is a share of the window's
//               height, held between two lengths in metres, so it says something at 2 m from a tuft and at 2 km from a
//               forest. Sunlit pixels take less of it: occlusion is of the sky's light, and theirs is mostly the sun's.
//   bounce      one bounce of light, gathered on the same samples: a sample that hides part of the sky sends its own
//               colour back instead of black.
//   contact     a short march toward the sun, for the last few centimetres the shadow map's texel cannot hold.
//   dodge, burn a wide local exposure: shade is lifted and glare held back by a fraction of a stop, from a blurred copy
//               of the picture that leaves the sky out, so nothing glows along a skyline. And a little veiling glare
//               round what is brighter than white (glints, lamps).
//
// It stands alone: three's WebGPURenderer on either backend, a pass() node, a camera. Nothing here knows an island.
//
//   const finish = makeFinish(scenePass, camera, { reach: [0.2, 40] });
//   finish.sun.value.copy(directionToTheSun);             // world space, unit
//   const picture = finish.apply(colour, screenUV);       // linear scene colour in, linear scene colour out
//   pipeline.outputNode = renderOutput(picture);
//   ... finish.amount.value = 0..1; finish.dispose();
//
// Passes, each drawn once a frame before the output: `near` (distance along the view axis, one float), `gather`
// (bounce in rgb, what is left of the light in a), two depth-aware blurs of it, and the wide copy with its two blurs.
// Their sizes follow the canvas, not the pass's render scale, so a governor's step remakes none of them, and `gather`
// never draws more than GATHER_PX pixels, so its cost is bounded on any screen. At amount 0 nothing is drawn.
//
// A frame drawn at a third of the window's pixels has nothing between them to gather from: see `thrift`.
//
// Under a picture built up over frames (temporal.ts) the gather's noise is turned a little each frame (`phase`) and averages
// out there. Left at 0 the noise stands still.
import {
  DataUtils,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  NearestFilter,
  NoBlending,
  NodeMaterial,
  NodeUpdateType,
  QuadMesh,
  RGBAFormat,
  RedFormat,
  RenderTarget,
  RendererUtils,
  TempNode,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type NodeFrame,
  type PassNode,
  type PerspectiveCamera,
  type WebGPURenderer,
} from 'three/webgpu';
import { Fn, If, Loop, abs, acos, cos, cross, dot, exp, exp2, float, fract, int, interleavedGradientNoise, log2, max, min, mix, normalize, pow, screenCoordinate, screenUV, sign, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** three's Loop, whose types know no named inner loops. */
const Loops = Loop as unknown as (range: object, body: (inputs: N) => void) => N;

export interface FinishSpec {
  /** 0..1: how much of the occlusion found is taken. Default 0.85. */
  occlusion?: number;
  /** The occlusion's and the bounce's reach as a share of the window's height. Default 0.05. */
  size?: number;
  /** ... held between these two lengths, metres. Default 0.15 and 60. */
  reach?: [number, number];
  /** The colour one surface throws on the next: 0 none, 1 as gathered. Default 1. */
  bounce?: number;
  /** 0..1: the contact shadow's depth. Default 0.45; 0 where the sun is behind cloud or below the horizon. */
  contact?: number;
  /** The share of a sunlit pixel's light that occlusion may take, 0..1. Default 0.45. */
  sunlit?: number;
  /** The scene luminance (before exposure) from which a pixel counts as sunlit. Default 0.5. */
  sunLuminance?: number;
  /** Local exposure, in stops given back per stop away from the middle. Default 0.16; 0 for none. */
  local?: number;
  /** The middle the local exposure leaves alone: scene luminance before exposure. Default 0.22. */
  middle?: number;
  /** Veiling glare: the share of what is over white that spreads. Default 0.06. */
  glare?: number;
  /** The scene luminance (before exposure) that comes out white: what is brighter spreads a veil. Default 1.2. */
  white?: number;
  /** Metres at which the air has taken half of the occlusion and the contact shadow. Default 2500. */
  air?: number;
  /** How much of its light is left to a place that has its face toward n, both in world space; and the colour light has where little of the sky is seen, against the sky's. */
  hollow?: { over(p: N, n: N, noise: N, cut?: N, own?: N, turn?: N): N; sunlit(p: N, n: N): N; warm: N; sky: N; ground: N } | null;
  /** The lamps nearest to the eye, for the shadows they throw: how many there are, where each stands in the world, and in `tone` its light, with w above nought for one that doesn't count. */
  lamps?: { many: N; at(i: N): N; tone(i: N): N } | null;
}

export const FINISH_DEFAULTS: Required<FinishSpec> = {
  occlusion: 0.85,
  size: 0.05,
  reach: [0.15, 60],
  bounce: 1,
  contact: 0.45,
  sunlit: 0.45,
  sunLuminance: 0.5,
  local: 0.16,
  middle: 0.22,
  glare: 0.06,
  white: 1.2,
  air: 2500,
  hollow: null,
  lamps: null,
};

/** The most pixels `near`, `gather` and its blurs draw (each): 1.3 million is 1440 x 900, half of his 4000 x 2400 is held to it. */
export const GATHER_PX = 1_300_000;
/** The wide copy's height, pixels, whatever the canvas: its blurs' reach is a share of the window. */
const WIDE_H = 150;
/** A pixel with nothing drawn in it (the sky writes no depth). */
const SKY = 1e9;
const SLICES = 2;
const STEPS = 4;
const MARCH = 7;
/** Steps toward a lamp. */
const THROWN = 9;
/**
 * What carries its own shade (`keepsOwnShade` in temporal.ts: a tree's crown) takes this share of the corners' darkness seen in the picture, and nothing
 * within CROWN metres of a leaf hides the sky from it: that is its own tree. With all of both, trees in a house's shadow were a fifth as light as in photographs.
 */
const OWN = 0.35, CROWN = 8;

const LUMA = vec3(0.2126, 0.7152, 0.0722);

export interface Finish {
  /** The finished colour at `at` (0..1, from the top left) for a scene colour read there. */
  apply: (colour: N, at: N) => N;
  /** Toward the sun, world space, unit. */
  sun: { value: Vector3 };
  /** 0 (nothing drawn, the picture as it came) to 1. */
  amount: { value: number };
  /** Stops the eye has opened beyond what the sun's height asks for. What it gave to the shade the local exposure does not give a second time. */
  opened: { value: number };
  /** Live values of the spec (uniforms), for tuning. */
  readonly set: (spec: FinishSpec) => void;
  readonly spec: Required<FinishSpec>;
  /** 0..1, another each frame: turns the gather's noise, for a picture built up over frames. 0: it stands still. */
  readonly phase: { value: number };
  /** 1 for a picture on the move: as many pixels gather as the frame has, and no more. 0, for one to keep: as many as the window's size gives. */
  readonly thrift: { value: number };
  /** In stops from the middle: the mean of the land as the sun and sky light it (`over`), its brightest tenth (`best`), and the mean light a camera would gather from it, with its shade on (`fill`); the sky counts as the middle. `lost`: how many stops of light the shade takes off, one place with another. `sun`: how much of it has the sun on it, 0 to 1. */
  meter: (renderer: WebGPURenderer) => Promise<{ over: number; best: number; fill: number; lost: number; sun: number }>;
  /** Draw the passes now, and not when they are next asked for (pieces.ts). */
  ahead: (renderer: WebGPURenderer) => void;
  dispose: () => void;
}

/** Draws the finish's passes once a frame, before whatever reads them. */
class FinishPasses extends TempNode {
  static get type(): string {
    return 'FinishPasses';
  }
  readonly draw: (renderer: WebGPURenderer) => void;
  /** drawn already, by itself (pieces.ts): the next asking finds them there */
  done = false;
  constructor(draw: (renderer: WebGPURenderer) => void) {
    super('float');
    this.draw = draw;
    (this as unknown as { updateBeforeType: string }).updateBeforeType = NodeUpdateType.FRAME;
  }
  override updateBefore(frame: NodeFrame): undefined {
    if (this.done) { this.done = false; return; }
    this.draw((frame as unknown as { renderer: WebGPURenderer }).renderer);
  }
  override setup(): N {
    return float(1);
  }
}

export function makeFinish(scenePass: PassNode, camera: Camera, given: FinishSpec = {}): Finish {
  const spec: Required<FinishSpec> = { ...FINISH_DEFAULTS, ...given };
  const depthNode: N = scenePass.getTextureNode('depth');
  const colourNode: N = scenePass.getTextureNode('output');

  const target = (name: string, type: typeof FloatType | typeof HalfFloatType, format: typeof RGBAFormat | typeof RedFormat, filter: typeof LinearFilter | typeof NearestFilter): RenderTarget => {
    const t = new RenderTarget(1, 1, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = `finish ${name}`;
    return t;
  };
  const nearT = target('near', FloatType, RedFormat, NearestFilter);
  const gatherA = target('gather', HalfFloatType, RGBAFormat, NearestFilter);
  const gatherB = target('gather blur', HalfFloatType, RGBAFormat, NearestFilter);
  const wideA = target('wide', HalfFloatType, RGBAFormat, LinearFilter);
  const wideB = target('wide blur', HalfFloatType, RGBAFormat, LinearFilter);
  const targets = [nearT, gatherA, gatherB, wideA, wideB];

  // ---- the camera: P00, P11 and the off-centre terms, so a crop or a shifted lens reads right; near and far for depth
  const uProj = uniform(new Vector4(1, 1, 0, 0));
  const uNF = uniform(new Vector2(0.1, 1000));
  /** 0 ordinary, 1 reversed, 2 logarithmic */
  const uScheme = uniform(1);
  const uSun = uniform(new Vector3(0, 1, 0));
  const uSunView = uniform(new Vector3(0, 1, 0));
  const uWorld = uniform(new Matrix4());
  const uAmount = uniform(1);
  const uOpened = uniform(0);
  const uPhase = uniform(0);
  const uGather = uniform(new Vector2(1, 1));
  const uFull = uniform(new Vector2(1, 1));
  const uWide = uniform(new Vector2(1, 1));

  const u = {
    occlusion: uniform(spec.occlusion),
    size: uniform(spec.size),
    lo: uniform(spec.reach[0]),
    hi: uniform(spec.reach[1]),
    bounce: uniform(spec.bounce),
    contact: uniform(spec.contact),
    sunlit: uniform(spec.sunlit),
    sunLum: uniform(spec.sunLuminance),
    local: uniform(spec.local),
    middle: uniform(Math.log2(spec.middle)),
    glare: uniform(spec.glare),
    white: uniform(spec.white),
    air: uniform(spec.air),
  };

  /** Distance along the view axis (positive, metres) from the pass's raw depth; SKY where nothing was drawn. */
  const metres = (at: N): N => {
    const d: N = depthNode.sample(at).x;
    const near = uNF.x;
    const far = uNF.y;
    const reversed = near.mul(far).div(far.sub(near).mul(d).add(near));
    const plain = near.mul(far).div(far.sub(far.sub(near).mul(d)));
    const log = near.mul(exp2(log2(far.div(near)).mul(d)));
    const z = uScheme.equal(1).select(reversed, uScheme.equal(2).select(log, plain));
    const none = uScheme.equal(1).select(d.lessThanEqual(1e-7), d.greaterThanEqual(1 - 1e-7));
    return none.select(float(SKY), z);
  };

  const nearTex: N = texture(nearT.texture);
  const nearAt = (at: N): N => nearTex.sample(at).x;
  /** The view-space point at a place of the window and a distance along the axis. */
  const pointAt = (at: N, z: N): N => (vec3 as N)(at.x.mul(2).sub(1).add(uProj.z).div(uProj.x).mul(z), float(1).sub(at.y.mul(2)).add(uProj.w).div(uProj.y).mul(z), z.negate());

  const material = (name: string, node: N): QuadMesh => {
    const m = new NodeMaterial();
    m.name = `finish ${name}`;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    const q = new QuadMesh(m);
    q.name = `finish ${name}`;
    return q;
  };

  // A smaller window's pixels lie between those of the frame. Whichever of them was nearest was a matter of rounding, a different one
  // from row to row: the ground came out tilted along whole rows, and shade lay over a pavement in bars. One over the distance runs
  // straight across anything flat, so between four of them it is exact; over an edge, where they part, one is as good as another.
  const between = Fn(() => {
    const p: N = screenUV.mul(uFull).sub(0.5).toVar(), i: N = (p.add(0.001) as N).floor().toVar(), f: N = (p.sub(i).clamp(0, 1) as N).toVar();
    const one = (x: number, y: number): N => metres(i.add(vec2(x + 0.5, y + 0.5)).div(uFull)).toVar(), a: N = one(0, 0), b: N = one(1, 0), c: N = one(0, 1), d: N = one(1, 1);
    const least: N = min(min(a, b), min(c, d)), most: N = max(max(a, b), max(c, d));
    const even: N = float(1).div(mix(mix(float(1).div(a), float(1).div(b), f.x), mix(float(1).div(c), float(1).div(d), f.x), f.y));
    return vec4(most.sub(least).greaterThan(least.mul(0.05)).select(a, even), 0, 0, 1);
  });
  const nearQ = material('near', (between as N)());

  // ---- the gather
  const gather = Fn(() => {
    const at: N = screenUV;
    const z: N = nearAt(at).toVar();
    const out: N = vec4(0, 0, 0, 1).toVar();
    If(z.lessThan(SKY * 0.5), () => {
      const px: N = vec2(1).div(uGather);
      const P: N = pointAt(at, z).toVar();
      // the surface's normal, from the nearer neighbour on each axis (so an edge does not bend it)
      const l: N = at.sub((vec2 as N)(px.x, 0));
      const r: N = at.add((vec2 as N)(px.x, 0));
      const t: N = at.sub((vec2 as N)(0, px.y));
      const b: N = at.add((vec2 as N)(0, px.y));
      const zl: N = nearAt(l).toVar();
      const zr: N = nearAt(r).toVar();
      const zt: N = nearAt(t).toVar();
      const zb: N = nearAt(b).toVar();
      const dx: N = abs(zl.sub(z)).lessThan(abs(zr.sub(z))).select(P.sub(pointAt(l, zl)), pointAt(r, zr).sub(P));
      const dy: N = abs(zt.sub(z)).lessThan(abs(zb.sub(z))).select(pointAt(t, zt).sub(P), P.sub(pointAt(b, zb)));
      const nrm: N = normalize(cross(dx, dy)).toVar();
      const V: N = normalize(P.negate()).toVar();

      // the reach: a share of the window's height, held between two lengths
      const perPx: N = z.mul(2).div(uProj.y.mul(uGather.y)).toVar();
      const reach: N = u.size.mul(uGather.y).mul(perPx).clamp(u.lo, u.hi).toVar();
      const reachPx: N = min(reach.div(perPx), u.size.mul(uGather.y).mul(2)).toVar();
      const noise: N = fract(interleavedGradientNoise(screenCoordinate.xy).add(uPhase)).toVar();
      // (its x and y change places: only moved aside, it would be the first noise plus a constant)
      const noise2: N = fract(interleavedGradientNoise(screenCoordinate.yx.add(vec2(31, 71))).add(uPhase.mul(3))).toVar();

      const seen: N = float(0).toVar();
      const light: N = vec3(0).toVar();
      Loops({ start: int(0), end: int(SLICES), type: 'int', condition: '<' }, ({ i }: { i: N }) => {
        const phi: N = float(i).add(noise).mul(Math.PI / SLICES);
        const d2: N = vec2(cos(phi), sin(phi)).toVar();
        const dir: N = vec3(d2.x, d2.y, 0).toVar();
        const axis: N = normalize(cross(dir, V)).toVar();
        const ortho: N = dir.sub(V.mul(dot(dir, V)));
        const proj: N = nrm.sub(axis.mul(dot(nrm, axis))).toVar();
        const len: N = max(proj.length(), 1e-4).toVar();
        const cosN: N = dot(proj, V).div(len).clamp(-1, 1).toVar();
        const n: N = sign(dot(ortho, proj)).mul(acos(cosN)).toVar();
        const h: N = vec2(-1, -1).toVar();
        Loops({ start: int(0), end: int(STEPS), type: 'int', condition: '<', name: 'j' }, ({ j }: { j: N }) => {
          const s: N = float(j).add(noise2).div(STEPS);
          const step: N = s.mul(s).mul(reachPx).add(1);
          const off: N = vec2(d2.x, d2.y.negate()).mul(step).mul(px).toVar();
          for (const side of [1, -1] as const) {
            const q: N = at.add(off.mul(side)).toVar();
            const S: N = pointAt(q, nearAt(q)).sub(P).toVar();
            const dist: N = max(S.length(), 1e-5).toVar();
            const w: N = float(1).sub(dist.mul(dist).div(reach.mul(reach))).clamp(0, 1).toVar();
            const raw: N = dot(S, V).div(dist).sub(0.02);
            const c: N = mix(float(-1), raw, w).toVar();
            const at2: N = side === 1 ? h.y : h.x;
            const rise: N = max(c.sub(at2), 0).mul(w).toVar();
            // (a sample off the window sends nothing: what is there is unknown)
            const inside: N = q.x.greaterThan(0).and(q.x.lessThan(1)).and(q.y.greaterThan(0)).and(q.y.lessThan(1)).select(float(1), float(0));
            light.addAssign(min(colourNode.sample(q).rgb, vec3(4)).mul(rise.mul(max(dot(nrm, S.div(dist)), 0)).mul(inside)));
            if (side === 1) h.y.assign(max(h.y, c));
            else h.x.assign(max(h.x, c));
          }
        });
        const h1: N = n.add(max(acos(h.x).negate().sub(n), -Math.PI / 2));
        const h2: N = n.add(min(acos(h.y).sub(n), Math.PI / 2));
        const arc = (a: N): N => cos(a.mul(2).sub(n)).negate().add(cosN).add(a.mul(2).mul(sin(n))).mul(0.25);
        seen.addAssign(len.mul(arc(h1).add(arc(h2))));
      });
      const open: N = seen.div(SLICES).clamp(0.03, 1).toVar();

      // the contact shadow: toward the sun, in the window
      const hit: N = float(0).toVar();
      const facing: N = dot(nrm, uSunView);
      If(u.contact.greaterThan(0).and(facing.greaterThan(0.02)), () => {
        const far: N = reach.mul(0.6);
        Loops({ start: int(0), end: int(MARCH), type: 'int', condition: '<', name: 'k' }, ({ k }: { k: N }) => {
          const s: N = float(k).add(noise.mul(0.9)).add(0.35).div(MARCH);
          const Q: N = P.add(uSunView.mul(far.mul(s.mul(s)).add(perPx.mul(1.5)))).toVar();
          const zq: N = max(Q.z.negate(), 1e-3);
          const q: N = vec2(Q.x.div(zq).mul(uProj.x).sub(uProj.z).mul(0.5).add(0.5), float(0.5).sub(Q.y.div(zq).mul(uProj.y).sub(uProj.w).mul(0.5)));
          const under: N = zq.sub(nearAt(q));
          hit.assign(max(hit, under.greaterThan(perPx.mul(1.5)).and(under.lessThan(far.mul(0.5))).select(float(1).sub(s.mul(0.6)), float(0))));
        });
      });

      // and toward the lamp that lights this spot most: somebody's shadow, a post's, a bin's, a few steps long
      const cut: N = float(0).toVar();
      if (spec.lamps && spec.hollow) {
        const { many, at: where, tone } = spec.lamps;
        If(many.greaterThan(0).and(z.lessThan(90)), () => {
          const p: N = uWorld.mul(vec4(P, 1)).xyz.toVar(), n: N = uWorld.mul(vec4(nrm, 0)).xyz.toVar();
          const most: N = float(0).toVar(), to: N = vec3(0, 1, 0).toVar();
          Loops({ start: int(0), end: many, type: 'int', condition: '<', name: 'm' }, ({ m }: { m: N }) => {
            const c: N = tone(m).toVar(), way: N = where(m).xyz.sub(p).toVar(), d2: N = max(dot(way, way), 0.2).toVar();
            const e: N = dot(c.rgb, LUMA).mul(max(dot(n, way), 0)).div(d2.mul(sqrt(d2))).mul(float(1).sub(c.w)).toVar();
            If(e.greaterThan(most), () => { most.assign(e); to.assign(way.div(sqrt(d2))); });
          });
          If(most.greaterThan(0), () => {
            // (its light comes from round about the lamp too, and off the walls behind it: no shadow in a street has a hard edge)
            const turn: N = (noise2 as N).mul(Math.PI * 2), slack: N = (sqrt(noise as N) as N).mul(0.2), v: N = vec4((normalize as N)(to.add((vec3 as N)(cos(turn).mul(slack), 0, sin(turn).mul(slack)))), 0).mul(uWorld).xyz.toVar(), found: N = float(0).toVar();
            Loops({ start: int(0), end: int(THROWN), type: 'int', condition: '<', name: 'k' }, ({ k }: { k: N }) => {
              const s: N = float(k).add(noise.mul(0.95)).add(0.1).div(THROWN);
              const Q: N = P.add(nrm.mul(perPx.mul(1.5).add(0.01))).add(v.mul(s.mul(s).mul(3.4))).toVar(), zq: N = max(Q.z.negate(), 1e-3);
              const q: N = vec2(Q.x.div(zq).mul(uProj.x).sub(uProj.z).mul(0.5).add(0.5), float(0.5).sub(Q.y.div(zq).mul(uProj.y).sub(uProj.w).mul(0.5)));
              const under: N = zq.sub(nearAt(q));
              // (nothing is known of what lies beyond the picture's edge: asked there, its last row threw bars of shade over the ground)
              // (what is met farther along may be a car, metres thick; the further off it stands, the softer its shadow)
              found.assign(max(found, under.greaterThan(perPx.mul(2).add(0.015)).and(under.lessThan(s.mul(s).mul(3.7).add(0.3))).and(abs(q.x.sub(0.5)).max(abs(q.y.sub(0.5))).lessThan(0.499)).select(float(1).sub(s.mul(s).mul(0.7)), float(0))));
            });
            cut.assign(found.mul(most));
          });
        });
      }

      // how much of each the pixel takes: its light is the sky's or the sun's, and the air stands before it
      const here: N = colourNode.sample(at).toVar(), lum: N = dot(here.rgb, LUMA);
      const lit: N = smoothstep(u.sunLum.mul(0.35), u.sunLum, lum);
      const own: N = step(1.1, here.a).mul(step(here.a, 1.4)).toVar(); // OWN_SHADE, 1.25, in temporal.ts
      const air: N = exp(z.div(u.air).mul(-Math.LN2)).toVar();
      const shade: N = float(1).sub(float(1).sub(open).mul(u.occlusion).mul(mix(float(1), float(OWN), own)).mul(mix(float(1), u.sunlit, lit)).mul(air)).toVar();
      const touch: N = float(1).sub(hit.mul(u.contact).mul(lit).mul(air));
      if (spec.hollow) shade.mulAssign(spec.hollow.over(uWorld.mul(vec4(P, 1)).xyz.toVar(), uWorld.mul(vec4(nrm, 0)).xyz.toVar(), vec2(noise, noise2), cut, own.mul(CROWN), int(screenCoordinate.x.floor().add(screenCoordinate.y.floor()).add(uPhase.mul(3).floor()).mod(3))));
      out.assign(vec4(light.div(SLICES * 2).mul(u.bounce).mul(air), shade.mul(touch)));
    });
    return out;
  });
  const gatherQ = material('gather', (gather as N)());

  // ---- its blur, across then down: seven reads, those at another distance left out
  const aTex: N = texture(gatherA.texture);
  const bTex: N = texture(gatherB.texture);
  const blur = (tex: N, axis: [number, number]): N =>
    (Fn(() => {
      const at: N = screenUV;
      const z: N = nearAt(at).toVar();
      const sum: N = tex.sample(at).toVar();
      const w: N = float(1).toVar();
      for (let i = -3; i <= 3; i++) {
        if (i === 0) continue;
        const q: N = at.add(vec2(axis[0], axis[1]).mul(i).div(uGather));
        const near: N = float(1).sub(abs(nearAt(q).sub(z)).div(z.mul(0.02)).clamp(0, 1)).mul(Math.exp((-i * i) / 8));
        sum.addAssign(tex.sample(q).mul(near));
        w.addAssign(near);
      }
      return sum.div(w);
    }) as N)();
  const blurAcross = material('blur across', blur(aTex, [1, 0]));
  const blurDown = material('blur down', blur(bTex, [0, 1]));

  // ---- the wide copy: glare in rgb; in a, log2 of the ground's luminance times its share of the cell... the sky left out
  // (its share is carried by the glare's sign bit's place: a second target would cost more than one more read)
  const wide = Fn(() => {
    const px: N = vec2(1).div(uWide);
    const glare: N = vec3(0).toVar();
    const log: N = float(0).toVar();
    const w: N = float(0).toVar();
    for (const [x, y] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
      const q: N = screenUV.add(px.mul(vec2(x, y)));
      const c: N = min(colourNode.sample(q).rgb, vec3(u.white.mul(20)));
      const lum: N = dot(c, LUMA).toVar();
      const ground: N = nearAt(q).lessThan(SKY * 0.5).select(float(1), float(0));
      glare.addAssign(c.mul(max(lum.sub(u.white), 0).div(lum.add(1e-4))).mul(0.25));
      log.addAssign(max(log2(max(lum, 1e-7)), u.middle.sub(7.3)).mul(ground)); // (as dark as counts, whatever the eye is open to)
      w.addAssign(ground);
    }
    // the sky counts as the middle: neither lifted nor held back, and no edge along a skyline
    return vec4(glare, w.greaterThan(0).select(mix(u.middle, log.div(max(w, 1)), w.div(4)), u.middle));
  });
  const wideQ = material('wide', (wide as N)());
  // what the meter is told besides: how many stops the shade takes off there. It lies where the wide blur has left off
  // (and how much of the sun's light falls on what is there, against level ground in the open)
  const dimQ = material('dim', (Fn(() => {
    const px: N = (vec2 as N)(1).div(uGather).toVar(), P: N = pointAt(screenUV, nearAt(screenUV)).toVar(), sun: N = float(0).toVar();
    if (spec.hollow) {
      const face: N = (cross as N)(pointAt(screenUV.add((vec2 as N)(px.x, 0)), nearAt(screenUV.add((vec2 as N)(px.x, 0)))).sub(P), pointAt(screenUV.sub((vec2 as N)(0, px.y)), nearAt(screenUV.sub((vec2 as N)(0, px.y)))).sub(P)).add((vec3 as N)(0, 0, 1e-9));
      sun.assign(spec.hollow.sunlit(uWorld.mul(vec4(P, 1)).xyz.toVar(), uWorld.mul(vec4((normalize as N)(face), 0)).xyz.toVar()));
    }
    return vec4(log2(max(aTex.sample(screenUV).a, 0.02)), sun.mul((step as N)(nearAt(screenUV), SKY * 0.5)), 0, 1);
  }) as N)());
  const wideATex: N = texture(wideA.texture);
  const wideBTex: N = texture(wideB.texture);
  const wideBlur = (tex: N, axis: [number, number]): N =>
    (Fn(() => {
      const sum: N = tex.sample(screenUV).toVar();
      let w = 1;
      for (let i = 1; i <= 6; i++) {
        // (down to nothing at its end, or a car's tail lamps sit in a square of light)
        const g = Math.exp((-i * i) / 12) * (1 - (i / 7) ** 2);
        // two texels a read, between them: a reach of twelve
        const o: N = vec2(axis[0], axis[1]).mul(i * 2 - 0.5).div(uWide);
        sum.addAssign(tex.sample(screenUV.add(o)).add(tex.sample(screenUV.sub(o))).mul(g));
        w += 2 * g;
      }
      return sum.div(w);
    }) as N)();
  const wideAcross = material('wide across', wideBlur(wideATex, [1, 0]));
  const wideDown = material('wide down', wideBlur(wideBTex, [0, 1]));
  const quads = [nearQ, gatherQ, blurAcross, blurDown, wideQ, wideAcross, wideDown, dimQ];

  // ---- the passes
  const size = new Vector2(), thrift = { value: 0 };
  let state: ReturnType<typeof RendererUtils.resetRendererState> | undefined;
  const draw = (renderer: WebGPURenderer): void => {
    if (uAmount.value <= 0) return;
    const cam = camera as PerspectiveCamera;
    const p = cam.projectionMatrix.elements;
    uProj.value.set(p[0], p[5], p[8], p[9]);
    uNF.value.set(cam.near, cam.far);
    uScheme.value = renderer.reversedDepthBuffer === true ? 1 : (renderer as unknown as { logarithmicDepthBuffer?: boolean }).logarithmicDepthBuffer === true ? 2 : 0;
    uWorld.value.copy(cam.matrixWorld);
    uSunView.value.copy(uSun.value).transformDirection(cam.matrixWorldInverse);

    renderer.getDrawingBufferSize(size);
    const half = Math.min(0.5, Math.sqrt(GATHER_PX / Math.max(1, size.x * size.y)));
    const s = size.y <= 900 ? Math.min(1, Math.sqrt(GATHER_PX / Math.max(1, size.x * size.y))) : half;
    // (the frame may be drawn smaller than the window, and there is nothing to be found between its pixels)
    const from = depthNode.value?.image as { width?: number; height?: number } | undefined;
    uFull.value.set(from?.width || size.x, from?.height || size.y);
    const w = Math.max(1, Math.round(thrift.value ? Math.min(size.x * s, uFull.value.x) : size.x * s));
    const h = Math.max(1, Math.round(thrift.value ? Math.min(size.y * s, uFull.value.y) : size.y * s));
    const wh = Math.min(WIDE_H, Math.max(1, size.y));
    const ww = Math.max(1, Math.round((wh * size.x) / Math.max(1, size.y)));
    for (const t of [nearT, gatherA, gatherB]) t.setSize(w, h);
    for (const t of [wideA, wideB]) t.setSize(ww, wh);
    uGather.value.set(w, h);
    uWide.value.set(ww, wh);

    state = RendererUtils.resetRendererState(renderer, state as never);
    const step = (q: QuadMesh, t: RenderTarget): void => {
      renderer.setRenderTarget(t);
      q.render(renderer);
    };
    step(nearQ, nearT);
    step(gatherQ, gatherA);
    step(blurAcross, gatherB);
    step(blurDown, gatherA);
    step(wideQ, wideA);
    step(wideAcross, wideB);
    step(wideDown, wideA);
    step(dimQ, wideB);
    RendererUtils.restoreRendererState(renderer, state as never);
  };
  const passes: N = new FinishPasses(draw);

  const apply = (colour: N, at: N): N =>
    (Fn(() => {
      const c: N = vec4(colour).toVar();
      const ran: N = passes.toVar();
      If(uAmount.mul(ran).greaterThan(0), () => {
        const z: N = metres(at).toVar();
        const w4: N = wideATex.sample(at).toVar();
        const was: N = c.rgb.toVar();
        If(z.lessThan(SKY * 0.5), () => {
          // the gather's four texels round the pixel, those at the pixel's own distance (all of them if none is)
          const p: N = at.mul(uGather).sub(0.5);
          const base: N = p.floor().toVar();
          const f: N = p.sub(base).toVar();
          const sum: N = vec4(0).toVar();
          const w: N = float(0).toVar();
          for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
            const q: N = base.add(vec2(x + 0.5, y + 0.5)).div(uGather);
            const bil: N = (x ? f.x : float(1).sub(f.x)).mul(y ? f.y : float(1).sub(f.y)).add(0.02);
            const k: N = bil.mul(float(1).sub(abs(nearAt(q).sub(z)).div(z.mul(0.03)).clamp(0, 1)).add(1e-3));
            sum.addAssign(aTex.sample(q).mul(k));
            w.addAssign(k);
          }
          const g: N = sum.div(w).toVar();
          const lum: N = max(dot(was, LUMA), 1e-4).toVar();
          // the light a white thing would send back that has all the sky and none of the sun; by night, when that is next to nothing, twice what the eye is set for
          const ambient: N = max(exp2(u.middle).mul(2), spec.hollow ? dot(spec.hollow.sky.add(spec.hollow.ground), LUMA).mul(0.5) : float(0));
          // the surface's own colour, near enough: its hue at a middling reflectance
          const own: N = min(was.div(lum), vec3(2.5)).mul(0.32);
          const back: N = min(own.mul(g.rgb), was.mul(0.7).add(0.004)).toVar();
          // occlusion keeps a coloured surface's colour: light between two reds is red
          // (a cloud of spray writes no depth: the cracks of the rock behind it are no darker for being looked for through it,
          // and as spray is far brighter than wet rock, the rock's share of the light is less again than its share of the pixel)
          const shows: N = pow(c.a.clamp(0, 1), 2.5), left: N = mix(float(1), g.a, shows).toVar();
          // and a white one its light: what falls into the folds of a plaster cornice goes to and fro there and most of it comes out again, where a dark one
          // swallows it (Jimenez et al., the same paper: their fit to many bounces). How white it is, is told by how bright it stands in the shade; in the sun it is not asked
          const pale: N = lum.div(ambient).min(0.8).mul(float(1).sub(smoothstep(u.sunLum.mul(0.35), u.sunLum, lum))).mul(0.85).toVar();
          const again: N = left.mul(left.mul(pale.mul(2.0404).sub(0.3324)).add(pale.mul(-4.7951).add(0.6417))).add(pale.mul(2.7552).add(0.6903)).mul(left);
          left.assign(max(left, again.min(1)));
          const kept: N = mix(vec3(left), sqrt(vec3(left)), min(was.div(lum).sub(1).max(0), vec3(1)).mul(0.12)).toVar(); // (a little: at a third, shaded brick was red lacquer)
          // (a place that has lost half its sky has most of its light from walls and ground already)
          if (spec.hollow) kept.mulAssign(pow(spec.hollow.warm, vec3(left.oneMinus().mul(1.7).clamp(0, 1.1))));
          // a corner is never brighter than the open wall beside it, unless what stands before it sends more than that wall has: red rock glowed along every edge
          const hid: N = left.oneMinus().toVar(), sent: N = g.rgb.div(hid.max(0.6)).toVar(), sunny: N = smoothstep(1.6, 4, dot(sent, LUMA).div(lum));
          // what lies beside it was read before its own shade was taken off: in a gorge that sees a third of the sky, rock and sand send a third as much, unless the sun is on them
          if (spec.hollow) back.mulAssign(mix(left, float(1), sunny));
          const most: N = mix(was, max(was, own.mul(sent)), sunny).mul(hid.mul(0.6).oneMinus());
          c.rgb.assign(min(was.mul(kept).add(back.mul(shows)), most));
          // an eye that opened for a street in the shade holds back what stands in the sun beside it, as a phone does, or red brick there goes pink
          const over: N = u.middle.sub(uOpened).sub(w4.a).toVar();
          const stops: N = over.mul(u.local.div(uOpened.add(1))).clamp(-0.2, 0.7).add(over.add(1).min(0).mul(0.25).max(-0.8).mul(smoothstep(0.5, 2, uOpened)));
          c.rgb.mulAssign(exp2(stops));
        });
        c.rgb.addAssign(w4.rgb.mul(u.glare));
        c.rgb.assign(mix(was, c.rgb, uAmount));
      });
      return c;
    }) as N)();

  return {
    apply,
    sun: uSun as unknown as { value: Vector3 },
    amount: uAmount as unknown as { value: number },
    opened: uOpened as unknown as { value: number },
    phase: uPhase as unknown as { value: number },
    thrift,
    spec,
    set: (s) => {
      Object.assign(spec, s);
      u.occlusion.value = spec.occlusion;
      u.size.value = spec.size;
      u.lo.value = spec.reach[0];
      u.hi.value = spec.reach[1];
      u.bounce.value = spec.bounce;
      u.contact.value = spec.contact;
      u.sunlit.value = spec.sunlit;
      u.sunLum.value = spec.sunLuminance;
      u.local.value = spec.local;
      u.middle.value = Math.log2(spec.middle);
      u.glare.value = spec.glare;
      u.white.value = spec.white;
      u.air.value = spec.air;
    },
    meter: async (renderer) => {
      const { width: w, height: h } = wideA, [px, dim] = (await Promise.all([wideA, wideB].map((t) => renderer.readRenderTargetPixelsAsync(t, 0, 0, w, h)))) as Uint16Array[];
      // WebGPU fills every row up to 256 bytes, but the last: so not the whole length by the number of rows
      const row = (px.length - w * 4) / Math.max(1, h - 1);
      const middle = Math.log2(spec.middle);
      const all: number[] = [], seen: number[] = [], less: number[] = [], sun: number[] = [];
      for (let y = 2; y < h; y += 5) for (let x = 2; x < w; x += 5) {
        const o = y * row + x * 4, v = DataUtils.fromHalfFloat(px[o + 3]) - middle;
        all.push(v);
        const lost = DataUtils.fromHalfFloat(dim[o]);
        seen.push(2 ** Math.min(v + lost, 1.5));
        less.push(lost);
        sun.push(DataUtils.fromHalfFloat(dim[o + 1]));
      }
      if (!all.length) return { over: 0, best: 0, fill: 0, lost: 0, sun: 0 };
      all.sort((a, b) => a - b);
      const at = (q: number): number => all[Math.floor(q * (all.length - 1))], mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
      return { over: mean(all), best: (at(0.9) + at(0.95)) / 2, fill: Math.log2(mean(seen)), lost: mean(less), sun: mean(sun) };
    },
    ahead: (renderer) => { draw(renderer); passes.done = true; },
    dispose: () => {
      for (const t of targets) t.dispose();
      for (const q of quads) (q.material as NodeMaterial).dispose();
      passes.dispose();
    },
  };
}
