// The audit's in-page instrument (islands-engine-r6; method atop docs/photography-run/islands/core-log.md).
// SPY is plain browser JavaScript for CDP Page.addScriptToEvaluateOnNewDocument: it runs before the page's own
// scripts and installs window.__spy. Usage (with cdp.mjs, Chrome launched with --enable-webgpu-developer-features
// so the timestamps are not quantised to 100 us):
//   await page.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY });  // then navigate
//   __spy.start(); ... __spy.stop(); const { frames, long, info } = await __spy.take();
//
// What it measures
// - Frames. Every requestAnimationFrame callback is wrapped; callbacks with the same rAF timestamp are one frame.
//   A frame record: id, kind ('raf' | 'bench' | 'gap'), ts, t0, script (ms in the frame's callbacks; for a bench
//   frame the wall time from its boundary to the next), cbs, heapMB, draws, tris (renderer.info.render, the last value
//   seen), tier (the governor's), the WebGPU work issued since the frame opened (wb/wbB writeBuffer calls/bytes, wt/wtB
//   writeTexture, ext/extB copyExternalImageToTexture, buf/bufB and tex/texB created, rpipe/cpipe pipelines made
//   synchronously, rpipeA/cpipeA asynchronously, pipeDone async ones resolved in the frame and pipeMax the longest
//   call-to-resolve ms among them, shader modules, bind groups, rpass/cpass passes begun, submit; wbV/wbI/wbU/wbS/wbO
//   the writeBuffer bytes by the written buffer's kind), and gpu.
//   gpu: { span, busy, sum, n, bad, list: [[signature, ms, passes, own], ...] } from WebGPU timestamp queries the spy
//   adds to every pass that has none. A signature is the encoder's label (three: renderContext_<id>, computeGroup_<id>)
//   and the first colour attachment's texture (label, format, size, msaa, '> canvas' when it resolves to the canvas),
//   or 'depth' and the depth texture for a depth-only pass. Passes overlap on Apple's tiled GPUs (a pass's vertex stage
//   starts while the one before is still shading), so a pass's begin-to-end (ms) can hold most of the frame; own is its
//   exclusive part (after every earlier-starting pass had ended), and busy, the sum of own, the union of the intervals.
//   span is the earliest begin to the latest end, sum the plain sum of ms (over-counts the overlap). A pass hidden
//   entirely under a longer one owns 0. gpu is null when the device has no timestamp-query or the readback ring was
//   full (drop: 1); a frame with no passes gets an empty gpu. start({ raw: true }) also keeps gpu.raw, each pass's
//   [signature, begin, end] in ms from the frame's first begin.
//   window.__islandBenchFrame(k) is installed: the engine's bench calls it at the start of each bench frame, which
//   closes the current frame and opens a 'bench' one; __islandBenchFrame('end') (or null) after the last frame's GPU
//   wait closes the last one. Without the 'end' call the last bench frame closes at the next animation frame, ending
//   at its own onSubmittedWorkDone (the bench's gpuDone) and marked open: 1. A bench frame's cbs and cbms are the
//   animation-frame callbacks that ran inside it; its draws and tris are read at each submit.
// - Memory: bytes alive by kind, counted at the allocations (createTexture, createBuffer) less destroy() and garbage
//   collection. Buffers by usage (uniform, index, storage, vertex, other, in that precedence). Textures: three gives
//   nearly every texture RENDER_ATTACHMENT usage, so a target is a texture that has been a pass attachment at mip 0 in
//   two or more frames, sampled otherwise (memory().raUsage keeps the flag's bytes). Canvas (swap chain) textures are
//   not allocations and are not counted.
// - Long frames: long-animation-frame entries over 50 ms (buffered, so the load's are kept) and longtask entries.
//
// API: start(opts?) clears the frames and records from the next frame; stop() stops (the open frame is closed and
// kept); take() resolves, once every pending GPU readback has landed or 2 s passed, to { frames, long, info } and
// clears frames and long (long is not cleared by start: take() before start() to keep the load's apart); memory();
// textures() (largest first, with the frames each was rendered into); writes(n) (the buffers written since start(),
// most bytes first); info() (timestamps, adapter, bad/dropped/overflow, the spy's own caught errors, cumulative
// counts); passes(frames?) (per signature: frames seen, median and p95 of ms and of own); boundary(kind).
//
// Its own cost per call is a counter or two; it never throws into the page (each wrapper's own work is in try/catch,
// the original method is always called with the page's arguments, except that a pass descriptor without
// timestampWrites is copied with the spy's added). Its own GPU objects (a 4096-query set, a resolve buffer and a ring
// of eight readback buffers, 288 KB) are made with the unwrapped methods and are not counted.

