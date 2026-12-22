// The Wyoming room's opening move, RECORDED (October 9, 2026; he found the background trees blurry and asked for the code's own drawing, recorded; not a video element).
//
// The move is the same every time and is drawn live at half the pixels each way (the governor's tier 2): the far
// bank's spruce and willow, soft and stair-stepped, are what he sees. Full pixels cost 76 to 92 ms a frame, so they
// cannot be live. Here the far bank is drawn AHEAD, once, under the photograph:
//
//   RECORD  while the photograph is up and the page is still, the engine is put at full pixels and the move's own
//           frames are drawn one at a time (the clock's 60 a second: frame i is the camera at ease(i / 60 / secs)),
//           with the room's river over each as in the live move. Of each frame only the BAND that holds the far
//           bank's plants is kept (its rows are found from a small copy of the frame: the rows with green in them,
//           and a margin), and of the band only what is not water: luma at full pixels (one byte; 0 means "water or
//           nothing: show the live picture"), chroma at half (two bytes a 2 x 2 block). 1.5 bytes a pixel against 4.
//   PLAY    the clock is snapped to the recorded frames (frame i's camera exactly, so the band and the live picture
//           are one camera). The engine draws its live half-pixel frame WITHOUT the trees (they are all in the band,
//           and are most of the move's triangles), the room's river is painted over it as before (moving), and one
//           pass lays the band over that at the window's own pixels: a recorded pixel where the band has one, the
//           live picture (water, the bar, the sky above the tree tops) elsewhere, with a feathered top and foot.
//           Past the last recorded frame (the plants have left the window) the picture is the live one alone.
//
// Until the recording is whole the move is today's (live, the trees at detail 4). A scroll that comes while it is
// being made stops it after the frame in hand (the engine back at the move's pixels: one unseen frame) and the move
// plays live; the frames made are kept and the rest are made the next time the photograph is up and still.
//
// THE ROOM'S HOOKS (in _wyoming-room.ts, five lines): mountMove once the river's camera pass is mounted; the frame's
// microtask calls mv.frame(rc) instead of rc.draw(); setMode calls mv.mode(move); the clock asks mv.snap(t) for s;
// play() awaits mv.stop(); and mv.record() is called when the photograph is up.
//
// Switches: ?tilt=fine (today's: no recording) ?tilt=coarse (the old) ?recHz=60 ?recMax=400 (MB kept at most)
// ?recPad=24 (px above the highest green row) ?recFoot=16 (below the lowest) ?recFeather=24 ?recEnd=0.5 (s past which
// nothing is recorded) ?recShow=1 (the band's pixels tinted, to see what is recorded)
import type { RiverCamera } from './_wyoming-room-river-camera';
import type { River } from './_wyoming-room-river';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface MoveDeps {
  device: any; river: River; rc: RiverCamera;
  /** where the canvas goes (over the river camera's canvas) */
  host: HTMLElement;
  engineCanvas: HTMLCanvasElement; camera: any; trees: any; sage: any;
  /** the island's governor and the tier the live move is drawn at */
  gov: any; tier: number;
  /** the room's own: the camera at s; one engine frame (resolved in the frame's task); the GPU's end */
  place: (s: number) => void; drawOnce: () => Promise<void>; gpuDone: () => Promise<void>;
  ease: (t: number) => number; secs: number;
  /** the window, device px */
  width: number; height: number;
  note?: (what: string) => void;
}

