// The islands' emitters, headless (November 5, 2026; the design: docs/photography-run/SOUND-DESIGN-2026-11-05.md 4.2;
// the code: site/src/sound/space.ts, scenes/hallstatt-boat.ts, scenes/wyoming-emitters.ts). Muted, with autoplay
// allowed (the context runs as it does after a click carried from another page of the site), the sound tapped at the
// mix's end and measured by ffmpeg (EBU R128). Each emitter is measured alone (?emitters=solo plays the emitters
// without the island's bed) against the island's bed at its start view (?emitters=off), the camera put where the
// visitor would fly it (the engine's setPose):
//   Hallstatt's boat (its clock held cruising, ferry.ts's lab hold): silent from the start view; about 5 dB under the
//     bed 50 m off its hull, about 9.5 over it 10 m off, about 11 under it at 100 m, nothing past 250 m; on its deck
//     the deck's engine and the water along the hull, about 10 dB over the bed (the engine rules on board).
//   Wyoming's riders: their hooves from the start view as the file passes (about 8 dB under the bed) and quieter as it
//     walks off; over the bed beside them; nothing from high over the bend.
//   Wyoming's elk: grazing and a call from the herd beside a cow; the bull's bugle once when the eye is near him and he starts to walk (his
//     clock stepped over a walk's start, elk.ts hold), none with ?elkbugle=0.
//   The hand-over: no long task (80 ms or more) from the intro film's start to 3 s after the island is live, with the
//     emitters as without (Hallstatt and Wyoming, ?intro=film).
//   The tick's cost on the main thread (window.__soundEmitters()): its mean and longest.
//   node tools/sound/emitters-check.mjs <base-url> [only: a regexp over the checks' places]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { NO_DEVICE } from './no-device.mjs';