function spyMain() {
  'use strict';
  if (window.__spy) return;
  const now = performance.now.bind(performance);
  const r3 = (x) => Math.round(x * 1000) / 1000;

  // ---- internal errors: counted, never thrown
  let errors = 0;
  const errorMsgs = [];
  const err = (e) => { errors++; if (errorMsgs.length < 8) errorMsgs.push(String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')); };

  // ---- cumulative counters (one increment per call); a frame's values are the differences at its close
  const K = ['wb', 'wbB', 'wt', 'wtB', 'ext', 'extB', 'buf', 'bufB', 'tex', 'texB', 'rpipe', 'rpipeA', 'cpipe', 'cpipeA',
    'pipeDone', 'shader', 'bind', 'rpass', 'cpass', 'submit', 'wbV', 'wbI', 'wbU', 'wbS', 'wbO'];
  const WB = 0, WBB = 1, WT = 2, WTB = 3, EXT = 4, EXTB = 5, BUF = 6, BUFB = 7, TEX = 8, TEXB = 9, RPIPE = 10, RPIPEA = 11,
    CPIPE = 12, CPIPEA = 13, PDONE = 14, SHADER = 15, BIND = 16, RPASS = 17, CPASS = 18, SUBMIT = 19, WBK = 20;
  // writeBuffer bytes by the written buffer's kind: C[WBK + ki], ki the index in BK
  const C = new Float64Array(K.length);
  const S = new Float64Array(K.length);

  // ---- frames
  let recording = false;
  let frames = [];
  let long = [];
  let nextId = 1;
  let since = now();
  // the open frame
  let cur = null;
  let curTs = -1;
  let mode = 'raf';
  let pipeMax = 0;
  let tDone = 0;
  let lastDraws = 0, lastTris = 0;
  let gaveGpu = 0;
  let serial = 0;
  let startSerial = 0;
  let rawOn = false;
  // GPU readbacks
  let pending = 0;
  let bad = 0, dropped = 0, overflow = 0;

  const readRender = () => {
    const h = window.__island && window.__island.handle;
    const r = h && h.ctx && h.ctx.renderer && h.ctx.renderer.info && h.ctx.renderer.info.render;
    if (r) { lastDraws = r.drawCalls; lastTris = r.triangles; }
  };

  const open = (kind, ts) => {
    S.set(C);
    serial++;
    pipeMax = 0;
    lastDraws = 0; lastTris = 0;
    cur = { kind, ts, t0: now(), script: 0, cbs: 0, cbms: 0, rec: recording };
    curTs = ts;
    mode = kind === 'bench' ? 'bench' : 'raf';
  };

  /** Close the open frame (kept if it opened while recording), its GPU timings resolved and read back. */
  const close = (tEnd, openEnd) => {
    const f = cur;
    cur = null;
    if (!f) { endPasses(null); return; }
    let keep = f.rec;
    if (keep && f.kind === 'gap') {
      keep = false;
      for (let i = 0; i < K.length; i++) if (C[i] !== S[i]) { keep = true; break; }
    }
    if (!keep) { endPasses(null); return; }
    const rec = { id: nextId++, kind: f.kind, ts: f.ts, t0: r3(f.t0), script: 0, cbs: f.cbs };
    rec.script = r3(f.kind === 'raf' ? f.script : Math.max(0, tEnd - f.t0));
    if (f.kind === 'bench') { rec.cbms = r3(f.cbms); if (openEnd) rec.open = 1; }
    const pm = performance.memory;
    rec.heapMB = pm ? Math.round((pm.usedJSHeapSize / 1048576) * 10) / 10 : null;
    for (let i = 0; i < K.length; i++) rec[K[i]] = C[i] - S[i];
    rec.pipeMax = r3(pipeMax);
    rec.draws = lastDraws;
    rec.tris = lastTris;
    const h = window.__island && window.__island.handle;
    const g = h && h.ctx && h.ctx.governor;
    rec.tier = g ? g.tier : null;
    rec.gpu = null;
    frames.push(rec);
    endPasses(rec);
  };

  // ---- rAF
  const oRAF = window.requestAnimationFrame;
  const onCbStart = (ts) => {
    try {
      if (mode === 'bench') {
        // the bench's last frame has had its GPU wait answered and no boundary followed: the bench is over
        if (cur && tDone > cur.t0) { close(tDone, true); open('raf', ts); }
        // no GPU wait seen (a WebGL bench) and no boundary for a second: closed here, marked open
        else if (cur && now() - cur.t0 > 1000) { close(now(), true); open('raf', ts); }
        else if (!cur) open('raf', ts);
        return;
      }
      if (ts !== curTs || !cur) { close(0, false); open('raf', ts); }
    } catch (e) { err(e); }
  };
  const onCbEnd = (t) => {
    try {
      const d = now() - t;
      if (cur) {
        cur.cbs++;
        if (cur.kind === 'raf') { cur.script += d; readRender(); } else cur.cbms += d;
      }
    } catch (e) { err(e); }
  };
  if (typeof oRAF === 'function') {
    window.requestAnimationFrame = function requestAnimationFrame(cb) {
      if (typeof cb !== 'function') return oRAF.call(window, cb);
      return oRAF.call(window, function (ts) {
        onCbStart(ts);
        const t = now();
        try { return cb.call(this, ts); } finally { onCbEnd(t); }
      });
    };
  }

  const boundary = (kind) => {
    try {
      const t = now();
      const k = kind === 'end' || kind == null ? 'gap' : String(kind);
      close(t, false);
      open(k, curTs);
    } catch (e) { err(e); }
  };
  window.__islandBenchFrame = (k) => boundary(k === 'end' || k == null ? 'end' : 'bench');

  // ---- WebGPU
  const has = (n) => typeof window[n] === 'function' && window[n].prototype;
  const wrapped = [];
  const O = {};
  /** Replace proto[name] with make(orig); keep orig in O[key]. */
  const wrap = (cls, name, make) => {
    try {
      if (!has(cls)) return;
      const proto = window[cls].prototype;
      const orig = proto[name];
      if (typeof orig !== 'function') return;
      O[cls + '.' + name] = orig;
      Object.defineProperty(proto, name, { value: make(orig), writable: true, configurable: true, enumerable: true });
      wrapped.push(cls + '.' + name);
    } catch (e) { err(e); }
  };

  // formats: [bytes per block, block width, block height]
  const FMT = new Map();
  const T = {
    r8unorm: 1, r8snorm: 1, r8uint: 1, r8sint: 1, stencil8: 1,
    r16uint: 2, r16sint: 2, r16float: 2, r16unorm: 2, r16snorm: 2, rg8unorm: 2, rg8snorm: 2, rg8uint: 2, rg8sint: 2,
    depth16unorm: 2,
    r32uint: 4, r32sint: 4, r32float: 4, rg16uint: 4, rg16sint: 4, rg16float: 4, rg16unorm: 4, rg16snorm: 4,
    rgba8unorm: 4, 'rgba8unorm-srgb': 4, rgba8snorm: 4, rgba8uint: 4, rgba8sint: 4, bgra8unorm: 4, 'bgra8unorm-srgb': 4,
    rgb9e5ufloat: 4, rgb10a2uint: 4, rgb10a2unorm: 4, rg11b10ufloat: 4, depth24plus: 4, 'depth24plus-stencil8': 4,
    depth32float: 4, 'depth32float-stencil8': 5,
    rg32uint: 8, rg32sint: 8, rg32float: 8, rgba16uint: 8, rgba16sint: 8, rgba16float: 8, rgba16unorm: 8, rgba16snorm: 8,
    rgba32uint: 16, rgba32sint: 16, rgba32float: 16,
  };
  let unknownFormats = 0;
  const fmt = (f) => {
    let r = FMT.get(f);
    if (r) return r;
    let m;
    if (T[f] !== undefined) r = [T[f], 1, 1];
    else if ((m = /^astc-(\d+)x(\d+)-/.exec(f))) r = [16, +m[1], +m[2]];
    else if (/^bc[14]-/.test(f)) r = [8, 4, 4];
    else if (/^bc(2|3|5|6h|7)-/.test(f)) r = [16, 4, 4];
    else if (/^etc2-rgb8(a1)?unorm/.test(f) || /^eac-r11/.test(f)) r = [8, 4, 4];
    else if (/^etc2-rgba8/.test(f) || /^eac-rg11/.test(f)) r = [16, 4, 4];
    else if ((m = /^(r|rg|rgba|bgra)(8|16|32)/.exec(f))) r = [(m[1] === 'bgra' ? 4 : m[1].length) * (+m[2] / 8), 1, 1];
    else { r = [4, 1, 1]; unknownFormats++; }
    FMT.set(f, r);
    return r;
  };
  const texBytes = (t) => {
    const [b, bw, bh] = fmt(t.format);
    const W = t.width, H = t.height, D = t.depthOrArrayLayers, d3 = t.dimension === '3d';
    let s = 0;
    for (let m = 0; m < t.mipLevelCount; m++) {
      const w = Math.max(1, W >> m), h = Math.max(1, H >> m), d = d3 ? Math.max(1, D >> m) : D;
      s += Math.ceil(w / bw) * Math.ceil(h / bh) * d * b;
    }
    return s * t.sampleCount;
  };

  // live memory. Buffers by usage (uniform, index, storage, vertex, other, in that order of precedence: three's
  // compute-written instance data is STORAGE|VERTEX and counts as storage). Textures: three gives nearly every texture
  // RENDER_ATTACHMENT usage (for mipmaps and copies), so that flag cannot tell a render target from a photograph;
  // a texture is a target when it has been a pass attachment (colour, resolve or depth) in two or more frames, sampled
  // otherwise (a photograph's mipmap passes, a one-off bake). memory().raUsage is the bytes with the flag, for the record.
  const BK = ['vertex', 'index', 'uniform', 'storage', 'other'];
  const aliveBuf = [0, 0, 0, 0, 0];
  const liveN = { textures: 0, buffers: 0 };
  const liveTex = new Set();
  const written = new Set();
  const recOf = new WeakMap();
  const gone = (r) => {
    if (r.gone) return;
    r.gone = true;
    if (r.ref) { liveTex.delete(r); liveN.textures--; } else { aliveBuf[r.ki] -= r.bytes; liveN.buffers--; }
  };
  const fin = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry((r) => { try { gone(r); } catch (e) { err(e); } }) : null;
  const bufKi = (u) => (u & 0x40 ? 2 : u & 0x10 ? 1 : u & 0x80 ? 3 : u & 0x20 ? 0 : 4);
  // views of a mip level above 0 (three's mipmap passes) do not make their texture a target
  const attach = (v, t) => { const r = t && !mipView.has(v) && recOf.get(t); if (r && r.al !== serial) { r.al = serial; r.af++; } };

  const canvasTex = new WeakSet();
  const viewTex = new WeakMap();
  const mipView = new WeakSet();
  const sigCache = new WeakMap();
  const texSig = (t) => {
    if (!t) return '?';
    let s = sigCache.get(t);
    if (s) return s;
    s = (canvasTex.has(t) ? 'canvas' : t.label || 'unlabelled') + ' ' + t.format + ' ' + t.width + 'x' + t.height
      + (t.depthOrArrayLayers > 1 ? 'x' + t.depthOrArrayLayers : '') + (t.sampleCount > 1 ? ' msaa' + t.sampleCount : '');
    sigCache.set(t, s);
    return s;
  };
  const GT = typeof window.GPUTexture === 'function' ? window.GPUTexture : null;
  const texOfView = (v) => (v && GT && v instanceof GT ? v : viewTex.get(v));

  // devices and their timestamp state
  const MAXQ = 4096;
  const RING = 8;
  const devs = new WeakMap();
  const active = [];
  let adapterInfo = null;
  let anyTimestamps = false;
  let nDevices = 0;
  const encDev = new WeakMap();
  const devState = (dev) => {
    let st = devs.get(dev);
    if (!st) {
      st = { dev, ts: !!(dev.features && dev.features.has('timestamp-query')), qs: null, res: null, ring: [], n: 0, sigs: [], on: false };
      devs.set(dev, st);
      nDevices++;
      if (st.ts) anyTimestamps = true;
    }
    return st;
  };
  const initQuery = (st) => {
    st.qs = st.dev.createQuerySet({ type: 'timestamp', count: MAXQ, label: 'spy-timestamps' });
    st.res = O['GPUDevice.createBuffer'].call(st.dev, { size: MAXQ * 8, usage: 0x200 | 0x4, label: 'spy-resolve' });
  };
  /** A pass is about to begin on encoder enc: reserve two query indices and return the descriptor carrying them. */
  const addTimestamps = (enc, desc, sig) => {
    const st = encDev.get(enc);
    if (!st || !st.ts || (desc && desc.timestampWrites)) return desc;
    if (st.n + 2 > MAXQ) { overflow++; return desc; }
    if (!st.qs) initQuery(st);
    const i = st.n;
    st.sigs[i >> 1] = sig();
    const d = Object.assign({}, desc);
    d.timestampWrites = { querySet: st.qs, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 };
    st.n = i + 2;
    if (!st.on) { st.on = true; active.push(st); }
    return d;
  };

  /** At a frame's close: resolve each device's queries into a ring buffer and read them back into rec.gpu. */
  const endPasses = (rec) => {
    for (let a = 0; a < active.length; a++) {
      const st = active[a];
      const n = st.n;
      st.n = 0;
      st.on = false;
      if (!rec || n === 0) continue;
      try { readback(st, n, rec); } catch (e) { err(e); }
    }
    active.length = 0;
    if (rec && rec.gpu === null && anyTimestamps && !rec.drop && rec.rpass + rec.cpass === 0) rec.gpu = { span: 0, busy: 0, sum: 0, n: 0, bad: 0, list: [] };
  };
  const readback = (st, n, rec) => {
    let slot = null;
    for (let k = 0; k < RING; k++) {
      if (!st.ring[k]) st.ring[k] = { buf: O['GPUDevice.createBuffer'].call(st.dev, { size: MAXQ * 8, usage: 0x1 | 0x8, label: 'spy-read' }), busy: false };
      if (!st.ring[k].busy) { slot = st.ring[k]; break; }
    }
    if (!slot) { dropped++; rec.drop = 1; return; }
    slot.busy = true;
    const sigs = st.sigs.slice(0, n >> 1);
    const raw = rawOn ? [] : null;
    const enc = O['GPUDevice.createCommandEncoder'].call(st.dev, { label: 'spy-resolve' });
    enc.resolveQuerySet(st.qs, 0, n, st.res, 0);
    enc.copyBufferToBuffer(st.res, 0, slot.buf, 0, n * 8);
    O['GPUQueue.submit'].call(st.dev.queue, [enc.finish()]);
    pending++;
    gaveGpu++;
    slot.buf.mapAsync(1, 0, n * 8).then(() => {
      try {
        const a = new BigUint64Array(slot.buf.getMappedRange(0, n * 8));
        // passes overlap on a tiled GPU (a pass's vertex stage starts while the last one's fragments run), so beside
        // each pass's own begin-to-end (ms) its exclusive time (own: the part of it after every earlier-starting pass
        // had ended) is kept; busy, the sum of own, is the union of the intervals: the GPU's busy time for the frame
        const iv = [];
        let nb = 0;
        for (let p = 0; p < n >> 1; p++) {
          const b = a[2 * p], e = a[2 * p + 1];
          if (b === 0n || e <= b) { nb++; continue; }
          iv.push([b, e, p]);
        }
        slot.buf.unmap();
        bad += nb;
        iv.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[2] - y[2]));
        const lo = iv.length ? iv[0][0] : 0n;
        let hi = 0n, cover = 0n, sum = 0, busy = 0;
        const by = new Map();
        for (const [b, e, p] of iv) {
          const ms = Number(e - b) / 1e6;
          const from = b > cover ? b : cover;
          const own = e > from ? Number(e - from) / 1e6 : 0;
          if (e > cover) cover = e;
          if (e > hi) hi = e;
          sum += ms;
          busy += own;
          const s = sigs[p];
          const x = by.get(s);
          if (x) { x[1] += ms; x[2]++; x[3] += own; } else by.set(s, [s, ms, 1, own]);
          if (raw) raw.push([s, r3(Number(b - lo) / 1e6), r3(Number(e - lo) / 1e6)]);
        }
        let list = Array.from(by.values()).sort((x, y) => y[3] - x[3] || y[1] - x[1]);
        if (list.length > 40) {
          const rest = list.slice(39);
          list = list.slice(0, 39);
          list.push(['other', rest.reduce((t, x) => t + x[1], 0), rest.reduce((t, x) => t + x[2], 0), rest.reduce((t, x) => t + x[3], 0)]);
        }
        for (const x of list) { x[1] = r3(x[1]); x[3] = r3(x[3]); }
        const g = { span: r3(iv.length ? Number(hi - lo) / 1e6 : 0), busy: r3(busy), sum: r3(sum), n: iv.length, bad: nb, list };
        if (raw) g.raw = raw;
        if (rec.gpu) {
          // a second device in the same frame: add its passes
          const G = rec.gpu;
          G.sum = r3(G.sum + g.sum); G.busy = r3(G.busy + g.busy); G.span = Math.max(G.span, g.span);
          G.n += g.n; G.bad += g.bad; G.list = G.list.concat(g.list);
        } else rec.gpu = g;
      } catch (e) { err(e); try { slot.buf.unmap(); } catch {} }
    }, (e) => err(e)).finally(() => { slot.busy = false; pending--; });
  };

  // the adapter: timestamp-query asked for whenever it is there
  wrap('GPUAdapter', 'requestDevice', (orig) => function requestDevice(desc) {
    let d = desc;
    try {
      const i = this.info;
      if (i && !adapterInfo) adapterInfo = { vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description };
      if (this.features && this.features.has('timestamp-query')) {
        const rf = d && d.requiredFeatures ? Array.from(d.requiredFeatures) : [];
        if (!rf.includes('timestamp-query')) {
          rf.push('timestamp-query');
          d = Object.assign({}, d);
          d.requiredFeatures = rf;
        }
      }
    } catch (e) { err(e); d = desc; }
    const p = orig.call(this, d);
    try {
      return p.then((dev) => { try { devState(dev); } catch (e) { err(e); } return dev; });
    } catch (e) { err(e); return p; }
  });

  // creations
  wrap('GPUDevice', 'createBuffer', (orig) => function createBuffer() {
    const b = orig.apply(this, arguments);
    try {
      const bytes = b.size;
      C[BUF]++; C[BUFB] += bytes;
      const r = { ki: bufKi(b.usage), bytes, gone: false, ref: null, label: b.label, w: 0, wn: 0, ws: -1 };
      aliveBuf[r.ki] += bytes; liveN.buffers++;
      recOf.set(b, r);
      if (fin) fin.register(b, r);
    } catch (e) { err(e); }
    return b;
  });
  wrap('GPUDevice', 'createTexture', (orig) => function createTexture() {
    const t = orig.apply(this, arguments);
    try {
      const bytes = texBytes(t);
      C[TEX]++; C[TEXB] += bytes;
      const r = { bytes, gone: false, ref: new WeakRef(t), ra: (t.usage & 0x10) !== 0, af: 0, al: -1 };
      liveN.textures++;
      liveTex.add(r);
      recOf.set(t, r);
      if (fin) fin.register(t, r);
    } catch (e) { err(e); }
    return t;
  });
  wrap('GPUBuffer', 'destroy', (orig) => function destroy() {
    try { const r = recOf.get(this); if (r) gone(r); } catch (e) { err(e); }
    return orig.apply(this, arguments);
  });
  wrap('GPUTexture', 'destroy', (orig) => function destroy() {
    try { const r = recOf.get(this); if (r) gone(r); } catch (e) { err(e); }
    return orig.apply(this, arguments);
  });
  wrap('GPUTexture', 'createView', (orig) => function createView() {
    const v = orig.apply(this, arguments);
    try {
      viewTex.set(v, this);
      const d = arguments[0];
      if (d && d.baseMipLevel > 0) mipView.add(v);
    } catch (e) { err(e); }
    return v;
  });
  wrap('GPUCanvasContext', 'getCurrentTexture', (orig) => function getCurrentTexture() {
    const t = orig.apply(this, arguments);
    try { canvasTex.add(t); } catch (e) { err(e); }
    return t;
  });
  const count = (i) => (orig) => function () { C[i]++; return orig.apply(this, arguments); };
  wrap('GPUDevice', 'createShaderModule', count(SHADER));
  wrap('GPUDevice', 'createBindGroup', count(BIND));
  wrap('GPUDevice', 'createRenderPipeline', count(RPIPE));
  wrap('GPUDevice', 'createComputePipeline', count(CPIPE));
  const countAsync = (i) => (orig) => function () {
    C[i]++;
    const t = now();
    const p = orig.apply(this, arguments);
    try {
      return p.then((x) => { try { C[PDONE]++; const d = now() - t; if (d > pipeMax) pipeMax = d; } catch {} return x; });
    } catch (e) { err(e); return p; }
  };
  wrap('GPUDevice', 'createRenderPipelineAsync', countAsync(RPIPEA));
  wrap('GPUDevice', 'createComputePipelineAsync', countAsync(CPIPEA));
  wrap('GPUDevice', 'createCommandEncoder', (orig) => function createCommandEncoder() {
    const e = orig.apply(this, arguments);
    try { encDev.set(e, devs.get(this) || devState(this)); } catch (x) { err(x); }
    return e;
  });

  // uploads
  wrap('GPUQueue', 'writeBuffer', (orig) => function writeBuffer(buffer, offset, data, dataOffset, size) {
    try {
      C[WB]++;
      const e = data && data.BYTES_PER_ELEMENT ? data.BYTES_PER_ELEMENT : 1;
      const n = size !== undefined ? size * e : (data ? data.byteLength : 0) - (dataOffset || 0) * e;
      C[WBB] += n;
      const r = recOf.get(buffer);
      if (r) {
        C[WBK + r.ki] += n;
        if (r.ws !== startSerial) { r.ws = startSerial; r.w = 0; r.wn = 0; written.add(r); }
        r.w += n; r.wn++;
      } else C[WBK + 4] += n;
    } catch (x) { err(x); }
    return orig.apply(this, arguments);
  });
  wrap('GPUQueue', 'writeTexture', (orig) => function writeTexture(dst, data, layout, size) {
    try {
      C[WT]++;
      const [b, bw, bh] = fmt(dst.texture.format);
      const w = size.width !== undefined ? size.width : size[0];
      const h = (size.height !== undefined ? size.height : size[1]) || 1;
      const d = (size.depthOrArrayLayers !== undefined ? size.depthOrArrayLayers : size[2]) || 1;
      C[WTB] += Math.ceil(w / bw) * Math.ceil(h / bh) * d * b;
    } catch (x) { err(x); }
    return orig.apply(this, arguments);
  });
  wrap('GPUQueue', 'copyExternalImageToTexture', (orig) => function copyExternalImageToTexture(src, dst, size) {
    try {
      C[EXT]++;
      const w = size.width !== undefined ? size.width : size[0];
      const h = (size.height !== undefined ? size.height : size[1]) || 1;
      const d = (size.depthOrArrayLayers !== undefined ? size.depthOrArrayLayers : size[2]) || 1;
      C[EXTB] += w * h * d * 4;
    } catch (x) { err(x); }
    return orig.apply(this, arguments);
  });
  wrap('GPUQueue', 'submit', (orig) => function submit() {
    C[SUBMIT]++;
    if (mode === 'bench') { try { readRender(); } catch (x) { err(x); } }
    return orig.apply(this, arguments);
  });
  wrap('GPUQueue', 'onSubmittedWorkDone', (orig) => function onSubmittedWorkDone() {
    const p = orig.apply(this, arguments);
    try { return p.then((x) => { tDone = now(); return x; }); } catch (e) { err(e); return p; }
  });

  // passes
  wrap('GPUCommandEncoder', 'beginRenderPass', (orig) => function beginRenderPass(desc) {
    let d = desc;
    try {
      C[RPASS]++;
      const enc = this;
      let a = null, at = null, rt = null, dt = null;
      if (desc) {
        const ca = desc.colorAttachments;
        if (ca) for (let k = 0; k < ca.length; k++) {
          const c = ca[k];
          if (!c) continue;
          const t = texOfView(c.view);
          attach(c.view, t);
          if (c.resolveTarget) attach(c.resolveTarget, texOfView(c.resolveTarget));
          if (!a) { a = c; at = t; rt = c.resolveTarget ? texOfView(c.resolveTarget) : null; }
        }
        if (desc.depthStencilAttachment) { dt = texOfView(desc.depthStencilAttachment.view); attach(desc.depthStencilAttachment.view, dt); }
      }
      d = addTimestamps(enc, desc, () => {
        let s;
        if (a) {
          s = texSig(at);
          if (rt) s += ' > ' + (canvasTex.has(rt) ? 'canvas' : rt.label || 'unlabelled');
        } else if (dt) s = 'depth ' + texSig(dt);
        else s = '?';
        return (enc.label || 'encoder') + ' | ' + s;
      });
    } catch (e) { err(e); d = desc; }
    return orig.call(this, d);
  });
  wrap('GPUCommandEncoder', 'beginComputePass', (orig) => function beginComputePass(desc) {
    let d = desc;
    try {
      C[CPASS]++;
      const enc = this;
      d = addTimestamps(enc, desc, () => 'compute | ' + (enc.label || (desc && desc.label) || 'encoder'));
    } catch (e) { err(e); d = desc; }
    return d === undefined ? orig.call(this) : orig.call(this, d);
  });

  // ---- long frames
  const LMAX = 1000;
  const rd = (x) => Math.round(x * 10) / 10;
  try {
    if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame')) {
      new PerformanceObserver((list) => {
        try {
          for (const e of list.getEntries()) {
            if (e.duration <= 50 || long.length >= LMAX) continue;
            long.push({
              type: 'loaf', startTime: rd(e.startTime), duration: rd(e.duration), blockingDuration: rd(e.blockingDuration),
              renderStart: rd(e.renderStart), styleAndLayoutStart: rd(e.styleAndLayoutStart),
              scripts: (e.scripts || []).map((s) => ({
                invoker: s.invoker, invokerType: s.invokerType, sourceURL: s.sourceURL, sourceFunctionName: s.sourceFunctionName,
                sourceCharPosition: s.sourceCharPosition, duration: rd(s.duration), forcedStyleAndLayoutDuration: rd(s.forcedStyleAndLayoutDuration),
              })),
            });
          }
        } catch (x) { err(x); }
      }).observe({ type: 'long-animation-frame', buffered: true });
    }
  } catch (e) { err(e); }
  try {
    if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) {
      new PerformanceObserver((list) => {
        try {
          for (const e of list.getEntries()) {
            if (long.length >= LMAX) continue;
            const a = e.attribution && e.attribution[0];
            long.push({ type: 'longtask', startTime: rd(e.startTime), duration: rd(e.duration), name: e.name, container: a ? a.containerType : null });
          }
        } catch (x) { err(x); }
      }).observe({ type: 'longtask', buffered: true });
    }
  } catch (e) { err(e); }

  // ---- API
  const mb = (b) => Math.round((b / 1048576) * 100) / 100;
  const quant = (xs, q) => xs[Math.min(xs.length - 1, Math.floor(xs.length * q))];
  const info = () => ({
    timestamps: anyTimestamps, adapter: adapterInfo, devices: nDevices, recording, frames: frames.length, long: long.length,
    pending, readbacks: gaveGpu, bad, dropped, overflow, unknownFormats, errors, errorMsgs: errorMsgs.slice(), since: r3(since),
    wrapped: wrapped.length, counts: Object.fromEntries(K.map((k, i) => [k, C[i]])),
  });
  window.__spy = {
    /** Clear the frames and record from the next frame; { raw: true } keeps each frame's pass intervals (gpu.raw). */
    start(opts) {
      frames = [];
      recording = true;
      rawOn = !!(opts && opts.raw);
      since = now();
      startSerial++;
      written.clear();
    },
    stop() {
      recording = false;
      try { if (cur && cur.rec && cur.kind !== 'bench') { close(now(), false); open('gap', curTs); } } catch (e) { err(e); }
    },
    async take() {
      const t = now();
      while (pending > 0 && now() - t < 2000) await new Promise((r) => setTimeout(r, 16));
      const out = { frames, long, info: info() };
      frames = [];
      long = [];
      return out;
    },
    /** MB alive by kind, counted at the allocations. */
    memory() {
      let tg = 0, sp = 0, ra = 0, nt = 0;
      for (const r of liveTex) {
        if (!r.ref.deref()) continue;
        nt++;
        if (r.af >= 2) tg += r.bytes; else sp += r.bytes;
        if (r.ra) ra += r.bytes;
      }
      const o = { targets: mb(tg), sampled: mb(sp) };
      let total = tg + sp;
      for (let i = 0; i < BK.length; i++) { o[BK[i]] = mb(aliveBuf[i]); total += aliveBuf[i]; }
      o.total = mb(total);
      o.raUsage = mb(ra);
      o.textures = nt;
      o.buffers = liveN.buffers;
      return o;
    },
    /** The live textures, largest first; rendered = frames in which it was a pass attachment. */
    textures() {
      const out = [];
      for (const r of liveTex) {
        const t = r.ref.deref();
        if (!t) continue;
        out.push({ label: t.label, format: t.format, size: t.width + 'x' + t.height + 'x' + t.depthOrArrayLayers, dim: t.dimension,
          mips: t.mipLevelCount, samples: t.sampleCount, usage: t.usage, kind: r.af >= 2 ? 'targets' : 'sampled', rendered: r.af,
          bytes: r.bytes, mb: mb(r.bytes) });
      }
      return out.sort((a, b) => b.bytes - a.bytes);
    },
    /** The buffers written since start(), most bytes first (at most n): label, kind, size, bytes and calls. */
    writes(n = 20) {
      return Array.from(written, (r) => ({ label: r.label, kind: BK[r.ki], size: r.bytes, bytes: r.w, calls: r.wn, alive: !r.gone }))
        .sort((a, b) => b.bytes - a.bytes).slice(0, n);
    },
    info,
    /** Per pass signature over the frames (default: those held): frames seen, median and p95 of ms and of own. */
    passes(fs) {
      const by = new Map();
      for (const f of fs || frames) {
        if (!f.gpu) continue;
        for (const [s, ms, , own] of f.gpu.list) { const x = by.get(s); if (x) { x[0].push(ms); x[1].push(own); } else by.set(s, [[ms], [own]]); }
      }
      return Array.from(by, ([sig, [xs, os]]) => {
        xs.sort((a, b) => a - b);
        os.sort((a, b) => a - b);
        return { sig, frames: xs.length, median: r3(quant(xs, 0.5)), p95: r3(quant(xs, 0.95)), own: r3(quant(os, 0.5)), ownP95: r3(quant(os, 0.95)) };
      }).sort((a, b) => b.own - a.own || b.median - a.median);
    },
    boundary,
  };
}

export const SPY = `(${spyMain.toString()})();`;
