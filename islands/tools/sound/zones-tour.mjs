// An island's zones heard on a walk (November 6, 2026; the kickoff's "heard in clips", the camera flown where a visitor
// would): the island opened live, its camera carried along a path of keyframes in the page (each frame's eye over the
// ground there, looking at its own point), the mix captured from its end as the camera moves, written as a wav (and an
// m4a beside it), with the zones' state logged at each keyframe.
//   node tools/sound/zones-tour.mjs <base-url> <island> <path.json> <out.wav> [extra query]
// path.json: [[t, x, z, up, lookX, lookZ, lookUp?], ...]: t seconds, the eye `up` metres over the ground (or the water)
// at (x, z), looking at (lookX, ground + lookUp, lookZ). Headless, the context on no device (no-device.mjs).
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { launch, sleep } from '../page-checks/cdp.mjs';
import { NO_DEVICE } from './no-device.mjs';

const [base, island, pathFile, out, extra = ''] = process.argv.slice(2);
if (!out) throw new Error('usage: zones-tour.mjs <base-url> <island> <path.json> <out.wav> [extra]');
const keys = JSON.parse(readFileSync(pathFile, 'utf8'));
const b = await launch({ width: 1440, height: 900, dpr: 1, prefix: 'tour-', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const { page } = b;
const ev = (x) => page.ev(x);
await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `${NO_DEVICE}\ntry { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}` });
await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${island}${extra}` });
const t0 = Date.now();
while (Date.now() - t0 < 150000 && (await ev(`'live' in document.documentElement.dataset && !!window.__sound && window.__sound.state().ctx === 'running'`)) !== true) await sleep(250);
// the first keyframe held while the island settles there
const first = keys[0];
await ev(`(() => { const c = __island.handle.ctx, g = (x, z) => Math.max(c.heightAt(x, z), c.water ? c.water.level : -1e9);
  const [t, x, z, up, lx, lz, lu = 0] = ${JSON.stringify(first)};
  const e = [x, g(x, z) + up, z], tg = [lx, g(lx, lz) + lu, lz];
  const hd = Math.atan2(-(tg[0] - e[0]), -(tg[2] - e[2])) * 180 / Math.PI, pt = Math.atan2(tg[1] - e[1], Math.hypot(tg[0] - e[0], tg[2] - e[2])) * 180 / Math.PI;
  __island.handle.setPose({ eye: e, heading: hd, pitch: pt }); })()`);
await sleep(5000);
const secs = keys[keys.length - 1][0];
await ev(`(() => {
  const c = __island.handle.ctx, K = ${JSON.stringify(keys)}, g = (x, z) => Math.max(c.heightAt(x, z), c.water ? c.water.level : -1e9);
  const m = window.__sound.mix(), ac = m.ctx;
  const sp = ac.createScriptProcessor(4096, 2, 2), z0 = ac.createGain(); z0.gain.value = 0;
  window.__cap = { L: [], R: [], sp, states: [], done: false };
  sp.onaudioprocess = (e) => { window.__cap.L.push(new Float32Array(e.inputBuffer.getChannelData(0))); window.__cap.R.push(new Float32Array(e.inputBuffer.getChannelData(1))); };
  m.out.connect(sp); sp.connect(z0).connect(ac.destination);
  const start = performance.now(); let k = 0, lastHd = null;
  const frame = () => {
    const t = (performance.now() - start) / 1000;
    while (k < K.length - 2 && t > K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1], u0 = Math.max(0, Math.min(1, (t - a[0]) / Math.max(1e-3, b[0] - a[0]))), u = u0 * u0 * (3 - 2 * u0);
    const L = (i) => a[i] + (b[i] - a[i]) * u;
    const x = L(1), zz = L(2), up = L(3), lx = L(4), lz = L(5), lu = L(6) || 0;
    const e = [x, g(x, zz) + up, zz], tg = [lx, g(lx, lz) + lu, lz];
    const hd = Math.atan2(-(tg[0] - e[0]), -(tg[2] - e[2])) * 180 / Math.PI, pt = Math.atan2(tg[1] - e[1], Math.hypot(tg[0] - e[0], tg[2] - e[2])) * 180 / Math.PI;
    __island.handle.setPose({ eye: e, heading: hd, pitch: pt });
    const zs = window.__soundZones && window.__soundZones()[${JSON.stringify(island)}];
    if (zs && (!window.__cap.states.length || t - window.__cap.states[window.__cap.states.length - 1].t >= 1)) window.__cap.states.push({ t: Math.round(t * 10) / 10, eye: e.map((v) => Math.round(v)), at: zs.at, layers: Object.fromEntries(Object.entries(zs.layers).map(([n, v]) => [n, v.g])) });
    if (t < ${secs}) requestAnimationFrame(frame); else window.__cap.done = true;
  };
  requestAnimationFrame(frame);
})()`);
while ((await ev(`window.__cap.done`)) !== true) await sleep(500);
const r = await ev(`(() => { const C = window.__cap; C.sp.onaudioprocess = null; try { window.__sound.mix().out.disconnect(C.sp); } catch (e) {}
  let n = 0; for (const a of C.L) n += a.length;
  const pcm = new Int16Array(n * 2); let k = 0;
  for (let i = 0; i < C.L.length; i++) for (let j = 0; j < C.L[i].length; j++) { pcm[k++] = Math.max(-1, Math.min(1, C.L[i][j])) * 32767; pcm[k++] = Math.max(-1, Math.min(1, C.R[i][j])) * 32767; }
  const bytes = new Uint8Array(pcm.buffer); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { sr: window.__sound.mix().ctx.sampleRate, b64: btoa(bin), states: C.states }; })()`);
await b.close();
const pcm = Buffer.from(r.b64, 'base64');
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
writeFileSync(out, Buffer.concat([h, pcm]));
spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', out, '-c:a', 'aac', '-b:a', '160k', out.replace(/\.wav$/, '.m4a')]);
// the loudness each second (momentary, ffmpeg's ebur128), beside the zones' state
const L = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-i', out, '-af', 'ebur128=framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
const M = [...L.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)/g)].map((m) => [Number(m[1]), m[2] === '-inf' ? -70 : Number(m[2])]);
for (const s of r.states) {
  const m = M.filter(([t]) => Math.abs(t - s.t) < 0.5).map(([, v]) => v);
  const lufs = m.length ? Math.round(10 * Math.log10(m.map((v) => 10 ** (v / 10)).reduce((a, b2) => a + b2, 0) / m.length) * 10) / 10 : null;
  console.log(`${String(s.t).padStart(5)} s  ${String(lufs).padStart(6)} LUFS(M)  eye ${JSON.stringify(s.eye)}  ${JSON.stringify(s.at)}  ${JSON.stringify(s.layers)}`);
}
console.log(`wrote ${out} (${(pcm.length / 4 / r.sr).toFixed(1)} s)`);
