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
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from '../page-checks/cdp.mjs';

const [base, onlyArg] = process.argv.slice(2);
if (!base) throw new Error('usage: emitters-check.mjs <base-url> [only]');
const only = onlyArg ? new RegExp(onlyArg) : null;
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
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}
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
async function bedOf(island) {
  const { b, ev } = await open(island, '&emitters=off');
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
  check('hallstatt', 'on deck: the engine through the deck and the water along the hull, about 10 dB over the bed, the engine ruling (7 to 14)', s.boat.board === 1 && on['boat deck'] && on['boat hull'] && deck.I - bed >= 7 && deck.I - bed <= 14, `${r1(deck.I - bed)} dB; ${JSON.stringify(s.boat)}`);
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
    check('wyoming', 'the riders from the start view as they pass: hooves under the bed (-14 to -4 dB)', pass - bed >= -14 && pass - bed <= -4, `${r1(pass - bed)} dB from island t ${t0}`);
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
if (costs.length) check('cost', 'the tick: under 0.5 ms on average, none over 5 ms', costs.every(([, c]) => c.meanMs < 0.5 && c.worstMs < 5));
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
