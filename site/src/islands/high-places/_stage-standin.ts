// STAND-IN for the shared island engine (docs/photography-run/islands/core.kickoff.md): a canvas fixed to the
// window, a damped orbit, the cut faces, and a flat lake that gives back the scene. It exists so the Hallstatt
// pieces can be looked at 1:1 before the engine lands. When it does, island.ts mounts on the engine and this file
// is deleted: the camera, the skirts and plinth, the water and its mirror are the engine's, not this island's.
import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { attribute, cameraPosition, float, mix, mx_noise_float, positionWorld, pow, reflector, smoothstep, texture, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import { srgb, type Env } from './light';

export interface View {
  from: [number, number, number];
  to: [number, number, number];
  fov?: number;
}

export interface Stage {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  views: Record<string, View>;
  onFrame(fn: (dt: number, t: number) => void): void;
  start(): void;
  view(name: string): void;
  cam(v: View): void;
  /** draw one frame now, with the clock held */
  freeze(): Promise<void>;
  frameMs(): number;
}

function skirts(cut: Cut, env: Env, base: number) {
  const { w, h, W, D } = cut;
  const at = (i: number, j: number) => cut.ground[j * w + i];
  const X = (i: number) => (i / (w - 1) - 0.5) * W, Z = (j: number) => (j / (h - 1) - 0.5) * D;
  const sides: [number, number, number, number, (k: number) => [number, number]][] = [
    [w, 0, 0, 1, (k) => [k, h - 1]], // near
    [h, 1, 0, 0, (k) => [w - 1, h - 1 - k]], // right
    [w, 0, 0, -1, (k) => [w - 1 - k, 0]], // far
    [h, -1, 0, 0, (k) => [0, k]], // left
  ];
  const land: number[] = [], landN: number[] = [], landI: number[] = [];
  const wet: number[] = [], wetN: number[] = [], wetD: number[] = [], wetI: number[] = [];
  for (const [n, nx, , nz, ij] of sides) {
    const l0 = land.length / 3, w0 = wet.length / 3;
    for (let k = 0; k < n; k++) {
      const [i, j] = ij(k);
      const g = at(i, j), x = X(i), z = Z(j);
      land.push(x, g, z, x, base, z);
      landN.push(nx, 0, nz, nx, 0, nz);
      const bed = Math.min(0, g);
      wet.push(x + nx * 0.4, 0, z + nz * 0.4, x + nx * 0.4, bed, z + nz * 0.4);
      wetN.push(nx, 0, nz, nx, 0, nz);
      wetD.push(0, -bed);
      if (k < n - 1) {
        const a = l0 + k * 2;
        landI.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        const [i2, j2] = ij(k + 1);
        if (g < 0 || at(i2, j2) < 0) {
          const b = w0 + k * 2;
          wetI.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
        }
      }
    }
  }
  const g1 = new THREE.BufferGeometry();
  g1.setAttribute('position', new THREE.Float32BufferAttribute(land, 3));
  g1.setAttribute('normal', new THREE.Float32BufferAttribute(landN, 3));
  g1.setIndex(landI);
  const p = positionWorld;
  // the bowl's limestone in level beds, darker and wetter toward the base
  const bedsA = mx_noise_float(vec3(p.x.mul(0.004), p.y.mul(0.11), p.z.mul(0.004))).mul(0.5).add(0.5);
  const bedsB = mx_noise_float(vec3(p.x.mul(0.02), p.y.mul(0.6), p.z.mul(0.02))).mul(0.5).add(0.5);
  const rockC = mix(srgb(0x6f7672), srgb(0xb9c1b8), bedsA).mul(mix(0.78, 1.05, bedsB));
  const m1 = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  m1.colorNode = rockC.mul(env.uSky.mul(0.9).add(env.uBounce)).mul(mix(0.45, 1.0, smoothstep(base, 60, p.y)));
  const landMesh = new THREE.Mesh(g1, m1);

  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', new THREE.Float32BufferAttribute(wet, 3));
  g2.setAttribute('normal', new THREE.Float32BufferAttribute(wetN, 3));
  g2.setAttribute('down', new THREE.Float32BufferAttribute(wetD, 1));
  g2.setIndex(wetI);
  const m2 = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
  const down = attribute('down', 'float');
  m2.colorNode = mix(srgb(0x4f9a94), srgb(0x06202a), smoothstep(0, 60, down)).mul(env.uSky.mul(1.4));
  m2.opacityNode = mix(float(0.78), float(0.97), smoothstep(0, 40, down));
  const wetMesh = new THREE.Mesh(g2, m2);
  wetMesh.renderOrder = 110;

  const plinth = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x0b0d0e }));
  plinth.position.y = base;
  const group = new THREE.Group();
  group.add(landMesh, wetMesh, plinth);
  group.name = 'cut-faces (stand-in)';
  return group;
}

