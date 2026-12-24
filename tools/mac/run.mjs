// Draws and times worlds on a machine with a graphics card. It runs on GitHub's Macs (.github/workflows/draw.yml), and works on any other computer.
//   node tools/mac/run.mjs REQUEST.json --web photocopy/web --worlds DIR --out DIR [--part 1/2]
// REQUEST is {"worlds": [{"name", "views": ["view=1 up=3", ...], "time": true, "parts": true, "whose": true, "query": "&probe=off"}], "drafts": [{"name", "at": "51.51,-0.13", "profile": true}],
//   "size": "1920x1080", "samples": 24, "browsers": ["chrome", "webkit"]}. Only times are taken in WebKit, the engine of Safari.
// "opens": ["", "&slim=off"] only says whether it opens with these switches and goes on being drawn, and what lay on the card if not.
// Each view becomes OUT/NAME-1.jpg and so on (the words are those of `photocopy still`); times go to OUT/times.json and are printed.
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const ask = JSON.parse(await readFile(process.argv[2], 'utf8')), web = resolve(arg('web', 'photocopy/web')), all = resolve(arg('worlds', 'worlds')), out = resolve(arg('out', 'drawn')), site = resolve(arg('site', 'site'));
const [part, parts] = arg('part', '1/1').split('/').map(Number), size = ask.size ?? '1920x1080', samples = ask.samples ?? 24, [w, h] = size.split('x').map(Number);
const need = createRequire(`${execSync('npm root -g').toString().trim()}/`);
let pw;
try { pw = need('playwright-core'); } catch { pw = need('playwright'); }
await mkdir(out, { recursive: true });

const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' };
let came = () => {}; // told of each picture the page hands back
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST') {
    const b = [];
    for await (const c of q) b.push(c);
    r.writeHead(204).end();
    const n = /\/still\/(\d+)$/.exec(path);
    if (n) came(Number(n[1]), Buffer.concat(b));
    return;
  }
  const [root, rest] = path.startsWith('/worlds/') ? [all, path.slice(8)] : path.startsWith('/site/') ? [site, path.slice(6) || 'index.html'] : [web, path.slice(1) || 'index.html'], f = resolve(join(root, rest)), s = f.startsWith(root + sep) ? await stat(f).catch(() => null) : null;
  if (!s?.isFile()) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': TYPE[extname(f)] ?? 'application/octet-stream', 'content-length': s.size });
  createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const profile = join(tmpdir(), 'photocopy-draws'), home = `http://127.0.0.1:${server.address().port}`, said = [], sec = (t) => Number(((performance.now() - t) / 1000).toFixed(1));

const T0 = performance.now(), log = (...w) => console.log(`${sec(T0)} s`, ...w);
/** Whatever a page does, nobody waits for it for ever. */
const within = (s, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`no answer in ${s} seconds`)), s * 1000); })]).finally(() => clearTimeout(t)); };

