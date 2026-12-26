// Draws and times worlds on a machine with a graphics card. It runs on GitHub's Macs (.github/workflows/draw.yml), and works on any other computer.
//   node tools/mac/run.mjs REQUEST.json --web photocopy/web --worlds DIR --out DIR [--part 1/2]
// REQUEST is {"worlds": [{"name", "views": ["view=1 up=3", ...], "time": true, "parts": true, "whose": true, "query": "&probe=off"}], "drafts": [{"name", "at": "51.51,-0.13", "profile": true, "stops": true}],
//   "size": "1920x1080", "samples": 24, "browsers": ["chrome", "webkit"]}. Only times are taken in WebKit, the engine of Safari.
// "stops": in every stop of the page while it opens, which of its parts was at work, in any engine (that takes time itself, so not for timing).
// "functions" (a draft): the same by function, and nothing goes unnamed: every longer function of the page is made to say when it is at work (spans.mjs).
// "cold" (a draft): every visit as if it were the first. macOS and Chrome both keep the shaders they have made, and a second visit gains by the first;
// on GitHub's Macs, which nobody uses after us, what they keep is thrown away before each. "brief": only how long it takes until one stands there. "looks": [1, 2]: pictures of the first and second view, from the street; [x, z, yaw, pitch] in their place is a spot of your own ("size": "1920x1080x24"). "hunt": {"view": 1, "spots": [[0.5, 0.3]]}: what covers that spot of the picture (0 to 1 from its left top). "work": the longest batches of work the card had.
// "first": [] what each kind of thing costs the card the first time it is drawn and the second ([] for all, or parts of their names).
// "say": ["a.trimmings.letters.waiting"] with "opens" gives back what these come to twenty seconds after the place showed; `a` is window.photocopy.
// "changes": [0.6, 0.55] with "opens": the place held still, drawn at the first sharpness until it has settled and then at the second: NAME-changes-1.jpg is
// the first frame after, -2 the third, -settled what it comes to; -anew-1 and -2 the same with the memory of the frames before thrown away at the change. (Lit boards, clouds and the brightness go on meanwhile: compare a still wall.)
// "opens": ["", "&slim=off"] only says whether it opens with these switches and goes on being drawn, and what lay on the card if not.
// "stay": true (a world): somebody stays for some four minutes and does what a visitor does, with the browser's own mouse, wheel and keys: stands, looks about on a
// trackpad, drags, walks, rides, flies and comes down. Back come, for each of these, how many frames a second there were, how long 95 of 100 took at most, every
// stop longer than a quarter of a second, how sharp it was drawn and how many new pictures of the world a second there were behind the camera's (pieces.ts), how far one got, whether one was ever under the ground; and a picture every dozen seconds.
// With "whose": true besides, whose work the page does while riding ("rides"), and NAME-riding-profile.json for Chrome's own tools.
// --web may be the packed site itself ("Photocopy/site"): its places are then opened in its own view.html, the page a visitor gets.
// "from": where the world lies below --worlds, if that is not its name: a pack's place, "worlds/n41w088/chicago-river/5dfd9033aed5" with --worlds "Finished places".
// "loaded": true puts a second window beside it that keeps the graphics card busy, as somebody's other work does.
// Each view becomes OUT/NAME-1.jpg and so on (the words are those of `photocopy still`); times go to OUT/times.json and are printed.
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execSync, spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };
const ask = JSON.parse(await readFile(process.argv[2], 'utf8')), web = resolve(arg('web', 'photocopy/web')), all = resolve(arg('worlds', 'worlds')), out = resolve(arg('out', 'drawn')), site = resolve(arg('site', 'site'));
const [part, parts] = arg('part', '1/1').split('/').map(Number), size = ask.size ?? '1920x1080', samples = ask.samples ?? 24, [w, h] = size.split('x').map(Number);
const need = createRequire(`${execSync('npm root -g').toString().trim()}/`);
let pw;
try { pw = need('playwright-core'); } catch { try { pw = need('playwright'); } catch { pw = createRequire(`${process.cwd()}/`)('playwright-core'); } }
await mkdir(out, { recursive: true });

