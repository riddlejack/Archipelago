// Spindrift: snow blown low over the ground in long snaking streamers, down the modelled wind of the record's
// hour (env.uWind, env.uWindSpeed). Two thin sheets riding the ground a hand's breadth and a forearm above it;
// the streamers are a pattern carried along the wind in the fragment stage. Nothing is simulated.
import * as THREE from 'three/webgpu';
import { cameraPosition, float, Fn, mx_noise_float, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Env } from './env';
import { farCamera, farGround, type Terrain } from './terrain';

export interface Spindrift {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** frees the far grid (the engine frees the sheets' own geometry and materials with the world) */
  dispose(): void;
}

/** Wind speed in m/s at which drift starts to lift, and at which it runs in full streamers. */
const LIFT_MS = 1.5;
const FULL_MS = 5.5;

export function createSpindrift(terrain: Terrain, env: Env): Spindrift {
  const object = new THREE.Group();
  const seg = env.tier >= 3 ? 96 : 192;
  const geo = new THREE.PlaneGeometry(terrain.size, terrain.size, seg, seg);
  geo.rotateX(-Math.PI / 2); // uv (0, 1) is now z = -half: flip v to the rasters' row 0
  const half = terrain.size / 2;
  // for the far camera, where the ground's own far grid is drawn (terrain.ts farCamera): every second vertex
  const far = env.tier >= 3 ? null : farGround(geo, seg + 1);
  // metres the pattern has travelled down the wind (integrated on the CPU so a change of wind never jumps it)
  const uTravel = uniform(0);

  const sheet = (lift: number, strength: number, seed: number) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const ruv = vec2(uv().x, uv().y.oneMinus());
    m.positionNode = Fn(() => {
      const h = texture(terrain.heightTex, ruv).r;
      return vec3(positionLocal.x, h.add(lift), positionLocal.z);
    })();
    m.colorNode = Fn(() => {
      const p = positionWorld.xz;
      const w = env.uWind as unknown as ReturnType<typeof vec2>;
      const along = p.dot(w);
      const across = p.dot(vec2(w.y.negate(), w.x));
      const a = along.sub(uTravel);
      // a slow meander, so the streamers snake instead of running ruled
      const sway = mx_noise_float(vec2(a.mul(0.035).add(seed), across.mul(0.05))).mul(1.6);
      const b = across.add(sway);
      const long = mx_noise_float(vec2(a.mul(0.09), b.mul(0.85).add(seed * 3.1)));
      const fine = mx_noise_float(vec2(a.mul(0.24).add(long.mul(0.8)), b.mul(2.6).add(seed * 7.7)));
      const body = long.mul(0.62).add(fine.mul(0.38));
      // gusts: broad patches that travel at about two thirds of the wind
      const gust = mx_noise_float(vec2(along.sub(uTravel.mul(0.66)).mul(0.03).add(seed * 1.9), across.mul(0.055)));
      const run = smoothstep(float(LIFT_MS), float(FULL_MS), env.uWindSpeed as unknown as ReturnType<typeof float>);
      // more of it over the ice, where nothing holds the snow
      const shore = texture(terrain.metaTex, ruv).r.sub(0.502).mul(64);
      const open = smoothstep(4, -3, shore).mul(0.55).add(0.45);
      const edge = smoothstep(0, 2.2, float(half).sub(p.x.abs())).mul(smoothstep(0, 2.2, float(half).sub(p.y.abs())));
      // seen from steeply above, a sheet a hand's breadth over the snow is only marks on it: it thins there, and
      // reads as drift where the eye is low enough to see along it
      const steep = cameraPosition.sub(positionWorld).normalize().y;
      const low = smoothstep(0.75, 0.2, steep).mul(0.8).add(0.2);
      const alpha = smoothstep(0.12, 0.62, body).mul(smoothstep(-0.25, 0.35, gust)).mul(run.mul(0.75).add(0.25)).mul(open).mul(edge).mul(low).mul(strength);
      const lit = (env.uSkyLight as unknown as ReturnType<typeof vec3>).mul(1.0).add(vec3(0.016, 0.025, 0.03));
      return vec4(lit, alpha);
    })();
    const mesh = new THREE.Mesh<THREE.BufferGeometry>(geo, m);
    mesh.renderOrder = 200;
    mesh.frustumCulled = false;
    if (far) {
      mesh.onBeforeRender = (r, _scene, camera) => {
        const want = farCamera(terrain, r as unknown as THREE.WebGPURenderer, camera, mesh.geometry === far) ? far : geo;
        if (mesh.geometry !== want) mesh.geometry = want;
      };
    }
    return mesh;
  };
  object.add(sheet(0.07, 0.5, 1.3));
  if (env.tier < 3) object.add(sheet(0.3, 0.28, 4.1));

  return {
    object,
    update(dt) {
      uTravel.value = (uTravel.value as number) + dt * (env.uWindSpeed.value as number);
    },
    dispose() {
      for (const c of object.children) (c as THREE.Mesh).geometry = geo;
      far?.dispose();
    },
  };
}
