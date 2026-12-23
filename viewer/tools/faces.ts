// Portraits of the people who live in our worlds, for walls that show faces: one head at a time before a plain cloth, lit by a
// large lamp in front and a small one from behind. faces.mjs takes them. Not part of the built page.
import * as THREE from 'three/webgpu';
import { People, type PersonAt } from '../src/people';
import { loadKit } from '../src/person-kit';
import { BONE } from '../src/person-rig';
import { buildBlocksOnce } from '../src/temporal';

const canvas = document.getElementById('view') as HTMLCanvasElement, r = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: true });
await r.init();
buildBlocksOnce();
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFShadowMap;
r.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(8, 0.5, 0.5, 20), cloth = new THREE.Color(0.10, 0.105, 0.11);
scene.background = cloth;
scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x8a7a6c, 1.5));
const lamp = (x: number, y: number, z: number, power: number, colour = 0xffffff): THREE.DirectionalLight => {
  const l = new THREE.DirectionalLight(colour, power);
  l.position.set(x, 1.6 + y, z); l.target.position.set(0, 1.6, 0);
  l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.002; l.shadow.radius = 10;
  Object.assign(l.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 8 });
  scene.add(l, l.target);
  return l;
};
for (let i = 0; i < 5; i++) lamp(-1.3 + i * 0.45, 0.9 + (i % 2) * 0.5, 2.4, 0.42, 0xfff4ea); // a wide lamp: five near each other
lamp(2.2, 0.8, -1.4, 1.1, 0xe8f0ff);
const kit = await loadKit(), people = new People(undefined as never, kit, 0.6);
scene.add(people.group);

/** One of them straight from the front, `n` frames each a part of a pixel aside; `at` how high on the modelled head (its mouth is at 1.553) the
 *  middle of the picture is, and how tall it is, metres. */
const shot = async (who: Partial<PersonAt> & { seed: number }, w: number, h: number, n: number, at: [number, number], power = 1, time = 1): Promise<string> => {
  const p: PersonAt = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, look: 'stand', glance: 0, ...who }, middle = new THREE.Vector3(0, at[0], 0.08), turned = new THREE.Quaternion();
  people.set([p]);
  r.setPixelRatio(1); r.setSize(w, h, false);
  camera.aspect = w / h;
  const far = 3; // far enough that a nose is no larger than it is
  camera.fov = (Math.atan(at[1] / 2 / far) * 360) / Math.PI;
  people.bone(p, BONE.HEAD, time, middle, turned);
  camera.position.set(0, 0, far).applyQuaternion(turned).add(middle); camera.up.set(0, 1, 0).applyQuaternion(turned); camera.lookAt(middle); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const out = document.createElement('canvas'), g = out.getContext('2d', { willReadFrequently: true })!, sum = new Float32Array(w * h * 3);
  out.width = w; out.height = h;
  for (let i = 0; i < n; i++) {
    camera.setViewOffset(w, h, ((i * 0.618) % 1) - 0.5, ((i * 0.7549) % 1) - 0.5, w, h);
    people.update(camera, time);
    r.render(scene, camera);
    g.drawImage(canvas, 0, 0);
    const d = g.getImageData(0, 0, w, h).data;
    for (let j = 0, k = 0; j < d.length; j += 4) { sum[k++] += d[j]; sum[k++] += d[j + 1]; sum[k++] += d[j + 2]; }
  }
  const im = g.createImageData(w, h);
  for (let j = 0, k = 0; j < im.data.length; j += 4) { for (let c = 0; c < 3; c++) im.data[j + c] = Math.min(255, (sum[k++] / n) * power); im.data[j + 3] = 255; }
  g.putImageData(im, 0, 0);
  return out.toDataURL('image/png');
};
for (let i = 0; i < 6; i++) { await shot({ seed: 1 }, 64, 128, 1, [1.6, 0.4]); await new Promise((q) => setTimeout(q, 300)); } // until its shaders are made
(window as unknown as { shot: typeof shot }).shot = shot;
