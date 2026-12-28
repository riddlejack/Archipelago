// Trees from the library (library/README.md): species made in Blender, each with its own twigs, leaves and branching, read here
// into the very texture that tree-grow.ts writes, so that a tree costs the same whichever of the two it came from. And the
// one sheet of pictures all of a world's trees share: twigs from the library beside those drawn when the world opens.
import * as THREE from 'three/webgpu';
import { PHONE, LESS } from './less';
import type { Sealed } from './lean';
import type { Source } from './load';
import { aside, before, later, once } from './aside';
import { LRINGS, RINGS, type Species } from './tree-grow';
import { BANK, PX, SIDE } from './tree-sums';

export { BANK, MIRROR, SLICE } from './tree-sums';

type Rgb = [number, number, number];
/** A line of photocopy/library/index.json, with its files as this world holds them. */
export interface BankDoc {
  /** its `flower` is a ball that hangs on the bare twig: a plane's, an alder's cones; or a `truss` of many, a rowan's berries */
  fruit?: boolean | 'truss';
  id: string; name: string; latin: string; look: string; h: number; r: number; sprays: number; leaf: Rgb; gloss: number; through: number; base: number; /** its second twig is a withered one, as a palm's skirt of dead fronds is, and not one without its flowers */ dry?: boolean; bark: [Rgb, Rgb]; skin: number;
  /** how it stands whatever the season */ leaves?: import('./tree-grow').Leaves;
  autumn?: Rgb[]; flower?: Rgb; months?: [number, number]; twig: Rgb; flute?: number; slim?: number;
  /** the back of a leaf against its face; and the colour of the bark higher up, with the share of the height it begins at */
  under?: Rgb; upper?: [number, number, number, number];
  /** the photographed bark it wears: one tile's file, how many metres it covers across and up, and how deep its furrows are */
  tile?: { file: string; metres: [number, number]; depth: number };
  files: { shape: string; image: string; facts: string };
}
export const LEAVES = 240, SIDES = 13;
/** texels of the leaf table a twig takes: its leaves, its thirteen sides, and how broad its three leaf pictures are */
const TABLE = LEAVES * 3 + SIDES + 1;
export const SIDES_AT = LEAVES * 3, WIDE_AT = SIDES_AT + SIDES;
/** What a twig looks like, in shares of its length: from its thirteen sides the middle and half the breadth and height of each picture. */
interface Twig { lift: number; sides: number[][]; wide: number[]; /** its leaves are lengths of a palm's leaflets, and stay just where they are */ still?: number }
export interface Pack { doc: BankDoc; raw: ArrayBuffer; image: Sealed; facts: Sealed; at: number[]; twigs: Twig[]; units: { n: number; q: Int16Array; light: Uint8Array; bloom: Uint8Array }[] }

/**
 * Layout of a species' file, as library/make/pack.py writes it: a header (JSON), then each specimen as counts (sprays, limbs), then
 * columns of whole numbers: per spray its middle, half its breadth, half its length; per ring of trunk and limb where it is, how
 * thick, how far along; then bytes: per spray openness, tone, sway and what it wears (twig, +8 mirrored), and the
 * way it faces; per ring the way it runs, its openness and its first side. Last, each twig's leaves: foot, which
 * way it runs, which way it is broad.
 */
export async function openBank(src: Source, docs: BankDoc[]): Promise<Pack[]> {
  return Promise.all(docs.map(async (doc) => {
    const [raw, image, facts] = await Promise.all([src.bin(doc.files.shape), src.sealed(doc.files.image), src.sealed(doc.files.facts)]);
    const v = new DataView(raw), n = v.getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))) as { v: number; specimens: number; rings: number; lrings: number; units: number[]; twigs: Twig[] };
    if (head.v !== 2 || !head.twigs.length || head.rings !== RINGS || head.lrings !== LRINGS) throw new Error(`This world's trees (${doc.name}) are from another version of Photocopy. Make the world again.`);
    let o = 4 + n;
    const at: number[] = [], units: Pack['units'] = [];
    for (let i = 0; i < head.specimens; i++) {
      at.push(o);
      const cards = v.getUint16(o, true), limbs = v.getUint16(o + 2, true), rings = RINGS + limbs * LRINGS;
      o += 8 + cards * 26 + rings * 18;
    }
    for (const k of head.units) { units.push({ n: k, q: new Int16Array(raw.slice(o, o + k * 18)), light: new Uint8Array(raw, o + k * 18, k), bloom: new Uint8Array(raw, o + k * 19, k) }); o += k * 20; }
    return { doc, raw, image, facts, at, units, twigs: head.twigs };
  }));
}

/** Whether a species is in flower, or in fruit (oranges hang from November to April): `month` from 1 to 13 in the north, half a year on in the south. */
export function flowers(d: BankDoc, month: number, lat: number): boolean {
  if (!d.flower || !d.months) return !!d.flower;
  const m = lat < 0 ? ((month + 5) % 12) + 1 : month;
  const [from, to] = d.months;
  return from <= to ? m >= from && m <= to : m >= from || m <= to;
}

/** What the rest of the viewer wants to know of a species, for one out of the library. */
export const kindOf = (d: BankDoc, i: number, inBloom: boolean): Species => ({
  id: BANK + i, name: d.name, h: d.h, r: d.r, form: 'limbs', base: d.base, peak: 0.5, low: 2, high: 2, uneven: 0, clumps: 0, clump: 0, flat: 1, leader: 1, climb: 0, stems: 1, trunk: 0.2, lean: 0,
  cards: d.sprays, size: 0.5, wide: 0.5, lift: 0, cell: 0, leaf: d.leaf, through: d.through, gloss: d.gloss, bark: d.bark, skin: d.skin, turns: d.autumn, bloom: inBloom ? d.flower : undefined, twig: d.twig, headed: d.look === 'palm',
});

