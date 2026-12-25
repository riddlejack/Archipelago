// Rock faces: meshes grown by photocopy/cliffs.py out of the surveyed slope, dressed in rock looked at from the side.
import { bedded, body, type Nature } from './body';
import * as THREE from 'three/webgpu';
import {
  Discard, Fn, If, abs, attribute, cameraPosition, cross, dFdx, dFdy, dot, exp2, float, floor, fract, int, length, log2, max, min, mix, normalize, oneMinus, positionWorld, pow, property, select, sign, sin, smoothstep, sqrt, step, texture, transformNormalToView, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { RockLight, keeps } from './rock-light';
import { reuse } from './reuse';
import type { Source, WorldDoc } from './load';
import { scree, scrub, type Afar, type ColumnDoc } from './afar';
import { OUT, fine, type CliffTile } from './cliff-sums';
import { aside, HANDS } from './aside';
import { inSpells } from './breath';
import type { BulgeAsk } from './bulge';
import { BigWall } from './bigwall';
import type { Relief } from './relief';
import { noiseReady, noiseTexture } from './noise';
import { loadStone, loadWalls, readStone, readWalls, roughness, sharp, type StoneDoc } from './stone';
import { chance, dice } from './pick';
import { SHADE, TILE, sampleLayer, type Layers } from './terrain';
import type { Horizon } from './horizon';
import type { Grain, Spot } from './grain';
import { coat, type CoatDoc } from './coat';
import { NearFace } from './near-face';
import { clefts, cracks } from './cracks';
import { loose, type HewDoc } from './hew';
import { Hewn } from './hewn';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const ROCK = 6;
/** how many doublings lie between one size of broken rock and the next */
const STEP = 1.6;

export interface CliffsDoc extends HewDoc {
  /** 0 one mass of rock, 1 flat beds */
  bedded: number;
  /** the pile of beds, bottom to top: colour, and which way the rock leans; how many metres it covers, and how it dips to x and z */
  beds: string; pile: number; dip: [number, number];
  /** which way the top of a bed looks, where they stand on end */
  lie?: [number, number, number];
  /** one per square of faces: its corner, the size of a step, and how much of the files is its own */
  tiles: { at: [number, number, number]; step: number; points: number; quads: number }[];
  position: string; normal: string; colour: string; quads: string;
  /** What photographs show of this rock (photocopy/strata.py): a picture of the face, whose rows keep their height, and its relief: tilt along
   *  and up the wall, and how open it lies. `px` is the metres each of its pixels covers, `way` is which way the wall looks at each point (x, z), and how much of it is bare stone. */
  stone?: StoneDoc & { way: string };
  /** the usual colour of its bare faces, linear */
  shown?: [number, number, number];
  /** the kind of rock it is, among the world's `materials` */
  kind?: string;
  /** what it is like inside: its beds and joints (photocopy/stones.py `NATURES`, body.ts) */
  nature?: Nature;
  /** what grows on it, if much does */
  coat?: CoatDoc;
}

/** What a point of a face carries: which way the survey has it look (w: how far the beds are swayed there), its colour with how open it lies, which way the
 *  wall looks on the whole with how much of it is bare stone, which two photographed walls show it (`who`), which way the mesh itself faces, and where it was before the grain moved it;
 *  then which way it faces (`bk`) and where it is (`now`) with its big forms in it. */
export interface Skin { nk: N; paint: N; way: N | null; who: N | null; gk: N; at: N; bk: N; now: N; p2?: N; n2?: N; s2?: N }

/** How far water has rubbed the rock smooth at a point: wholly in a cleft whose way was told (`tight`: x and z by turns), and no longer a few metres off it. */
function rubbed(tight: readonly number[]): (p: N) => N {
  const each = Math.max(1, Math.ceil(tight.length / 2 / 12)), at: [number, number][] = [];
  for (let i = 0; i < tight.length / 2; i += each) at.push([tight[i * 2], tight[i * 2 + 1]]);
  at.push([tight[tight.length - 2], tight[tight.length - 1]]);
  // (to the pieces of line between them, for they lie metres apart)
  return (p) => {
    const off = at.slice(1).map((b, i) => { const a = at[i], w = [b[0] - a[0], b[1] - a[1]], q = p.xz.sub(vec2(a[0], a[1])); return length(q.sub(vec2(w[0], w[1]).mul(dot(q, vec2(w[0], w[1])).div(Math.max(w[0] * w[0] + w[1] * w[1], 0.01)).clamp(0, 1)))); });
    return smoothstep(12, 8, off.reduce((a, b) => min(a, b)));
  };
}

/** The dark gray film that desert rock bears where rain has run down it, as a factor on its color: curtains a few paces wide and up to fifteen metres long, and thin streaks between them,
 *  over about half of a wall. What lies as good as level has none of it, and what is left free is a little less red than rock freshly broken. */
function varnish(p: N, n: N, dx: N, dy: N): N {
  const read = (along: N, ax: N, ay: N, wide: number, tall: number, over: number) => { const m = vec2(wide, tall); return texture(noiseTexture(), vec2(along, p.y).div(m).add(over)).grad(vec2(ax, dx.y).div(m), vec2(ay, dy.y).div(m)); };
  const from = (along: N, ax: N, ay: N) => read(along, ax, ay, 13, 71, 0.37).r.mul(0.62).add(read(along, ax, ay, 3.7, 37, 0.81).g.mul(0.38));
  const turn = smoothstep(0.42, 0.58, abs(n.x).div(abs(n.x).add(abs(n.z)).max(0.01)));
  const ran = mix(from(p.x, dx.x, dy.x), from(p.z, dx.z, dy.z), turn), film = smoothstep(0.475, 0.60, ran).mul(smoothstep(0.75, 0.5, abs(n.y)));
  return mix(vec3(0.92, 1, 1.10), vec3(0.63, 0.74, 0.88), film);
}

/** What of it the cutting asks (hew.ts), without the lists that only a mesh is made from. */
const plain = ({ bedded, kind, pile, dip, lie, weak, blocks, layers, whole, tight }: CliffsDoc): HewDoc => ({ bedded, kind, pile, dip, lie, weak, blocks, layers, whole, tight });

const NONE = new Uint8Array(0);
/** `standing` (bulge.ts) of all the tiles, shared out among the workers, each getting about as many corners. */
async function stood(tiles: CliffTile[], broad: BulgeAsk['broad'], noise: BulgeAsk['noise']): Promise<Float64Array[]> {
  const parts = Array.from({ length: Math.min(HANDS, tiles.length) }, () => ({ sum: 0, of: [] as number[] })), out: Float64Array[] = [];
  for (const i of tiles.map((_, i) => i).sort((a, b) => tiles[b].xyz.length - tiles[a].xyz.length)) { const p = parts.reduce((a, b) => (b.sum < a.sum ? b : a)); p.of.push(i); p.sum += tiles[i].xyz.length; }
  await Promise.all(parts.map(async ({ of }) => { const got = await aside('standing', { tiles: of.map((i) => ({ xyz: tiles[i].xyz, gk: tiles[i].gk, idx: tiles[i].idx })), broad, noise }); of.forEach((i, k) => { out[i] = got[k]; }); }));
  return out;
}

export class Cliffs {
  readonly group = new THREE.Group();
  private readonly tiles: THREE.Mesh[] = [];

  /** Leave out the tiles that the land hides. They still throw their shadows. */
  behind(land: Horizon): void {
    for (const m of this.tiles) {
      const b = m.geometry.boundingBox!;
      m.layers.set(land.hides(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y) ? SHADE : 0);
    }
  }

  /** where in a tile's list of triangles its coarser steps begin, for the eye that is far from it (coarser-sums.ts; ?coarser=off: none) */
  private readonly spare: ({ g: THREE.BufferGeometry; from: number[]; step: number } | null)[] = [];
  /** Have them made, once the tiles have their final shape. They lie behind the fine list in the same buffer: only the range that is drawn changes, and no new thing comes into a frame. */
  private async thin(): Promise<void> {
    if (new URLSearchParams(location.search).get('coarser') === 'off') return;
    const FEW = 96, whole = this.tiles.map((m) => m.geometry); // (as they are before the ledges near the eye are cut into some of them: hewn.ts puts others in their place)
    const of = <T>(g: THREE.BufferGeometry, name: string): T => (g.getAttribute(name) as THREE.BufferAttribute).array as T;
    for (let at = 0; at < whole.length; at += FEW) {
      const some = whole.slice(at, at + FEW);
      const got = await aside('coarser', { tiles: some.map((g) => ({ xyz: of<Float32Array>(g, 'position'), nk: of<Int8Array>(g, 'nk'), rgba: of<Uint8Array>(g, 'paint'), idx: fine(g) })) });
      got.forEach(({ idx, from }, k) => {
        const g = some[k], own = fine(g), all = new Uint32Array(own.length + idx.length);
        if (!idx.length) return;
        all.set(own);
        all.set(idx, own.length);
        g.userData.fine = own;
        g.setIndex(new THREE.BufferAttribute(all, 1));
        g.setDrawRange(0, own.length);
        this.spare[at + k] = { g, from: from.map((n) => n + own.length), step: -1 };
      });
    }
  }
  /** Each tile with as few corners as still keep its shape to within a pixel. */
  private fewer(camera: THREE.PerspectiveCamera, tall: number): void {
    const pixel = 2 / (camera.projectionMatrix.elements[5] * Math.max(tall, 1));
    for (const s of this.spare) {
      if (!s) continue;
      const may = 0.8 * pixel * s.g.boundingBox!.distanceToPoint(camera.position);
      let step = -1;
      OUT.forEach((out, k) => { if (out <= may && s.from[k + 1] > s.from[k]) step = k; });
      if (step === s.step) continue;
      s.step = step;
      s.g.setDrawRange(step < 0 ? 0 : s.from[step], step < 0 ? s.from[0] : s.from[step + 1] - s.from[step]);
    }
  }
  /** from what height to what height the rock stands, by square metres, of the tiles somebody has walked near */
  private readonly stands = new Map<number, [number, number]>();
  private readonly known = new Set<THREE.Mesh>();
  /** Whether rock is drawn here before one's chest or eyes, with one's feet at `y`: a face stands out from the map of heights by metres. */
  rock(x: number, z: number, y: number): boolean {
    for (const m of this.tiles) {
      const b = m.geometry.boundingBox;
      if (this.known.has(m) || !b || x < b.min.x - 6 || z < b.min.z - 6 || x > b.max.x + 6 || z > b.max.z + 6) continue;
      this.known.add(m);
      const P = (m.geometry.getAttribute('position') as THREE.BufferAttribute).array, F = fine(m.geometry);
      for (let i = 0; i < F.length; i += 3) {
        const p = F[i] * 3, q = F[i + 1] * 3, r = F[i + 2] * 3, n = Math.ceil(Math.max(Math.hypot(P[q] - P[p], P[q + 1] - P[p + 1], P[q + 2] - P[p + 2]), Math.hypot(P[r] - P[p], P[r + 1] - P[p + 1], P[r + 2] - P[p + 2])) / 0.7) || 1;
        for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
          const s = u / n, t = v / n, o = 1 - s - t, k = Math.floor(P[p] * o + P[q] * s + P[r] * t) * 65536 + Math.floor(P[p + 2] * o + P[q + 2] * s + P[r + 2] * t), h = P[p + 1] * o + P[q + 1] * s + P[r + 1] * t, l = this.stands.get(k);
          if (!l) this.stands.set(k, [h, h]); else { if (h < l[0]) l[0] = h; if (h > l[1]) l[1] = h; }
        }
      }
    }
    const l = this.stands.get(Math.floor(x) * 65536 + Math.floor(z));
    return !!l && l[0] < y + 2.2 && l[1] > y + 0.9;
  }
  /** the faces within reach of the eye, drawn with their true relief */
  near: NearFace | null = null;
  /** what cuts the faces near the eye finer than they came (?hew=off: nothing) */
  hew: Hewn | null = null;
  /** walls that were scanned from the ground */
  great: BigWall[] = [];

  /** The numbers of its mesh. `faces`: whether to work out which way the mesh itself looks, for a stone that is laid on by it. */
  static async tiles(src: Source, doc: WorldDoc, faces: boolean, column: ColumnDoc | null): Promise<CliffTile[]> {
    const d = doc.cliffs;
    if (!d) return [];
    const [pos, nor, col, quads, ways, whose] = await Promise.all([src.bin(d.position), src.bin(d.normal), src.bin(d.colour), src.bin(d.quads), d.stone ? src.bin(d.stone.way) : null, d.stone?.walls ? src.bin(d.stone.walls.who) : null]);
    return aside('cliffTiles', { pos, nor, col, quads, ways, whose, tiles: d.tiles.map(({ at, step, points, quads }) => ({ at, step, points, quads })), faces, column }, [pos, nor, col, quads, ...(ways ? [ways] : []), ...(whose ? [whose] : [])]);
  }

  static async load(src: Source, doc: WorldDoc, tiles: Promise<CliffTile[]>, layers: Layers, reliefs: Relief[] = [], grain: Grain | null = null, sun: N | null = null, afar: Afar | null = null, moss: Grain | null = null, soon = false): Promise<Cliffs> {
    const c = new Cliffs(), d = doc.cliffs;
    c.great = await Promise.all((doc.bigwalls ?? []).map((q) => BigWall.load(src, q, grain, sun, afar)));
    for (const q of c.great) c.group.add(q.group);
    if (!d) return c;
    const beds = await src.bin(d.beds);
    const S = d.stone;
    const seen = S ? await loadStone(src, S) : null;
    if (grain && S && !d.lie) grain.beds = roughness(S);
    if (grain && d.tight) { const was = grain.beds, worn = rubbed(d.tight); grain.worn = worn; grain.beds = (p) => (was ? was(p) : float(1)).mul(worn(p).mul(0.8).oneMinus()); }
    const photo = S?.walls ? await loadWalls(src, S.walls) : null;
    const pile = new Uint8Array(beds), finer = reliefs.find((q) => q.doc.ring === 1 && q.fine && q.doc.native < 4) ?? null;
    const own: Skin = { nk: varying(attribute('nk', 'vec4')), paint: varying(attribute('paint', 'vec4')), way: seen ? varying(attribute('way', 'vec4')) : null, who: photo ? (varying(attribute('who', 'vec2')) as N).setInterpolation('flat') : null, gk: grain || afar ? varying(attribute('gk', 'vec4')) : null, at: grain ? positionWorld.sub(varying((attribute('gk', 'vec4') as N).xyz.mul(attribute('big', 'float')))) : positionWorld, bk: grain ? varying(attribute('bk', 'vec4')) : null, now: positionWorld };
    const feet = (doc.water?.falls?.each ?? []).filter((f) => f.high > 6 && Math.hypot(f.foot[0], f.foot[2]) < 3000).slice(0, 3).map((f) => ({ at: f.foot, wide: f.wide, high: f.high }));
    if (grain) c.near = new NearFace(grain, seen ? (d.stone!.px ?? 0.05) : 0, (s) => rock(layers, d, seen, photo, pile, finer, s, grain, sun, null, moss, feet), d.coat?.much);
    const mat = rock(layers, d, seen, photo, pile, finer, own, grain, sun, afar, moss, feet, c.near?.instead);
    if (c.near) (mat as N).castShadowPositionNode = c.near.sunk(attribute('nk', 'vec4'));
    type Made = CliffTile & { big?: Float32Array; bk?: Int8Array; far?: Float32Array };
    let made: Made[] = await tiles;
    const shaped = async (give: boolean): Promise<Made[]> => {
      if (!grain) return made;
      const [broad, falls] = await Promise.all([grain.broad(), doc.water?.falls ? src.bin(doc.water.falls.verts) : null, noiseReady()]), { data, width: side } = noiseTexture().image;
      const noise = { data: data as unknown as Uint16Array, side }, stand = await stood(made, broad, noise);
      return aside('bulge', { tiles: give ? made : made.map(({ xyz, nk, gk, wk, idx }) => ({ xyz, nk, gk, wk, idx, rgba: NONE, ok: null })), broad, falls, tight: d.tight, noise, stand }, give ? made.flatMap((t) => [t.xyz, t.nk, t.rgba, t.wk, t.ok, t.gk, t.idx].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []))) : []);
    };
    const wait = soon && !!grain && made.length > 0;
    if (wait) for (const t of made) { t.big = new Float32Array(t.xyz.length / 3); t.bk = t.gk!.slice(); for (let o = 3; o < t.bk.length; o += 4) t.bk[o] = 0; }
    else if (made.length) made = await shaped(true);
    for (const { xyz, nk, rgba, wk, ok, gk, idx, big, bk } of made) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
      g.setAttribute('nk', new THREE.BufferAttribute(nk, 4, true));
      g.setAttribute('paint', new THREE.BufferAttribute(rgba, 4, true));
      if (wk) g.setAttribute('way', new THREE.BufferAttribute(wk, 4, true));
      if (ok) g.setAttribute('who', new THREE.BufferAttribute(ok, 2));
      if (gk) g.setAttribute('gk', new THREE.BufferAttribute(gk, 4, true));
      if (big) g.setAttribute('big', new THREE.BufferAttribute(big, 1));
      if (bk) g.setAttribute('bk', new THREE.BufferAttribute(bk, 4, true));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      if (!wait) c.near?.add(g);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      c.group.add(m);
      c.tiles.push(m);
    }
    const hewn = grain && d.weak && made.length && new URLSearchParams(location.search).get('hew') !== 'off' ? async (): Promise<void> => {
      const near = c.near, falls = doc.water?.falls ? new Float32Array(await src.bin(doc.water.falls.verts)) : null;
      c.hew = new Hewn({ doc: plain(d), falls, seen: S?.ledges ? { stone: S, ledges: new Uint8Array(await src.bin(S.ledges.bin)) } : null }, (a, b) => near?.swap(a, b));
      await inSpells((function* () { for (const [i, m] of c.tiles.entries()) { c.hew!.add(m, made[i].far!); if (i % 8 === 7) yield; } })());
    } : null;
    if (!wait) { void c.thin().catch((e) => console.warn(e)); await hewn?.(); }
    else {
      const now = shaped(false);
      now.catch(() => undefined);
      c.rise = async () => {
        made = await now;
        await inSpells((function* () {
          for (const [i, { geometry: g }] of c.tiles.entries()) {
            const { xyz, big, bk } = made[i];
            for (const [name, a] of [['position', xyz], ['big', big!], ['bk', bk!]] as const) { const at = g.getAttribute(name) as THREE.BufferAttribute; at.array = a; at.needsUpdate = true; }
            g.computeBoundingSphere();
            g.computeBoundingBox();
            c.near?.add(g);
            if (i % 8 === 7) yield;
          }
        })());
        void c.thin().catch((e) => console.warn(e));
        await hewn?.();
      };
    }
    if (c.near) c.group.add(c.near.group);
    return c;
  }

  /** A world first seen from high above is put up with its walls as smooth as the survey has them: the rock's great forms move a corner by a metre or two, and are
   *  worked out while one looks down at it. This gives them to the walls; null where they have them already. */
  rise: (() => Promise<void>) | null = null;

  /** Have the walls near a place cut as they are to be seen from there, before a picture from it that has to have everything in it. `alone`: `update` for that eye comes next, whatever the page draws meanwhile. */
  async ready(eye: THREE.Vector3, alone = false): Promise<boolean> { return (await this.hew?.ready(eye, alone)) ?? false; }

  update(camera: THREE.PerspectiveCamera, tall: number): void {
    this.hew?.update(camera.position);
    this.near?.update(camera, tall);
    for (const q of this.great) q.update(camera, tall);
    this.fewer(camera, tall);
  }
}

