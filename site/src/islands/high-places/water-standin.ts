// STAND-INS for the engine's water (step 3 of docs/photography-run/islands/core.kickoff.md): the lake as a flat
// sheet that gives the scene back (three's planar reflector), and the water's face on the cut. Both are the
// engine's to draw once its water lands; they are here so the bowl reads as a lake and the mirror can be judged.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, positionWorld, pow, reflector, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import type { Cut } from './cut';
import { srgb, type Env } from './light';

/** The water's face on the four cut sides: from the lake's level down to the bed along the slab's border. */
export function createWaterWall(cut: Cut, env: Env) {
  const { w, h, W, D } = cut;
  const at = (i: number, j: number) => cut.ground[j * w + i];
  const X = (i: number) => (i / (w - 1) - 0.5) * W, Z = (j: number) => (j / (h - 1) - 0.5) * D;
  const sides: [number, number, number, (k: number) => [number, number]][] = [
    [w, 0, 1, (k) => [k, h - 1]], [h, 1, 0, (k) => [w - 1, h - 1 - k]], [w, 0, -1, (k) => [w - 1 - k, 0]], [h, -1, 0, (k) => [0, k]],
  ];
  const wet: number[] = [], wetD: number[] = [], wetI: number[] = [];
  for (const [n, nx, nz, ij] of sides) {
    const w0 = wet.length / 3;
    for (let k = 0; k < n; k++) {
      const [i, j] = ij(k);
      const g = at(i, j), x = X(i) + nx * 0.4, z = Z(j) + nz * 0.4;
      const bed = Math.min(0, g);
      wet.push(x, 0, z, x, bed, z);
      wetD.push(0, -bed);
      if (k < n - 1) {
        const [i2, j2] = ij(k + 1);
        if (g < 0 || at(i2, j2) < 0) { const b = w0 + k * 2; wetI.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
      }
    }
  }
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', new THREE.Float32BufferAttribute(wet, 3));
  g2.setAttribute('down', new THREE.Float32BufferAttribute(wetD, 1));
  g2.setIndex(wetI);
  const m2 = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true });
  const down = attribute('down', 'float');
  m2.colorNode = mix(srgb(0x4f9a94), srgb(0x06202a), smoothstep(0, 60, down)).mul(env.uSky.mul(1.4));
  m2.opacityNode = mix(float(0.78), float(0.97), smoothstep(0, 40, down));
  const mesh = new THREE.Mesh(g2, m2);
  mesh.name = 'water wall (stand-in)';
  return mesh;
}

/** The lake's surface. `scene` takes the reflector's target; without `mirror` the lake gives back the sky only. */
export function createLake(cut: Cut, env: Env, scene: THREE.Object3D, mirrorOn: boolean) {
  const geo = new THREE.PlaneGeometry(cut.W, cut.D).rotateX(-Math.PI / 2);
  const p = positionWorld;
  const cov = texture(cut.cover, env.slabUv(p.xz));
  const depth = cov.a; // 0 land, to 1 at 125 m
  const view = cameraPosition.sub(p).normalize();
  const fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(view.y.abs()), 5)));
  // still water is dark from the side and clear from above: what shows through it is the bed, dimly
  // (deep, it is the blue-green of a clear alpine lake, lit by the sky; and no lake is one flat tone: where the
  // air barely moves the surface is brighter in long soft reaches)
  const reach = env.n(p.xz.mul(0.012)).r.mul(0.6).add(env.n(p.xz.mul(0.045).add(7.7)).g.mul(0.4));
  const body = mix(srgb(0x2f6f66), srgb(0x0d3a48), smoothstep(0.0, 0.16, depth))
    .mul(env.uSky.mul(0.62).add(env.uBounce)).mul(mix(0.82, 1.22, smoothstep(0.3, 0.75, reach)));
  // (the water is whole right up to a quay wall: it thins only over the last hand's depth of a shelving bank)
  const edge = smoothstep(0.0006, 0.004, depth);
  const opacity = edge.mul(mix(mix(float(0.78), float(0.96), smoothstep(0.0, 0.05, depth)), float(1), fres));
  // what the still surface gives back where the mirror has nothing: the sky in the reflected direction (the dome's,
  // when one is on, so the lake's far reaches take the sky's colours as the orbit turns)
  const skyBack = env.skyAt(vec3(view.x.negate(), view.y.abs(), view.z.negate()).normalize()).mul(0.9);
  const plain = new THREE.MeshBasicNodeMaterial({ transparent: true });
  plain.colorNode = mix(body, skyBack, fres);
  plain.opacityNode = opacity;
  const uMirror = uniform(0);
  let mirrored: THREE.MeshBasicNodeMaterial | null = null;
  let mirrorOf: ((c: THREE.Camera) => THREE.Camera) | null = null;
  if (mirrorOn) {
    const mirror = reflector({ resolutionScale: 0.6 });
    mirror.target.rotateX(-Math.PI / 2);
    scene.add(mirror.target);
    mirrorOf = (c: THREE.Camera) => (mirror as unknown as { reflector: { getVirtualCamera(c: THREE.Camera): THREE.Camera } }).reflector.getVirtualCamera(c);
    mirrored = new THREE.MeshBasicNodeMaterial({ transparent: true });
    // (`uMirror` 0: the same picture as the plain lake, so the change of material at 0 cannot be seen)
    mirrored.colorNode = mix(body, mix(skyBack, mirror.rgb, uMirror), fres);
    mirrored.opacityNode = opacity;
  }
  const mat = mirrored ?? plain;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 100;
  mesh.name = 'lake (stand-in)';
  // The mirror is a second drawing of the whole island. From above the lake gives back almost nothing (Fresnel),
  // so it is drawn only when the camera looks along the water. It comes in by degrees (`amount` 0..1): switched
  // in one frame, a fifth of the far water changed from sky to hillside at once, and that was a pop.
  (mesh.userData as { setMirror?: (amount: number | boolean) => void }).setMirror = (amount: number | boolean) => {
    const a = typeof amount === 'number' ? Math.min(1, Math.max(0, amount)) : amount ? 1 : 0;
    uMirror.value = a;
    const want = a > 0.002 && mirrored ? mirrored : plain;
    if (mesh.material !== want) mesh.material = want;
  };
  /** the camera the mirror is drawn with, for a given camera (to keep whole layers out of the reflection) */
  if (mirrorOf) (mesh.userData as { mirrorCamera?: (c: THREE.Camera) => THREE.Camera }).mirrorCamera = mirrorOf;
  return mesh;
}

