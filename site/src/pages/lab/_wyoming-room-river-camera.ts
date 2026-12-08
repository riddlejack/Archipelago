// The Wyoming room's river under ANY camera (October 9, 2026): the room's opening move, where the camera rises from
// his pose and tips down while its lens eases to the ride's parallel one. Until now the move showed the ISLAND's
// water (grey-olive, opaque) and the strips' water came in when it landed. This paints the strips' river
// (_wyoming-room-river.ts: the same shader source, waterFrag(true)) for the move's camera, every frame of it.
//
// HOW. Each pixel's ray (from the camera's inverse view-projection: any lens, the room's eased one included) meets
// the water's plane at the lidar level there; from that world point the bed, the depth's colour, the flow, the
// ripples and the glints are the strip pass' own code. What differs with the camera:
//   the sky's share  the flat surface's true Fresnel at the pixel's angle OVER its value at the strips' 45 degrees
//                    takes over from the strips' declared share (look.skyGain), which is all of it at 45: at his low
//                    pose the far river is mostly mirrored sky, and at the ride's camera the picture is the strips';
//   the sky's colour look.sky at 45, easing to look.skyLow (DECLARED) as the mirrored ray drops to the horizon;
//   filtering        every texture (ripples, cobbles, noise) is read at the level the pixel's FOOTPRINT on the water
//                    asks (its long axis), so the far water goes smooth instead of shimmering; at the ride's lens
//                    the levels are chosen as the strips choose them;
//   what is in front the scene's depth for that very frame, each of five taps taken to its world point and measured
//                    along the ray: plants, banks and the bluff cover the water with a soft edge. WHERE THE DEPTH
//                    COMES FROM: the engine's own frame. Its scene pass draws into a target that carries a depth
//                    texture; this module notes that target as the renderer is pointed at it (a wrap of
//                    renderer.setRenderTarget on the instance: no engine file is touched) and reads the depth the
//                    frame left there (its first sample under MSAA). No second draw of the scene. The wind module's
//                    route (the scene drawn again into a float-depth target) is kept as { depth: 'draw' } and as
//                    the fallback if no such target was seen: MEASURED at the move's size (2000 x 1200) it costs
//                    3.7 to 14 ms a frame along the move (the ground's own shading is most of it: 2 to 10 ms with
//                    every plant left out), which a live move cannot pay;
//   the field's ends the river runs off the island's cut: over look.endFade metres it goes to the flat sky's mirror.
//
// THE ROOM'S CALL SEQUENCE (for _wyoming-room.ts' owner; nothing here is wired into the room):
//   once, after the river is mounted (hosted or not):
//     const rc = mountRiverCamera(river, ctx);                 // ctx: the island's (renderer, scene, camera)
//     rc.canvas is a fixed full-window canvas (pointer-events none): put it in the page directly OVER the engine's
//     canvas, hidden (or pass { canvas: null } and give draw() a view of your own)
//   when the move begins:
//     const showWater = hideWater();                           // the island's own water meshes OFF for the whole move
//     rc.canvas.style.visibility = 'visible'
//   every frame of the move, in this order:
//     1  place(s)                                              // the camera and its projection (cam.updateProjectionMatrix,
//                                                              //   cam.updateMatrixWorld(true)) as now
//     2  the engine draws its frame (ctx.requestFrame(), or its own loop)
//     3  IN THE SAME TASK, after that frame's picture (a microtask queued from ctx.onFrame is the place; the
//        engine's canvas still holds the frame there):  rc.draw()
//        which (a) copies the engine's canvas into a texture (the scene without water: the bed through the shallows),
//        (b) takes the depth that frame left in the engine's scene pass, (c) paints scene + river into rc.canvas, whole.
//        The engine's canvas can stay where it is underneath: rc.canvas is opaque and the same size.
//   the river's time: rc.draw() uses river.now() (the room's clock). Hold it or run it as the strips will show it at
//     the release; the same number in both is what makes the release seamless.
//   when the move lands (s = 1): the strips are under the window as now; cross-fade rc.canvas out over them (or cut:
//     at the ride's camera and full pixels the two differ by 1.9 levels mean on water, 5 % of it over 8: glint sparks; at the move's half pixels the picture is softer than the strip, as the engine's is), then
//     rc.canvas.style.visibility = 'hidden'; showWater(); rc.free() once the room is at rest (the textures go).
//   back up (the move reversed): the same, from s = 1 to 0, before the photograph returns.
//   The first draw compiles the pass' pipeline (130 to 250 ms seen): call rc.draw() once under the photograph, unseen.
//   Cost: rc.stat (ms of script) and rc.bench() (GPU ms: the water pass, the depth draw), per frame.
import { DepthTexture, FloatType, Matrix4, RenderTarget } from 'three/webgpu';
import type { River } from './_wyoming-room-river';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface RiverCameraOptions {
  /** the canvas painted (default: one made here, fixed over the window); null: none, draw(view) is given a target */
  canvas?: HTMLCanvasElement | null;
  /** 'frame' (default): the depth the engine's own frame left in its scene pass; 'draw': the scene drawn again for it */
  depth?: 'frame' | 'draw';
  /** depth 'draw': meshes left out of the depth draw (nothing by default) */
  skip?: () => any[];
}

