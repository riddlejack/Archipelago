// The stars over Abisko, on a shell far outside the curtains: the HYG catalogue placed for the record's minute
// at 68.35 N, 18.82 E and turned with it, in the slab's frame. Each star is one instanced point a pixel or two
// across at device pixels, sized and lit by its magnitude.
//
// For an eye on the slab there are none below eight degrees, and they thin toward that edge as they do through
// real air. The orbit's camera looks down on the island, so its sky lies below Abisko's horizon: there the
// shell goes on down (the stars that were under the horizon at that minute), and the island's rule for its sky
// (aurora-rule.ts) ends it above the line of the far rim, so the void beside and under the island stays a void.
import * as THREE from 'three/webgpu';
import { cameraFar, cameraPosition, exp, float, instancedBufferAttribute, length, max, mix, normalize, screenDPR, smoothstep, step, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import starsDoc from '../../atmosphere/sky/generated/stars.json';
import { apply, gmstDeg, julianDate, precessionMatrix, radecToVec, starColour } from '../../atmosphere/sky/sky';
import { beforeAces } from './aurora-maths';
import { skyRule, type SkyFrame } from './aurora-rule';

export const STAR_RADIUS_M = 420;
const LAT = 68.35;
const LON = 18.82;
const MIN_ALT = 8;
/** the shell's lower edge for the orbit's camera, degrees of altitude (its steepest sky is about 25 degrees down) */
const LOWEST_ALT = -40;
const DEG = Math.PI / 180;
/** the camera's height over its distance from the slab's centre between which the stars under the island come out */
const HIGH_CAMERA = [0.7, 0.86] as const;

export interface Stars {
  object: THREE.Object3D;
  /** Turn the sky to this instant; `out` is how far the stars are out, 0 (twilight) to 1 (night). */
  set(ms: number, out: number): void;
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/**
 * `backDeg` is the compass bearing the slab's -z faces; `epochMs` an instant inside the record (the catalogue
 * is precessed to it once); stars fainter than `magLimit` are left out; `scale` is the slab's width over 60 m.
 * On a grown cut (`sky`, aurora-rule.ts SkyFrame) the shell is the inset's, scaled with its curtains about where he
 * stood, so from there every star stands where it stands on the inset's own cut; it lies kilometres off, so each
 * star is drawn on its line of sight from the camera, inside the frame's far plane.
 */
export function createStars(backDeg: number, epochMs: number, magLimit: number, scale = 1, sky?: SkyFrame): Stars {
  const doc = starsDoc as unknown as { data: number[] };
  const P = precessionMatrix(julianDate(epochMs));
  const dir: number[] = [];
  const col: number[] = [];
  const x = [0, 0, 0];
  for (let i = 0; i < doc.data.length; i += 4) {
    const mag = doc.data[i + 2] / 100;
    const dec = doc.data[i + 1] / 1e4;
    if (mag > magLimit) break; // the catalogue is brightest first
    const v = apply(P, radecToVec(doc.data[i] / 1e4, dec));
    const bv = doc.data[i + 3] === 9999 ? null : doc.data[i + 3] / 100;
    // its light as shown at the centre of its point (display-linear), and its radius in device pixels
    const peak = Math.min(1, 4 * Math.pow(10, -0.2 * (mag + 1)));
    const radius = Math.min(2, Math.max(0.85, 1.85 - 0.17 * mag));
    const c = starColour(bv).map((s) => srgbToLinear(s / 255));
    const m = Math.max(c[0], c[1], c[2]);
    beforeAces(c.map((s) => (0.4 + (0.6 * s) / m) * peak), x);
    dir.push(v[0], v[1], v[2]);
    col.push(Math.max(0, x[0]), Math.max(0, x[1]), Math.max(0, x[2]), radius);
  }
  const count = dir.length / 3;

  const aDir = instancedBufferAttribute<'vec3'>(new THREE.InstancedBufferAttribute(new Float32Array(dir), 3), 'vec3');
  const aCol = instancedBufferAttribute<'vec4'>(new THREE.InstancedBufferAttribute(new Float32Array(col), 4), 'vec4');
  const uSky = uniform(new THREE.Matrix3());
  const uOut = uniform(1);

  const d = uSky.mul(aDir);
  // from the slab: none under eight degrees; thinning toward it, and dimmed by the air they are seen through
  const sinAlt = d.y.max(0.02);
  const fromSlab = smoothstep(Math.sin(MIN_ALT * DEG), Math.sin(19 * DEG), d.y).mul(exp(float(1).div(sinAlt).sub(1).mul(-0.25)));
  // from the orbit: the sky behind the island, as far down as the rule lets it be seen, thinning to the shell's edge
  const rule = sky ? skyRule(sky.slab, sky.rimTop, true) : skyRule(scale);
  // (a grown cut's: the star's line of sight from the camera, to the scaled shell)
  const toStar = sky ? normalize(d.mul(STAR_RADIUS_M * scale * sky.k).add(vec3(...sky.t)).sub(cameraPosition)) : null;
  // and from over the island (the orbit's camera above about 45 degrees, where the rule's sky has left the top
  // of the frame and the whole of it looks down): the stars under Abisko at that minute, all the way down, so
  // the island lies over a sky and not over nothing. The island hides those behind it, as it does every star
  const high = smoothstep(HIGH_CAMERA[0], HIGH_CAMERA[1], cameraPosition.y.div(length(cameraPosition).max(1e-3)));
  const fromOrbit = max(
    rule.seen(toStar ?? normalize(d.mul(STAR_RADIUS_M * scale).sub(cameraPosition))).mul(smoothstep(Math.sin(LOWEST_ALT * DEG), Math.sin((LOWEST_ALT + 12) * DEG), d.y)),
    high,
  );
  const fade = mix(fromOrbit, fromSlab, rule.inside).mul(uOut);
  const sizePx = aCol.w.mul(4).add(1);
  const vLight = varying(vec4(aCol.xyz.mul(fade), aCol.w));
  const vSize = varying(sizePx);

  const material = new THREE.PointsNodeMaterial();
  material.positionNode = toStar ? cameraPosition.add(toStar.mul(cameraFar.mul(0.75))) : d.mul(STAR_RADIUS_M * scale);
  // three multiplies a point's size by the pixel ratio; these are sized in the frame's own pixels
  material.sizeNode = sizePx.div(screenDPR).mul(step(0.004, fade));
  material.sizeAttenuation = false;
  const px = length(uv().sub(0.5)).mul(vSize).div(vLight.w);
  material.colorNode = vec4(vLight.xyz.mul(exp(px.mul(px).negate())), 1);
  material.transparent = true;
  material.blending = THREE.AdditiveBlending;
  material.depthWrite = false;
  material.depthTest = true;
  material.alphaToCoverage = false;
  material.fog = false;

  const object = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
  object.count = count;
  object.frustumCulled = false;
  object.renderOrder = 200;
  object.name = 'aurora-stars';

  // J2000 (precessed) -> the rotating Earth -> east, north, up at Abisko -> the slab's x, y, z
  const sl = Math.sin(LAT * DEG);
  const cl = Math.cos(LAT * DEG);
  const enu = [0, 1, 0, -sl, 0, cl, cl, 0, sl];
  const xb = (backDeg + 90) * DEG;
  const zb = backDeg * DEG;
  const slab = [Math.sin(xb), Math.cos(xb), 0, 0, 0, 1, -Math.sin(zb), -Math.cos(zb), 0];
  const B = new Float64Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) B[r * 3 + c] = slab[r * 3] * enu[c] + slab[r * 3 + 1] * enu[3 + c] + slab[r * 3 + 2] * enu[6 + c];
  const m = uSky.value as THREE.Matrix3;

  return {
    object,
    set(ms, out) {
      const lst = (gmstDeg(julianDate(ms)) + LON) * DEG;
      const c = Math.cos(lst);
      const s = Math.sin(lst);
      // B times the rotation about the pole by the local sidereal time
      m.set(
        B[0] * c - B[1] * s, B[0] * s + B[1] * c, B[2],
        B[3] * c - B[4] * s, B[3] * s + B[4] * c, B[5],
        B[6] * c - B[7] * s, B[6] * s + B[7] * c, B[8],
      );
      uOut.value = out;
    },
  };
}