const [base, onlyArg] = process.argv.slice(2);
if (!base) throw new Error('usage: emitters-check.mjs <base-url> [only]');
const only = onlyArg ? new RegExp(onlyArg) : null;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const work = mkdtempSync(join(tmpdir(), 'emitters-check-'));
const results = [];
const check = (where, what, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${where.padEnd(12)} ${what}${detail ? `  (${detail})` : ''}`); };
const r1 = (v) => Math.round(v * 10) / 10;
const costs = [];

async function open(island, extra = '') {
  const b = await launch({ width: 1440, height: 900, dpr: 1, prefix: 'emitters-', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const { page } = b;
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `${NO_DEVICE}
try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}
window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
window.__phases = []; document.addEventListener('readystatechange', () => { if (window.__watching) return; window.__watching = true;
  new MutationObserver(() => { const h = document.documentElement; window.__phases.push([performance.now(), h.dataset.intro ?? '', 'live' in h.dataset]); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-intro', 'data-live'] }); });` });
  const ev = (x) => page.ev(x);
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${island}${extra}` });
  const t = Date.now();
  while (Date.now() - t < 120000 && (await ev(`'live' in document.documentElement.dataset && !!window.__sound && window.__sound.state().ctx === 'running'`)) !== true) await sleep(250);
  return { b, ev };
}

let caps = 0;
async function measure(ev, s) {
  const r = await ev(`(async () => {
    const m = window.__sound.mix(), c = m.ctx;
    const sp = c.createScriptProcessor(4096, 2, 2), z = c.createGain(); z.gain.value = 0;
    const L = [], R = []; let n = 0; const want = Math.round(${s} * c.sampleRate);
    await new Promise((done) => { sp.onaudioprocess = (e) => { if (n >= want) return; L.push(new Float32Array(e.inputBuffer.getChannelData(0))); R.push(new Float32Array(e.inputBuffer.getChannelData(1))); n += e.inputBuffer.length; if (n >= want) done(); }; m.out.connect(sp); sp.connect(z).connect(c.destination); });
    try { m.out.disconnect(sp); } catch (e) {} sp.disconnect(); z.disconnect();
    const pcm = new Int16Array(n * 2); let k = 0;
    for (let i = 0; i < L.length; i++) for (let j = 0; j < L[i].length; j++) { pcm[k++] = Math.max(-1, Math.min(1, L[i][j])) * 32767; pcm[k++] = Math.max(-1, Math.min(1, R[i][j])) * 32767; }
    const bytes = new Uint8Array(pcm.buffer); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { sr: c.sampleRate, b64: btoa(bin) };
  })()`);
  if (!r || r.__error) return null;
  const f = join(work, `cap-${caps++}.wav`);
  writeFileSync(f, wav(Buffer.from(r.b64, 'base64'), r.sr));
  const out = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-i', f, '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
  rmSync(f, { force: true });
  const tail = out.slice(out.lastIndexOf('Summary:'));
  const num = (x) => (x === undefined || x === '-inf' ? -Infinity : Number(x));
  const I = Math.max(-70, num(tail.match(/I:\s+(-?[\d.]+|-inf) LUFS/)?.[1]));
  let M = -Infinity;
  const S = [];
  for (const m of out.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)\s+S:\s*(-?[\d.]+|-inf)/g)) {
    if (Number(m[1]) >= 0.4) M = Math.max(M, num(m[2]));
    S.push([Number(m[1]), num(m[3])]);
  }
  return { I, M: Math.max(-70, M), S };
}
const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : -Infinity; };
const look = (x, z, tx, tz) => (Math.atan2(-(tx - x), -(tz - z)) * 180) / Math.PI;
const pose = (ev, eye, at, pitch = -5) => ev(`window.__island.handle.setPose(${JSON.stringify({ eye, heading: look(eye[0], eye[2], at[0], at[2]), pitch })})`);
async function bedOf(island, extra = '') {
  const { b, ev } = await open(island, '&emitters=off' + extra);
  await sleep(4000);
  const L = await measure(ev, 8);
  await b.close();
  return L.I;
}
const keepCost = async (ev, name) => { const c = await ev(`window.__soundEmitters && window.__soundEmitters()[${JSON.stringify(name)}]?.cost`); if (c) costs.push([name, c]); };

// ---- Hallstatt's boat
if (!only || only.test('hallstatt')) {
  const bed = await bedOf('high-places');
  console.log(`hallstatt's bed at its start view: I ${r1(bed)} LUFS`);
  const { b, ev } = await open('high-places', '&emitters=solo');
  await sleep(2500);
  const em = () => ev(`window.__soundEmitters()['hallstatt boat']`);
  {
    const L = await measure(ev, 4);
    const s = await em();
    check('hallstatt', 'the boat is silent from the start view', L.I <= -60 && s.rows.every((r) => !r.on), `I ${r1(L.I)}; ${s.boat.dHull} m from the hull`);
  }
  await ev(`window.__ferry.hold(120)`);
  await sleep(400);
  const p = await ev(`window.__ferry.world()`);
  await ev(`window.__ferry.hold(121)`);
  await sleep(300);
  const q = await ev(`window.__ferry.world()`);
  await ev(`window.__ferry.hold(120)`);
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]), bx = (q[0] - p[0]) / l, bz = (q[2] - p[2]) / l;
  const off = async (d) => { await pose(ev, [p[0] - bz * (d + 2.6), 3, p[2] + bx * (d + 2.6)], p); await sleep(1800); return measure(ev, 5); };
  const near = await off(10), mid = await off(50), far = await off(100), farther = await off(200), gone = await off(300);
  check('hallstatt', '10 m off the hull: the engine about 9.5 dB over the bed (6 to 13)', near.I - bed >= 6 && near.I - bed <= 13, `${r1(near.I - bed)} dB`);
  check('hallstatt', '50 m off: a hum under the bed (-9 to -1 dB)', mid.I - bed >= -9 && mid.I - bed <= -1, `${r1(mid.I - bed)} dB`);
  check('hallstatt', '100 m off: faint (-15 to -7 dB), quieter than at 50', far.I - bed >= -15 && far.I - bed <= -7 && far.I < mid.I - 3, `${r1(far.I - bed)} dB`);
  check('hallstatt', '200 m off: quieter still; 300 m off: nothing', farther.I < far.I - 3 && gone.I <= -60, `${r1(farther.I - bed)} dB; 300 m I ${r1(gone.I)}`);
  await pose(ev, [p[0], 3, p[2]], [p[0] + bx * 10, 0, p[2] + bz * 10], -3);
  await sleep(1800);
  const deck = await measure(ev, 5);
  const s = await em();
  const on = Object.fromEntries(s.rows.map((r) => [r.name, r.on]));
  // (November 6, Q9: about 12 dB over the lake's bed where the boat is, so about 15 over the start view's, which the zones'
  // fixes left quieter than the lake)
  check('hallstatt', 'on deck: the engine through the deck and the water along the hull, about 15 dB over the start view\'s bed, the engine ruling (11 to 18)', s.boat.board === 1 && on['boat deck'] && on['boat hull'] && deck.I - bed >= 11 && deck.I - bed <= 18, `${r1(deck.I - bed)} dB; ${JSON.stringify(s.boat)}`);
  await keepCost(ev, 'hallstatt boat');
  await b.close();
}

// ---- Wyoming's riders and elk
if (!only || only.test('wyoming')) {
  const bed = await bedOf('wyoming');
  console.log(`wyoming's bed at its start view: I ${r1(bed)} LUFS`);
  {
    const { b, ev } = await open('wyoming', '&emitters=solo');
    const st = () => ev(`window.__soundEmitters().wyoming`);
    let s;
    for (let i = 0; i < 80; i++) { s = await st(); if (s?.riders?.t >= 2) break; await sleep(250); }
    const t0 = s?.riders?.t ?? 0;
    const L = await measure(ev, 40);
    const s2 = await st();
    // S (3 s) through the pass: its first 12 s (the file round the bend, about 30 m off) against its last 8 (40 m off and going)
    const pass = median(L.S.filter(([t]) => t >= 3 && t <= 12).map((x) => x[1])), away = median(L.S.filter(([t]) => t >= 32).map((x) => x[1]));
    // (the hooves 5 dB up from November 6, Q9: -8.5 dB as they passed before, -3.4 after)
    check('wyoming', 'the riders from the start view as they pass: hooves under the bed (-10 to -1 dB)', pass - bed >= -10 && pass - bed <= -1, `${r1(pass - bed)} dB from island t ${t0}`);
    check('wyoming', '... and quieter as they walk off', away < pass - 1.5, `${r1(away - bed)} dB at the end, ${s2.riders.nearest} m`);
    const h = await ev(`(() => { for (const i of [2, 3, 1, 4, 0, 5]) { const p = window.__riders.where(i); if (p) return p.toArray(); } return null; })()`);
    if (h) {
      await pose(ev, [h[0] + 5, h[1] + 2.2, h[2] + 2], h, -10);
      await sleep(1500);
      const N = await measure(ev, 6);
      check('wyoming', 'beside the riders: their hooves over the bed', N.I - bed >= 0 && N.I - bed <= 12, `${r1(N.I - bed)} dB; ${JSON.stringify((await st()).riders)}`);
    } else check('wyoming', 'a rider on the trail to stand beside', false);
    const k = await ev(`window.__elk.where(0).toArray()`);
    await pose(ev, [k[0] + 5, k[1] + 1.7, k[2]], k, -8);
    await sleep(3500);
    const G = await measure(ev, 6);
    const sg = await st();
    const grazing = sg.rows.find((r) => r.name === 'elk grazing');
    check('wyoming', 'beside a grazing cow: grass torn and chewed (-12 to +4 dB), and a call from the herd within 9 s', grazing?.on && G.I - bed >= -12 && G.I - bed <= 4 && sg.elk.mews >= 1, `${r1(G.I - bed)} dB; ${grazing?.d} m; ${sg.elk.mews} calls`);
    await pose(ev, [k[0], 700, k[2] + 300], k, -60);
    await sleep(3000);
    const U = await measure(ev, 5);
    const su = await st();
    check('wyoming', 'high over the bend: no riders, no elk', U.I <= -60 && su.riders.heard === 0 && su.rows.every((r) => !r.on), `I ${r1(U.I)}`);
    await keepCost(ev, 'wyoming');
    await b.close();
  }
  for (const off of [false, true]) {
    const { b, ev } = await open('wyoming', '&emitters=solo' + (off ? '&elkbugle=0' : ''));
    await sleep(3000);
    const k = await ev(`window.__elk.where(4).toArray()`);
    await pose(ev, [k[0] + 40, k[1] + 3, k[2] + 10], k, -4);
    await sleep(4500);
    await ev(`window.__elk.hold(38.4)`);
    await sleep(1200);
    const cap = measure(ev, 10);
    await ev(`window.__elk.hold(39.6)`);
    const L = await cap;
    await ev(`window.__elk.hold(null)`);
    const s = await ev(`window.__soundEmitters().wyoming.elk`);
    if (off) check('wyoming', '?elkbugle=0: no bugle as the bull starts to walk 40 m off', s.bugles === 0, JSON.stringify(s));
    else check('wyoming', 'the bull bugles as he starts to walk, the eye 40 m off: heard over the bed (0 to 12 dB, loudest moment)', s.bugles === 1 && L.M - bed >= 0 && L.M - bed <= 12, `${r1(L.M - bed)} dB; ${JSON.stringify(s)}`);
    await b.close();
  }
}

// ---- Wyoming's eagle (November 6; islands/wyoming/eagle.ts START, sound/scenes/wyoming-emitters.ts WY.eagleAt): from
// the start view, its clock set 1.5 s before its call in its circle over the water (loop time 51, 89 m off), a call is
// heard over the bed at its loudest moment; and none from high over the bend (its reach is 500 m).
if (!only || only.test('wyoming-eagle')) {
  const bed = await bedOf('wyoming');
  const { b, ev } = await open('wyoming', '&emitters=solo');
  const st = () => ev(`window.__soundEmitters().wyoming`);
  await sleep(3000);
  await ev(`window.__eagle.phase(49.5)`);
  const E = await measure(ev, 5);
  const se = await st();
  check('wyoming-eagle', 'the eagle circling over the water from the start view: its call over the bed (loudest moment 0 to +12 dB)', se.eagle.calls >= 1 && E.M - bed >= 0 && E.M - bed <= 12, `${r1(E.M - bed)} dB loudest, ${r1(E.I - bed)} dB over the 5 s; ${JSON.stringify(se.eagle)}`);
  await b.close();
}

// ---- Q9 (November 6): each moving thing against the bed where it is heard, not the start view's (Jack, November 5,
// late night: the boat "I can barely hear it even when I'm right next to it. The dominant sound when I put the person or
// the camera inside of the boat is still the birds chirping"; the riders "Even when I zoom my camera into right beneath
// the hooves of the horses as they're walking, I can barely hear anything"; the elk "When I go right next to the elk and
// they're eating, there's no sound of them eating or munching grass when they choose to. When they move, there's no
// sound"). The same pose twice: the emitters alone (?emitters=solo) and the bed alone (?emitters=off, the zones where
// the island has them).
if (!only || only.test('q9')) {
  const twice = async (island, extra, setup, secs = 6) => {
    const out = {};
    for (const [k, e] of [['solo', '&emitters=solo'], ['bed', '&emitters=off']]) {
      const { b, ev } = await open(island, e + extra);
      await sleep(2500);
      const info = await setup(ev);
      await sleep(2000);
      out[k] = await measure(ev, secs);
      out[k].info = info;
      out[k].em = await ev(`window.__soundEmitters && window.__soundEmitters()`);
      await b.close();
    }
    return out;
  };
  // the boat, on deck as it crosses (its clock held cruising)
  {
    const deck = async (ev) => {
      await ev(`window.__ferry.hold(120)`); await sleep(400);
      const p = await ev(`window.__ferry.world()`); await ev(`window.__ferry.hold(121)`); await sleep(300);
      const q = await ev(`window.__ferry.world()`); await ev(`window.__ferry.hold(120)`);
      const l = Math.hypot(q[0] - p[0], q[2] - p[2]), bx = (q[0] - p[0]) / l, bz = (q[2] - p[2]) / l;
      await pose(ev, [p[0], 3, p[2]], [p[0] + bx * 10, 0, p[2] + bz * 10], -3);
      return p.map(Math.round);
    };
    const r = await twice('high-places', '', deck);
    check('q9', 'Hallstatt, on deck: the boat 6 dB or more over the bed there (the engine rules)', r.solo.I - r.bed.I >= 6, `boat ${r1(r.solo.I)}, bed ${r1(r.bed.I)} LUFS: ${r1(r.solo.I - r.bed.I)} dB at ${JSON.stringify(r.solo.info)}; ${JSON.stringify(r.solo.em?.['hallstatt boat']?.boat)}`);
  }
  // the riders: beside the file, and under a horse's hooves
  {
    let at = null;
    const by = (dx, up) => async (ev) => {
      if (!at) { for (let i = 0; i < 40 && !at; i++) { at = await ev(`(() => { for (const i of [2, 3, 1, 4, 0, 5]) { const p = window.__riders.where(i); if (p) return p.toArray(); } return null; })()`); if (!at) await sleep(250); } }
      if (!at) return null;
      await pose(ev, [at[0] + dx, at[1] + up, at[2] + 1], at, -12);
      return at.map(Math.round);
    };
    const beside = await twice('wyoming', '&elkbugle=0', by(5, 2.2), 5);
    at = null;
    const under = await twice('wyoming', '&elkbugle=0', by(1.5, 0.8), 4);
    check('q9', 'Wyoming, 5 m beside the riders: the hooves 3 dB or more over the bed there (clearly heard)', beside.solo.I - beside.bed.I >= 3, `hooves ${r1(beside.solo.I)}, bed ${r1(beside.bed.I)}: ${r1(beside.solo.I - beside.bed.I)} dB at ${JSON.stringify(beside.solo.info)}`);
    check('q9', 'Wyoming, under a horse: the hooves 8 dB or more over the bed', under.solo.I - under.bed.I >= 8, `${r1(under.solo.I - under.bed.I)} dB; peak ${r1(under.solo.M)} against ${r1(under.bed.M)}`);
  }
  // the elk: beside a grazing cow, and beside the bull as he walks (his clock held in his walk)
  {
    const cow = async (ev) => { const k = await ev(`window.__elk.where(0).toArray()`); await pose(ev, [k[0] + 4, k[1] + 1.7, k[2]], k, -10); return k.map(Math.round); };
    const g = await twice('wyoming', '&elkbugle=0', cow, 6);
    check('q9', 'Wyoming, 4 m from a grazing cow: her chewing heard (no more than 3 dB under the bed there)', g.solo.I - g.bed.I >= -3, `grazing ${r1(g.solo.I)}, bed ${r1(g.bed.I)}: ${r1(g.solo.I - g.bed.I)} dB`);
    // the first cow walks from 158.3 s to 175.2 on the loop (data/elk.json: 7.4 s, 1.8 and 7.6, 13.6 m); her clock is
    // stepped a tenth of a second every 100 ms from 158.6, as it runs (a clock held still stops the elk's sound source:
    // elk.ts sends their places only when the time moves), and the eye stands 5 m off where she is at 162 s
    const walking = async (ev) => {
      await ev(`window.__elk.hold(162)`); await sleep(300);
      const k = await ev(`window.__elk.where(0).toArray()`);
      await ev(`(() => { let T = 158.6; clearInterval(window.__q9walk); window.__elk.hold(T); window.__q9walk = setInterval(() => window.__elk.hold(T += 0.1), 100); })()`);
      await pose(ev, [k[0] + 4, k[1] + 1.7, k[2] + 3], k, -10);
      return k.map(Math.round);
    };
    const w = await twice('wyoming', '&elkbugle=0', walking, 5);
    // (the herd's other cows graze 5 to 10 m from her, so the emitters' whole has their chewing in it too: her steps are
    // counted, and their loudest moments read against the bed's)
    const steps = w.solo.em?.wyoming?.elk?.steps ?? 0;
    check('q9', 'Wyoming, 5 m from a cow as she walks: her hooves heard (8 steps or more in the 5 s, the loudest moment 3 dB or more over the bed\'s)', steps >= 8 && w.solo.M - w.bed.M >= 3, `${steps} steps; walking ${r1(w.solo.I)}, bed ${r1(w.bed.I)}: ${r1(w.solo.I - w.bed.I)} dB, peak ${r1(w.solo.M - w.bed.M)} at ${JSON.stringify(w.solo.info)}; ${JSON.stringify(w.solo.em?.wyoming?.elk)}`);
  }
}

// ---- THE ZONES (November 6, 2026; scenes/zones.ts and each island's <island>-zones.ts): each island's bed laid by where
// the eye is (the default; ?zones=off the bed as it was). Its start view against the bed as it was (within 2 dB: default-check holds it to -34..-23);
// then the eye put in each zone (the spots found in the island's own field, site/public/_sound/<island>-field.bin) and
// the bed measured there (emitters off), and each layer's level read (window.__soundZones()).
const fieldOf = (id) => {
  const b = readFileSync(join(ROOT, 'site', 'public', '_sound', `${id}-field.bin`));
  const n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString('utf8')), d = b.subarray(4 + n);
  const cell = (i, j) => { const k = (j * h.nx + i) * h.ch; return { x: h.x0 + i * h.cell, z: h.z0 + j * h.cell, shore: (d[k] - 128) * h.step, canopy: d[k + 1] / 255, brink: d[k + 2] * h.step, crowd: d[k + 3] / 255 }; };
  /** the cell that best meets `want` (a score; null where it does not qualify), kept `edge` cells in from the side */
  const best = (want, edge = 3) => { let top = null, sc = -Infinity; for (let j = edge; j < h.nz - edge; j++) for (let i = edge; i < h.nx - edge; i++) { const c = cell(i, j), v = want(c); if (v != null && v > sc) { sc = v; top = c; } } return top; };
  return { h, cell, best };
};
const zonesOf = (ev, id) => ev(`window.__soundZones && window.__soundZones()[${JSON.stringify(id)}]`);
/** Pose the eye at a spot (`y` over the ground there, or over the water), wait, measure; with the zones' state. */
async function spot(ev, id, c, y, look, secs = 4) {
  const g = await ev(`(() => { const c = __island.handle.ctx; return Math.max(c.heightAt(${c.x}, ${c.z}), c.water ? c.water.level : -1e9); })()`);
  await pose(ev, [c.x, g + y, c.z], look ?? [c.x + 50, g, c.z - 50], -4);
  await sleep(2200);
  const L = await measure(ev, secs);
  return { I: L.I, M: L.M, z: await zonesOf(ev, id) };
}
const lay = (z, k) => z?.layers?.[k]?.g ?? 0;
const ZONED_IDS = ['high-places', 'sand-to-sea', 'holy-cities', 'australia', 'abisko', 'wyoming'];

