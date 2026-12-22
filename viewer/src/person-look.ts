// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// What each person looks like: who they are and what they put on, drawn from their seed and the weather, kept as one row
// of a small texture; and the shader that paints cloth, skin, faces and hair from it. The way a jacket, a face or a
// pair of jeans is painted in the modelled pose began as slop-newyork's.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, clamp, cos, cross, dot, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sin, smoothstep, step, texture,
  textureLoad, transformNormalToView, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { HAIR_NAMES, HATS, OUTFITS, OUTFIT_NAMES, PROPS, SHOES, TEX_W, Part, Set } from './person-body';
import { HIP_X } from './person-gait';
import { lampLight } from './lamplight';
import { mulberry, noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

// ------------------------------------------------------------------------------------------------ who

export interface Person {
  female: boolean; child: boolean; old: boolean;
  /** metres */
  height: number;
  prop: (typeof PROPS)[number];
  row: number[];
  /** 0..1, for whatever else hangs on who they are */
  r: number;
}

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** A colour in one float: eight bits a channel of the square root of its linear value, red lowest. */
export function pack(hex: number, k = 1): number {
  const c = (s: number) => Math.min(255, Math.round(Math.sqrt(lin(((hex >> s) & 255) / 255) * k) * 255));
  return c(16) + c(8) * 256 + c(0) * 65536;
}
const unpack = (f: N): N => {
  const b = floor(f.div(65536)), rg = f.sub(b.mul(65536)), g = floor(rg.div(256)), c = vec3(rg.sub(g.mul(256)), g, b).div(255);
  return c.mul(c);
};

const SKIN = [0xcaa188, 0xc6997c, 0xc39474, 0xb78463, 0xa67353, 0x8f6044, 0x774c34, 0x603c29, 0x4b2f21];
const HAIR_DARK = [0x17120f, 0x1d1613, 0x241a14, 0x2c1f17], HAIR_ANY = [0x2c1f17, 0x3b2a1c, 0x4d3521, 0x6b4c2c, 0x8f6c42, 0xa98a5c, 0x6a3620], HAIR_OLD = [0x7d7b78, 0x93918d, 0xa9a7a2, 0x625f5c];
const TEE = [0xe9e7e1, 0xdedbd3, 0x1e1f21, 0x26282c, 0x8b8e92, 0x2d3a55, 0x5c6849, 0x7f3a33, 0xa9bccf, 0xc9b491, 0x3d5a5a, 0xb56f5a, 0xd8c7a6];
const SHIRT = [0xeceae5, 0xd5dde8, 0xb9c8dc, 0xe3dccd, 0x9fb0c2, 0x6e8199, 0x38445a, 0xc9b8a4, 0x74806a, 0xd9c3bd];
const KNIT = [0x5f646b, 0x23283a, 0x6b2f34, 0xcfc6b5, 0x33463c, 0x1f2023, 0x8b7156, 0x4b5a72, 0x9a9b9b, 0x7a5a63, 0xb3a189];
const JACKET = [0x23293a, 0x2b2c2e, 0x4a4a48, 0x5b4a3a, 0x39423a, 0x6c6860, 0x1c1c1f, 0x54463c], COAT_M = [0x1d1f25, 0x2a2f3d, 0x3c3a37, 0x7a6447, 0x4a4d50, 0x26231f], COAT_F = [0xb08f66, 0x1e1e22, 0x7d2f33, 0x5a5f66, 0xcabfae, 0x2c3a52, 0x8c7466, 0x3f4a40];
const PARKA = [0x3e4437, 0x1f242e, 0x24262a, 0x5a4a38, 0x7b2f2a, 0x2d4a5e, 0x8a8371, 0x35393c], BRIGHT = [0x9c3b2c, 0x2d5f8a, 0xb98f36, 0x3a6e52, 0xa35069, 0x655083, 0xb05c34, 0x43868c];
const DRESS = [0x2d3a55, 0xc98b7a, 0x8a3a3a, 0x33463c, 0xe0d4c0, 0x6b7f96, 0x1f2023, 0xb9a0b8, 0xd3b06a];
const CHINO = [0x24262c, 0x2e3440, 0x6f6452, 0xa3947a, 0x4a4a48, 0x514538, 0x232325, 0x5c6152], DENIM = [0x27324a, 0x34466a, 0x566f8f, 0x24262b, 0x2d3a55, 0x7b8fa8], TIGHT = [0x18181b, 0x1e1f24, 0x2b3244, 0x3a3330], SHORTS = [0xa99878, 0x3b475c, 0x2a2b2e, 0x687055, 0x8b8c8c, 0xc0b299];
const LEATHER = [0x1c1917, 0x2c2019, 0x3e2b1e, 0x573a25], CANVAS = [0xe6e3dc, 0xdad6cc, 0x24262a, 0x2f3a4e, 0x8a8c8e, 0x7b3a34, 0xc9c0ae], BAGS = [0x1f1f22, 0x2b2622, 0x5b3d28, 0x8a6442, 0x2f3b4c, 0x6d2f2f, 0x4c5344, 0xb8a88c], TIE = [0x1e2b4c, 0x6b1f2a, 0x2b2b30, 0x3f5c7d];

export const enum Top { TEE, SHIRT, KNIT, SUIT, COAT, ZIP, DRESS }
export const enum Pattern { NONE, STRIPES, PRINT, CHECK, FLOWERS, OPEN, TIE }

export interface Wish { female?: boolean; child?: boolean; look?: string }

export function person(seed: number, warm: number, wish: Wish = {}): Person {
  const r = mulberry(Math.imul(Math.floor(seed) ^ Math.floor((seed % 1) * 65536), 2654435761) ^ 0x5bd1), pick = <T>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
  for (let i = 0; i < 3; i++) r();
  const rf = r(), female = wish.female ?? rf < 0.5, child = wish.child ?? false, ro = r(), old = !child && ro < 0.13, photo = wish.look === 'photo';
  const f = female, near = (v: number, a: number) => Math.max(0, 1 - Math.abs(warm - v) / a);
  // what the weather allows, then a throw of the dice
  const wear: [string, Top, number][] = child
    ? [['cTee', Top.TEE, near(0.95, 0.55)], ['cHood', Top.KNIT, near(0.45, 0.4)], ['cPuffer', Top.ZIP, near(0, 0.42) * 1.4], [f ? 'cDress' : 'cTee', f ? Top.DRESS : Top.TEE, near(0.95, 0.45)]]
    : f
      ? [['fTee', Top.TEE, near(0.75, 0.40)], ['fTeeShorts', Top.TEE, near(1, 0.30) * 0.7], ['fDress', Top.DRESS, near(0.95, 0.40) * 0.8], ['fSkirt', Top.TEE, near(0.85, 0.35) * 0.45], ['fWide', Top.SHIRT, near(0.60, 0.35) * 0.7], ['fKnit', Top.KNIT, near(0.40, 0.33)], ['fJacket', Top.ZIP, near(0.42, 0.30) * 0.9], ['fCoat', Top.COAT, near(0.10, 0.36) * 1.2], ['fParka', Top.ZIP, near(0, 0.32)], ['fPuffer', Top.ZIP, near(0, 0.33) * 1.2]]
      : [['mTee', Top.TEE, near(0.80, 0.42)], ['mTeeShorts', Top.TEE, near(1, 0.33) * 0.9], ['mShirt', Top.SHIRT, near(0.68, 0.36)], ['mHood', Top.KNIT, near(0.40, 0.33)], ['mBlazer', Top.SUIT, near(0.50, 0.36) * 0.75], ['mCoat', Top.COAT, near(0.10, 0.34) * 0.9], ['mParka', Top.ZIP, near(0.08, 0.36)], ['mPuffer', Top.ZIP, near(0.05, 0.36)], ['mScarf', Top.COAT, near(0, 0.28)]];
  const all = wear.reduce((s, w) => s + w[2], 0) || 1;
  let x = r() * all, k = 0;
  while (k < wear.length - 1 && (x -= wear[k][2]) > 0) k++;
  let [outfit, top] = wear[k];
  if (photo && !child) { if (warm > 0.7) [outfit, top] = f ? ['fTee', Top.TEE] : ['mTee', Top.TEE]; else if (warm > 0.3) [outfit, top] = f ? ['fJacket', Top.ZIP] : ['mHood', Top.KNIT]; }
  if (old && (outfit === 'fTeeShorts' || outfit === 'mTeeShorts')) [outfit, top] = f ? ['fTee', Top.TEE] : ['mShirt', Top.SHIRT];
  const O = OUTFITS[outfit], covered = O.hem < 0.7;

  const tone = Math.min(SKIN.length - 1, Math.floor(r() ** 1.15 * SKIN.length)), dark = tone > 3, skin = SKIN[tone];
  const rh = r(), hairHex = old ? pick(HAIR_OLD) : dark || rh < 0.35 ? pick(HAIR_DARK) : pick(HAIR_ANY);
  const rs = r(), style = child ? (f ? (rs < 0.4 ? 'pony' : rs < 0.7 ? 'bob' : 'long') : 'child')
    : f ? (old ? (rs < 0.6 ? 'bob' : rs < 0.8 ? 'lowBun' : 'curly') : tone > 5 && rs < 0.4 ? 'afro' : rs < 0.27 ? 'long' : rs < 0.45 ? 'wavy' : rs < 0.62 ? 'bob' : rs < 0.80 ? 'pony' : rs < 0.91 ? 'lowBun' : 'bun')
      : old ? (rs < 0.45 ? 'thin' : rs < 0.62 ? 'none' : 'crop') : tone > 5 ? (rs < 0.6 ? 'buzz' : rs < 0.8 ? 'curly' : 'none') : rs < 0.40 ? 'crop' : rs < 0.62 ? 'sidePart' : rs < 0.74 ? 'curly' : rs < 0.82 ? 'wavyMan' : rs < 0.90 ? 'buzz' : rs < 0.96 ? 'thin' : 'none';
  const rt = r(), hat = photo ? 'none' : style === 'afro' || style === 'bun' ? 'none' : warm < 0.3 ? (rt < 0.42 ? 'beanie' : 'none') : warm > 0.6 ? (rt < 0.13 ? 'cap' : rt < 0.18 && f ? 'sunHat' : 'none') : rt < 0.06 ? 'beanie' : rt < 0.11 ? 'cap' : 'none';
  const faceOf = child ? (f ? 13 : 12) : old ? (f ? 11 : 5) : (f ? 6 : 0) + Math.floor(r() * 5);

  const jeans = top !== Top.SUIT && r() < (top === Top.COAT ? 0.35 : 0.55), short = O.leg > 0.3, slim = O.legEase[1] < 0.008 && f, bottom = short ? pick(SHORTS) : jeans ? pick(DENIM) : slim ? pick(TIGHT) : pick(CHINO);
  const loud = child ? pick(BRIGHT) : 0, rc = r();
  const topHex = child && rc < 0.75 ? loud : top === Top.TEE ? pick(TEE) : top === Top.SHIRT ? pick(SHIRT) : top === Top.KNIT ? pick(KNIT) : top === Top.SUIT ? pick(JACKET) : top === Top.DRESS ? pick(DRESS) : top === Top.COAT ? pick(f ? COAT_F : COAT_M) : rc > 0.92 ? pick(BRIGHT) : pick(PARKA);
  const rp = r(), pattern = top === Top.TEE ? (rp < 0.16 ? Pattern.STRIPES : rp < (child ? 0.6 : 0.32) ? Pattern.PRINT : 0) : top === Top.SHIRT ? (rp < 0.25 ? Pattern.CHECK : rp < 0.42 ? Pattern.STRIPES : 0) : top === Top.DRESS ? (rp < 0.62 ? Pattern.FLOWERS : 0) : top === Top.SUIT ? (rp < 0.35 ? Pattern.TIE : 0) : top === Top.COAT || top === Top.ZIP ? (rp < (O.quilt ? 0.25 : 0.5) && O.collar !== 'scarf' ? Pattern.OPEN : 0) : 0;
  const inner = top === Top.SUIT ? pick(SHIRT) : r() < 0.5 ? pick(KNIT) : pick(TEE), accent = top === Top.SUIT ? pick(TIE) : top === Top.DRESS ? 0xe8e0d2 : O.collar === 'scarf' ? pick([...KNIT, ...BRIGHT]) : pick([0xeae8e2, 0x1b1b1d, 0x9a3a32, 0x2f4b7c, 0xc9a545, 0x5f7a58]);
  const rk = r(), smart = top === Top.SUIT || (top === Top.COAT && rk < 0.6), shoe = child ? 'sneaker' : f && (top === Top.DRESS || O.skirt) ? (rk < 0.6 ? 'flat' : 'sneaker') : warm < 0.35 && rk < 0.55 && O.legEase[2] < 0.023 ? 'boot' : smart ? 'leather' : rk < 0.75 ? 'sneaker' : f ? (warm > 0.6 || O.legEase[2] > 0.022 ? 'flat' : 'boot') : 'leather';
  const shoeHex = shoe === 'sneaker' ? pick(CANVAS) : pick(LEATHER), sole = shoe === 'sneaker' ? 0xdcd9d1 : 0x171614;
  const bare = !O.leg || short, tights = bare && f && !short && (warm < 0.6 || r() < 0.15) ? pack(pick(TIGHT)) : -1, socks = r() < 0.6 ? 0xe2e0da : 0x232326;

  const rb = r(), prop = photo || O.quilt && rb < 0.5 ? 'none' : child ? (rb < 0.3 && !O.quilt ? 'backpack' : 'none') : rb < 0.15 ? (O.quilt || covered ? 'none' : 'backpack') : rb < 0.36 ? (f && !O.quilt ? 'tote' : 'none') : rb < 0.44 ? (f ? 'handbag' : 'none') : rb < 0.51 ? 'shopping' : rb < 0.61 && !O.quilt && O.hem > 0.8 ? 'crossbody' : 'none';
  const n = (r() + r() + r()) / 1.5 - 1, height = child ? 1.06 + r() * 0.42 : (f ? 1.635 : 1.765) + n * 0.105 - (old ? 0.03 : 0);
  const heavy = child ? r() * 0.35 : Math.max(-0.12, (r() + r()) * 0.62 - 0.32 + (old ? 0.18 : 0));
  const beard = f || child ? 0 : r() < 0.18 ? 2 : r() < 0.38 ? 1 : 0, glasses = child ? 0 : warm > 0.6 && r() < 0.16 ? 2 : r() < (old ? 0.5 : 0.17) ? 1 : 0;
  // a young child's head is nearly as big as a grown-up's
  const headScale = child ? 1 + (1.75 / height - 1) * 0.62 : f ? 1.0 + (1.63 / height - 1) * 0.4 + 0.02 : 1.0 + (1.76 / height - 1) * 0.4;
  const row = [
    OUTFIT_NAMES.indexOf(outfit), faceOf, HAIR_NAMES.indexOf(hat === 'none' ? style : style === 'pony' || style === 'bun' ? 'lowBun' : ['long', 'wavy', 'bob', 'lowBun'].includes(style) ? style : 'buzz'), HATS.indexOf(hat as 'cap'),
    SHOES.indexOf(shoe as 'boot') + (f || child ? 4 : 0), PROPS.indexOf(prop as 'tote'), heavy, headScale,
    pack(skin), pack(hairHex), pack(topHex), pack(inner),
    pack(bottom), pack(accent), pack(shoeHex), pack(sole),
    pack(pick(BAGS)), pack(warm < 0.4 ? pick(KNIT) : pick(TEE)), tights, pack(socks),
    top, jeans && !short ? 1 : short ? 2 : slim ? 3 : 0, pattern, r() * 100,
    beard, glasses, old ? 1 : 0.15 * r(), f ? 1 : 0,
    O.hem, O.collar === 'hood' ? 1 : O.collar === 'scarf' ? 2 : O.quilt ? 3 : 0, style === 'none' ? 0.2 : style === 'thin' ? 0.45 : style === 'buzz' || hat !== 'none' ? 0.82 : 0.93, dark ? 1 : 0,
    O.ease, style === 'curly' || style === 'afro' ? 1 : 0, 0, 0,
  ];
  return { female: f, child, old, height, prop: prop as Person['prop'], row, r: r() };
}
export const LOOK_TEXELS = 9;

// ------------------------------------------------------------------------------------------------ cloth

let cloth: THREE.DataTexture | null = null;
/** Creases in a square of cloth, tileable: rg the slope across and along, b how deep it lies. Most run across. */
function clothTexture(): THREE.DataTexture {
  if (cloth) return cloth;
  const S = 256, h = new Float32Array(S * S), r = mulberry(77);
  for (let i = 0; i < 150; i++) {
    // one crease: a bent line with a crest beside a valley
    const cx = r() * S, cy = r() * S, a = (r() - 0.5) * 1.5 + (r() < 0.18 ? 1.3 : 0), L = 16 + r() * 60, w = 2.6 + r() * 5.5, bend = (r() - 0.5) * 0.02, amp = (0.4 + r() * 0.6) * w * 0.17, c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L + w * 4);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = x * c + y * s, v = -x * s + y * c - bend * u * u;
      if (Math.abs(u) > L || Math.abs(v) > w * 3.5) continue;
      const k = ((Math.floor(cy) + y + S * 4) % S) * S + ((Math.floor(cx) + x + S * 4) % S);
      h[k] += amp * (1 - (u / L) ** 2) ** 2 * (Math.exp(-((v / w) ** 2)) - 0.7 * Math.exp(-(((v - w * 1.5) / w) ** 2)));
    }
  }
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const q = (i: number, j: number) => h[((j + S) % S) * S + ((i + S) % S)], k = (y * S + x) * 4;
    d[k] = Math.max(0, Math.min(255, 128 + (q(x + 1, y) - q(x - 1, y)) * 150));
    d[k + 1] = Math.max(0, Math.min(255, 128 + (q(x, y + 1) - q(x, y - 1)) * 150));
    d[k + 2] = Math.max(0, Math.min(255, 160 + q(x, y) * 60));
    d[k + 3] = 255;
  }
  cloth = new THREE.DataTexture(d, S, S);
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping;
  cloth.magFilter = THREE.LinearFilter;
  cloth.minFilter = THREE.LinearMipmapLinearFilter;
  cloth.generateMipmaps = true;
  cloth.anisotropy = 4;
  cloth.needsUpdate = true;
  return cloth;
}

