// The bowl's ground and its forest. The ground is the laser survey's bare earth (with the drawn bed under the
// lake); the forest is a second surface standing on it, the survey's first return minus its bare earth, so every
// crown is where a tree is. Colours are his: read from the stack photograph's lit and shaded hillside.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, float, max, mix, normalWorld as meshNormal, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import { HIS, srgb, type Env } from './light';

/** How many height samples to a mesh vertex: the ground's shape needs far fewer triangles than its shading, which
 *  is carried at the file's full resolution by a normal texture. */
export const MESH_STEP: Record<string, number> = { town: 2, bowl: 2, lake: 2 };

function grid(cut: Cut, y: (i: number) => number, step = 1) {
  const { w, h, W, D } = cut;
  const gw = (w - 1) / step + 1, gh = (h - 1) / step + 1;
  const pos = new Float32Array(gw * gh * 3);
  for (let j = 0, o = 0; j < gh; j++) {
    const z = ((j * step) / (h - 1) - 0.5) * D;
    for (let i = 0; i < gw; i++, o++) {
      pos[o * 3] = ((i * step) / (w - 1) - 0.5) * W;
      pos[o * 3 + 1] = y(j * step * w + i * step);
      pos[o * 3 + 2] = z;
    }
  }
  return { pos, gw, gh };
}

function quads(gw: number, gh: number, keep?: (i: number, j: number) => boolean) {
  let n = 0;
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) if (!keep || keep(i, j)) n++;
  const idx = new Uint32Array(n * 6);
  for (let j = 0, t = 0; j < gh - 1; j++) {
    for (let i = 0; i < gw - 1; i++) {
      if (keep && !keep(i, j)) continue;
      const a = j * gw + i, b = a + 1, c = a + gw, e = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = e;
    }
  }
  return idx;
}