if (!only || only.test('zones-hallstatt')) {
  const id = 'high-places', F = fieldOf(id);
  // (the bed as it was: ?zones=off)
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&emitters=off&bells=0');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id), pose0 = await ev(`window.__island.handle.pose()`);
  // (the island's trim, after the ceiling: the layers' levels below are read in the design's units, before it; and a
  // layer as the ceiling found it, before the ceiling turned the sum down: for comparing the air on the water and land)
  const TR = 10 ** ((z0?.trimDb ?? 0) / 20);
  const pre = (z, k) => lay(z, k) / (z?.ceiling ? 10 ** ((z.ceiling.after - z.ceiling.overStart) / 20) : 1);
  console.log(`hallstatt zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0?.at)} ${JSON.stringify(z0?.ceiling)} ${JSON.stringify(z0?.layers)}`);
  // (November 6, zones-fixes: a few dB under the bed as it was, Jack's "the birds should be a little bit quieter")
  check('zones-hall', 'the start view 1.5 to 6 dB under the bed as it was, inside the band (-34 to -23)', old - S0.I >= 1.5 && old - S0.I <= 6 && S0.I >= -34 && S0.I <= -23, `${r1(S0.I - old)} dB; ${r1(S0.I)} LUFS`);
  const town = F.best((c) => (c.shore > 30 && c.shore < 160 ? c.crowd : null));
  const edge = F.best((c) => (c.shore >= 0 && c.shore <= 12 && c.crowd > 0.05 ? -Math.abs(c.shore - 4) / 10 + c.crowd : null));
  const lake = F.best((c) => (c.shore < 0 ? -c.shore : null), 12);
  const forest = F.best((c) => (c.shore > 200 && c.crowd < 0.02 ? c.canopy - Math.abs(c.shore - 400) / 4000 : null));
  const peak = F.best((c) => (c.shore > 300 ? -c.canopy * 100 + c.shore / 100 + 0 : null));
  // (8 s each: the dawn chorus swings by 3 dB or more between 4 s windows; zones-fixes-2's two runs read the waterline
  // 3 dB apart on the same levels)
  const W = await spot(ev, id, edge, 1.6, [edge.x + 40, 0, edge.z + 40], 8);
  const O = await spot(ev, id, lake, 5, undefined, 8);
  const T = await spot(ev, id, forest, 2, undefined, 8);
  const G = await spot(ev, id, town, 2);
  const U = await spot(ev, id, town, 900);
  check('zones-hall', 'by the water in the town: the lapping (within 25 m of the edge), the bed up on the start view (0 to 6 dB), under -23', lay(W.z, 'lap') > 0.05 * TR && W.I - S0.I >= 0 && W.I - S0.I <= 6 && W.I <= -23, `${r1(W.I - S0.I)} dB, ${r1(W.I)} LUFS; lap ${lay(W.z, 'lap')} (chorus ${lay(W.z, 'chorus')}, gardens ${lay(W.z, 'gardens')}; trim ${r1(TR)}); ${JSON.stringify(W.z?.at)} ${JSON.stringify(W.z?.ceiling)}`);
  check('zones-hall', 'over the open lake: no lapping, the shores faint (6 dB or more under the edge), the air a third of the land\'s', lay(O.z, 'lap') === 0 && O.I < W.I - 6 && pre(O.z, 'air') < pre(G.z, 'air') * 0.4, `${r1(O.I - S0.I)} dB from the start view, ${r1(O.I - W.I)} from the edge; air before the ceiling ${r1(pre(O.z, 'air') * 1000) / 1000} (town ${r1(pre(G.z, 'air') * 1000) / 1000}); ${JSON.stringify(O.z?.at)}`);
  check('zones-hall', 'in the forest: the chorus all round, louder than over the lake (6 dB or more), no lapping, at most 6 dB over the start view and under -23', lay(T.z, 'lap') === 0 && T.I - O.I >= 6 && T.I - S0.I <= 6 && T.I <= -23 && lay(T.z, 'chorus') > lay(O.z, 'chorus') * 2, `${r1(T.I - O.I)} dB over the lake, ${r1(T.I - S0.I)} over the start view (${r1(T.I)} LUFS); ${JSON.stringify(T.z?.at)}`);
  check('zones-hall', 'in the town: the gardens\' birds', lay(G.z, 'gardens') > 0.05 * TR, `gardens ${lay(G.z, 'gardens')}; ${JSON.stringify(G.z?.at)}`);
  check('zones-hall', '900 m over the town: the wind of altitude, the valley faint', lay(U.z, 'high') > 0.2 * TR && lay(U.z, 'chorus') < lay(G.z, 'chorus') / 3 && lay(U.z, 'gardens') < 0.01 * TR, `high ${lay(U.z, 'high')}, chorus ${lay(U.z, 'chorus')}`);
  // directional: 60 m out on the water off the town's edge, looking along the shore: the chorus from one side
  {
    const out = F.best((c) => (c.shore < -50 && c.shore > -80 ? -Math.hypot(c.x - edge.x, c.z - edge.z) : null));
    const g = 0;
    // facing along the shore: the shore's direction is across the eye (the field's slope)
    const dx = edge.x - out.x, dz = edge.z - out.z, l = Math.hypot(dx, dz);
    await pose(ev, [out.x, g + 3, out.z], [out.x - dz / l * 50, 0, out.z + dx / l * 50], -2);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-hall', '60 m out from the town, looking along the shore: the shore\'s chorus from its side (pan 0.4 or more)', Math.abs(z.layers.chorus.pan) >= 0.4, `pan ${z.layers.chorus.pan}; ${JSON.stringify(z.at)}`);
  }
  // ONE HEIGHT CURVE (zones-fixes, site-r8a): 300 m up, 15 m over the water and 15 m over the land across the same edge,
  // the chorus within 1.5 dB (until November 6 a 5 to 17 dB step: 700 m over the water, 120 m over the land)
  {
    const sh = F.best((c) => (Math.abs(c.shore) <= F.h.step && c.crowd < 0.05 ? c.canopy - Math.abs(c.shore) / 100 : null), 8);
    const i = Math.round((sh.x - F.h.x0) / F.h.cell), j = Math.round((sh.z - F.h.z0) / F.h.cell);
    const gx = F.cell(i + 1, j).shore - F.cell(i - 1, j).shore, gz = F.cell(i, j + 1).shore - F.cell(i, j - 1).shore, l = Math.hypot(gx, gz) || 1;
    const lv = await ev(`__island.handle.ctx.water ? __island.handle.ctx.water.level : 0`);
    const at = async (k) => { await pose(ev, [sh.x + gx / l * k, lv + 300, sh.z + gz / l * k], [sh.x + gx / l * k + 50, lv, sh.z + gz / l * k - 50], -10); await sleep(2200); return zonesOf(ev, id); };
    const wet = await at(-15), dry = await at(15);
    const step = 20 * Math.log10(Math.max(1e-6, lay(wet, 'chorus')) / Math.max(1e-6, lay(dry, 'chorus')));
    check('zones-hall', '300 m up across the shore: the chorus within 1.5 dB over the water and over the land (one height curve)', Math.abs(step) <= 1.5, `${r1(step)} dB; water ${lay(wet, 'chorus')} ${JSON.stringify(wet?.at)}, land ${lay(dry, 'chorus')} ${JSON.stringify(dry?.at)}`);
  }
  // UNDER THE WATER (zones-fixes, site-x6a): 6 m under the open lake against 4 m over it: the air's layers 12 dB or more
  // down and dark, no wind; the boat's propeller from across the lake
  {
    const lv = await ev(`__island.handle.ctx.water ? __island.handle.ctx.water.level : 0`);
    await pose(ev, [lake.x, lv + 4, lake.z], [lake.x + 50, lv, lake.z - 50], -4);
    await sleep(2200);
    const A = await measure(ev, 4), za = await zonesOf(ev, id);
    await pose(ev, [lake.x, lv - 6, lake.z], [lake.x + 50, lv - 6, lake.z - 50], -4);
    await sleep(2500);
    const Ub = await measure(ev, 4), zu = await zonesOf(ev, id);
    const dark = ['chorus', 'gardens', 'lap'].every((k) => (zu?.layers?.[k]?.hz ?? 0) <= 420);
    const air = ['chorus', 'gardens', 'lap'].reduce((a, k) => a + lay(zu, k) ** 2, 0), air0 = ['chorus', 'gardens', 'lap'].reduce((a, k) => a + lay(za, k) ** 2, 0);
    const down = 10 * Math.log10(Math.max(1e-12, air) / Math.max(1e-12, air0));
    check('zones-hall', '6 m under the lake: the air\'s layers 12 dB or more down and under 420 Hz, no wind, the propeller heard', down <= -12 && dark && lay(zu, 'air') === 0 && lay(zu, 'high') === 0 && lay(zu, 'prop') > 0, `layers ${r1(down)} dB; ${r1(Ub.I - A.I)} dB as heard (${r1(A.I)} over, ${r1(Ub.I)} under); prop ${lay(zu, 'prop')}, deep ${lay(zu, 'deep')}; ${JSON.stringify(zu?.under)}`);
  }
  await keepCost(ev, id);
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
  // THE BELLS (their own page, so the morning's own strokes, eight about 30 s after live, never fall in the spots'
  // windows above; zones-fixes-2's run 4 read the open lake 2 dB up when they did). The stroke heard alone
  // (?bellsolo=1: every other layer silent) from the start view against the bed's loudest moment there: over it, and at
  // most 8 dB over the bed. The morning put just past 07:00 going back, 870 m across the lake from the lakefront tower.
  {
    const { b: bb, ev: be } = await open(id, '&emitters=off&bellsolo=1');
    await sleep(3000);
    const r0 = (await zonesOf(be, id))?.bells?.rung ?? 0;
    const hold = await be(`(() => { const h = __island.handle; h.setClock(h.clock(), { 'high-places morning': [60.4, -1] }); return h.clockState()['high-places morning']; })()`);
    const L = await measure(be, 12);
    const z = await zonesOf(be, id);
    const last = z?.bells?.struck?.[z.bells.struck.length - 1];
    check('zones-hall', 'the bells: the morning past 07:00, seven strokes from both towers; from the start view a stroke over the bed\'s loudest moment, at most 8 dB over the bed', z?.bells?.rung === r0 + 1 && last?.strokes === 7 && L.M - S0.M >= 0.5 && L.M - S0.I <= 8, `${JSON.stringify(z?.bells)}; ${r0} before; held ${JSON.stringify(hold)}; the stroke alone ${r1(L.M)} LUFS (M): ${r1(L.M - S0.M)} dB over the bed's loudest moment (${r1(S0.M)}), ${r1(L.M - S0.I)} over the bed (${r1(S0.I)}); bells ${JSON.stringify([lay(z, 'bell lakefront'), lay(z, 'bell parish')])}`);
    await be(`(() => { const h = __island.handle; h.setClock(h.clock(), { 'high-places morning': [59.5, 1] }); })()`);
    await sleep(2500);
    const z2 = await zonesOf(be, id);
    check('zones-hall', 'the bells: not again within the minute (the morning back over 07:00)', z2?.bells?.rung === r0 + 1, `${JSON.stringify(z2?.bells)}`);
    await bb.close();
  }
}

