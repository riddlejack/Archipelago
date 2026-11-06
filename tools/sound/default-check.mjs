// Sound on by default, at one level, in all twelve places (Jack, October 30 and November 5, 2026): a headless check
// under the browser's own autoplay rule (Chrome told to require the visitor's activation, as a real Chrome does;
// muted, so nothing plays aloud).
//   node tools/sound/default-check.mjs <base-url> [only: a regexp over the places' names]
// 1. The rule: a context made without a gesture is suspended.
// 2. A click carried: on the islands page, a click and Enter; the room (Arrakis) runs on arrival with no click there.
// 3. Each of the six islands and six rooms, reached by its address (no activation carried): the speaker shows on;
//    before any gesture the context is made (when the page is idle) but suspended, and the place's recordings are
//    already fetched; a scroll does not start it; the first click does. Then its sound, tapped at the mix's end and
//    measured by ffmpeg (EBU R128), with the pointer off the photographs (a room's sound follows the photograph it
//    names, and the one under the pointer is named first): each bed at its main passages between -34 and -23 LUFS,
//    a quiet passage between -42 and -28; the touches (Elevation's hand in the water, Holy Cities' candle) with a loudest momentary between
//    -32 and -14 (Elevation's hand and stone: 0.5 to 6 dB over its shore's bed, which plays while the pointer rests,
//    since November 5, evening). A lost focus fades it out and back.
// 4. The first touch is heard: Elevation reached by its address, the pointer moved over the water, and the first
//    click on it (the gesture that starts the sound) drops a stone that is heard (the cue waited for the context).
// 5. Reduced motion (it still starts), the speaker's "off" kept on the next page (nothing made there), ?sound=off.
// Prints a line a check, and a table of the places' levels.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from '../page-checks/cdp.mjs';

const [base, onlyArg] = process.argv.slice(2);
if (!base) throw new Error('usage: default-check.mjs <base-url> [only]');
const only = onlyArg ? new RegExp(onlyArg) : null;
const W = 1440, H = 900;
const work = mkdtempSync(join(tmpdir(), 'sound-check-'));
const b = await launch({ width: W, height: H, dpr: 1, prefix: 'sound-default-', args: ['--mute-audio', '--autoplay-policy=document-user-activation-required'] });
const { page } = b;
await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}` });
const ev = (x) => page.ev(x);
const waitFor = async (expr, ms = 60000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { if ((await ev(expr)) === true) return true; await sleep(250); }
  throw new Error(`timed out: ${expr}`);
};
let pointerAt = [0, 0];
const move = (x, y) => { pointerAt = [x, y]; return page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); };
const onPhoto = () => ev(`!!document.elementFromPoint(${pointerAt[0]}, ${pointerAt[1]})?.closest('figure[data-photo]')`);
const click = async (x, y) => {
  await move(x, y);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const scroll = (dy) => page.send('Input.synthesizeScrollGesture', { x: W * 0.7, y: H * 0.5, yDistance: -dy, speed: 1200, gestureSourceType: 'mouse' });
const results = [];
const check = (where, what, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${where.padEnd(18)} ${what}${detail ? `  (${detail})` : ''}`); };
const state = () => ev(`window.__sound ? window.__sound.state() : null`);
const fetched = () => ev(`performance.getEntriesByType('resource').filter((e) => e.name.includes('/_sound/')).length`);
const speakerOn = () => ev(`(() => { const b = document.querySelector('.sound-toggle'); return b ? b.getAttribute('aria-pressed') : null; })()`);
/** A point on the page's own ground: nothing a click would act on (a photograph, a link, a control, words). */
const neutral = () => ev(`(() => {
  const not = 'figure, img, picture, video, canvas[data-click], a, button, input, label, summary, p, h1, h2, h3, h4, li, nav, dialog, [role=dialog], [data-no-candle], .sound-toggle';
  for (const [fx, fy] of [[0.06, 0.95], [0.5, 0.06], [0.96, 0.5], [0.06, 0.5], [0.5, 0.95], [0.3, 0.3], [0.7, 0.7]]) {
    const e = document.elementFromPoint(innerWidth * fx, innerHeight * fy);
    if (e && !e.closest(not)) return [innerWidth * fx, innerHeight * fy];
  }
  return [innerWidth * 0.06, innerHeight * 0.95];
})()`);

