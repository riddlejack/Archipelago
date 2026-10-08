// Construction "cards": the woody skeleton carrying many small cards of sprigs cut from Jack's frames (pieces of the
// atlas crowns, see tools/cut_sprigs.py), set three ways so the crown has cover from every side:
//   shingle  the card leans back on the crown like a roof tile, sprig tips out and up (seen from above and from the side)
//   fin      the card stands in the plane of the branch and the crown's normal (it is what the outline is made of from the side)
//   lying    the card lies along the crown's surface (cover from straight above)
// His photographs are the material; the lighting, the shadow and the shape are the scene's.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, oneMinus, positionLocal, smoothstep, texture, uv, vec4 } from 'three/tsl';
import type { Built, Builder } from './leaves';
import { LODS } from './lod';
import { sprigNormal, turn, woodMaterial } from './materials';
import { mulberry32 } from './rng';
import { sprigInstances, type Take } from './sprigs';
import { swayOffset } from './sway';
import type { Placed, Sprigs } from './types';
import { woodGeometry } from './wood';

interface Cell { rect: [number, number, number, number]; kind: 'sage' | 'rabbitbrush'; metres: number }
interface Sheet { size: [number, number]; cells: Cell[] }

/** the share of a bush's sprig points that carry a card, per level, and the cards' scale */
const CARDS: Take[] = [{ frac: 0.6, scale: 1 }, { frac: 0.6, scale: 1 }, { frac: 0.28, scale: 1.45 }, { frac: 0.1, scale: 2.3 }, { frac: 0.04, scale: 3.4 }];
/** a card's height in metres is its piece of photograph's own measure, held within these so no card is a plate */
const CARD_MIN = 0.15, CARD_MAX = 0.24;

type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The cards of one bush as sprigs: `dir` is the way the photographed sprig's tips point, `roll` turns the card's
 * face about that so it looks the way the setting asks, `size` is the card's height in metres. Also returns which
 * cell of the sheet each card shows.
 */