// Mallorca's cape (scenes/mallorca-zones.ts): the spots found in its field, their ground read from the island.
const groundOf = (ev, cells) => ev(`(() => { const c = __island.handle.ctx; return ${JSON.stringify(cells.map((q) => [q.x, q.z]))}.map(([x, z]) => c.heightAt(x, z)); })()`);
if (!only || only.test('zones-mallorca')) {
  const id = 'sand-to-sea', F = fieldOf(id);
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&zones=on');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id);
  console.log(`mallorca zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0?.at)} ${JSON.stringify(z0?.sea)} ${JSON.stringify(z0?.ceiling)} ${JSON.stringify(z0?.layers)}`);
  check('zones-mall', 'the start view as the bed was (within 2 dB)', Math.abs(S0.I - old) <= 2, `${r1(S0.I - old)} dB`);
  // candidates by the field, then by their ground
  const pick = async (want, score) => {
    const cs = []; for (let j = 3; j < F.h.nz - 3; j += 2) for (let i = 3; i < F.h.nx - 3; i += 2) { const c = F.cell(i, j); if (want(c)) cs.push(c); }
    const g = await groundOf(ev, cs); let top = null, sc = -Infinity;
    cs.forEach((c, k) => { const v = score({ ...c, g: g[k] }); if (v != null && v > sc) { sc = v; top = { ...c, g: g[k] }; } });
    return top;
  };
  const brink = await pick((c) => c.shore > 0 && c.shore < 150, (c) => (c.g > 100 ? -c.shore : null));
  const hill = await pick((c) => c.shore > 120 && c.canopy > 0.6, (c) => (c.g > 120 ? c.shore + c.g : null));
  const rock = await pick((c) => c.shore > 60 && c.canopy < 0.05, (c) => (c.g > 60 ? c.shore : null));
  const foot = await pick((c) => c.shore > -8 && c.shore < 2, (c) => (c.g < 6 ? -Math.abs(c.shore + 2) : null));
  const sea = F.best((c) => (c.shore < -150 ? -c.shore : null), 6);
  const at = async (c, y, look) => { const r = await spot(ev, id, c, y, look); r.c = c; return r; };
  const toSea = (c) => { const e = 4; const gx = F.cell(Math.round((c.x - F.h.x0) / F.h.cell) + 1, Math.round((c.z - F.h.z0) / F.h.cell)).shore - F.cell(Math.round((c.x - F.h.x0) / F.h.cell) - 1, Math.round((c.z - F.h.z0) / F.h.cell)).shore;
    const gz = F.cell(Math.round((c.x - F.h.x0) / F.h.cell), Math.round((c.z - F.h.z0) / F.h.cell) + 1).shore - F.cell(Math.round((c.x - F.h.x0) / F.h.cell), Math.round((c.z - F.h.z0) / F.h.cell) - 1).shore; const l = Math.hypot(gx, gz) || 1; return [c.x - gx / l * 100 * e, 0, c.z - gz / l * 100 * e]; };
  const H = await at(hill, 2), K = await at(rock, 2), Bk = await at(brink, 2, toSea(brink)), Ft = await at(foot, 2, toSea(foot)), O = await at(sea, 4);
  const U = await at(hill, 900);
  const sh = (r) => `${r1(r.I - S0.I)} dB; ${JSON.stringify({ c: [Math.round(r.c.x), Math.round(r.c.g ?? 0), Math.round(r.c.z)], sea: r.z?.sea, at: r.z?.at })}`;
  check('zones-mall', 'on the hill in the maquis: the brush, the sea behind the brink (hidden over seen)', lay(H.z, 'brush') > 0.2 && lay(H.z, 'sea behind') > lay(H.z, 'sea'), `brush ${lay(H.z, 'brush')}, sea ${lay(H.z, 'sea')} / behind ${lay(H.z, 'sea behind')}; ${sh(H)}`);
  check('zones-mall', 'in the maquis against on bare rock: the brush 2x or more', lay(H.z, 'brush') > 2 * lay(K.z, 'brush'), `${lay(H.z, 'brush')} against ${lay(K.z, 'brush')}; rock ${sh(K)}`);
  check('zones-mall', 'at the brink, looking down: the surf in view, 3 dB or more over the hill, under -23', lay(Bk.z, 'sea') > lay(Bk.z, 'sea behind') && Bk.I - H.I >= 3 && Bk.I <= -23, `${r1(Bk.I - H.I)} dB over the hill, ${r1(Bk.I)} LUFS; sea ${lay(Bk.z, 'sea')} / behind ${lay(Bk.z, 'sea behind')}; ${sh(Bk)}; ${JSON.stringify(Bk.z?.ceiling)}`);
  // (zones-fixes, site-ayk: the foot was -18 LUFS, 11 dB over the start view; the ceiling holds it inside the band)
  check('zones-mall', 'at the cliff foot: the wash close, the wind in the lee, louder than the hill, at most 6 dB over the start view and under -23', lay(Ft.z, 'wash') > 0.15 && lay(Ft.z, 'air') < lay(H.z, 'air') && Ft.I > H.I && Ft.I - S0.I <= 6 && Ft.I <= -23, `wash ${lay(Ft.z, 'wash')}, air ${lay(Ft.z, 'air')} (hill ${lay(H.z, 'air')}); ${r1(Ft.I)} LUFS; ${sh(Ft)}; ${JSON.stringify(Ft.z?.ceiling)}; ${JSON.stringify(Object.fromEntries(Object.entries(Ft.z?.layers ?? {}).filter(([, v]) => v.g > 0.005).map(([k, v]) => [k, [v.g, v.hz]])))}`);
  check('zones-mall', 'out on the open sea: no wash, the surf fainter than at the brink (6 dB or more)', lay(O.z, 'wash') < 0.01 && O.I < Bk.I - 6, `${r1(O.I - Bk.I)} dB from the brink; ${sh(O)}`);
  check('zones-mall', '900 m up: the wind of altitude, the cape faint', lay(U.z, 'high') > 0.2 && lay(U.z, 'brush') < 0.01 && lay(U.z, 'wash') < 0.01, `high ${lay(U.z, 'high')}, brush ${lay(U.z, 'brush')}`);
  // directional: at the brink, looking along the cliff, the surf from its side
  {
    const [tx, , tz] = toSea(brink), dx = tx - brink.x, dz = tz - brink.z, l = Math.hypot(dx, dz);
    await pose(ev, [brink.x, brink.g + 2, brink.z], [brink.x - dz / l * 50, brink.g, brink.z + dx / l * 50], -4);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-mall', 'at the brink, looking along the cliff: the surf from the sea\'s side (pan 0.4 or more)', Math.abs(z.layers.sea.pan) >= 0.4, `pan ${z.layers.sea.pan}`);
  }
  // UNDER THE WATER (zones-fixes, site-x6a): 6 m under the open sea against 4 m over it, and under by the cliff foot
  {
    const lv = await ev(`__island.handle.ctx.water ? __island.handle.ctx.water.level : 0`);
    await pose(ev, [sea.x, lv + 4, sea.z], [sea.x + 50, lv, sea.z - 50], -4);
    await sleep(2200);
    const A = await measure(ev, 4), za = await zonesOf(ev, id);
    await pose(ev, [sea.x, lv - 6, sea.z], [sea.x + 50, lv - 6, sea.z - 50], -4);
    await sleep(2500);
    const Ub = await measure(ev, 4), zu = await zonesOf(ev, id);
    const AIR = ['sea', 'sea behind', 'wash', 'brush'];
    const pw = (z) => AIR.reduce((a, k) => a + lay(z, k) ** 2, 0);
    const down = 10 * Math.log10(Math.max(1e-12, pw(zu)) / Math.max(1e-12, pw(za)));
    const dark = AIR.every((k) => (zu?.layers?.[k]?.hz ?? 0) <= 420);
    check('zones-mall', '6 m under the open sea: the air\'s layers 12 dB or more down and under 420 Hz, no wind, the surf\'s rumble', down <= -12 && dark && lay(zu, 'air') === 0 && lay(zu, 'high') === 0 && lay(zu, 'rumble') > 0, `layers ${r1(down)} dB; ${r1(Ub.I - A.I)} dB as heard (${r1(A.I)} over, ${r1(Ub.I)} under); rumble ${lay(zu, 'rumble')}, reef ${lay(zu, 'reef')}; ${JSON.stringify(zu?.under)}`);
    // (20 m out from the foot, 3 m down: the foot's own cell is rock just under the surface)
    const ts = toSea(foot), tl = Math.hypot(ts[0] - foot.x, ts[2] - foot.z) || 1;
    const fx = foot.x + (ts[0] - foot.x) / tl * 20, fz = foot.z + (ts[2] - foot.z) / tl * 20;
    const fg = await ev(`__island.handle.ctx.heightAt(${fx}, ${fz})`);
    await pose(ev, [fx, Math.min(lv - 3, fg + 1), fz], ts, -4);
    await sleep(2500);
    const zf = await zonesOf(ev, id);
    check('zones-mall', 'under the water at the cliff foot: the reef\'s crackle and the surf\'s rumble close', lay(zf, 'reef') > 0.02 && lay(zf, 'rumble') > lay(zu, 'rumble'), `reef ${lay(zf, 'reef')}, rumble ${lay(zf, 'rumble')}; ${JSON.stringify(zf?.at)} ${JSON.stringify(zf?.under)}`);
  }
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
}