function rock(L: Layers, d: CliffsDoc, seen: THREE.Texture[] | null, own: THREE.Texture[] | null, pile: Uint8Array, finer: Relief | null, skin: Skin, G: Grain | null, sun: N | null, afar: Afar | null, moss: Grain | null, feet: { at: number[]; wide: number; high: number }[] = [], instead: N | null = null): THREE.MeshStandardNodeMaterial {
  const strata = new THREE.DataTexture(pile, pile.length / 4, 1, THREE.RGBAFormat);
  strata.wrapS = THREE.RepeatWrapping;
  strata.magFilter = THREE.LinearFilter;
  strata.minFilter = THREE.LinearMipmapLinearFilter;
  strata.generateMipmaps = strata.needsUpdate = true;
  const mat = solid(new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }));
  const { paint, nk, way, who } = skin;
  const S = seen ? d.stone! : null;
  const pN = property('vec3', 'cN'), pR = property('float', 'cR'), pA = property('float', 'cA'), pL = property('float', 'cL'), pW = property('vec3', 'cW'), pC = property('vec3', 'cC'), pO = property('vec3', 'cO'), pS = property('float', 'cS');
  mat.colorNode = Fn(() => {
    const p = vec3(skin.at).toVar(), n = normalize(nk.xyz).toVar(), dist = length(p.sub(cameraPosition)).toVar();
    if (instead) If(length(p.sub(G!.eye)).lessThan(instead), () => { Discard(); }); // (near-face.ts draws it)
    // far off the mesh is coarser than the survey, which then says how the rock is cut up
    const open = float(1).toVar(), ledge = float(0).toVar();
    if (finer) {
      // (The faces of its blocks are the mesh's own. In layered land the slopes between the walls are part of the mesh too, and have ledges far thinner than its steps.)
      const ours = d.blocks ? (afar?.column ? smoothstep(0.42, 0.62, n.y).mul(0.75).add(0.15) : float(0.15)) : float(0.8);
      const known = finer.lay(p.xz, n, open, finer.within(p.xz).mul(smoothstep(250, 900, dist)).mul(ours), true, afar?.column ? frayed(p.xz) : null);
      open.assign(known.sky);
      n.assign(known.n);
      ledge.assign(known.ledge);
    }
    if (d.blocks) {
      // Its blocks end in flat faces and hard edges. The mesh has a corner every metre or two and turns softly from one to the next: a lip was a smudge five metres wide
      const flat = normalize(cross(dFdx(p), dFdy(p))).toVar(), much = smoothstep(35, 90, dist).mul(smoothstep(900, 450, dist)).mul(0.65);
      n.assign(normalize(mix(n, flat.mul(sign(dot(flat, n))), much.mul(smoothstep(0.35, 0.7, abs(dot(flat, n)))))));
    }
    const mid = smoothstep(4000, 300, dist).toVar();
    // nearer than this the photographed face has nothing finer to show, and the grain of any such rock takes over
    const px = S?.px ?? 0.05, close = smoothstep(1400 * px, 120 * px, dist).toVar();
    // the photographed face, read along whichever two of eight directions run nearest to the wall
    const great = px >= 0.2; // seen from miles off: its stains are where they are
    const real = { on: float(0) as N, col: vec3(1) as N, tilt: vec3(0) as N, open: float(1) as N, px: float(0) as N };
    if (S) {
      const m = normalize(G ? skin.bk.xyz : nk.xyz).toVar();
      const face = own ? readWalls(S, seen!, own, p, way.xy, who, way.w, m) : readStone(S, seen!, p, way.xy, m), fine = sharp(face.px, face.square);
      const broad = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.71, 0.70)).div(310), p.y.div(150))).rg.sub(0.5).toVar(); // no two bays quite alike
      real.on = way.z.clamp(0, 1).mul(fine.on).toVar();
      real.px = fine.px.toVar();
      real.col = face.col.mul(broad.x.mul(great ? 0.08 : 0.35).add(1)).mul(vec3(broad.y.mul(great ? 0.03 : 0.14).add(1), 1, broad.y.mul(great ? -0.03 : -0.14).add(1))).toVar();
      // A photo has the shade in it that lay there when it was taken, smeared to a stain with no edge. Close by, what is dark is what the stone itself shades, and most of the photo's own is
      // taken out, or every ledge has two shadows
      const light = dot(real.col, vec3(0.2126, 0.7152, 0.0722)).max(0.02).toVar();
      real.col.mulAssign(mix(float(1), max(light, light.sub(0.85).mul(0.35).add(0.85)).div(light), smoothstep(80, 25, dist)));
      real.tilt = face.tilt;
      real.open = face.open;
    }
    const dx = dFdx(p).toVar(), dy = dFdy(p).toVar();
    const moved = skin.p2 ? { p2: skin.p2, n2: skin.n2, s2: skin.s2, d2: [dFdx(skin.p2).toVar(), dFdy(skin.p2).toVar()] as [N, N] } : {};
    const now = vec3(skin.now).toVar(), ex = G ? dFdx(now).toVar() : dx, ey = G ? dFdy(now).toVar() : dy;
    const gk = G ? normalize(skin.gk.xyz).toVar() : null;
    // Close by, the side of a block that stands square to the wall as it was wears the colour of its photograph, but not its relief: it lies on it pulled out long, as fur
    const held = G && gk && skin.p2 ? mix(float(1), smoothstep(0.3, 0.68, abs(dot(normalize(cross(ex, ey)), gk))), G.near(p).mul(smoothstep(12, 6, dist))).toVar() : null;
    if (held && S) real.tilt = real.tilt.mul(held);
    // The great size lies as the wall did before its big forms; on the sides of a step or a pit that were cut into it since it would be fur as well, and there it
    // lies as the stone stands now
    let was: { p: N; g: N; dx: N; dy: N; held?: N } = { p, g: gk, dx, dy };
    if (gk && held) {
      const s2 = normalize(skin.s2).toVar(), rag = texture(noiseTexture(), G!.frayed(p, gk, vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y))).div(2.3)).level(0).b.sub(0.5).mul(0.2);
      const cut = abs(dot(s2, gk)).add(rag).lessThan(0.78).toVar(), [ax, ay] = moved.d2!;
      was = { p: select(cut, skin.p2, p).toVar(), g: select(cut, s2, gk).toVar(), dx: select(cut, ax, dx).toVar(), dy: select(cut, ay, dy).toVar(), held: select(cut, float(1), held).toVar() };
    }
    // (where the wall leans back, its picture is no longer one of it: beds come up there one after another as ledges, or the slope between two walls is smooth clay)
    const inside = G && sun && !S && bedded(d.nature) ? d.nature : undefined, sod = d.coat && !d.coat.painted ? Math.min(1, Math.max(0, (d.coat.much - 0.25) / 0.35)) : 0;
    // (and where turf covers all that leans back, or the picture from above saw it green, its beds are under that: they combed the grass in rows)
    // (it is the wall that must lean back, for a stride or more: the upper side of every pebble in a wall of rubble does, and each wore a pale crescent of smooth stone)
    // (and the underside of an overhang is a bed laid bare, broken along the same joints: no photograph of a wall shows one, and with none of its cracks it was a smooth brown belly)
    const seenAs = inside ? paint.rgb.mul(paint.rgb).toVar() : null, leans = seenAs ? max(smoothstep(0.35, 0.6, normalize(skin.bk.xyz).y.mul(0.4).add(gk!.y.mul(0.6)).negate()), smoothstep(0.48, 0.7, normalize(skin.bk.xyz).y.mul(0.4).add(gk!.y.mul(0.6))).mul(1 - 0.9 * sod).mul(smoothstep(0.20, 0.05, seenAs.g.sub(max(seenAs.r, seenAs.b)).div(max(seenAs.g, 0.01))))).toVar() : undefined;
    const laid = G ? kindred(G, { p: now, n: normalize(nk.xyz).toVar(), g: gk, b: normalize(skin.bk.xyz).toVar(), was, photo: true, built: leans, ...moved }, ex, ey, real.on, real.px, sun) : blocks(L, p, n, dx, dy, dist, mid, close, S ? real.on : null);
    if (inside) {
      const as = normalize(skin.bk.xyz).toVar(), B = body(now, as, max(length(ex), length(ey)).mul(0.5).add(length(ex).min(length(ey)).mul(0.5)).toVar(), inside, sun, leans!);
      laid.tint.mulAssign(B.tint); laid.open.mulAssign(B.open); laid.lit.mulAssign(B.lit); laid.lean = laid.lean.add(B.n.sub(as)).toVar();
    }
    if (G && afar?.column) { // on the flat of a ledge the wall's stone would lie pulled out long, as a combed hem: the slope's ground lies there
      const lay = mix(float(1), smoothstep(0.76, 0.6, nk.y), smoothstep(40, 160, dist)).toVar();
      laid.tint = mix(vec3(1), vec3(laid.tint), lay).toVar(); laid.lean = laid.lean.mul(lay).toVar(); laid.open = mix(float(1), laid.open, lay).toVar();
    }
    // beds thinner than the mesh can hold, printed plainer in some places than in others
    const plain = texture(noiseTexture(), vec2(dot(p.xz, vec2(0.7, 0.72)).div(170), p.y.div(90))).r.mul(1.5).add(0.1).clamp(0.25, 1).mul(S ? oneMinus(real.on) : 1).mul(afar?.column ? smoothstep(400, 60, dist).mul(0.75).add(0.15) : 1).toVar(); // (far.tint has the land's own beds, and a second set over them is the grain of wood)
    const bed = texture(strata, vec2((d.lie ? dot(p, vec3(...d.lie)) : p.y.add(dot(p.xz, vec2(...d.dip)))).add(nk.w.mul(1.1)).div(d.pile), 0.5)).toVar();
    n.y.addAssign(bed.a.sub(0.502).mul(2.6).mul(plain).mul(G ? smoothstep(4, 60, dist).mul(0.7).add(0.3) : 1).mul(mid.mul(0.7).add(0.3)).mul(smoothstep(0.85, 0.5, abs(n.y))));
    n.assign(normalize(S ? n.add(real.tilt.mul(real.on)) : n));
    // (no joint is seen through turf, and the survey's colour tells where that lies; the flat of a ledge is painted as the slope is: `_paint` in photocopy/cliffs.py)
    const seenBy = paint.rgb.mul(paint.rgb).toVar(), turf = smoothstep(0.08, 0.24, seenBy.g.sub(max(seenBy.r, seenBy.b)).div(max(seenBy.g, 0.01))).toVar();
    const far = afar?.read(p, n, skin.gk.w.mul(afar.reach), dx, dy, afar.massive ? turf.mul(0.85).oneMinus() : afar.column && !S ? normalize(nk.xyz).y.sub(0.6).div(0.14).clamp(0, 1).oneMinus().max(ledge) : float(1),
      S ? real.on.oneMinus() : afar.column ? smoothstep(0.88, 0.76, normalize(nk.xyz).y).max(ledge) : float(1), true);
    // and between its blocks, where a photograph does not show them already (but few in a great wall of one stone: there they hung like plumb lines, and from afar the one cluster left on it was handwriting)
    const wideOf = max(length(dx), length(dy)).mul(0.5).add(length(dx).min(length(dy)).mul(0.5)).toVar(), faces = normalize(nk.xyz).toVar();
    const parted = d.blocks && d.weak && loose(d as HewDoc) ? cracks(p, faces, wideOf, dx, dy, (S ? real.on.mul(0.85).oneMinus() : float(1)).mul(d.tight ? rubbed(d.tight)(p).mul(0.85).oneMinus() : 1), d.lie) : d.weak && !d.lie && !d.whole ? clefts(p, faces, wideOf, dx, dy, (S ? real.on.mul(0.25).oneMinus() : float(1)).mul(far ? far.mass.mul(smoothstep(120, 350, dist).mul(-0.75).sub(0.23)).add(1) : 1), d.dip, gk ?? faces, laid.open.mul(paint.a), !!afar?.column, far ? far.mass : undefined, d.shown ? Math.min(Math.max((0.2126 * d.shown[0] + 0.7152 * d.shown[1] + 0.0722 * d.shown[2] - 0.26) / 0.18, 0), 1) : 0) : null;
    const looks = normalize(far ? n.add(laid.lean).sub(far.grad) : n.add(laid.lean)).toVar(), lies = laid.open.mul(far ? far.open : 1).toVar();
    const whole = parted && d.coat ? looks.toVar() : looks; // (as if it were not cracked: plants root in a crack and close over it, and by its overhanging side it ran through the moss as a bare, pale worm. And on bare rock they are green lines along its cracks: so it goes by whichever of the two lies flatter)
    if (parted) {
      looks.assign(normalize(looks.add(parted.lean)));
      lies.mulAssign(parted.open);
    }
    // (the mesh knows its hollows from corner to corner; close by, the stone's own cracks are what is dark)
    // The shade its corners carry fades over as many metres as they are apart: a soft smear along every ledge. Close by hollow.ts knows better, down to the width of a hand, and is not said twice
    const shade = (G && S ? mix(paint.a, 1, smoothstep(75, 30, dist).mul(0.85)) : paint.a).toVar();
    const hollow = (G ? pow(max(shade, 0.02), smoothstep(3, 45, dist).mul(0.7).add(0.3)) : paint.a).mul(open.mul(0.6).add(0.4)).mul(S ? mix(float(1), real.open, real.on.mul(0.8)) : 1);
    const col = paint.rgb.mul(paint.rgb).mul(far ? far.tint : vec3(1)).mul(S ? mix(vec3(1), real.col, real.on) : vec3(1)).mul(laid.tint).mul(mix(vec3(1), bed.rgb.mul(255 / 128), plain)).mul(parted ? parted.tint : float(1)).mul(d.tight ? mix(vec3(1), varnish(p, faces, dx, dy), d.wind ? 0.3 : 1) : 1).toVar();
    if (afar?.column && sun) { // a ledge gathers what falls from the wall above it, and brush roots in that
      const lies_ = smoothstep(0.62, 0.76, faces.y).mul(ledge.oneMinus()).toVar(), off = smoothstep(80, 200, dist).toVar();
      const fell = scree(sun, p, faces, cameraPosition, wideOf, lies_.mul(off).mul(0.8)), b = scrub(afar.climate, afar.brush, sun, p, faces, cameraPosition, wideOf, float(0), float(0.5), lies_.mul(off).mul(smoothstep(5200, 3000, dist)));
      col.mulAssign(fell.tint.mul(b.tint));
      col.assign(mix(col, vec3(...afar.brush.colour).mul(b.lit), b.on));
      looks.assign(normalize(mix(mix(looks, fell.n, fell.on), b.n, b.on)));
    }
    pR.assign(laid.rough);
    pL.assign(laid.lit);
    if (d.coat && moss) {
      const matted = smoothstep(0.62, 0.36, seenBy.b.div(max(seenBy.r, 0.01))).toVar(); // (`SCRUB` in photocopy/cliffs.py)
      const close = G && skin.s2 ? G.near(now).toVar() : null;
      const foot = max(length(ex), length(ey)).mul(0.5).add(length(ex).min(length(ey)).mul(0.5)), c = coat(d.coat, moss, now, whole === looks ? looks : vec3(looks.x, max(looks.y, whole.y), looks.z), G ? normalize(skin.bk.xyz) : normalize(nk.xyz), moved, lies.mul(paint.a), ex, ey, foot, close, d.coat.painted ? matted : null, d.coat.painted ? null : { on: turf, colour: seenBy.mul(vec3(1.36, 1.28, 1.05)) }), on = (S ? c.on.mul(real.on.oneMinus()) : c.on).toVar();
      // (where moss does so well the stone between it is no clean break: a film of algae and washed-out soil has browned it. At Skógafoss its blue is 0.7 to 0.8 of its red in photographs, and was 0.88 here)
      const film = d.coat.painted ? 0 : Math.min(1, d.coat.much / 0.7) * (1 - 0.7 * (d.coat.sheer ?? 0)); // (granite is washed gray in its streaks)
      // (and in its clefts, where water runs last and the sun never dries it, it is black with it, more here and less there)
      const damp = smoothstep(0.95, 0.60, paint.a.mul(laid.open.mul(0.5).add(0.5))).mul(texture(noiseTexture(), vec2(p.x.add(p.z).div(4.1), p.y.div(9.7))).r.mul(1.4).add(0.1).clamp(0, 1)).mul(smoothstep(90, 25, dist)).toVar();
      col.mulAssign(mix(vec3(1), vec3(0.42, 0.40, 0.39), damp));
      col.mulAssign(vec3(1 - 0.15 * film, 1 - 0.18 * film, 1 - 0.34 * film)); // (and it is darker than a clean break: 88 to 103 of 255 from the river was tan)
      col.assign(mix(col, c.colour, on));
      // a cushion rounds off what is smaller than itself, and lies over the ledges and hollows that are greater
      const wide = smoothstep(0.008, 0.05, foot).mul(0.6).add(0.4).toVar();
      looks.assign(normalize(mix(looks, normalize((close ? mix(n, normalize(skin.bk.xyz), close.mul(0.7)) : n).add(laid.lean.mul(close ? wide.mul(1.15).mul(close.mul(-0.7).add(1)) : wide.mul(1.15))).sub(c.grad)), on)));
      lies.assign(mix(lies.mul(c.under.mul(0.7).oneMinus()), mix(float(1), far ? lies.div(max(far.open, 0.12).pow(0.75)) : lies, wide).mul(c.open), on)); // (and most of a joint in the rock ends where turf begins)
      pR.assign(mix(pR, 0.97, on));
      pL.assign(mix(pL, pL.mul(0.5).add(0.5), on));
    }
    if (sun && gk) {
      // The sun that only brushes along a wall leaves no small bump black: it is dimmed by half at most, and the great corners throw the shade. (Each block's face turned its own way tore
      // the light on the Grand Canyon's walls to rags.)
      const along = dot(gk, sun).toVar(), lacks = along.mul(0.5).sub(dot(looks, sun)).max(0).mul(smoothstep(0, 0.06, along)).mul(smoothstep(0.55, 0.25, along)).mul(smoothstep(25, 120, dist));
      looks.assign(normalize(looks.add(vec3(sun).mul(lacks))));
    }
    if (feet.length) { // beside a fall the spray never lets the wall dry: a third darker, and with a shine, along no straight line; a wide fall wets twenty metres, a thread of water two, and none above its lip
      const rag = texture(noiseTexture(), vec2(p.x.add(p.z).div(31), p.y.div(47))).g.sub(0.5).toVar();
      const wet = feet.map((f) => {
        const reach = Math.min(21, Math.max(2, f.wide * 0.9));
        return smoothstep(1, 0.33, length(p.xz.sub(vec2(f.at[0], f.at[2]))).sub(f.wide / 2).div(reach).add(rag.mul(0.76))).mul(smoothstep(f.at[1] + f.high + 3, f.at[1] + f.high - 3, p.y));
      }).reduce((a, b) => max(a, b)).toVar();
      col.mulAssign(mix(vec3(1), vec3(0.62, 0.64, 0.66), wet));
      pR.assign(mix(pR, pR.mul(0.6), wet));
    }
    pN.assign(looks);
    pA.assign(hollow.mul(lies));
    pS.assign(1);
    pW.assign(G ? skin.gk.xyz : nk.xyz);
    pC.assign(paint.rgb.mul(paint.rgb));
    pO.assign(col);
    return vec4(col, 1);
  })();
  // a shadow map's cells grow with distance, as the steps of the rock do: ask a little way out from the face
  const off = length(positionWorld.sub(cameraPosition)).mul(0.006).add(0.12);
  mat.receivedShadowPositionNode = positionWorld.add(normalize(nk.xyz).mul(off)) as never;
  mat.normalNode = transformNormalToView(pN);
  mat.roughnessNode = pR;
  mat.aoNode = pA;
  mat.metalnessNode = float(0);
  keeps(mat, pS, () => new RockLight({ wall: pW, rock: pC, own: pO, open: pA, shade: pS, lit: pL }));
  reuse(mat, { colour: pO, facing: pN, rough: pR, open: pA, light: pL }, instead ? length(vec3(skin.at).sub(G!.eye)).lessThan(instead) : null, () => { pS.assign(1); pW.assign(G ? skin.gk.xyz : nk.xyz); pC.assign(paint.rgb.mul(paint.rgb)); });
  return mat;
}

