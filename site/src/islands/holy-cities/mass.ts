/** THE MEN OF THE SAGRATO AT 09:12 (Jack's façade photograph, DSC_6834), each himself: the ten priests before the altar
 *  and the thirteen men standing round it, in their own poses and clothes (November 29). They were the crowd's figures
 *  at rest, in trousers, the right arm held out to carry a branch; Jack: "They're all standing with one arm off to the
 *  side", "these guys have normal pants on, but in the photos you can tell they're wearing these like robes".
 *  The shapes are pipeline/holy_cities_mass.py's (data/mass-0912.bin: MakeHuman bodies, clothes made in the script; its
 *  header says the layout). Where each stands, the way he faces and what he wears are here, read off the frame by eye:
 *  nothing of the photograph is in the file or on the figures, and the heads are the crowd's own generic ones.
 *  One mesh, one draw: the near figures and the far ones are one geometry's two ranges of triangles. */
import { BufferAttribute, BufferGeometry, Color, Mesh as ThreeMesh, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { attribute, positionLocal, sin, vec3 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import MASS_URL from './data/mass-0912.bin?url';
import { SLAB } from './frame';
import { standY } from './levels';
import { windTime } from './wind';

/** Beyond this from the camera (times the detail rung's reach, as the crowd's levels) they are the far figures. */
const FAR = 110;
/** his photograph's place (along, south), from which FACE is given */
const HIS = { a: -110.4, s: 15.31 } as const;
/** where the row before the altar looks (along, south) */
const ROW_LOOKS = [-160, -3] as const;

/** Cloth black as it reads in his frame: 16, 25, 26, a little green in it, as all the dark cloth there is in the shade. */
const BLACK = 0x0d1314;
const RED = 0x8f0003;

interface Man {
  /** metres along and south of the axis */
  at: readonly [number, number];
  /** his size against the file's */
  scale?: number;
  /** the way he faces: degrees from his back to the photograph's camera, to its left (90: in profile, facing left; 180:
   *  facing it); none: facing ROW_LOOKS, `turn` degrees to his left of it */
  face?: number;
  turn?: number;
  coat: number;
  legs?: number;
  shirt?: number;
  tie?: number;
  trim?: number;
  /** the crowd's codes (probe-crowd.ts figureMaterial): hair 0 black to 1 white, 2 bald; skin 0 to 1 */
  hair: number;
  skin: number;
}
/** THE PLACES (November 29, the second solve of his camera): each along his own ray from the photograph's camera, where
 *  his head is over the photograph's, at the distance his height gives. (Version 5, his lens at its solved height: the ten of
 *  the row, at their own full heights, come out at the foot of the dais's stair by themselves, -142.9 to -143.6; the camera a
 *  metre too high had put them 3 m further off. The men whose shoes show stand at the sagrato's edge, a few up to a
 *  twentieth under the file's size.) */
const MEN: Readonly<Record<string, Man>> = {
  // the priests, from the left of his frame; the first wears a long black coat and no sash, the sixth's is black
  p0: { at: [-143.55, 3.98], coat: BLACK, hair: 0.02, skin: 0.7 },
  p1: { at: [-143.43, 3.28], coat: BLACK, hair: 0.02, skin: 0.2 },
  p2: { at: [-143.18, 2.85], coat: BLACK, hair: 0.02, skin: 0.3 },
  p3: { at: [-142.9, 2.33], coat: BLACK, hair: 0.04, skin: 0.2 },
  p4: { at: [-143.46, 1.39], turn: 8, coat: BLACK, hair: 2, skin: 0.9 },
  p5: { at: [-143.29, 0.8], turn: 26, coat: BLACK, hair: 0.03, skin: 0.15 },
  p6: { at: [-143.19, 0.24], turn: 16, coat: BLACK, hair: 0.75, skin: 0.15 },
  p7: { at: [-143.15, -0.34], turn: -4, coat: BLACK, hair: 0.02, skin: 0.2 },
  p8: { at: [-143.25, -0.82], turn: 20, coat: BLACK, hair: 0, skin: 0.75 },
  p9: { at: [-143.41, -1.54], turn: 14, coat: BLACK, hair: 0.05, skin: 0.5 },
  // an usher in white tie and tails, his hands before him, looking along the steps
  usher: { at: [-139.0, -0.74], face: 160, coat: BLACK, shirt: 0xf0eff0, hair: 0.85, skin: 0.15 },
  // in front of the bay ball in his frame: a grey-haired man in a coat to the calf
  greyhair: { at: [-139.88, -2.38], face: 60, coat: 0x161d1f, hair: 0.85, skin: 0.2 },
  // a priest in black piped in magenta
  priestB: { at: [-140.0, -3.72], face: 0, coat: BLACK, trim: 0x7a2458, hair: 0.85, skin: 0.15 },
  short: { at: [-143.5, -6.39], scale: 0.975, face: -5, coat: 0x191f22, hair: 0.08, skin: 0.2 },
  white: { at: [-140.0, -4.61], scale: 0.98, face: 0, coat: 0x1a2124, hair: 0.97, skin: 0.15 },
  // in profile beyond the white-haired man, in tails
  turned: { at: [-140.25, -5.18], scale: 0.976, face: 80, coat: BLACK, hair: 0.75, skin: 0.2 },
  navyR: { at: [-139.45, -8.57], scale: 0.995, face: 90, coat: 0x18242a, shirt: 0xc9c0d2, hair: 0.08, skin: 0.2 },
  baldR: { at: [-139.75, -8.3], scale: 0.995, face: 95, coat: 0x151e1f, hair: 2, skin: 0.2 },
  ambo: { at: [-139.3, 12.87], scale: 0.957, face: -55, coat: 0x161d20, hair: 0.35, skin: 0.1 },
  parka: { at: [-139.3, 11.95], scale: 0.961, face: -15, coat: 0x1b2529, hair: 2, skin: 0.15 },
  young: { at: [-147.73, 10.27], face: 175, coat: 0x141c1e, hair: 0.02, skin: 0.5 },
  baldL: { at: [-139.2, 7.88], scale: 0.992, face: -90, coat: 0x162022, hair: 2, skin: 0.15 },
  navyL: { at: [-139.25, 6.5], scale: 0.954, face: 0, coat: 0x26323a, hair: 2, skin: 0.2 },
};

/** How many: the priests before the altar, the men standing round it (one of them a priest). */
export const MASS_MEN = { priests: 10, standing: 13 } as const;

const wx = (s: number) => (SLAB.s0 + SLAB.s1) / 2 - s;
const wz = (a: number) => a - (SLAB.a0 + SLAB.a1) / 2;
function yawOf(m: Man): number {
  const [a, s] = m.at;
  if (m.face === undefined) return Math.atan2(wx(ROW_LOOKS[1]) - wx(s), wz(ROW_LOOKS[0]) - wz(a)) + ((m.turn ?? 0) * Math.PI) / 180;
  const l = Math.hypot(a - HIS.a, s - HIS.s), da = (a - HIS.a) / l, ds = (s - HIS.s) / l, t = (m.face * Math.PI) / 180;
  // (the camera's left is (ds, -da))
  const fa = Math.cos(t) * da + Math.sin(t) * ds, fs = Math.cos(t) * ds - Math.sin(t) * da;
  return Math.atan2(-fs, fa);
}

interface Rec { vertices: number; triangles: number; position: number; normal: number; part: number; ao: number; index: number }
interface Head { qpos: number; parts: Record<string, number>; figures: { name: string; top: number; levels: Record<'near' | 'far', Rec> }[] }

/** Each part's colour on a man, scene-linear (the crowd's own hair and skin). */
function palette(m: Man, parts: Record<string, number>): Color[] {
  const c = (hex: number) => new Color(hex);
  const skin = c(0xe0bca6).lerp(c(0x6b4636), m.skin);
  const ramp = (from: number, to: number, x: number, e0: number, e1: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return c(from).lerp(c(to), t * t * (3 - 2 * t));
  };
  const hair = m.hair > 1.5 ? skin.clone().multiplyScalar(0.92) : m.hair < 0.66 ? ramp(0x120f0d, 0x3b2a20, m.hair, 0, 0.33).lerp(c(0x8a6c48), Math.min(1, Math.max(0, (m.hair - 0.4) / 0.26))) : ramp(0x6c6965, 0xb4b0a8, m.hair, 0.66, 1);
  const of: Record<string, Color> = {
    skin, hair, coat: c(m.coat), legs: c(m.legs ?? 0x151c1d), shoes: c(0x100f0e), shirt: c(m.shirt ?? 0xe8e8e6), tie: c(m.tie ?? 0x12161e), sash: c(RED), trim: c(m.trim ?? m.coat),
  };
  const out: Color[] = [];
  for (const [name, k] of Object.entries(parts)) out[k] = of[name] ?? of.coat;
  return out;
}

export interface MassInfo { men: number; triangles: { near: number; far: number }; bytes: number }

/** Adds them to the island, in one mesh lit and shaded as the crowd's figures are. */
export async function addMass(ctx: IslandContext): Promise<MassInfo> {
  const buf = await (await fetch(MASS_URL)).arrayBuffer();
  const dv = new DataView(buf);
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'HCM1') throw new Error('mass-0912.bin: not HCM1');
  const n = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))) as Head;
  const base = 8 + n, q = 1 / head.qpos;
  const men = head.figures.filter((f) => MEN[f.name]);
  let nv = 0, ni = 0;
  for (const f of men) for (const l of ['near', 'far'] as const) {
    nv += f.levels[l].vertices;
    ni += f.levels[l].triangles * 3;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), tint = new Float32Array(nv * 4), sway = new Float32Array(nv * 2), index = new Uint32Array(ni);
  const start = { near: 0, far: 0 }, count = { near: 0, far: 0 };
  let v0 = 0, i0 = 0;
  for (const l of ['near', 'far'] as const) {
    start[l] = i0;
    men.forEach((f, k) => {
      const r = f.levels[l], m = MEN[f.name], colours = palette(m, head.parts);
      const P = new Int16Array(buf, base + r.position, r.vertices * 3), N = new Int8Array(buf, base + r.normal, r.vertices * 4);
      const T = new Uint8Array(buf, base + r.part, r.vertices), A = new Uint8Array(buf, base + r.ao, r.vertices), I = new Uint16Array(buf, base + r.index, r.triangles * 3);
      const yaw = yawOf(m), c = Math.cos(yaw), s = Math.sin(yaw), z0 = m.scale ?? 1;
      const X = wx(m.at[1]), Y = standY(m.at[0], m.at[1]), Z = wz(m.at[0]);
      for (let i = 0; i < r.vertices; i++) {
        const v = v0 + i;
        const x = P[3 * i] * q * z0, y = P[3 * i + 1] * q * z0, z = P[3 * i + 2] * q * z0;
        pos[3 * v] = X + x * c + z * s;
        pos[3 * v + 1] = Y + y;
        pos[3 * v + 2] = Z + z * c - x * s;
        const a = N[4 * i], b = N[4 * i + 1], d = N[4 * i + 2], len = Math.hypot(a, b, d) || 1;
        nor[3 * v] = (a * c + d * s) / len;
        nor[3 * v + 1] = b / len;
        nor[3 * v + 2] = (d * c - a * s) / len;
        const col = colours[T[i]];
        tint[4 * v] = col.r;
        tint[4 * v + 1] = col.g;
        tint[4 * v + 2] = col.b;
        tint[4 * v + 3] = A[i] / 255;
        // his own phase, and how far up him: a standing man's weight shifts, his feet don't
        sway[2 * v] = k * 2.399;
        sway[2 * v + 1] = Math.max(0, y - 0.15) ** 2 / 2.6;
      }
      for (let i = 0; i < I.length; i++) index[i0 + i] = I[i] + v0;
      v0 += r.vertices;
      i0 += I.length;
    });
    count[l] = i0 - start[l];
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('tint', new BufferAttribute(tint, 4));
  g.setAttribute('sway', new BufferAttribute(sway, 2));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();

  // the crowd's own response (probe-crowd.ts figureMaterial)
  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const look: TslNode = attribute('tint', 'vec4');
  const occ = look.w.mul(0.8).add(0.2);
  m.colorNode = look.xyz.mul(occ.mul(0.35).add(0.65));
  m.aoNode = occ;
  const sw: TslNode = attribute('sway', 'vec2');
  const t: TslNode = windTime;
  const dx = sin(t.mul(0.43).add(sw.x)).mul(0.009), dz = sin(t.mul(0.31).add(sw.x.mul(1.7))).mul(0.007);
  m.positionNode = positionLocal.add(vec3(dx, 0, dz).mul(sw.y));

  const mesh = new ThreeMesh(g, m);
  mesh.name = 'mass-0912';
  mesh.castShadow = false;
  mesh.receiveShadow = ctx.query.get('crowdShadow') !== '0';
  // with the crowd's near people, which hide what is behind them
  mesh.renderOrder = ctx.order.ground - 1 - 4;
  ctx.world.add(mesh);

  // the level, by the distance to the middle of them
  const mid = g.boundingSphere ? g.boundingSphere.center.clone() : new Vector3();
  let far: boolean | null = null;
  const choose = () => {
    const d = ctx.camera.position.distanceTo(mid), at = FAR * ([1, 1.5, 2][ctx.governor.detail] ?? 1);
    const want = !ctx.detailMax && d > at * (far ? 0.96 : 1.04);
    if (want === far) return;
    far = want;
    const l = far ? 'far' : 'near';
    g.setDrawRange(start[l], count[l]);
  };
  choose();
  ctx.onFrame(choose);
  return { men: men.length, triangles: { near: count.near / 3, far: count.far / 3 }, bytes: buf.byteLength };
}
