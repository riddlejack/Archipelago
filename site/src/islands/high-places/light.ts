// The dawn of 28 April 2025 over the bowl: where the sun is each minute from 06:00 to 08:30 CEST (the record in
// the cut's heights.json), and the one lighting rule every surface of the island shares. Direct light reaches a
// point only once the baked raster says the sun has cleared the ridges for it (light.png: the first minute of sun
// on the surveyed surface, trees and roofs included), so the light's edge comes down the wall as the clock runs.
import * as THREE from 'three/webgpu';
import { clamp, dot, float, max, mix, positionWorld, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import type { Cut } from './cut';

export const SPAN_MIN = 150;
/** 07:03, the stack's last frame */
export const COVER_MIN = 63;

// His colours, read from the stack photograph by region (tools/palette in the log): sRGB.
export const HIS = {
  litLeaf: 0xe7d66d, litLeafDeep: 0xc2c236, shadeLeaf: 0x649fa3, shadeConifer: 0x30938f, conifer: 0x21503a,
  rock: 0xb9c1b8, rockWarm: 0xf1ded4, wallCool: 0xb4c8ca, wallWarm: 0xcbc3b9, slate: 0x177890, slateDark: 0x02526d,
  timber: 0x2d4a63, timberWarm: 0x6b4a36, meadow: 0x5fa01a, water: 0x0c700e,
};

/** Four fields of smooth noise in one small tiling texture (32 cells across): a lookup in place of arithmetic.
 *  The island's materials ask for dozens of octaves a pixel; computed, they cost a 4000 px frame its rate. */
function noiseTexture() {
  const cells = 32, up = 16, size = cells * up;
  const px = new Uint8Array(size * size * 4);
  let seed = 20250428;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let ch = 0; ch < 4; ch++) {
    const lat = new Float32Array(cells * cells);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < size; y++) {
      const fy = y / up, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = x / up, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = lat[(y0 % cells) * cells + (x0 % cells)], b = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
        const c = lat[((y0 + 1) % cells) * cells + (x0 % cells)], e = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
        px[(y * size + x) * 4 + ch] = Math.round(((a + (b - a) * sx) * (1 - sy) + (c + (e - c) * sx) * sy) * 255);
      }
    }
  }
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export interface Env {
  /** four smooth noises, 0..1, at a point in noise cells (one cell is one unit) */
  n: (uvNode: any) => any;
  uMinute: ReturnType<typeof uniform>;
  uSun: ReturnType<typeof uniform>;
  uSunColor: ReturnType<typeof uniform>;
  uSky: ReturnType<typeof uniform>;
  uBounce: ReturnType<typeof uniform>;
  uTime: ReturnType<typeof uniform>;
  /** world xz to the cut's raster uv */
  slabUv: (xz: any) => any;
  /** 0..1: has the sun arrived at this world point */
  sunlit: (xz: any) => any;
  /** albedo, a unit normal, an occlusion 0..1: the lit colour */
  shade: (albedo: any, normal: any, ao?: any, xz?: any) => any;
  /** set the clock: minutes after 06:00 */
  setMinute(m: number): void;
  sunDir: THREE.Vector3;
  label(): string;
}

export function createEnv(cut: Cut): Env {
  const uMinute = uniform(COVER_MIN);
  const uSun = uniform(new THREE.Vector3(0, 1, 0));
  const uSunColor = uniform(new THREE.Color(1, 1, 1));
  const uSky = uniform(new THREE.Color(0.3, 0.4, 0.6));
  const uBounce = uniform(new THREE.Color(0.1, 0.1, 0.08));
  const uTime = uniform(0);
  const size = vec2(cut.W, cut.D);
  const nTex = noiseTexture();
  const n = (uvNode: any) => texture(nTex, uvNode.div(32));
  const slabUv = (xz: any) => xz.div(size).add(0.5);
  const sunlit = (xz: any) => {
    const v = texture(cut.light, slabUv(xz)).r.mul(255);
    const at = v.mul(SPAN_MIN / 254);
    // the sun's disc takes about three minutes to clear a ridge
    return smoothstep(at.sub(1.5), at.add(3.0), uMinute).mul(float(1).sub(step(254.5, v)));
  };
  const shade = (albedo: any, normal: any, ao: any = float(1), xz: any = positionWorld.xz) => {
    const nl = max(dot(normal, uSun), 0);
    const direct = uSunColor.mul(nl).mul(sunlit(xz));
    const up = clamp(normal.y.mul(0.5).add(0.5), 0, 1);
    const ambient = mix(uBounce, uSky, up).mul(ao);
    return albedo.mul(direct.add(ambient));
  };
  const sunDir = new THREE.Vector3();
  const { alt_deg, az_deg, step_min } = cut.doc.sun;
  let minute = COVER_MIN;
  const setMinute = (m: number) => {
    minute = Math.min(SPAN_MIN, Math.max(0, m));
    const f = minute / step_min;
    const i = Math.min(alt_deg.length - 2, Math.floor(f));
    const a = f - i;
    const alt = alt_deg[i] + (alt_deg[i + 1] - alt_deg[i]) * a;
    const az = az_deg[i] + (az_deg[i + 1] - az_deg[i]) * a;
    const [bx, bz] = cut.bearing(az);
    const ca = Math.cos(THREE.MathUtils.degToRad(alt));
    sunDir.set(bx * ca, Math.sin(THREE.MathUtils.degToRad(alt)), bz * ca).normalize();
    (uSun.value as THREE.Vector3).copy(sunDir);
    uMinute.value = minute;
    // low sun is warm and weak; by 08:30 it is near white. The sky is the light of everything still in shade.
    const k = THREE.MathUtils.smoothstep(alt, 0, 24);
    (uSunColor.value as THREE.Color).setRGB(3.4 + 0.5 * k, 2.25 + 1.35 * k, 1.05 + 2.2 * k);
    const d = THREE.MathUtils.smoothstep(alt, -4, 14);
    (uSky.value as THREE.Color).setRGB(0.2 + 0.36 * d, 0.3 + 0.42 * d, 0.5 + 0.42 * d);
    (uBounce.value as THREE.Color).setRGB(0.07 + 0.1 * d, 0.09 + 0.1 * d, 0.1 + 0.07 * d);
  };
  setMinute(COVER_MIN);
  const label = () => {
    const t = 6 * 60 + Math.round(minute);
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  return { n, uMinute, uSun, uSunColor, uSky, uBounce, uTime, slabUv, sunlit, shade, setMinute, sunDir, label };
}

export const srgb = (hex: number) => {
  const c = new THREE.Color(hex);
  return vec3(c.r, c.g, c.b);
};
