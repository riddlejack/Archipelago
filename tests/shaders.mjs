// Does every shader of a world work on a real graphics card? WebGL, which the robot visitor draws with, forgives what WebGPU
// refuses: a name its language keeps for itself, a seventeenth picture in one pass. Then the thing is simply not drawn.
// The world is opened on a card that draws nothing (mock-gpu.js) and looked at from its photos and all round, on foot and from the
// air, by day, dusk and night, in snow and in rain, and from a bicycle. Every pipeline it asked for is then made for real by Chrome's own WebGPU, in software, with no more
// allowed than WebGPU promises on every machine.
//   node tests/shaders.mjs valley.html [more.html ...]          worlds saved as one file
//   VIEWER=http://localhost:5199 node tests/shaders.mjs worlds/gate       a folder, by the viewer's own server (PHOTOCOPY_FS=1)
//   WITH='&temporal=off' adds switches; -v names each pipeline
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2), loud = args.includes('-v'), worlds = args.filter((a) => !a.startsWith('-'));
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) {
  for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }
}
const executablePath = process.env.CHROME || undefined, mock = readFileSync(new URL('./mock-gpu.js', import.meta.url), 'utf8');

/** All the pipelines a world asks for, each once. */
async function asked(world) {
  const browser = await pw.chromium.launch({ executablePath }), page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.setDefaultTimeout(240000);
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(e.stack?.slice(0, 400) ?? String(e)));
  await page.addInitScript(mock);
  const at = world.endsWith('.html') ? `file://${resolve(world)}?hold&show` : `${process.env.VIEWER}/?world=/@fs${resolve(world)}/&hold&show`;
  await page.goto(at + (process.env.WITH ?? ''), { waitUntil: 'commit' });
  await page.waitForFunction(() => window.photocopy?.ready || document.getElementById('status')?.textContent);
  if (!(await page.evaluate(() => window.photocopy?.ready))) {
    trouble.push(`it did not open: ${await page.evaluate(() => document.getElementById('status').textContent)}`);
    await browser.close();
    return { pipes: [], trouble };
  }
  await page.evaluate(() => window.photocopy.all?.());
  const pipes = await page.evaluate(async () => {
    const a = window.photocopy, c = a.camera, H = 3600e3, t0 = Date.parse(a.doc.time.utc), noon = t0 - (t0 % (24 * H)) + (12 - a.doc.anchor.lon / 15) * H;
    const frame = () => new Promise((r) => requestAnimationFrame(r)), draw = async (n = 1) => { for (let i = 0; i < n; i++) { await frame(); a.draw(); } };
    const look = async (x, up, z, yaw, dip) => {
      c.position.set(x, a.terrain.height(x, z) + up, z);
      c.lookAt(x + Math.sin(yaw) * 10, c.position.y - dip, z - Math.cos(yaw) * 10);
      c.updateMatrixWorld();
      await draw();
    };
    for (const d of a.doc.photos ?? []) { await a.stand(d); await draw(2); }
    const spots = [[0, 0], ...(a.doc.views ?? []).slice(0, 4).map((v) => [v.x, v.z])];
    // and a few steps from a parked car, which is drawn up close by shaders of its own
    const car = (a.doc.bays ?? []).find((b) => b[3] > 0);
    for (const when of [null, noon, noon + 6.5 * H, noon + 12 * H]) {
      if (when !== null) a.time(when);
      for (const [x, z] of when === null ? spots : spots.slice(0, 2)) for (let q = 0; q < 4; q++) await look(x, 1.7, z, (q * Math.PI) / 2, 0);
      if (car) for (const off of [6, 30, 90]) await look(car[0] + off, 1.7, car[1] - 2, -Math.PI / 2, 0.5);
      // and right beside a few of its animals, some of which are drawn from close by as bodies of their own
      for (const b of a.life?.roll.filter((q) => q.how === 'on foot').slice(0, 6) ?? []) { const [x, , z] = a.life.visit(b.name, a.clock).at; await look(x + 1.6, 1.2, z, -Math.PI / 2, 2); }
      await look(0, 60, 0, 0, 3);
      await look(0, 900, 0, 2, 9);
    }
    // snow on everything, then a downpour; and off on a bicycle through it
    const record = { temperature_2m: -2, relative_humidity_2m: 90, precipitation: 4, cloud_cover: 100, cloud_cover_low: 100, cloud_cover_mid: 100, cloud_cover_high: 100, wind_speed_10m: 4, wind_direction_10m: 200, visibility: 6000 };
    const hour = (h) => ({ rain: 0, snowfall: 0, deep: 0, things: 0, twigs: 0, paved: 0, road: 0, wet: 1, haze: 1e-4, drops: 5e-5, air: null, high: 10, out: 0.6, sit: 0, record, folk: { feels: -5, wind: 4, wet: 0.5, sun: 0, snow: false }, ...h });
    const winter = Date.UTC(new Date(t0).getUTCFullYear(), a.doc.anchor.lat > 0 ? 0 : 6, 20, 12) - (a.doc.anchor.lon / 15) * H;
    const [snow, rain] = [hour({ snowfall: 3, deep: 0.2, things: 1, twigs: 1, paved: 0.7, road: 0.4, folk: { feels: -5, wind: 4, wet: 0, sun: 0, snow: true } }), hour({ rain: 6, record: { ...record, temperature_2m: 9 } })];
    for (const h of [snow, rain]) {
      await a.date(winter, { has: () => true, at: (ms) => ({ ...h, ms }) });
      for (let q = 0; q < 4; q++) await look(...[spots.at(-1)[0], 1.7, spots.at(-1)[1]], (q * Math.PI) / 2, 0);
      await look(0, 60, 0, 0, 3);
    }
    if (a.show && a.doc.streets?.length) { void a.show.mountUp(true); await draw(90); if (!a.show.ride.on) throw new Error('nobody got on the bicycle'); }
    await draw(3);
    return [...new Set(window.__gpu.pipes)];
  });
  await browser.close();
  return { pipes: pipes.map((p) => JSON.parse(p)), trouble };
}

