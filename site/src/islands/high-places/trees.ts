// The forest as trees: one for every crown the laser survey shows (pipeline/island_high_places.py finds the tops
// of the surface model over the terrain model), at its surveyed place and height. From the tripod the slope
// behind the town is a kilometre off and a tree on it is 40 to 130 pixels tall: what reads there is its outline
// (a spruce's spire with its boughs' ragged rim, a beech's rounded head), its lit flank and its shaded one, and
// the dark between it and its neighbours. So each tree is one card square to the camera, cut out of a drawn sheet
// of eight trees (four spruce, four beech) seen from five angles, level to straight down (tree-sheets.ts), that
// carries each tree's own relief: which way every leaf mass faces, how deep in the crown it lies, and how high up the
// tree. Two triangles a tree; the 3D shapes these replace were 20 to 80. From above the same trees are the stars and
// domes of an aerial photograph, each with its lit side, and the ground shows between them only where it is open.
// Which crown is a spruce and which a beech is told from the survey's own height and shape: a spruce's top falls
// away fast (metres within three metres of the tip), a beech's is a dome; the tallest lean spruce, and the higher
// ground. Still a stand-in for the species, which nobody surveyed. Each crown has one leaf colour, by species,
// season and height, measured on his photographs (light.ts, LEAF); its sun side and its shade are the light's.
import * as THREE from 'three/webgpu';
import { atan, attribute, cameraNear, cameraPosition, clamp, float, floor as nodeFloor, fwidth, hash as nodeHash, length, log2, max, min, mix, positionGeometry, sign, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { BASE, type Cut } from './cut';
import { coverOver, leafCoverage, leafOf, type Env } from './light';
import { inNearField } from './near-field';
import { inFunicularClearing } from './funicular';
import { inSummitClearing } from './summit';
import { CELL_H, CELL_W, ROWS, VARIANTS, paintRow, sheetLayout, type Box } from './tree-sheets';
import { onStreet } from './street-mesh-data';

/** Was the switch between the canopy surface (0, from above) and the standing trees (1, from the side); the trees
 *  now stand at every angle (October 8, hp3-A2), so it is held at 1 and the canopy surface (ground.ts, def.ts) is
 *  only drawn where there are no trees (the lake cut). */
export const forestRise = uniform(1);
/** the least light a crown's lower part keeps in its stand's shade */
export const STAND_FLOOR = 0.12;
/** The wall's crowns as his stack photograph has them from the tripod (round four, hp4-W, 9 October): the
 *  director's "one even lemon yellow" against his sunlit yellow-green. Through the island's ACES curve a lit beech of
 *  LEAF's hue came out a pale lemon (the wall's lit third 219,210,106; his 241,221,74, which is red to green 1.7 in
 *  the scene's light, and past what the curve can give in blue): the broadleaves are taken warmer and a little
 *  brighter, toward his gold. And his conifers are green among them, where ours were olive bronze in the sun:
 *  the spruce and larch greener. Factors on the crown's leaf colour (light.ts leafOf), the forest's cards only (the
 *  near field's trees by the town keep theirs; his are green there), and only on leaves that are out. */
export const CROWN_TINT = { broadleaf: [1.4, 1.08, 1], conifer: [1, 1.35, 1.15] } as const;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const rng = (seed: number) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};

/** The drawn trees from five angles (tree-sheets.ts), painted by five workers while the island loads: `look` the
 *  facing, openness and cover, `high` how high up the tree each texel lies. */