/** A height field's normals at the file's resolution as a texture (xyz * 0.5 + 0.5), row 0 the far edge. */
function normalTexture(cut: Cut, y: (i: number) => number) {
  const { w, h, W, D } = cut;
  const dx = W / (w - 1), dz = D / (h - 1);
  const px = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      const l = y(o - (i > 0 ? 1 : 0)), r = y(o + (i < w - 1 ? 1 : 0));
      const u = y(o - (j > 0 ? w : 0)), dn = y(o + (j < h - 1 ? w : 0));
      const nx = -(r - l) / ((i > 0 && i < w - 1 ? 2 : 1) * dx), nz = -(dn - u) / ((j > 0 && j < h - 1 ? 2 : 1) * dz);
      const k = 1 / Math.hypot(nx, 1, nz);
      px[o * 4] = Math.round((nx * k * 0.5 + 0.5) * 255);
      px[o * 4 + 1] = Math.round((k * 0.5 + 0.5) * 255);
      px[o * 4 + 2] = Math.round((nz * k * 0.5 + 0.5) * 255);
      px[o * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// The shared CC0 ground sets (site/public/_islands/_textures, Poly Haven, credited in its manifest). Only their
// relief of light and dark is taken, each divided by its own mean: the colours stay the photograph's.
const SHARED = '/_islands/_textures';
const SETS = { grass: ['leafy_grass', 0.2476, 2.0], cliff: ['marble_cliff_03', 0.2392, 5.748],
  face: ['cliff_side', 0.114, 1.83], cobble: ['worn_rock_natural_01', 0.2928, 2.0], snow: ['snow_02', 0.38, 2.0] } as const;
type SetName = keyof typeof SETS;

async function shared() {
  const loader = new THREE.TextureLoader();
  const out = {} as Record<SetName, (uvNode: any) => any>;
  await Promise.all((Object.keys(SETS) as SetName[]).map(async (k) => {
    const [name, mean, tile] = SETS[k];
    const t = await loader.loadAsync(`${SHARED}/${name}/diff.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    out[k] = (uvNode: any) => dot(texture(t, uvNode.div(tile)).rgb, vec3(0.2126, 0.7152, 0.0722)).div(mean);
  }));
  return out;
}

export async function createGround(cut: Cut, env: Env) {
  const tex = await shared();
  const step = MESH_STEP[cut.name] ?? 1;
  const { pos, gw, gh } = grid(cut, (o) => cut.ground[o], step);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(quads(gw, gh), 1));
  geo.computeBoundingSphere();
  const nTex = normalTexture(cut, (o) => cut.ground[o]);

  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  // the ground's facing, from the survey at its own resolution (the mesh under it is coarser)
  const normalWorld = texture(nTex, uvS).xyz.mul(2).sub(1).normalize();
  const cov = texture(cut.cover, uvS);
  const can = texture(cut.light, uvS).g; // canopy height / 64 m
  const rock = cov.r, paved = cov.b, wet = cov.a;
  const away = cameraPosition.sub(p).length();
  const close = float(1).sub(smoothstep(140.0, 520.0, away));
  const mid = float(1).sub(smoothstep(700.0, 2200.0, away));
  // Dachstein limestone: pale, in thick beds that lie nearly level, cut by joints, streaked dark where water
  // runs down it and stained warm on the faces that weather. Its detail goes down to a hand's width.
  const across = p.x.add(p.z.mul(0.62));
  const wide = env.n(p.xz.mul(0.011));
  const bedY = p.y.add(wide.r.mul(18.0).sub(9.0)).add(p.x.mul(0.06));
  const beds = env.n(vec2(across.mul(0.006), bedY.mul(0.16))).g;
  const thin = env.n(vec2(across.mul(0.03), bedY.mul(1.1))).b;
  const joints = env.n(vec2(across.mul(0.22), p.y.mul(0.035))).a;
  const fine = env.n(vec2(across.mul(1.6), p.y.mul(1.6).add(p.z))).r;
  const blotch = env.n(p.xz.mul(0.007).add(11.3)).g;
  const run = smoothstep(0.52, 0.8, env.n(vec2(across.mul(0.07), p.y.mul(0.008))).b);
  const stone = mix(srgb(0x858d89), srgb(0xbfb8aa), smoothstep(0.25, 0.8, blotch))
    .mul(mix(0.8, 1.04, smoothstep(0.25, 0.7, beds)))
    .mul(mix(float(1), mix(0.86, 1.04, thin), mid))
    .mul(mix(float(1), mix(0.74, 1.0, smoothstep(0.22, 0.4, joints)), mid))
    .mul(mix(float(1), mix(0.9, 1.06, fine), close))
    .mul(mix(float(1), float(0.6), run.mul(0.7)));
  // meadow and verge: April grass in the valley; above the trees dull alpine turf, and old snow lying in the
  // hollows of the high ground at the end of April (drawn: by height and slope, not surveyed)
  const near = env.n(p.xz.mul(0.9));
  const tuft = near.a;
  const patch = wide.g.mul(0.4).add(env.n(p.xz.mul(0.05).add(3.7)).r.mul(0.6));
  const meadow = mix(srgb(0x4f7a22), srgb(0x86a83a), patch).mul(mix(0.82, 1.08, tuft));
  const turf = mix(srgb(0x4b5a2c), srgb(0x6f7442), patch).mul(mix(0.8, 1.05, tuft));
  const high = smoothstep(520.0, 900.0, p.y.add(patch.mul(160.0)));
  const drift = wide.b;
  const snow = smoothstep(980.0, 1250.0, p.y.add(drift.mul(260.0))).mul(smoothstep(0.62, 0.86, normalWorld.y)).mul(float(1).sub(rock.mul(0.6)));
  const grass = mix(mix(meadow, turf, high), vec3(0.86, 0.9, 0.94), snow);
  const floor = srgb(0x3a4424); // under the trees
  const road = mix(srgb(0x7d7a73), srgb(0x979389), tuft);
  const grit = env.n(p.xz.mul(3.1)).b;
  const yard = mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch));
  const bed = mix(srgb(0x9aa58f), srgb(0x55604f), smoothstep(0.0, 0.25, wet)); // pale silt, darker with depth
  const soil = mix(grass, floor, smoothstep(0.02, 0.12, can));
  const steep = smoothstep(0.8, 0.62, normalWorld.y);
  const lot = mix(mix(soil, stone, max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))))), yard, smoothstep(0.2, 0.5, paved));
  const land = mix(lot, road, smoothstep(0.72, 0.92, paved));
  const under = smoothstep(0.0, 0.006, wet);
  // detail to a hand's width, from the shared sets: blades and leaf litter, cobble and gravel, the cliff's own
  // fracture read on whichever of its three faces the ground turns to
  const nW = normalWorld.abs().pow(vec3(4, 4, 4));
  const tri = nW.div(nW.x.add(nW.y).add(nW.z));
  const cliffD = tex.cliff(p.zy).mul(tri.x).add(tex.cliff(p.xz).mul(tri.y)).add(tex.cliff(p.xy).mul(tri.z));
  const faceD = tex.face(p.zy).mul(tri.x).add(tex.face(p.xy).mul(tri.z)).add(tri.y);
  // a 2 m tile seen from two kilometres is a woven hatch, not stone: the fine sets fade out with distance and the
  // beds, joints and streaks (which are metres across) carry the far rock
  const rockD = mix(float(1), cliffD, mid.mul(0.75)).mul(mix(float(1), faceD, close.mul(0.45)));
  const grassD = mix(float(1), tex.grass(p.xz), close.mul(0.7));
  const yardD = mix(float(1), tex.cobble(p.xz), close.mul(0.8));
  const rockAmt = max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))));
  const yardAmt = smoothstep(0.2, 0.5, paved);
  const detail = mix(mix(grassD, rockD, rockAmt), yardD, yardAmt);
  const albedo = mix(land.mul(mix(detail, tex.snow(p.xz), snow.mul(float(1).sub(rockAmt)))), bed, under);
  // what light gets down through the water: none of it deep
  const sunk = mix(float(1), float(0.12), smoothstep(0.0, 0.3, wet));
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = env.shade(albedo, normalWorld).mul(sunk);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  return { object: mesh, positions: pos };
}

/** The forest as one surface: for the whole-lake cut, where a tree is smaller than a pixel. */
export function createCanopy(cut: Cut, env: Env) {
  const { w, h } = cut;
  const step = MESH_STEP[cut.name] ?? 1;
  const { pos, gw, gh } = grid(cut, (i) => cut.ground[i] + cut.canopy[i], step);
  // how far each crown stands above its neighbours: tops catch the sky, the gaps between crowns do not
  const r = Math.max(1, Math.round(5 / cut.doc.cell_m[0]));
  const ao = new Float32Array(gw * gh);
  for (let j = 0, o = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++, o++) {
      const ci = i * step, cj = j * step;
      let sum = 0, n = 0;
      for (let b = Math.max(0, cj - r); b <= Math.min(h - 1, cj + r); b += r) {
        for (let a = Math.max(0, ci - r); a <= Math.min(w - 1, ci + r); a += r) { sum += cut.canopy[b * w + a]; n++; }
      }
      ao[o] = Math.min(1, Math.max(0, 0.62 + (cut.canopy[cj * w + ci] - sum / n) / 9));
    }
  }
  const has = (i: number, j: number) => cut.canopy[j * step * w + i * step] > 0;
  const idx = quads(gw, gh, (i, j) => has(i, j) || has(i + 1, j) || has(i, j + 1) || has(i + 1, j + 1));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('crown', new THREE.BufferAttribute(ao, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const p = positionWorld;
  const cov = texture(cut.cover, env.slabUv(p.xz));
  const crown = attribute('crown', 'float');
  // one tree is one kind: a crown-sized cell is broadleaf or conifer by the stand it is in (cover.g, drawn)
  const cell = env.n(p.xz.mul(0.16)).r;
  const kind = smoothstep(-0.08, 0.08, cov.g.sub(cell));
  const tone = env.n(p.xz.mul(0.045).add(5.1)).g;
  const leaf = mix(srgb(HIS.litLeafDeep), srgb(HIS.litLeaf), tone).mul(0.62);
  const needle = mix(srgb(HIS.conifer), srgb(0x2f6a48), tone).mul(0.55);
  const twig = env.n(p.xz.mul(1.7)).b;
  const albedo = mix(needle, leaf, kind).mul(mix(0.78, 1.1, twig));
  const depthIn = mix(float(0.22), float(1.0), smoothstep(0.1, 0.85, crown));
  const mat = new THREE.MeshBasicNodeMaterial();
  // a crown is rough: its normal is the stand's slope as much as its own dome
  const n = mix(meshNormal, vec3(0, 1, 0), 0.25).normalize();
  mat.colorNode = env.shade(albedo, n, depthIn).mul(mix(0.55, 1.0, depthIn));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'canopy';
  return { object: mesh };
}