const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' };
const door = (await stat(join(web, 'view.html')).catch(() => null)) ? 'view.html' : '';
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
  // When the page stood still for longer than STOP, for how long, and how much of that went to each thing it asked of the card meanwhile
  const STOP = 250, spent = {}, did = {}, stops = (w.stops = []), bell = new MessageChannel();
  let heard = performance.now();
  bell.port1.onmessage = () => {
    const t = performance.now(), ms = t - heard;
    if (ms > STOP && stops.length < 90) stops.push({ at: Math.round(heard), ms: Math.round(ms), who: window.__stops ? (globalThis.__spans ? __spans.take().map(([k, n, ms]) => [k, n, Math.round(ms)]) : Object.entries(did).map(([k, [n, ms]]) => [k, n, Math.round(ms)])).filter((q) => q[2] > 20).sort((x, y) => y[2] - x[2]).slice(0, globalThis.__spans ? 14 : 6).map((q) => q.join(' ')) : undefined, card: Object.entries(spent).map(([k, [n, ms]]) => [k, n, Math.round(ms)]).filter((q) => q[2] > 9).sort((x, y) => y[2] - x[2]).slice(0, 5).map((q) => q.join(' ')) });
    else if (window.__stops) globalThis.__spans?.take();
    for (const k in spent) delete spent[k];
    for (const k in did) delete did[k];
    heard = t;
    setTimeout(() => bell.port2.postMessage(0), 8);
  };
  bell.port2.postMessage(0);
  // And which part of the page itself was at work: for an engine that has no profiler to ask. The app says when it is there (App.meet), and then what each
  // of its parts does is timed, without what it has others do; parts that come later are found a moment after they do.
  if (window.__stops === true) {
    const met = new WeakSet(), up = [];
    const time = (o, k, name) => {
      let calls = 0, took = 0;
      const f = o[k], timed = function (...a) {
        up.push(0);
        const t = performance.now();
        try {
          const got = f.apply(this, a);
          if (got && typeof got.next === 'function' && !got[Symbol.asyncIterator] && !Object.hasOwn(got, 'next') && !Array.isArray(got)) time(got, 'next', name);
          return got;
        } finally {
          const ms = performance.now() - t, inner = up.pop(), q = (did[name] ??= [0, 0]);
          q[0]++; q[1] += ms - inner; took += ms;
          // (something small that is asked for all the time costs more to time than to do)
          if (++calls === 5000 && took < 50 && o[k] === timed) delete o[k];
          if (up.length) up[up.length - 1] += ms;
        }
      };
      try { Object.defineProperty(o, k, { value: timed, configurable: true, writable: true }); } catch { /* it stays as it is */ }
    };
    const meet = (o, path, deep) => {
      if (!o || typeof o !== 'object' || Array.isArray(o) || ArrayBuffer.isView(o) || o.isObject3D || o.isNode || o.isTexture || o.isMaterial || o.isBufferGeometry || o instanceof Node || o === window) return;
      const p = Object.getPrototypeOf(o);
      if (!p || p === Object.prototype || p === Map.prototype || p === Set.prototype || p === WeakMap.prototype || p === Promise.prototype || /native code/.test(String(p.constructor))) return;
      if (!met.has(o)) {
        met.add(o);
        for (let q = p; q && q !== Object.prototype; q = Object.getPrototypeOf(q)) for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(q))) if (k !== 'constructor' && typeof d.value === 'function' && !Object.hasOwn(o, k)) time(o, k, `${path}.${k}`);
      }
      if (deep) for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(o))) if (d.value && k !== 'parent') meet(d.value, `${path === 'app' ? '' : `${path}.`}${k}`, deep - 1);
    };
    w.meet = (app) => { meet(app, 'app', 2); const t = setInterval(() => meet(app, 'app', 2), 700); setTimeout(() => clearInterval(t), 240000); };
  }
  const wrap = (proto, k, say, count) => {
    const f = proto?.[k];
    if (!f) return;
    proto[k] = function (...a) {
      const s = say?.(...a);
      if (s) note(`${k} ${s}`);
      const t = performance.now();
      try {
        const got = f.apply(this, a), q = (spent[k] ??= [0, 0]);
        q[0]++; q[1] += performance.now() - t;
        count?.(got, ...a);
        return got;
      } catch (e) { if (w.threw.length < 5) w.threw.push(`${k} ${s ?? ''}: ${e}`); throw e; }
    };
  };
  const kept = (what, n, it) => { w[what] += n; w.most = Math.max(w.most, w.textures + w.buffers); const f = it.destroy; it.destroy = function () { if (f) { w[what] -= n; n = 0; } return f?.call(this); }; };
  // How long each pipeline was in the making. An engine that makes them one after the other hands them back so: then the time since the one before says what each took.
  const code = new WeakMap(), pipes = (w.pipes = []), mod = D.createShaderModule;
  D.createShaderModule = function (d) { const m = mod.call(this, d); code.set(m, d.code.length); return m; };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const f = D[k];
    if (f) D[k] = function (d) {
      const asked = performance.now(), it = [d.label || k, code.get(d.vertex?.module) ?? 0, code.get(d.fragment?.module ?? d.compute?.module) ?? 0], p = f.call(this, d); // (three.js uses one description for all: it is empty by the time the answer comes)
      p.then(() => pipes.push([it[0], Math.round(asked), Math.round(performance.now()), it[1], it[2]]), () => {});
      return p;
    };
  }
  wrap(D, 'createTexture', (d) => `${d.label ?? ''} ${JSON.stringify(d.size)} ${d.format} ${d.mipLevelCount ?? 1}`, (t, d) => kept('textures', room(d), t));
  wrap(D, 'createBuffer', (d) => (d.size > 1e6 ? `${d.label ?? ''} ${d.size}` : ''), (b, d) => kept('buffers', d.size, b));
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) wrap(D, k, (d) => d.label ?? '');
  for (const k of ['createShaderModule', 'createBindGroup', 'createBindGroupLayout', 'createPipelineLayout']) wrap(D, k, null);
  wrap(window.GPUBuffer?.prototype, 'getMappedRange', null);
  wrap(window.GPUQueue?.prototype, 'writeBuffer', null);
  wrap(window.GPUQueue?.prototype, 'writeTexture', null);
  wrap(window.GPUQueue?.prototype, 'copyExternalImageToTexture', (a, b, z) => `${a.source?.constructor?.name} ${z.width}x${z.height} ${b.texture.format} flip ${a.flipY} from ${a.source?.width}x${a.source?.height}`);
  // How long the card is at each batch of work it is handed (it won't say itself, so: from when the batch before was done), and what it still
  // had to do when it was lost. A page that is busy hears late that a batch is done: "sure" is how long the card had been at it when the page
  // last listened and it was still not done. Only that much is certain, and only by that are batches told apart.
  const long = (w.long = []), at = (w.at = new Map()), E = window.GPUCommandEncoder?.prototype;
  wrap(E, 'finish', null); wrap(window.GPUQueue.prototype, 'submit', null);
  const make = D.createCommandEncoder, finish = E.finish, hand = window.GPUQueue.prototype.submit;
  let batch = 0, free = 0, beat = 0, listened = 0;
  // (one beat behind: the first beat after the page stood still may come before what it missed)
  setInterval(() => { [listened, beat] = [beat, performance.now()]; }, 8);
  D.createCommandEncoder = function (...a) { const e = make.apply(this, a); e.__does = []; return e; };
  const does = (k, say) => { const f = E[k]; E[k] = function (...a) { if (this.__does.length < 400) this.__does.push(say(...a)); return f.apply(this, a); }; };
  does('beginRenderPass', (d) => { const z = (d.colorAttachments?.[0]?.view ?? d.depthStencilAttachment?.view)?.__of; return `${d.label ?? 'draw'} ${z ? `${z.label} ${z.width}x${z.height} ${z.format}` : ''}`; });
  does('beginComputePass', (d) => d?.label ?? 'compute');
  does('copyBufferToTexture', (_, t) => `to texture ${t.texture.width}x${t.texture.height} ${t.texture.format}`);
  does('copyTextureToTexture', (_, t) => `texture to texture ${t.texture.width}x${t.texture.height} ${t.texture.format}`);
  E.finish = function (...a) { const c = finish.apply(this, a); c.__does = `${this.label || ''}: ${[...new Set(this.__does)].slice(0, 5).join(', ')} (${this.__does.length})`; return c; };
  const T = window.GPUTexture.prototype, look = T.createView;
  T.createView = function (...a) { const v = look.apply(this, a); v.__of = this; return v; };
  window.GPUQueue.prototype.submit = function (list) {
    const n = ++batch, t0 = performance.now(), what = [...list].map((c) => c.__does ?? '?').join(' + '), got = hand.call(this, list);
    at.set(n, { t0, what });
    this.onSubmittedWorkDone().then(() => {
      if (w.lost) return;
      const t = performance.now(), from = Math.max(t0, free), ms = t - from;
      free = t; at.delete(n);
      const sure = Math.max(0, listened - from);
      if (sure > (long.at(-1)?.sure ?? 0) || long.length < 14) long.push({ n, at: Math.round(t0), sure: Math.round(sure), ms: Math.round(ms), what }), long.sort((x, y) => y.sure - x.sure).splice(14);
    }, () => {});
    return got;
  };
  const ask = window.GPUAdapter.prototype.requestDevice;
  window.GPUAdapter.prototype.requestDevice = async function (...a) {
    const d = await ask.apply(this, a);
    // (one that the page itself puts away, as the one it tries a card's strength with, is not lost: for a morning every opening in Safari's engine was called off for it)
    void d.lost.then((l) => { if (l.reason !== 'destroyed') w.lost = { at: Math.round(performance.now()), why: l.message || l.reason, undone: [...at].slice(0, 12).map(([n, b]) => `${n} ${Math.round(b.t0)} ${b.what}`), of: at.size, last: [...w.last], textures: Math.round(w.textures / 1e6), buffers: Math.round(w.buffers / 1e6), most: Math.round(w.most / 1e6) }; });
    void d.lost.then((l) => { if (l.reason !== 'destroyed') console.warn(`THE CARD WAS LOST ${JSON.stringify({ ...w.lost, longest: w.long?.slice(0, 5) })}`); }); // (the page may open the place anew, and then nobody can ask this one)
    return d;
  };
}
const card = (page) => within(20, page.evaluate(() => { const w = window.__card; return w && { textures: Math.round(w.textures / 1e6), buffers: Math.round(w.buffers / 1e6), most: Math.round(w.most / 1e6), lost: w.lost, threw: w.threw }; })).catch(() => null);

/** A page of its own for each world: a browser never gives back all of the memory a world took. */
async function open(url, seen, view, engine = 'chrome', busy = false) {
  // (one after another they share a profile, in which Chrome keeps the shaders it has made)
  const browser = engine === 'webkit' ? await pw.webkit.launch({ headless: !seen }) : await pw.chromium.launchPersistentContext(profile, { ...view, channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, headless: !seen, args: [...(seen ? [] : ['--headless=new']), '--hide-scrollbars', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.CHROME_FLAGS ?? '').split(' ').filter(Boolean)] });
  const page = await (engine === 'webkit' ? browser.newPage(view) : browser.newPage()), trouble = [];
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => trouble.push(String(e.stack ?? e).slice(0, 500)));
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /WebGPU|GPU|shader|THE CARD/i.test(m.text()))) trouble.push(m.text().slice(0, m.text().startsWith('THE CARD') ? 6000 : 500)); });
  page.on('crash', () => trouble.push('the page died'));
  if (busy) await page.addInitScript((how) => { window.__stops = how; }, busy);
  await page.addInitScript(witness);
  await page.goto(url, { waitUntil: 'commit' });
  return { browser, page, trouble };
}

async function draw(world) {
  const { name, views } = world, t0 = performance.now(), marks = [], trouble = [], got = views.map(() => null), opened = [], work = [];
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
    if (world.work && !lost) work.push(await within(20, it.page.evaluate(() => window.__card?.long)).catch(() => null));
    trouble.push(...it.trouble);
    await within(20, it.browser.close()).catch(() => {});
    tries = from > n0 ? 1 : tries + 1;
    if (from < views.length) log(`${name}: ${lost ? 'the card was lost' : 'too slow'}, ${views.length - from} to go`);
  }
  for (const [i, b] of got.entries()) {
    if (b?.[0] === 0xff) await writeFile(join(out, views.length > 1 ? `${name}-${i + 1}.jpg` : `${name}.jpg`), b);
    else trouble.push(`${views[i]}: ${b ? b.toString().slice(0, 300) : 'no picture'}`);
  }
  return { opened, pictures: marks, missing: got.filter((x) => x?.[0] !== 0xff).length || undefined, work: work.at(-1), trouble };
}