let SHEETS: Promise<{ look: THREE.DataTexture; high: THREE.DataTexture; boxes: [Box, Box][] }> | null = null;
function paintedRow(k: number): Promise<{ look: Uint8Array; high: Uint8Array; boxes: [Box, Box] }> {
  return new Promise((done) => {
    let w: Worker;
    try {
      w = new Worker(new URL('./tree-sheets.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      done(paintRow(k));
      return;
    }
    w.onmessage = (ev) => { w.terminate(); done(ev.data); };
    w.onerror = (ev) => { ev.preventDefault?.(); w.terminate(); done(paintRow(k)); };
    w.postMessage(k);
  });
}
function treeSheets() {
  if (SHEETS) return SHEETS;
  return (SHEETS = (async () => {
    const L = sheetLayout(), W = L.width;
    const rows = await Promise.all(L.rows.map((_, k) => paintedRow(k)));
    const look = new Uint8Array(W * L.height * 4), high = new Uint8Array(W * L.height);
    const gutter = (y: number, from: number) => {
      look.copyWithin(y * W * 4, from * W * 4, (from + 1) * W * 4);
      high.copyWithin(y * W, from * W, (from + 1) * W);
      for (let x = 0; x < W; x++) look[(y * W + x) * 4 + 3] = 0;
    };
    rows.forEach((r, k) => {
      look.set(r.look, L.off[k] * W * 4);
      high.set(r.high, L.off[k] * W);
    });
    // the gutters carry each row's edge outward with no cover, so a smaller mip does not average a rim with nothing
    L.rows.forEach((r, k) => {
      const first = L.off[k], last = first + r.texels - 1, next = k + 1 < L.rows.length ? L.off[k + 1] : L.height;
      const prev = k > 0 ? L.off[k - 1] + L.rows[k - 1].texels : 0;
      for (let y = Math.ceil((prev + first) / 2); y < first; y++) gutter(y, first);
      for (let y = last + 1; y < Math.ceil((last + 1 + next) / 2); y++) gutter(y, last);
    });
    const tex = (px: Uint8Array, format: THREE.PixelFormat) => {
      const t = new THREE.DataTexture(px, W, L.height, format, THREE.UnsignedByteType);
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    };
    return { look: tex(look, THREE.RGBAFormat), high: tex(high, THREE.RedFormat), boxes: rows.map((r) => r.boxes) };
  })());
}

/** The canopy's own sheet of crowns (crown-kind, baked: R beech or spruce, drawn stand by stand) written again from
 *  the kinds settled here, crown by crown, the taller winning where two overlap: the forest seen from overhead and
 *  the trees that stand out of it under a lower camera are then the same trees. Must run before the canopy's
 *  material is made (def.ts makes the trees first). */
function restampKinds(cut: Cut, tops: { x: number; z: number; hgt: number; conifer: boolean; id: number }[], bin: Float32Array) {
  stampKinds(cut, -cut.W / 2, -cut.D / 2, cut.W, tops, bin);
  // and the village's own sheet where it is inlaid (cut.ts, Inlay), so its crowns agree with the same trees
  if (cut.inlay) stampKinds(cut.inlay, cut.inlay.rect[0], cut.inlay.rect[1], cut.inlay.W, tops, bin);
}
/** restampKinds on one sheet of crowns laid from (x0, z0) on the slab, W metres across. */
function stampKinds(holder: { crown?: { kind: THREE.Texture } }, x0: number, z0: number, W: number, tops: { x: number; z: number; hgt: number; conifer: boolean; id: number }[], bin: Float32Array) {
  const sheet = holder.crown?.kind;
  const img = sheet?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  // (a remount reuses the cut: its kinds sheet is then the DataTexture stamped below, already right, and not
  // something a canvas can draw: without this the second mount threw; core thread, October 8)
  if (!sheet || !img || !img.width || (sheet as THREE.DataTexture).isDataTexture) return;
  const nx = img.width, nz = img.height;
  const cv = new OffscreenCanvas(nx, nz);
  const g = cv.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
  if (!g) return;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, nx, nz).data;
  const cell = W / nx;
  const best = new Float32Array(nx * nz);
  for (const q of tops) {
    const rad = bin[q.id * 7 + 4] / cell;
    const cx = (q.x - x0) / cell - 0.5, cz = (q.z - z0) / cell - 0.5;
    if (cx < -rad || cz < -rad || cx > nx + rad || cz > nz + rad) continue;
    const R = Math.ceil(rad);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const i = Math.round(cx) + dx, j = Math.round(cz) + dz;
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const d = Math.hypot(i - cx, j - cz) / rad;
        if (d >= 1) continue;
        const hh = q.hgt * (1 - 0.6 * d);
        if (hh <= best[j * nx + i]) continue;
        best[j * nx + i] = hh;
        px[(j * nx + i) * 4] = q.conifer ? 0 : 255;
      }
    }
  }
  const out = new THREE.DataTexture(new Uint8Array(px.buffer.slice(0)), nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
  out.colorSpace = THREE.NoColorSpace;
  out.wrapS = out.wrapT = THREE.ClampToEdgeWrapping;
  out.minFilter = THREE.LinearMipmapLinearFilter;
  out.magFilter = THREE.LinearFilter;
  out.generateMipmaps = true;
  out.anisotropy = 8;
  out.needsUpdate = true;
  sheet.dispose();
  holder.crown!.kind = out;
}

