// Things of a place file on a plain floor under the real sky, with the page's own stone: opens in seconds, where a whole world takes minutes. Made ready by
// tools/stones.py, served by `PHOTOCOPY_FS=1 npx vite`, never built, drawn by tools/stones.mjs.
import * as THREE from 'three/webgpu';
import { pass, renderOutput, uniform, vec4 } from '../src/nodes';
import { film } from '../src/tone';
import { Sky } from '../src/sky';
import { sun, moon } from '../src/astro';
import { Source, detailLayers, type WorldDoc } from '../src/load';
import { Bridges } from '../src/bridges';
import type { Layers } from '../src/materials';
import { noiseReady } from '../src/noise';

const q = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: true, forceWebGL: true, reversedDepthBuffer: true } as never);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 20000), exposure = uniform(new THREE.Vector3(1, 1, 1)), pipeline = new THREE.RenderPipeline(renderer);
let sky: Sky, base: WorldDoc, stones: Bridges;

async function start(): Promise<void> {
  await renderer.init();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  const src = new Source(q.get('world')!);
  base = await src.json<WorldDoc>('world.json');
  base.weather = null; base.toward_sun = null; // a fair day
  sky = new Sky(scene, renderer, base);
  await sky.like(null, src, base.sun);
  await sky.dark.load(new Source('/'));
  await noiseReady();
  stones = await Bridges.load(src, base, (await detailLayers(new Source('/'))) as unknown as Layers, sky);
  scene.add(stones.group);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: q.get('floor') ?? '#8d8674', roughness: 0.95 }));
  floor.position.y = -0.05; floor.receiveShadow = true; scene.add(floor);
  pipeline.outputColorTransform = false;
  const p = pass(scene, camera, { samples: 0 });
  pipeline.outputNode = renderOutput(vec4(film(p.rgb, exposure, uniform(1)), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
}

/** Any hour, in hours after the one the world was made for. */
async function hour(h: number): Promise<void> {
  const ms = Date.parse(base.time.utc) + h * 3600e3;
  sky.set(sun(base.anchor.lat, base.anchor.lon, ms), moon(base.anchor.lat, base.anchor.lon, ms));
  await sky.ready();
  sky.bake();
}

/** x, y, z, bearing, pitch, field of view; `at` frames to a side of a pixel */
async function shot([x, y, z, yaw, pitch, fov]: number[], w = 1600, h = 1000, fine = 2): Promise<string> {
  renderer.setPixelRatio(fine); renderer.setSize(w, h);
  camera.position.set(x, y, z); camera.rotation.set((pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0, 'YXZ'); camera.fov = fov; camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  sky.update(camera); stones.update(camera.position, (2 * Math.tan((fov * Math.PI) / 360)) / h);
  exposure.value.copy(sky.balance).multiplyScalar(sky.exposure);
  pipeline.render(); pipeline.render();
  const cv = renderer.domElement as HTMLCanvasElement, c = document.createElement('canvas');
  c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.93);
}

(window as unknown as { bench: unknown }).bench = { shot, hour, ready: start().then(() => hour(0)).then(() => true) };