/** Runs in the page before anything else: keeps count of what is put on the card, and of the last things asked of it, for when it is lost. */
function witness() {
  const w = (window.__card = { textures: 0, buffers: 0, most: 0, last: [], lost: null, threw: [] }), D = window.GPUDevice?.prototype;
  if (!D) return;
  const note = (s) => { w.last.push(`${Math.round(performance.now())} ${s}`); if (w.last.length > 14) w.last.shift(); };
  const wide = { 'rgba8unorm': 4, 'bc7': 1, 'bc1': 0.5, 'rgba16float': 8, 'rgba32float': 16, 'r8': 1, 'rg8': 2, 'r16': 2, 'r32': 4, 'rg16': 4, 'rg32': 8, 'depth16': 2, 'astc': 1, 'etc2': 1 };
  const room = (d) => {
    const z = d.size, [x, y, n] = Array.isArray(z) ? [z[0], z[1] ?? 1, z[2] ?? 1] : [z.width, z.height ?? 1, z.depthOrArrayLayers ?? 1];
    return x * y * n * (wide[Object.keys(wide).find((k) => d.format.startsWith(k))] ?? 4) * (d.mipLevelCount > 1 ? 4 / 3 : 1) * (d.sampleCount ?? 1);
  };
  const wrap = (proto, k, say, count) => {
    const f = proto?.[k];
    if (!f) return;
    proto[k] = function (...a) {
      const s = say?.(...a);
      if (s) note(`${k} ${s}`);
      try {
        const got = f.apply(this, a);
        count?.(got, ...a);
        return got;
      } catch (e) { if (w.threw.length < 5) w.threw.push(`${k} ${s ?? ''}: ${e}`); throw e; }
    };
  };
  const kept = (what, n, it) => { w[what] += n; w.most = Math.max(w.most, w.textures + w.buffers); const f = it.destroy; it.destroy = function () { if (f) { w[what] -= n; n = 0; } return f?.call(this); }; };
  wrap(D, 'createTexture', (d) => `${d.label ?? ''} ${JSON.stringify(d.size)} ${d.format} ${d.mipLevelCount ?? 1}`, (t, d) => kept('textures', room(d), t));
  wrap(D, 'createBuffer', (d) => (d.size > 1e6 ? `${d.label ?? ''} ${d.size}` : ''), (b, d) => kept('buffers', d.size, b));
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) wrap(D, k, (d) => d.label ?? '');
  wrap(window.GPUBuffer?.prototype, 'getMappedRange', null);
  wrap(window.GPUQueue?.prototype, 'writeBuffer', null);
  wrap(window.GPUQueue?.prototype, 'writeTexture', null);
  // How long the card itself is at each batch of work it is handed. A system takes the card away from whoever holds it for seconds.
  const long = (w.long = []), passes = (w.passes = { n: 0, ms: 0 }), lots = new Map();
  let batch = 0;
  const read = async (device, lot) => {
    const { set, whose } = lot, size = whose.length * 16;
    if (!size) return;
    const got = device.createBuffer({ size, usage: 0x204 }), to = device.createBuffer({ size, usage: 0x9 }), e = device.createCommandEncoder(); // QUERY_RESOLVE | COPY_SRC, MAP_READ | COPY_DST
    e.resolveQuerySet(set, 0, whose.length * 2, got, 0);
    e.copyBufferToBuffer(got, 0, to, 0, size);
    device.queue.submit([e.finish()]);
    await to.mapAsync(1);
    const t = new BigUint64Array(to.getMappedRange()), of = new Map();
    whose.forEach((o, i) => { const ms = Number(t[i * 2 + 1] - t[i * 2]) / 1e6; if (!(ms >= 0 && ms < 60000)) return; passes.n++; passes.ms += ms; const b = of.get(o.batch) ?? { at: o.at, ms: 0, of: [] }; b.ms += ms; b.of.push([ms, o.name]); of.set(o.batch, b); });
    for (const b of of.values()) long.push({ at: b.at, ms: Number(b.ms.toFixed(1)), passes: b.of.length, of: b.of.sort((x, y) => y[0] - x[0]).slice(0, 4).map(([ms, n]) => `${ms.toFixed(1)} ${n}`) });
    long.sort((x, y) => y.ms - x.ms).splice(14);
    set.destroy(); got.destroy(); to.destroy();
  };
  const E = window.GPUCommandEncoder?.prototype, make = D.createCommandEncoder;
  D.createCommandEncoder = function (...a) { const e = make.apply(this, a); e.__of = this; e.__batch = ++batch; return e; };
  for (const k of ['beginRenderPass', 'beginComputePass']) {
    const f = E[k];
    E[k] = function (d = {}) {
      const device = this.__of;
      if (!device?.features.has('timestamp-query') || d.timestampWrites) return f.call(this, d);
      let lot = lots.get(device);
      if (!lot || lot.whose.length === 512) {
        if (lot) setTimeout(() => void read(device, lot).catch((e) => { w.untimed = String(e); }), 3000);
        lots.set(device, lot = { set: device.createQuerySet({ type: 'timestamp', count: 1024 }), whose: [] });
      }
      const i = lot.whose.length, c = d.colorAttachments?.[0]?.view, z = c?.__of;
      lot.whose.push({ batch: this.__batch, at: Math.round(performance.now()), name: `${this.label || ''} ${d.label ?? ''} ${z ? `${z.width}x${z.height} ${z.format}` : k === 'beginComputePass' ? 'compute' : 'depth'}` });
      return f.call(this, { label: d.label, colorAttachments: d.colorAttachments, depthStencilAttachment: d.depthStencilAttachment, occlusionQuerySet: d.occlusionQuerySet, maxDrawCount: d.maxDrawCount, timestampWrites: { querySet: lot.set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } });
    };
  }
  const T = window.GPUTexture.prototype, look = T.createView;
  T.createView = function (...a) { const v = look.apply(this, a); v.__of = this; return v; };
  window.__cardTimes = async () => { for (const [d, lot] of lots) { lots.delete(d); await read(d, lot).catch((e) => { w.untimed = String(e); }); } return { passes, long, untimed: w.untimed }; };
  const ask = window.GPUAdapter.prototype.requestDevice;
  window.GPUAdapter.prototype.requestDevice = async function (...a) {
    const d = await ask.apply(this, a);
    void d.lost.then((l) => { w.lost = { at: Math.round(performance.now()), why: l.message || l.reason, last: [...w.last], textures: Math.round(w.textures / 1e6), buffers: Math.round(w.buffers / 1e6), most: Math.round(w.most / 1e6) }; });
    return d;
  };
}
const card = (page) => within(20, page.evaluate(() => { const w = window.__card; return w && { textures: Math.round(w.textures / 1e6), buffers: Math.round(w.buffers / 1e6), most: Math.round(w.most / 1e6), lost: w.lost, threw: w.threw }; })).catch(() => null);

