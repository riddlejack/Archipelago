// The frame's one layer of aurora light. The curtains are not drawn into the island's frame: each frame they
// are drawn into a target of their own, where their light is only added up, and one shell behind everything
// puts the sum on the frame. Three things are decided here, once a pixel, and nowhere else:
//
// The sum. Every sheet writes its colour times its depth of light, and its depth of light. Depths add, and a
// depth a shows as the brightness a / (1 + a): where sheets lie over one another it closes on full brightness
// and never passes it, and as it closes the sum's green deepens to the photograph's core green. Only then does
// it go through the inverted tone curve (aurora-maths), once. Summing sheets that had each been through it
// bleached the overlaps to mint.
//
// The rule (aurora-rule.ts): from outside, the light is seen only above the line of the island's far rim, and
// below that line this layer adds exactly nothing.
//
// The island's outline. The shell stands behind everything and is tested against the frame's depth, so the
// island's own ground, trees and cut faces hide the light behind them, with their own antialiased edges.
import * as THREE from 'three/webgpu';
import {
  Fn, cameraFar, cameraPosition, float, interleavedGradientNoise, max, mix, normalize, positionLocal, positionWorld, screenCoordinate,
  screenUV, smoothstep, step, texture, vec2, vec3, vec4,
} from 'three/tsl';
import { beforeAcesN, codeValueN } from './aurora-maths';
import { skyRule } from './aurora-rule';
import { PALETTE } from './env';

type N = ReturnType<typeof float>;

export interface Compose {
  /** goes into the island's world */
  object: THREE.Object3D;
  /** what is drawn into the sum: meshes that write (colour x depth, depth) and add */
  store: THREE.Scene;
  dispose(): void;
}

/** `scale` is the slab's width over 60 m. */
export function createCompose(scale: number): Compose {
  const target = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, samples: 0 });
  target.texture.name = 'aurora light';
  target.texture.generateMipmaps = false;
  target.texture.minFilter = target.texture.magFilter = THREE.LinearFilter;
  const store = new THREE.Scene();
  store.name = 'aurora light';

  // what takes the photograph's body green to its core green, channel by channel: less red, less blue
  const deepen = (() => {
    const hue = (c: THREE.Color) => { const m = Math.max(c.r, c.g, c.b); return [c.r / m, c.g / m, c.b / m]; };
    const body = hue(PALETTE.auroraBody);
    const core = hue(PALETTE.auroraCore);
    return vec3(core[0] / body[0], core[1] / body[1], core[2] / body[2]);
  })();
  const rule = skyRule(scale);

  const shown = Fn(() => {
    const sum = texture(target.texture, screenUV);
    const depth = sum.a.max(0);
    const lum = depth.div(depth.add(1));
    const hue = sum.rgb.div(depth.max(1e-5));
    // the greens and teals (little red) deepen as the sum brightens, the body green all the way to the core
    // green; the pink border and the red-violet tops keep their own colour
    const green = smoothstep(0.25, 0.45, hue.x).oneMinus();
    const gate = rule.seen(normalize(positionWorld.sub(cameraPosition)));
    const d = mix(hue, hue.mul(deepen), green.mul(smoothstep(0.15, 0.85, lum))).mul(lum).mul(gate);
    // half a code value of noise either way against banding in the long fades (none where there is no light)
    const px = screenCoordinate.xy;
    const dither = vec3(
      interleavedGradientNoise(px),
      interleavedGradientNoise(px.add(vec2(47, 17))),
      interleavedGradientNoise(px.add(vec2(101, 59))),
    ).sub(0.5).mul(codeValueN(d)).mul(smoothstep(0, 0.0006, max(d.x, max(d.y, d.z))));
    const light = beforeAcesN(d.add(dither), green.mul(smoothstep(0.3, 0.85, lum))) as unknown as N;
    // exactly nothing where the rule says nothing
    return vec4(light.mul(step(1e-6, gate)), 1);
  });

  const material = new THREE.MeshBasicNodeMaterial();
  // a shell about the camera, beyond everything on the island and inside the far plane
  material.positionNode = positionLocal.mul(cameraFar.mul(0.8)).add(cameraPosition);
  material.fragmentNode = shown();
  material.transparent = true;
  material.blending = THREE.AdditiveBlending;
  material.depthWrite = false;
  material.depthTest = true;
  material.side = THREE.BackSide;
  material.fog = false;

  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), material);
  shell.frustumCulled = false;
  shell.castShadow = false;
  shell.receiveShadow = false;
  shell.renderOrder = 200;
  shell.name = 'aurora';

  // the sum is drawn just before the shell is, with the frame's own camera, at the frame's own size
  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  let busy = false;
  shell.onBeforeRender = (r, _scene, camera) => {
    if (busy) return;
    busy = true;
    const renderer = r as unknown as THREE.WebGPURenderer;
    const frame = renderer.getRenderTarget();
    if (frame) size.set(frame.width, frame.height);
    else renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.round(size.x));
    const h = Math.max(1, Math.round(size.y));
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    const mrt = renderer.getMRT();
    const autoClear = renderer.autoClear;
    renderer.getClearColor(clear);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setMRT(null);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(store, camera);
    renderer.setRenderTarget(frame);
    renderer.setMRT(mrt);
    renderer.setClearColor(clear, clearAlpha);
    renderer.autoClear = autoClear;
    busy = false;
  };

  return {
    object: shell,
    store,
    dispose() {
      target.dispose();
      store.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      store.clear();
    },
  };
}