/** `cols` and `rows` count pictures of 256 texels. `drawn` and `packs` say which quarter of a sheet a drawn picture is on, and each pack's two twigs. */
export interface Sheet { colour: THREE.DataTexture; facts: THREE.DataTexture; cols: number; rows: number; drawn: Map<number, number>; packs: [number, number][]; twigs: ([Pack, number] | null)[] }

/**
 * Every picture this world's trees need as one texture. `drawn` are cells of tree-sheet.ts; `inBloom` which packs are in flower: the
 * others leave the twig that flowers at home. Colours are kept as shares of the usual leaf, twig or flower, half grey being as usual;
 * `facts` says which is which and how each point is turned. Smaller copies hold the same share of leaf as the first, so a crown
 * neither thins nor thickens as it goes away. Where everything lies on it is known at once; the pictures follow (`painted`).
 */
export function sheetOf(drawn: number[], packs: Pack[], inBloom: boolean[]): { sheet: Sheet; painted: Promise<void> } {
  const twigs: Sheet['twigs'] = [], where: [number, number][] = [];
  packs.forEach((p, i) => {
    const at = twigs.length * 4;
    if (p.twigs.length > 1 && !inBloom[i] && !p.doc.dry) { twigs.push([p, 1]); where.push([at, at]); return; }
    p.twigs.forEach((_, k) => twigs.push([p, k]));
    where.push([at, at + (p.twigs.length > 1 ? 4 : 0)]);
  });
  const n = Math.max(1, twigs.length + Math.ceil(drawn.length / 4)), wide = Math.ceil(Math.sqrt(n)), cols = wide * SIDE, rows = Math.ceil(n / wide) * SIDE, W = cols * PX;
  const sheet: Sheet = { colour: null!, facts: null!, cols, rows, drawn: new Map(drawn.map((c, i) => [c, twigs.length * 4 + i])), packs: where, twigs };
  return { sheet, painted: paint(sheet, drawn, W) };
}

async function paint(out: Sheet, drawn: number[], W: number): Promise<void> {
  const { cols, rows } = out, whose = [...new Set(out.twigs.map((t) => t![0]))];
  const { mips, facts } = await aside('treeSheet', { cols, rows, drawn, images: whose.map((p) => p.image), facts: whose.map((p) => p.facts), twigs: out.twigs.map((t) => [whose.indexOf(t![0]), t![1]]) });
  out.colour = new THREE.DataTexture(mips[0].data, W, rows * PX);
  out.colour.mipmaps = mips as never;
  out.colour.generateMipmaps = false;
  out.facts = new THREE.DataTexture(facts, W / 2, (rows * PX) / 2);
  out.facts.generateMipmaps = true;
  for (const t of [out.colour, out.facts]) { t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; }
}

/**
 * What the vertex shader knows of each twig on the sheet, a row each: its leaves, three texels a leaf (foot and light; which way it runs, and
 * its picture; which way it is broad, and whether it is a flower), then its thirteen sides, then how far its middle is lifted.
 */
export function leafTable(sheet: Sheet): THREE.DataTexture {
  const rows = Math.max(1, sheet.twigs.length), d = new Float32Array(rows * TABLE * 4);
  sheet.twigs.forEach((t, i) => {
    const [p, k] = t!, u = p.units[k], T = p.twigs[k];
    if (!u || !T) return;
    const flowers = u.bloom.some(Boolean);
    for (let j = 0; j < Math.min(LEAVES, u.n); j++) {
      const o = (i * TABLE + j * 3) * 4, q = (c: number) => u.q[c * u.n + j] / 20000, pic = u.bloom[j] ? 2 : j % (flowers ? 2 : 3), w = T.wide[pic];
      d.set([q(0), q(1), q(2), u.light[j] / 127.5, q(3), q(4), q(5), pic, q(6) * w, q(7) * w, q(8) * w, u.bloom[j]], o);
    }
    T.sides.forEach((b, j) => d.set(b, (i * TABLE + SIDES_AT + j) * 4));
    d.set([T.lift, T.still ?? 0, 0, 0], (i * TABLE + WIDE_AT) * 4);
  });
  const t = new THREE.DataTexture(d, TABLE, rows, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

const barks = (docs: BankDoc[]): { files: string[]; N: number } => { const files = [...new Set(docs.flatMap((d) => (d.tile ? [d.tile.file] : [])))]; return { files, N: files.length > (PHONE || LESS ? 5 : 14) ? 512 : 1024 }; };
async function bark(src: Source, file: string, N: number): Promise<Uint8Array> { return aside('barkPixels', { image: await src.sealed(file), N }); }
/** Open them before the world is there. */
export function barksAhead(src: Source, docs: BankDoc[]): void { const { files, N } = barks(docs); for (const f of files) before(`bark ${f} ${N}`, () => bark(src, f, N)); }

/** The photographed barks this world's trees wear, a layer each: colour as a share of the usual one, and in the fourth channel how high each point stands. */
export function openBarks(src: Source, docs: BankDoc[]): { texture: THREE.DataArrayTexture; layer: Map<string, number>; /** when it may be drawn with */ there: Promise<void> } {
  const { files, N } = barks(docs), data = new Uint8Array(N * N * 4 * Math.max(1, files.length)), layer = new Map(files.map((f, i) => [f, i]));
  const there = Promise.all(files.map(async (f, i) => data.set(await once(`bark ${f} ${N}`, () => bark(src, f, N)), i * N * N * 4))).then(() => { t.needsUpdate = true; });
  later(there, true);
  const t = new THREE.DataArrayTexture(data, N, N, Math.max(1, files.length));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace;
  return { texture: t, layer, there };
}