/** A page of its own for each world: a browser never gives back all of the memory a world took. */
async function open(url, seen, view, engine = 'chrome') {
  // (one after another they share a profile, in which Chrome keeps the shaders it has made)
  const browser = engine === 'webkit' ? await pw.webkit.launch({ headless: !seen }) : await pw.chromium.launchPersistentContext(profile, { ...view, channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, headless: !seen, args: [...(seen ? [] : ['--headless=new']), '--hide-scrollbars', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.CHROME_FLAGS ?? '').split(' ').filter(Boolean)] });
  const page = await (engine === 'webkit' ? browser.newPage(view) : browser.newPage()), trouble = [];
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => trouble.push(String(e.stack ?? e).slice(0, 500)));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /WebGPU|GPU|shader/i.test(m.text()))) trouble.push(m.text().slice(0, 500)); });
  page.on('crash', () => trouble.push('the page died'));
  await page.addInitScript(witness);
  await page.goto(url, { waitUntil: 'commit' });
  return { browser, page, trouble };
}

async function draw(world) {
  const { name, views } = world, t0 = performance.now(), marks = [], trouble = [], got = views.map(() => null), opened = [];
  // a card that is lent now and then drops a page it finds too slow: what it had drawn by then is good, and the rest is asked for again
  for (let from = 0, tries = 0; from < views.length && tries < 3;) {
    const left = views.slice(from), q = left.map((v) => `&view=${encodeURIComponent(v)}`).join('');
    let end, lost = false;
    const over = new Promise((ok) => { end = ok; }), n0 = from;
    came = (i, b) => {
      if (lost || got[n0 + i]) return;
      got[n0 + i] = b;
      from = n0 + i + 1;
      marks.push(sec(t0));
      log(`${name}: ${views[n0 + i]}`);
      if (from === views.length) end();
    };
    const it = await open(`${home}/?world=/worlds/${name}/&still=${size}x${samples}${world.query ?? ''}${q}`, false, { viewport: { width: w, height: h } });
    it.page.on('console', (m) => { if (/device lost/i.test(m.text())) { lost = true; end(); } });
    it.page.on('crash', () => { lost = true; end(); });
    const late = setTimeout(end, 150000 + left.length * 60000), watch = setInterval(() => void it.page.evaluate(() => !!window.photocopy?.ready).then((y) => { if (y && !it.open) { it.open = true; clearInterval(watch); opened.push(sec(t0)); } }, () => {}), 500);
    await over;
    clearTimeout(late); clearInterval(watch);
    trouble.push(...it.trouble);
    await within(20, it.browser.close()).catch(() => {});
    tries = from > n0 ? 1 : tries + 1;
    if (from < views.length) log(`${name}: ${lost ? 'the card was lost' : 'too slow'}, ${views.length - from} to go`);
  }
  for (const [i, b] of got.entries()) {
    if (b?.[0] === 0xff) await writeFile(join(out, views.length > 1 ? `${name}-${i + 1}.jpg` : `${name}.jpg`), b);
    else trouble.push(`${views[i]}: ${b ? b.toString().slice(0, 300) : 'no picture'}`);
  }
  return { opened, pictures: marks, missing: got.filter((x) => x?.[0] !== 0xff).length || undefined, trouble };
}

