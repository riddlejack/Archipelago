// What was worked out in the last frame, used again in this one.
//
// Ground and rock are worked out from their survey, their colours, their beds, cracks, grains and whatever lies on them: fifty and more reads a pixel in a shader ten thousand
// lines long, for a surface that stands still. From one frame to the next hardly anything of it changes but where it is seen. So each of them is drawn twice in the same pass:
//
//   the short way   finds where this very spot was in the last frame, reads there what was worked out (colour, which way it faces, how rough and how open it is), lights that, and is
//                   done. It leaves out what was not seen then, and the few pixels whose turn it is to be worked out anew (`fresh.share`);
//   the long way    is the material as it always was. What the short one has covered fails its depth test before it is shaded, so only what is left is worked out.
//
// So the long shader costs its length in one pixel out of six, and the light is this frame's everywhere. Three small pictures beside the scene's own keep what was worked out
// (`keptA`: colour and shade; `keptB`: facing and distance; `keptC`: roughness, light, and how far beside this pixel's own sample the place lies that it was worked out for).
// What is drawn over by anything that takes no part is wiped there.
//
// That last pair of numbers is what keeps the picture sharp. A sample used again was worked out for a place some part of a pixel aside. Taken for this pixel's own, frame after
// frame, ground in motion ran together as in a wet painting. temporal.ts builds its picture from samples that fall anywhere, and is told where this one truly fell.
//
// Off with ?reuse=off, in long exposures, in pictures to keep and without temporal.ts: everything is worked out in every pixel then.
import * as THREE from 'three/webgpu';
import { mrt, output, property, screenCoordinate, texture, uniform } from 'three/tsl';
import { alikeTo } from './alike';
import { Discard, Fn, If, abs, dFdx, dFdy, float, floor, fract, ivec2, max, mix, normalize, positionView, positionWorld, select, smoothstep, sqrt, vec2, vec3, vec4 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a material leaves for the next frame: properties that its colour works out. */
export interface Said { colour: N; facing: N; rough: N; open: N; light: N }

const NAMES = ['keptA', 'keptB', 'keptC'] as const;
const asked = new URLSearchParams(location.search);
export const REUSE = asked.get('reuse') !== 'off' && asked.get('temporal') !== 'off';

/** the last frame's three pictures, how large they are, and where the camera stood, as it was moved within the pixel */
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
const was = NAMES.map(() => texture(blank) as N), size = uniform(new THREE.Vector2(1, 1)), clip = uniform(new THREE.Matrix4());
/** `share`: how many of the pixels are worked out anew in a frame, 0 to 1; all of them where nothing may be used again. */
export const fresh = { share: Number(asked.get('fresh') ?? 1 / 6), now: uniform(1), turn: uniform(0) };

/** What is worked out for a place so many pixels aside at most is used again; and that in the eight bits of a picture, the middle standing for no way at all. */
const MOST = 0.75, NEAR = 0.5 * (254 / 255) / MOST;
const read = (c: N): N => c.xy.sub(0.5).div(NEAR);

/** A direction in two numbers from -1 to 1 (Cigolle and others 2014), and back. */
const folded = (n: N): N => {
  const q = n.xz.div(abs(n.x).add(abs(n.y)).add(abs(n.z))).toVar();
  return select(n.y.greaterThanEqual(0), q, vec2(1).sub(abs(q.yx)).mul(select(q.greaterThanEqual(0), vec2(1), vec2(-1))));
};
const unfolded = (q: N): N => {
  const y = float(1).sub(abs(q.x)).sub(abs(q.y)).toVar(), t = max(y.negate(), 0).toVar();
  return normalize(vec3(q.x.sub(select(q.x.greaterThanEqual(0), t, t.negate())), y, q.y.sub(select(q.y.greaterThanEqual(0), t, t.negate()))));
};

/** What goes into the three pictures. `aside`: how far beside this pixel's sample it was worked out, in pixels, where that was in an earlier frame. */
function kept(s: Said, aside: N | null): N {
  // (so few steps of a dark colour would show as bands: they are told apart by a grain)
  const grain = fract(fract((screenCoordinate as N).xy.floor().dot(vec2(0.06711056, 0.00583715))).mul(52.9829189).add(float(fresh.turn as N))).sub(0.5).div(255);
  return mrt({
    keptA: aside ? vec4(sqrt(s.colour), s.open) : vec4(sqrt(s.colour.clamp(0, 1)).add(grain), s.open.clamp(0, 1)),
    keptB: vec4(folded(s.facing), 0, positionView.z.negate()),
    keptC: vec4((aside ?? vec2(0)).mul(NEAR).add(0.5), s.rough.clamp(0, 1), s.light.clamp(0, 1)),
  } as never);
}

/** The renderer, once there is a pass that keeps the three pictures. */
let by: N = null;
/** A material has these outputs only where there is room for them. The ground is drawn into maps of shade too, which are one picture: there three took them for all that it puts out,
 *  found none of them in that map, and WebGPU will not have a shader that puts out nothing. */
function keeps(m: N, outputs: N): void {
  Object.defineProperty(m, 'mrtNode', { enumerable: true, configurable: true, get: () => (by?.getMRT()?.has('keptA') ? outputs : null), set: () => undefined });
}

/**
 * Have a material's work used again. `mat` is whole when this is called; `out`: where nothing of it is drawn; `more`: what else its light asks for and is cheap to tell from the mesh.
 */
export function reuse(mat: THREE.MeshStandardNodeMaterial, said: Said, out: N | null = null, more: (() => void) | null = null): void {
  if (!REUSE) return;
  const m = mat as N, s = new THREE.MeshStandardNodeMaterial({ side: mat.side }) as N;
  s.name = `${mat.name || 'rock'} again`;
  s.userData = { ...mat.userData };
  for (const k of ['positionNode', 'normalNode', 'roughnessNode', 'aoNode', 'metalnessNode', 'emissiveNode', 'receivedShadowNode', 'receivedShadowPositionNode', 'setupLightingModel']) if (m[k]) s[k] = m[k];
  const aside = property('vec2', 'keptAside');
  s.colorNode = Fn(() => {
    const p = vec3(positionWorld).toVar(), c = (clip as N).mul(vec4(p, 1)).toVar(), at = vec2(c.x.div(c.w).mul(0.5).add(0.5), float(0.5).sub(c.y.div(c.w).mul(0.5))).mul(size).toVar();
    const step = abs(dFdx(c.w)).add(abs(dFdy(c.w))).toVar();
    // whose turn it is: squares of four pixels, each of them once in so many frames, and oftener near by, where a step changes most
    const square = floor((screenCoordinate as N).xy.div(4)), dice = fract(fract(square.dot(vec2(0.06711056, 0.00583715))).mul(52.9829189).add(float(fresh.turn as N)));
    const now = float(fresh.now as N), turn = dice.lessThan(max(now, mix(now.mul(3).min(0.5), now, smoothstep(5, 30, c.w)))).toVar();
    if (out) turn.assign(turn.or(out));
    // of the four samples round it the one that was worked out nearest to it
    const corner = ivec2(floor(at.sub(0.5))).toVar(), last = ivec2(size).sub(1), cell = ivec2(0).toVar(), b = vec4(0).toVar(), own = vec4(0).toVar(), least = float(1e3).toVar();
    If(turn.not().and(c.w.greaterThan(0)).and(corner.x.greaterThanEqual(0)).and(corner.y.greaterThanEqual(0)).and(corner.x.lessThan(last.x)).and(corner.y.lessThan(last.y)), () => {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const q = corner.add(ivec2(x, y)).toVar(), k = was[2].load(q).toVar(), off = vec2(q).add(0.5).add(read(k)).sub(at).toVar(), long = max(abs(off.x), abs(off.y)).toVar();
        If(long.lessThan(least), () => { least.assign(long); cell.assign(q); own.assign(k); aside.assign(off); });
      }
      If(least.lessThan(MOST), () => { b.assign(was[1].load(cell)); });
    });
    // (the same spot, or another surface that has come before it: a floor seen along its length is a good way farther off one pixel on)
    Discard(b.w.equal(0).or(abs(b.w.sub(c.w)).greaterThan(step.mul(3).add(c.w.mul(0.004)))));
    const a = was[0].load(cell).toVar(), col = a.rgb.mul(a.rgb).toVar();
    said.colour.assign(col);
    said.open.assign(a.a);
    said.facing.assign(unfolded(b.xy));
    said.rough.assign(own.z);
    said.light.assign(own.w);
    more?.();
    return vec4(col, 1);
  })();
  keeps(s, kept(said, aside));
  keeps(m, kept(said, null));
  m.depthFunc = THREE.LessDepth;
  // (two shaders need not say the same place to the last bit: the long one stands back by a few of the smallest steps there are. Depth runs from far to near here)
  m.polygonOffset = true;
  m.polygonOffsetFactor = 0;
  m.polygonOffsetUnits = -8;
  mat.userData.again = s;
}

