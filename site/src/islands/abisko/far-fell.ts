// The fell on the left of his cover photograph (a low rounded mountain some kilometres off: snow over a foot of
// birch forest) and the black band of low forest along the horizon under it, as a far silhouette for the
// photograph's own camera. It is drawn only for an eye near where he stood (the descent's end), and fades out as
// the camera rises or moves off, so from the orbit the island floats alone in its void (Jack likened far scenery round a floating slab to a game that has not finished drawing).
//
// Every vertex lies on the ray of one pixel of the 3200 px rendition (tree-trace.ts), DIST metres out, and carries
// that pixel; so from his camera the outline is the one traced off his frame (OUTLINE), and the zones on its face
// (the snow, the forested foot with its streaks of trees along the slope, the black band) are drawn at his pixels'
// scale, in his frame's measured colours. Behind the switch ?fell=0|1 (FELL_DEFAULT when absent).
import * as THREE from 'three/webgpu';
import { attribute, clamp, float, fwidth, interleavedGradientNoise, mix, mx_noise_float, screenCoordinate, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { beforeAces } from './aurora-maths';
import type { Terrain } from './terrain';
import { pineAt, ray } from './tree-trace';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** on unless ?fell=0 (see the round-three report for why) */
export const FELL_DEFAULT = true;

/** The skyline of the fell and of the forest band to its left, [px, py] on the 3200 px rendition, left to right. */
const OUTLINE: [number, number][] = [
  [-140, 1514], [0, 1515], [100, 1512], [200, 1510], [300, 1509], [350, 1506], [400, 1502], [430, 1497], [500, 1484],
  [600, 1474], [700, 1461], [750, 1446], [800, 1430], [850, 1418], [900, 1410], [950, 1399], [1000, 1392], [1050, 1385],
  [1100, 1378], [1150, 1372], [1200, 1375], [1250, 1380], [1300, 1385], [1350, 1389], [1400, 1393], [1450, 1396],
  [1500, 1398], [1550, 1400], [1600, 1401], [1650, 1400], [1700, 1402], [1750, 1405], [1800, 1408], [1850, 1410],
  [1950, 1418], [2050, 1428], [2150, 1436], [2250, 1442], [2350, 1450], [2450, 1462], [2550, 1480], [2620, 1515],
];
/** where the outline stops being the forest band's own ragged top and becomes the fell's snow (px) */
const FELL_FROM = 440;
/** his frame's rows (py): the snow gives way to the forested foot, which closes into the black band */
const FOREST_Y = 1490;
/** px between the forest's edge lines on the fell's foot */
const LINE_GAP = 13;
const BAND_Y = 1552;
/** the face reaches down to this row (well under our rim and the scrub in front of it) */
const BOTTOM_Y = 1730;
/** metres from his eye: inside the stars' shell (420 m), so they do not show on it, and the aurora's shell (720 m) */
const DIST = 380;
/** the eye's distance from where he stood over which it fades, metres; and its rise above his eye */
const AWAY: [number, number] = [2, 7];
const RISE: [number, number] = [1.5, 5];

/** his frame's colours, sRGB (measure.py on 3200.webp): the fell's snow at its middle and toward the right, the
 *  snow between the trees of its foot, the trees, the band */
const SNOW = [21, 76, 54];
const SNOW_R = [35, 81, 60];
const GLADE = [25, 82, 57];
const TREE = [2, 9, 5];
const BAND = [1, 2, 1];

const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
/** the scene-linear light the island's tone curve shows as this sRGB colour */
const scene = (srgb: number[]) => { const o = beforeAces(srgb.map(lin)); return vec3(Math.max(0, o[0]), Math.max(0, o[1]), Math.max(0, o[2])); };

export function fellWanted(): boolean {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? '').get('fell');
    if (q === '0') return false;
    if (q === '1') return true;
  } catch { /* no location */ }
  return FELL_DEFAULT;
}

export interface FarFell {
  object: THREE.Object3D;
  /** the camera's place each frame: it fades with the eye's distance from his */
  update(eye: THREE.Vector3): void;
}