// ------------------------------------------------------------------------------------------------ shaders

export interface Tables { shapes: THREE.DataTexture; poses: THREE.DataTexture; looks: THREE.DataTexture; clock: N }

const qrot = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** Per person: pa = x y z yaw, pb = the two frames of the pose, how far between them, scale, pc = look, hands, a standing frame and how much of it. */
export const pa = () => attribute('pa', 'vec4') as N, pb = () => attribute('pb', 'vec4') as N, pc = () => attribute('pc', 'vec4') as N;

const pose = (T: Tables, bone: N, k: number, row: N): N => textureLoad(T.poses, ivec2(bone.mul(2).add(k), row), int(0));

/** What a bone does to the body now: a turn and a shift. */
function boneAt(T: Tables, bone: N, B: N, C: N): { q: N; t: N } {
  const r0 = int(B.x.add(0.5)), r1 = int(B.y.add(0.5));
  const q = mix(pose(T, bone, 0, r0), pose(T, bone, 0, r1), B.z).toVar(), t = mix(pose(T, bone, 1, r0).xyz, pose(T, bone, 1, r1).xyz, B.z).toVar();
  If(C.w.greaterThan(0.001), () => {
    const s = int(C.z.add(0.5)), qs = pose(T, bone, 0, s).toVar();
    q.assign(mix(q, qs.mul(select(dot(q, qs).lessThan(0), float(-1), float(1))), C.w));
    t.assign(mix(t, pose(T, bone, 1, s).xyz, C.w));
  });
  return { q: normalize(q), t };
}