function lake(cut: Cut, env: Env, scene: THREE.Scene, mirrorOn: boolean) {
  const geo = new THREE.PlaneGeometry(cut.W, cut.D).rotateX(-Math.PI / 2);
  const p = positionWorld;
  const cov = texture(cut.cover, env.slabUv(p.xz));
  const depth = cov.a; // 0 land, to 1 at 125 m
  const view = cameraPosition.sub(p).normalize();
  const fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(view.y.abs()), 5)));
  // still water is dark from the side and clear from above: what shows through it is the bed, dimly
  const body = mix(srgb(0x2f6f66), srgb(0x041a22), smoothstep(0.0, 0.16, depth)).mul(env.uSky.mul(0.62).add(env.uBounce));
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true });
  let colour: any = body;
  if (mirrorOn) {
    const mirror = reflector({ resolutionScale: 0.75 });
    mirror.target.rotateX(-Math.PI / 2);
    scene.add(mirror.target);
    colour = mix(body, mirror.rgb, fres);
  } else {
    colour = mix(body, env.uSky, fres);
  }
  mat.colorNode = colour;
  const edge = smoothstep(0.002, 0.012, depth);
  mat.opacityNode = edge.mul(mix(mix(float(0.62), float(0.96), smoothstep(0.0, 0.07, depth)), float(1), fres));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 100;
  mesh.name = 'lake (stand-in)';
  return mesh;
}

export async function createStage(canvas: HTMLCanvasElement, cut: Cut, env: Env, o: { mirror?: boolean; scale?: number } = {}): Promise<Stage> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: false });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  const size = Math.max(cut.W, cut.D);
  const top = cut.doc.max_m;
  const camera = new THREE.PerspectiveCamera(30, 1, size * 0.0004, size * 9);
  const base = cut.doc.min_m - size * 0.03;
  scene.add(skirts(cut, env, base));
  scene.add(lake(cut, env, scene, o.mirror !== false));

  const aim: [number, number, number] = [0, top * 0.22, 0];
  const R = size * 1.85;
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(...aim);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = size * 0.06;
  controls.maxDistance = size * 3.2;
  controls.maxPolarAngle = THREE.MathUtils.degToRad(86);
  const ring = (deg: number, tilt = 33): View => {
    const a = THREE.MathUtils.degToRad(deg), t = THREE.MathUtils.degToRad(tilt);
    return { from: [aim[0] + Math.sin(a) * Math.cos(t) * R, aim[1] + Math.sin(t) * R, aim[2] + Math.cos(a) * Math.cos(t) * R], to: aim };
  };
  const views: Record<string, View> = {
    home: ring(24), right: ring(100), back: ring(196), left: ring(282), above: ring(20, 62), low: ring(20, 12),
  };

  const fit = () => {
    const wpx = canvas.clientWidth || innerWidth, hpx = canvas.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * (o.scale ?? 1));
    renderer.setSize(wpx, hpx, false);
    camera.aspect = wpx / hpx;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', fit);
  fit();

  let held = false;
  const cam = (v: View) => {
    camera.position.set(...v.from);
    controls.target.set(...v.to);
    camera.fov = v.fov ?? 30;
    camera.updateProjectionMatrix();
    controls.update();
    held = true;
  };
  cam(views.home);
  held = false;

  const fns: ((dt: number, t: number) => void)[] = [];
  let last = performance.now(), t = 0, ms = 16.7;
  const frame = (dt: number) => {
    for (const fn of fns) fn(dt, t);
    if (!held) {
      // the idle drift: one turn in about four minutes
      const a = (dt * Math.PI * 2) / 240;
      const p = camera.position.clone().sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      camera.position.copy(controls.target).add(p);
    }
    controls.update();
  };
  return {
    renderer, scene, camera, controls, views,
    onFrame: (fn) => void fns.push(fn),
    start() {
      renderer.setAnimationLoop(() => {
        const now = performance.now();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        t += dt;
        ms += (dt * 1000 - ms) * 0.05;
        frame(dt);
        renderer.render(scene, camera);
      });
    },
    view: (name) => views[name] && cam(views[name]),
    cam,
    async freeze() {
      renderer.setAnimationLoop(null);
      frame(0);
      await renderer.renderAsync(scene, camera);
      await renderer.renderAsync(scene, camera);
    },
    frameMs: () => ms,
  };
}