/** How far aside to ask a survey for a ledge, in metres to x and z. It has a point to a metre and draws the edge of a bed as one soft curve, but beds break off block by block: each
 *  stretch of a few metres is moved as a whole by less than that metre, and one in eight by twice as much, where a block has gone. */
function frayed(xz: N): N {
  const at = vec2(dot(xz, vec2(0.83, 0.56)), dot(xz, vec2(-0.56, 0.83))).div(5.3).toVar(), row = floor(at.y).toVar(), i = vec2(floor(at.x.add(fract(row.mul(0.618)))), row).toVar();
  const h = fract(sin(vec3(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
  return h.xy.sub(0.5).mul(select(h.z.greaterThan(0.87), float(3.4), float(1.5)));
}

interface Laid { tint: N; lean: N; rough: N; open: N; lit: N }

/** The very kind of rock it is, down to its crystals (grain.ts). Where a photograph shows the wall, only what is finer than its pixels. */
function kindred(G: Grain, at: Spot, dx: N, dy: N, on: N, px: N, sun: N | null): Laid {
  // (looked along, a face shows its grain still across the look: by its longer side alone a pixel would be all blur)
  const long = max(length(dx), length(dy)).toVar(), foot = max(sqrt(long.mul(min(length(dx), length(dy)))), long.div(8)).toVar();
  const g = G.lay(at, dx, dy, foot, step(0.5, on).mul(px), sun);
  // only what turns it aside: the part along its own normal does nothing
  return { tint: g.tint, lean: g.grad.sub(at.n.mul(dot(g.grad, at.n))).negate(), rough: g.rough, open: g.open, lit: g.lit };
}

/** Rock of no kind in particular, for worlds that do not say. */
function blocks(L: Layers, p: N, n: N, dx: N, dy: N, dist: N, mid: N, close: N, on: N | null): Laid {
  // the grain is laid on from the two sides and from above, whichever the rock faces
  const w = abs(n).pow(vec3(4)).toVar();
  w.divAssign(w.x.add(w.y).add(w.z));
  const s = TILE[ROCK];
  // rock is cut up alike at every size: the further off, the larger the blocks, so a wall two miles away is as broken as one at hand
  const far = log2(max(dist.div(22), 1)).div(STEP).toVar(), k0 = floor(far).toVar(), up = fract(far).toVar();
  const sides = [vec2(p.z, p.y.negate()), p.xz, vec2(p.x, p.y.negate())];
  const sx = [vec2(dx.z, dx.y.negate()), dx.xz, vec2(dx.x, dx.y.negate())], sy = [vec2(dy.z, dy.y.negate()), dy.xz, vec2(dy.x, dy.y.negate())];
  const size = [exp2(k0.mul(STEP)).mul(s * 0.45).toVar(), exp2(k0.add(1).mul(STEP)).mul(s * 0.45).toVar()];
  // its lines wander, more so in the great blocks, or it would look laid by a mason
  const wander = (q: N) => { const t = texture(noiseTexture(), vec2(p.x.add(p.z), p.y.add(p.x.sub(p.z).mul(0.6))).div(q.mul(2.6))).level(3); return vec2(t.r, t.g).sub(0.5).mul(0.07).toVar(); };
  let grain: { tint: N; lean: N; rough: N };
  if (chance.on) {
    // one side and one size of the six, by their weights (pick.ts)
    const r = dice(0), x = r.lessThan(w.x).toVar(), y = r.lessThan(w.x.add(w.y)).toVar(), large = dice(1).lessThan(up).toVar();
    const of = (q: N[]) => select(x, q[0], select(y, q[1], q[2])).toVar(), q = select(large, size[1], size[0]).toVar();
    const s = sampleLayer(L, of(sides).div(q).add(k0.add(select(large, float(1), float(0))).mul(0.37)).add(wander(q)), int(ROCK), [of(sx).div(q), of(sy).div(q)]);
    const t = s.relief.toVar();
    grain = { tint: s.tint.toVar(), rough: t.z, lean: select(x, vec3(0, t.y.negate(), t.x), select(y, vec3(t.x, 0, t.y), vec3(t.x, t.y.negate(), 0))).toVar() };
  } else {
    const stray = size.map(wander);
    const [a, b] = size.map((q, m) => sides.map((uv, i) => sampleLayer(L, uv.div(q).add(k0.add(m).mul(0.37)).add(stray[m]), int(ROCK), [sx[i].div(q), sy[i].div(q)])));
    const sum = (q: { tint: N; relief: N }[], f: (t: { tint: N; relief: N }) => N) => f(q[0]).mul(w.x).add(f(q[1]).mul(w.y)).add(f(q[2]).mul(w.z));
    // each side's tilt, turned to lie along it
    const lean = (q: { relief: N }[]) => vec3(0, q[0].relief.y.negate(), q[0].relief.x).mul(w.x).add(vec3(q[1].relief.x, 0, q[1].relief.y).mul(w.y)).add(vec3(q[2].relief.x, q[2].relief.y.negate(), 0).mul(w.z));
    grain = { tint: mix(sum(a, (q) => q.tint), sum(b, (q) => q.tint), up), lean: mix(lean(a), lean(b), up), rough: sum(a, (q) => q.relief.z) };
  }
  return {
    tint: mix(vec3(1), grain.tint, on ? mix(mid.mul(0.45).add(0.35), close.mul(0.55), on) : mid.mul(0.45).add(0.35)),
    lean: grain.lean.mul(on ? mix(mid.mul(0.25).add(0.55), close.mul(0.6), on) : mid.mul(0.25).add(0.55)),
    rough: mix(float(0.92), grain.rough, smoothstep(160, 12, dist).mul(0.6)), open: float(1), lit: float(1),
  };
}