const look = (T: Tables, k: number, row: N): N => textureLoad(T.looks, ivec2(int(k), row), int(0));

export function personMaterial(T: Tables, level: 0 | 1 | 2): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), near = level === 0;
  const vP = varyingProperty('vec4', 'pP') as N, vN = varyingProperty('vec3', 'pN') as N, vU = varyingProperty('vec4', 'pU') as N, vA = varyingProperty('vec3', 'pA') as N, vW = varyingProperty('float', 'pW') as N;

  mat.positionNode = Fn(() => {
    const at = attribute('at', 'vec4') as N, A = pa(), B = pb().toVar(), C = pc().toVar(), row = int(C.x.add(0.5)), which = int(at.z.add(0.5));
    const l0 = look(T, 0, row), l1 = look(T, 1, row).toVar();
    const hands = C.y, right = floor(hands.div(8)), left = hands.sub(right.mul(8));
    const model = select(which.lessThan(Set.HAIR), select(which.equal(Set.BODY), l0.x, l0.y), select(which.lessThan(Set.SHOE), select(which.equal(Set.HAIR), l0.z, l0.w), select(which.lessThan(Set.HAND_L), select(which.equal(Set.SHOE), l1.x, l1.y), select(which.equal(Set.HAND_L), left, right))));
    const first = int(at.x.add(0.5)).add(int(model.add(0.5)).mul(int(at.y.add(0.5)))).toVar(), tx = first.mod(TEX_W), ty = first.div(TEX_W);
    const shape = (k: number) => textureLoad(T.shapes, ivec2(tx.add(k), ty), int(0));
    const s0 = shape(0).toVar(), s1 = shape(1).toVar(), s2 = shape(2).toVar(), s3 = shape(3).toVar();
    const p = s0.xyz.add(s2.xyz.mul(l1.z)).toVar(), n = s1.xyz.toVar();
    // hair lies flat under a hat
    If(at.w.equal(Part.HAIR).and(l0.w.greaterThan(0.5)), () => { p.assign(p.sub(vec3(0, 1.63, -0.012)).mul(mix(float(1), float(0.86), smoothstep(1.585, 1.63, p.y))).add(vec3(0, 1.63, -0.012))); });
    // trousers go into boots
    If(at.w.equal(Part.PANTS).and(l1.x.sub(2).mul(l1.x.sub(6)).equal(0)), () => { const axis = vec2(p.x.sign().mul(HIP_X), 0); p.xz.assign(mix(p.xz, axis, smoothstep(0.27, 0.205, p.y).mul(0.45))); });
    // a strap lies on whatever is worn under it
    If(at.w.greaterThan(Part.PHONE).or(at.w.equal(Part.BAG)), () => { p.xz.addAssign(normalize(p.xz).mul(look(T, 8, row).x.sub(0.012).mul(step(1.05, p.y)))); });
    if (level) p.addAssign(n.mul(level === 1 ? 0.0025 : 0.007));
    If(which.greaterThanEqual(Set.HEAD).and(which.lessThanEqual(Set.HAT)), () => { p.assign(p.sub(vec3(0, 1.52, -0.012)).mul(l1.w).add(vec3(0, 1.52, -0.012))); });
    const code = int(s1.w.add(0.5)), wb = s2.w, wc = s3.x, wa = oneMinus(wb.add(wc));
    const a = boneAt(T, code.mod(32), B, C), out = qrot(a.q, p).add(a.t).mul(wa).toVar(), no = qrot(a.q, n).mul(wa).toVar(), up = qrot(a.q, vec3(0, 1, 0)).mul(wa).toVar();
    const more = (b: N, w: N) => If(w.greaterThan(0.002), () => {
      const g = boneAt(T, b, B, C);
      out.addAssign(qrot(g.q, p).add(g.t).mul(w)); no.addAssign(qrot(g.q, n).mul(w)); up.addAssign(qrot(g.q, vec3(0, 1, 0)).mul(w));
    });
    more(code.div(32).mod(32), wb);
    more(code.div(1024), wc);
    const cs = cos(A.w), sn = sin(A.w), turn = (v: N) => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
    vP.assign(vec4(s0.xyz, s0.w));
    vU.assign(vec4(s3.yzw, at.w));
    vN.assign(turn(normalize(no)));
    vA.assign(turn(up));
    vW.assign(C.x);
    return turn(out).mul(B.w).add(A.xyz);
  })();

  // what the painting leaves for the light
  const row = int(vW.add(0.5)), l = (k: number) => look(T, k, row);
  const part = floor(vU.w.add(0.5)), q = vP.xyz, ao = vP.w, is = (k: number) => part.equal(k);
  const rough = property('float', 'oR'), slope = property('vec2', 'oS'), worn = property('vec3', 'oC');

  mat.colorNode = Fn(() => {
    const lC = l(2).toVar(), lD = l(3).toVar(), lE = l(4).toVar(), lF = l(5).toVar(), lG = l(6).toVar(), lH = l(7).toVar();
    const facing = dot(normalize(vN), normalize(cameraPosition.sub(positionWorld))).clamp(0, 1).toVar();
    const c = vec3(0.5).toVar(), ax = abs(q.x).toVar(), y = q.y.toVar(), w = max(fwidth(y), 0.00035).toVar(), seed = lF.w;
    const top = lF.x, bottom = lF.y, pattern = lF.z, hem = lH.x, front = smoothstep(0.02, 0.06, q.z).toVar();
    const topIs = (k: number) => top.equal(k), patIs = (k: number) => pattern.equal(k);
    const edge = (d: N, soft: N | number = 0) => smoothstep(w.add(soft), w.negate().sub(soft), d); // 1 where d < 0
    const line = (d: N, half: number) => smoothstep(w.mul(1.2).add(half), float(half).sub(w.mul(0.2)).max(0), abs(d)).mul(clamp(float(half * 2.5).div(w), 0.15, 1));
    const fine = near ? smoothstep(0.0035, 0.0012, w) : float(0);
    rough.assign(0.86);
    slope.assign(vec2(0));
    const uv = vU.xy, fuzz = near ? texture(noiseTexture(), uv.mul(9).add(seed)).b.toVar() : float(0.5);

    // skin is less yellow than a picture of it
    const tone = unpack(lC.x), flesh = mix(vec3(dot(tone, vec3(0.3, 0.6, 0.1))), tone, 1.06).max(0.005).mul(0.94).toVar();

    If(is(Part.TOP).or(is(Part.SLEEVE)).or(is(Part.COLLAR)), () => {
      c.assign(unpack(lC.z));
      const body = is(Part.TOP);
      If(body, () => {
        If(topIs(Top.SUIT), () => {
          // shirt in the opening, lapels turned back either side, a button below
          const half = y.sub(1.175).mul(0.30).clamp(0, 0.085), d = ax.sub(half), open = edge(d).mul(front).mul(step(1.175, y));
          const lapel = edge(d.sub(0.030).add(smoothstep(1.40, 1.36, y).mul(smoothstep(1.24, 1.30, y).oneMinus()).mul(0.02))).mul(front).mul(step(1.19, y)).mul(oneMinus(open));
          const notch = line(y.sub(1.405).add(ax.sub(half).mul(0.4)), 0.0012).mul(lapel);
          const shirt = unpack(lC.w).mul(mix(float(0.62), float(1), smoothstep(0, -0.02, d))).toVar();
          shirt.mulAssign(oneMinus(line(q.x, 0.0012).mul(0.18)));
          const tie = edge(ax.sub(mix(float(0.026), float(0.016), smoothstep(1.2, 1.46, y)))).mul(step(y, 1.485));
          shirt.assign(mix(shirt, unpack(lD.y).mul(mix(float(0.75), float(1), step(0.5, fract(q.x.add(y).mul(60))).mul(fine).add(oneMinus(fine).mul(0.5)))), tie.mul(patIs(Pattern.TIE).select(1, 0))));
          c.mulAssign(oneMinus(line(d.sub(0.030), 0.0016).mul(lapel.add(0.4)).mul(step(1.19, y)).mul(front).mul(0.45)).mul(lapel.mul(0.10).add(1)).mul(oneMinus(notch.mul(0.5))));
          c.mulAssign(oneMinus(line(q.x.sub(0.012).add(y.sub(1.0).mul(0.05)), 0.0018).mul(step(y, 1.175)).mul(front).mul(0.55)));
          c.mulAssign(oneMinus(edge(length(vec2(q.x.sub(0.004), y.sub(1.13))).sub(0.007)).mul(front).mul(0.6)));
          c.mulAssign(oneMinus(line(y.sub(0.985).sub(ax.mul(0.12)), 0.0016).mul(edge(abs(ax.sub(0.105)).sub(0.045))).mul(front).mul(0.5)));
          c.assign(mix(c, shirt, open));
        }).ElseIf(topIs(Top.COAT).or(topIs(Top.ZIP)), () => {
          const open = patIs(Pattern.OPEN), half = float(0.030).add(y.sub(1.0).mul(0.09)).add(sin(y.mul(9).add(seed)).mul(0.006)).clamp(0.012, 0.085), d = ax.sub(half);
          const gap = edge(d).mul(front).mul(open.select(1, 0)).toVar();
          const under = mix(unpack(lD.x), unpack(lC.w), smoothstep(0.945, 0.95, y)).mul(mix(float(0.35), float(0.85), smoothstep(0, -0.035, d)));
          const lap = topIs(Top.COAT).select(edge(ax.sub(y.sub(1.20).mul(0.34).clamp(0, 0.09)).sub(0.03)).mul(step(1.20, y)).mul(front), 0);
          c.mulAssign(oneMinus(line(ax.sub(y.sub(1.20).mul(0.34).clamp(0, 0.09)).sub(0.03), 0.0018).mul(step(1.2, y)).mul(front).mul(topIs(Top.COAT).select(0.45, 0))).mul(lap.mul(0.08).add(1)));
          const shut = oneMinus(gap), at = open.select(half, topIs(Top.COAT).select(float(0.055), float(0)));
          c.mulAssign(oneMinus(line(open.select(ax, q.x).sub(at), 0.0024).mul(front).mul(0.55)));
          // buttons on a coat, a zip on anything else; slanted pockets on both
          const b = length(vec2(ax.sub(0.030), fract(y.sub(0.02).div(0.135)).sub(0.5).mul(0.135))).sub(0.0105);
          c.mulAssign(oneMinus(edge(b).mul(front).mul(step(y, 1.24)).mul(topIs(Top.COAT).select(open.select(0, 0.6), 0))));
          c.assign(mix(c, vec3(0.35, 0.34, 0.33), line(q.x, 0.003).mul(front).mul(topIs(Top.ZIP).select(open.select(0, 0.45), 0)).mul(shut)));
          const pk = line(ax.sub(0.115).add(y.sub(1.0).mul(0.28)), 0.0022).mul(edge(abs(y.sub(1.0)).sub(0.075))).mul(front);
          c.mulAssign(oneMinus(pk.mul(0.55).mul(shut)));
          If(lH.y.equal(3), () => { c.mulAssign(oneMinus(line(fract(y.div(0.062).add(0.02)).sub(0.5).abs().sub(0.5).mul(0.062), 0.0022).mul(0.3))); });
          c.assign(mix(c, under, gap));
        }).ElseIf(topIs(Top.KNIT), () => {
          const rib = smoothstep(hem.add(0.050), hem.add(0.046), y), ribs = abs(fract(atan(q.x, q.z).mul(26)).sub(0.5)).mul(2);
          c.mulAssign(oneMinus(rib.mul(mix(float(0.10), ribs.mul(0.30), fine))));
          c.mulAssign(oneMinus(line(y.sub(hem).sub(0.048), 0.0016).mul(0.3)));
          If(lH.y.equal(1), () => {
            // a pouch in front and two cords
            const pouch = max(ax.sub(mix(float(0.125), float(0.075), smoothstep(1.02, 1.12, y))), abs(y.sub(1.045)).sub(0.080));
            c.mulAssign(oneMinus(line(pouch, 0.0016).mul(front).mul(0.42)));
            const cord = edge(abs(ax.sub(0.030).add(sin(y.mul(30)).mul(0.002))).sub(0.0028)).mul(step(1.30, y)).mul(step(y, 1.475)).mul(front);
            c.assign(mix(c, unpack(lD.y).mul(0.8), cord.mul(0.8)));
          });
        }).ElseIf(topIs(Top.SHIRT), () => {
          const plk = line(q.x.sub(0.014), 0.0012).add(line(q.x.add(0.014), 0.0009)).mul(front), btn = edge(length(vec2(q.x, fract(y.div(0.088)).sub(0.5).mul(0.088))).sub(0.0052)).mul(front);
          c.mulAssign(oneMinus(plk.mul(0.28)).mul(oneMinus(btn.mul(0.35))));
          const pocket = max(abs(q.x.sub(0.082)).sub(0.050), abs(y.sub(1.315)).sub(0.058));
          c.mulAssign(oneMinus(line(pocket, 0.0011).mul(front).mul(0.25)));
        }).ElseIf(topIs(Top.DRESS), () => { c.mulAssign(oneMinus(line(y.sub(1.115), 0.003).mul(0.35))); })
          .Else(() => {
            c.mulAssign(oneMinus(line(y.sub(hem).sub(0.018), 0.0011).mul(0.28)));
            // a mark on the chest: a ring, or a line of something like words
            const round = abs(length(vec2(q.x, y.sub(1.315))).sub(0.040)).sub(0.010), cell = floor(vec2(q.x.mul(62), 0).add(seed)), tall = fract(sin(cell.x.mul(12.99)).mul(43758.5));
            const word = max(ax.sub(0.075), abs(y.sub(1.325)).sub(tall.mul(0.006).add(0.007))), gaps = step(0.22, fract(q.x.mul(62).add(seed))).mul(step(0.12, tall));
            const ink = select(fract(seed.mul(5.7)).lessThan(0.5), edge(round), edge(word).mul(mix(float(0.7), gaps, fine)));
            c.assign(mix(c, unpack(lD.y), ink.mul(front).mul(patIs(Pattern.PRINT).select(0.85, 0))));
          });
      }).ElseIf(is(Part.SLEEVE), () => {
        const cuff = select(topIs(Top.KNIT).or(lH.y.equal(3)), uv.y.sub(0.507), float(-1));
        c.mulAssign(oneMinus(step(0, cuff).mul(mix(float(0.12), abs(fract(uv.x.mul(330)).sub(0.5)).mul(0.5), fine))));
        c.mulAssign(oneMinus(line(uv.y.sub(select(top.equal(Top.TEE), float(0.185), float(0.488))), 0.0011).mul(select(top.equal(Top.SHIRT).or(topIs(Top.TEE)), float(0.3), float(0)))));
        c.assign(mix(c, unpack(lC.w), smoothstep(0.543, 0.545, uv.y).mul(topIs(Top.SUIT).select(1, 0))));
      }).Else(() => {
        If(topIs(Top.SUIT).or(topIs(Top.COAT)).or(topIs(Top.ZIP).and(lH.y.equal(0))), () => {
          // the shirt's collar stands inside the jacket's
          c.assign(mix(c, unpack(lC.w), step(atan(ax, q.z), 1.10)));
        });
        If(lH.y.equal(2), () => { c.assign(unpack(lD.y)); c.mulAssign(mix(float(1), abs(fract(uv.x.mul(120).add(uv.y.mul(60))).sub(0.5)).mul(0.9).add(0.55), fine)); });
        c.mulAssign(topIs(Top.TEE).or(topIs(Top.KNIT)).select(0.93, 1));
      });
      // pattern of the cloth itself, straight on a front and a back sewn together at the sides
      const panel = q.x.mul(ax.div(0.18).pow(4).mul(0.35).add(1)).add(step(q.z, 0).mul(0.37));
      If(patIs(Pattern.STRIPES), () => {
        const s = select(topIs(Top.SHIRT), select(is(Part.TOP), panel.mul(62), uv.x.mul(62)), select(is(Part.TOP), y.mul(19), uv.y.mul(19).add(0.1)));
        c.assign(mix(c, unpack(lD.y), smoothstep(0.42, 0.52, abs(fract(s).sub(0.5)).mul(2).mul(topIs(Top.SHIRT).select(0.62, 0.9))).mul(topIs(Top.SHIRT).select(0.4, 0.9)).mul(smoothstep(0.6, 0.25, fwidth(s)))));
      }).ElseIf(patIs(Pattern.CHECK), () => {
        const s = select(is(Part.TOP), vec2(panel.mul(22), y.mul(22)), vec2(uv.x.mul(22), uv.y.mul(22))), a = abs(fract(s).sub(0.5)).mul(2);
        c.mulAssign(mix(vec3(1), unpack(lD.x).mul(0.9).add(0.12), smoothstep(0.45, 0.55, a.x).mul(0.55).add(smoothstep(0.45, 0.55, a.y).mul(0.55)).min(1)));
      }).ElseIf(patIs(Pattern.FLOWERS), () => {
        const s = select(is(Part.TOP), vec2(panel.mul(36), y.mul(36)), uv.mul(36)).add(vec2(seed, 0)), i = floor(s), r1 = fract(sin(dot(i, vec2(127.1, 311.7))).mul(43758.5)), r2 = fract(r1.mul(91.7));
        const o = fract(s).sub(0.5).sub(vec2(r1, r2).sub(0.5).mul(0.45)), petal = length(o).add(cos(atan(o.y, o.x).mul(5)).mul(0.05));
        const leaf = smoothstep(0.27, 0.22, petal).mul(step(0.35, r2));
        c.assign(mix(c, mix(unpack(lD.y), unpack(lC.w).add(0.1), step(0.6, r1)), leaf.mul(0.85)));
        c.mulAssign(oneMinus(smoothstep(0.10, 0.06, length(o)).mul(0.45)));
      });
      rough.assign(select(lH.y.equal(3), float(0.52), select(topIs(Top.ZIP), float(0.72), float(0.88))));
    }).ElseIf(is(Part.PANTS).or(is(Part.SKIRT)), () => {
      c.assign(unpack(lD.x));
      const gx = ax.sub(0.09), f = smoothstep(-0.01, 0.045, q.z);
      If(is(Part.SKIRT), () => { c.mulAssign(oneMinus(line(y.sub(0.985), 0.0016).mul(0.4))); })
        .ElseIf(bottom.equal(1), () => {
          // worn pale down the thighs and at the knees, stitched, a little blue left in the seams
          const worn = f.mul(smoothstep(0.50, 0.66, y).mul(smoothstep(0.95, 0.76, y)).mul(smoothstep(0.075, 0.0, abs(gx))).add(smoothstep(0.075, 0.0, abs(y.sub(0.485))).mul(0.55))).add(smoothstep(-0.05, -0.1, q.z).mul(smoothstep(0.08, 0, abs(y.sub(0.90)))).mul(0.5));
          c.mulAssign(worn.mul(0.75).add(0.86));
          c.addAssign(worn.mul(vec3(0.020, 0.024, 0.028)));
          const seam = line(q.z.sub(0.004), 0.0014).mul(step(0, gx)).mul(step(y, 0.93));
          c.mulAssign(oneMinus(seam.mul(0.35)));
          const pocket = max(abs(ax.sub(0.080)).sub(0.052), abs(y.sub(0.918)).sub(0.052));
          c.assign(mix(c, vec3(0.42, 0.27, 0.12), line(pocket, 0.0008).mul(step(q.z, -0.03)).mul(0.4).mul(fine)));
          c.mulAssign(oneMinus(line(pocket, 0.0018).mul(step(q.z, -0.03)).mul(0.3)));
        }).Else(() => { c.mulAssign(oneMinus(line(gx, 0.0014).mul(f).mul(step(y, 0.80)).mul(bottom.equal(0).select(0.16, 0)))); });
      If(is(Part.PANTS), () => {
        const slant = line(ax.sub(0.115).sub(y.sub(0.95).mul(-0.55)), 0.0015).mul(edge(abs(y.sub(0.95)).sub(0.05))).mul(f), fly = line(q.x.sub(0.006), 0.0014).mul(f).mul(step(0.86, y));
        c.mulAssign(oneMinus(slant.mul(0.4).add(fly.mul(0.35)).mul(bottom.lessThan(2.5).select(1, 0))));
        c.mulAssign(oneMinus(line(y.sub(select(bottom.equal(2), float(0.52), float(0.075))), 0.001).mul(0.2)));
        // a belt, where the shirt is short enough to show one
        const belt = edge(abs(y.sub(0.992)).sub(0.016));
        c.assign(mix(c, vec3(0.045, 0.030, 0.020), belt.mul(bottom.lessThan(1.5).select(1, 0))));
      });
      rough.assign(select(bottom.equal(3), float(0.70), float(0.88)));
    }).ElseIf(is(Part.LEG).or(is(Part.ARM)).or(is(Part.HAND)), () => {
      c.assign(flesh);
      rough.assign(0.62);
      If(is(Part.LEG), () => {
        c.mulAssign(vec3(1.0, 0.98, 0.97).mul(oneMinus(smoothstep(0.03, 0.0, abs(y.sub(0.50))).mul(smoothstep(0.0, 0.04, q.z)).mul(0.10))));
        c.assign(mix(c, unpack(lE.w), step(y, 0.150).mul(lG.w.lessThan(0.5).or(bottom.equal(2)).select(1, 0))));
        If(lE.z.greaterThan(-0.5), () => { c.assign(mix(unpack(lE.z), unpack(lC.x), facing.pow(2).mul(0.16))); });
      }).ElseIf(is(Part.HAND), () => {
        // knuckles and finger ends are a little redder, the gaps between fingers dark
        c.mulAssign(mix(vec3(1), vec3(1.06, 0.88, 0.84), step(0.09, uv.x).mul(smoothstep(0.7, 1.0, uv.y)).mul(0.6).add(0.15)));
      });
          }).ElseIf(is(Part.HEAD).or(is(Part.EAR)), () => {
      const skin = flesh.toVar(), hair = unpack(lC.y).mul(0.75).toVar();
      c.assign(skin);
      rough.assign(0.60);
      If(is(Part.EAR), () => { c.mulAssign(vec3(1.05, 0.86, 0.82)); }).Else(() => {
        const fx = abs(uv.x).toVar(), fy = uv.y.toVar(), ahead = smoothstep(0.035, 0.055, q.z).toVar(), side = step(0, uv.x);
        // blood under the skin: cheeks, nose, chin
        const blush = smoothstep(0.024, 0.0, length(vec2(fx.sub(0.041), fy.sub(1.600).mul(1.2)))).add(smoothstep(0.016, 0.0, length(vec2(fx, fy.sub(1.590)))).mul(0.8)).mul(ahead);
        c.mulAssign(mix(vec3(1), vec3(1.06, 0.88, 0.86), blush.mul(0.5)));
        c.mulAssign(near ? fuzz.sub(0.5).mul(0.14).add(1) : 1);
        // beard, over the jaw and round the mouth
        const jaw = smoothstep(1.592, 1.572, fy.sub(smoothstep(0.03, 0.066, fx).mul(0.030))).mul(smoothstep(-0.030, -0.006, q.z)).mul(smoothstep(1.500, 1.518, fy)), upper = smoothstep(1.5745, 1.571, fy), lips = max(fx.sub(0.0245), abs(fy.sub(1.5555)).sub(0.0085));
        const chin = jaw.mul(max(upper, smoothstep(0.026, 0.036, fx))).mul(smoothstep(-0.001, 0.002, lips));
        const grain = near ? texture(noiseTexture(), vec2(uv.x.mul(60), fy.mul(24))).b.mul(0.7).add(0.55).clamp(0, 1) : float(0.8);
        c.assign(mix(c, mix(skin.mul(vec3(0.62, 0.60, 0.62)), hair, lG.x.sub(1).clamp(0, 1)), chin.mul(select(lG.x.greaterThan(1.5), grain.mul(0.95), select(lG.x.greaterThan(0.5), float(0.55), oneMinus(lG.w).mul(0.10))))));
        // hair cut to the scalp, and the roots of longer hair
        const root = near ? texture(noiseTexture(), vec2(uv.x.mul(26).add(q.z.mul(26)), fy.mul(9))).b.sub(0.5).mul(0.012) : float(0);
        c.assign(mix(c, hair, smoothstep(-0.005, 0.007, vU.z.add(root)).mul(lH.z)));

        // brows
        const bx = fx.sub(0.030), by = fy.sub(1.6535).sub(cos(bx.mul(62)).mul(0.0042).sub(0.0022)).add(bx.mul(0.05)), thick = mix(float(0.0036), float(0.0022), smoothstep(0.0, 0.017, bx)).mul(mix(float(1.1), float(0.72), lG.w));
        const strands = near ? texture(noiseTexture(), vec2(fx.mul(75).add(fy.mul(40)), fy.mul(30))).b.mul(1.1).add(0.35).clamp(0, 1) : float(1);
        const brow = smoothstep(thick.add(0.0012), thick.sub(0.0010), abs(by)).mul(smoothstep(0.0205, 0.0155, abs(bx))).mul(ahead);
        c.assign(mix(c, hair.mul(0.8), brow.mul(strands).mul(mix(float(0.85), float(0.55), step(0.5, lG.z)))));

        // eyes, under a lid that comes a little way over the iris, and closes now and then
        const blink = smoothstep(0.985, 0.992, fract(T.clock.mul(0.21).add(seed.mul(0.37)))).mul(smoothstep(1.0, 0.994, fract(T.clock.mul(0.21).add(seed.mul(0.37)))));
        const ex = fx.sub(0.0317), ey = fy.sub(1.6322).sub(ex.mul(0.075)), r = ex.div(0.0148), bow = oneMinus(r.mul(r)).max(0), up = bow.pow(0.8).mul(0.0052).mul(oneMinus(blink.mul(1.5))), low = bow.mul(-0.0040);
        const we = max(w, 0.0004), open = smoothstep(we.negate(), we.mul(0.5), up.sub(ey)).mul(smoothstep(we.negate(), we.mul(0.5), ey.sub(low))).mul(step(0.02, bow)).mul(ahead).toVar();
        const gaze = side.mul(2).sub(1).mul(0.0008), iris = length(vec2(ex.add(gaze), ey.sub(0.0004)));
        const white = vec3(0.48, 0.43, 0.40).mul(mix(float(0.42), float(1), smoothstep(0.0, 0.0042, up.sub(ey)))).mul(mix(float(0.75), float(1), smoothstep(1.0, 0.5, abs(r))));
        const irisCol = select(lH.w.greaterThan(0.5).or(fract(seed.mul(7.3)).lessThan(0.55)), vec3(0.055, 0.026, 0.012), mix(vec3(0.09, 0.13, 0.16), vec3(0.10, 0.11, 0.05), fract(seed.mul(3.1))));
        const eye = mix(white, irisCol.mul(smoothstep(0.0062, 0.002, iris).mul(0.8).add(0.35)), smoothstep(we.add(0.0056), float(0.0056).sub(we), iris)).toVar();
        eye.assign(mix(eye, vec3(0.006), smoothstep(we.add(0.0023), float(0.0023).sub(we.mul(0.5)), iris)));
        // lids: lashes above, a wet pink edge below, and the crease over them
        const lash = smoothstep(we.mul(1.3).add(0.0011), 0.0002, abs(ey.sub(up).sub(0.0004))).mul(smoothstep(0.0, 0.10, bow)).mul(ahead), crease = smoothstep(we.add(0.0011), 0.0, abs(ey.sub(bow.pow(0.6).mul(0.0086)).add(0.0006))).mul(smoothstep(1.15, 0.8, abs(r))).mul(ahead);
        c.mulAssign(oneMinus(crease.mul(0.30)));
        c.mulAssign(mix(vec3(1), vec3(0.88, 0.78, 0.76), smoothstep(0.019, 0.010, length(vec2(ex, ey.add(0.004).mul(1.5)))).mul(ahead).mul(0.6)));
        c.assign(mix(c, eye, open));
        rough.assign(mix(rough, float(0.12), open));
        c.assign(mix(c, vec3(0.012, 0.009, 0.008), lash.mul(mix(float(0.62), float(0.92), lG.w))));
        c.mulAssign(oneMinus(smoothstep(we.add(0.0008), 0.0, abs(ey.sub(low))).mul(smoothstep(0.0, 0.2, bow)).mul(ahead).mul(0.28)));

        // mouth
        const mw = float(0.0250), mx = fx.div(mw), taper = oneMinus(mx.mul(mx)).max(0), my = fy.sub(1.5560).add(mx.mul(mx).mul(0.0010)), upL = taper.pow(0.75).mul(0.0068).sub(smoothstep(0.0045, 0.0, fx).mul(0.0012)), loL = taper.pow(0.6).mul(-0.0088);
        const mouth = smoothstep(we.negate().sub(0.0007), 0.0006, upL.sub(my)).mul(smoothstep(we.negate().sub(0.0010), 0.0008, my.sub(loL))).mul(step(0.01, taper)).mul(ahead);
        const lipCol = c.mul(mix(vec3(0.84, 0.70, 0.70), vec3(0.80, 0.56, 0.58), lG.w));
        c.assign(mix(c, lipCol, mouth.mul(0.85)));
        c.mulAssign(oneMinus(smoothstep(we.add(0.0009), 0.0, abs(my)).mul(smoothstep(0.0, 0.12, taper)).mul(ahead).mul(0.62)));
        rough.assign(mix(rough, float(0.38), mouth));
        // nostrils
        c.mulAssign(oneMinus(smoothstep(0.0036, 0.0014, length(vec2(fx.sub(0.0075).mul(0.75), fy.sub(1.5790).mul(1.5)))).mul(ahead).mul(0.62)));
        // years
        if (near) c.mulAssign(oneMinus(smoothstep(0.0011, 0.0, abs(fract(fy.mul(120).add(sin(fx.mul(90)).mul(0.12))).sub(0.5).div(120))).mul(smoothstep(1.668, 1.674, fy)).mul(smoothstep(1.70, 1.69, fy)).mul(smoothstep(0.045, 0.02, fx)).mul(lG.z).mul(0.16)));

        // glasses: a frame and arms; dark lenses for the sun
        If(lG.y.greaterThan(0.5), () => {
          const gx = fx.sub(0.0325), gy = fy.sub(1.6315), box = length(max(vec2(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0)).sub(0.006).add(min(max(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0));
          const frame = smoothstep(we.add(0.0011), 0.0004, abs(box)).mul(ahead), arm = smoothstep(we.add(0.0014), 0.0006, abs(fy.sub(1.636))).mul(smoothstep(0.052, 0.058, fx)).mul(smoothstep(-0.022, -0.012, q.z)), bridge = smoothstep(we.add(0.0011), 0.0004, abs(fy.sub(1.6365))).mul(smoothstep(0.011, 0.009, fx)).mul(ahead);
          const lens = smoothstep(we, 0, box).mul(ahead);
          c.assign(mix(c, select(lG.y.greaterThan(1.5), vec3(0.012), c.mul(0.93).add(0.012)), lens));
          rough.assign(mix(rough, float(0.10), lens.mul(lG.y.greaterThan(1.5).select(1, 0.35))));
          c.assign(mix(c, vec3(0.025, 0.02, 0.018), max(frame, max(arm, bridge))));
        });
      });
    }).ElseIf(is(Part.HAIR), () => {
      c.assign(unpack(lC.y));
      rough.assign(0.72);
      if (near) {
        const s = texture(noiseTexture(), vec2(uv.x.mul(13), uv.y.mul(0.9).add(seed))).b, t = texture(noiseTexture(), vec2(uv.x.mul(4.1), uv.y.mul(1.7).add(seed))).r;
        c.mulAssign(s.mul(1.3).add(0.30).mul(t.mul(0.6).add(0.70)));
        slope.assign(vec2(s.sub(0.5).mul(1.7), t.sub(0.5).mul(0.5)));
        If(l(8).y.greaterThan(0.5), () => {
          // curls: laid from above on top of the head and round it below, so that they are the same size everywhere
          const over = smoothstep(1.70, 1.765, q.y), curl = (d: number) => mix(texture(noiseTexture(), vec2(uv.x.mul(9), q.y.mul(9)).add(seed).add(d)), texture(noiseTexture(), q.xz.mul(9).add(seed).add(d)), over), k = curl(0).toVar();
          c.assign(unpack(lC.y).mul(k.g.mul(1.7).add(0.15)));
          slope.assign(curl(0.004).rg.sub(k.rg).mul(9).add(k.bg.sub(0.5).mul(1.2)));
        });
      }
    }).ElseIf(is(Part.HAT), () => {
      c.assign(unpack(lE.y));
      const knit = uv.y;
      c.mulAssign(mix(float(1), abs(fract(uv.x.mul(230)).sub(0.5)).mul(0.6).add(0.7), fine.mul(look(T, 0, row).w.equal(1).select(1, 0))));
      c.mulAssign(oneMinus(line(knit.sub(1.692), 0.002).mul(look(T, 0, row).w.greaterThan(1.5).select(0.4, 0))));
    }).ElseIf(is(Part.SHOE), () => {
      const z = q.z, canvas = look(T, 1, row).x.mod(4).lessThan(0.5), sole = canvas.select(float(0.030).sub(smoothstep(0.05, 0.12, z).mul(0.006)), float(0.013).add(step(z, -0.028).mul(0.010)));
      c.assign(unpack(lD.z));
      If(canvas, () => {
        const lace = smoothstep(0.3, 0.5, abs(fract(z.mul(95)).sub(0.5)).mul(2)).mul(edge(abs(uv.x).sub(0.017))).mul(step(0.018, z)).mul(step(z, 0.098)).mul(step(0.05, y));
        c.mulAssign(oneMinus(line(z.sub(0.122).add(uv.x.mul(uv.x).mul(14)), 0.0012).mul(0.3)));
        // the panel the laces run through, a seam round the heel and one over the toes
        const panel = max(abs(uv.x).sub(0.027), max(float(0.012).sub(z), z.sub(0.105))), heel = line(z.add(0.030).sub(y.sub(0.05).mul(0.5)), 0.0012);
        c.mulAssign(oneMinus(line(panel, 0.0013).mul(step(0.05, y)).mul(0.42)).mul(oneMinus(heel.mul(0.35))).mul(oneMinus(edge(panel).mul(step(0.05, y)).mul(0.12))));
        c.assign(mix(c, unpack(lD.w).mul(0.8), lace.mul(0.75)));
        c.mulAssign(oneMinus(smoothstep(0.35, 0.05, abs(fract(z.mul(95)).sub(0.5)).mul(2)).mul(edge(abs(uv.x).sub(0.017))).mul(step(0.018, z)).mul(step(z, 0.098)).mul(step(0.05, y)).mul(0.5)));
        c.assign(mix(c, unpack(lD.y), edge(abs(z.sub(0.015).add(y.sub(0.05).mul(0.8))).sub(0.009)).mul(step(0.026, abs(uv.x))).mul(step(y, 0.082)).mul(0.6).mul(step(0.4, fract(seed.mul(1.7))))));
      });
      c.assign(mix(c, unpack(lD.w).mul(0.85), edge(y.sub(sole))));
      c.mulAssign(oneMinus(line(y.sub(sole), 0.0014).mul(0.5)));
      rough.assign(canvas.select(float(0.80), float(0.36)));
    }).ElseIf(is(Part.PHONE), () => {
      c.assign(vec3(0.012));
      rough.assign(0.18);
    }).Else(() => {
      c.assign(unpack(lE.x));
      If(is(Part.BAG), () => {
        If(l(1).y.equal(PROPS.indexOf('shopping')), () => {
          // paper, brown or white, with a shop's mark on it
          const paper = select(fract(seed.mul(3.3)).lessThan(0.55), vec3(0.40, 0.27, 0.16), vec3(0.66, 0.65, 0.62));
          c.assign(mix(paper, c, edge(max(abs(q.z.add(0.03)).sub(0.045), abs(uv.y).sub(0.022))).mul(0.8)));
        }).Else(() => { c.mulAssign(oneMinus(line(uv.y.sub(0.02), 0.002).mul(0.45)).mul(oneMinus(line(uv.y.add(0.075), 0.0016).mul(0.35)))); });
      }).Else(() => { c.mulAssign(0.82); });
      rough.assign(0.62);
    });

    // cloth creases: finer than the mesh, and the light and dark they make
    const cloth_ = part.lessThan(Part.LEG - 0.5).or(is(Part.HAT)).or(is(Part.BAG)).select(1, 0).mul(select(is(Part.PANTS).and(bottom.equal(3)), float(0.35), float(1)));
    if (near) {
      const amt = vU.z.mul(cloth_), a = texture(clothTexture(), uv.mul(1.9).add(vec2(seed.mul(0.37), seed.mul(0.61)))), b = texture(clothTexture(), vec2(uv.x.mul(4.7), uv.y.mul(4.1)).add(seed.mul(0.23)));
      slope.addAssign(a.rg.sub(0.502).mul(1.5).add(b.rg.sub(0.502).mul(0.55)).mul(amt));
      slope.addAssign(vec2(fuzz.sub(0.5), 0).mul(cloth_).mul(0.10));
      c.mulAssign(mix(float(1), a.b.mul(1.1).add(0.31).min(1.12), amt.min(1).mul(0.75)));
      // wool and cotton are never one flat colour
      c.mulAssign(mix(float(1), fuzz.mul(0.5).add(0.75), cloth_.mul(select(bottom.equal(1).and(is(Part.PANTS)), float(0.8), float(0.45)))));
    }
    const grazing = oneMinus(facing);
    c.mulAssign(grazing.pow(3).mul(0.30).mul(cloth_).add(1));
    worn.assign(c.mul(ao.mul(0.45).add(0.55)));
    return worn;
  })();
  mat.normalNode = Fn(() => {
    const n = normalize(vN).toVar();
    if (near) {
      const t = normalize(cross(vA, n).add(vec3(1e-5, 0, 0))), b = cross(n, t);
      n.assign(normalize(n.sub(t.mul(slope.x)).sub(b.mul(slope.y))));
    }
    return transformNormalToView(n);
  })();
  // hair ends in strands, not in an edge
  if (near) mat.maskNode = Fn(() => part.notEqual(Part.HAIR).or(texture(noiseTexture(), vec2(vU.x.mul(27), vU.y.mul(1.6))).b.mul(1.5).sub(0.25).greaterThan(vU.z.mul(1.1).sub(0.25))))();
  mat.roughnessNode = rough;
  mat.aoNode = ao;
  mat.emissiveNode = worn.mul(lampLight(positionWorld, q.y)).mul(ao);
  return mat;
}

/** The soft dark under each shoe: where the feet are comes from the same pose the body stands in. */
export function contactMaterial(T: Tables): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const vG = varyingProperty('vec2', 'cG') as N, vL = varyingProperty('vec4', 'cL') as N, vR = varyingProperty('vec4', 'cR') as N;
  m.positionNode = Fn(() => {
    const A = pa(), B = pb().toVar(), C = pc().toVar(), g = attribute('position', 'vec3').xz.mul(0.95), cs = cos(A.w), sn = sin(A.w);
    vG.assign(g);
    for (const [v, bone, x] of [[vL, 9, 0.09], [vR, 13, -0.09]] as [N, number, number][]) {
      const f = boneAt(T, int(bone), B, C), heel = qrot(f.q, vec3(x, 0, -0.06)).add(f.t), toe = qrot(f.q, vec3(x, 0, 0.11)).add(f.t);
      v.assign(vec4(heel.x.add(toe.x).mul(0.5), heel.z.add(toe.z).mul(0.5), heel.y.max(0), toe.y.max(0)));
    }
    const p = vec3(g.x.mul(cs).add(g.y.mul(sn)), 0.012, g.y.mul(cs).sub(g.x.mul(sn))).mul(B.w).add(A.xyz);
    return p;
  })();
  m.colorNode = Fn(() => {
    const one = (v: N) => {
      const d = vG.sub(v.xy), lift = mix(v.z, v.w, smoothstep(-0.1, 0.1, d.y));
      return smoothstep(1.0, 0.0, length(d.div(vec2(lift.mul(0.6).add(0.085), lift.mul(0.6).add(0.185))))).mul(oneMinus(smoothstep(0.0, 0.16, lift)));
    };
    const whole = smoothstep(1, 0, length(vG.div(vec2(0.36, 0.42)))).mul(0.22);
    return vec4(vec3(0), max(one(vL), one(vR)).mul(0.62).max(whole).mul(0.9));
  })();
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  return m;
}