const VERT = /* wgsl */ `
@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;
// the band's luma: 0 where the river's pass changed the pixel (water), else 1..255 for the picture's luma
const ENC_Y = /* wgsl */ `
struct U { r0: f32, a: f32, b: f32, c: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var withWater: texture_2d<f32>;
@group(0) @binding(2) var noWater: texture_2d<f32>;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(i32(pos.x), i32(pos.y) + i32(u.r0));
  let r = textureLoad(withWater, q, 0).rgb;
  let c = textureLoad(noWater, q, 0).rgb;
  let d = abs(r - c);
  if (max(d.x, max(d.y, d.z)) > 1.6 / 255.0) { return vec4f(0.0); }
  let y = dot(r, vec3f(0.299, 0.587, 0.114));
  return vec4f((1.0 + 254.0 * y) / 255.0, 0.0, 0.0, 1.0);
}`;
const ENC_C = /* wgsl */ `
struct U { r0: f32, a: f32, b: f32, c: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var withWater: texture_2d<f32>;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(i32(pos.x) * 2, i32(pos.y) * 2 + i32(u.r0));
  let m = vec2i(textureDimensions(withWater)) - vec2i(1);
  let r = (textureLoad(withWater, min(q, m), 0).rgb + textureLoad(withWater, min(q + vec2i(1, 0), m), 0).rgb
    + textureLoad(withWater, min(q + vec2i(0, 1), m), 0).rgb + textureLoad(withWater, min(q + vec2i(1, 1), m), 0).rgb) * 0.25;
  let y = dot(r, vec3f(0.299, 0.587, 0.114));
  return vec4f(0.5 + (r.b - y) * 0.564, 0.5 + (r.r - y) * 0.713, 0.0, 1.0);
}`;
const PLAY = /* wgsl */ `
struct U { size: vec2f, r0: f32, bh: f32, top: f32, foot: f32, gain: f32, tint: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var live: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var luma: texture_2d<f32>;
@group(0) @binding(4) var chroma: texture_2d<f32>;
@fragment fn f(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let l = textureSampleLevel(live, lin, pos.xy / u.size, 0.0).rgb;
  let row = pos.y - u.r0;
  if (u.gain <= 0.0 || row < 0.0 || row >= u.bh) { return vec4f(l, 1.0); }
  let q = vec2i(i32(pos.x), i32(row));
  let yq = textureLoad(luma, q, 0).r;
  if (yq <= 0.0) { return vec4f(l, 1.0); }
  let y = (yq * 255.0 - 1.0) / 254.0;
  let cuv = (vec2f(pos.x, row) * 0.5) / vec2f(textureDimensions(chroma));
  let c = textureSampleLevel(chroma, lin, cuv, 0.0).rg - vec2f(0.5);
  var rgb = vec3f(y + 1.403 * c.y, y - 0.344 * c.x - 0.714 * c.y, y + 1.773 * c.x);
  var w = u.gain;
  if (u.top > 0.0) { w *= smoothstep(0.0, u.top, row); }
  if (u.foot > 0.0) { w *= smoothstep(0.0, u.foot, u.bh - row); }
  if (u.tint > 0.5) { rgb = mix(rgb, vec3f(1.0, 0.0, 1.0), 0.35); }
  return vec4f(mix(l, clamp(rgb, vec3f(0.0), vec3f(1.0)), w), 1.0);
}`;

interface Frame { s: number; r0: number; bh: number; top: number; luma: any; chroma: any; bytes: number }

export function mountMove(d: MoveDeps) {
  const q = new URLSearchParams(location.search);
  const num = (k: string, v: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : v);
  const HZ = num('recHz', 60), MAX_MB = num('recMax', 400), PAD = num('recPad', 24), FOOT = num('recFoot', 16), FEATHER = num('recFeather', 24);
  const S_END = num('recEnd', 0.5), TINT = num('recShow', 0);
  const dev = d.device, TU = (globalThis as any).GPUTextureUsage, BU = (globalThis as any).GPUBufferUsage;
  const Wd = d.width, Hd = d.height;
  const format: string = d.river.format;
  const sOf = (i: number): number => d.ease(Math.min(1, Math.max(0, i / HZ / d.secs)));

  const canvas = document.createElement('canvas');
  canvas.width = Wd; canvas.height = Hd;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;visibility:hidden';
  d.host.appendChild(canvas);
  let gctx: any = null;

  const vert = dev.createShaderModule({ code: VERT });
  const pipe = (frag: string, fmt: string): any => dev.createRenderPipeline({ layout: 'auto', vertex: { module: vert, entryPoint: 'v' }, fragment: { module: dev.createShaderModule({ code: frag }), entryPoint: 'f', targets: [{ format: fmt }] }, primitive: { topology: 'triangle-list' } });
  let encY: any = null, encC: any = null, play: any = null;
  const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  const encBuf = dev.createBuffer({ size: 16, usage: BU.UNIFORM | BU.COPY_DST });
  const playBuf = dev.createBuffer({ size: 32, usage: BU.UNIFORM | BU.COPY_DST });
  const one = (fmt: string): any => dev.createTexture({ size: [1, 1], format: fmt, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
  const noLuma = one('r8unorm'), noChroma = one('rg8unorm');

  const frames: Frame[] = [];
  let whole = false, ready = false, recording: Promise<void> | null = null, abort = false, moving = false;
  let cur = 1e9, bytes = 0;
  const stat = { recordMs: 0, frameMs: [] as number[], stops: 0, played: 0, playMs: 0, n: 0, rows: [] as number[][] };

  // ---- record
  let withWater: any = null, noWater: any = null;
  const thumb = document.createElement('canvas');
  thumb.width = 400; thumb.height = Math.round((400 * Hd) / Wd);
  const t2d = thumb.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  /** the rows (device px) of the picture that hold green: plants and grass (not gravel, water, sky or the range) */
  const greenRows = (src: HTMLCanvasElement): [number, number] | null => {
    t2d.drawImage(src, 0, 0, thumb.width, thumb.height);
    const px = t2d.getImageData(0, 0, thumb.width, thumb.height).data, k = Hd / thumb.height;
    let lo = -1, hi = -1;
    for (let y = 0; y < thumb.height; y++) {
      let n = 0;
      for (let x = 0; x < thumb.width; x++) { const o = (y * thumb.width + x) * 4, r = px[o], g = px[o + 1], b = px[o + 2]; if (g > b * 1.15 && g > r * 0.9 && g > 24) n++; }
      if (n >= 3) { if (lo < 0) lo = y; hi = y; }
    }
    return lo < 0 ? null : [Math.floor(lo * k), Math.ceil((hi + 1) * k)];
  };
  const slot = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const setTier = async (tier: number): Promise<void> => {
    if (d.gov.tier === tier) return;
    d.gov.set(tier, d.gov.lock, 'the room');
    await d.drawOnce(); await d.gpuDone();
  };
  const settle = async (): Promise<void> => {
    if (!d.trees) return;
    let t = performance.now();
    for (let i = 0; i < 200; i++) {
      d.trees.update(0, 0, d.camera, d.engineCanvas.height);
      if (d.trees.stats().pending === 0 && i > 0) break;
      if (performance.now() - t > 6) { await slot(); t = performance.now(); }
    }
  };
  const recordOne = async (i: number): Promise<boolean> => {
    const s = sOf(i);
    d.place(s);
    await settle();
    // (drawOnce gives up after half a second: a frame that came later is asked for again, so what follows is in the frame's own task)
    for (let k = 0, n0 = d.rc.stat.frames; k < 4; k++) { await d.drawOnce(); if (d.rc.stat.frames !== n0) break; }
    for (let k = 0; k < 2 && d.sage?.stats?.().pending > 0; k++) await d.drawOnce();
    // (the frame's own task: the engine's canvas holds the scene without water, the river camera's the scene and river)
    const rcCanvas = d.rc.canvas as HTMLCanvasElement;
    if (d.engineCanvas.width !== Wd || d.engineCanvas.height !== Hd || rcCanvas.width !== Wd) return false;
    const rows = greenRows(rcCanvas);
    stat.rows.push(rows ? [i, +s.toFixed(4), rows[0], rows[1]] : [i, +s.toFixed(4)]);
    if (!rows) { frames.push({ s, r0: 0, bh: 0, top: 0, luma: null, chroma: null, bytes: 0 }); return true; }
    const r0 = Math.max(0, (rows[0] - PAD - FEATHER) & ~1), r1 = Math.min(Hd, rows[1] + FOOT + FEATHER), bh = (r1 - r0 + 1) & ~1;
    const need = Wd * bh * 1.5;
    if ((bytes + need) / 1e6 > MAX_MB) return false;
    dev.queue.copyExternalImageToTexture({ source: d.engineCanvas }, { texture: noWater }, [Wd, Hd]);
    dev.queue.copyExternalImageToTexture({ source: rcCanvas }, { texture: withWater }, [Wd, Hd]);
    const luma = dev.createTexture({ size: [Wd, bh], format: 'r8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
    const chroma = dev.createTexture({ size: [Wd / 2, bh / 2], format: 'rg8unorm', usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
    encY ??= pipe(ENC_Y, 'r8unorm'); encC ??= pipe(ENC_C, 'rg8unorm');
    dev.queue.writeBuffer(encBuf, 0, new Float32Array([r0, 0, 0, 0]));
    const enc = dev.createCommandEncoder();
    {
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: luma.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      pass.setPipeline(encY);
      pass.setBindGroup(0, dev.createBindGroup({ layout: encY.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: encBuf } }, { binding: 1, resource: withWater.createView() }, { binding: 2, resource: noWater.createView() }] }));
      pass.draw(3); pass.end();
    }
    {
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: chroma.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0.5, 0.5, 0, 0] }] });
      pass.setPipeline(encC);
      pass.setBindGroup(0, dev.createBindGroup({ layout: encC.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: encBuf } }, { binding: 1, resource: withWater.createView() }] }));
      pass.draw(3); pass.end();
    }
    dev.queue.submit([enc.finish()]);
    bytes += need;
    frames.push({ s, r0, bh, top: r0 > 0 ? FEATHER : 0, luma, chroma, bytes: need });
    await d.gpuDone();
    return true;
  };
  const run = async (): Promise<void> => {
    const a0 = performance.now();
    d.note?.(`recording: from frame ${frames.length}`);
    const tex = (): any => dev.createTexture({ size: [Wd, Hd], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST | TU.RENDER_ATTACHMENT });
    withWater = tex(); noWater = tex();
    if (d.trees?.object) d.trees.object.visible = true;
    await setTier(0);
    let empty = 0;
    for (const f of frames.slice(-3)) empty = f.bh ? 0 : empty + 1;
    while (!abort && !whole) {
      const i = frames.length, a = performance.now();
      if (sOf(i) > S_END || empty >= 3) { whole = true; break; }
      if (!(await recordOne(i))) { whole = frames.length > 0 && d.engineCanvas.width === Wd; if (!whole) abort = true; break; }
      empty = frames[frames.length - 1].bh ? 0 : empty + 1;
      stat.frameMs.push(Math.round(performance.now() - a));
      // one frame an idle slice: the page's own work (and a scroll's first event) come between
      await new Promise<void>((r) => { const ric = (window as any).requestIdleCallback; if (ric) ric(() => r(), { timeout: 60 }); else setTimeout(r, 0); });
    }
    withWater.destroy(); noWater.destroy(); withWater = noWater = null;
    if (whole) while (frames.length && !frames[frames.length - 1].bh) frames.pop();
    stat.n = frames.length;
    stat.recordMs += performance.now() - a0;
    await setTier(d.tier);
    if (whole && frames.length) { ready = true; cur = 0; show(); }
    d.place(0);
    await d.drawOnce(); await d.gpuDone();
    d.note?.(whole ? `recorded: ${frames.length} frames, ${(bytes / 1e6).toFixed(0)} MB, ${Math.round(stat.recordMs)} ms` : `recording stopped at frame ${frames.length}`);
    recording = null; abort = false;
  };

  // ---- play
  let liveT: any = null, liveW = 0, liveH = 0;
  const show = (): void => { canvas.style.visibility = ready && moving ? 'visible' : 'hidden'; };
  const hideTrees = (): void => { if (d.trees?.object) d.trees.object.visible = !(ready && moving && !recording && cur < frames.length); };
  const compose = (): void => {
    if (!gctx) { gctx = (canvas as any).getContext('webgpu'); gctx.configure({ device: dev, format, alphaMode: 'opaque' }); }
    play ??= pipe(PLAY, format);
    const n = frames.length, f = cur >= 0 && cur < n ? frames[cur] : null, on = !!f && f.bh > 0;
    const gain = on ? Math.min(1, (n - cur) / 6) : 0;
    dev.queue.writeBuffer(playBuf, 0, new Float32Array([Wd, Hd, on ? f.r0 : 0, on ? f.bh : 0, on ? f.top : 0, on ? FEATHER : 0, gain, TINT]));
    const bind = dev.createBindGroup({ layout: play.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: playBuf } }, { binding: 1, resource: liveT.createView() }, { binding: 2, resource: lin },
      { binding: 3, resource: (on ? f.luma : noLuma).createView() }, { binding: 4, resource: (on ? f.chroma : noChroma).createView() },
    ] });
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: gctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
    pass.setPipeline(play); pass.setBindGroup(0, bind); pass.draw(3); pass.end();
    dev.queue.submit([enc.finish()]);
  };
  let phase = 0, lastSnap = -1e9;

  return {
    canvas, stat, frames,
    get ready() { return ready; }, get busy() { return !!recording; }, get index() { return cur; },
    /** the frame's microtask (in place of rc.draw()): the river over the engine's picture, and the band over both */
    frame: (rc: RiverCamera): void => {
      if (!ready || !moving || recording) { rc.draw(); return; }
      const a = performance.now();
      const w = d.engineCanvas.width, h = d.engineCanvas.height;
      if (!liveT || w !== liveW || h !== liveH) {
        liveT?.destroy(); liveW = w; liveH = h;
        liveT = dev.createTexture({ size: [w, h], format, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
      }
      rc.draw(liveT.createView());
      compose();
      stat.played++; stat.playMs += performance.now() - a;
    },
    /** the room's setMode: the move's canvases on or off (and the trees back for the strips) */
    mode: (move: boolean): void => { moving = move; cur = 1e9; show(); hideTrees(); if (!move) { liveT?.destroy(); liveT = null; } },
    /** the clock: t seconds into the move (before 0: its lead). The recorded frame for it and that frame's s; null
     *  while there is no recording (the room's own ease then) */
    snap: (t: number): number | null => {
      if (!ready) return null;
      const now = performance.now(), x = t * HZ;
      if (now - lastSnap > 120) phase = x - Math.round(x); // a new play: the display's frames sit mid-way between the snaps
      lastSnap = now;
      cur = Math.max(0, Math.round(x - phase));
      hideTrees();
      return sOf(cur);
    },
    /** made in the background while the photograph is up; resolves when it is whole or stopped */
    record: (): Promise<void> => { if (whole || recording) return recording ?? Promise.resolve(); abort = false; recording = run(); return recording; },
    /** a scroll came: the recording stops after the frame in hand and the engine is the live move's again */
    stop: async (): Promise<void> => { if (!recording) return; abort = true; stat.stops++; await recording; },
    /** checks: recorded frame i shown (the camera placed at its s) */
    at: async (i: number): Promise<number> => { cur = i; hideTrees(); const s = sOf(i); d.place(s); await d.drawOnce(); await d.gpuDone(); return s; },
    info: () => ({ ready, whole, recording: !!recording, frames: frames.length, mb: +(bytes / 1e6).toFixed(1), recordMs: Math.round(stat.recordMs), hz: HZ, lastS: frames.length ? frames[frames.length - 1].s : 0, band: frames.map((f) => [f.r0, f.bh]) }),
  };
}
export type Move = ReturnType<typeof mountMove>;