/** Bytes of the variables a shader keeps for all of its functions. WebGPU allows 8192 (`PRIVATE`). Chrome lets more pass and Safari doesn't (viewer/src/lets.ts). */
const PRIVATE = 8192, ROOM = { vec2: [8, 8], vec3: [16, 12], vec4: [16, 16], mat2x2: [8, 16], mat3x3: [16, 48], mat4x4: [16, 64] };
function kept(code) {
  const structs = new Map([...code.matchAll(/struct (\w+) \{([^}]*)\}/g)].map((m) => [m[1], [...m[2].replace(/@\w+\s*(\([^)]*\))?/g, '').matchAll(/\w+\s*:\s*([\w<>, ]+?)\s*(?:,\s*\n|;|\n|$)/g)].map((x) => x[1])]));
  const room = (type) => {
    const list = /^array<\s*(.+?)\s*,\s*(\d+)u?\s*>$/.exec(type.trim()), name = type.trim().replace(/<.*|(?<=^(vec|mat)\d(x\d)?)[fiuh]$/g, '');
    if (list) { const [a, n] = room(list[1]); return [a, Math.ceil(n / a) * a * Number(list[2])]; }
    if (!structs.has(name)) return ROOM[name] ?? [4, 4];
    let widest = 4, n = 0;
    for (const t of structs.get(name)) { const [a, k] = room(t); widest = Math.max(widest, a); n = Math.ceil(n / a) * a + k; }
    return [widest, Math.ceil(n / widest) * widest];
  };
  return [...code.matchAll(/var\s*<private>\s*\w+\s*:\s*([^;=]+)[;=]/g)].reduce((n, m) => n + room(m[1])[1], 0);
}

