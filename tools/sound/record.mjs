// A screen recording with its sound, headless (muted: nothing plays aloud on the Mac), of the sound prototypes.
//   node tools/sound/record.mjs <base-url> <island|room> <out.mp4>
// The picture is Chrome's screencast (each painted frame with its time); the sound is the page's own mix, tapped at
// its end (the limiter) into a MediaRecorder and sent out chunk by chunk through a DevTools binding, so a page that
// navigates (Enter's descent into the room) loses at most the last quarter second. Each page's sound starts on its
// own clock; the pieces are laid on the picture's timeline by wall-clock time, then muxed with ffmpeg.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from '../page-checks/cdp.mjs';

const [base, which, outFile] = process.argv.slice(2);
if (!base || !which || !outFile) throw new Error('usage: record.mjs <base-url> <island|room> <out.mp4>');
const W = 1440, H = 900;
const work = mkdtempSync(join(tmpdir(), 'sound-rec-'));
mkdirSync(join(work, 'f'));

const b = await launch({ width: W, height: H, dpr: 1, prefix: 'sound-rec-', args: ['--mute-audio'] });
const { page } = b;
const frames = [];
const audio = new Map(); // segment id -> { t0, chunks: Buffer[] }
const CAST = { format: 'jpeg', quality: 72, maxWidth: W, maxHeight: H, everyNthFrame: 1 };
let casting = false;
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(5), ...a);
let T0 = Date.now();