/** Runs in the page: how long a frame takes at the first view, and as somebody is taken for a ride. */
async function clock({ parts, tries }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), a = window.photocopy, s = a.show, faults = [], device = a.renderer.backend.device, canvas = a.renderer.domElement;
  const until = async (f, n) => { for (const t = performance.now(); performance.now() - t < n * 1000; await sleep(100)) if (f()) return; throw new Error('not in time'); };
  // what comes in late (shaders, pictures, plants) is no part of a frame: wait until frames are alike
  const settle = async (most) => {
    const from = performance.now();
    for (let calm = 0; calm < 3 && performance.now() - from < most * 1000;) {
      const g = [];
      let was = performance.now();
      while (g.length < 20 && performance.now() - from < most * 1000) { await new Promise((r) => requestAnimationFrame(r)); const t = performance.now(); g.push(t - was); was = t; }
      g.sort((x, y) => x - y);
      calm = g.at(-1) < Math.max(60, g[g.length >> 1] * 2.2) ? calm + 1 : 0;
    }
    return (performance.now() - from) / 1000;
  };
  const settled = await settle(60);
  a.halt();
  const meter = a.meter;
  a.meter = async () => undefined;
  const time = async (n) => {
    let flying = null, t0 = 0, triangles = 0, draws = 0;
    const each = [], own = [];
    for (let k = -10; k < n; k++) {
      if (k === 0) t0 = performance.now();
      const t = performance.now();
      s.update(1 / 60); a.draw();
      if (k >= 0) own.push(performance.now() - t);
      ({ triangles, drawCalls: draws } = a.renderer.info.render);
      const done = device ? device.queue.onSubmittedWorkDone() : Promise.resolve(); // two frames under way at once, as on a screen
      if (flying) await flying;
      flying = done;
      if (k >= 0) each.push(performance.now() - t);
      if (k % 8 === 7) await sleep(0);
    }
    await flying;
    each.sort((x, y) => x - y);
    own.sort((x, y) => x - y);
    return { ms: (performance.now() - t0) / n, mid: each[n >> 1], page: own.reduce((x, y) => x + y, 0) / n, pageMid: own[n >> 1], slow: each[Math.floor(n * 0.95)], triangles, draws, drawn: `${canvas.width}x${canvas.height}` };
  };
  await window.__whose?.('still');
  const still = await time(90);
  await window.__whose?.('');
  // what a frame's time goes to: the same view without one kind of thing after another, and drawn finer and coarser
  const without = {};
  if (parts) {
    const again = [], n = 40;
    again.push((await time(n)).ms);
    for (const k of Object.keys(a)) {
      const g = a[k]?.group ?? (a[k]?.isObject3D ? a[k] : null);
      if (!g?.isObject3D || !g.visible || g === a.scene || a[k] === a.camera) continue;
      g.visible = false;
      try { without[k] = still.ms ? (await time(n)).ms : 0; } catch (e) { faults.push(`${k}: ${e}`); }
      g.visible = true;
    }
    again.push((await time(n)).ms);
    const was = a.ratio;
    for (const r of [0.4, 0.6, 1]) { a.ratio = r; a.resize(); await time(10); const t = await time(n); without[`all, drawn at ${t.drawn}`] = t.ms; }
    a.ratio = was; a.resize(); await time(10);
    without['all, again'] = again;
  }
  // the same again with something changed by hand: [name, what to do, how to undo it], both with the page's world as `a`
  const tried = {}, short = (t) => ({ ms: t.mid, page: t.pageMid, draws: t.draws, triangles: t.triangles });
  if (tries) {
    const plain = async (k) => { tried[k] = short(await time(40)); };
    await plain('as it is');
    for (const [name, to, back] of tries) {
      try { new Function('a', to)(a); await time(6); tried[name] = short(await time(40)); } catch (e) { faults.push(`${name}: ${e}`); }
      try { new Function('a', back)(a); await time(6); } catch (e) { faults.push(`${name}, back: ${e}`); }
    }
    await plain('as it is, again');
  }
  // what one frame asks of the card, and how long a tenth of a second of street life takes when nothing else is done
  const asks = {};
  if (device) {
    const E = GPUCommandEncoder.prototype, Q = GPUQueue.prototype, kept = [], count = (o, f, k, by = () => 1) => { const was = o[f]; if (!was) return; kept.push([o, f, was]); o[f] = function (...x) { asks[k] = (asks[k] ?? 0) + by(...x); return was.apply(this, x); }; };
    count(E, 'beginRenderPass', 'passes'); count(E, 'beginComputePass', 'compute'); count(Q, 'submit', 'submits'); count(Q, 'writeBuffer', 'writes');
    for (const f of ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect']) count(GPURenderPassEncoder.prototype, f, f);
    for (let k = 0; k < 20; k++) { s.update(1 / 60); a.draw(); await device.queue.onSubmittedWorkDone(); }
    for (const [o, f, was] of kept) o[f] = was;
    for (const k in asks) asks[k] /= 20;
  }
  const S = a.street, life = { people: S?.walkers?.list.length, cars: S?.traffic?.cars.length };
  if (S?.reach) { const from = a.clock, t = performance.now(); for (let i = 1; i <= 50; i++) S.reach(from + i / 10); life.tenth = (performance.now() - t) / 50; life.cores = navigator.hardwareConcurrency; const u = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x += Math.sin(i); life.sums = performance.now() - u + (x > 1e9 ? 1 : 0); }
  let ride, seen;
  try {
    a.run();
    let up = false;
    s.mountUp(true).then(() => (up = true), (e) => faults.push(`ride: ${e}`));
    await until(() => up || s.ride?.on, 40);
    await settle(25);
    a.halt(); await window.__whose?.('ride'); ride = await time(150); await window.__whose?.('');
    a.meter = meter; a.run();
    await sleep(3000);
    const gaps = [], raf = () => new Promise((r) => requestAnimationFrame(r));
    let was = await raf();
    for (const end = performance.now() + 10000; performance.now() < end;) { const t = await raf(); gaps.push(t - was); was = t; }
    const sum = gaps.reduce((x, y) => x + y, 0);
    gaps.sort((x, y) => x - y);
    seen = { fps: (1000 * gaps.length) / sum, slow: gaps[Math.floor(gaps.length * 0.95)], worst: gaps.at(-1), ratio: a.ratio, drawn: `${canvas.width}x${canvas.height}` };
  } catch (e) { faults.push(String(e)); }
  return { webgpu: !!device, settled, still, without, tried, asks, life, ride, seen, faults };
}