export function mountRiverCamera(river: River, ctx: { renderer: any; scene: any; camera: any }, o: RiverCameraOptions = {}) {
  const dev = river.device, r = ctx.renderer, backend = r.backend, cam = ctx.camera;
  const src = r.domElement as HTMLCanvasElement;
  const TU = (globalThis as any).GPUTextureUsage;
  let canvas: HTMLCanvasElement | null = null, gctx: any = null;
  if (o.canvas !== null) {
    canvas = o.canvas ?? document.createElement('canvas');
    if (!o.canvas) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  }
  let w = 0, h = 0, colour: any = null, depthRT: RenderTarget | null = null;
  const vp = new Matrix4(), ivp = new Matrix4();
  const stat = { frames: 0, scriptMs: 0, worstMs: 0, width: 0, height: 0, source: '', samples: 0 };
  const size = (): void => {
    if (src.width === w && src.height === h && colour) return;
    w = src.width; h = src.height;
    colour?.destroy(); depthRT?.dispose();
    colour = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });
    depthRT = new RenderTarget(w, h, { samples: 0, depthBuffer: true });
    const dt = new DepthTexture(w, h);
    dt.type = FloatType;
    depthRT.depthTexture = dt;
    if (canvas) {
      canvas.width = w; canvas.height = h;
      gctx ??= (canvas as any).getContext('webgpu');
      gctx.configure({ device: dev, format: river.format, alphaMode: 'opaque' });
    }
    stat.width = w; stat.height = h;
  };
  // the engine's scene pass, noted as the renderer is pointed at it: a target of the canvas' size with a depth texture
  let passRT: any = null, own = false;
  const setRT = r.setRenderTarget.bind(r);
  r.setRenderTarget = (rt: any, ...a: unknown[]): unknown => {
    if (!own && rt?.depthTexture && rt.width === src.width && rt.height === src.height) passRT = rt;
    return setRT(rt, ...a);
  };
  const frameDepth = (): any => {
    if (o.depth === 'draw' || !passRT || passRT.width !== src.width || passRT.height !== src.height) return null;
    const d = backend.get(passRT.depthTexture);
    return d?.texture ?? d?.msaaTexture ?? null;
  };
  /** the scene's depth as the camera sees it now (the wind module's route: _wyoming-room.ts drawDepth) */
  const drawDepth = (): any => {
    own = true;
    const skipped = o.skip ? o.skip() : [], was = skipped.map((m) => m.visible);
    for (const m of skipped) m.visible = false;
    const t = r.getRenderTarget();
    r.setRenderTarget(depthRT);
    r.render(ctx.scene, cam);
    r.setRenderTarget(t);
    own = false;
    skipped.forEach((m, i) => { m.visible = was[i]; });
    const d = backend.get((depthRT as RenderTarget).depthTexture);
    return d.texture ?? d.msaaTexture;
  };
  let depth: any = null;
  const paint = (view: any, load: boolean): void => {
    stat.samples = depth.sampleCount ?? 1;
    river.paintCamera({
      view: view ?? gctx.getCurrentTexture().createView(), width: w, height: h, colour, depth,
      viewProj: vp.elements, invViewProj: ivp.elements, reversed: r.reversedDepthBuffer === true, load,
    });
  };
  return {
    canvas, stat,
    /** One frame (see the head: after the engine's picture, in the same task). `view`: a target of the engine
     *  canvas' size instead of this module's canvas; `load` true if it already holds the scene's picture. */
    draw: (view: any = null, load = false): void => {
      const a0 = performance.now();
      size();
      dev.queue.copyExternalImageToTexture({ source: src }, { texture: colour }, [w, h]);
      depth = frameDepth();
      stat.source = depth ? 'frame' : 'draw';
      depth ??= drawDepth();
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      ivp.copy(vp).invert();
      paint(view, load);
      const ms = performance.now() - a0;
      stat.frames++; stat.scriptMs += ms;
      if (ms > stat.worstMs) stat.worstMs = ms;
    },
    /** (sundown, November 6) what the last draw read: the engine's picture, the frame's depth, the camera's matrices,
     *  for a pass laid over this canvas in the same task (_wyoming-room-sunset.ts) */
    last: (): { colour: any; depth: any; ivp: number[]; vp: number[]; w: number; h: number; reversed: boolean } | null =>
      depth && colour ? { colour, depth, ivp: ivp.elements, vp: vp.elements, w, h, reversed: r.reversedDepthBuffer === true } : null,
    /** the water pass again from the last draw's picture and depth (a check's grab; a held frame's moving water) */
    repaint: (view: any = null, load = false): void => { if (depth) paint(view, load); },
    /** GPU ms of the water pass and of the depth draw at the last draw's camera and size: each done n times in a frame
     *  against once, to the GPU's end (the canvas copy is not timed: it is only valid in the engine's own frame). */
    bench: async (n = 6, rounds = 6): Promise<{ waterMs: number; depthMs: number; width: number; height: number }> => {
      const run = async (f: () => void, m: number): Promise<number> => {
        let best = 1e9;
        for (let k = 0; k < rounds; k++) {
          await new Promise((res) => requestAnimationFrame(() => res(null)));
          await dev.queue.onSubmittedWorkDone();
          const a0 = performance.now();
          for (let i = 0; i < m; i++) f();
          await dev.queue.onSubmittedWorkDone();
          best = Math.min(best, performance.now() - a0);
        }
        return best;
      };
      const per = async (f: () => void): Promise<number> => { const one = await run(f, 1), many = await run(f, n); return (many - one) / (n - 1); };
      const waterMs = await per(() => paint(null, false));
      const depthMs = await per(() => { drawDepth(); });
      return { waterMs, depthMs, width: w, height: h };
    },
    /** the picture and depth textures let go (made again by the next draw) */
    free: (): void => { colour?.destroy(); colour = null; depthRT?.dispose(); depthRT = null; depth = null; w = h = 0; },
  };
}
export type RiverCamera = ReturnType<typeof mountRiverCamera>;