/** Runs in the page: how long a frame takes at the first view, and as somebody is taken for a ride. */
async function clock({ parts, tries, card }) {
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
  const tried = {}, short = (t) => ({ ms: t.ms, mid: t.mid, page: t.page, draws: t.draws, triangles: t.triangles }); // (`ms` is the mean: where something is drawn in every other frame the middle one says nothing)
  if (tries) {
    const plain = async (k) => { tried[k] = short(await time(40)); };
    await plain('as it is');
    for (const [name, to, back] of tries) {
      try { new Function('a', to)(a); await time(6); tried[name] = short(await time(40)); } catch (e) { faults.push(`${name}: ${e}`); }
      try { new Function('a', back)(a); await time(6); } catch (e) { faults.push(`${name}, back: ${e}`); }
    }
    await plain('as it is, again');
  }
  // How long the card is at each pass of a frame. GitHub's Macs have a card that tells no times (2026-12-24), so one frame is written down, every call of every pass, and
  // each pass is given to the card again by itself, so many times over that it takes BATCH milliseconds and the wait for its answer counts for little. Whose pass, how
  // large, how many such in a frame, draws, thousands of triangles, and milliseconds for all of them; `whole` is their sum
  const costs = async () => {
    if (!device) return 'no WebGPU';
    const BATCH = 80, E = GPUCommandEncoder.prototype, kept = [], taken = [], own = new WeakMap(), canvases = new WeakSet(), shown = new WeakSet();
    const wrap = (o, f, by) => { const was = o[f]; kept.push([o, f, was]); o[f] = by(was); };
    const copy = (x) => (ArrayBuffer.isView(x) ? x.slice() : x);
    // (the picture on the page is gone after its frame: its pass is given another to draw in)
    wrap(GPUCanvasContext.prototype, 'getCurrentTexture', (was) => function () { const t = was.call(this); canvases.add(t); return t; });
    wrap(GPUTexture.prototype, 'createView', (was) => function (...x) { const v = was.apply(this, x); if (canvases.has(this)) shown.add(v), own.set(v, { size: [this.width, this.height], format: this.format }); return v; });
    for (const f of ['beginRenderPass', 'beginComputePass']) wrap(E, f, (was) => function (d) {
      const c = a.renderer._currentRenderContext, pass = was.call(this, d), sums = f === 'beginComputePass';
      const it = { f, sums, calls: [], draws: 0, triangles: 0, name: sums ? 'sums' : `${c?.id ?? ''} ${c?.textures?.[0]?.name || c?.depthTexture?.name || d.label || ''} ${c?.width ?? ''}x${c?.height ?? ''}` };
      it.d = sums || !d ? d : { ...d, colorAttachments: Array.from(d.colorAttachments, (q) => q && { view: q.view, resolveTarget: q.resolveTarget, loadOp: q.loadOp, storeOp: q.storeOp, clearValue: q.clearValue, depthSlice: q.depthSlice }), depthStencilAttachment: d.depthStencilAttachment && { ...d.depthStencilAttachment }, occlusionQuerySet: undefined, timestampWrites: undefined };
      taken.push(it); own.set(pass, it);
      return pass;
    });
    for (const P of [GPURenderPassEncoder.prototype, GPUComputePassEncoder.prototype]) for (const f of Object.getOwnPropertyNames(P)) {
      if (f === 'constructor' || f === 'label' || f === 'end' || /Query|Debug/.test(f)) continue;
      wrap(P, f, (was) => function (...x) { const it = own.get(this); it?.calls.push([was, x.map(copy)]); if (it && f.startsWith('draw')) { it.draws++; it.triangles += (x[0] * (x[1] ?? 1)) / 3; } return was.apply(this, x); });
    }
    try { s.update(1 / 60); a.draw(); } finally { for (const [o, f, was] of kept.reverse()) o[f] = was; }
    await device.queue.onSubmittedWorkDone();
    const spare = new Map(), other = (v) => {
      if (!shown.has(v)) return v;
      const { size, format } = own.get(v), k = `${size} ${format}`;
      if (!spare.has(k)) spare.set(k, device.createTexture({ size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT }));
      return spare.get(k).createView();
    };
    const again = async (it, n) => {
      const e = device.createCommandEncoder(), d = it.sums || !it.d ? it.d : { ...it.d, colorAttachments: it.d.colorAttachments.map((q) => q && { ...q, view: other(q.view), resolveTarget: q.resolveTarget && other(q.resolveTarget) }) };
      for (let k = 0; k < n; k++) { const p = e[it.f](d); for (const [f, x] of it.calls) f.apply(p, x); p.end(); }
      const c = e.finish(), t = performance.now();
      device.queue.submit([c]);
      await device.queue.onSubmittedWorkDone();
      return performance.now() - t;
    };
    const names = new Map(), wrong = [];
    // (an empty batch: what asking alone costs)
    const none = []; for (let k = 0; k < 9; k++) none.push(await again({ f: 'beginComputePass', sums: true, calls: [] }, 1));
    const idle = none.sort((x, y) => x - y)[4];
    for (const it of taken) {
      if (!it.calls.length) continue;
      device.pushErrorScope('validation');
      await again(it, 1);
      const one = Math.max(0.05, (await again(it, 1)) - idle), n = Math.max(1, Math.min(200, Math.round(BATCH / one))), ms = [];
      for (let k = 0; k < 3; k++) ms.push((await again(it, n)) - idle);
      const bad = await device.popErrorScope();
      if (bad) { wrong.push(`${it.name}: ${bad.message.slice(0, 200)}`); continue; }
      const q = names.get(it.name) ?? [0, 0, 0, 0];
      q[0]++; q[1] += it.draws; q[2] += it.triangles / 1000; q[3] += Math.max(0, ms.sort((x, y) => x - y)[1] / n);
      names.set(it.name, q);
    }
    for (const t of spare.values()) t.destroy();
    const list = [...names].map(([k, q]) => [k, q[0], q[1], Math.round(q[2]), +q[3].toFixed(2)]).sort((x, y) => y[4] - x[4]);
    return { drawn: `${canvas.width}x${canvas.height}`, whole: +list.reduce((x, y) => x + y[4], 0).toFixed(2), idle: +idle.toFixed(2), passes: list, wrong };
  };
  const cost = {};
  const weigh = async (k) => { try { cost[k] = await costs(); } catch (e) { faults.push(`${k}: ${e}`); } };
  if (card) {
    const was = a.ratio;
    await weigh('standing');
    for (const r of [0.4, 1]) { a.ratio = r; a.resize(); await time(10); await weigh(`standing, ${r} of a pixel`); }
    a.ratio = was; a.resize(); await time(10);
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
    a.halt(); await window.__whose?.('ride'); ride = await time(150); await window.__whose?.(''); if (card) await weigh('riding');
    a.meter = meter; a.run();
    await sleep(3000);
    const gaps = [], raf = () => new Promise((r) => requestAnimationFrame(r));
    let was = await raf();
    for (const end = performance.now() + 10000; performance.now() < end;) { const t = await raf(); gaps.push(t - was); was = t; }
    const sum = gaps.reduce((x, y) => x + y, 0);
    gaps.sort((x, y) => x - y);
    seen = { trail: a.governor?.trail, fps: (1000 * gaps.length) / sum, slow: gaps[Math.floor(gaps.length * 0.95)], worst: gaps.at(-1), ratio: a.ratio, drawn: `${canvas.width}x${canvas.height}` };
  } catch (e) { faults.push(String(e)); }
  return { webgpu: !!device, settled, still, cost, without, tried, asks, life, ride, seen, faults };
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
    const opened = sec(t0), stops = await within(20, page.evaluate(() => window.__card?.stops?.slice())).catch(() => null), busy = await whose(browser, page, engine, world.whose);
    log(`${world.name} in ${engine}: open after ${opened} s`);
    return { opened, stops, busy, ...(await within(420, page.evaluate(clock, { parts: !!world.parts, tries: world.tries, card: !!world.card }))), trouble };
  } catch (e) {
    return { failed: String(e).slice(0, 300), says: await within(20, page.evaluate(() => document.getElementById('status')?.textContent)).catch(() => null), trouble };
  } finally { await within(20, browser.close()).catch(() => {}); }
}

/** Runs in the page: what each kind of thing costs the card, one after another, all else left out. [what, then milliseconds of the page and of the card and how many shaders were made:
 *  all of it asked for and nothing drawn, drawn the first time, drawn again]. */