// The Vatican's square (scenes/vatican-zones.ts): the crowd by its share, the choir from its three loudspeakers.
if ((!only || only.test('zones-vatican')) && existsSync(join(ROOT, 'site', 'public', '_sound', 'holy-cities-field.bin'))) {
  const id = 'holy-cities', F = fieldOf(id);
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&zones=on');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id);
  if (!z0) { console.log('vatican zones: none on this build, skipped'); await b.close(); } else {
  console.log(`vatican zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0?.at)} ${JSON.stringify(z0?.pa)} ${JSON.stringify(z0?.layers)}`);
  check('zones-vat', 'the start view as the bed was (within 2 dB)', Math.abs(S0.I - old) <= 2, `${r1(S0.I - old)} dB`);
  const eye = z0.eye;
  const dense = F.best((c) => (Math.hypot(c.x - eye[0], c.z - eye[2]) < 120 ? c.crowd : null));
  const clear = F.best((c) => (c.crowd < 0.02 && Math.hypot(c.x, c.z - 0) < 200 ? -Math.hypot(c.x - eye[0], c.z - eye[2]) : null));
  const D = await spot(ev, id, dense, 1.7), C = await spot(ev, id, clear, 1.7), U = await spot(ev, id, dense, 80);
  const outside = F.best((c) => (c.crowd < 0.01 ? -Math.abs(Math.hypot(c.x, c.z) - 260) : null));
  const sh = (r) => JSON.stringify({ at: r.z?.at, near: lay(r.z, 'crowd near'), wash: lay(r.z, 'crowd wash') });
  check('zones-vat', 'in the crowd against the clear stone: the crowd near 2.5x or more', lay(D.z, 'crowd near') > 2.5 * lay(C.z, 'crowd near') && D.I > C.I, `${r1(D.I - C.I)} dB; dense ${sh(D)}; clear ${sh(C)}`);
  check('zones-vat', '80 m over the crowd: its murmur gone, the wash left, the whole quieter', lay(U.z, 'crowd near') < lay(D.z, 'crowd near') / 20 && lay(U.z, 'crowd wash') > 0.05 && U.I < D.I, `${r1(U.I - D.I)} dB; ${sh(U)}`);
  check('zones-vat', 'the echo: the altar\'s choir after the nearest screen\'s (by the distance, 0.1 s or more from the start view)', (z0.pa?.['pa altar'] ?? 0) >= 100, JSON.stringify(z0.pa));
  // beside the east screen, looking toward the basilica: its choir from the right
  {
    const [sx, , sz] = [82.4, 5, 110];
    const g = await ev(`__island.handle.ctx.heightAt(${sx - 12}, ${sz})`);
    await pose(ev, [sx - 12, g + 1.7, sz], [sx - 12, g, sz - 100], -2);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-vat', 'beside the east screen, facing the basilica: its choir loudest, from the right (pan 0.3 or more)', lay(z, 'pa east') > 2 * lay(z, 'pa west') && z.layers['pa east'].pan >= 0.3, `east ${lay(z, 'pa east')} pan ${z.layers['pa east'].pan}, west ${lay(z, 'pa west')}; ${JSON.stringify(z.pa)}`);
  }
  if (outside) { const O = await spot(ev, id, outside, 1.7); check('zones-vat', 'outside the oval: the wash down, quieter than in the crowd', lay(O.z, 'crowd wash') < lay(D.z, 'crowd wash') && O.I < D.I, `${r1(O.I - D.I)} dB; ${sh(O)}`); }
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
  }
}

// Australia's coast (scenes/australia-zones.ts): the spots found in its field, their ground read from the island.
if ((!only || only.test('zones-australia')) && existsSync(join(ROOT, 'site', 'public', '_sound', 'australia-field.bin'))) {
  const id = 'australia', F = fieldOf(id);
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&zones=on');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id);
  console.log(`australia zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0?.at)} ${JSON.stringify(z0?.surf)} ${JSON.stringify(z0?.layers)}`);
  check('zones-aus', 'the start view as the bed was (within 2 dB)', Math.abs(S0.I - old) <= 2, `${r1(S0.I - old)} dB`);
  const pick = async (want, score) => {
    const cs = []; for (let j = 3; j < F.h.nz - 3; j += 2) for (let i = 3; i < F.h.nx - 3; i += 2) { const c = F.cell(i, j); if (want(c)) cs.push(c); }
    const g = await groundOf(ev, cs); let top = null, sc = -Infinity;
    cs.forEach((c, k) => { const v = score({ ...c, g: g[k] }); if (v != null && v > sc) { sc = v; top = { ...c, g: g[k] }; } });
    return top;
  };
  const stacks = (F.h.places?.stacks ?? []);
  const far = (c) => Math.min(...stacks.map(([x, , z, r]) => Math.hypot(c.x - x, c.z - z) - r), 1e4);
  // the heath well back from the brink; the brink over the beach; the beach at the waterline, away from the stacks;
  // the open sea; beside the biggest stack standing in the sea
  const heathC = await pick((c) => c.shore > 100 && c.canopy > 0.9 && c.brink > 60, (c) => (c.g > 40 ? -Math.abs(c.brink - 80) : null));
  const brink = await pick((c) => c.shore > 30 && c.shore < 120 && c.brink < 6, (c) => (c.g > 40 && far(c) > 120 ? -c.shore : null));
  const water = await pick((c) => c.shore > 1 && c.shore < 10, (c) => (c.g < 4 && far(c) > 100 ? -Math.abs(c.shore - 4) - c.brink * 0.001 : null));
  const sea = F.best((c) => (c.shore < -150 ? -Math.abs(c.shore + 200) : null), 6);
  // (a stack in the sea: the water within a few metres of its foot somewhere round it, as australia-zones.ts has it)
  const wetFoot = ([x, , z, r]) => Array.from({ length: 12 }, (_, a) => [x + Math.cos(a / 12 * 2 * Math.PI) * (r + 4), z + Math.sin(a / 12 * 2 * Math.PI) * (r + 4)])
    .some(([px, pz]) => { const i = Math.round((px - F.h.x0) / F.h.cell), j = Math.round((pz - F.h.z0) / F.h.cell); return i >= 0 && j >= 0 && i < F.h.nx && j < F.h.nz && F.cell(i, j).shore < 0; });
  const st = stacks.filter(wetFoot).sort((a, b2) => b2[3] - a[3])[0];
  const at = async (c, y, look) => { const r = await spot(ev, id, c, y, look); r.c = c; return r; };
  const toSea = (c) => { const i = Math.round((c.x - F.h.x0) / F.h.cell), j = Math.round((c.z - F.h.z0) / F.h.cell);
    const gx = F.cell(i + 1, j).shore - F.cell(i - 1, j).shore, gz = F.cell(i, j + 1).shore - F.cell(i, j - 1).shore, l = Math.hypot(gx, gz) || 1; return [c.x - gx / l * 400, 0, c.z - gz / l * 400]; };
  const Hh = await at(heathC, 1.7), Bk = await at(brink, 1.7, toSea(brink)), Wl = await at(water, 1.7, toSea(water)), O = await at(sea, 4);
  const Sk = st ? await at({ x: st[0], z: st[2] + st[3] + 12 }, 2, [st[0], 0, st[2]]) : null;
  const U = await at(heathC, 600);
  const sh = (r) => `${r1(r.I - S0.I)} dB (loudest moment ${r1(r.M - S0.M)}); ${JSON.stringify({ c: [Math.round(r.c.x), Math.round(r.c.g ?? 0), Math.round(r.c.z)], surf: r.z?.surf, stacks: r.z?.stacks, at: r.z?.at, layers: Object.fromEntries(Object.entries(r.z?.layers ?? {}).map(([n, l]) => [n, l.g])) })}`;
  check('zones-aus', 'on the heath, 60 m or more back from the brink: the heath, the surf behind the cliff (hidden over seen)', lay(Hh.z, 'heath') > 0.3 && lay(Hh.z, 'surf behind') > lay(Hh.z, 'surf'), `heath ${lay(Hh.z, 'heath')}, surf ${lay(Hh.z, 'surf')} / behind ${lay(Hh.z, 'surf behind')}; ${sh(Hh)}`);
  check('zones-aus', 'at the brink, looking down: the surf in view, 3 dB or more over the heath', lay(Bk.z, 'surf') > lay(Bk.z, 'surf behind') && Bk.I - Hh.I >= 3, `${r1(Bk.I - Hh.I)} dB over the heath; ${sh(Bk)}`);
  check('zones-aus', 'at the waterline: the swash close, no heath, 3 dB or more over the start view', lay(Wl.z, 'swash') > 0.15 && lay(Wl.z, 'heath') < 0.01 && Wl.I - S0.I >= 3, `swash ${lay(Wl.z, 'swash')}; ${sh(Wl)}`);
  check('zones-aus', 'out on the open sea, 200 m off: no swash, 6 dB or more under the waterline', lay(O.z, 'swash') < 0.01 && O.I < Wl.I - 6, `${r1(O.I - Wl.I)} dB from the waterline; ${sh(O)}`);
  if (Sk) check('zones-aus', 'beside a stack in the sea: its booms (the stack layer up, a boom or more)', lay(Sk.z, 'stack') > 0.3 && (Sk.z?.stacks?.booms ?? 0) > 0, `stack ${lay(Sk.z, 'stack')} at ${Sk.z?.stacks?.d} m, ${JSON.stringify(Sk.z?.stacks)}; ${r1(Sk.I - S0.I)} dB from the start`);
  check('zones-aus', '600 m up: the wind of altitude, the heath and the swash gone', lay(U.z, 'high') > 0.2 && lay(U.z, 'heath') < 0.01 && lay(U.z, 'swash') < 0.01, `high ${lay(U.z, 'high')}, heath ${lay(U.z, 'heath')}`);
  // directional: at the waterline, looking along the beach, the surf from the sea's side
  {
    const [tx, , tz] = toSea(water), dx = tx - water.x, dz = tz - water.z, l = Math.hypot(dx, dz);
    await pose(ev, [water.x, water.g + 1.7, water.z], [water.x - dz / l * 50, water.g, water.z + dx / l * 50], -4);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-aus', 'at the waterline, looking along the beach: the surf from the sea\'s side (pan 0.4 or more)', Math.abs(z.layers.surf.pan) >= 0.4, `pan ${z.layers.surf.pan}`);
  }
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
}

