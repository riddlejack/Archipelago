// Who each person is and what they put on, drawn from their seed, where they are from and the weather, and kept as one row
// of a small texture that the shader in person-look.ts paints from.
import { HAIR_NAMES, HATS, OUTFITS, OUTFIT_NAMES, PROPS, SHOES } from './person-body';
import { mulberry } from './noise';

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
