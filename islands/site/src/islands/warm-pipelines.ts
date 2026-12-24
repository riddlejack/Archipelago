// Pipelines made ahead, asynchronously and without drawing (speed build, lever 3, November 10, 2026:
// docs/photography-run/islands/speed-build-log.md).
//
// three makes a pipeline the first time something is drawn with it. Drawn in the reveal's compile, it is asked for
// asynchronously with the rest (renderer.ts, Frame.compile); drawn anywhere else, it is made synchronously, in the
// middle of whatever draws it. On this Mac the Metal cache answers and that costs little; on a first visit (no shader
// cache: Dawn's Tint, then DXC on Windows or Metal's compiler) each is a whole compile inline. Sand to sea made 25 of
// them in its first frame, which with every shader cache missed (each shader's 1.0 nudged by a few ulp, so neither
// Dawn's nor Metal's cache knows it) took that frame from 0.3 to 2.4 s.
//
// warmDraw(renderer, mesh, target) asks for the pipeline `mesh` would be drawn with into `target` through three's
// compileAsync: it builds the render object and its pipeline (its key is the material's state and the target's
// formats and samples, never the target itself) and draws nothing, clears nothing, writes no target. The promise is
// kept here, and the engine waits for all of them before the first frame (takeWarms), so the frame finds every one
// made. A pass that steps a simulation (the sea's ping-pong) can be warmed this way where drawing it unseen could not.
//
// ?warmpipes=off: none made ahead (as before).
import type { Camera, Object3D, RenderTarget } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

export const WARM_PIPES = typeof location === 'undefined' || new URLSearchParams(location.search).get('warmpipes') !== 'off';

let warms: Promise<unknown>[] = [];

/** Ask for the pipeline `mesh` (a QuadMesh, or any object with its camera) is drawn with into `target`; the frame's
 *  own render target and view are put back at once. */
export function warmDraw(renderer: WebGPURenderer, mesh: Object3D, target: RenderTarget | null, camera?: Camera): void {
  if (!WARM_PIPES) return;
  const cam = camera ?? (mesh as unknown as { camera?: Camera }).camera;
  if (!cam) return;
  const was = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace();
  const level = renderer.getActiveMipmapLevel();
  // compileAsync gives the render context the renderer's own depth and stencil, where a draw into a target takes
  // the target's (three r186, Renderer._renderScene): the pipeline's key holds them, so they are the target's here
  const r = renderer as unknown as { depth: boolean; stencil: boolean };
  const depth = r.depth;
  const stencil = r.stencil;
  try {
    if (target) {
      r.depth = target.depthBuffer;
      r.stencil = target.stencilBuffer;
    }
    renderer.setRenderTarget(target);
    const quad = mesh as unknown as { isQuadMesh?: boolean; render?: (r: WebGPURenderer) => void };
    if (quad.isQuadMesh && quad.render) {
      // a QuadMesh draws with its own vertex stage (a full-screen triangle from the vertex index), put on its material
      // only for the length of its render: so it is asked for through its render, with the renderer's render standing
      // for compileAsync in that moment
      const r2 = renderer as unknown as { render: (s: Object3D, c: Camera) => void };
      const render = r2.render;
      r2.render = (s, c) => {
        warms.push(renderer.compileAsync(s, c).catch(() => undefined));
      };
      try {
        quad.render(renderer);
      } finally {
        r2.render = render;
      }
    } else warms.push(renderer.compileAsync(mesh, cam).catch(() => undefined));
  } catch {
    /* not made ahead: made where it is first drawn, as before */
  } finally {
    r.depth = depth;
    r.stencil = stencil;
    renderer.setRenderTarget(was, face, level);
  }
}

/** The warms asked for so far (the engine, before the first frame): all of them, settled. */
export function takeWarms(): Promise<unknown> {
  const all = warms;
  warms = [];
  return Promise.allSettled(all);
}
