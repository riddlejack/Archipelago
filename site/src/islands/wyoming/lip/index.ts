// His lip (round three, builder B): the big sagebrush on the bluff's lip at the lower left of "The river bend under
// the range", the cutbank under it and the bull thistles rising into the bottom middle of his frame, so the last
// frame of Enter is his photograph's twin and the cut lands calm. What and where: grow.ts (MODELLED from his frame
// through his solved pose). Grown in a worker at build (worker.ts; on the main thread where no worker can be made);
// `ready` resolves when the meshes are in the group.
//
// The materials are plain Lambert under the engine's sun and fill, with the colour each vertex carries (the sage's
// own palette and the blades' sky and depth for the bush; his frame's for the soil and the thistles). Two things move
// in the vertex stage: what is thinner than a pixel and a half on screen is widened to that (the leaves, spines,
// florets and stems hold from 20 m without shimmer), and the plants sway with the record's wind (bend.json `wind`:
// the thistles' heads a few centimetres on their stems, the bush a little).
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { growLip, type LipInput, type LipOutput, type Part } from './grow';

export type { LipInput } from './grow';
/* eslint-disable @typescript-eslint/no-explicit-any */
const { attribute, cameraPosition, float, length, max, mx_noise_float, positionLocal, positionWorld, sin, uniform, vec3 } = TSL as any;

export interface Lip {
  object: THREE.Group;
  ready: Promise<void>;
  /** each frame: the island's clock (s), and the drawing buffer's pixels per unit tangent */
  update(t: number, pxPerTan: number): void;
  stats(): LipOutput['stats'] | null;
  /** what it was grown from (for checks) */
  input: LipInput;
  dispose(): void;
}

function inWorker(input: LipInput): Promise<LipOutput> | null {
  if (typeof Worker === 'undefined') return null;
  let w: Worker;
  try {
    w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  return new Promise<LipOutput>((resolve, reject) => {
    w.onmessage = (e: MessageEvent) => {
      w.terminate();
      if (e.data && e.data.error) reject(new Error(e.data.error));
      else resolve(e.data as LipOutput);
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(e.message || 'lip worker failed'));
    };
    w.postMessage(input);
  });
}