// ---- MALLORCA'S GULLS (zones-fixes, site-ti2; scenes/mallorca-gulls.ts): the drawn gulls call from where they fly. Within
// 40 s of live two calls or more; under the lighthouse's circling gull, a call as it nears; and against ?gullcalls=0
// the start view's level as it was (within 1 dB over 20 s: the calls are now-and-then, not a bed).
if (!only || only.test('gulls-mallorca')) {
  const id = 'sand-to-sea';
  const { b, ev } = await open(id, '');
  const t0 = Date.now();
  let g = null;
  while (Date.now() - t0 < 40000) { g = await ev(`window.__soundGulls && window.__soundGulls()`); if (g?.heard >= 2) break; await sleep(1000); }
  check('gulls-mall', 'within 40 s of live, two calls or more from the drawn gulls', (g?.heard ?? 0) >= 2, `${Math.round((Date.now() - t0) / 1000)} s; ${JSON.stringify(g)}`);
  // the circling gull (the one whose beat is centred over the lighthouse): the eye on its loop's ground, below it
  const P = await ev(`(() => { const G = window.__gulls, T = __island.handle.clock(); if (!G) return null; let best = null; for (let i = 0; i < G.paths.length; i++) { const p = G.paths[i]; const xs = p.points.map((q) => q[0]), zs = p.points.map((q) => q[2]); const span = Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs); if (!best || span < best.span) best = { i, span, p: G.state(i, T).p, period: p.period }; } return best; })()`);
  if (P) {
    // (the eye put 12 m under where the bird will be in 6 s, and left there: it comes in from about 60 m)
    let near = null;
    for (let k = 0; k < 3 && !near; k++) {
      const q = await ev(`(() => { const G = window.__gulls; return G.state(${P.i}, __island.handle.clock() + 6).p; })()`);
      await pose(ev, [q[0], q[1] - 12, q[2] + 1], [q[0], q[1], q[2]], 40);
      const t1 = Date.now();
      while (Date.now() - t1 < 11000 && !near) {
        await sleep(500);
        near = (await ev(`window.__soundGulls()`)).calls.find((x) => x.why === 'nearing' && x.bird === P.i) ?? null;
      }
    }
    check('gulls-mall', 'beside the lighthouse\'s circling gull: a call as it nears (within 45 m)', !!near, `${JSON.stringify(near)}; the bird ${P.i}, its loop ${Math.round(P.span)} m across`);
  } else check('gulls-mall', 'the gulls on the island', false, 'no window.__gulls');
  const gc = await ev(`window.__soundGulls && window.__soundGulls().cost`);
  if (gc) costs.push(['mallorca gulls', gc]);
  await b.close();
}

// Abisko's shore (scenes/abisko-zones.ts): the pine, the open ice, the snow by the ear's height, the far ice from out on
// the lake, the visitor's crack by where it landed. Its flight keeps FAR (islands.ts FAR_FLIGHT): see the intro checks.
if ((!only || only.test('zones-abisko')) && existsSync(join(ROOT, 'site', 'public', '_sound', 'abisko-field.bin'))) {
  const id = 'abisko', F = fieldOf(id);
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&emitters=off');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id);
  if (!z0) { console.log('abisko zones: none on this build, skipped'); await b.close(); } else {
  console.log(`abisko zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0.at)} ${JSON.stringify(z0.pine)} ${JSON.stringify(z0.layers)}`);
  check('zones-abi', 'the start view as the bed was (within 2 dB)', Math.abs(S0.I - old) <= 2, `${r1(S0.I - old)} dB`);
  const pineAt = [10, 0, -9];
  const under = F.cell(Math.round((pineAt[0] + 2.5 - F.h.x0) / F.h.cell), Math.round((pineAt[2] + 1 - F.h.z0) / F.h.cell));
  const ice = F.best((c) => (c.shore < -30 && c.shore > -45 ? -Math.hypot(c.x - 5, c.z - 45) : null), 4);
  const P = await spot(ev, id, under, 1.7, [pineAt[0], 3, pineAt[2]]);
  const O = await spot(ev, id, ice, 1.7);
  const low = await spot(ev, id, ice, 0.4), up = await spot(ev, id, ice, 10);
  const U = await spot(ev, id, F.cell(50, 50), 160);
  const sh = (r) => JSON.stringify({ at: r.z?.at, pine: r.z?.pine, wind: lay(r.z, 'wind'), snow: lay(r.z, 'snow') });
  check('zones-abi', 'under the pine: its needles over the wind (the pine 4x the start view\'s or more), the whole 1 dB or more up on the start view', lay(P.z, 'pine') > 4 * Math.max(0.01, lay(z0, 'pine')) && lay(P.z, 'pine') > 0.3 && P.I > S0.I + 1, `pine ${lay(P.z, 'pine')} (start ${lay(z0, 'pine')}); ${r1(P.I - S0.I)} dB; ${sh(P)}`);
  check('zones-abi', 'out on the open ice: the wind up, the pine far (under a quarter of under it)', lay(O.z, 'wind') > lay(P.z, 'wind') && lay(O.z, 'pine') < lay(P.z, 'pine') / 4, `wind ${lay(O.z, 'wind')} against ${lay(P.z, 'wind')} under the pine; ${sh(O)}`);
  check('zones-abi', 'the snow by the ear\'s height: lying on the ice over standing, 10 m up 6 dB or more under 0.4 m', lay(low.z, 'snow') > lay(O.z, 'snow') && lay(up.z, 'snow') < lay(low.z, 'snow') / 2, `0.4 m ${lay(low.z, 'snow')}, 1.7 m ${lay(O.z, 'snow')}, 10 m ${lay(up.z, 'snow')}`);
  check('zones-abi', '160 m over the slab: the wind of altitude, the snow and the pine faint, the whole no louder than the start view', lay(U.z, 'high') > 0.15 && lay(U.z, 'snow') < lay(z0, 'snow') / 4 && lay(U.z, 'pine') < 0.02 && U.I <= S0.I + 0.5, `${r1(U.I - S0.I)} dB; high ${lay(U.z, 'high')}, wind ${lay(U.z, 'wind')}, snow ${lay(U.z, 'snow')}, pine ${lay(U.z, 'pine')}`);
  // directional: 9 m east of the pine, looking south: the pine on the right
  {
    const g = await ev(`__island.handle.ctx.heightAt(${pineAt[0] - 9}, ${pineAt[2]})`);
    await pose(ev, [pineAt[0] - 9, g + 1.7, pineAt[2]], [pineAt[0] - 9, g, pineAt[2] + 50], -2);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-abi', '9 m off the pine, it to the left: its needles from the left (pan -0.3 or less)', z.layers.pine.pan <= -0.3, `pan ${z.layers.pine.pan}; ${JSON.stringify(z.pine)}`);
  }
  // the far ice: booms from out on the lake, beyond the cut
  {
    let z; for (let i = 0; i < 60; i++) { z = await zonesOf(ev, id); if (z?.ice?.booms >= 1) break; await sleep(1000); }
    check('zones-abi', 'the far ice booms from out on the lake (120 m or more off, from where the ice goes on)', z?.ice?.booms >= 1 && z.ice.last.d >= 100 && z.ice.ways > 0, JSON.stringify(z?.ice));
  }
  // the visitor's crack, by where it landed: a click on the ice at hand and one far out
  {
    await pose(ev, [5, 2.87, 54.9], [5, 0, 0], -9);
    await sleep(1500);
    const xy = (p) => ev(`(() => { const c = __island.handle.ctx.camera, v = c.position.clone().set(${p[0]}, ${p[1]}, ${p[2]}).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; })()`);
    const tap = async (p) => { const [x, y] = await xy(p);
      await b.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await b.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(60);
      await b.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); await sleep(900);
      return (await ev(`(window.__toySounds ? window.__toySounds() : []).filter((e) => e.name === 'island-ice').pop() ?? null`)); };
    const near = await tap([2, 0, 44]), far = await tap([-10, 0, 0]);
    check('zones-abi', 'the crack by where it landed: 12 m off at full, 57 m off 8 dB or more under it', !!near && !!far && near.gain >= 0.95 && 20 * Math.log10(far.gain / near.gain) <= -8, `${near?.kind} gain ${near?.gain?.toFixed(2)}; ${far?.kind} gain ${far?.gain?.toFixed(2)}`);
  }
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
  // the resting team's voices (abisko-zones.ts TEAM): beside the team, its dogs' acts voiced from the dog
  {
    const q = await open(id, '');
    await sleep(3000);
    const d = await q.ev(`window.__dogs && window.__dogs.dogs()[4]`);
    let z = null;
    if (d) {
      await pose(q.ev, [d[0] + 3, 1.2, d[2] + 2], [d[0], 0.4, d[2]], -10);
      for (let i = 0; i < 50; i++) { await sleep(1000); z = await zonesOf(q.ev, id); if (z?.team?.heard >= 1) break; }
    }
    check('zones-abi', 'beside the resting team: a dog\'s act voiced from where it lies (a howl, a yawn, a shake or a grumble) within 50 s', z?.team?.heard >= 1, JSON.stringify({ team: z?.team, layer: z?.layers?.team, acts: await q.ev(`window.__dogs && window.__dogs.state().acts`) }));
    await q.b.close();
  }
  }
}