type Draw = (o: THREE.Object3D, scene: THREE.Scene, camera: THREE.Camera, shape: THREE.BufferGeometry, m: THREE.Material, ...rest: unknown[]) => void;

/** The scene's pass, given its three pictures more. */
export class Reuse {
  private readonly made: THREE.Texture[][];
  private readonly sizes = new Map<THREE.Texture, string>();
  private turn = 0;
  private seen = false;
  private readonly wide = new THREE.Vector2();
  private readonly own: N = texture(blank);
  /** how far beside its own place the sample of one of this frame's pixels was worked out, in pixels: for temporal.ts */
  readonly aside = (at: N): N => { const c = this.own.load(at).toVar(); return select(c.x.add(c.y).greaterThan(0), read(c), vec2(0)); };

  constructor(private readonly renderer: THREE.WebGPURenderer, private readonly pass: N, private readonly camera: THREE.PerspectiveCamera, context: Record<string, unknown>) {
    by = renderer;
    const zero = new THREE.Color(0), outputs = mrt({ output, keptA: vec4(0), keptB: vec4(0), keptC: vec4(0) } as never) as N;
    // (what lets something through leaves standing what is under it)
    for (const name of NAMES) { outputs.setBlendMode(name, new (THREE as N).BlendMode((THREE as N).MaterialBlending)); outputs.setClearColor(name, zero, 0); }
    pass.setMRT(outputs);
    alikeTo(renderer, pass.renderTarget, outputs);
    this.made = NAMES.map((name, i) => {
      const t = pass.getTexture(name) as THREE.Texture;
      t.type = i === 1 ? THREE.HalfFloatType : THREE.UnsignedByteType;
      t.minFilter = t.magFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      const other = t.clone();
      other.name = name;
      other.source = new (THREE as unknown as { TextureSource: typeof THREE.Source }).TextureSource({ width: 1, height: 1, depth: 1 }); // (a copy shares its size)
      return [t, other];
    });
    // (a pipeline starts with a clean slate for whatever it draws: this has to be said inside it)
    const scene = pass.updateBefore;
    pass.updateBefore = (frame: N) => this.both(() => scene.call(pass, frame));
    // three takes a material's own last word (`outputNode`) for the scene's picture only where that is the only one
    context.getOutput = (node: N) => { (output as N).assign(node); return node; };
  }

