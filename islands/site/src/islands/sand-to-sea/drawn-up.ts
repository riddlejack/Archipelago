// Sand to sea island: how upright the drawn ground is, read from the cape's detail window itself (night of November
// 6-7, E12's view-4 regression, bead site-i2zm).
//
// The cape's ground decides where its sheets lie and what is a face by how upright the ground is (ground.ts,
// `upright`). Round eight read the drawn triangle's own slope, which knows a face but steps triangle by triangle (E12's
// patchwork); E12's first fix read the half-metre normal sheet (t/normal.png) a size down, which is smooth but is the
// survey before the lighthouse's terraces were seated in the window (pipeline, write_cape_heights). Where the seating
// moved the ground, the sheet still has the old slope: under the precinct's stair (E14's view) it called a levelled
// terrace a face, and the stone's face colour was laid there with its tile from the side, stretched down the view.
// This reads the window's own heights instead: when the window lands, its normal's y one sample either side (a metre
// across) is worked out off the main thread into one sheet over the window, mipmapped, so it is smooth across the
// triangles and knows the seated terraces. Off the window (and before it lands) the caller keeps the normal sheet.
import * as THREE from 'three/webgpu';
import { float, positionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { IslandContext } from '../types';
import { uprightField } from './drawn-up-core';

export interface DrawnUp {
  /** 0..1, the drawn ground's normal y (1 off the window) */
  up: any;
  /** 0..1, how much of the window's reading holds here (0 off the window or before it lands) */
  k: any;
  attach: (ctx: IslandContext) => void;
  info: () => { state: string; ms: number; on: number };
}

export function makeDrawnUp(name: string, rect: [number, number, number, number], nx: number, nz: number): DrawnUp {
  const placeholder = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  placeholder.needsUpdate = true;
  const tex = texture(placeholder);
  const on = uniform(0);
  const blend = uniform(4);
  const p = positionWorld;
  const u = p.x.sub(rect[0]).div(rect[2] - rect[0]).mul((nx - 1) / nx).add(0.5 / nx);
  const v = p.z.sub(rect[1]).div(rect[3] - rect[1]).mul((nz - 1) / nz).add(0.5 / nz);
  // inside the rect, over the window's own blend into the ground under it
  const e = p.x.sub(rect[0]).min(float(rect[2]).sub(p.x)).min(p.z.sub(rect[1])).min(float(rect[3]).sub(p.z));
  const k = smoothstep(float(0), blend, e).mul(on);
  const up = tex.sample(vec2(u, v)).r;

  let state = 'waiting', ms = 0;
  let made: unknown = null;
  const attach = (ctx: IslandContext) => {
    let busy = false, gpu: THREE.DataTexture | null = null, fadeFrom = -1;
    ctx.onDispose(() => {
      gpu?.dispose();
      placeholder.dispose();
    });
    ctx.onFrame(() => {
      const w = ctx.heightfield?.windows.find((x) => x.name === name) ?? null;
      if (!w) {
        on.value = 0;
        return;
      }
      if (made === w && fadeFrom >= 0) {
        const f = Math.min(1, (performance.now() - fadeFrom) / 500);
        on.value = f;
        if (f < 1) ctx.requestFrame();
        return;
      }
      if (made === w || busy) return;
      busy = true;
      const t0 = performance.now();
      const done = (data: Uint8Array) => {
        busy = false;
        if (ctx.heightfield?.windows.find((x) => x.name === name) !== w) return;
        gpu?.dispose();
        gpu = new THREE.DataTexture(data, w.nx, w.nz, THREE.RedFormat, THREE.UnsignedByteType);
        gpu.magFilter = THREE.LinearFilter;
        // (mipmapped: from a few hundred metres a pixel spans several of its half-metre samples)
        gpu.generateMipmaps = true;
        gpu.minFilter = THREE.LinearMipmapLinearFilter;
        gpu.anisotropy = 4;
        gpu.wrapS = gpu.wrapT = THREE.ClampToEdgeWrapping;
        gpu.needsUpdate = true;
        gpu.name = 'sand to sea drawn upright';
        tex.value = gpu;
        blend.value = Math.max(w.blend, 1);
        made = w;
        ms = performance.now() - t0;
        state = 'made';
        fadeFrom = performance.now();
        ctx.requestFrame();
      };
      const dx = (w.rect[2] - w.rect[0]) / (w.nx - 1), dz = (w.rect[3] - w.rect[1]) / (w.nz - 1);
      let worker: Worker | null = null;
      try {
        worker = new Worker(new URL('./drawn-up.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        worker = null;
      }
      if (!worker) {
        done(uprightField(w.y, w.nx, w.nz, dx, dz));
        return;
      }
      const wk = worker;
      wk.onmessage = (ev: MessageEvent<{ up: Uint8Array }>) => {
        wk.terminate();
        done(ev.data.up);
      };
      wk.onerror = () => {
        wk.terminate();
        done(uprightField(w.y, w.nx, w.nz, dx, dz));
      };
      wk.postMessage({ y: w.y.slice(), nx: w.nx, nz: w.nz, dx, dz });
    });
  };
  return { up, k, attach, info: () => ({ state, ms: Math.round(ms), on: on.value }) };
}