// Wyoming's bend (scenes/wyoming-zones.ts): his pick's five layers by the bend's own field, now from where they are (the
// river from its nearest water and behind the bluff's edge, the cottonwoods and the sage as spreads), the grasshoppers
// in the sage and a raven far off. The spots from the bend's field (wyoming.ts fieldAt, through window.__wyomingSound).
if ((!only || only.test('zones-wyoming')) && existsSync(join(ROOT, 'site', 'public', '_sound', 'wyoming-field.bin'))) {
  const id = 'wyoming';
  const old = await bedOf(id, '&zones=off');
  const { b, ev } = await open(id, '&emitters=off');
  await sleep(4000);
  const S0 = await measure(ev, 8), z0 = await zonesOf(ev, id);
  if (!z0) { console.log('wyoming zones: none on this build, skipped'); await b.close(); } else {
  console.log(`wyoming zones: start view ${r1(S0.I)} LUFS (the bed as it was ${r1(old)}); ${JSON.stringify(z0.at)} ${JSON.stringify(z0.river)} ${JSON.stringify(z0.trees)} ${JSON.stringify(z0.layers)}`);
  check('zones-wyo', 'the start view as the bed was (within 2 dB)', Math.abs(S0.I - old) <= 2, `${r1(S0.I - old)} dB`);
  // the spots, from the bend's field over the cut (world x = north - 1430, z = east + 1780), every 8 m
  const cells = await ev(`(() => { const W = window.__wyomingSound, c = __island.handle.ctx, out = [];
    for (let x = -330; x <= 330; x += 8) for (let z = -330; z <= 330; z += 8) { const p = W.at(z - 1780, x + 1430); out.push({ x, z, river: p.river, sage: p.sage, trees: p.trees, wet: p.level != null, level: p.level, g: c.heightAt(x, z) }); }
    return out; })()`);
  const near = (a, q) => Math.hypot(a.x - q.x, a.z - q.z);
  const best = (want) => { let top = null, sc = -Infinity; for (const c of cells) { const v = want(c); if (v != null && v > sc) { sc = v; top = c; } } return top; };
  const eye = z0.eye;
  const bank = best((c) => (!c.wet && c.river >= 4 && c.river <= 8 && c.g - (c.level ?? c.g) < 3 ? -near(c, { x: eye[0], z: eye[2] }) / 100 - c.trees : null));
  const inRiver = best((c) => (c.wet && c.river === 0 ? -near(c, { x: eye[0], z: eye[2] }) : null));
  const grove = best((c) => (!c.wet && c.trees >= 0.6 ? c.trees - near(c, { x: eye[0], z: eye[2] }) / 1000 : null));
  const sage = best((c) => (!c.wet && c.sage >= 0.6 && c.trees < 0.05 && c.river > 60 ? c.sage - near(c, { x: eye[0], z: eye[2] }) / 1000 : null));
  // 40 m out of the grove, on the most open ground that far off (32 to 48 m)
  const outGrove = grove && best((c) => (!c.wet && Math.abs(near(c, grove) - 40) <= 8 ? -c.trees - Math.abs(near(c, grove) - 40) / 1000 : null));
  const at = (c, y, look) => spot(ev, id, c, y, look);
  const sh = (r) => JSON.stringify({ at: r.z?.at, river: r.z?.river, trees: r.z?.trees, sage: r.z?.sage, L: Object.fromEntries(Object.entries(r.z?.layers ?? {}).map(([k, v]) => [k, v.g])) });
  {
    // beside the river, looking along it (across its bearing): the river from its side
    const z1 = await (async () => { const r = await at(bank, 1.7); return r; })();
    const [wx, wz] = z1.z.river.at, dx = wx - bank.x, dz = wz - bank.z, l = Math.hypot(dx, dz) || 1;
    const g = await ev(`__island.handle.ctx.heightAt(${bank.x}, ${bank.z})`);
    await pose(ev, [bank.x, g + 1.7, bank.z], [bank.x - dz / l * 50, g, bank.z + dx / l * 50], -2);
    await sleep(2500);
    const z = await zonesOf(ev, id);
    check('zones-wyo', 'on the bank, looking along the river: the river from its side (pan 0.4 or more), over the start view', Math.abs(z.layers.river.pan) >= 0.4 && z1.I > S0.I, `pan ${z.layers.river.pan}; ${r1(z1.I - S0.I)} dB; ${sh(z1)}`);
  }
  // (in the water: the eye over its surface, the bend's, not the bed under it)
  await pose(ev, [inRiver.x, inRiver.level + 0.6, inRiver.z], [inRiver.x + 50, inRiver.level, inRiver.z - 50], -4);
  await sleep(2200);
  const R = { I: (await measure(ev, 4)).I, z: await zonesOf(ev, id) };
  check('zones-wyo', 'standing in the river: the river all round (centred) and the wading water, the loudest place', R.z.layers.river.pan === 0 && lay(R.z, 'wade') > 0.1 && R.I > S0.I + 3, `${r1(R.I - S0.I)} dB; ${sh(R)}`);
  const G = await at(grove, 1.7), O = await at(outGrove, 1.7, [grove.x, grove.g ?? 0, grove.z]);
  check('zones-wyo', 'in a cottonwood grove: the leaves all round; 40 m out of it, still heard, from the grove\'s side', lay(G.z, 'trees') > 2 * lay(O.z, 'trees') && lay(O.z, 'trees') > 0.005 && (O.z.layers.trees.pan !== 0 || O.z.trees.side > 0.2), `grove ${lay(G.z, 'trees')} (side ${G.z.trees.side}), 40 m off ${lay(O.z, 'trees')} (side ${O.z.trees.side}, pan ${O.z.layers.trees.pan})`);
  // the bluff: the river behind its edge from back on the terrace, in view at the edge
  {
    // (on the terrace, within 4 m of the cut's highest dry ground: the bend's bluff stands some 15 m over the river;
    // farther from the water than the start view, 20 to 100 m farther; nearest the start view first)
    const d0 = z0.river?.d ?? 50, top = Math.max(...cells.filter((c) => !c.wet).map((c) => c.g));
    const bluff = cells.filter((c) => !c.wet && c.river >= d0 + 20 && c.river <= d0 + 100 && c.g > top - 4);
    let back = null; const tried = [];
    for (const c of bluff.sort((a, q) => near(a, { x: eye[0], z: eye[2] }) - near(q, { x: eye[0], z: eye[2] })).slice(0, 16)) {
      const r = await at(c, 1.7, null, 2);
      tried.push(`${Math.round(c.river)} m: ${r.z.river.behind}`);
      if (r.z.river.behind >= 0.5) { back = { c, r }; break; }
    }
    check('zones-wyo', 'back from the bluff\'s edge: the river behind the ground (9 dB down, darker)', !!back, back ? `${tried.length} tried; ${sh(back.r)}` : `no spot on the terrace with the river hidden (${tried.join(', ')})`);
  }
  // the grasshoppers: in the sage, low down, within 40 s; none 60 m up
  {
    const g = await ev(`__island.handle.ctx.heightAt(${sage.x}, ${sage.z})`);
    await pose(ev, [sage.x, g + 1.5, sage.z], [sage.x + 40, g, sage.z], -5);
    const n0 = (await zonesOf(ev, id)).grasshoppers;
    let z; for (let i = 0; i < 40; i++) { await sleep(1000); z = await zonesOf(ev, id); if (z.grasshoppers > n0) break; }
    check('zones-wyo', 'in the sage, low: a grasshopper\'s wing snaps within 40 s, close (placed, within 30 m)', z.grasshoppers > n0, `${z.grasshoppers - n0} in the sage (share ${z.sage?.share}); layer ${JSON.stringify(z.layers.grasshoppers)}`);
    await pose(ev, [sage.x, g + 60, sage.z], [sage.x + 40, g, sage.z], -30);
    const n1 = (await zonesOf(ev, id)).grasshoppers;
    await sleep(25000);
    const z2 = await zonesOf(ev, id);
    check('zones-wyo', '60 m over the sage: no grasshoppers in 25 s', z2.grasshoppers === n1, `${z2.grasshoppers - n1}`);
    check('zones-wyo', 'a raven far off within the first minute (200 to 600 m off)', z2.croaks >= 1, `croaks ${z2.croaks}; next ${JSON.stringify(z2.next)}`);
  }
  const zc = await zonesOf(ev, id);
  if (zc) costs.push([`${id} zones`, zc.cost]);
  await b.close();
  {
    const q = await open(id, '&emitters=off&raven=0');
    await sleep(60000);
    const z = await zonesOf(q.ev, id);
    check('zones-wyo', '?raven=0: no raven in a minute', z && z.croaks === 0, JSON.stringify(z?.next));
    await q.b.close();
  }
  }
}