page.on(async (m) => {
  if (m.method === 'Page.screencastFrame') {
    const { data, metadata, sessionId } = m.params;
    const f = join(work, 'f', `${String(frames.length).padStart(5, '0')}.jpg`);
    writeFileSync(f, Buffer.from(data, 'base64'));
    frames.push({ f, t: metadata.timestamp });
    page.send('Page.screencastFrameAck', { sessionId });
  } else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId && casting) {
    // a cross-document navigation ends the screencast with the old renderer: start it again on the new page
    page.send('Page.startScreencast', CAST);
  } else if (m.method === 'Runtime.bindingCalled' && m.params.name === '__recSend') {
    const { id, t0, b64 } = JSON.parse(m.params.payload);
    if (!audio.has(id)) audio.set(id, { t0, chunks: [] });
    audio.get(id).chunks.push(Buffer.from(b64, 'base64'));
  }
});
await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Runtime.addBinding', { name: '__recSend' });
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
// a returning visitor: the first-visit cards have been seen (they are not what this records)
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}` });

const ev = (x) => page.ev(x);
const waitFor = async (expr, ms = 60000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await ev(expr) === true) return true; await sleep(250); }
  throw new Error(`timed out: ${expr}`);
};
const click = async (x, y) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const key = async (k, code = k) => {
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: k === 'Enter' ? 13 : 16 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: k === 'Enter' ? 13 : 16 });
};
const scroll = (dy, speed = 600) => page.send('Input.synthesizeScrollGesture', { x: W * 0.7, y: H * 0.5, yDistance: -dy, speed, gestureSourceType: 'mouse' });
/** Start tapping this page's mix (after its context runs). */
const tap = () => ev(`(async () => {
  for (let i = 0; i < 80 && !(window.__sound && window.__sound.mix() && window.__sound.state().ctx === 'running'); i++) await new Promise(r => setTimeout(r, 100));
  const m = window.__sound && window.__sound.mix();
  if (!m) return 'no mix';
  const dest = m.ctx.createMediaStreamDestination();
  m.out.connect(dest);
  const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000 });
  const id = Math.random().toString(36).slice(2), t0 = Date.now();
  rec.ondataavailable = async (e) => {
    if (!e.data.size) return;
    const u = new Uint8Array(await e.data.arrayBuffer());
    let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    window.__recSend(JSON.stringify({ id, t0, b64: btoa(s) }));
  };
  rec.start(250);
  window.__rec = rec;
  addEventListener('pagehide', () => { try { rec.stop(); } catch (e) {} });
  return 'recording ' + m.ctx.state;
})()`);
const speaker = async () => {
  const r = await ev(`(() => { const b = document.querySelector('.sound-toggle'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  if (!r) throw new Error('no speaker control');
  await click(r[0], r[1]);
};
const cues = () => ev(`window.__sound ? window.__sound.state().cues : -1`);

casting = true;
T0 = Date.now();

if (which === 'island') {
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=abisko&sound=on` });
  await waitFor(`'live' in document.documentElement.dataset && !!document.querySelector('.sound-toggle')`, 90000);
  log('live');
  await sleep(1500);
  await speaker();
  log('speaker', await tap());
  await sleep(7000);
  // a click on the ice: try points across the island's middle until one lands on ice (the cue counts it)
  let hit = false;
  for (const [fx, fy] of [[0.5, 0.62], [0.42, 0.66], [0.58, 0.6], [0.5, 0.7], [0.36, 0.58], [0.64, 0.68]]) {
    const n = await cues();
    await click(W * fx, H * fy);
    await sleep(350);
    if (await cues() > n) { hit = true; log('ice at', fx, fy); break; }
    await sleep(900);
  }
  if (!hit) log('no click landed on the ice');
  await sleep(5000);
  await key('Enter');
  log('enter');
  await waitFor(`location.pathname.includes('/photography/abisko')`, 20000).catch(() => log('no room'));
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 30000).catch(() => log('room not ready'));
  log('room', await ev(`window.__sound && JSON.stringify(window.__sound.state())`));
  await sleep(1500);
  // the visitor's first key in the room: its sound starts there (Chrome and Safari keep a new page silent until then)
  await key('Shift', 'ShiftLeft');
  log('room tap', await tap());
  await sleep(6500);
} else {
  await page.send('Page.navigate', { url: `${base}/photography/abisko/?sound=on` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000);
  await sleep(2500);
  await speaker();
  log('speaker', await tap());
  await sleep(4000);
  // to the scrubber (the band's second beat), and a hand dragging it back and forth
  const toScrub = await ev(`(() => { const t = document.querySelector('[data-scrub] [role=slider], [data-scrub-track], .scrub__track') || document.querySelector('[data-scrub]'); const band = document.querySelector('[data-sky-band="loop"]'); return band ? band.getBoundingClientRect().top + scrollY + innerHeight * 1.3 : 0; })()`);
  await scroll(toScrub - (await ev('scrollY')), 1400);
  await sleep(2500);
  const tr = await ev(`(() => { const s = document.querySelector('[data-scrub]'); const t = s && (s.querySelector('[role=slider]') || s.querySelector('[class*=track]')); const r = (t || s).getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width, (t || s).className]; })()`);
  log('track', JSON.stringify(tr));
  if (tr && tr[2] > 50) {
    const [x0, y, w] = tr;
    const xs = [];
    for (let i = 0; i <= 50; i++) xs.push(x0 + w * (0.25 + 0.35 * Math.sin((Math.PI * i) / 25) ** 2));
    for (let i = 0; i <= 40; i++) xs.push(x0 + w * (0.25 - 0.12 * Math.sin((Math.PI * i) / 40)));
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: xs[0], y });
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: xs[0], y, button: 'left', clickCount: 1 });
    for (const x of xs) { await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await sleep(55); }
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: xs[xs.length - 1], y, button: 'left', clickCount: 1 });
    log('dragged, cues', await cues());
  }
  await sleep(1500);
  // down through the rest of the night's photographs and the whiteout into the day, at a reading pace
  const gap = await ev(`(() => { const g = document.querySelector('.ground-gap[data-to="light"], [data-ground-gap][data-to="light"]'); return g ? g.getBoundingClientRect().top + scrollY : 0; })()`);
  log('gap at', gap);
  let y = await ev('scrollY');
  while (y < gap - H * 0.2) { await scroll(Math.min(900, gap - H * 0.2 - y), 1800); await sleep(350); y = await ev('scrollY'); }
  for (let i = 0; i < 10; i++) { await scroll(H * 0.3, 500); await sleep(250); }
  log('day?', await ev(`document.documentElement.dataset.groundPhase || document.querySelector('[data-ground-phase]')?.dataset.groundPhase`));
  await sleep(3500);
  // the ice, clicked where nothing else is: points whose element is the room's own ground (no photograph, words,
  // control, rail or the team's strip), spread across the window
  const spots = await ev(`(() => {
    const out = [];
    const not = 'figure, img, picture, video, a, button, input, p, h1, h2, h3, h4, li, dl, nav, header, aside, [data-team], [class*=rail], [class*=caption], [role=dialog]';
    for (let y = 0.2; y <= 0.85; y += 0.08) for (let x = 0.2; x <= 0.95; x += 0.05) {
      const e = document.elementFromPoint(innerWidth * x, innerHeight * y);
      if (e && !e.closest(not)) out.push([x, y]);
    }
    return out;
  })()`);
  log('ice spots', spots.length);
  let n = 0;
  const pickOrder = [0.5, 0.15, 0.85, 0.35, 0.65, 0.05, 0.95].map((q) => spots[Math.floor(q * (spots.length - 1))]).filter(Boolean);
  for (const [fx, fy] of pickOrder) {
    const before = await cues();
    await click(W * fx, H * fy);
    await sleep(300);
    if (await cues() > before) { n++; log('crack at', fx.toFixed(2), fy.toFixed(2)); }
    else if (await ev(`!!document.querySelector('[role=dialog]:not([hidden]), dialog[open]')`)) { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); }
    await sleep(n ? 2200 : 300);
    if (n >= 3) break;
  }
  log('cracks', n);
  // on through the day's photographs and their winds
  for (let i = 0; i < 8; i++) { await scroll(H * 0.45, 700); await sleep(900); }
  await sleep(2000);
}
casting = false;
await page.send('Page.stopScreencast');
await ev(`window.__rec && window.__rec.state === 'recording' && window.__rec.stop()`);
await sleep(800);
await b.close();

// the picture: each frame held until the next
const list = frames.map((fr, i) => `file '${fr.f}'\nduration ${Math.max(0.001, ((frames[i + 1]?.t ?? fr.t + 0.04) - fr.t)).toFixed(4)}`).join('\n') + `\nfile '${frames[frames.length - 1].f}'\n`;
writeFileSync(join(work, 'frames.txt'), list);
const start = frames[0].t * 1000;
const inputs = [], delays = [];
let k = 0;
for (const [, seg] of audio) {
  const f = join(work, `a${k}.webm`);
  writeFileSync(f, Buffer.concat(seg.chunks));
  inputs.push('-i', f);
  delays.push(`[${k + 1}:a]adelay=${Math.max(0, Math.round(seg.t0 - start))}:all=1[a${k}]`);
  k++;
}
const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(work, 'frames.txt'), ...inputs];
if (k) {
  const mixIn = Array.from({ length: k }, (_, i) => `[a${i}]`).join('');
  args.push('-filter_complex', `${delays.join(';')};${mixIn}amix=inputs=${k}:normalize=0[aout]`, '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '160k');
}
args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '23', '-preset', 'medium', '-movflags', '+faststart', '-shortest', outFile);
execFileSync('ffmpeg', args);
console.log(`wrote ${outFile}: ${frames.length} frames, ${k} sound segment(s)`);
rmSync(work, { recursive: true, force: true });