async function firsts({ size: [w, h], only }) {
  const a = window.photocopy, R = a.renderer, queue = R.backend.device.queue, rows = (window.__firsts = []), raf = () => new Promise((r) => requestAnimationFrame(r)), v = a.doc.views?.[0];
  a.resize(w, h);
  if (v) a.pose({ position: [v.x, Math.max(v.y, a.terrain.height(v.x, v.z) + 1.6), v.z], yaw: v.yaw, pitch: v.pitch, roll: 0, vfov: 48 });
  a.busy = a.posing = true;
  await a.plants.arrive(a.camera.position);
  const owners = new Map(Object.entries(a).flatMap(([k, x]) => (x?.group?.isObject3D ? [[x.group, k]] : []))), names = new WeakMap(), met = new Map();
  const name = (o, m) => {
    let n = names.get(o);
    if (!n) { let own = '', q = o; for (; q && !own; q = q.parent) own = owners.get(q) ?? ''; names.set(o, (n = `${own || 'other'}/${o.name || o.parent?.name || o.type}/${m.name || m.type}`)); }
    return n;
  };
  let let_ = new Set(), all = false;
  const draw = R._renderObjectDirect;
  R._renderObjectDirect = (o, m, s, ...rest) => {
    if (s === a.scene) { const k = name(o, o.material?.isMaterial ? o.material : m); met.set(k, (met.get(k) ?? 0) + 1); if (!all && !let_.has(k)) return; }
    draw.call(R, o, m, s, ...rest);
  };
  const once = async () => { await raf(); const t0 = performance.now(); a.draw(); const t1 = performance.now(); await queue.onSubmittedWorkDone(); return [Math.round(t1 - t0), Math.round(performance.now() - t1)]; };
  // the first time everything is asked for and made, but nothing drawn with it: so the making is told apart from the first use
  const P = GPURenderPassEncoder.prototype, D = GPUDevice.prototype, kinds = ['draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect'], does = kinds.map((k) => P[k]), make = D.createRenderPipeline;
  let made = 0;
  D.createRenderPipeline = function (...x) { made++; return make.apply(this, x); };
  const dry = async () => { made = 0; for (const k of kinds) P[k] = () => {}; try { return [...(await once()), made]; } finally { kinds.forEach((k, i) => { P[k] = does[i]; }); made = 0; } };
  rows.push(['nothing', ...(await dry()), ...(await once()), ...(await once())]);
  for (const k of [...met.keys()].filter((k) => !only || only.some((o) => k.includes(o)))) { let_ = new Set([k]); rows.push([k, ...(await dry()), ...(await once()), made, ...(await once())]); }
  const before = new Set(met.keys());
  all = true;
  rows.push(['all', ...(await dry()), ...(await once()), made, ...(await once()), [...met.keys()].filter((k) => !before.has(k))]);
  return rows;
}

async function first(world, engine) {
  const { browser, page, trouble } = await open(`${home}/?world=/worlds/${world.name}/&join=off&hold${world.query ?? ''}`, true, { viewport: { width: w, height: h } }, engine);
  try {
    for (const t0 = performance.now(); !(await within(60, page.evaluate(() => !!window.photocopy?.ready)));) { if (sec(t0) > 180) throw new Error('not open after three minutes'); await new Promise((ok) => setTimeout(ok, 250)); }
    const rows = await within(400, page.evaluate(firsts, { size: [w, h], only: world.first.length ? world.first : null }));
    return { rows, trouble };
  } catch (e) { return { failed: String(e).slice(0, 300), rows: await within(20, page.evaluate(() => window.__firsts)).catch(() => null), trouble }; } finally { await within(20, browser.close()).catch(() => {}); }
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
    system = execSync(`log show --style compact --last ${Math.ceil((Date.now() - since) / 1000)}s --predicate '(process CONTAINS "WebKit.GPU" OR (process == "kernel" AND (sender CONTAINS "GPU" OR eventMessage CONTAINS "killing")))'`, { maxBuffer: 1 << 28, timeout: 60000 }).toString().split('\n')
      .filter((l) => /error|fail|kill|abort|fault|exceed|hang|lost|timeout|restart/i.test(l)).filter((l, i, all) => all.findIndex((m) => m.slice(24).replace(/\d+/g, '') === l.slice(24).replace(/\d+/g, '')) === i).slice(0, 25).map((l) => l.slice(0, 420));
  } catch (e) { system = [String(e).slice(0, 200)]; }
  return { reports, system };
}

/** In the page: frames around a change of sharpness, of a place that stands still, as pictures by name. */
async function change([from, to]) {
  const a = window.photocopy, cv = a.renderer.domElement, got = {};
  a.halt();
  const frame = (keep) => new Promise((ok) => requestAnimationFrame(() => {
    a.draw();
    if (!keep) return ok();
    cv.toBlob((b) => { const r = new FileReader(); r.onload = () => { got[keep] = r.result; ok(); }; r.readAsDataURL(b); }, 'image/jpeg', 0.97); // (asked for before the frame is shown, while the canvas still holds it)
  }));
  const at = (ratio) => { a.ratio = ratio; a.resize(); }, settle = async (keep) => { for (let i = 0; i < 40; i++) await frame(); await frame(keep); };
  for (const how of ['', 'anew-']) {
    at(from);
    await settle();
    at(to);
    if (how) a.temporal?.reset();
    await frame(`${how}1`);
    await frame();
    await frame(`${how}2`);
    if (!how) await settle('settled');
  }
  a.run();
  return got;
}

