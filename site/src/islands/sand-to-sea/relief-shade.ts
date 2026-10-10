// Sand to sea island: the measured cape's stone shaded by its own relief (round four, s2s-relief-2; round five,
// s2s-rock, relief-shade-core.ts has what changed). When the cape's
// detail window lands (cdlod.ts loads it as the camera comes within its `near`), its 0.5 m heights are on the CPU;
// relief-shade-core.ts makes from them a sun-visibility term for the island's day sun and a sky term (the height
// against its local mean), off the main thread, packed in one two-channel sheet over the window's rect. ground.ts
// reads it on the cape: direct light times the visibility, weighted by how near the sun is to the one it was made
// for (so the descent's dusk lets it go), and the sky's and the fill's light times the sky term. Faded in over half a
// second when it lands; nothing where the window is not loaded. Opt-in, ?relshade=1 (def.ts); without it the material reads nothing;
// ?relshade=r4 is round four's sweep and sky; ?relsd=d0,d1 (metres), ?relsky=, ?relsmooth= the round-five numbers.
import * as THREE from 'three/webgpu';
import { float, normalWorld, positionWorld, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { IslandContext } from '../types';
import { SKY_MAX, type ShadeOptions, shadeFields, toHalf } from './relief-shade-core';

export interface ReliefShade {
  /** 0..1, the sun's light kept by the relief (1 off the window) */
  sun: any;
  /** the sky's light kept by the relief (1 off the window) */
  sky: any;
  /** start watching for the window (def.ts build) */
  attach: (ctx: IslandContext) => void;
  info: () => { state: string; ms: number; on: number; sun: number[] | null; opt: ShadeOptions };
  /** for looking: make the sheet again with other options (and the steep fade's two normal heights) */
  retune: (o: ShadeOptions & { steep?: [number, number]; face?: [number, number]; faces?: boolean }) => void;
}

/** The shading's options from the address (relief-shade-core.ts ShadeOptions). */
function optionsOf(q: URLSearchParams): ShadeOptions {
  const d = (q.get('relsd') ?? '').split(',').map(Number);
  const num = (k: string) => (q.get(k) != null && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined);
  return {
    mode: q.get('relshade') === 'r4' ? 'r4' : 'r5',
    ...(d.length === 2 && d.every(Number.isFinite) ? { d0: d[0], d1: d[1] } : {}),
    sky: num('relsky'),
    smooth: num('relsmooth'),
    faceSky: num('relfacesky'),
  };
}

export function makeReliefShade(name: string, rect: [number, number, number, number], nx: number, nz: number, q = new URLSearchParams()): ReliefShade {
  const opt = optionsOf(q);
  const placeholder = new THREE.DataTexture(new Uint8Array([255, Math.round(255 / SKY_MAX)]), 1, 1, THREE.RGFormat, THREE.UnsignedByteType);
  placeholder.needsUpdate = true;
  const tex = texture(placeholder);
  let gpuFace: THREE.DataTexture | null = null;
  const on = uniform(0);
  const sunW = uniform(1);
  const p = positionWorld;
  const u = p.x.sub(rect[0]).div(rect[2] - rect[0]).mul((nx - 1) / nx).add(0.5 / nx);
  const v = p.z.sub(rect[1]).div(rect[3] - rect[1]).mul((nz - 1) / nz).add(0.5 / nz);
  // inside the rect, feathered over 4 m
  const e = p.x.sub(rect[0]).min(float(rect[2]).sub(p.x)).min(p.z.sub(rect[1])).min(float(rect[3]).sub(p.z));
  // and only on ground the half-metre sheet can draw: it is top-down, so on a face steeper than about 60 degrees one of
  // its texels covers metres of the face, and its shade and sky come out as tall facets and combs down the cliffs
  // (the faces keep the engine's shadow map and rock.ts's beds and joints). Whole to about 40 degrees, nothing by 55:
  // between 55 and 70 the sheet's texels still drew pale facets with hard edges on the road's cut walls at 10 m.
  // (A coarser copy of the sheet read on the faces, for their broad shape, was tried: it drew tall jagged spikes, the
  // face's own long triangles carrying the lip's light and the foot's dark into each other. Faces need a 3D read.)
  const steep = uniform(new THREE.Vector2(0.57, 0.77));
  const gentle = smoothstep(steep.x, steep.y, normalWorld.y);
  const k = smoothstep(0, 4, e).mul(on);
  const s = tex.sample(vec2(u, v));
  // The faces (round five, s2s-rock-2; ?relface=0 without): read from the faces' sheet (relief-shade-core.ts faceField)
  // off gentle ground, where the top-down sheet holds. The sun: the shadow surface S against the pixel's own height, over
  // a ramp of `face` metres (a face turned from the sun is the terminator's, ground.ts, so only what stands a good way
  // over the face counts: a rib's, a crag's, a gully wall's shade). The sky: the gullies', made in the worker.
  const facePh = new THREE.DataTexture(new Uint16Array([toHalf(-1000), toHalf(1)]), 1, 1, THREE.RGFormat, THREE.HalfFloatType);
  facePh.needsUpdate = true;
  const ftex = texture(facePh);
  const faces = uniform(q.get('relface') === '0' ? 0 : 1);
  const faceRamp = uniform(new THREE.Vector2(0.3, 1.2));
  const faceW = float(1).sub(gentle).mul(faces);
  const c = ftex.sample(vec2(u, v));
  const fSun = float(1).sub(smoothstep(faceRamp.x, faceRamp.y, c.x.sub(p.y)));
  const fSky = c.y;
  const sun = float(1).add(s.x.sub(1).mul(gentle).add(fSun.sub(1).mul(faceW)).mul(k.mul(sunW)));
  const sky = float(1).add(s.y.mul(SKY_MAX).sub(1).mul(gentle).add(fSky.sub(1).mul(faceW)).mul(k));

  let state = 'waiting', ms = 0, bakedSun: number[] | null = null;
  let made: unknown = null;
  const attach = (ctx: IslandContext) => {
    const baked = ctx.sunDirection.clone();
    bakedSun = baked.toArray();
    let busy = false, gpu: THREE.DataTexture | null = null, fadeFrom = -1;
    ctx.onDispose(() => {
      gpu?.dispose();
      gpuFace?.dispose();
      placeholder.dispose();
      facePh.dispose();
    });
    ctx.onFrame((_dt, t) => {
      const w = ctx.heightfield?.windows.find((x) => x.name === name) ?? null;
      // (the sun's weight: whole within 4 degrees of the sun it was made for, nothing past 12)
      sunW.value = THREE.MathUtils.smoothstep(ctx.sunDirection.dot(baked), Math.cos((12 * Math.PI) / 180), Math.cos((4 * Math.PI) / 180));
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
      const sun = baked.toArray() as [number, number, number];
      const done = ({ sheet: data, face }: { sheet: Uint8Array; face: Uint16Array }) => {
        busy = false;
        if (ctx.heightfield?.windows.find((x) => x.name === name) !== w) return;
        gpu?.dispose();
        gpu = new THREE.DataTexture(data, w.nx, w.nz, THREE.RGFormat, THREE.UnsignedByteType);
        gpu.magFilter = THREE.LinearFilter;
        // (mipmapped: from a few hundred metres a pixel spans several of its half-metre texels, and unfiltered they crawl)
        gpu.generateMipmaps = true;
        gpu.minFilter = THREE.LinearMipmapLinearFilter;
        gpu.anisotropy = 4;
        gpu.wrapS = gpu.wrapT = THREE.ClampToEdgeWrapping;
        gpu.needsUpdate = true;
        gpu.name = 'sand to sea relief shade';
        tex.value = gpu;
        gpuFace?.dispose();
        gpuFace = new THREE.DataTexture(face, w.nx, w.nz, THREE.RGFormat, THREE.HalfFloatType);
        gpuFace.magFilter = THREE.LinearFilter;
        gpuFace.generateMipmaps = true;
        gpuFace.minFilter = THREE.LinearMipmapLinearFilter;
        gpuFace.wrapS = gpuFace.wrapT = THREE.ClampToEdgeWrapping;
        gpuFace.needsUpdate = true;
        gpuFace.name = 'sand to sea relief faces';
        ftex.value = gpuFace;
        made = w;
        ms = performance.now() - t0;
        state = 'made';
        fadeFrom = performance.now();
        ctx.requestFrame();
      };
      const cell = w.spacing;
      let worker: Worker | null = null;
      try {
        worker = new Worker(new URL('./relief-shade.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        worker = null;
      }
      if (!worker) {
        done(shadeFields(w.y, w.nx, w.nz, cell, sun, opt));
        return;
      }
      const wk = worker;
      wk.onmessage = (ev: MessageEvent<{ sheet: Uint8Array; face: Uint16Array }>) => {
        wk.terminate();
        done(ev.data);
      };
      wk.onerror = () => {
        wk.terminate();
        done(shadeFields(w.y, w.nx, w.nz, cell, sun, opt));
      };
      wk.postMessage({ y: w.y.slice(), nx: w.nx, nz: w.nz, cell, sun, opt });
      void t;
    });
  };
  return { sun, sky, attach, info: () => ({ state, ms: Math.round(ms), on: on.value, sun: bakedSun, opt }),
    retune: (o) => {
      if (o.steep) steep.value.set(o.steep[0], o.steep[1]);
      if (o.face) faceRamp.value.set(o.face[0], o.face[1]);
      if (o.faces != null) faces.value = o.faces ? 1 : 0;
      Object.assign(opt, o);
      made = null;
    },
  };
}