/** Make them, and say what is refused. */
async function make(page, pipes) {
  return page.evaluate(async (pipes) => {
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] }), bad = [];
    let lost = null;
    device.lost.then((l) => { lost = l.message || l.reason; });
    const one = async (d) => {
      const what = d.label || (d.compute ? 'a compute pass' : 'a pipeline'), say = [];
      device.pushErrorScope('validation');
      const made = new Map(), module = async (code, stage) => {
        if (made.has(code)) return made.get(code);
        const m = device.createShaderModule({ code });
        made.set(code, m);
        for (const e of (await m.getCompilationInfo()).messages) if (e.type === 'error') say.push(`${stage} line ${e.lineNum}: ${e.message}\n      ${code.split('\n')[e.lineNum - 1]?.trim().slice(0, 240)}`);
        return m;
      };
      const stage = async (s, name) => s && { ...s, module: await module(s.module, name) };
      const made_ = { ...d, vertex: await stage(d.vertex, 'vertex'), fragment: await stage(d.fragment, 'fragment'), compute: await stage(d.compute, 'compute') };
      for (const k of ['vertex', 'fragment', 'compute']) if (!made_[k]) delete made_[k];
      made_.layout = d.layout ? device.createPipelineLayout({ bindGroupLayouts: d.layout.map((entries) => device.createBindGroupLayout({ entries })) }) : 'auto';
      if (!say.length) await (d.compute ? device.createComputePipelineAsync(made_) : device.createRenderPipelineAsync(made_)).catch((e) => say.push(e.message));
      const e = await device.popErrorScope();
      if (e && !say.length) say.push(e.message);
      if (say.length) bad.push(`${what}: ${say.slice(0, 3).join('\n    ').slice(0, 900)}`);
    };
    for (const d of pipes) { if (lost) { bad.push(`the card was lost: ${lost}`); break; } await one(d); }
    return bad;
  }, pipes);
}

// Chrome's software card answers to different switches from one build to the next
const soft = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'];
const vulkan = ['--enable-features=Vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface'];
let real, page, found = null;
// (CARD='--switch --switch' and CHANNEL=chrome or msedge: the card of the computer it runs on, as tools/windows does)
for (const args of process.env.CARD !== undefined ? [process.env.CARD.split(' ').filter(Boolean)] : [[...soft, ...vulkan], soft, [...soft, ...vulkan.slice(0, 2), '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]) {
  real = await pw.chromium.launch({ executablePath, channel: process.env.CHANNEL, args });
  page = await real.newPage();
  page.setDefaultTimeout(600000);
  await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<title>shaders</title>' }));
  await page.goto('http://localhost/');
  found = await page.evaluate(async () => (navigator.gpu ? !!(await navigator.gpu.requestAdapter()) : null));
  if (found) break;
  console.log(`     ${real.version()} gives ${found === null ? 'no WebGPU' : 'no card'} with ${args.join(' ')}`);
  await real.close();
}
if (!found) { console.log('BAD  this browser has no WebGPU to try them on'); process.exit(1); }
let worst = 0;
for (const world of worlds) {
  const t = Date.now(), { pipes, trouble } = await asked(world), t1 = Date.now(), bad = [...trouble, ...(await make(page, pipes))];
  let room = 0;
  for (const p of pipes) for (const k of ['vertex', 'fragment', 'compute']) {
    const n = p[k] ? kept(p[k].module) : 0;
    room = Math.max(room, n);
    if (n > PRIVATE) bad.push(`${p.label || 'a pipeline'}: the ${k} shader keeps ${n} bytes of variables, and Safari takes ${PRIVATE}`);
  }
  if (!pipes.length) bad.push('it asked for no pipeline at all');
  if (loud) for (const p of pipes) console.log('    ', p.label, (p.fragment?.module.match(/texture_\w+</g) ?? []).length, 'pictures');
  const most = Math.max(0, ...pipes.map((p) => (p.layout ?? []).flat().filter((e) => e.texture && e.visibility & 2).length));
  console.log(`${bad.length ? 'BAD ' : 'ok  '} ${world}: ${pipes.length} pipelines, ${bad.length} refused; at most ${most} of 16 pictures and ${room} of ${PRIVATE} bytes in one (${((t1 - t) / 1000).toFixed(0)} s to ask, ${((Date.now() - t1) / 1000).toFixed(0)} s to make)`);
  for (const b of bad) console.log(`  ${b}`);
  worst += bad.length;
}
await real.close();
process.exit(worst || !worlds.length ? 1 : 0);