// ---- THE INTRO FLIGHTS HEARD (Q8; November 6): a zoned island's film heard from its own camera (scenes/islands.ts
// fly). The page opened with ?intro=film, the mix captured from the film's still (before it plays) to 3 s after live,
// its momentary loudness (400 ms) read by ffmpeg each 0.1 s and laid on the page's clock: the flight's first second
// against its landing (the last second of the film and the first after it). Jack, November 5: "farther away from the
// location, so ... the noise is quieter and it gets progressively louder ... it shouldn't start out completely dead
// silent". And the zones' layers at the film's start: the wind of altitude over the valley's.
async function flight(island, extra = '') {
  const b = await launch({ width: 1440, height: 900, dpr: 1, prefix: 'emitters-', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const { page } = b;
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `${NO_DEVICE}
try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}
window.__phases = []; document.addEventListener('readystatechange', () => { if (window.__watching) return; window.__watching = true;
  new MutationObserver(() => { const h = document.documentElement; window.__phases.push([performance.now(), h.dataset.intro ?? '', 'live' in h.dataset]);
    if (h.dataset.intro === 'play' && !window.__z0) setTimeout(() => { window.__z0 = window.__soundZones && window.__soundZones()[${JSON.stringify(island)}]; }, 300);
    if (h.dataset.intro === 'play' && !window.__zs) { const p0 = performance.now(); window.__zs = []; const iv = setInterval(() => { const z = window.__soundZones && window.__soundZones()[${JSON.stringify(island)}]; if (z) window.__zs.push([Math.round(performance.now() - p0), z.film?.cap ?? null, Object.fromEntries(Object.entries(z.layers).map(([n, l]) => [n, Math.round(l.g * 1000) / 1000]))]); if ('live' in h.dataset) clearInterval(iv); }, 250); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-intro', 'data-live'] }); });` });
  const ev = (x) => page.ev(x);
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${island}&intro=film${extra}` });
  const t = Date.now();
  // the film's still, the sound running: capture from here
  while (Date.now() - t < 120000 && (await ev(`!!window.__sound && window.__sound.state().ctx === 'running' && (document.documentElement.dataset.intro === 'still' || document.documentElement.dataset.intro === 'play')`)) !== true) await sleep(100);
  await ev(`(() => { const m = window.__sound.mix(), c = m.ctx;
    const sp = c.createScriptProcessor(4096, 2, 2), z = c.createGain(); z.gain.value = 0;
    window.__cap = { L: [], R: [], t0: performance.now(), sr: c.sampleRate, sp };
    sp.onaudioprocess = (e) => { window.__cap.L.push(new Float32Array(e.inputBuffer.getChannelData(0))); window.__cap.R.push(new Float32Array(e.inputBuffer.getChannelData(1))); };
    m.out.connect(sp); sp.connect(z).connect(c.destination); })()`);
  const t1 = Date.now();
  while (Date.now() - t1 < 60000 && (await ev(`'live' in document.documentElement.dataset`)) !== true) await sleep(200);
  await sleep(3000);
  const r = await ev(`(() => { const C = window.__cap; C.sp.onaudioprocess = null; try { window.__sound.mix().out.disconnect(C.sp); } catch (e) {}
    let n = 0; for (const a of C.L) n += a.length;
    const pcm = new Int16Array(n * 2); let k = 0;
    for (let i = 0; i < C.L.length; i++) for (let j = 0; j < C.L[i].length; j++) { pcm[k++] = Math.max(-1, Math.min(1, C.L[i][j])) * 32767; pcm[k++] = Math.max(-1, Math.min(1, C.R[i][j])) * 32767; }
    const bytes = new Uint8Array(pcm.buffer); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const play = window.__phases.find((p) => p[1] === 'play'), live = window.__phases.find((p) => p[2]);
    return { sr: C.sr, b64: btoa(bin), t0: C.t0, play: play ? play[0] : null, live: live ? live[0] : null, z0: window.__z0 ?? null, zs: window.__zs ?? [], film: window.__intro?.state() ?? null }; })()`);
  await b.close();
  const f = join(work, `flight-${caps++}.wav`);
  writeFileSync(f, wav(Buffer.from(r.b64, 'base64'), r.sr));
  const out = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-i', f, '-af', 'ebur128=framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
  if (process.env.KEEP_FLIGHT) writeFileSync(join(process.env.KEEP_FLIGHT, `flight-${island}${extra.replace(/[^a-z0-9]+/gi, '-')}.wav`), readFileSync(f));
  rmSync(f, { force: true });
  const num = (x) => (x === '-inf' ? -70 : Math.max(-70, Number(x)));
  // momentary loudness by the page's clock (ms)
  const Ms = [...out.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)/g)].map((m) => [r.t0 + Number(m[1]) * 1000 - 200, num(m[2])]);
  const over = (a, z) => { const v = Ms.filter(([t]) => t >= a && t < z).map(([, m]) => 10 ** (m / 10)); return v.length ? 10 * Math.log10(v.reduce((x, y) => x + y, 0) / v.length) : -70; };
  // the landing by its median (a stack's boom or a bell's stroke as the page goes live is a moment, not its level)
  const median = (a, z) => { const v = Ms.filter(([t]) => t >= a && t < z).map(([, m]) => m).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : -70; };
  return { ...r, Ms, over, median };
}
for (const island of ZONED_IDS) {
  if (only && !only.test(`intro-${island}`)) continue;
  const F = await flight(island);
  if (F.play == null || F.live == null) { check('intro', `${island}: the film played`, false, JSON.stringify({ play: F.play, live: F.live, film: F.film })); continue; }
  const first = F.over(F.play + 200, F.play + 1200), landing = F.median(F.live - 1000, F.live + 1000), mid = F.over(F.play + 1500, F.play + 2500);
  const curve = []; for (let a = F.play; a < F.live + 2000; a += 500) curve.push(Math.round(F.over(a, a + 500)));
  console.log(`intro ${island}: film ${Math.round(F.live - F.play)} ms; by half-seconds from its start ${JSON.stringify(curve)} LUFS (M); the zones at 0.3 s ${JSON.stringify(F.z0?.layers)}`);
  check('intro', `${island}: the flight's first second quieter than its landing (8 to 20 dB), not silent (over -55)`, landing - first >= 8 && landing - first <= 20 && first > -55, `first ${r1(first)}, middle ${r1(mid)}, landing ${r1(landing)} LUFS (M)`);
  check('intro', `${island}: it grows as it nears (the middle between)`, mid > first + 1 && mid < landing + 1, `${r1(mid - first)} dB over the first second`);
  // under the film never louder than the landing (scenes/<island>-zones.ts hold the layers to the start view's power while
  // the page is not live): no half-second of the film over the landing by more than 3 dB; the zones' layers there
  const halves = []; for (let a = F.play; a + 500 <= F.live; a += 500) halves.push([a, F.over(a, a + 500)]);
  const loud = halves.reduce((x, y) => (y[1] > x[1] ? y : x), [F.play, -70]);
  const zAt = F.zs.reduce((x, y) => (Math.abs(y[0] - (loud[0] - F.play + 250)) < Math.abs(x[0] - (loud[0] - F.play + 250)) ? y : x), F.zs[0] ?? [0, null, {}]);
  check('intro', `${island}: under the film never louder than its landing (no half-second 3 dB or more over it)`, loud[1] - landing < 3, `loudest ${r1(loud[1])} at ${Math.round(loud[0] - F.play)} ms against the landing's ${r1(landing)}; the zones at ${zAt[0]} ms: cap ${zAt[1]}, ${JSON.stringify(zAt[2])}`);
  // (each island's own low layers: Mallorca has no chorus or gardens, and the line passed on nothing until November 6)
  const VALLEY = { 'high-places': ['chorus', 'gardens'], 'sand-to-sea': ['sea', 'sea behind', 'brush', 'wash'], australia: ['surf', 'surf behind', 'swash', 'heath'], 'holy-cities': ['crowd wash', 'crowd near'] };
  if (VALLEY[island]) check('intro', `${island}: at the film's start the wind of altitude over the island's low layers (${VALLEY[island].join(', ')})`, !!F.z0 && VALLEY[island].every((k) => F.z0.layers?.[k] !== undefined && lay(F.z0, 'high') > lay(F.z0, k)), `${JSON.stringify(F.z0?.layers)} ${JSON.stringify(F.z0?.at)}`);
  // (Abisko's flight keeps FAR: heard from its start view, so no wind of altitude at its start)
  else if (F.z0?.layers?.high && island !== 'abisko') check('intro', `${island}: at the film's start the wind of altitude over the valley's layers`, !!F.z0 && Object.entries(F.z0.layers).every(([k, v]) => k === 'high' || k === 'air' || k === 'wind' || v.g < lay(F.z0, 'high')), JSON.stringify(F.z0?.at));
}

// ---- THE DESCENT HEARD (Q8's Enter film; Jack, November 5, on Australia's: "there's no audio playing as we were on
// the beach on Australia moving the camera from where we were to the entry point and we would need audio there as
// well"): Enter pressed on the island, the room's page held back (its request paused), the island's sound read ten
// times a second down the descent (scenes/islands.ts: it stays with the camera, its zones heard from where the camera
// is, and goes only over the descent's last third, under the rush).
if (!only || only.test('descent')) {
  for (const island of ['australia']) {
    const { b, ev } = await open(island);
    await sleep(3500);
    await b.page.send('Fetch.enable', { patterns: [{ urlPattern: '*/photography/*', requestStage: 'Request' }] });
    const r = await ev(`(async () => {
      const a = [...document.querySelectorAll('a[data-enter]')].find((e) => e.offsetParent);
      if (!a) return null;
      const rows = [], t0 = performance.now(), z = () => window.__soundZones && window.__soundZones()[${JSON.stringify(island)}];
      a.click();
      for (let i = 0; i < 70; i++) {
        await new Promise((d) => setTimeout(d, 100));
        const s = z(), p = window.__island?.handle?.ctx?.descent ?? null;
        rows.push([Math.round(performance.now() - t0), p == null ? null : Math.round(p * 100) / 100, s ? s.level : null, s ? s.eye : null, s ? Object.values(s.layers).reduce((x, l) => x + l.g * l.g, 0) : null]);
      }
      return { entering: 'entering' in document.documentElement.dataset, rows };
    })()`);
    await b.close();
    if (!r) { check('descent', `${island}: an Enter link on the page`, false); continue; }
    const mid = r.rows.filter((x) => x[1] != null && x[3] && x[1] >= 0.15 && x[1] <= 0.55), end = r.rows.filter((x) => x[1] != null && x[3] && x[1] >= 0.97);
    const moved = mid.length >= 2 && Math.hypot(...mid[mid.length - 1][3].map((v, i) => v - mid[0][3][i])) > 1;
    console.log(`descent ${island}: ${JSON.stringify(r.rows.filter((_, i) => i % 5 === 0).map((x) => [x[0], x[1], x[2], x[3]]))}`);
    if (!r.rows.some((x) => x[3])) { check('descent', `${island}: the zones heard down the descent`, false, 'no zones state'); continue; }
    check('descent', `${island}: the island's sound stays through the descent's first half, heard from the camera as it moves`, mid.length >= 2 && mid.every((x) => x[2] >= 0.9) && moved, `${mid.length} reads, levels ${JSON.stringify(mid.map((x) => x[2]))}, the eye moved ${moved}`);
    check('descent', `${island}: and goes by the descent's end`, end.length > 0 && end[end.length - 1][2] <= 0.2, JSON.stringify(end.slice(-2)));
  }
}

// ---- the hand-over: long tasks from the film's start to 3 s after live, with the emitters and without
if (!only || only.test('handover')) {
  for (const island of ['high-places', 'wyoming']) {
    const row = [];
    for (const extra of ['', '&emitters=off']) {
      const { b, ev } = await open(island, '&intro=film' + extra);
      await sleep(3500);
      const r = await ev(`(() => { const play = window.__phases.find((p) => p[1] === 'play'); const live = window.__phases.find((p) => p[2]);
        return { play: play ? play[0] : null, live: live ? live[0] : null, long: window.__long.filter((l) => l[1] >= 80).map((l) => [Math.round(l[0]), Math.round(l[1])]) }; })()`);
      if (!extra) await keepCost(ev, island === 'wyoming' ? 'wyoming' : 'hallstatt boat');
      await b.close();
      const from = r.play ?? r.live, to = (r.live ?? from) + 3000;
      const inside = r.long.filter(([s0]) => s0 >= from && s0 <= to);
      row.push({ film: r.play !== null, inside, all: r.long.length });
    }
    const [w, wo] = row;
    check('handover', `${island}: no long task from the film's start to 3 s after live, with the emitters`, w.film && w.inside.length === 0, `with ${JSON.stringify(w.inside)}, without ${JSON.stringify(wo.inside)}; film ${w.film}`);
  }
}

for (const [name, c] of costs) console.log(`tick cost (${name}): ${c.ticks} ticks, mean ${c.meanMs} ms, longest ${c.worstMs} ms`);
// (one tick over 5 ms in hundreds is the machine, not the tick: zones-fixes-2's gate saw Hallstatt's boat at 5.9 ms once
// under a load of 150, 0.6 ms at its longest on the run before; so at most 1 in 100 over 2 ms, and none over 12)
if (costs.length) check('cost', 'the tick: under 0.5 ms on average, 1 in 100 or fewer over 2 ms, none over 12 ms', costs.every(([, c]) => c.meanMs < 0.5 && c.worstMs < 12 && (c.over2 ?? 0) <= Math.max(1, c.ticks / 100)), JSON.stringify(costs.map(([n, c]) => [n, c.meanMs, c.worstMs, c.over2, c.ticks])));
rmSync(work, { recursive: true, force: true });
const failed = results.filter((x) => !x).length;
console.log(`${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);

function wav(pcm, sr) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