/** How far a point of the slab is planed off by the cut's cap, 0..1 (cut.planed read bilinearly; 0 without a cap). */
export function planedReader(cut: Cut): (x: number, z: number) => number {
  const px = cut.planed ? (cut.planed.image.data as Uint8Array) : null;
  if (!px) return () => 0;
  const { w, h, W, D } = cut;
  return (x, z) => {
    const fi = Math.min(w - 1.001, Math.max(0, (x / W + 0.5) * (w - 1))), fj = Math.min(h - 1.001, Math.max(0, (z / D + 0.5) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, q = (j * w + i) * 4;
    return ((px[q] * (1 - a) + px[q + 4] * a) * (1 - b) + (px[q + w * 4] * (1 - a) + px[q + w * 4 + 4] * a) * b) / 255;
  };
}

export interface Trees {
  object: THREE.Object3D;
  count: number;
  /** (was: stand the trees up or fold them into the canopy by the camera's angle; they now stand at every angle) */
  follow(camera: THREE.Camera): void;
  /** (was: a floor under that, for the arrival) */
  stand(k: number): void;
}

/** The forest's trees, each at its surveyed place and height, from the water's edge to straight down: one look at
 *  every angle and distance (ISLANDS 12), the canopy surface (ground.ts) no longer drawn under them. */
export async function createTrees(cut: Cut, env: Env, o: { skipNear?: boolean } = {}): Promise<Trees | null> {
  treeSheets(); // (painting while the survey loads)
  const survey = await surveyForest(cut, o);
  if (!survey) return null;
  return standCards(cut, env, survey);
}

/** A tree of the forest as the survey and the fill have it (surveyForest). */
export type ForestTree = { x: number; z: number; hgt: number; conifer: boolean; id: number; fill: boolean; seed: number; rad: number };
/** What a tree is drawn with, four floats each: foot (x, ground - 0.3, z, the minute the sun has a fair part of it),
 *  dims (the card's half width and height, which drawn tree, the minute the sun reaches its top), leaf (its leaf colour,
 *  how far it stands above its neighbours), gnd (the ground's rise per metre along x and z, the stand's spacing). */
export interface ForestAttrs { foot: Float32Array; dims: Float32Array; leaf: Float32Array; gnd: Float32Array }

/** THE SHEER FACES (November 7, his M16: "this is a completely sheer cliff, and there are trees that are ...
 *  literally floating in the air"). The survey's canopy (its surface less its ground) records growth on the faces of
 *  the wall, much of it the two models' disagreement on a face of 70 to 80 degrees, and a tree was stood at every
 *  crown and every 6 m of it, its foot at the ground's height at its middle, its trunk upright beside a face. Now no
 *  tree stands where the ground at its foot is steeper than SHEER_TREE degrees unless a ledge (ground under LEDGE_TREE
 *  degrees) lies within LEDGE_REACH metres, and then it stands on that ledge (the proxy's walk of 13:00: a larch on a 52 degree
 *  ledge stood on bare rock; now 48 within 2 m); and every tree's foot is seated on the
 *  ground as drawn (cut.drawnAt: the mesh, not the survey's bilinear heights) at the lowest point under its trunk, so
 *  no side of a trunk stands off a slope. The ground draws a face over SHEER (ground.ts, degrees, eased between the
 *  two) as rock with its growth on the ledges. `?cliff=old` as before, both. */
export const CLIFF = typeof location === 'undefined' || new URLSearchParams(location.search).get('cliff') !== 'old';
export const SHEER: [number, number] = [58, 68];
const SHEER_TREE = 60, LEDGE_TREE = 48, LEDGE_REACH = 2.0;
/** The ground's slope at a point, degrees (the survey's heights, 1.5 m either way: about as smooth as the facing the
 *  ground is shaded by, ground.ts normalTexture). */
function slopeAt(cut: Cut, x: number, z: number) {
  const gx = (cut.heightAt(x + 1.5, z) - cut.heightAt(x - 1.5, z)) / 3, gz = (cut.heightAt(x, z + 1.5) - cut.heightAt(x, z - 1.5)) / 3;
  return (Math.atan(Math.hypot(gx, gz)) * 180) / Math.PI;
}
/** Where a tree at (x, z) stands under THE SHEER FACES: there, on the gentlest ledge within reach, or nowhere (null). */
function standOn(cut: Cut, x: number, z: number): [number, number] | null {
  if (!CLIFF || slopeAt(cut, x, z) <= SHEER_TREE) return [x, z];
  let best: [number, number] | null = null, bs = LEDGE_TREE;
  for (const r of [LEDGE_REACH * 0.5, LEDGE_REACH]) {
    for (let a = 0; a < 8; a++) {
      const px = x + r * Math.cos(a * 0.7854 + r), pz = z + r * Math.sin(a * 0.7854 + r), s = slopeAt(cut, px, pz);
      if (s < bs) { bs = s; best = [px, pz]; }
    }
  }
  return best;
}
/** A tree's foot under THE SHEER FACES: the drawn ground's lowest point under its trunk (radius by its height). */
function seatAt(cut: Cut, x: number, z: number, hgt: number) {
  if (!CLIFF) return cut.heightAt(x, z);
  const r = 0.15 + 0.013 * hgt;
  const y0 = cut.drawnAt(x, z);
  let y = y0;
  for (let a = 0; a < 6; a++) y = Math.min(y, cut.drawnAt(x + r * Math.cos(a * 1.0472), z + r * Math.sin(a * 1.0472)));
  // (never more than a 60 degree slope's fall across the trunk: at a cliff's lip the ground a trunk's width off is the
  // face below, and the foot went down it, the trunks hanging under a stand in a curtain: the proxy's walk of 13:00)
  return Math.max(y, y0 - r * 1.73);
}
/** How many trees THE SHEER FACES took off the faces and moved onto a ledge, the last time the forest was read. */
export const sheerCount = { off: 0, moved: 0, kept: 0 };
if (typeof window !== 'undefined') (window as unknown as { __sheerCount: typeof sheerCount }).__sheerCount = sheerCount;

/** The crowns the forest draws on a cut (forest.ts, the far cards and the grown trees alike): x, z and the crown's
 *  radius in metres, three numbers a tree. The ground under them reads it (ground.ts, THE OPEN WOODS). */
export const stoodCrowns = new WeakMap<Cut, Float32Array>();
/** The forest's trees, each at its surveyed place and height, with the fill between them, nearest the tripod first;
 *  which is a spruce and which a beech settled here (and the canopy's sheet restamped to agree); `attrsOf` what a
 *  list of them is drawn with. The cards (createTrees) and the grown trees (forest.ts) both stand these. */
export async function surveyForest(cut: Cut, o: { skipNear?: boolean } = {}): Promise<{ list: ForestTree[]; attrsOf: (list: ForestTree[]) => ForestAttrs } | null> {
  const res = await fetch(`${BASE}/trees.bin`);
  if (!res.ok) return null;
  const t = new Float32Array(await res.arrayBuffer());
  const n = t.length / 7;
  // no tree stands where a cap planed the ground off (cut.planed, read bilinearly: not one whose foot is on the
  // planed face, nor on its edge)
  const planedAt = planedReader(cut);
  const ids: number[] = [];
  // (where each stands: its surveyed place, or under THE SHEER FACES the ledge it was moved to)
  const at = new Map<number, [number, number]>();
  sheerCount.off = sheerCount.moved = sheerCount.kept = 0;
  for (let i = 0; i < n; i++) {
    const e = t[i * 7], nn = t[i * 7 + 1];
    const [x0, z0] = cut.fromMap(e, nn);
    if (Math.abs(x0) > cut.W / 2 - 1 || Math.abs(z0) > cut.D / 2 - 1) continue;
    if (planedAt(x0, z0) > 0.2) continue;
    if (o.skipNear && inNearField(e, nn)) continue;
    // (none over the Salzbergbahn's trestle, its stair or its stations: funicular.ts)
    if (inFunicularClearing(e, nn, t[i * 7 + 3], cut.drawnAt(x0, z0)) || inSummitClearing(e, nn, t[i * 7 + 3])) continue;
    if (onStreet(cut, x0, z0)) continue; // (none in a street: street-mesh.ts)
    const on = standOn(cut, x0, z0);
    if (!on) { sheerCount.off++; continue; }
    if ((on[0] !== x0 || on[1] !== z0) && onStreet(cut, on[0], on[1])) { sheerCount.off++; continue; }
    if (on[0] !== x0 || on[1] !== z0) sheerCount.moved++;
    else sheerCount.kept++;
    at.set(i, on);
    ids.push(i);
  }
  if (!ids.length) return null;

  // the survey's canopy at a point of the slab, metres over the ground
  const { w, h, W, D } = cut;
  const canopyAt = (x: number, z: number) => {
    const fi = Math.min(w - 1.001, Math.max(0, (x / W + 0.5) * (w - 1))), fj = Math.min(h - 1.001, Math.max(0, (z / D + 0.5) * (h - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, q = j * w + i;
    return (cut.canopy[q] * (1 - a) + cut.canopy[q + 1] * a) * (1 - b) + (cut.canopy[q + w] * (1 - a) + cut.canopy[q + w + 1] * a) * b;
  };
  // when the sun reaches a tree: the baked raster is the surveyed surface at 2 m, where at a low sun every crown
  // throws its shadow on the next and one cell says little about a whole tree. A tree's top is lit when its own
  // cell is; the rest of it once a fair part of the ground round it is (the third earliest of nine cells within
  // six metres). Between the two the light stands part of the way down the crown, as it does at dawn.
  const lightPx = cut.light.image.data as Uint8Array;
  const dawnAt = (x: number, z: number) => {
    const i = Math.min(w - 1, Math.max(0, Math.round((x / W + 0.5) * (w - 1)))), j = Math.min(h - 1, Math.max(0, Math.round((z / D + 0.5) * (h - 1))));
    return lightPx[(j * w + i) * 4];
  };
  const nine = new Float32Array(9);
  const minute = (v: number) => (v >= 254.5 ? 1e6 : (v * 150) / 254);
  /** [the minute the sun reaches the tree's top, the minute it has reached a fair part of the tree] */
  const dawnOf = (x: number, z: number): [number, number] => {
    const top = dawnAt(x, z);
    nine[0] = top;
    for (let a = 0; a < 8; a++) nine[a + 1] = dawnAt(x + 6 * Math.cos(a * 0.7854), z + 6 * Math.sin(a * 0.7854));
    nine.sort();
    return [minute(Math.min(top, nine[2])), minute(nine[2])];
  };

  // Between the surveyed tops the survey still shows canopy: the shoulders of those crowns and the trees under
  // them. A tree is stood there too, as tall as the survey's canopy at that point, of its nearest top's kind, so
  // that a slope of forest is foliage from end to end and not single trees on a dark ground.
  const CELL = 4;
  const gx = Math.ceil(W / CELL), gz = Math.ceil(D / CELL);
  const near = new Int32Array(gx * gz).fill(-1);
  const cellOf = (x: number, z: number) => Math.min(gz - 1, Math.max(0, Math.floor((z + D / 2) / CELL))) * gx + Math.min(gx - 1, Math.max(0, Math.floor((x + W / 2) / CELL)));
  type Tree = ForestTree;
  const all: Tree[] = [];
  for (const i of ids) {
    const [x, z] = at.get(i)!;
    const hgt = t[i * 7 + 3], gy = cut.heightAt(x, z), s2 = hash(i * 3 + 1);
    // how fast the crown falls away from its top: the survey's canopy on a ring three metres out
    let ring = 0;
    for (let a = 0; a < 8; a++) ring += canopyAt(x + 3 * Math.cos(a * 0.7854), z + 3 * Math.sin(a * 0.7854));
    const pointed = (hgt - ring / 8) / Math.min(5, Math.max(1.6, 0.4 * hgt));
    const conifer = (pointed - 1) * 1.6 + Math.max(0, hgt - 27) / 8 + (gy - 450) / 1100 + (s2 - 0.5) * 0.6 > 0.2;
    near[cellOf(x, z)] = all.length;
    // (the seed as the canopy's sheet of crowns carries it, eight bits: a crown keeps its colour through the fold)
    all.push({ x, z, hgt, conifer, id: i, fill: false, seed: Math.round(t[i * 7 + 6] * 255) / 255, rad: t[i * 7 + 4] });
  }
  restampKinds(cut, all, t);
  const STEP = 6;
  for (let jz = 0; jz * STEP < D - 2; jz++) {
    for (let ix = 0; ix * STEP < W - 2; ix++) {
      const id = 1e6 + jz * 4099 + ix;
      const x0 = -W / 2 + 1 + (ix + 0.15 + 0.7 * hash(id * 1.7)) * STEP, z0 = -D / 2 + 1 + (jz + 0.15 + 0.7 * hash(id * 2.3 + 9)) * STEP;
      const hgt = canopyAt(x0, z0);
      if (hgt < 5 || planedAt(x0, z0) > 0.2) continue;
      const on = standOn(cut, x0, z0);
      if (!on) { sheerCount.off++; continue; }
      const [x, z] = on;
      // not where a surveyed top already stands, and of the nearest top's kind
      const ci = Math.floor((x + W / 2) / CELL), cj = Math.floor((z + D / 2) / CELL);
      let best = -1, bd = 1e9;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= gx || b >= gz) continue;
          const k = near[b * gx + a];
          if (k < 0) continue;
          const d = Math.hypot(all[k].x - x, all[k].z - z);
          if (d < bd) { bd = d; best = k; }
        }
      }
      if (bd < 3.0) continue;
      if (o.skipNear && inNearField(...cut.toMap(x, z))) continue;
      if (inFunicularClearing(...cut.toMap(x, z), hgt, cut.drawnAt(x, z)) || inSummitClearing(...cut.toMap(x, z), hgt)) continue;
      if (onStreet(cut, x, z)) continue;
      all.push({ x, z, hgt, conifer: best >= 0 ? all[best].conifer : hgt > 24, id, fill: true, seed: hash(id * 0.77 + 0.13), rad: 3 });
    }
  }
  // Nearest the tripod first: from there the slope is many trees deep, and what is drawn first hides what is
  // drawn after it before it is shaded. (From the orbit the order does not matter.)
  const v = cut.doc.places.vantage;
  all.sort((p, q) => Math.hypot(p.x - v.x, p.z - v.z) - Math.hypot(q.x - v.x, q.z - v.z));
  const attrsOf = (list: Tree[]): ForestAttrs => {
    const count = list.length;
    const foot = new Float32Array(count * 4), dims = new Float32Array(count * 4);
    const leaf = new Float32Array(count * 4), gnd = new Float32Array(count * 4);
    list.forEach(({ x, z, hgt, conifer, id: i, fill, seed, rad }, k) => {
      const s = hash(i * 1.37 + 0.5), s3 = hash(i * 7 + 5);
      const gy = cut.heightAt(x, z), seat = seatAt(cut, x, z, hgt);
      // a spruce is a third as wide as it is tall, a forest beech two fifths; young trees are stockier
      const wide = (conifer ? 2.6 + 0.24 * hgt : 3.2 + 0.3 * hgt) * (0.85 + 0.3 * s) * (fill ? 1.15 : 1);
      const drawn = (conifer ? 0.34 : 0.44) * hgt; // the crown's width in the sheet, for a card half as wide as tall
      const wk = Math.min(conifer ? 1.3 : 1.6, Math.max(0.7, wide / drawn));
      const [dawnTop, dawnAll] = dawnOf(x, z);
      foot[k * 4] = x; foot[k * 4 + 1] = seat - 0.3; foot[k * 4 + 2] = z; foot[k * 4 + 3] = dawnAll;
      dims[k * 4] = hgt * 0.5 * wk; dims[k * 4 + 1] = hgt * 1.03;
      dims[k * 4 + 2] = (conifer ? 0 : 4) + Math.floor(s3 * 4) + (s > 0.5 ? 8 : 0); // which drawn tree; +8: mirrored
      dims[k * 4 + 3] = dawnTop;
      // its leaf colour (by kind, seed and the height of its crown), and how far it stands above its neighbours
      const gx = (cut.heightAt(x + 3, z) - cut.heightAt(x - 3, z)) / 6, gz = (cut.heightAt(x, z + 3) - cut.heightAt(x, z - 3)) / 6;
      const [r, g, b] = leafOf(conifer, seed, gy + 0.6 * hgt, 1 / Math.hypot(gx, 1, gz), [x, z]);
      let ring = 0;
      for (let a = 0; a < 8; a++) ring += canopyAt(x + 5 * Math.cos(a * 0.7854), z + 5 * Math.sin(a * 0.7854));
      leaf[k * 4] = r; leaf[k * 4 + 1] = g; leaf[k * 4 + 2] = b; leaf[k * 4 + 3] = Math.max(-8, Math.min(12, hgt - ring / 8));
      // the ground's rise per metre under it, and the stand's spacing (a crown's breadth)
      gnd[k * 4] = gx;
      gnd[k * 4 + 1] = gz;
      gnd[k * 4 + 2] = Math.min(10, Math.max(4, 2 * rad));
    });
    return { foot, dims, leaf, gnd };
  };
  return { list: all, attrsOf };
}

/** The forest as cards (the look before November 6): one card a tree, square to the camera. */
async function standCards(cut: Cut, env: Env, survey: { list: ForestTree[]; attrsOf: (list: ForestTree[]) => ForestAttrs }): Promise<Trees> {
  const all = survey.list;
  type Tree = ForestTree;
  /** one kind's trees as instances of its card */
  const stand = (list: Tree[], geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const count = list.length;
    // (a pipeline takes eight vertex buffers: the card's two, the instance's matrix, and these four)
    const { foot, dims, leaf, gnd } = survey.attrsOf(list);
    geo.setAttribute('foot', new THREE.InstancedBufferAttribute(foot, 4));
    geo.setAttribute('dims', new THREE.InstancedBufferAttribute(dims, 4));
    geo.setAttribute('leaf', new THREE.InstancedBufferAttribute(leaf, 4));
    geo.setAttribute('gnd', new THREE.InstancedBufferAttribute(gnd, 4));
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    return mesh;
  };
  // one quad a tree, its corners set in the shader (x -0.5 or 0.5, y 0 or 1)
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  quad.deleteAttribute('normal');
  quad.deleteAttribute('uv');

  const sheets = await treeSheets();
  const L = sheetLayout();
  const N = ROWS.length;
  /** a value of the row r (0..N-1, a node) from a table of N numbers */
  const pick = (tab: number[], r: any) => tab.slice(1).reduce((acc: any, b, i) => acc.add(step(i + 0.5, r).mul(b - tab[i])), float(tab[0]));
  const aFoot4 = attribute('foot', 'vec4'), aFoot = aFoot4.xyz, aDims = attribute('dims', 'vec4');
  const aLeaf = attribute('leaf', 'vec4'), aGnd = attribute('gnd', 'vec4');
  /** One kind's card material. `boxes`: where its drawn trees lie on the card, row by row (tree-sheets.ts, rowBox). */
  const cardMaterial = (boxes: Box[], conifer = false) => {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    // Every tree is one card square to the camera: it turns about its own stem to face it, and leans back as the
    // camera rises, from upright (the camera level with the tree, or below it) to lying flat through the crown
    // (straight down). On it, the tree as drawn from the two of the five angles either side of the camera's own
    // (tree-sheets.ts), mixed by how near each is. So the forest changes with the camera's angle as a forest does:
    // gradually, from the spires and heads of the side to the stars and domes of an aerial photograph.
    const toXZ = cameraPosition.xz.sub(aFoot.xz);
    const flat = max(length(toXZ), 1e-3);
    const to = varying(toXZ.div(flat), 'vTreeTo');
    const elev = clamp(atan(cameraPosition.y.sub(aFoot.y.add(aDims.y.mul(0.5))), flat), 0, Math.PI / 2);
    const se = elev.sin(), ce = elev.cos();
    const vSC = varying(vec2(se, ce), 'vTreeSC');
    const f = elev.mul((N - 1) / (Math.PI / 2));
    const k = min(nodeFloor(f), N - 2), k1 = k.add(1);
    // the card: the box holding both rows' drawings, its sides straight lines that hold both (a spire's card narrows
    // to its tip; lying flat it is the crown's breadth square)
    const lo0 = pick(boxes.map((q) => q.lo), k), hi0 = pick(boxes.map((q) => q.hi), k);
    const lo1 = pick(boxes.map((q) => q.lo), k1), hi1 = pick(boxes.map((q) => q.hi), k1);
    const yLo = min(lo0, lo1), yHi = max(hi0, hi1);
    const widthAt = (r: any, lo: any, hi: any, y: any) => {
      const b = pick(boxes.map((q) => q.bottom), r), t = pick(boxes.map((q) => q.top), r);
      return mix(b, t, y.sub(lo).div(max(hi.sub(lo), 1e-3)));
    };
    const wB = clamp(max(widthAt(k, lo0, hi0, yLo), widthAt(k1, lo1, hi1, yLo)), 0.02, 0.5);
    const wT = clamp(max(widthAt(k, lo0, hi0, yHi), widthAt(k1, lo1, hi1, yHi)), 0.02, 0.5);
    const corner = positionGeometry; // x -0.5 or 0.5, y 0 or 1
    const across = sign(corner.x).mul(mix(wB, wT, corner.y));
    const sy = mix(yLo, yHi, corner.y);
    // (metres a tree height along the card's up: the tree's height when upright, its crown's breadth lying flat)
    const sv = mix(aDims.y, aDims.x.mul(2), se.mul(se));
    const pivot = se.mul(0.55); // the card leans about the crown's middle, so lying flat it is in the crown
    const right = vec3(to.y, 0, to.x.negate());
    const up = vec3(to.x.mul(se).negate(), ce, to.y.mul(se).negate());
    const stood = aFoot.add(vec3(0, pivot.mul(aDims.y), 0)).add(right.mul(across.mul(aDims.x))).add(up.mul(sy.sub(pivot.mul(ce)).mul(sv)));
    // The depth cannot tell apart surfaces closer than a step of it (z^2 / near / 2^24): two trees side by side at
    // one distance stand on nearly one plane, each card square to the camera, and a card's foot stands nearly in the
    // steep bank it grows from, and both fought from frame to frame in stripes. So each card is drawn a little nearer
    // along the line of sight: one to six steps of three times the depth's own, set by its place, so it clears the
    // ground it stands on and five in six of its neighbours are ordered. Along each corner's own ray, so nothing
    // moves on screen.
    const toEye = cameraPosition.sub(stood);
    const far = length(toEye);
    const stepOfDepth = far.mul(far).div(cameraNear).mul(3 / 16777216);
    const level = nodeFloor(nodeHash(aFoot.x.mul(0.7313).add(aFoot.z.mul(1.3717))).mul(6)).add(1);
    mat.positionNode = stood.add(toEye.div(far).mul(level.mul(stepOfDepth)));
    // the two rows on the sheet (v = sy * scale + base[row], each held inside its own row) and how far between them
    const vAcross = varying(across, 'vTreeAcross'), vSy = varying(sy, 'vTreeSy');
    const rowLo = (r: any) => pick(L.rows.map((q) => q.lo + 1 / CELL_H), r), rowHi = (r: any) => pick(L.rows.map((q) => q.hi - 1 / CELL_H), r);
    const vRows = varying(vec4(rowLo(k), rowHi(k), rowLo(k1), rowHi(k1)), 'vTreeRows');
    const vBase = varying(vec3(pick(L.base, k), pick(L.base, k1), f.sub(k)), 'vTreeBase');
    const flip = step(7.5, aDims.z), variant = aDims.z.sub(flip.mul(8));
    const side = float(1).sub(flip.mul(2));
    const u = clamp(mix(vAcross.add(0.5), vAcross.add(0.5).oneMinus(), flip), 0.012, 0.988);
    const across01 = variant.add(u).div(VARIANTS);
    const at0 = vec2(across01, clamp(vSy, vRows.x, vRows.y).mul(L.scale).add(vBase.x));
    const at1 = vec2(across01, clamp(vSy, vRows.z, vRows.w).mul(L.scale).add(vBase.y));
    const mixT = vBase.z;
    // its rim cut out crisp while the leaf masses are a few pixels across, and as they shrink under that the share
    // of the pixel they cover (light.ts, leafCoverage: no rim flipping from frame to frame in orbit); far off a card
    // is a few pixels across and its tree is kept from thinning to nothing
    const lod = max(log2(length(fwidth(at0.mul(vec2(CELL_W * VARIANTS, L.height))))), 0);
    // and once the boughs are a pixel or two apart the sheet is read a mip blurrier: a spruce's tiers, two pixels
    // apart, crawled in diagonal stripes as the card turned
    const blur = smoothstep(2.0, 4.0, lod);
    const tex = mix(texture(sheets.look, at0).bias(blur), texture(sheets.look, at1).bias(blur), mixT);
    // (how high up the tree, from the nearer row: it only sets where the stand's shade and the dawn stand)
    const high = texture(sheets.high, mix(at0, at1, step(0.5, mixT))).bias(blur).r;
    mat.opacityNode = leafCoverage(tex.a, lod, { gain: 0.35, lo: 1.0, hi: 2.5 });
    mat.alphaToCoverage = true;
    // The coverage is the alpha, and the alpha is also written to the canvas, which is see-through (the engine's
    // renderer): every crown's rim let the page's dark through, and every tree wore a dark outline. So the colour
    // replaces what is under it, and the alpha is laid over what is there (opaque over anything already drawn; and
    // never past 1 in a float target, where 1 + a turned the mirror's trees red)
    coverOver(mat);
    const nx = tex.r.mul(2).sub(1).mul(side), ny = tex.g.mul(2).sub(1);
    const nz = max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.0).sqrt();
    const fs = vSC.x, fc = vSC.y;
    const facing = vec3(to.y, 0, to.x.negate()).mul(nx)
      .add(vec3(to.x.mul(fs).negate(), fc, to.y.mul(fs).negate()).mul(ny))
      .add(vec3(to.x.mul(fc), fs, to.y.mul(fc)).mul(nz)).normalize();
    const open = tex.b;
    // whatever lies deep between a crown's own leaf masses is in their shade (and new leaves let the light through:
    // it comes most of the way round a crown); the stem is drawn nearly closed: bark takes none of the leaves' colour
    const leafy = smoothstep(0.1, 0.3, open);
    // The stand's own shade at a low sun: a crown's neighbours toward the sun shade all of it but its top, down to
    // where the sun gets between them (env.sunDepth: little on level ground, a third of the tree on a slope that
    // faces the sun, none on one that faces away), and further down on a tree that stands above its neighbours.
    // Soft, because no stand is regular; and a little light gets down through the gaps whatever the sun. How far
    // down the tree a point lies is the sheet's own (`high`), so from above as from the side.
    const below = high.oneMinus().mul(aDims.y);
    const sunReach = env.sunDepth(aGnd.xy, aGnd.z).add(aLeaf.w);
    const soft = aDims.y.mul(0.08).add(2.5);
    const shadeOfStand = max(smoothstep(below.sub(soft), below.add(soft), sunReach), STAND_FLOOR);
    const sun = shadeOfStand.mul(mix(0.8, 1.0, open)).mul(leafy);
    // the minute the sun reaches this tree's top (dims.w), and the whole of it (foot.w)
    const has = (at: any) => smoothstep(at.sub(1.5), at.add(3.0), env.uMinute as any);
    const reached = mix(has(aFoot4.w), has(aDims.w), smoothstep(0.3, 0.8, high));
    // (by how far the leaf is out: a beech still in bud high up, LEAF.bare's grey brown, keeps its colour)
    const out = smoothstep(0.2, 0.6, aLeaf.y.sub(aLeaf.z).div(max(aLeaf.y, 1e-4)));
    const tint = mix(vec3(1, 1, 1), vec3(...(conifer ? CROWN_TINT.conifer : CROWN_TINT.broadleaf)), out);
    mat.colorNode = env.foliage(aLeaf.xyz.mul(tint), facing, { ao: mix(0.55, 1.0, open).mul(mix(0.3, 1.0, leafy)), sun: reached.mul(sun), wrap: 0.6 });
    return mat;
  };
  const group = new THREE.Group();
  group.name = 'trees';
  const spruces = all.filter((q) => q.conifer), beeches = all.filter((q) => !q.conifer);
  if (spruces.length) group.add(stand(spruces, quad.clone(), cardMaterial(sheets.boxes.map((b) => b[0]), true)));
  if (beeches.length) group.add(stand(beeches, quad, cardMaterial(sheets.boxes.map((b) => b[1]))));

  // The trees stand at every angle and distance now; the canopy surface (ground.ts) is not drawn under them.
  forestRise.value = 1;
  return {
    object: group,
    count: all.length,
    follow() {
      forestRise.value = 1;
    },
    stand() {},
  };
}