/** With "whose": true, whose work the page does in a frame, standing and riding: milliseconds a frame by function. */
async function whose(browser, page, engine, on) {
  const got = {};
  if (!on || engine !== 'chrome') return got;
  const cdp = await browser.newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  let now = '';
  await page.exposeFunction('__whose', async (what) => {
    if (now) { const all = { still: 100, ride: 160 }[now], b = busiest((await cdp.send('Profiler.stop')).profile, 1000 / all); got[now] = b; }
    if ((now = what)) await cdp.send('Profiler.start');
  });
  return got;
}

const LAPTOP = { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 }; // a MacBook's window, drawn as finely as one is

async function time(world, engine) {
  const t0 = performance.now(), { browser, page, trouble } = await open(`${home}/?world=/worlds/${world.name}/&join=off${world.query ?? ''}`, true, LAPTOP, engine);
  try {
    while (!(await within(60, page.evaluate(() => !!(window.photocopy?.ready && window.photocopy.show))))) {
      if (sec(t0) > 180) throw new Error('not open after three minutes');
      await new Promise((ok) => setTimeout(ok, 250));
    }
    const opened = sec(t0), busy = await whose(browser, page, engine, world.whose);
    log(`${world.name} in ${engine}: open after ${opened} s`);
    return { opened, busy, ...(await within(420, page.evaluate(clock, { parts: !!world.parts, tries: world.tries }))), trouble };
  } catch (e) {
    return { failed: String(e).slice(0, 300), says: await within(20, page.evaluate(() => document.getElementById('status')?.textContent)).catch(() => null), trouble };
  } finally { await within(20, browser.close()).catch(() => {}); }
}