export function createFarFell(terrain: Terrain): FarFell | null {
  if (!fellWanted()) return null;
  const { x: vx, z: vz } = pineAt(terrain.doc.vantage);
  const vy = terrain.heightAt(vx, vz);
  const from = ray(0, 0).from;
  const eyeW = new THREE.Vector3(vx + from[0], vy + from[1], vz + from[2]);

  // ---- the face: columns every 20 px along the outline, rows from it down ----
  const topAt = (px: number) => {
    for (let i = 0; i < OUTLINE.length - 1; i++) {
      const [x0, y0] = OUTLINE[i], [x1, y1] = OUTLINE[i + 1];
      if (px <= x1) return y0 + ((y1 - y0) * (px - x0)) / (x1 - x0);
    }
    return OUTLINE[OUTLINE.length - 1][1];
  };
  const cols: number[] = [];
  for (let px = OUTLINE[0][0]; px < OUTLINE[OUTLINE.length - 1][0]; px += 20) cols.push(px);
  cols.push(OUTLINE[OUTLINE.length - 1][0]);
  const rowsAt = (top: number) => [0, 2, 6, 14, 28, 50, 80, 120, 170, 240, 320].map((d) => Math.min(BOTTOM_Y, top + d)).concat([BOTTOM_Y]);
  const pos: number[] = [];
  const pix: number[] = [];
  const nR = rowsAt(0).length;
  for (const px of cols) {
    for (const py of rowsAt(topAt(px))) {
      const d = ray(px, py).dir;
      pos.push(eyeW.x + d[0] * DIST, eyeW.y + d[1] * DIST, eyeW.z + d[2] * DIST);
      pix.push(px, py);
    }
  }
  const idx: number[] = [];
  for (let c = 0; c < cols.length - 1; c++) {
    for (let r = 0; r < nR - 1; r++) {
      const a = c * nR + r, b = a + nR;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPix', new THREE.Float32BufferAttribute(pix, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();

  // ---- what is on it, by his pixel ----
  const uFade = uniform(0);
  const P = attribute('aPix', 'vec2') as N;
  const px = P.x, py = P.y;
  const aa = fwidth(py).max(0.35);
  const n = (x: N, y: N, s: number) => mx_noise_float(vec2(x, y).add(s)) as N;
  // the snow: a gentle unevenness of the slope, lighter toward the right where it faces the light
  const relief = n(px.div(46), py.div(9), 3.1).mul(0.5).add(n(px.div(13), py.div(4), 7.7).mul(0.25));
  // (and his frame's grain, a few levels either way at 1:1)
  const grain = n(px.div(0.9), py.div(0.9), 13.3);
  const snow = mix(scene(SNOW), scene(SNOW_R), smoothstep(1250, 1750, px)).mul(relief.mul(0.14).add(grain.mul(0.1)).add(1));
  // the forested foot: birch a pixel or two across at this distance, thinly over the snow high up and thickening
  // down the slope, gathered in streaks along its contours (the forest's edges), closing into the band; left of
  // the fell, where the outline is the band's own top, all of it is forest
  const forestY = float(FOREST_Y).add(n(px.div(60), 0, 1.3).mul(9)).min(mix(float(1300), float(2000), smoothstep(FELL_FROM - 60, FELL_FROM - 20, px)));
  const contour = py.add(n(px.div(210), 0.5, 2.2).mul(16));
  // (the forest's edges: thin dark lines along the contours, about LINE_GAP px apart, each running for a few
  // hundred pixels and breaking off)
  const lineAt = contour.add(n(px.div(45), 1.5, 4.4).mul(6)).add(n(px.div(17), 2.5, 4.9).mul(1.5)).div(LINE_GAP);
  const fromLine = lineAt.fract().sub(0.5).abs().mul(LINE_GAP);
  const width = n(px.div(55), lineAt.floor(), 6.6).mul(1.1).add(1.1).max(0.3);
  const runs = smoothstep(-0.05, 0.25, n(px.div(260), lineAt.floor().mul(3.7), 9.1));
  const streak = smoothstep(width.add(0.6), width.sub(0.4), fromLine).mul(runs);
  const density = clamp(
    float(0.05).add(smoothstep(1410, 1500, py).mul(0.2))
      .add(streak.mul(0.75).mul(smoothstep(1425, 1470, py)))
      .add(smoothstep(forestY.sub(6), forestY.add(18), py).mul(0.25))
      .add(smoothstep(1515, 1552, py).mul(0.3)), 0, 0.97);
  const dots = n(px.div(1.7), py.div(1.6), 11.9).mul(0.5).add(0.5);
  const treeK = smoothstep(density.oneMinus().sub(0.07), density.oneMinus().add(0.07), dots);
  const ground = mix(snow, scene(GLADE), smoothstep(forestY.sub(6), forestY.add(10), py));
  // the band: black under a ragged line of treetops
  const bandY = float(BAND_Y).add(n(px.div(7), 2.5, 5.3).mul(6)).add(n(px.div(2.2), 4.5, 6.1).mul(3));
  const band = smoothstep(bandY.sub(aa), bandY.add(aa), py);
  const colour = mix(mix(ground, scene(TREE), clamp(treeK, 0, 1)), scene(BAND), band);

  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.colorNode = colour;
  mat.fog = false;
  // faded by coverage (an opaque face still hides the aurora and the stars behind it), dithered across the four samples
  mat.alphaToCoverage = true;
  mat.opacityNode = clamp(uFade.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.22)), 0, 1);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'abisko far fell';
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.visible = false;
  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return {
    object: mesh,
    update(eye) {
      const f = (1 - smooth(AWAY[0], AWAY[1], eye.distanceTo(eyeW))) * (1 - smooth(RISE[0], RISE[1], eye.y - eyeW.y));
      uFade.value = f;
      mesh.visible = f > 0.002;
    },
  };
}