/** Only whether it opens and goes on being drawn, for twenty seconds. "opened": the page is ready to draw; "there": the cover is off and a visitor sees the place. */
async function opens(world, engine, query) {
  const say = world.say ?? [];
  const since = Date.now(), t0 = performance.now(), { browser, page, trouble } = await open(`${home}/?world=/worlds/${world.name}/&join=off${query}`, true, LAPTOP, engine);
  let opened = null, there = null;
  try {
    while (sec(t0) < 240) {
      const c = await card(page);
      if (c?.lost) break;
      if (opened === null && await within(60, page.evaluate(() => !!(window.photocopy?.ready && window.photocopy.show)))) opened = sec(t0);
      if (opened !== null && there === null && await within(60, page.evaluate(() => { const c = document.getElementById('cover'); return !c || 'gone' in c.dataset; }))) there = sec(t0);
      if (there !== null && sec(t0) > there + 20) break;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    const shot = await within(30, page.screenshot({ type: 'jpeg', quality: 80 })).catch(() => null);
    if (shot) await writeFile(join(out, `${world.name}${query.replace(/\W+/g, '-')}-${engine}.jpg`), shot);
    if (world.changes && there !== null) for (const [k, url] of Object.entries(await within(240, page.evaluate(change, world.changes)).catch((e) => { trouble.push(`changes: ${String(e).slice(0, 200)}`); return {}; })))
      await writeFile(join(out, `${world.name}${query.replace(/\W+/g, '-')}-${engine}-changes-${k}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    const c = await card(page), work = await within(20, page.evaluate(() => window.__card?.long)).catch(() => null);
    const made = await within(20, page.evaluate(() => window.photocopy?.shaders?.made)).catch(() => null);
    // when each step of putting it up was done, seconds (viewer/src/raised.ts), and when the page stood still
    const steps = await within(20, page.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('raised: ')).map((m) => `${m.name.slice(8)} ${(m.startTime / 1000).toFixed(1)}`).join(', '))).catch(() => null);
    const stops = await within(20, page.evaluate(() => window.__card?.stops?.map((s) => [s.at, s.ms, ...(s.card ?? []).slice(0, 2)]))).catch(() => null);
    const said = say.length ? await within(30, page.evaluate((all) => all.map((what) => { try { return new Function('a', `return ${what}`)(window.photocopy); } catch (e) { return String(e); } }), say)).catch((e) => String(e)) : undefined;
    return { opened, there, steps, stops, said, made, card: c, work, failed: c?.lost ? 'the card was lost' : opened === null ? 'it did not open' : there === null ? 'the cover never came off' : undefined, trouble, fell: c?.lost || opened === null ? await fell(since) : undefined };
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

/** Throws away the shaders that Chrome and macOS have kept: ours, on a Mac that is gone after this. */
async function forget() {
  await rm(profile, { recursive: true, force: true });
  if (!process.env.GITHUB_ACTIONS || process.platform !== 'darwin') return;
  const gone = execSync('d="$(getconf DARWIN_USER_CACHE_DIR)"; find "$d" -type d -name "com.apple.metal*" -prune -print -exec rm -rf {} + 2>/dev/null | wc -l').toString().trim();
  log(`${gone} stores of shaders emptied`);
}

/** "way": "globe": the front page as somebody plays with it: the Earth turns by itself, is dragged round, then the wheel goes down to the place, about over it, and out again. How many frames a second,
 *  and how late the latest came, in each part; and a picture where the wheel stopped. */
async function globe(place, engine) {
  const { browser, page, trouble } = await open(`${home}/site/`, true, LAPTOP, engine, place.functions ? 'functions' : !!place.stops), parts = {}, [lat, lon] = place.at.split(',').map(Number);
  const part = async (name, does) => {
    await page.evaluate(() => { const l = (window.__at = []); const on = (t) => { if (window.__at !== l) return; l.push(t); requestAnimationFrame(on); }; requestAnimationFrame(on); });
    await does();
    const t = await page.evaluate(() => { const l = window.__at; window.__at = null; return l; }), gaps = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b), q = (k) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * k))] * 10) / 10;
    parts[name] = { perSecond: Math.round((1000 * gaps.length) / (t.at(-1) - t[0])), middle: q(0.5), of95: q(0.95), worst: q(1), over50: gaps.filter((g) => g > 50).length, seconds: Number(((t.at(-1) - t[0]) / 1000).toFixed(1)) };
  }, rest = (ms) => new Promise((ok) => setTimeout(ok, ms)), shot = async (n) => { const b = await within(30, page.screenshot({ type: 'jpeg', quality: 85 })).catch(() => null); if (b) await writeFile(join(out, `${place.name}-${engine}-globe-${n}.jpg`), b); };
  try {
    await page.waitForFunction(() => window.photocopySite?.earth && document.body.dataset.at === 'globe', null, { timeout: 90000 });
    await part('coming up', () => rest(3000));
    await part('turning by itself', () => rest(4000));
    await shot('0-whole');
    const [x, y] = await page.evaluate(() => { const e = window.photocopySite.earth, [a, b] = e.shift; return [e.w / 2 + a, Math.min(innerHeight - 160, e.h / 2 + b)]; }), { mouse } = page;
    await part('dragged round', async () => { await mouse.move(x, y); await mouse.down(); for (let i = 0; i < 90; i++) { await mouse.move(x + 130 * Math.sin(i / 14), y + 30 * Math.sin(i / 9)); await rest(16); } await mouse.up(); });
    await page.evaluate(([la, lo]) => { const e = window.photocopySite.earth; return e.fly(Math.max(-40, la - 28), lo, e.whole, 0.6); }, [lat, lon]); // (its lower half lies below the window)
    const [mx, my] = await page.evaluate(([la, lo]) => window.photocopySite.earth.project(la, lo), [lat, lon]);
    await mouse.move(mx, Math.min(my, 780));
    const wheel = async (n, by) => { for (let i = 0; i < n; i++) { await mouse.wheel(0, by); await rest(45); } };
    await part('wheel down to a country', () => wheel(24, -30)); await shot('1-country');
    await part('on to the city', () => wheel(24, -30)); await shot('2-city');
    await part('on to its streets', () => wheel(24, -30)); await part('at rest there', () => rest(2500)); await shot('3-streets');
    await part('about over it', async () => { await mouse.move(720, 400); await mouse.down(); for (let i = 0; i < 90; i++) { await mouse.move(720 + 260 * Math.sin(i / 14), 400 + 160 * Math.sin(i / 9)); await rest(16); } await mouse.up(); }); await shot('4-moved');
    await part('out again', () => wheel(72, 30)); await shot('5-out');
    const stops = []; for (const f of page.frames()) stops.push(...((await within(20, f.evaluate(() => window.__card?.stops?.slice())).catch(() => null)) ?? []));
    return { parts, stops, metresAcross: await page.evaluate(() => { const e = window.photocopySite.earth; return Math.round(e.w / e.px); }), trouble };
  } catch (e) { return { parts, failed: String(e).slice(0, 300), trouble }; } finally { await within(20, browser.close()).catch(() => {}); }
}

/** A rough draft as a visitor of the site gets it: the address opened, the place made in the browser, and then somebody stands in it. */
async function visit(place, engine) {
  if (place.cold) await forget();
  const t0 = performance.now(), steps = [], { browser, page, trouble } = await open(`${home}/site/?at=${place.at}&name=${encodeURIComponent(place.name)}${place.query ?? ''}`, true, LAPTOP, engine, place.functions ? 'functions' : !!place.stops);
  const cdp = place.profile && engine === 'chrome' ? await browser.newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); }
  let profile = null;
  page.on('console', (m) => { if (cdp && /draft made/.test(m.text()) && !steps.length) void cdp.send('Profiler.start').catch(() => {}); });
  const missed = []; page.on('response', (r) => { if (r.status() >= 400) missed.push(`${r.status()} ${r.url().split('?')[0].slice(-120)}`); });
  page.on('console', (m) => { if (/draft made|ms from/i.test(m.text())) steps.push(m.text().slice(0, 900)); });
  // "way": "film" takes a picture every half second on the way there (and for as many seconds after it as "on" says), "pace" says when the page's frames came late meanwhile, and what was on the glass
  if (place.way === 'pace') await page.evaluate(() => { const l = (window.__late = []); let was = 0; const on = (t) => { if (was && t - was > 40 && l.length < 600) l.push([Math.round(t), Math.round(t - was), document.querySelector('.rise[data-still]') ? 'paper still' : document.querySelector('.rise[data-on]') ? 'paper' : document.body.hasAttribute('data-crossing') ? 'lamp' : document.body.dataset.at]); was = t; requestAnimationFrame(on); }; requestAnimationFrame(on); }).catch(() => {});
  let filming = place.way === 'film';
  const film = filming ? (async () => { for (let i = 0; filming && i < 60; i++) { const at = sec(t0), b = await within(20, page.screenshot({ type: 'jpeg', quality: 80 })).catch(() => null); if (b) await writeFile(join(out, `${place.name}-${engine}-way-${String(i).padStart(2, '0')}-${at.toFixed(1)}s.jpg`), b); await new Promise((ok) => setTimeout(ok, 350)); } })() : null;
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
    const there = sec(t0); if (filming && place.on) await new Promise((ok) => setTimeout(ok, place.on * 1000)); filming = false;
    const stops = await within(20, frame.evaluate(() => window.__card?.stops?.slice())).catch(() => null), pipes = place.stops || place.functions ? await within(20, frame.evaluate(() => window.__card?.pipes?.slice())).catch(() => null) : undefined;
    const busy = await whose(browser, page, engine, place.whose);
    if (cdp) profile = busiest((await within(60, cdp.send('Profiler.stop'))).profile);
    await page.evaluate(() => { window.photocopyStage.asking = true; }); // the place next door is not begun meanwhile
    log(`${place.name} in ${engine}: open after ${opened} s, there after ${there} s`);
    const shot = await page.screenshot({ type: 'jpeg', quality: 88 }).catch(() => null);
    if (shot) await writeFile(join(out, `${place.name}${(place.query ?? '').replace(/\W+/g, '-')}-${engine}.jpg`), shot);
    // what a visitor sees who goes down to a view: NAME-look-1.jpg and so on
    // (with all that comes in on the way down: people, cars, signs and lamps. Taken at once, ten of 42 towns stood empty)
    if (place.looks?.length) { await within(120, frame.evaluate(() => window.photocopy.all?.())).catch((e) => trouble.push(`all: ${String(e).slice(0, 200)}`)); await new Promise((ok) => setTimeout(ok, 3000)); }
    // (which street that is, and what the draft was made of: two machines have opened one town on two streets)
    const spots = place.looks?.length ? await within(20, frame.evaluate(() => { const d = window.photocopy.doc; return { at: d.place, kit: d.kit ?? d.place?.kit, views: (d.views ?? []).map((v) => [v.name, v.x, v.z, v.yaw, v.score]) }; })).catch(() => null) : undefined;
    for (const [i, n] of (place.looks ?? []).entries()) {
      const url = await within(300, frame.evaluate(async ([n, size]) => {
        const a = window.photocopy, v = Array.isArray(n) ? { x: n[0], z: n[1], y: -1e9, yaw: n[2], pitch: n[3] ?? 4 } : a.doc.views?.[n - 1], [w, h, samples] = size.split('x').map(Number);
        if (!v) return null;
        a.resize(w, h);
        a.clock = 1; // (as whoever arrives sees it: half a minute on, some rider's face was all of the picture)
        a.pose({ position: [v.x, Math.max(v.y, a.terrain.height(v.x, v.z) + 1.6), v.z], yaw: v.yaw, pitch: v.pitch, roll: 0, vfov: 48 });
        return (await a.still(w, h, samples || 24)).toDataURL('image/jpeg', 0.93);
      }, [n, place.size ?? '1920x1080x24'])).catch((e) => { trouble.push(`look ${n}: ${String(e).slice(0, 200)}`); return null; });
      if (url) await writeFile(join(out, `${place.name}${(place.query ?? '').replace(/\W+/g, '-')}-look-${i + 1}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
    }
    // which thing it is that covers a spot of the picture: each is left out in turn, and named where the spot changes
    if (place.hunt) {
      const found = await within(400, frame.evaluate(async ({ view = 1, spots }) => {
        const a = window.photocopy, v = a.doc.views[view - 1], W = 480, H = 270, all = [];
        a.resize(W, H);
        a.pose({ position: [v.x, Math.max(v.y, a.terrain.height(v.x, v.z) + 1.6), v.z], yaw: v.yaw, pitch: v.pitch, roll: 0, vfov: 48 });
        const owners = new Map(Object.entries(a).flatMap(([k, x]) => (x?.group?.isObject3D ? [[x.group, k]] : [])));
        const look = async () => { const g = (await a.still(W, H, 1)).getContext('2d'); return spots.map(([x, y]) => { const d = g.getImageData(Math.round(x * W) - 2, Math.round(y * H) - 2, 5, 5).data; let r = 0; for (let i = 0; i < d.length; i += 4) r += d[i] + 2 * d[i + 1] + 3 * d[i + 2]; return r / 25; }); };
        const base = await look(), again = await look(), said = [`base ${base.map(Math.round)} again ${again.map(Math.round)}`];
        const name = (o) => { let own = '', q = o; for (; q && !own; q = q.parent) own = owners.get(q) ?? ''; return `${own}/${o.name || o.parent?.name || o.type}/${o.material?.name || o.material?.type || ''}/${o.geometry?.instanceCount ?? o.count ?? ''}/${Object.keys(o.geometry?.attributes ?? {}).join('+')}`; };
        const hidden = async (list) => { const base = await look(), was = list.map((o) => o.visible); list.forEach((o) => { o.visible = false; }); const now = await look(); list.forEach((o, i) => { o.visible = was[i]; }); return now.map((q, i) => Math.abs(q - base[i])); };
        a.scene.traverse((o) => { if (o.isMesh && o.visible) all.push(o); });
        // halves of halves, until it stands alone
        const down = async (list, i, depth) => { if (!list.length) return; const d = (await hidden(list))[i]; if (d < 30) return; if (list.length === 1) { said.push(`spot ${i}: ${name(list[0])} changes ${Math.round(d)}`); return; } const m = list.length >> 1; await down(list.slice(0, m), i, depth + 1); await down(list.slice(m), i, depth + 1); };
        for (let i = 0; i < spots.length; i++) await down(all, i, 0);
        return said;
      }, place.hunt)).catch((e) => [String(e).slice(0, 300)]);
      trouble.push(...found); log(`${place.name}: ${found.join('; ')}`);
    }
    const work = place.work ? await within(20, frame.evaluate(() => window.__card?.long)).catch(() => null) : undefined;
    const late = place.way === 'pace' ? await within(20, page.evaluate(() => window.__late)).catch(() => null) : undefined;
    const paper = await within(20, page.evaluate(() => window.photocopySite?.rise?.pace)).catch(() => null) ?? undefined; // (how the paper model went, in its worker or on the page)
    if (place.brief) return { paper, spots, missed: [...new Set(missed)].slice(0, 40), opened, there, late, stops, pipes, work, steps, trouble };
    return { opened, there, stops, pipes, work, profile, busy, ...(await within(420, frame.evaluate(clock, { parts: !!place.parts, tries: place.tries, card: !!place.card }))), steps, trouble };
  } catch (e) {
    const stops = [], pipes = [];
    for (const f of page.frames()) {
      const c = await within(20, f.evaluate(() => [window.__card?.stops?.slice(), window.__card?.pipes?.slice()])).catch(() => null);
      stops.push(...(c?.[0] ?? [])); if (place.stops) pipes.push(...(c?.[1] ?? []));
    }
    return { failed: String(e).slice(0, 700), stops, pipes, steps, trouble };
  } finally { filming = false; await film; await within(20, browser.close()).catch(() => {}); }
}

/** Runs in the page before anything else: how long each frame took, by what the visitor was doing. */
function pace() {
  const p = (window.__pace = { now: 'opening', off: 0, by: {}, stops: [], rows: [] });
  let was = 0;
  const each = (t) => {
    if (was && !p.off) {
      const g = t - was, a = window.photocopy;
      (p.by[p.now] ??= []).push(g);
      if (g > 250 && p.stops.length < 200) p.stops.push([p.now, Math.round(t), Math.round(g), ...(window.__news ? [window.__news.since(t - g - 700)] : [])]);
      if (a?.show && (!p.rows.length || t - p.rows.at(-1)[1] > 1000)) {
        const r = a.show.rig, q = r.pos, f = r.floor(q.x, q.z, q.y - 1.65);
        p.rows.push([p.now, Math.round(t), r.mode, +q.x.toFixed(1), +q.y.toFixed(1), +q.z.toFixed(1), Math.round(r.yaw), Math.round(r.pitch), +(q.y - 1.65 - f).toFixed(1), +r.depth(q.x, q.z, f).toFixed(1), +(a.ratio ?? 0).toFixed(2), a.pace?.world ?? 0, a.pieces?.every ?? 1, Math.round(a.pacer?.cost ?? 0), +(a.pacer?.show ?? 0).toFixed(1), Math.round(a.pieces?.busy ?? 0)]);
      }
    }
    was = p.off ? 0 : t;
    requestAnimationFrame(each);
  };
  requestAnimationFrame(each);
}

/** Runs in the page, before all of it: what the card was given that it had not had before, for whoever asks what a stop was for ("whose" with "stay"). */
function news() {
  const all = [], had = new WeakSet(), of = (d) => `${d.size?.width ?? d.size?.[0] ?? d.width ?? d[0] ?? 0}x${d.size?.height ?? d.size?.[1] ?? d.height ?? d[1] ?? 1}x${d.size?.depthOrArrayLayers ?? d.size?.[2] ?? d.depthOrArrayLayers ?? d[2] ?? 1}`;
  const say = (what, size = 0) => { all.push([performance.now(), what, size]); if (all.length > 6000) all.splice(0, 3000); };
  const on = (o, f, tell) => { const was = o?.prototype?.[f]; if (was) o.prototype[f] = function (...x) { tell(...x); return was.apply(this, x); }; };
  if (!window.GPUDevice) return;
  on(GPURenderPassEncoder, 'setPipeline', (q) => { if (!had.has(q)) { had.add(q); say(`first drawn with ${q.label}`); } });
  on(GPUDevice, 'createRenderPipelineAsync', (d) => say(`asked for ${d.label}`)); on(GPUDevice, 'createRenderPipeline', (d) => say(`waited for ${d.label}`)); on(GPUDevice, 'createComputePipeline', (d) => say(`compute ${d.label}`));
  on(GPUDevice, 'createTexture', (d) => say(`picture ${of(d)} ${d.format}`)); on(GPUDevice, 'createBuffer', (d) => { if (d.size > 1 << 18) say('buffer', d.size); });
  on(GPUQueue, 'writeTexture', (a, d, l, z) => say(`into a picture ${of(z)}`, d.byteLength)); on(GPUQueue, 'copyExternalImageToTexture', (a, b, z) => say(`image ${of(z)}`)); on(GPUQueue, 'writeBuffer', (b, o, d, x, n) => { const k = n ?? d.byteLength; if (k > 1 << 18) say('into a buffer', k); });
  window.__news = { since: (t) => all.filter((e) => e[0] > t).slice(-30).map(([at, what, size]) => `${Math.round(at)} ${what}${size ? ` ${(size / 1048576).toFixed(1)} MB` : ''}`) };
}

/** A window that keeps the graphics card at work for as long as it is open: `long` milliseconds of every twenty or so. */
function burden() {
  const c = document.body.appendChild(document.createElement('canvas')), g = c.getContext('webgl2');
  c.width = c.height = 1024;
  const p = g.createProgram(), add = (k, src) => { const s = g.createShader(k); g.shaderSource(s, src); g.compileShader(s); g.attachShader(p, s); };
  add(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.;gl_Position=vec4(q,0,1);}');
  add(g.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform float t;out vec4 o;void main(){vec2 z=gl_FragCoord.xy*.001;for(int i=0;i<1500;i++)z=sin(z.yx*1.7+t)+z*.3;o=vec4(z,0,1);}');
  g.linkProgram(p); g.useProgram(p);
  const u = g.getUniformLocation(p, 't'), go = (t) => { g.uniform1f(u, t); g.drawArrays(g.TRIANGLES, 0, 3); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}

async function stay(world, engine) {
  const since = Date.now();
  const t0 = performance.now(), sleep = (s) => new Promise((ok) => setTimeout(ok, s * 1000)), nap = (ms) => sleep(ms / 1000), W = LAPTOP.viewport.width, H = LAPTOP.viewport.height;
  const other = world.loaded ? await pw.chromium.launch({ channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, headless: false }) : null;
  if (other) { const q = await other.newPage({ viewport: { width: 300, height: 300 } }); await q.goto('about:blank'); await q.evaluate(burden); }
  const { browser, page, trouble } = await open('about:blank', true, LAPTOP, engine, !!world.stops), shots = [], names = [];
  try {
    if (world.whose) await page.addInitScript(news);
    await page.addInitScript(pace);
    await page.goto(`${home}/${door}?world=/worlds/${world.from ?? world.name}/&join=off${world.query ?? ''}`, { waitUntil: 'commit' });
    const t1 = performance.now(), is = async (f) => within(60, page.evaluate(f)).catch(() => false);
    while (!(await is(() => !!(window.photocopy?.ready && window.photocopy.show)))) { if (sec(t1) > 240) throw new Error('not open after four minutes'); await nap(250); }
    const opened = sec(t1);
    while (!(await is(() => { const c = document.getElementById('cover'); return !c || 'gone' in c.dataset; }))) { if (sec(t1) > 300) throw new Error('the cover never came off'); await nap(200); }
    const there = sec(t1);
    log(`${world.name} in ${engine}: there after ${there} s`);
    const now = (what) => within(60, page.evaluate((w) => { window.__pace.now = w; }, what)), m = page.mouse, k = page.keyboard;
    const shot = async (what) => { // (taking one holds the page up: that is no fault of its own)
      await within(60, page.evaluate(() => { window.__pace.off = 1; }));
      const b = await within(60, page.screenshot({ type: 'jpeg', quality: 82 })).catch(() => null);
      const seen = await is(() => { const { show, inSight: s } = window.photocopy, m = show.marks; return { asked: !!m.drawn, lost: s?.why || undefined, names: m.names.filter((n) => n.clear).map((n) => [n.e.textContent, n.kind, n.e.hasAttribute('data-on') ? 1 : 0, Math.round(n.at.distanceTo(window.photocopy.camera.position)), n.said ? [+n.said.open.toFixed(1), +n.said.there.toFixed(2), Math.round(n.said.far)] : null]) }; });
      names.push([what, seen]);
      if (b) { const n = `${world.name}-stay-${String(shots.length + 1).padStart(2, '0')}-${what}.jpg`; await writeFile(join(out, n), b); shots.push(n); }
      await nap(300); await within(60, page.evaluate(() => { window.__pace.off = 0; }));
    };
    const drag = async (dx, dy = 0, s = 1.2) => { await m.move(W / 2, H / 2); await m.down(); const n = Math.round(s * 40); for (let i = 1; i <= n; i++) { await m.move(W / 2 + (dx * i) / n, H / 2 + (dy * i) / n); await nap(1000 / 40); } await m.up(); };
    const wheel = async (x, y, s) => { const end = performance.now() + s * 1000; while (performance.now() < end) { await m.wheel(x, y); await nap(20); } };
    const way = async (w) => { const b = page.locator(`[data-way="${w}"]`).first(); await b.click({ timeout: 15000 }).catch((e) => trouble.push(`the button ${w}: ${String(e).slice(0, 160)}`)); };
    const press = async (keys, s) => { for (const q of keys) await k.down(q); await sleep(s); for (const q of keys) await k.up(q); };

    let rides; // whose work the page does while somebody rides, milliseconds a frame, and all that was written down, for Chrome's own tools
    const busy = async (f) => {
      if (!world.whose || engine !== 'chrome') return f();
      const cdp = await page.context().newCDPSession(page), many = () => is(() => window.__pace.by.riding?.length ?? 0), n = await many();
      await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
      await f();
      const { profile } = await within(60, cdp.send('Profiler.stop')), frames = (await many()) - n;
      rides = { frames, ...busiest(profile, 1000 / Math.max(1, frames)) };
      await writeFile(join(out, `${world.name}-riding-profile.json`), JSON.stringify(profile)); await cdp.detach();
    };
    await now('standing'); await sleep(1); await shot('arriving'); await sleep(1.5); await shot('arriving'); await sleep(4.5); await shot('standing'); await sleep(7);
    await now('two fingers'); await m.move(W / 2, H * 0.55); await wheel(6, 0, 2); await sleep(1); await wheel(0, -5, 2.5); await sleep(1); await shot('two-fingers'); await wheel(0, 5, 2.5); await sleep(2);
    await now('pinch'); await k.down('Control'); await wheel(0, -3, 2); await wheel(0, 3, 2); await k.up('Control'); await sleep(2); await shot('pinch');
    await way('walk'); await sleep(4);
    await now('dragging'); for (const d of [420, -420, -420, 420]) { await drag(d, d / 6); await sleep(1); } await shot('dragging'); for (const d of [900, -900]) { const t = drag(d, 0, 1.1); await sleep(0.6); await shot('turning'); await t; }
    await now('walking');
    for (let i = 0; i < 5; i++) { await press(['KeyW'], 7); await drag(i % 2 ? -330 : 260); if (i % 2 === 0) await shot('walking'); }
    await now('riding'); await way('ride'); await sleep(10); await shot('riding'); await busy(() => press(['KeyW'], 12)); await shot('riding'); await press(['KeyW', 'KeyD'], 3); await press(['KeyW'], 8); await shot('riding');
    await now('flying'); await way('fly'); await sleep(5); await shot('flying'); await press(['KeyW'], 8); await drag(380, 60); await press(['KeyW', 'ShiftLeft'], 6); await shot('flying'); await press(['Space'], 4); await drag(-500, 80); await press(['KeyW'], 6); await shot('flying');
    await now('coming down'); await way('walk'); await sleep(1.5); await shot('landing'); await sleep(6); await shot('down'); await press(['KeyW'], 5);
    await now('standing after'); await sleep(12); await shot('after');
    const got = await within(60, page.evaluate(() => { const { by, stops, rows } = window.__pace; return { by, stops, rows, says: document.getElementById('status')?.textContent || undefined }; })), c = await card(page), parts_ = {};
    for (const [what, g] of Object.entries(got.by)) {
      const q = [...g].sort((x, y) => x - y), sum = q.reduce((x, y) => x + y, 0), rows = got.rows.filter((r) => r[0] === what);
      let way_ = 0;
      for (let i = 1; i < rows.length; i++) way_ += Math.hypot(rows[i][3] - rows[i - 1][3], rows[i][5] - rows[i - 1][5]);
      parts_[what] = { fps: +((1000 * q.length) / sum).toFixed(1), p95: Math.round(q[Math.floor(q.length * 0.95)]), worst: Math.round(q.at(-1)), stops: q.filter((x) => x > 250).length, worlds: rows.length ? rows.map((r) => r[11]).sort((x, y) => x - y)[rows.length >> 1] : undefined, sharp: rows.length ? rows.map((r) => r[10]).sort((x, y) => x - y)[rows.length >> 1] : undefined, metres: Math.round(way_), modes: [...new Set(rows.map((r) => r[2]))].join(' ') };
    }
    const under = got.rows.filter((r) => r[8] < -0.4).slice(0, 8), wet = got.rows.filter((r) => r[2] === 'walk' && r[9] > 1.2 && r[8] < 1).slice(0, 8);
    return { opened, there, says: got.says /* a card that gave up: the numbers are then those of an empty page */, parts: parts_, rides, under, wet, stops: got.stops.slice(world.whose ? -90 : 0, world.whose ? undefined : 60), rows: got.rows, shots, names, card: c, trouble, fell: c?.lost || trouble.some((l) => l.startsWith('THE CARD WAS LOST')) /* (a page that came back by itself has a card again) */ ? await fell(since) : undefined };
  } catch (e) {
    return { failed: String(e).slice(0, 400), shots, card: await card(page), trouble, fell: await fell(since) };
  } finally { await within(20, browser.close()).catch(() => {}); if (other) await within(20, other.close()).catch(() => {}); }
}

/** Runs in the page, before all of it: its clock and its frames in our hands, once they are asked for. Every frame of the screen is then a sixtieth of a second, however long it took to draw and to
 *  keep: what is torn for two of them is seen as it would be by whoever goes there, and no camera of ours holds it up. */
function clockwork() {
  const real = performance.now.bind(performance), ask = window.requestAnimationFrame.bind(window), drop = window.cancelAnimationFrame.bind(window);
  let held = false, at = 0, waiting = [], n = 1e6;
  performance.now = () => (held ? at : real());
  window.requestAnimationFrame = (f) => { if (!held) return ask(f); waiting.push([++n, f]); return n; };
  window.cancelAnimationFrame = (k) => { waiting = waiting.filter((w) => w[0] !== k); drop(k); };
  window.__clock = {
    hold() { at = real(); held = true; },
    step(ms = 1000 / 60) { at += ms; const w = waiting; waiting = []; for (const [, f] of w) f(at); },
    /** so many frames; the last `keep` of them come back as pictures, `crop`: [x, y, width, height], shares of the window */
    async go(n, keep, [x, y, w, h] = [0, 0, 1, 1], turn = 0) {
      const c = document.getElementById('view'), a = window.photocopy, got = [];
      for (let i = 0; i < n; i++) {
        if (turn) a.show.rig.yaw += turn;
        this.step();
        if (i >= n - keep) {
          const o = new OffscreenCanvas(Math.round(c.width * w), Math.round(c.height * h)); o.getContext('2d').drawImage(c, -Math.round(c.width * x), -Math.round(c.height * y));
          const u = new Uint8Array(await (await o.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()), e = a.camera.position; let s = '';
          for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
          got.push([btoa(s), [e.x, e.y, e.z].map((v) => +v.toFixed(2)), a.pieces?.told.worlds ?? null]);
        }
        await a.renderer.backend.device?.queue.onSubmittedWorkDone?.(); await new Promise((ok) => setTimeout(ok, 0));
      }
      return got;
    },
    /** the spot nearest to [x, z] where a wall is at arm's length all along the next nine metres that way, and the way is free */
    beside([x, z], yaw) {
      const a = window.photocopy, P = a.street.plan, D = a.show.rig.dir(yaw, 0); let best = null;
      for (let u = x - 90; u < x + 90; u += 1.5) for (let v = z - 90; v < z + 90; v += 1.5) for (const s of [1, -1]) {
        const far = Math.hypot(u - x, v - z); if (best && best[3] <= far) continue;
        let ok = true;
        for (let k = 0; ok && k <= 9; k += 1.5) { const p = u + D.x * k, q = v + D.z * k; ok = !P.solid(p, q) && !P.solid(p - D.z * s * 0.7, q + D.x * s * 0.7) && P.solid(p - D.z * s * 1.8, q + D.x * s * 1.8); }
        if (ok) best = [u, v, s, far];
      }
      return best;
    },
  };
}

/** Somebody on the move, and every frame of the screen kept: "film": [{"name": "windows", "mode": "walk", "beside": [x, z], "yaw": 200, "look": 20, "frames": 12}]. "beside" looks for the nearest spot with a
 *  wall at arm's length that way and turns "look" degrees toward it; "at": [x, z] is the spot itself. "mode": walk, ride or air ("up": metres). "turn": degrees a frame. "people": "all" has them walk. "lead": frames gone before the first is kept, "parts":
 *  so many such stretches, "query": switches of this film. Every frame is a sixtieth of a second to the page; `?pieces=3` has a world take three of them, as on a card that needs as long. */
async function film(world, engine) {
  const { browser, page, trouble } = await open('about:blank', true, LAPTOP, engine), shots = [], says = [];
  try {
    await page.addInitScript(clockwork);
    await page.goto(`${home}/?world=/worlds/${world.from ?? world.name}/&join=off${world.query ?? ''}`, { waitUntil: 'commit' });
    const t1 = performance.now();
    while (!(await within(60, page.evaluate(() => { const c = document.getElementById('cover'); return !!(window.photocopy?.open && window.photocopy.show) && (!c || 'gone' in c.dataset); })).catch(() => false))) { if (sec(t1) > 300) throw new Error('not open after five minutes'); await new Promise((ok) => setTimeout(ok, 500)); }
    {
      const [f] = world.film, at = await within(120, page.evaluate(async (f) => {
        const a = window.photocopy, rig = a.show.rig; let at = f.at, yaw = f.yaw ?? 0;
        if (f.beside) { const b = window.__clock.beside(f.beside, yaw); if (!b) return null; at = b; yaw += b[2] * (f.look ?? 0); }
        if (at) rig.set({ position: [at[0], a.street.footing(at[0], at[1], a.terrain.height(at[0], at[1]) + 1) + (f.up ?? 1.65), at[1]], yaw, pitch: f.pitch ?? 0, roll: 0, vfov: 45 }, f.mode === 'air' ? 'air' : 'walk');
        if (f.people) a.quality({ people: f.people });
        if (f.mode === 'ride') await Promise.race([a.show.mountUp(true), new Promise((ok) => setTimeout(ok, 40000))]);
        return [...rig.pos.toArray(), yaw];
      }, f));
      if (!at) throw new Error('there is no such spot');
      await new Promise((ok) => setTimeout(ok, (f.wait ?? 6) * 1000)); // (what is near comes in, and its shaders)
      await page.evaluate(() => window.__clock.hold());
      for (const k of f.keys ?? ['KeyW']) await page.keyboard.down(k);
      let i = 0;
      for (let part = 0; part < (f.parts ?? 1); part++) for (let left = f.lead ?? 20, keep = f.frames ?? 12; keep > 0;) {
        const some = Math.min(4, keep), got = await within(300, page.evaluate(([n, k, c, t]) => window.__clock.go(n, k, c, t), [left + some, some, f.crop, f.turn])); left = 0; keep -= some;
        for (const [b, ...where] of got) { const n = `${world.name}-${f.name}-${String(i++).padStart(2, '0')}.jpg`; await writeFile(join(out, n), Buffer.from(b, 'base64')); shots.push(n); says.push([n, ...where]); }
      }
      for (const k of f.keys ?? ['KeyW']) await page.keyboard.up(k);
    }
    return { shots, says, card: await card(page), trouble };
  } catch (e) {
    return { failed: String(e).slice(0, 400), shots, says, card: await card(page), trouble };
  } finally { await within(20, browser.close()).catch(() => {}); }
}

async function tell({ name, query }, what, engine, r) {
  said.push({ name, query, what, engine, ...r });
  console.log(`TOLD ${JSON.stringify(said.at(-1), (_, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v))}`);
  // (a world that fails is an answer and no fault of this machine's, so the job stays green: it would stand as a failed check on whatever pull request the branch has)
  await writeFile(join(out, `times-${part}.json`), JSON.stringify(said, null, 1));
}

const engines = ask.browsers ?? ['chrome'], mine = [...(ask.worlds ?? []), ...(ask.drafts ?? [])].filter((_, i) => i % parts === part - 1);
for (const its of mine) for (const query of its.queries ?? [its.query]) {
  const place = { ...its, query };
  if (place.at && place.way === 'globe') { for (const e of engines) await tell(place, 'globe', e, await globe(place, e)); continue; }
  if (place.at) { for (const e of engines) await tell(place, 'visit', e, await visit(place, e)); continue; }
  if (!(await stat(join(all, place.from ?? place.name, 'world.json')).catch(() => null))) { await tell(place, 'build', null, { failed: 'it was not built: see the job of its name' }); continue; }
  if (place.views?.length) { const r = await draw(place); await tell(place, 'draw', 'chrome', r); }
  for (const query of place.opens ?? []) for (const e of engines) await tell({ name: place.name, query }, 'open', e, await opens(place, e, query));
  if (place.first) for (const e of engines) await tell(place, 'first', e, await first(place, e));
  if (place.stay) for (const e of engines) await tell(place, 'stay', e, await stay(place, e));
  if (place.film) for (const e of engines) for (const f of place.film) await tell({ ...place, query: `${query ?? ''}${f.query ?? ''}` }, `film ${f.name}`, e, await film({ ...place, query: `${query ?? ''}${f.query ?? ''}`, film: [f] }, e));
  if (place.time) for (const e of engines) await tell(place, 'time', e, await time(place, e));
}
// "tests": ["whereabouts-card.mjs --many 40000"]: tests of the repository's own that need a real card
for (const t of part === 1 ? ask.tests ?? [] : []) {
  const [file, ...rest] = t.split(' ');
  if (!/^[a-z-]+\.mjs$/.test(file) || rest.some((w) => !/^[\w-]+$/.test(w))) throw new Error(`no such test: ${t}`);
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', `tests/${file}`, ...rest], { encoding: 'utf8', timeout: 300000 });
  await tell({ name: t }, 'test', null, { ok: r.status === 0, said: `${r.stdout}${r.stderr}`.slice(-3000) });
}
server.close();
process.exit();
