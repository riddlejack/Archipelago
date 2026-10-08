// The bowl's ground and its forest. The ground is the laser survey's bare earth (with the drawn bed under the
// lake); the forest is a second surface standing on it, the survey's first return minus its bare earth, so every
// crown is where a tree is. Colours are his: read from the stack photograph's lit and shaded hillside.
import * as THREE from 'three/webgpu';
import { attribute, float, max, mix, mx_noise_float, normalWorld, positionWorld, smoothstep, texture, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import { HIS, srgb, type Env } from './light';

function grid(cut: Cut, y: (i: number) => number) {
  const { w, h, W, D } = cut;
  const pos = new Float32Array(w * h * 3);
  for (let j = 0, o = 0; j < h; j++) {
    const z = (j / (h - 1) - 0.5) * D;
    for (let i = 0; i < w; i++, o++) {
      pos[o * 3] = (i / (w - 1) - 0.5) * W;
      pos[o * 3 + 1] = y(o);
      pos[o * 3 + 2] = z;
    }
  }
  return pos;
}

/** Vertex normals of a height grid, by central differences (computeVertexNormals is slow at two million). */
function normals(cut: Cut, pos: Float32Array) {
  const { w, h, W, D } = cut;
  const dx = W / (w - 1), dz = D / (h - 1);
  const nor = new Float32Array(w * h * 3);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const o = j * w + i;
      const l = pos[(o - (i > 0 ? 1 : 0)) * 3 + 1], r = pos[(o + (i < w - 1 ? 1 : 0)) * 3 + 1];
      const u = pos[(o - (j > 0 ? w : 0)) * 3 + 1], d = pos[(o + (j < h - 1 ? w : 0)) * 3 + 1];
      const nx = -(r - l) / ((i > 0 && i < w - 1 ? 2 : 1) * dx), nz = -(d - u) / ((j > 0 && j < h - 1 ? 2 : 1) * dz);
      const k = 1 / Math.hypot(nx, 1, nz);
      nor[o * 3] = nx * k;
      nor[o * 3 + 1] = k;
      nor[o * 3 + 2] = nz * k;
    }
  }
  return nor;
}

export function createGround(cut: Cut, env: Env) {
  const { w, h } = cut;
  const pos = grid(cut, (o) => cut.ground[o]);
  const idx = new Uint32Array((w - 1) * (h - 1) * 6);
  for (let j = 0, t = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals(cut, pos), 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  const p = positionWorld;
  const uvS = env.slabUv(p.xz);
  const cov = texture(cut.cover, uvS);
  const can = texture(cut.light, uvS).g; // canopy height / 64 m
  const rock = cov.r, paved = cov.b, wet = cov.a;
  // Dachstein limestone: pale, in thick beds that lie nearly level, cut by joints, streaked dark where water
  // runs down it and stained warm on the faces that weather. Its detail goes down to a hand's width.
  const warp = mx_noise_float(p.mul(0.011)).mul(9.0);
  const bedY = p.y.add(warp).add(p.x.mul(0.06));
  const beds = mx_noise_float(vec3(p.x.mul(0.006), bedY.mul(0.16), p.z.mul(0.006))).mul(0.5).add(0.5);
  const thin = mx_noise_float(vec3(p.x.mul(0.03), bedY.mul(1.1), p.z.mul(0.03))).mul(0.5).add(0.5);
  const joints = mx_noise_float(vec3(p.x.mul(0.22), p.y.mul(0.035), p.z.mul(0.22))).mul(0.5).add(0.5);
  const fine = mx_noise_float(p.mul(1.6)).mul(0.5).add(0.5);
  const blotch = mx_noise_float(p.mul(0.007)).mul(0.5).add(0.5);
  const run = smoothstep(0.52, 0.8, mx_noise_float(vec3(p.x.mul(0.07), p.y.mul(0.008), p.z.mul(0.07))).mul(0.5).add(0.5));
  const stone = mix(srgb(0x9aa39f), srgb(0xd9d2c4), smoothstep(0.25, 0.8, blotch))
    .mul(mix(0.66, 1.05, smoothstep(0.3, 0.62, beds)))
    .mul(mix(0.86, 1.04, thin))
    .mul(mix(0.74, 1.0, smoothstep(0.22, 0.4, joints)))
    .mul(mix(0.9, 1.06, fine))
    .mul(mix(float(1), float(0.6), run.mul(0.7)));
  // meadow and verge: April grass in the valley; above the trees dull alpine turf, and old snow lying in the
  // hollows of the high ground at the end of April (drawn: by height and slope, not surveyed)
  const tuft = mx_noise_float(p.xz.mul(0.9)).mul(0.5).add(0.5);
  const patch = mx_noise_float(p.xz.mul(0.05)).mul(0.5).add(0.5);
  const meadow = mix(srgb(0x4f7a22), srgb(0x86a83a), patch).mul(mix(0.82, 1.08, tuft));
  const turf = mix(srgb(0x4b5a2c), srgb(0x6f7442), patch).mul(mix(0.8, 1.05, tuft));
  const high = smoothstep(520.0, 900.0, p.y.add(patch.mul(160.0)));
  const drift = mx_noise_float(p.xz.mul(0.012)).mul(0.5).add(0.5);
  const snow = smoothstep(980.0, 1250.0, p.y.add(drift.mul(260.0))).mul(smoothstep(0.62, 0.86, normalWorld.y)).mul(float(1).sub(rock.mul(0.6)));
  const grass = mix(mix(meadow, turf, high), vec3(0.86, 0.9, 0.94), snow);
  const floor = srgb(0x3a4424); // under the trees
  const road = mix(srgb(0x7d7a73), srgb(0x979389), tuft);
  const grit = mx_noise_float(p.xz.mul(3.1)).mul(0.5).add(0.5);
  const yard = mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch));
  const bed = mix(srgb(0x9aa58f), srgb(0x55604f), smoothstep(0.0, 0.25, wet)); // pale silt, darker with depth
  const soil = mix(grass, floor, smoothstep(0.02, 0.12, can));
  const steep = smoothstep(0.8, 0.62, normalWorld.y);
  const lot = mix(mix(soil, stone, max(smoothstep(0.25, 0.7, rock), steep.mul(float(1).sub(smoothstep(0.02, 0.1, can))))), yard, smoothstep(0.2, 0.5, paved));
  const land = mix(lot, road, smoothstep(0.72, 0.92, paved));
  const under = smoothstep(0.0, 0.006, wet);
  const albedo = mix(land, bed, under);
  // what light gets down through the water: none of it deep
  const sunk = mix(float(1), float(0.12), smoothstep(0.0, 0.3, wet));
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.colorNode = env.shade(albedo, normalWorld).mul(sunk);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ground';
  return { object: mesh, positions: pos };
}