/** Start tapping the mix's end (the limiter) for `s` seconds once the context runs: window.__cap resolves to the
 *  PCM (16-bit stereo, base64) and its rate. Started without awaiting, so the page can be played meanwhile. */
const startCapture = (s) => ev(`(() => {
  const m = window.__sound && window.__sound.mix();
  if (!m) { window.__cap = Promise.resolve(null); return false; }
  const c = m.ctx;
  window.__cap = (async () => {
    if (c.state !== 'running') await new Promise((r) => { const f = () => { if (c.state === 'running') { c.removeEventListener('statechange', f); r(); } }; c.addEventListener('statechange', f); });
    const sp = c.createScriptProcessor(4096, 2, 2), z = c.createGain();
    z.gain.value = 0;
    const L = [], R = [];
    let n = 0;
    const want = Math.round(${s} * c.sampleRate);
    await new Promise((done) => {
      sp.onaudioprocess = (e) => {
        if (n >= want) return;
        L.push(new Float32Array(e.inputBuffer.getChannelData(0)));
        R.push(new Float32Array(e.inputBuffer.getChannelData(1)));
        n += e.inputBuffer.length;
        if (n >= want) done();
      };
      m.out.connect(sp); sp.connect(z).connect(c.destination);
    });
    try { m.out.disconnect(sp); } catch (e) {}
    sp.disconnect(); z.disconnect();
    const pcm = new Int16Array(n * 2);
    let k = 0;
    for (let i = 0; i < L.length; i++) for (let j = 0; j < L[i].length; j++) {
      pcm[k++] = Math.max(-1, Math.min(1, L[i][j])) * 32767;
      pcm[k++] = Math.max(-1, Math.min(1, R[i][j])) * 32767;
    }
    const bytes = new Uint8Array(pcm.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { sr: c.sampleRate, b64: btoa(bin) };
  })();
  return true;
})()`);
let caps = 0;
/** The capture's loudness: integrated (I), loudest momentary (M, 400 ms) and true peak, by ffmpeg's ebur128. */
const endCapture = async () => {
  const r = await ev(`window.__cap`);
  if (!r || r.__error) return null;
  const pcm = Buffer.from(r.b64, 'base64');
  const f = join(work, `cap-${caps++}.wav`);
  writeFileSync(f, wav(pcm, r.sr));
  const out = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'verbose', '-i', f, '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stderr;
  rmSync(f, { force: true });
  const tail = out.slice(out.lastIndexOf('Summary:'));
  const num = (x) => (x === undefined || x === '-inf' ? -Infinity : Number(x));
  const I = num(tail.match(/I:\s+(-?[\d.]+|-inf) LUFS/)?.[1]);
  const peak = num(tail.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1]);
  let M = -Infinity;
  for (const m of out.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)/g)) if (Number(m[1]) >= 0.4) M = Math.max(M, num(m[2]));
  return { I, M, peak };
};
const measure = async (s) => { await startCapture(s); return endCapture(); };
const fmt = (L) => (L ? `I ${L.I.toFixed(1)} LUFS, M max ${L.M.toFixed(1)}, peak ${L.peak.toFixed(1)} dBTP` : 'no capture');
const levels = [];
/** Scroll so the window's middle stands `frac` of a screen below the top of the element `sel` matches. */
const scrollTo = async (sel, frac) => {
  const y = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; return e.getBoundingClientRect().top + scrollY + ${frac} * innerHeight - innerHeight / 2; })()`);
  if (y === null) return false;
  await ev(`scrollTo(0, ${y})`);
  return true;
};

// 1. the rule itself: a context made without the visitor's activation stays suspended
await page.send('Page.navigate', { url: `${base}/` });
await waitFor(`document.readyState === 'complete'`);
check('chrome', 'a context made without a gesture is suspended (the real autoplay rule is on)', (await ev(`(() => { const c = new AudioContext(); const s = c.state; c.close(); return s; })()`)) === 'suspended');

// 2. a click carried over Enter: the room runs on arrival with no click of its own
if (!only || only.test('enter')) {
  await page.send('Page.navigate', { url: `${base}/lab/islands/?island=sand-to-sea` });
  await waitFor(`document.documentElement.dataset.island === 'sand-to-sea' && 'live' in document.documentElement.dataset && !!window.__sound`, 120000).catch(() => {});
  await sleep(1500);
  const [x, y] = await neutral();
  await click(x, y);
  await sleep(1500);
  const r = await ev(`(() => { const a = [...document.querySelectorAll('a.room__enter[data-enter]')].find((e) => e.offsetParent); if (!a) return null; const r = a.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  if (r) {
    await click(r[0], r[1]);
    await waitFor(`location.pathname.startsWith('/photography/') && document.readyState === 'complete' && !!window.__sound`, 60000).catch(() => {});
    await sleep(2500);
    const s = await state();
    check('enter → arrakis', 'the room runs on arrival, no click on it (the Enter click carried)', s && s.ctx === 'running' && (await ev('navigator.userActivation.hasBeenActive')) === true, JSON.stringify({ path: await ev('location.pathname'), ctx: s && s.ctx }));
    await sleep(2000);
    const L = await measure(6);
    levels.push(['enter → arrakis', 'opener (the cape at night)', L]);
    check('enter → arrakis', 'its opener sounds at once', L && L.I > -36 && L.I < -24, fmt(L));
  } else check('enter → arrakis', 'an Enter link on the islands page', false);
}

// 3. the twelve places, each reached by its address
const ISLAND = (id) => ({ name: `island ${id}`, url: `/lab/islands/?island=${id}`, ready: `document.documentElement.dataset.island === ${JSON.stringify(id)} && 'live' in document.documentElement.dataset`, at: [['start view', null, null, 'bed']] });
const PLACES = [
  { ...ISLAND('sand-to-sea'), recordings: true },
  { ...ISLAND('abisko') },
  { ...ISLAND('high-places'), recordings: true },
  { ...ISLAND('australia') },
  { ...ISLAND('holy-cities'), recordings: true },
  { ...ISLAND('wyoming'), recordings: true, settle: 4000 },
  { name: 'room abisko', url: '/photography/abisko/', at: [['the night', null, null, 'quiet'], ['the day', '#day', 1.2, 'bed']] },
  { name: 'room elevation', url: '/photography/elevation/', recordings: true, lake: true },
  { name: 'room holy-cities', url: '/photography/holy-cities/', recordings: true, candle: true, at: [['the Vatican (opener)', null, null, 'bed'], ['the nave (Jerusalem)', '#jerusalem', 1, 'quiet']] },
  { name: 'room arrakis', url: '/photography/arrakis/', recordings: true, debug: '__arrakisSound', at: [['the cape (opener)', null, null, 'bed'], ['the desert', '#morocco', 1, 'bed'], ['the rain (Barcelona)', '.sts-bcn', 0.3, 'bed'], ['the greening', '.sts-bcn', 2.2, 'bed'], ['the beach (Mallorca)', '#mallorca', 0.8, 'bed'], ['Cinque Terre', '#cinque-terre', 0.8, 'bed']] },
  { name: 'room australia', url: '/photography/australia/', debug: '__australiaSound', at: [['the Apostles (opener)', null, null, 'bed'], ['the library', '#library', 1, 'quiet'], ['the coast', '#coast', 1.5, 'bed'], ['the mountains', '#mountains', 1.5, 'bed']] },
  { name: 'room wyoming', url: '/photography/wyoming/', recordings: true, settle: 3000, debug: '__wyomingRoomSound', at: [['the opener', null, null, 'bed'], ['the water', '#water', 0.8, 'bed'], ['the ride', '#ride', 0.8, 'bed'], ['the fire', '#fire', 0.6, 'quiet']] },
];
for (const p of PLACES) {
  if (only && !only.test(p.name)) continue;
  await page.send('Page.navigate', { url: base + p.url });
  await waitFor(`${p.ready ?? `document.readyState === 'complete'`} && !!document.querySelector('.sound-toggle')`, 120000).catch(() => {});
  await sleep(2500);
  check(p.name, 'speaker shows on, no switch in the address', (await speakerOn()) === 'true');
  const s0 = await state(), n0 = await fetched();
  check(p.name, 'before a gesture: made when idle, suspended' + (p.recordings ? ', its recordings fetched' : ''), s0 && s0.ctx === 'suspended' && (!p.recordings || n0 > 0), JSON.stringify({ ctx: s0 && s0.ctx, fetched: n0 }));
  await scroll(H * 0.6);
  await sleep(1200);
  check(p.name, 'a scroll does not start it (the browsers do not count one)', ((await state()) || {}).ctx === 'suspended');
  await ev('scrollTo(0, 0)');
  await sleep(600);
  const [x, y] = await neutral();
  await click(x, y);
  // (the context's resume can take a second or two on a machine under load)
  await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
  const s1 = await state();
  check(p.name, 'the first click starts it', s1 && s1.ctx === 'running', JSON.stringify({ ctx: s1 && s1.ctx, at: [Math.round(x), Math.round(y)] }));
  await sleep(p.settle ?? 1500);
  for (const [what, sel, frac, kind] of p.at ?? []) {
    if (sel && !(await scrollTo(sel, frac))) { check(p.name, `${what}: ${sel} is on the page`, false); continue; }
    // The pointer is taken off the photographs before a passage is measured. A room names the photograph under the
    // pointer (hover) over the largest in view, and its sound follows the named one: Abisko's day plays that
    // photograph's recorded wind. The first click leaves the pointer near the top of the window, and after the jump
    // to #day it rested on the calm photograph there (abisko-20250321-009, 0.84 m/s; the day at -36.2 LUFS) rather
    // than the one in view (-010, 3.5 m/s; -26.0). Until November 5 the ice's call, held fixed on its card at the top
    // after such a jump, stood under the pointer and hid the photograph from it; 1612e30e (Jack: the call must not
    // follow the scroll) left the call in its own section. The pointer goes out of the window, as a visitor's does
    // who came by a link: the page's own ground in Abisko's day is the ice, where a resting pointer cracks it (a
    // dwell, heard in the capture).
    await sleep(1200);
    let moved = '';
    if (await onPhoto()) {
      await move(-5, -5);
      moved = '; the pointer taken off a photograph, out of the window';
    }
    await sleep(2300);
    const L = await measure(6);
    const w = p.debug ? await ev(`window.${p.debug} && JSON.stringify(window.${p.debug}(), (k, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)`) : '';
    const named = await ev(`document.querySelector('.room[data-active]')?.dataset.active ?? ''`);
    levels.push([p.name, what, L]);
    const [lo, hi] = kind === 'quiet' ? [-42, -28] : [-34, -23];
    check(p.name, `${what}: ${kind === 'quiet' ? 'quiet, under the main passages' : 'its bed plays at the common level'}`, L && L.I >= lo && L.I <= hi && L.peak < -1, `${fmt(L)}${named ? `; ${named}` : ''}${moved}${w ? `; ${w}` : ''}`);
  }
  if (p.lake) {
    // Elevation (changed on purpose, November 5, evening: Jack heard "a disproportionate amount of water noise" on a
    // still lake and asked for "gentle environmental noise"): while the pointer rests, the shore's birds and air at
    // the common level, no water; a hand moving through the water and a stone are heard over them, but barely (at
    // most 6 dB over the bed's loudest moment). Until then the room was silent at rest and the hand was its only sound.
    await ev('scrollTo(0, innerHeight)');
    await sleep(2500);
    const rest = await measure(4);
    levels.push([p.name, 'the shore at rest (birds, air)', rest]);
    check(p.name, 'the shore while the pointer rests: its bed at the common level', rest && rest.I >= -34 && rest.I <= -23 && rest.peak < -1, fmt(rest));
    const water = await findWater();
    if (!water) check(p.name, 'water found under the pointer', false);
    else {
      await startCapture(5);
      for (let t = 0; t < 3.2; t += 0.03) {
        await move(water[0] + Math.sin(t * 3) * 260, water[1] + Math.sin(t * 5) * 30);
        await sleep(30);
      }
      await click(water[0], water[1]);
      const L = await endCapture();
      levels.push([p.name, 'a hand through the water, a stone', L]);
      check(p.name, 'a hand through the water and a stone: heard over the shore, barely (0.5 to 6 dB over its loudest moment)', L && rest && L.M - rest.M >= 0.5 && L.M - rest.M <= 6 && L.peak < -1, `${fmt(L)}; ${(L && rest ? L.M - rest.M : NaN).toFixed(1)} dB over the shore`);
    }
  }
  if (p.candle) {
    // Jerusalem's nave, and a candle lit by a click on its floor
    const to = await ev(`(() => { const g = window.__candles && window.__candles.geometry && window.__candles.geometry(); return g ? g.top + g.height * 0.5 - innerHeight * 0.5 : -1; })()`);
    await ev(`scrollTo(0, ${to})`);
    await sleep(5000);
    await startCapture(5);
    let lit = false;
    for (let fy = 0.62; fy <= 0.94 && !lit; fy += 0.04) for (const fx of [0.5, 0.42, 0.58]) {
      await click(W * fx, H * fy);
      await sleep(200);
      if ((await ev(`window.__candles && window.__candles.info().lastClick`)) === 'lit') { lit = true; break; }
    }
    const L = await endCapture();
    levels.push([p.name, 'a candle lit', L]);
    check(p.name, 'a candle lit in the nave: heard, a few dB over a bed', lit && L && L.M >= -32 && L.M <= -14 && L.peak < -1, fmt(L));
  }
  // the window losing focus fades it out; coming back fades it in
  // (headless keeps its focus: the page is told it has lost it, as a real window's blur would)
  await ev(`(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); })()`);
  await sleep(800);
  const gOff = await ev(`window.__sound.mix().master.gain.value`);
  await ev(`(() => { delete document.hasFocus; window.dispatchEvent(new Event('focus')); })()`);
  await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
  await sleep(600);
  const s2 = await state();
  const gOn = await ev(`window.__sound.mix().master.gain.value`);
  check(p.name, 'focus lost fades it out, back fades it in', gOff < 0.01 && gOn > 0.9 && s2.ctx === 'running', JSON.stringify({ gOff: Math.round(gOff * 1000) / 1000, gOn: Math.round(gOn * 1000) / 1000, ctx: s2.ctx }));
}

/** Where the pointer is over Elevation's water: the page scrolled a screen down (the lake under the dawn's band; at
 *  the very top the opening band covers it), then a sweep of the window, the first row whose moves make skim cues
 *  (played or, before the context runs, queued). */
async function findWater() {
  await ev('scrollTo(0, innerHeight)');
  await sleep(1200);
  for (const fy of [0.5, 0.65, 0.35, 0.8]) {
    const before = await state();
    for (let fx = 0.3; fx <= 0.95; fx += 0.02) { await move(W * fx, H * fy); await sleep(16); }
    const after = await state();
    if (after.cues + after.queued > before.cues + before.queued) return [W * 0.62, H * fy];
  }
  return null;
}

// 4. the first touch is heard: the click that starts the sound is a stone in the lake, heard whole (a stone alone
//    renders at a loudest momentary of -36 LUFS, peak -10 dBTP: samples.ts level-touch-elevation-stone; before the
//    master came up at once for a waiting touch, it played under the start's fade, at -38 and peak -26)
if (!only || only.test('first touch')) {
  await page.send('Page.navigate', { url: `${base}/photography/elevation/` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && !!window.__sound && window.__sound.state().ctx === 'suspended'`, 60000).catch(() => {});
  await sleep(2500);
  const water = await findWater();
  const s0 = await state();
  if (!water) check('first touch', 'water found under the pointer', false);
  else {
    await startCapture(2);
    await click(water[0], water[1]);
    const L = await endCapture();
    const s1 = await state();
    check('first touch', "Elevation's first click, a stone in the water, starts the sound and is heard", s0.ctx === 'suspended' && s1.ctx === 'running' && L && L.M > -40 && L.peak > -20, `${fmt(L)}; cues ${s1.cues}, before ${JSON.stringify({ ctx: s0.ctx, queued: s0.queued })}`);
  }
}

// 5. reduced motion: the sound still starts at the first click (its beds and the visitor's sounds stay)
if (!only || only.test('settings')) {
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.send('Page.navigate', { url: `${base}/photography/abisko/` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000);
  await sleep(2000);
  {
    const [x, y] = await neutral();
    await click(x, y);
    await sleep(2500);
    const L = await measure(4);
    check('abisko reduced', 'under reduced motion it still starts and plays', ((await state()) || {}).ctx === 'running' && L && L.I > -45, fmt(L));
  }
  await page.send('Emulation.setEmulatedMedia', { features: [] });

  // the speaker: off for the visit, on the next page too, and nothing made or fetched there
  {
    const r = await ev(`(() => { const b = document.querySelector('.sound-toggle'); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await click(r[0], r[1]);
    await sleep(1000);
    const s = await state();
    check('abisko', 'the speaker turns it off', s.wanted === false && (await speakerOn()) === 'false' && s.ctx === 'suspended', JSON.stringify({ wanted: s.wanted, ctx: s.ctx }));
    await page.send('Page.navigate', { url: `${base}/photography/elevation/` });
    await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000);
    await sleep(2500);
    const [x, y] = await neutral();
    await click(x, y);
    await sleep(1500);
    const s3 = await state();
    check('elevation', 'off stays off on the next page, nothing made or fetched', (await speakerOn()) === 'false' && s3.ctx === null && (await fetched()) === 0, JSON.stringify({ ctx: s3.ctx }));
    // and back on for the rest of the visit
    const r2 = await ev(`(() => { const b = document.querySelector('.sound-toggle'); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await click(r2[0], r2[1]);
    await sleep(1000);
    check('elevation', 'the speaker turns it back on', ((await state()) || {}).ctx === 'running');
  }

  // ?sound=off: no module, no speaker, for the visit; ?sound=on brings it back
  await page.send('Page.navigate', { url: `${base}/photography/abisko/?sound=off` });
  await waitFor(`document.readyState === 'complete'`, 60000);
  await sleep(2500);
  check('abisko', '?sound=off: no speaker, no sound module', !(await ev(`!!document.querySelector('.sound-toggle') || !!window.__sound`)));
  await page.send('Page.navigate', { url: `${base}/photography/holy-cities/` });
  await waitFor(`document.readyState === 'complete'`, 60000);
  await sleep(2500);
  check('holy-cities', '?sound=off is kept for the visit', !(await ev(`!!document.querySelector('.sound-toggle')`)));
  await page.send('Page.navigate', { url: `${base}/photography/abisko/?sound=on` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000).catch(() => {});
  check('abisko', '?sound=on brings the speaker back', await ev(`!!document.querySelector('.sound-toggle')`));
}

await b.close();
rmSync(work, { recursive: true, force: true });
console.log('\nlevels (tapped at the mix\'s end, EBU R128 over each capture):');
for (const [where, what, L] of levels) console.log(`  ${where.padEnd(18)} ${what.padEnd(36)} ${fmt(L)}`);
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