/** What the Mac itself wrote down when a part of the browser fell over since then: where in its code, and what the system said just before. */
async function fell(since) {
  if (process.platform !== 'darwin') return undefined;
  await new Promise((ok) => setTimeout(ok, 8000)); // the report takes a moment
  const dir = join(homedir(), 'Library/Logs/DiagnosticReports'), reports = [];
  for (const f of await readdir(dir).catch(() => [])) {
    if (!f.endsWith('.ips') || (await stat(join(dir, f))).mtimeMs < since) continue;
    const [, ...rest] = (await readFile(join(dir, f), 'utf8')).split('\n');
    try {
      const r = JSON.parse(rest.join('\n')), t = r.threads?.[r.faultingThread];
      reports.push({ who: r.procName, why: r.exception, end: r.termination, said: r.asi, queue: t?.queue, where: t?.frames.slice(0, 26).map((x) => `${r.usedImages[x.imageIndex]?.name}: ${x.symbol ?? x.imageOffset}`) });
    } catch { reports.push({ who: f }); }
  }
  let system = [];
  try {
    system = execSync(`log show --style compact --last ${Math.ceil((Date.now() - since) / 1000)}s --predicate '(process CONTAINS "WebKit" OR process == "kernel" OR process == "runningboardd") AND (eventMessage CONTAINS[c] "gpu" OR eventMessage CONTAINS[c] "metal" OR eventMessage CONTAINS "memorystatus" OR eventMessage CONTAINS[c] "jetsam")'`, { maxBuffer: 1 << 28, timeout: 60000 }).toString().split('\n')
      .filter((l) => /error|fail|kill|crash|terminat|jetsam|memorystatus|exceed|hang|lost|timeout|limit/i.test(l)).filter((l, i, all) => all.findIndex((m) => m.slice(24).replace(/\d+/g, '') === l.slice(24).replace(/\d+/g, '')) === i).slice(0, 25).map((l) => l.slice(0, 420));
  } catch (e) { system = [String(e).slice(0, 200)]; }
  return { reports, system };
}

/** Only whether it opens and goes on being drawn, for twenty seconds. */
async function opens(world, engine, query) {
  const since = Date.now(), t0 = performance.now(), { browser, page, trouble } = await open(`${home}/?world=/worlds/${world.name}/&join=off${query}`, true, LAPTOP, engine);
  let opened = null;
  try {
    while (sec(t0) < 150) {
      const c = await card(page);
      if (c?.lost) break;
      if (opened === null && await within(60, page.evaluate(() => !!(window.photocopy?.ready && window.photocopy.show)))) opened = sec(t0);
      if (opened !== null && sec(t0) > opened + 20) break;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    const shot = await within(30, page.screenshot({ type: 'jpeg', quality: 80 })).catch(() => null);
    if (shot) await writeFile(join(out, `${world.name}${query.replace(/\W+/g, '-')}-${engine}.jpg`), shot);
    const c = await card(page), work = await within(20, page.evaluate(() => window.__cardTimes?.())).catch(() => null);
    return { opened, card: c, work, failed: c?.lost ? 'the card was lost' : opened === null ? 'it did not open' : undefined, trouble, fell: c?.lost || opened === null ? await fell(since) : undefined };
  } catch (e) { return { opened, failed: String(e).slice(0, 300), trouble }; } finally { await within(20, browser.close()).catch(() => {}); }
}

/** Whose work kept the page busy: seconds by function, the most first. */
function busiest(profile, by = 1) {
  const of = new Map(profile.nodes.map((n) => [n.id, n])), sum = new Map(), up = new Map(), sumAll = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const name = (n) => `${n.callFrame.functionName || '(no name)'}${n.callFrame.url ? `:${n.callFrame.url.split('/').pop().slice(0, 12)}:${n.callFrame.lineNumber + 1}` : ''}`;
  profile.samples.forEach((id, i) => {
    const s = (profile.timeDeltas[i] ?? 0) / 1e6, seen = new Set();
    sum.set(name(of.get(id)), (sum.get(name(of.get(id))) ?? 0) + s);
    for (let k = id; k !== undefined; k = up.get(k)) { const n = name(of.get(k)); if (!seen.has(n)) { seen.add(n); sumAll.set(n, (sumAll.get(n) ?? 0) + s); } }
  });
  const top = (m, n) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => [k, Number((v * by).toFixed(2))]));
  return { own: top(sum, 45), withCalled: top(sumAll, 70) };
}