/** The forest as one surface. `under`: as the dark mass beneath separate trees (lower, and it takes no sun). */
export function createCanopy(cut: Cut, env: Env, o: { under?: boolean } = {}) {
  const { w, h } = cut;
  const lift = o.under ? 0.42 : 1;
  const pos = grid(cut, (i) => cut.ground[i] + cut.canopy[i] * lift);
  // how far each crown stands above its neighbours: tops catch the sky, the gaps between crowns do not
  const r = Math.max(1, Math.round(5 / cut.doc.cell_m[0]));
  const ao = new Float32Array(w * h);
  const meanH = new Float32Array(w * h);
  const sum = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    let acc = 0;
    for (let i = -r; i < w; i++) {
      if (i + r < w) acc += cut.canopy[j * w + i + r];
      if (i - r - 1 >= 0) acc -= cut.canopy[j * w + i - r - 1];
      if (i >= 0) sum[j * w + i] = acc / (Math.min(w - 1, i + r) - Math.max(0, i - r) + 1);
    }
  }
  for (let i = 0; i < w; i++) {
    let acc = 0;
    for (let j = -r; j < h; j++) {
      if (j + r < h) acc += sum[(j + r) * w + i];
      if (j - r - 1 >= 0) acc -= sum[(j - r - 1) * w + i];
      if (j >= 0) {
        const mean = acc / (Math.min(h - 1, j + r) - Math.max(0, j - r) + 1);
        ao[j * w + i] = Math.min(1, Math.max(0, 0.62 + (cut.canopy[j * w + i] - mean) / 9));
        meanH[j * w + i] = mean;
      }
    }
  }
  // as the mass under separate trees it is drawn only inside the forest: a lone tree stands on open ground
  const dense = (a: number) => cut.canopy[a] > 0 && meanH[a] > 11;
  const keep = o.under
    ? (a: number) => dense(a) && dense(a + 1) && dense(a + w) && dense(a + w + 1)
    : (a: number) => cut.canopy[a] > 0 || cut.canopy[a + 1] > 0 || cut.canopy[a + w] > 0 || cut.canopy[a + w + 1] > 0;
  let quads = 0;
  for (let j = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i;
      if (keep(a)) quads++;
    }
  }
  const idx = new Uint32Array(quads * 6);
  for (let j = 0, t = 0; j < h - 1; j++) {
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      if (keep(a)) {
        idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals(cut, pos), 3));
  geo.setAttribute('crown', new THREE.BufferAttribute(ao, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  const p = positionWorld;
  const cov = texture(cut.cover, env.slabUv(p.xz));
  const crown = attribute('crown', 'float');
  // one tree is one kind: a crown-sized cell is broadleaf or conifer by the stand it is in (cover.g, drawn)
  const cell = mx_noise_float(p.xz.mul(0.16)).mul(0.5).add(0.5);
  const kind = smoothstep(-0.08, 0.08, cov.g.sub(cell));
  const tone = mx_noise_float(p.xz.mul(0.045)).mul(0.5).add(0.5);
  const leaf = mix(srgb(HIS.litLeafDeep), srgb(HIS.litLeaf), tone).mul(0.62);
  const needle = mix(srgb(HIS.conifer), srgb(0x2f6a48), tone).mul(0.55);
  const twig = mx_noise_float(p.mul(vec3(1.7, 0.6, 1.7))).mul(0.5).add(0.5);
  const albedo = mix(needle, leaf, kind).mul(mix(0.78, 1.1, twig));
  const depthIn = mix(float(0.22), float(1.0), smoothstep(0.1, 0.85, crown));
  const mat = new THREE.MeshBasicNodeMaterial();
  // a crown is rough: its normal is the stand's slope as much as its own dome
  const n = mix(normalWorld, vec3(0, 1, 0), 0.25).normalize();
  mat.colorNode = o.under
    ? env.shade(mix(needle, leaf, kind.mul(0.5)).mul(0.75), vec3(0, 1, 0), float(0.7)).mul(0.62)
    : env.shade(albedo, n, depthIn).mul(mix(0.55, 1.0, depthIn));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'canopy';
  return { object: mesh };
}