  /** Before the scene is drawn at so many pixels, the camera moved within its pixel already. `whole`: work everything out. */
  begin(width: number, height: number, whole: boolean): void {
    const target = this.pass.renderTarget as THREE.RenderTarget, last = this.turn, next = 1 - last;
    const same = this.wide.x === width && this.wide.y === height;
    this.made.forEach((two, i) => {
      // (what its image says is no guide: three writes the new size there for the one that is in the pass just then, and the card still has the old one)
      const image = two[next].image as { width: number; height: number }, is = `${width}/${height}`;
      if (this.sizes.get(two[next]) !== is) { image.width = width; image.height = height; two[next].dispose(); this.sizes.set(two[next], is); }
      target.textures[target.textures.findIndex((t) => t.name === NAMES[i])] = two[next];
      was[i].value = two[last];
    });
    this.turn = next;
    this.own.value = this.made[2][next];
    this.wide.set(width, height);
    (size as N).value.set(width, height);
    (fresh.turn as N).value = ((fresh.turn as N).value + 0.61803398875) % 1;
    (fresh.now as N).value = whole || !this.seen || !same ? 1 : fresh.share;
  }

  /** After it: the camera as this frame had it. */
  end(): void {
    (clip as N).value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.seen = true;
  }
  /** The scene, each thing that takes part drawn twice. (Also where all is worked out anew, or the short shader would be made in the middle of a ride.) */
  private both(go: () => void): void {
    const r = this.renderer as N, old = r.getRenderObjectFunction() as Draw | null, draw: Draw = old ?? r.renderObject.bind(r);
    r.setRenderObjectFunction(((o, scene, cam, shape, m, ...rest) => {
      if (m.userData.again && cam === this.camera && r.getMRT()?.has('keptA')) draw(o, scene, cam, shape, m.userData.again, ...rest);
      draw(o, scene, cam, shape, m, ...rest);
    }) as Draw);
    try { go(); } finally { r.setRenderObjectFunction(old); }
  }
  forget(): void { this.seen = false; }
}