/** A rough draft as a visitor of the site gets it: the address opened, the place made in the browser, and then somebody stands in it. */
async function visit(place, engine) {
  const t0 = performance.now(), steps = [], { browser, page, trouble } = await open(`${home}/site/?at=${place.at}&name=${encodeURIComponent(place.name)}${place.query ?? ''}`, true, LAPTOP, engine);
  const cdp = place.profile && engine === 'chrome' ? await browser.newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); }
  let profile = null;
  page.on('console', (m) => { if (cdp && /draft made/.test(m.text()) && !steps.length) void cdp.send('Profiler.start').catch(() => {}); });
  page.on('console', (m) => { if (/draft made|ms from/i.test(m.text())) steps.push(m.text().slice(0, 900)); });
  const inside = async () => { for (const f of page.frames()) if (await within(20, f.evaluate(() => !!(window.photocopy?.ready && window.photocopy.show))).catch(() => false)) return f; return null; };
  try {
    let frame = null, opened = null;
    for (;;) {
      frame ??= await inside();
      if (frame && opened === null) opened = sec(t0);
      if (await within(20, page.evaluate(() => document.body.dataset.at === 'there')).catch(() => false)) break;
      if (sec(t0) > 180) throw new Error(`not there after three minutes; the page says: ${(await within(20, page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))).catch(() => '')).slice(0, 400)}`);
      await new Promise((ok) => setTimeout(ok, 200));
    }
    const there = sec(t0);
    const busy = await whose(browser, page, engine, place.whose);
    if (cdp) profile = busiest((await within(60, cdp.send('Profiler.stop'))).profile);
    await page.evaluate(() => { window.photocopyStage.asking = true; }); // the place next door is not begun meanwhile
    log(`${place.name} in ${engine}: open after ${opened} s, there after ${there} s`);
    const shot = await page.screenshot({ type: 'jpeg', quality: 88 }).catch(() => null);
    if (shot) await writeFile(join(out, `${place.name}${(place.query ?? '').replace(/\W+/g, '-')}-${engine}.jpg`), shot);
    return { opened, there, profile, busy, ...(await within(420, frame.evaluate(clock, { parts: !!place.parts, tries: place.tries }))), steps, trouble };
  } catch (e) {
    return { failed: String(e).slice(0, 700), steps, trouble };
  } finally { await within(20, browser.close()).catch(() => {}); }
}

async function tell({ name, query }, what, engine, r) {
  said.push({ name, query, what, engine, ...r });
  console.log(`TOLD ${JSON.stringify(said.at(-1), (_, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v))}`);
  if (r.failed || r.missing) process.exitCode = 1;
  await writeFile(join(out, `times-${part}.json`), JSON.stringify(said, null, 1));
}

const engines = ask.browsers ?? ['chrome'], mine = [...(ask.worlds ?? []), ...(ask.drafts ?? [])].filter((_, i) => i % parts === part - 1);
for (const its of mine) for (const query of its.queries ?? [its.query]) {
  const place = { ...its, query };
  if (place.at) { for (const e of engines) await tell(place, 'visit', e, await visit(place, e)); continue; }
  if (!(await stat(join(all, place.name, 'world.json')).catch(() => null))) { await tell(place, 'build', null, { failed: 'it was not built: see the job of its name' }); continue; }
  if (place.views?.length) { const r = await draw(place); await tell(place, 'draw', 'chrome', r); }
  for (const query of place.opens ?? []) for (const e of engines) await tell({ name: place.name, query }, 'open', e, await opens(place, e, query));
  if (place.time) for (const e of engines) await tell(place, 'time', e, await time(place, e));
}
server.close();
process.exit();