function cardsOf(p: Placed, sheet: Sheet, cellsOf: Record<string, number[]>): { sprigs: Sprigs; cell: Uint16Array } {
  const t = p.bush.tufts, r = mulberry32(p.bush.params.seed ^ 0xca2d);
  const n = Math.ceil(t.count * CARDS[0].frac);
  const s: Sprigs = { count: n, base: new Float32Array(n * 3), dir: new Float32Array(n * 3), normal: new Float32Array(n * 3), size: new Float32Array(n), depth: new Float32Array(n), kind: new Uint8Array(n), tint: new Float32Array(n * 2), roll: new Float32Array(n) };
  const cell = new Uint16Array(n);
  const pool = cellsOf[p.bush.params.species];
  for (let i = 0; i < n; i++) {
    const nn: V3 = [t.normal[i * 3], t.normal[i * 3 + 1], t.normal[i * 3 + 2]];
    const grow: V3 = [t.dir[i * 3], t.dir[i * 3 + 1], t.dir[i * 3 + 2]];
    const tan = norm(cross(nn, Math.abs(nn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const bit = cross(nn, tan);
    const a = r() * 6.283, sw: V3 = [tan[0] * Math.cos(a) + bit[0] * Math.sin(a), tan[1] * Math.cos(a) + bit[1] * Math.sin(a), tan[2] * Math.cos(a) + bit[2] * Math.sin(a)];
    const how = r();
    let g: V3, face: V3;
    if (how < 0.6) { // shingle: tips out and up, swung a little round the crown; the face looks as far outward as it can
      g = norm([grow[0] + sw[0] * 0.55 + nn[0] * 0.2, grow[1] + sw[1] * 0.55 + nn[1] * 0.2, grow[2] + sw[2] * 0.55 + nn[2] * 0.2]);
      const k = dot(nn, g);
      face = norm([nn[0] - g[0] * k, nn[1] - g[1] * k + 0.25, nn[2] - g[2] * k]);
    } else if (how < 0.8) { // fin: in the plane of the growth and the crown's normal
      g = norm([grow[0] + nn[0] * 0.3, grow[1] + nn[1] * 0.3, grow[2] + nn[2] * 0.3]);
      face = norm(cross(g, Math.abs(dot(g, nn)) > 0.95 ? sw : nn));
    } else { // lying along the surface, tips pointing down the crown's slope or anywhere on its top
      const down: V3 = [nn[0], -0.6, nn[2]];
      const kd = dot(down, nn);
      const slope = norm([down[0] - nn[0] * kd + sw[0] * 0.7, down[1] - nn[1] * kd + sw[1] * 0.7, down[2] - nn[2] * kd + sw[2] * 0.7]);
      g = norm([slope[0] + nn[0] * 0.35, slope[1] + nn[1] * 0.35, slope[2] + nn[2] * 0.35]);
      const k = dot(nn, g);
      face = norm([nn[0] - g[0] * k, nn[1] - g[1] * k, nn[2] - g[2] * k]);
    }
    // the roll about g that turns the card's face (local +z after +y is put on g) onto `face`
    let ax = g[2], az = -g[0], aw = 1 + g[1];
    if (aw < 1e-4) { ax = 1; az = 0; aw = 0; }
    const al = Math.hypot(ax, az, aw); ax /= al; az /= al; aw /= al;
    // (0,0,1) turned by q = (ax, 0, az, aw):  v + 2 q.xyz x (q.xyz x v + w v)
    const qv: V3 = [ax, 0, az], v: V3 = [0, 0, 1];
    const c1 = cross(qv, v), c2 = cross(qv, [c1[0] + aw * v[0], c1[1] + aw * v[1], c1[2] + aw * v[2]]);
    const z0: V3 = [v[0] + 2 * c2[0], v[1] + 2 * c2[1], v[2] + 2 * c2[2]];
    const roll = Math.atan2(dot(cross(z0, face), g), dot(z0, face));
    const c = pool[Math.floor(r() * pool.length)];
    const metres = Math.min(CARD_MAX, Math.max(CARD_MIN, sheet.cells[c].metres)) * (0.85 + r() * 0.3);
    const tip: V3 = [t.base[i * 3] + grow[0] * t.size[i], t.base[i * 3 + 1] + grow[1] * t.size[i], t.base[i * 3 + 2] + grow[2] * t.size[i]];
    const back = how < 0.8 ? 0.72 : 0.5; // how much of the card sits inside the sprig's tip
    s.base.set([tip[0] - g[0] * metres * back, Math.max(0.02, tip[1] - g[1] * metres * back), tip[2] - g[2] * metres * back], i * 3);
    s.dir.set(g, i * 3); s.normal.set(nn, i * 3);
    s.size[i] = metres; s.depth[i] = t.depth[i]; s.kind[i] = t.kind[i]; s.roll[i] = roll;
    s.tint[i * 2] = t.tint[i * 2]; s.tint[i * 2 + 1] = t.tint[i * 2 + 1];
    cell[i] = c;
  }
  return { sprigs: s, cell };
}

function cardMaterial(sheetTex: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }); // single sheets: both faces cast
  const iBase = attribute('iBase', 'vec4'), iQuat = attribute('iQuat', 'vec4'), iBush = attribute('iBush', 'vec4'), iCanopy = attribute('iCanopy', 'vec4'), iTint = attribute('iTint', 'vec4'), iCell = attribute('iCell', 'vec4');
  const world = turn(positionLocal.mul(iBase.w), iQuat).add(iBase.xyz);
  m.positionNode = world.add(swayOffset(world, iBush));
  m.normalNode = sprigNormal(0.7, 0.3);
  const t = texture(sheetTex, iCell.xy.add(uv().mul(iCell.zw)));
  const outer = oneMinus(iCanopy.w);
  const open = mix(0.45, 1, outer.pow(1.4)).mul(mix(0.6, 1, smoothstep(0, 0.55, iTint.w)));
  const value = iTint.z.mul(0.12).add(1.12);
  m.colorNode = vec4(t.rgb.mul(open).mul(value), t.a);
  m.alphaTest = 0.5;
  m.alphaToCoverage = true;
  m.maskShadowNode = t.a.greaterThan(0.45);
  m.roughnessNode = float(0.75);
  m.metalnessNode = float(0);
  return m;
}

/** a card one unit tall and one wide, its foot at the origin, facing +z; v runs 0 at the foot to 1 at the tips */
function cardGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export async function cardsBuilder(sheetUrl: string, jsonUrl: string): Promise<Builder> {
  const [tex, sheet] = await Promise.all([new THREE.TextureLoader().loadAsync(sheetUrl), fetch(jsonUrl).then((r) => r.json() as Promise<Sheet>)]);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const cellsOf: Record<string, number[]> = { sage: [], rabbitbrush: [] };
  sheet.cells.forEach((c, i) => cellsOf[c.kind].push(i));
  const card = cardGeometry(), mat = cardMaterial(tex), wood = woodMaterial();
  const cache = new Map<Placed, { sprigs: Sprigs; cell: Uint16Array }>();
  return (placed, lods): Built => {
    const meshes: THREE.Mesh[] = [];
    let triangles = 0;
    // each bush's cards stand in for its tufts while the shared instance code runs
    const standIn = placed.map((p) => {
      if (!cache.has(p)) cache.set(p, cardsOf(p, sheet, cellsOf));
      return { ...p, bush: { ...p.bush, tufts: cache.get(p)!.sprigs } } as Placed;
    });
    for (let l = 0; l < LODS; l++) {
      if (!lods.includes(l)) continue;
      const take = (i: number) => (lods[i] === l ? { frac: CARDS[l].frac / CARDS[0].frac, scale: CARDS[l].scale } : null);
      const [W, H] = sheet.size;
      const g = sprigInstances(card, standIn, 'tufts', take, (bi, i) => {
        const [x, y, cw, ch] = sheet.cells[cache.get(placed[bi])!.cell[i]].rect;
        return [(x + 1) / W, 1 - (y + ch - 1) / H, (cw - 2) / W, (ch - 2) / H]; // a texel inside the cell's edge
      });
      const wd = woodGeometry(placed, (i) => (lods[i] === l ? Math.max(1, l) : -1)); // no twiglets: the cards hide where they would be
      if (g.instanceCount) meshes.push(new THREE.Mesh(g, mat));
      if (wd.triangles) meshes.push(new THREE.Mesh(wd.geometry, wood));
      triangles += g.instanceCount * 2 + wd.triangles;
    }
    return { meshes, triangles };
  };
}