export function makeLip(given: LipInput): Lip {
  // &lip=old: the bank as round three left it (a vertical face hanging over the slope, ends cut square, one soil)
  // (&lip=parts: round seven's new parts in flat colours, the back red, the corner's side blue, the talus green)
  // (&lip=bare: the face's soil in the bluff's bare hue, grow.ts says why it is not the default)
  // (&lip=flat: the cutbank's face flat, as before round eight's eroded face, November 7)
  // (&lip=r8: the bank as round eight left it, November 7: the corner's square side over a flat talus, no stones;
  // the default since November 8 is grow.ts BROKEN)
  let old = given.old ?? false, parts = given.parts ?? false, bareFace = given.bareFace ?? false, floraOld = given.floraOld ?? false, flatFace = given.flatFace ?? false, r8 = given.r8 ?? false;
  try {
    const v = new URLSearchParams(location.search).get('lip');
    old = old || v === 'old';
    parts = parts || v === 'parts';
    bareFace = bareFace || v === 'bare';
    flatFace = flatFace || v === 'flat';
    r8 = r8 || v === 'r8';
    // (E21) ?flora=old: the sage's colours as before his cover's (sage/palette.ts)
    floraOld = floraOld || new URLSearchParams(location.search).get('flora') === 'old';
  } catch {
    /* no location: keep what was given */
  }
  const input: LipInput = { ...given, old, parts, bareFace, floraOld, flatFace, r8 };
  const group = new THREE.Group();
  group.name = 'wyoming bend lip (his sage bush, the cutbank, the thistles)';
  const uTime = uniform(0);
  const uPx = uniform(1500);
  // toward the wind in the world frame (x north, z east)
  const wl = Math.hypot(input.wind[0], input.wind[1]) || 1;
  const uWind = uniform(new THREE.Vector3(input.wind[1] / wl, 0, input.wind[0] / wl));
  const gust = Math.min(1.5, input.wind[2] / 3);
  const disposables: { dispose(): void }[] = [];
  let stats: LipOutput['stats'] | null = null;

  const material = (o: { double: boolean; widen: boolean; amp: number; freq: number; soil?: boolean; glow?: number }): THREE.MeshLambertNodeMaterial => {
    const m = new THREE.MeshLambertNodeMaterial({ side: o.double ? THREE.DoubleSide : THREE.FrontSide });
    let colour: any = attribute('color', 'vec3');
    if (o.soil) {
      // the cutbank's soil: clods and streaks over the colour each vertex carries
      const p = positionWorld;
      const n1 = mx_noise_float(p.mul(vec3(6, 4.5, 6))).mul(0.5).add(0.5);
      const n2 = mx_noise_float(p.mul(31)).mul(0.5).add(0.5);
      colour = colour.mul(n1.mul(0.45).add(0.75)).mul(n2.mul(0.3).add(0.85));
    }
    m.colorNode = colour;
    // the sky's light into shade and through thin leaves (the engine's fill alone leaves a shaded face near black;
    // his cutbank in shade reads 45, 36, 42)
    if (o.glow) (m as any).emissiveNode = colour.mul(o.glow);
    let pos: any = positionLocal;
    if (o.widen) {
      const sd = attribute('aSide', 'vec4');
      const hw = length(sd.xyz);
      const dist = length(cameraPosition.sub(positionLocal));
      const minW = dist.mul(0.75).div(uPx);
      const k = max(minW.div(max(hw, float(1e-5))), float(1)).sub(1);
      pos = pos.add(sd.xyz.mul(sd.w).mul(k));
    }
    if (o.amp > 0) {
      const sw = attribute('aSway', 'vec2');
      const w = sw.x.mul(sw.x);
      const osc = sin(uTime.mul(o.freq).add(sw.y)).mul(0.55).add(sin(uTime.mul(o.freq * 2.37).add(sw.y.mul(1.7))).mul(0.25));
      pos = pos.add(uWind.mul(w.mul(o.amp * gust).mul(osc)));
    }
    m.positionNode = pos;
    disposables.push(m);
    return m;
  };
  const mesh = (p: Part, m: THREE.Material, name: string): THREE.Mesh | null => {
    if (!p.count) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
    g.setAttribute('color', new THREE.BufferAttribute(p.color, 3));
    g.setAttribute('aSide', new THREE.BufferAttribute(p.side, 4));
    g.setAttribute('aSway', new THREE.BufferAttribute(p.sway, 2));
    g.computeBoundingSphere();
    disposables.push(g);
    const me = new THREE.Mesh(g, m);
    me.name = name;
    me.castShadow = false;
    me.receiveShadow = false;
    me.matrixAutoUpdate = false;
    me.frustumCulled = true;
    group.add(me);
    return me;
  };
  const lay = (out: LipOutput): void => {
    stats = out.stats;
    mesh(out.bank, material({ double: false, widen: false, amp: 0, freq: 0, soil: true, glow: 0.3 }), 'wyoming bend lip: the cutbank');
    mesh(out.wood, material({ double: false, widen: false, amp: 0.012, freq: 1.7, glow: 0.12 }), 'wyoming bend lip: the sage bush, wood');
    mesh(out.bush, material({ double: true, widen: true, amp: 0.02, freq: 1.7, glow: 0.12 }), 'wyoming bend lip: the sage bush, leaves');
    mesh(out.thistle, material({ double: true, widen: true, amp: 0.015, freq: 2.4, glow: 0.15 }), 'wyoming bend lip: the thistles');
  };
  const job = inWorker(input);
  const ready = (job ?? Promise.resolve().then(() => growLip(input))).catch(() => growLip(input)).then(lay);
  return {
    object: group,
    ready,
    update(t: number, pxPerTan: number) {
      uTime.value = t;
      uPx.value = pxPerTan;
    },
    stats: () => stats,
    input,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
