// A bench for the surface of rock: one made-up shore of it, level underfoot, then a slope, then a wall, in any kind the library has, lit by a sun. It opens in seconds where a world takes minutes, and
// shows what a picture of rock does on ground it wasn't taken from. rock.mjs takes the pictures. Not part of the built page.
import * as THREE from 'three/webgpu';
import { Fn, cameraPosition, cross, dFdx, dFdy, dot, float, length, max, min, normalize, positionWorld, normalWorld, smoothstep, texture, uniform, vec3, vec4 } from '../src/nodes';
import { Source } from '../src/load';
import { Surfaces } from '../src/materials';
import { Grain } from '../src/grain';
import { bedded, body, type Nature } from '../src/body';
import { noiseReady, noiseTexture } from '../src/noise';
import { buildBlocksOnce } from '../src/temporal';

const canvas = document.getElementById('view') as HTMLCanvasElement, r = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: true });
await r.init();
buildBlocksOnce();
r.toneMapping = THREE.NoToneMapping;
const at = new URLSearchParams(location.search).get('at')!, src = new Source(at), lent = await (await fetch(`${at}rock.json`)).json();
const S = Surfaces.load(src, lent.list, lent.steep);
await S.there; await noiseReady();
const camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 2000), sun = uniform(new THREE.Vector3(...((new URLSearchParams(location.search).get('sun') ?? '0.45,0.62,0.64').split(',').map(Number) as [number, number, number])).normalize());
// how high the shore is `z` metres behind its edge and `x` along it
const wave = (x: number, z: number) => Math.sin(x * 0.31 + z * 0.13) * 0.5 + Math.sin(x * 0.13 - z * 0.29 + 2) * 0.7 + Math.sin(x * 0.83 + z * 0.61 + 1) * 0.13;
const high = (x: number, z: number) => { const q = z + wave(x * 0.6, z * 0.2) * 2; const s = (a: number, b: number) => { const t = Math.min(1, Math.max(0, (q - a) / (b - a))); return t * t * (3 - 2 * t); }; return s(6, 26) * 7 + s(27, 34) * 14 + s(40, 90) * 14 + wave(x, z) * 0.35; };
const N = 700, P = new Float32Array(N * N * 3), I = new Uint32Array((N - 1) ** 2 * 6);
for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i / (N - 1) - 0.5) * 110, z = -8 + (j / (N - 1)) * 105; P[k++] = x; P[k++] = high(x, z); P[k++] = -z; }
for (let j = 0, k = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; I.set([a, a + 1, a + N + 1, a, a + N + 1, a + N], k); k += 6; }
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1)); geo.computeVertexNormals();
const scene = new THREE.Scene(), mesh = new THREE.Mesh(geo), made = new Map<string, THREE.Material>();
scene.add(mesh);
scene.background = new THREE.Color(0.35, 0.52, 0.8);
const of = (id: string) => {
  if (made.has(id)) return made.get(id)!;
  const it = lent.list.find((q: { id: string }) => q.id === id), G = new Grain(S, id), m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const p = vec3(positionWorld).toVar(), n = normalize(normalWorld).toVar(), dx = dFdx(p).toVar(), dy = dFdy(p).toVar();
    const foot = max(length(dx), length(dy)).mul(0.5).add(min(length(dx), length(dy)).mul(0.5)).toVar();
    const N = lent.natures[id] as Nature | undefined, old = new URLSearchParams(location.search).has('old');
    const B = bedded(N) && !old ? body(p, n, foot, N, sun) : null;
    if (B) n.assign(B.n);
    const g = G.lay({ p, n, ground: true, ...(B ? { built: float(1) } : {}) }, dx, dy, foot, float(0), sun);
    if (B) { g.tint.mulAssign(B.tint); g.open.mulAssign(B.open); g.lit.mulAssign(B.lit); }
    const looks = normalize(n.sub(g.grad.sub(n.mul(dot(g.grad, n))))).toVar(), base = vec3(...(it.colour as [number, number, number])).mul(g.tint);
    const light = vec3(1.75, 1.62, 1.42).mul(max(dot(looks, sun), 0)).mul(g.lit).add(vec3(0.33, 0.40, 0.52).mul(looks.y.mul(0.5).add(0.5)).add(0.09).mul(g.open));
    return vec4(base.mul(light), 1);
  })();
  made.set(id, m);
  return m;
};
/** The picture of kind `id` from `x`, `up` metres over the ground at `z`, turned and tilted so. */
(window as unknown as { shot: unknown }).shot = async (id: string, w: number, h: number, x: number, z: number, up: number, yaw: number, pitch: number, fov: number, n = 4) => {
  mesh.material = of(id);
  r.setPixelRatio(1); r.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = fov; camera.position.set(x, high(x, z) + up, -z); camera.rotation.set((pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0, 'YXZ'); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const out = document.createElement('canvas'), c = out.getContext('2d', { willReadFrequently: true })!, sum = new Float32Array(w * h * 3);
  out.width = w; out.height = h;
  for (let i = 0; i < n; i++) {
    camera.setViewOffset(w, h, ((i * 0.618) % 1) - 0.5, ((i * 0.7549) % 1) - 0.5, w, h);
    r.render(scene, camera);
    c.drawImage(canvas, 0, 0);
    const d = c.getImageData(0, 0, w, h).data;
    for (let j = 0, k = 0; j < d.length; j += 4) { sum[k++] += d[j]; sum[k++] += d[j + 1]; sum[k++] += d[j + 2]; }
  }
  const im = c.createImageData(w, h);
  for (let j = 0, k = 0; j < im.data.length; j += 4) { for (let q = 0; q < 3; q++) im.data[j + q] = sum[k++] / n; im.data[j + 3] = 255; }
  c.putImageData(im, 0, 0);
  return out.toDataURL('image/jpeg', 0.92);
};
void cameraPosition; void cross; void smoothstep; void texture; void noiseTexture;
