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
// The rooms' toys (November 5, night), checked within their places: Abisko's team hovered (each dog's voice for its act,
// never the same take twice in a row, Jack's shutter 0.5 s on, a little over the bed; ?poke= silent); Australia's gull
// (the ghost's toss silent, the visitor's corn ticking as it lands, the pecks, the wingbeats when clicked); Abisko's
// island (a click on the ice sends the team barking, under the crack). November 6: Abisko's room team set off by a scroll
// from its stand (barks and yips, runners and paws, over the day's bed), the gull's caw as seed brings it back (alone,
// the beds muted), the library's lamps clicking under a hand (a click a lamp, never two at once, a few dB over the
// library; the room's own filling clicking softly, under the hand's), Abisko's whiteout without its rush; the gull's margin over the surf from its own stretches
// against a 10 s bed (site-m4f).
// The trip (November 6): from each room to another island's room by the site bar, the room's sound out within 150 ms,
// the island's in at the common level and falling over the film's last third, back on Escape, the next room running.
// Holy Cities' room (November 6): a bed in each part but Elsewhere, which is silent; ten candles lit fast each heard, a
// few dB over one; the palms' ghost silent, the visitor's pointer through the fronds rustling them and a click gusting.
// Wyoming's room, the fire (N40, November 6): its crackle on the drawn fire at the common level, a few dB over the
// evening's bed, up with the stoke, quieter under its rows, gone away from it; the act's sizzle once, at the iron's
// contact; a strum each time the pointer comes onto a guitar, none while it moves on one or comes straight back;
// ?firesound=0&brandsound=0&guitarsound=0 silent.
// Wyoming's room, his family's horses (W1, November 6): their hooves heard at every landing drawn in the window, in step
// with the frames, under the ride's bed; none with the file out of the window; a snort now and then; the wrangler's
// horse snorting softly as he greets the pointer; ?famhooves=0 silent.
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
/** Go to `url` and wait for its page (the old one marked first: a navigation to the address already open reloads it,
 *  and a wait on the old page's globals would pass at once) */
const goto = async (url, ready, ms = 120000) => {
  await ev('window.__leaving = true');
  await page.send('Page.navigate', { url });
  await waitFor(`!window.__leaving && ${ready}`, ms).catch(() => {});
};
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
const startCapture = (s, mixOf = 'window.__sound && window.__sound.mix()') => ev(`(() => {
  const m = ${mixOf};
  if (!m) { window.__cap = Promise.resolve(null); return false; }
  const c = m.ctx;
  window.__cap = (async () => {
    if (c.state !== 'running') await new Promise((r) => { const f = () => { if (c.state === 'running') { c.removeEventListener('statechange', f); r(); } }; c.addEventListener('statechange', f); });
    const sp = c.createScriptProcessor(4096, 2, 2), z = c.createGain();
    z.gain.value = 0;
    const L = [], R = [];
    let n = 0;
    window.__c0 = null;
    const want = Math.round(${s} * c.sampleRate);
    await new Promise((done) => {
      sp.onaudioprocess = (e) => {
        if (window.__c0 === null) window.__c0 = e.playbackTime;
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
    return { sr: c.sampleRate, b64: btoa(bin), c0: window.__c0 };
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
  const Ms = [];
  for (const m of out.matchAll(/t:\s*([\d.]+)\s+TARGET:[^M]*M:\s*(-?[\d.]+|-inf)/g)) {
    if (Number(m[1]) >= 0.4) M = Math.max(M, num(m[2]));
    Ms.push([Number(m[1]), num(m[2])]);
  }
  return { I, M, peak, Ms, c0: r.c0 };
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

// The rooms' toys (November 5, 2026, night; Jack: the gull's corn, pecks and wings, the sled dogs' barks and yips
// when hovered, his camera's click): what the visitor sets going is heard, a little over the place's bed; what the
// ghost or a debug address does is not. Each toy logs what it played (site/src/sound/takes.ts, window.__toySounds).
const toyLog = () => ev(`window.__toySounds ? window.__toySounds() : []`);
/** The loudest momentary (400 ms) over the toys' own stretches of a capture, from each one's scheduled time. */
const toyM = (L, entries, span = 0.7) => {
  let M = -Infinity;
  for (const e of entries) {
    const off = e.at - L.c0;
    for (const [t, m] of L.Ms) if (t >= off + 0.1 && t <= off + span) M = Math.max(M, m);
  }
  return M;
};
/** Never the same take twice in a row of a kind. */
const noRepeat = (entries) => {
  const last = {};
  for (const e of entries) {
    if (last[e.kind] === e.take) return false;
    last[e.kind] = e.take;
  }
  return true;
};
/** The median momentary (400 ms) of a capture, from its first 0.4 s on. */
const medM = (L) => { const v = L.Ms.filter(([t]) => t >= 0.4).map(([, m]) => m).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : -Infinity; };
/** The place's beds bus muted (or back), so a capture holds the visitor's sounds alone at the mix's end (their level
 *  set against the bed's own capture, as emitters-check.mjs's ?emitters=solo does for the islands). */
const muteBeds = (mute) => ev(`(() => { const m = window.__sound.mix(); if (${mute}) { if (m.__bedsWas === undefined) m.__bedsWas = m.beds.gain.value; m.beds.gain.value = 0; } else if (m.__bedsWas !== undefined) { m.beds.gain.value = m.__bedsWas; delete m.__bedsWas; } return m.beds.gain.value; })()`);
const TEAM_IDS = ['dog1', 'dog2', 'dog3', 'dog4', 'dog5', 'dog6', 'dog7', 'dog8', 'musher', 'jack'];

/** Hover a figure of Abisko's team as a visitor does: over its button's box until the team says it was poked. */
async function hoverFigure(id) {
  const keys = await ev(`[...document.querySelectorAll('.team__key')].map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })`);
  const k = keys[TEAM_IDS.indexOf(id)];
  if (!k) return false;
  for (let fy = 0.3; fy <= 0.8; fy += 0.1) for (let fx = 0.3; fx <= 0.7; fx += 0.1) {
    await move(k[0] + k[2] * fx, k[1] + k[3] * fy);
    await sleep(25);
    if ((await ev(`window.__teamState().pokes.includes('${id}')`)) === true) return true;
  }
  return false;
}

async function teamChecks(p) {
  // the team strip in the window's middle, the team left to stand in the column (it does when the page rests)
  const toTeam = () => ev(`(() => { const e = document.querySelector('[data-team]'); scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight * 0.45); })()`);
  await toTeam();
  await move(W * 0.5, H * 0.08);
  await waitFor(`window.__teamState().phase === 'stand' && window.__teamState().speed < 0.05`, 30000).catch(() => {});
  await sleep(1200);
  const bed = await measure(4);
  levels.push([p.name, 'the team standing (its bed)', bed]);
  const n0 = (await toyLog()).length;
  await startCapture(12);
  const hit = {};
  for (const id of ['dog6', 'dog8', 'jack', 'dog3', 'dog6']) {
    hit[id] = (await hoverFigure(id)) || hit[id];
    await sleep(1700);
    await move(W * 0.5, H * 0.08);
    await sleep(400);
  }
  const L = await endCapture();
  const log = (await toyLog()).slice(n0);
  const of = (dog, kind) => log.filter((e) => e.name === `dog:${dog}` && e.kind === kind);
  check(p.name, 'the team: a dog hovered gives its act\'s voice (the barker two barks, the hopper a yip, the howler a howl)', of('dog6', 'bark').length >= 2 && of('dog8', 'yip').length >= 1 && of('dog3', 'howl').length >= 1, JSON.stringify({ hit, played: log.map((e) => `${e.name.replace('dog:', '')}/${e.kind}#${e.take}`) }));
  check(p.name, 'the team: never the same take twice in a row of a kind', noRepeat(log), log.filter((e) => e.kind === 'bark').map((e) => e.take).join(','));
  const shot = log.find((e) => e.name === 'jack');
  check(p.name, 'Jack hovered: his shutter 0.5 s on, when the drawing\'s camera is up and its blades close', !!shot && shot.lead >= 0.4 && shot.lead <= 0.52, shot ? `scheduled ${shot.lead.toFixed(3)} s after the hover` : 'no shutter');
  const M = toyM(L, log, 0.9);
  levels.push([p.name, 'the team hovered (dogs, Jack)', { ...L, M }]);
  check(p.name, 'the team heard a little over its bed (the toys\' loudest moment -32 to -19, mix.ts\'s range for the visitor\'s sounds, at least 3 dB over the bed\'s)', M >= -32 && M <= -19 && M - bed.M >= 3 && L.peak < -1, `${fmt({ ...L, M })}; ${(M - bed.M).toFixed(1)} dB over the bed's loudest moment`);
  // The visitor's scroll sets the standing team off (November 6, 2026; Jack, §9, on the island's: "once someone clicks
  // the ice and the dogs take off, we need them to make noises like dogs barking or yipping"): the island's burst of
  // barks and yips as it lunges, then its runners and paws across the strip (sound/team-start.ts roomTeamOff), heard as
  // the team's hovered voices are: in mix.ts's range for the visitor's sounds and at least 3 dB over the strip's bed
  // (measured over 9 s), the burst over its first 1.6 s. The bed is measured with the stand held (site-m1j9, November 6):
  // the pointer rests on the musher, who only waves and is silent, and a figure under the pointer holds the stand as a
  // poke does (_team.ts ALONE_S counts from the last poke and not at all while a figure is hovered), so a loaded machine's
  // 9 s can no longer outlast the stand's 14 s and leave the team running before the scroll; then the pointer leaves the
  // strip and the scroll sets it off. Since the take-off's lunge (site-xw2) the burst comes at its first frame, as before.
  await toTeam();
  await move(W * 0.5, H * 0.08);
  await waitFor(`window.__teamState().phase === 'stand' && window.__teamState().speed < 0.05`, 30000).catch(() => {});
  const held = await hoverFigure('musher');
  await sleep(600);
  const bed9 = await measure(9);
  levels.push([p.name, 'the team standing, over 9 s', bed9]);
  await move(W * 0.5, H * 0.08);
  const stoodThrough = await ev(`window.__teamState().phase`);
  const n4 = (await toyLog()).length;
  await startCapture(7);
  await scroll(60);
  const T = await endCapture();
  const off = (await toyLog()).slice(n4).filter((e) => e.name === 'room-team');
  const burst = off.find((e) => e.kind === 'burst'), run = off.find((e) => e.kind === 'run');
  const Mb = burst && T ? toyM(T, [burst], 1.6) : -Infinity;
  levels.push([p.name, 'the take-off (its burst\'s 1.6 s)', T && { ...T, M: Mb }]);
  check(p.name, 'the team set off by a scroll from its stand: barks and yips, then the runners and paws', !!burst && !!run, `${off.map((e) => `${e.kind} ${e.gain.toFixed(2)}`).join(', ') || `nothing played (${JSON.stringify(await ev('window.__teamState().phase'))})`}; the stand held by the musher hovered: ${held}, still standing after the bed: ${stoodThrough === 'stand'}`);
  check(p.name, 'the take-off heard as the team\'s other sounds are (its burst\'s loudest moment -32 to -19, at least 3 dB over the bed\'s over 9 s)', Mb >= -32 && Mb <= -19 && Mb - bed9.M >= 3 && T.peak < -1, `M ${Mb.toFixed(1)}, ${(Mb - bed9.M).toFixed(1)} dB over the bed (M ${bed9.M.toFixed(1)}); ${fmt(T)}`);
  // a debug address's repeated pokes (?poke=) are the page's, not the visitor's: silent
  await page.send('Page.navigate', { url: `${base}${p.url}?poke=dog6` });
  await waitFor(`document.readyState === 'complete' && !!window.__sound`, 60000).catch(() => {});
  await sleep(2500);
  const [x, y] = await neutral();
  await click(x, y);
  await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
  await toTeam();
  await move(W * 0.5, H * 0.08);
  await sleep(9000);
  const pokes = await ev(`window.__teamState().pokes`);
  check(p.name, '?poke=dog6 (its pokes repeat every 4 s): silent', (await toyLog()).length === 0, JSON.stringify({ played: (await toyLog()).length, ctx: ((await state()) || {}).ctx, pokes }));
}

async function gullChecks(p) {
  const strip = '.au-slot--gull:not(.au-slot--gull-cameo)';
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(strip)}); scrollTo(0, e.getBoundingClientRect().top + scrollY - innerHeight * 0.5); })()`);
  await move(W * 0.97, H * 0.05);
  const n0 = (await toyLog()).length;
  // the ghost's toss comes once the strip is whole in the window and the page rests; the bird forages after it
  const ghosted = await waitFor(`window.__gull.log().some((l) => l.why === 'ghost')`, 15000).catch(() => false);
  await sleep(4500);
  const quiet = (await toyLog()).slice(n0);
  check(p.name, 'the gull: the ghost\'s toss and the bird\'s forage after it are silent', ghosted && quiet.length === 0, JSON.stringify({ ghosted, played: quiet.length, mode: (await ev('window.__gull.state()')).mode }));
  // (the bed over 10 s, longer than the surf's 7 s swell, so it holds a crest as the gull's 16 s capture does: over 4 s
  // it often missed one, and the check compared a crest against a trough; site-m4f, November 6)
  const bed = await measure(10);
  levels.push([p.name, 'the gull\'s strip (its bed, the coast, 10 s)', bed]);
  // the visitor's toss: a click on the sand a little ahead of the bird; then the bird eating
  const s = await ev(`(() => { const g = window.__gull.state(), r = document.querySelector('${strip} canvas').getBoundingClientRect(); return { box: g.box, left: r.left, top: r.top }; })()`);
  const n1 = (await toyLog()).length;
  await startCapture(16);
  await click(Math.min(s.left + s.box.x1 + 110, W * 0.85), s.top + s.box.y1 - 4);
  await move(W * 0.97, H * 0.05);
  await waitFor(`window.__toySounds().slice(${n1}).some((e) => e.kind === 'peck')`, 14000).catch(() => {});
  await sleep(600);
  // the bird clicked: it runs and takes off
  const g2 = await ev(`window.__gull.state()`);
  const n2 = (await toyLog()).length;
  await click(s.left + (g2.box.x0 + g2.box.x1) / 2, s.top + (g2.box.y0 + g2.box.y1) / 2);
  await move(W * 0.97, H * 0.05);
  const L = await endCapture();
  const log = (await toyLog()).slice(n1);
  const chips = log.filter((e) => e.kind === 'chip'), again = log.filter((e) => e.kind === 'chip-again');
  const pecks = log.filter((e) => e.kind === 'peck'), wings = log.slice(n2 - n1).filter((e) => e.kind.startsWith('wing'));
  check(p.name, 'the gull: corn thrown by a click ticks as it lands (one tick a chip, 5 to 7, lighter where a bounced one settles)', chips.length >= 5 && chips.length <= 7 && again.length <= chips.length, `${chips.length} chips, ${again.length} settling`);
  check(p.name, 'the gull: it eats that corn, a peck heard for each grain taken', pecks.length >= 1, `${pecks.length} pecks`);
  check(p.name, 'the gull: clicked, it runs and flies off, its wingbeats heard', wings.length >= 3, wings.map((e) => e.kind).join(' '));
  check(p.name, 'the gull: never the same take twice in a row of a kind', noRepeat(log));
  // (each toy's own level is set on offline renders, tools/sound/samples.ts level-toy-gull: the corn and the pecks
  // about 5 dB under the coast's surf, the wingbeats 1 to 2 dB over it; live, under the surf's swell, they are checked
  // not to rise over it)
  // (the gull's own stretches, from each sound's scheduled time: the whole capture's loudest moment is often the surf's
  // own crest, which says nothing of the gull; site-m4f)
  const Mw = toyM(L, wings, 0.6), Mg = toyM(L, log, 0.7);
  levels.push([p.name, 'the gull: corn, pecks, wings (the capture)', L], [p.name, 'the gull: its own stretches', { ...L, M: Mg }], [p.name, 'the gull: its wingbeats\' stretch', { ...L, M: Mw }]);
  const top = L.Ms.filter(([t]) => t >= 0.4).reduce((a, b) => (b[1] > a[1] ? b : a), [0, -Infinity]);
  const nearTop = log.map((e) => [e.kind, e.at - L.c0 - top[0]]).filter(([, d]) => Math.abs(d) < 1).map(([k, d]) => `${k} ${d.toFixed(2)}`).join(', ');
  check(p.name, 'the gull: never over the surf\'s own loudest moment by more than 3 dB', Mg - bed.M <= 3 && L.peak < -1, `its stretches' loudest M ${Mg.toFixed(1)}, ${(Mg - bed.M).toFixed(1)} dB over the bed's loudest moment (M ${bed.M.toFixed(1)}, over 10 s); the wingbeats' stretch ${(Mw - bed.M).toFixed(1)}; ${fmt(L)}, its loudest at ${top[0].toFixed(1)} s (the gull's sounds within 1 s of it: ${nearTop || 'none'})`);
  // The caw (November 6, 2026; Jack, §10: "a little caw maybe as it comes back in when you throw more grain"): seed thrown
  // while the bird is away brings it back, and it calls once as its glide comes into the window; its own flights stay
  // silent. Measured alone (the beds muted): heard, under the surf's loudest moment, no more than 6 dB under its median.
  // (by the capture's end it has come back by itself: it is sent off again, from the ground)
  await waitFor(`['stand', 'forage', 'walk', 'sit', 'settle', 'scrape'].includes(window.__gull.state().mode)`, 15000).catch(() => {});
  await sleep(500);
  const g3 = await ev(`window.__gull.state()`);
  await click(s.left + (g3.box.x0 + g3.box.x1) / 2, s.top + (g3.box.y0 + g3.box.y1) / 2);
  await move(W * 0.97, H * 0.05);
  await waitFor(`window.__gull.state().mode === 'away'`, 8000).catch(() => {});
  await sleep(800);
  const away = (await ev(`window.__gull.state()`)).mode;
  const n3 = (await toyLog()).length;
  await muteBeds(true);
  await startCapture(10);
  await click(Math.min(s.left + s.box.x1 + 110, W * 0.85), s.top + s.box.y1 - 4);
  await move(W * 0.97, H * 0.05);
  const C = await endCapture();
  await muteBeds(false);
  const caws = (await toyLog()).slice(n3).filter((e) => e.kind === 'caw');
  const Mc = C ? toyM(C, caws, 0.8) : -Infinity;
  levels.push([p.name, 'the gull\'s caw, alone', C && { ...C, M: Mc }]);
  check(p.name, 'the gull: seed thrown while it is away brings it back, one call as it comes in', caws.length === 1, `${caws.length} calls (mode ${away} at the toss)${caws[0] ? `, gain ${caws[0].gain.toFixed(2)}` : ''}`);
  check(p.name, 'the gull\'s caw: heard, under the surf\'s loudest moment, at most 6 dB under its median', Mc <= bed.M && Mc >= medM(bed) - 6 && C.peak < -1, `M ${Mc.toFixed(1)} alone; the bed's median ${medM(bed).toFixed(1)}, loudest ${bed.M.toFixed(1)}`);
}

/** The reading room's lamps (November 6, 2026; Jack, §10: "when you hover over the little lamps, there's little like
 *  lamp switch clicks that turn on one for each individual dot that you illuminate or that gets illuminated"; §10, of
 *  the candles: "If I start spam clicking, it just goes silent instead of having a bunch of them play"). First with the
 *  room's own filling off (?lampfill=c): the plan in the window's middle, the pointer swept through it in rows; every
 *  lamp the hand lights clicks (as many clicks as lamps), never two at once (30 ms or more apart, the page paces the
 *  lamps to them), measured alone (the beds muted) against the library's bed over 10 s: a few dB over a quiet bed.
 *  Then as the room is by default (?lampfill=b): a touch of the hand lets the room fill itself, and its own lamps click
 *  softly, measured alone over 8 s with the pointer off the plan: one soft click a lamp, and under the hand's. */
async function lampChecks(p) {
  const plan = () => ev(`(() => { const r = window.__plan.canvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const arrive = async (q) => {
    await goto(base + p.url + q, `document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && !!window.__plan`);
    await sleep(2500);
    const [x, y] = await neutral();
    await click(x, y);
    await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
    await move(-5, -5);
    await scrollTo('#library', 1);
    await sleep(600);
    const [, t0, , h0] = await plan();
    if (Math.abs(t0 + h0 / 2 - H / 2) > 40) { await ev(`scrollBy(0, ${Math.round(t0 + h0 / 2 - H / 2)})`); await sleep(600); }
    await waitFor(`window.__plan.drawStart !== null`, 10000).catch(() => {});
    await sleep(600);
  };
  await arrive('?lampfill=c&ghost=off');
  // (every click the lamps played: window.__lampClicks, from the scene; the toys' log keeps only the last 60)
  const lampLog = () => ev(`window.__lampClicks ? window.__lampClicks() : []`);
  const n0 = (await lampLog()).length;
  const lit0 = await ev('window.__plan.handLit');
  await muteBeds(true);
  await startCapture(6);
  const [l, t, w, h] = await plan();
  for (let row = 0; row < 5; row++) {
    const fy = 0.2 + 0.15 * row;
    for (let k = 0; k <= 24; k++) {
      const fx = row % 2 ? 1 - k / 24 : k / 24;
      await move(Math.max(2, Math.min(W - 2, l + w * (0.1 + 0.8 * fx))), Math.max(2, Math.min(H - 2, t + h * fy)));
      await sleep(25);
    }
  }
  await move(-5, -5);
  const A = await endCapture();
  await muteBeds(false);
  const lit = (await ev('window.__plan.handLit')) - lit0;
  const clicks = (await lampLog()).slice(n0).filter((e) => !e.soft);
  const bed = await measure(10);
  const ats = clicks.map((e) => e.at).sort((a, b) => a - b);
  const gaps = ats.slice(1).map((a, i) => a - ats[i]);
  const most = Math.max(0, ...ats.map((a) => ats.filter((b) => b >= a && b < a + 0.5).length));
  const Ml = A ? toyM(A, clicks, 0.5) : -Infinity;
  levels.push([p.name, 'the library\'s bed, over 10 s', bed], [p.name, 'the lamps\' clicks, alone', A && { ...A, M: Ml }]);
  check(p.name, 'the lamps: the hand swept through the plan, a click for every lamp it lights, never two at once (30 ms or more apart)', lit >= 20 && clicks.length === lit && gaps.every((g) => g >= 0.0295), `${lit} lamps lit by the hand, ${clicks.length} clicks; shortest gap ${gaps.length ? Math.round(Math.min(...gaps) * 1000) : '-'} ms; most in half a second ${most}`);
  check(p.name, 'the lamps\' clicks: a few dB over the library (alone, between 6 dB under its median and 3 dB over its loudest moment)', Ml >= medM(bed) - 6 && Ml <= bed.M + 3 && A.peak < -1, `M ${Ml.toFixed(1)} alone; the bed's median ${medM(bed).toFixed(1)}, loudest ${bed.M.toFixed(1)}; peak ${A ? A.peak.toFixed(1) : '-'}`);
  // the room's own lamps, as it is by default: a short touch lets it fill (3 s after), then the pointer off the plan
  await arrive('?ghost=off');
  const [l2, t2, w2, h2] = await plan();
  for (let k = 0; k <= 6; k++) { await move(l2 + w2 * (0.45 + 0.02 * k), t2 + h2 * 0.3); await sleep(25); }
  await move(-5, -5);
  await waitFor(`window.__plan.roomStart !== null`, 8000).catch(() => {});
  const n2 = (await lampLog()).length;
  // (a lamp is on, and its click played, the moment it is given its time, though it lights a little later)
  const on2 = await ev('window.__plan.S.filter((s) => s.on).length');
  await muteBeds(true);
  await startCapture(8);
  const B = await endCapture();
  await muteBeds(false);
  const on3 = await ev('window.__plan.S.filter((s) => s.on).length');
  const soft = (await lampLog()).slice(n2);
  const Ms = B ? toyM(B, soft, 0.5) : -Infinity;
  levels.push([p.name, 'the room\'s own lamps\' clicks, alone', B && { ...B, M: Ms }]);
  check(p.name, 'the lamps: the room lighting its own lamps clicks once a lamp, softly (every one soft)', on3 - on2 >= 20 && soft.length === on3 - on2 && soft.every((e) => e.soft), `${on3 - on2} lamps came on by themselves in 8 s, ${soft.length} clicks (${soft.filter((e) => e.soft).length} soft)`);
  check(p.name, 'the room\'s own lamps: under the hand\'s clicks (3 dB or more) and no louder than the library\'s loudest moment', Ms <= Ml - 3 && Ms <= bed.M && B.peak < -1, `M ${Ms.toFixed(1)} alone; the hand's ${Ml.toFixed(1)}; the bed's loudest ${bed.M.toFixed(1)}; peak ${B ? B.peak.toFixed(1) : '-'}`);
}

// Wyoming's room, the fire (N40, November 6, 2026; Jack: "We need some fire crackling noises ... something for the
// noise the boot would make when it's getting branded ... maybe guitars strumming when you hover over them";
// site/src/sound/scenes/wyoming-fire.ts). The room on its ground (a wheel past the cover), the drawn fire's ring at the
// window's middle, the pointer off it: the crackle over the evening's bed (the crackle held silent for the bed alone,
// window.__wyFireSound.hold), up with the stoke while the pointer rests on the fire, quieter under the fire's
// photograph rows, gone over the ride. Then, the beds muted: a click on the fire is one act and one sizzle, heard at the
// iron's contact (the act's PRESS, 1.85 s after the click: its scheduled time on the context's clock, taken to the
// page's clock by getOutputTimestamp), a click while it runs only stokes; each guitar strummed as the pointer comes
// onto it, not while it moves on it, not when it comes straight back, again after the cool-down, the two guitars with
// their own takes. Last, the three switches off: nothing.
const FIRE_GUITARS = [[0.749, -3.223, 0.445, 3.25], [3.284, -0.893, 0.445, 1.66]];
async function fireChecks(p) {
  const fireUp = `!!(window.__room && window.__room.night && window.__room.night.state && window.__room.night.state.fire && window.__wyFireSound && window.__wyFireSound().ready && (window.__wyFireSound().bank || !window.__wyFireSound().on))`;
  const open = async (q) => {
    await goto(base + p.url + q, `document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && ${fireUp}`, 180000);
    const [x, y] = await neutral();
    await click(x, y);
    await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
    await waitFor(`['cover', 'end', 'free'].includes(document.querySelector('.room').dataset.wy)`, 120000).catch(() => {});
    // (the move waits for the room to be ready: a wheel every 2.5 s until it is on its ground)
    for (let i = 0; i < 25; i++) {
      if (await ev(`['end', 'free'].includes(document.querySelector('.room').dataset.wy)`)) break;
      await page.send('Input.synthesizeScrollGesture', { x: W * 0.6, y: H * 0.5, yDistance: -600, speed: 3000, gestureSourceType: 'mouse' });
      await sleep(2500);
    }
    return ev(`(() => { const i = window.__room.info(); return { ppm: i.ppm, pitch: i.PITCH, fire: window.__room.night.state.fire, SH: i.SH }; })()`);
  };
  const g = await open('').catch(() => null);
  if (!g || !g.fire) { check(p.name, 'the fire: drawn, its sound loaded', false, JSON.stringify(g)); return; }
  const sinP = Math.sin((g.pitch * Math.PI) / 180), cosP = Math.cos((g.pitch * Math.PI) / 180);
  const gAt = (k, qx, qy) => { const [gn, ge, gz, a] = FIRE_GUITARS[k]; const c = Math.cos(a), s = Math.sin(a); return [g.fire.x + (gn + c * qx - s * qy) * g.ppm, g.fire.y + ((ge + s * qx + c * qy) * sinP - (gz + 0.06) * cosP) * g.ppm]; };
  const fireDbg = () => ev(`window.__wyFireSound()`);
  const toFire = async () => {
    await ev(`scrollTo(0, ${Math.round(g.fire.y - H / 2)})`);
    await waitFor(`window.__room.night.state.passes > 5 && !/[.+]/.test(window.__room.info().states.slice(Math.max(0, Math.floor(scrollY / ${g.SH}) - 1), Math.floor((scrollY + innerHeight) / ${g.SH}) + 1))`, 90000).catch(() => {});
    await sleep(1500);
  };
  const viewY = async (y) => [y[0] - (await ev('scrollX')), y[1] - (await ev('scrollY'))];
  await toFire();
  await move(-5, -5);
  await sleep(2500);
  const L = await measure(6);
  const d0 = await fireDbg();
  await ev(`window.__wyFireSound.hold(true)`);
  await sleep(1200);
  const bed = await measure(6);
  await ev(`window.__wyFireSound.hold(false)`);
  levels.push([p.name, 'the fire\'s ring, the evening alone', bed], [p.name, 'the fire\'s ring, its crackle on the evening', L]);
  check(p.name, 'the fire\'s crackle at its ring: the passage at the common level, 3 to 14 dB over the evening\'s bed alone', !!L && !!bed && L.I >= -34 && L.I <= -23 && L.I - bed.I >= 3 && L.I - bed.I <= 14 && L.peak < -1, `${fmt(L)}; the bed alone ${fmt(bed)}; ${(L.I - bed.I).toFixed(1)} dB; crackle ${d0.level.toFixed(2)}`);
  // the pointer resting on the fire: its stoke, and the crackle with it
  const fc = await viewY([g.fire.x, g.fire.y - 0.3 * g.ppm]);
  await move(fc[0], fc[1]);
  await sleep(1200);
  const Lh = await measure(4);
  const dh = await fireDbg();
  // off the fire within the window (a move out of the window leaves the page's pointer where it was, on the fire)
  const [nx, ny] = await neutral();
  await move(nx, ny);
  levels.push([p.name, 'the pointer resting on the fire', Lh]);
  check(p.name, 'the pointer resting on the fire stokes it: the crackle 1 to 6 dB up', !!Lh && dh.stoke >= 0.2 && Lh.I - L.I >= 1 && Lh.I - L.I <= 6 && Lh.peak < -1, `${fmt(Lh)}; ${(Lh.I - L.I).toFixed(1)} dB over the unstoked ring; stoke ${dh.stoke.toFixed(2)}`);
  // under the fire's rows, and over the ride
  const rows = await ev(`(() => { const r = [...document.querySelectorAll('#fire figure.photo')].map((f) => f.getBoundingClientRect()).filter((b) => b.height > 0); return r.length ? [Math.min(...r.map((b) => b.top)) + scrollY, Math.max(...r.map((b) => b.bottom)) + scrollY] : null; })()`);
  if (rows) {
    // two thirds of the way down the rows, the ring well out of the window
    await ev(`scrollTo(0, ${Math.round(rows[0] + (rows[1] - rows[0]) * 0.67 - H / 2)})`);
    if (await onPhoto()) await move(-5, -5);
    await sleep(3500);
    const Lr = await measure(6);
    const dr = await fireDbg();
    // the crackle alone, the room's bed held at nothing (wyoming-room.ts's debug), here and at the ring
    await ev(`window.__wyomingRoomSound.bed(0)`);
    await sleep(1200);
    const ownR = await measure(6);
    await toFire();
    await move(nx, ny);
    // (the stoke left from the pointer's rest falls back over a few seconds once the fire is drawn again)
    await sleep(5000);
    const own = await measure(6);
    await ev(`window.__wyomingRoomSound.bed(1)`);
    const drop = own && ownR ? own.I - ownR.I : NaN;
    levels.push([p.name, 'under the fire\'s rows', Lr], [p.name, 'the crackle alone at the ring', own], [p.name, 'the crackle alone under the rows', ownR]);
    const dOwn = await fireDbg();
    check(p.name, 'under the fire\'s rows the crackle stays, quieter (its rows\' share, unstoked): alone, 5 to 12 dB under its level at the ring; the passage under the ring\'s', !!Lr && dr.level > 0 && dr.near === 0 && dr.stoke === 0 && dOwn.stoke < 0.02 && drop >= 5 && drop <= 12 && Lr.I < L.I && Lr.peak < -1, `${fmt(Lr)}; the crackle alone ${fmt(own)} at the ring, ${fmt(ownR)} under the rows: ${drop.toFixed(1)} dB; crackle ${dr.level.toFixed(2)} (near ${dr.near.toFixed(2)})`);
  } else check(p.name, 'the fire\'s rows on the page', false);
  await ev(`scrollTo(0, ${Math.round(g.fire.y - 2.6 * H)})`);
  await sleep(2000);
  const dw = await fireDbg();
  check(p.name, 'over the ride, before the fire: no crackle', dw.level === 0, `crackle ${dw.level}`);
  // the act, the beds muted
  await toFire();
  await muteBeds(true);
  const n0 = (await toyLog()).length;
  await startCapture(6);
  await sleep(300);
  const bc = await viewY([g.fire.x, g.fire.y - 0.25 * g.ppm]);
  await click(bc[0], bc[1]);
  const t = await ev(`(() => { const a = window.__room.night.state.act; const c = window.__sound.mix().ctx; const o = c.getOutputTimestamp(); return { t0: a.t0, ctx: o.contextTime, perf: o.performanceTime }; })()`);
  await sleep(600);
  await click(bc[0], bc[1]);
  const A = await endCapture();
  await muteBeds(false);
  const acts = await ev(`window.__room.night.state.act.acts`);
  const sz = (await toyLog()).slice(n0).filter((e) => e.name === 'fire-brand');
  const heard = sz[0] ? t.perf + (sz[0].at - t.ctx) * 1000 : NaN;
  const off = heard - (t.t0 + 1850);
  const Ms = A && sz[0] ? toyM(A, sz, 0.9) : -Infinity;
  levels.push([p.name, 'the brand\'s sizzle, alone', A && { ...A, M: Ms }]);
  check(p.name, 'a click on the fire: one act and one sizzle, at the iron\'s contact (within 40 ms of 1.85 s on); a second click while it runs only stokes', acts === 1 && sz.length === 1 && Math.abs(off) <= 40, `${acts} act(s), ${sz.length} sizzle(s); heard ${Number.isFinite(off) ? off.toFixed(0) : '-'} ms from the contact`);
  check(p.name, 'the sizzle a little over the fire\'s passage (its loudest moment between 6 dB under the passage\'s median and 4 dB over its loudest)', Ms >= medM(L) - 6 && Ms <= L.M + 4 && A.peak < -1, `M ${Ms.toFixed(1)} alone; the passage's median ${medM(L).toFixed(1)}, loudest ${L.M.toFixed(1)}; peak ${A ? A.peak.toFixed(1) : '-'}`);
  // the guitars, the beds muted
  await sleep(2500);
  await muteBeds(true);
  const n1 = (await toyLog()).length;
  await startCapture(15);
  for (const k of [0, 1]) {
    // its body's middle, and a point off it across its line (0.6 m), clear of its neck
    const c = await viewY(gAt(k, -0.11, 0)), out = await viewY(gAt(k, -0.11, 0.6));
    await move(out[0], out[1]); await sleep(300);
    // on, straight off and back (within the cool-down), then moving on it
    await move(c[0], c[1]); await sleep(60);
    await move(out[0], out[1]); await sleep(60);
    await move(c[0], c[1]);
    for (let i = 0; i < 10; i++) { await move(c[0] + Math.sin(i) * 10, c[1] + Math.cos(i) * 5); await sleep(40); }
    await move(out[0], out[1]); await sleep(1100);
    await move(c[0], c[1]); await sleep(2400);
    await move(out[0], out[1]); await sleep(300);
  }
  const Gc = await endCapture();
  await muteBeds(false);
  const strums = (await toyLog()).slice(n1).filter((e) => e.name.startsWith('guitar:'));
  const by = (k) => strums.filter((e) => e.name === `guitar:${k}`);
  const Mg = Gc ? toyM(Gc, strums, 1.2) : -Infinity;
  levels.push([p.name, 'a guitar strummed, alone', Gc && { ...Gc, M: Mg }]);
  check(p.name, 'each guitar strummed as the pointer comes onto it (twice each: on, and on again after the cool-down; not while it moves on it, not straight back), with its own takes', by(0).length === 2 && by(1).length === 2 && by(0).every((e) => e.kind === 'g1') && by(1).every((e) => e.kind === 'g2') && noRepeat(strums), `${by(0).length} + ${by(1).length} strums: ${strums.map((e) => `${e.kind}#${e.take}`).join(' ')}`);
  check(p.name, 'a strum a little over the fire\'s passage (its loudest moment between 6 dB under the passage\'s median and 5 dB over its loudest)', Mg >= medM(L) - 6 && Mg <= L.M + 5 && Gc.peak < -1, `M ${Mg.toFixed(1)} alone; the passage's median ${medM(L).toFixed(1)}, loudest ${L.M.toFixed(1)}; peak ${Gc ? Gc.peak.toFixed(1) : '-'}`);
  // the switches off
  const g2 = await open('?firesound=0&brandsound=0&guitarsound=0').catch(() => null);
  if (!g2 || !g2.fire) { check(p.name, '?firesound=0&brandsound=0&guitarsound=0: the fire drawn', false); return; }
  Object.assign(g, g2);
  await toFire();
  const n2 = (await toyLog()).length;
  const bc2 = await viewY([g.fire.x, g.fire.y - 0.25 * g.ppm]);
  await click(bc2[0], bc2[1]);
  const c0 = await viewY(gAt(0, -0.11, 0)), o0 = await viewY(gAt(0, -0.11, 0.6));
  await move(o0[0], o0[1]); await sleep(200); await move(c0[0], c0[1]); await sleep(2500);
  const ds = await fireDbg();
  const heardOff = (await toyLog()).slice(n2).filter((e) => /^(fire-|guitar:)/.test(e.name));
  check(p.name, '?firesound=0&brandsound=0&guitarsound=0: no crackle, no sizzle, no strum (the act and the strum still drawn and counted)', ds.level === 0 && heardOff.length === 0 && (await ev('window.__room.night.state.act.acts')) === 1 && (await ev('window.__room.night.state.strums')) >= 1, `crackle ${ds.level}; ${heardOff.length} sounds`);
}

// Wyoming's room, his family's horses (W1, November 6, 2026; Jack, of the island's riders the day before: "If there is
// horse audio, it is very, very quiet. I can't hear the horses moving or the hooves moving."; site/src/sound/scenes/
// wyoming-riders.ts). The room on its ground, the window over the ride, the file put in its upper half and let walk
// (window.__family.put): every landing its frames draw in the window is heard, in step (each footfall's time on the
// context's clock taken to the page's by getOutputTimestamp, against the page time of the frame that first draws the
// hoof down, read from the riders' own sound source every frame); the hooves alone (the room's bed held at nothing)
// under the ride's bed alone (the hooves held), their loudest moments about the bed's median; peaks under -3 dBTP. The
// file walking just over the window, out of it: nothing laid, nothing heard. A snort now and then while it is in the
// window. The pointer on the wrangler: he looks up and waves, and his horse's soft snort is heard. ?famhooves=0: none.
const BEAT_Y = 65;
async function ridersChecks(p) {
  const open = async (q) => {
    await goto(base + p.url + q, `document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 180000);
    const [x, y] = await neutral();
    await click(x, y);
    await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
    await waitFor(`['cover', 'end', 'free'].includes(document.querySelector('.room').dataset.wy)`, 120000).catch(() => {});
    for (let i = 0; i < 25; i++) {
      if (await ev(`['end', 'free'].includes(document.querySelector('.room').dataset.wy)`)) break;
      await page.send('Input.synthesizeScrollGesture', { x: W * 0.6, y: H * 0.5, yDistance: -600, speed: 3000, gestureSourceType: 'mouse' });
      await sleep(2500);
    }
    await scrollTo('#ride', 0.8);
    await waitFor(`!!window.__family && !!window.__wyRidersSound && window.__wyRidersSound().ready`, 90000).catch(() => {});
    if (!(await ev(`!!window.__family`))) return false;
    await ev(`window.__family.ready.then(() => true)`);
    await move(-5, -5);
    await sleep(1500);
    return true;
  };
  const rs = () => ev(`window.__wyRidersSound()`);
  /** the file's lead put at y (document px), and let walk (a frame drawn between: put() walks the file's clock 3 s on,
   *  and a put(null) before the next frame stepped them 3 s back) */
  const putAt = async (yExpr) => { await ev(`window.__family.put(${yExpr}).then(() => true)`); await sleep(150); await ev(`window.__family.put(null).then(() => true)`); await sleep(1000); };
  const putIn = () => putAt('scrollY + innerHeight * 0.45');
  const bedTo = async (v) => { await ev(`window.__wyomingRoomSound.bed(${v})`); await sleep(1300); };
  /** the pointer on the wrangler (his picture, as the riders file finds him), moving a little, for `ms`: how far he
   *  looked up (the most, 0..1) */
  const onLead = async (ms) => {
    const t = Date.now();
    let look = 0;
    for (let k = 0; Date.now() - t < ms; k++) {
      const i = await ev(`window.__family.info()`);
      if (!i || !i.look) { await sleep(60); continue; }
      look = Math.max(look, i.look[0]);
      if (i.lead) await move(i.lead[0] + Math.sin(k) * 6, i.lead[1] - 10 + Math.cos(k) * 4);
      await sleep(60);
    }
    await move(-5, -5);
    return look;
  };
  if (!(await open('').catch(() => false))) { check(p.name, 'his family: on the ride, its sound loaded', false); return; }
  const snort0 = (await rs()).snorts, seen0 = Date.now();
  // the ride's bed alone with the file in the window (the hooves and snorts held)
  await putIn();
  await ev(`window.__wyRidersSound.hold(true)`);
  await sleep(400);
  const bed = await measure(6);
  await ev(`window.__wyRidersSound.hold(false)`);
  // the passage: the bed and the hooves; the frames' landings recorded from the riders' source as each frame writes it
  await putIn();
  await ev(`(() => {
    window.__drawn = []; window.__drawnOn = true; let last = null;
    const B = [0.1, 0.35, 0.6, 0.85];
    const f = () => {
      const s = window.__wyRidersSound.src();
      if (s && (!last || s.at !== last.at)) {
        if (last) for (let i = 0; i < 6; i++) {
          const a = last.v[i * 3], c = s.v[i * 3];
          if (!s.on[i] || !last.on[i] || !(s.v[i * 3 + 1] > 0.05) || (c - a + 1) % 1 > 0.3) continue;
          for (let b = 0; b < 4; b++) { const l = B[b]; if (a <= c ? l > a && l <= c : l > a || l <= c) window.__drawn.push({ i, b, t: s.at, y: s.p[i * 3 + 1] - ${BEAT_Y} - scrollY }); }
        }
        last = s;
      }
      if (window.__drawnOn) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  })()`);
  const L = await measure(6);
  const T = await ev(`(() => { window.__drawnOn = false; const c = window.__sound.mix().ctx; const o = c.getOutputTimestamp(); return { drawn: window.__drawn, laid: window.__wyRidersSound.laid(), ctx: o.contextTime, perf: o.performanceTime, vh: innerHeight }; })()`);
  const inView = T.drawn.filter((d) => d.y > T.vh * 0.1 && d.y < T.vh * 0.9);
  const errs = [];
  for (const d of inView) {
    let best = Infinity;
    for (const e of T.laid) if (e.i === d.i && e.b === d.b) { const x = T.perf + (e.at - T.ctx) * 1000 - d.t; if (Math.abs(x) < Math.abs(best)) best = x; }
    if (Math.abs(best) < 150) errs.push(best);
  }
  errs.sort((a, b) => a - b);
  const q = (f) => (errs.length ? errs[Math.min(errs.length - 1, Math.floor(errs.length * f))] : NaN);
  const med = q(0.5), lo = q(0.05), hi = q(0.95);
  check(p.name, 'his family walking in the window: a footfall at every landing its frames draw there, in step (heard -15 to +50 ms from the frame that first draws the hoof down, 9 in 10; the median 0 to 35)', inView.length >= 8 && errs.length >= inView.length * 0.95 && med >= 0 && med <= 35 && lo >= -15 && hi <= 50, `${errs.length} of ${inView.length} landings in the window heard; error median ${med.toFixed(1)} ms, 5% ${lo.toFixed(1)}, 95% ${hi.toFixed(1)}, range ${errs.length ? `${errs[0].toFixed(1)} to ${errs[errs.length - 1].toFixed(1)}` : '-'}; ${T.laid.length} footfalls laid`);
  // the hooves alone: the room's bed held at nothing
  await putIn();
  await bedTo(0);
  const solo = await measure(6);
  await bedTo(1);
  const snorts = (await rs()).snorts - snort0, inS = (Date.now() - seen0) / 1000;
  levels.push([p.name, 'the ride, the bed alone (the file in view, its sound held)', bed], [p.name, 'the ride, the bed and the hooves', L], [p.name, 'the ride, the hooves alone', solo]);
  const dI = solo && bed ? solo.I - bed.I : NaN, dM = solo && bed ? solo.M - medM(bed) : NaN;
  check(p.name, 'their hooves heard with the ride\'s bed: alone 6 LU under to 3 LU over the bed alone, their loudest moment between 1 dB under the bed\'s median moment and 11 dB over it; the passage at the common level; peaks under -3 dBTP', !!solo && !!bed && !!L && dI <= 3 && dI >= -6 && dM >= -1 && dM <= 11 && L.I >= -34 && L.I <= -23 && L.peak < -3 && solo.peak < -3, `hooves ${fmt(solo)}; bed ${fmt(bed)}: ${dI.toFixed(1)} LU, their loudest ${dM.toFixed(1)} dB from the bed's median moment (${medM(bed).toFixed(1)}); the passage ${fmt(L)}, ${(L.I - bed.I).toFixed(1)} LU over the bed`);
  check(p.name, 'a snort now and then while the file is in the window (1 to 3 in its first 25 s or so)', snorts >= 1 && snorts <= 3, `${snorts} in ${inS.toFixed(0)} s`);
  // the file walking just over the window (its last horse an eighth of a window above it), out of it: nothing
  const gap = await ev(`(() => { const r = window.__family.info().riders.filter(Boolean); const d = r.slice(1).map((x, k) => Math.abs(x.y - r[k].y)).sort((a, b) => a - b); return d.length ? d[d.length >> 1] : 389; })()`);
  await ev(`scrollBy(0, Math.round(innerHeight * 2))`);
  await sleep(800);
  await bedTo(0);
  await putAt(`scrollY - innerHeight * 0.12 - 5 * ${gap}`);
  const walking = await ev(`(() => { const i = window.__family.info(); return i.running ? i.on.filter((s) => s !== null).length : 0; })()`);
  const f0 = (await rs()).footfalls;
  await startCapture(4);
  await sleep(1500);
  const r1 = await rs();
  const off = await endCapture();
  const f1 = (await rs()).footfalls;
  await bedTo(1);
  check(p.name, 'the file walking just over the window, out of it: no hooves (none laid, nothing heard)', r1.fresh && walking >= 4 && f1 === f0 && (!off || !(off.I > -60)), `${f1 - f0} footfalls; ${fmt(off)}; ${walking} riders on the path walking as it began, the source ${r1.fresh ? 'fresh' : 'stale'} at its middle`);
  // the greeting: the pointer on the wrangler, the hooves held and the bed at nothing (his horse's snort alone)
  await scrollTo('#ride', 0.8);
  await sleep(800);
  await ev(`window.__wyRidersSound.hold(true)`);
  await bedTo(0);
  await putAt('scrollY + innerHeight * 0.6');
  const h0 = (await ev(`window.__wyRidersSound.hellos()`)).length;
  await startCapture(4);
  const look = await onLead(2500);
  const G = await endCapture();
  await ev(`window.__wyRidersSound.hold(false)`);
  await bedTo(1);
  const hl = (await ev(`window.__wyRidersSound.hellos()`)).slice(h0);
  const hellos = hl.filter((e) => e.i === 0).length;
  levels.push([p.name, 'the wrangler\'s greeting, his horse\'s snort alone', G]);
  check(p.name, 'the pointer on the wrangler: he looks up and waves, and his horse\'s rings and soft snort are heard as it shakes its head (once; their loudest moment between the hooves\' loudest and 4 dB over the bed\'s loudest)', hellos === 1 && hl.length <= 2 && hl.every((e) => e.jingle >= 0) && look > 0.5 && !!G && !!solo && G.M >= solo.M && G.M <= bed.M + 4 && G.peak < -3, `${hellos} greeting(s) of his (${hl.map((e) => `rider ${e.i}, rings #${e.jingle}`).join('; ')}), his look ${look.toFixed(2)}; the rings and snort ${fmt(G)}; the hooves' loudest ${solo ? solo.M.toFixed(1) : '-'}, the bed's ${bed.M.toFixed(1)}`);
  // ?famhooves=0
  if (!(await open('?famhooves=0').catch(() => false))) { check(p.name, '?famhooves=0: his family on the ride', false); return; }
  await bedTo(0);
  await putAt('scrollY + innerHeight * 0.6');
  const z0 = await rs();
  await startCapture(4);
  const L0 = (await ev(`window.__family.info()`)).lead;
  const look0 = await onLead(2000);
  const Z = await endCapture();
  const z1 = await rs();
  const walked = await ev(`window.__family.info().v[0]`);
  await bedTo(1);
  check(p.name, '?famhooves=0: no hooves, no snort, no greeting heard (the file still walks and the wrangler still looks up)', !z1.on && z1.footfalls === z0.footfalls && z1.snorts === z0.snorts && z1.hellos === z0.hellos && (!Z || !(Z.I > -60)) && walked > 0.5 && look0 > 0.3, `${fmt(Z)}; ${z1.footfalls - z0.footfalls} footfalls, ${z1.snorts - z0.snorts} snorts, ${z1.hellos - z0.hellos} greetings; his pace ${walked}, his look ${look0.toFixed(2)} (his picture at ${JSON.stringify(L0)})`);
}

async function islandTeamCheck(p) {
  // Abisko's island: a click on the ice sends the resting team (it gets up for 0.8 s, then trots out), barking. The
  // click's own crack sounds with it, so the team is measured where the crack has died down and the burst has not yet
  // faded (1.0 to 1.5 s after the click), against the same stretch after a click that cracks the ice alone (the team
  // already under way).
  await waitFor(`!!window.__dogs && window.__dogs.state().state === 'rest'`, 40000).catch(() => {});
  await sleep(500);
  const n0 = (await toyLog()).length;
  // the crack's seed pinned (islands.ts, window.__iceSeed) for both clicks: Jack's crack, the boom, rings 3.2 s and a
  // new one each click, so its tail still sounds at 1.0 to 1.5 s and, unpinned, it decided the line (November 6, bead
  // site-jtgx: on main the "team" there read 4.2 dB over the bed and the crack alone 3.0; at 0.75 the team's gain, 4.5
  // and 4.3; with the short snap 1.0 and 0.7)
  await ev(`window.__iceSeed = ${Number(process.env.ICE_SEED ?? 4242)}`);
  const later = (L, t, a, b) => Math.max(...L.Ms.filter(([x]) => x >= t - L.c0 + a && x <= t - L.c0 + b).map(([, m]) => m), -Infinity);
  await startCapture(4);
  let at = null, t1 = 0;
  for (const [fx, fy] of [[0.5, 0.75], [0.4, 0.8], [0.6, 0.8], [0.5, 0.88], [0.3, 0.7], [0.7, 0.7]]) {
    await click(W * fx, H * fy);
    t1 = (await state()).time;
    await sleep(300);
    if ((await toyLog()).length > n0) { at = [fx, fy]; break; }
  }
  const L = await endCapture();
  const sent = (await toyLog()).slice(n0).find((e) => e.name === 'island-team' && e.kind.startsWith('start'));
  let crack = null, t2 = 0;
  if (at) { await startCapture(3); await click(W * at[0], H * at[1]); t2 = (await state()).time; crack = await endCapture(); }
  await ev('delete window.__iceSeed');
  const bed = levels.find(([w, x]) => w === p.name && x === 'start view')?.[2];
  const Mt = sent ? later(L, sent.at, 1.0, 1.5) : -Infinity, Mc = crack ? later(crack, t2, 1.0, 1.5) : -Infinity;
  levels.push([p.name, 'the ice clicked: crack and the team', L], [p.name, 'the team, 1 to 1.5 s on', { ...L, M: Mt }], [p.name, 'the crack alone, 1 to 1.5 s on', crack && { ...crack, M: Mc }]);
  const ran = (await toyLog()).slice(n0).some((e) => e.name === 'island-team' && e.kind === 'run');
  check(p.name, 'a click on the ice sends the team: barking and yipping as it gets up, then its paws and the sled\'s runners as it runs off', !!sent && ran, sent ? `${sent.kind}, gain ${sent.gain.toFixed(2)}; the run ${ran ? 'heard' : 'silent'}` : 'no team');
  // the team's barks over the same crack's tail (the click that sends it 0.8 to 1.0 dB over the crack alone on main, three
  // seeds; Jack, November 6: the dogs as built, N27), the two together no more than 7 dB over the bed (4.6 to 5.5)
  check(p.name, 'the team heard over the crack it comes with (0.4 dB or more over the same crack alone, 1 to 1.5 s on; the two no more than 7 dB over the bed)', !!bed && Mt - Mc >= 0.4 && Mt - bed.M >= -3 && Mt - bed.M <= 7 && L.peak < -1, `team ${(Mt - Mc).toFixed(1)} dB over the crack alone; with it ${(Mt - (bed?.M ?? NaN)).toFixed(1)} dB over the bed, the crack alone ${(Mc - (bed?.M ?? NaN)).toFixed(1)}; ${fmt(L)}`);
}

// 3. the twelve places, each reached by its address
const ISLAND = (id) => ({ name: `island ${id}`, url: `/lab/islands/?island=${id}`, ready: `document.documentElement.dataset.island === ${JSON.stringify(id)} && 'live' in document.documentElement.dataset`, at: [['start view', null, null, 'bed']] });
const PLACES = [
  { ...ISLAND('sand-to-sea'), recordings: true, pose: true, debug: '__soundZones' },
  { ...ISLAND('abisko'), team: true, pose: true, debug: '__soundZones' },
  { ...ISLAND('high-places'), recordings: true, pose: true, debug: '__soundZones' },
  { ...ISLAND('australia'), recordings: true, pose: true, debug: '__soundZones' },
  { ...ISLAND('holy-cities'), recordings: true, pose: true, debug: '__soundZones' },
  { ...ISLAND('wyoming'), recordings: true, settle: 4000, pose: true, debug: '__soundZones' },
  { name: 'room abisko', url: '/photography/abisko/', team: true, whiteout: true, at: [['the night', null, null, 'quiet'], ['the day', '#day', 1.2, 'bed']] },
  // Meteora's part plays the monks' chant over its photographs (November 6): the label 0.6 of a screen above the middle
  { name: 'room elevation', url: '/photography/elevation/', recordings: true, lake: true, debug: '__elevationSound', at: [['February (the winter lake, no dawn chorus)', '#hallstatt-february', 0.5, 'quiet'], ['Meteora (the chant)', '#meteora > .visit__label--sub', 1.1, 'quiet']] },
  // Holy Cities, section by section (changed on purpose November 6, Jack's §10 of November 5): a bed in every part but
  // Elsewhere; the Sepulchre close to quiet (no wind); the dome, 21 April and the Old City quiet, further off
  { name: 'room holy-cities', url: '/photography/holy-cities/', recordings: true, candle: true, holy: true, debug: '__holySound', at: [['the Vatican (opener)', null, null, 'bed'], ['the palms (#vatican)', '#vatican', 0.78, 'bed'], ['14 April, the dome', '#st-peters-dome', 1.2, 'quiet'], ['21 April', '#april-21', 0.63, 'quiet'], ['Florence, the descent\'s foot', '[data-hc-passage="duomo"]', 2.3, 'bed'], ['the Holy Sepulchre (Jerusalem)', '#jerusalem', 1, 'quiet'], ['the Western Wall', '#western-wall', 0.7, 'bed'], ['the Old City', '#old-city', 0.88, 'quiet'], ['Elsewhere', '#elsewhere', 0.78, 'none']] },
  { name: 'room arrakis', url: '/photography/arrakis/', recordings: true, debug: '__arrakisSound', at: [['the cape (opener)', null, null, 'bed'], ['the desert', '#morocco', 1, 'bed'], ['the rain (Barcelona)', '.sts-bcn', 0.3, 'bed'], ['the greening', '.sts-bcn', 2.2, 'bed'], ['the beach (Mallorca)', '#mallorca', 0.8, 'bed'], ['Cinque Terre', '#cinque-terre', 0.8, 'bed']] },
  { name: 'room australia', url: '/photography/australia/', gull: true, lamps: true, debug: '__australiaSound', at: [['the Apostles (opener)', null, null, 'bed'], ['the library', '#library', 1, 'quiet'], ['the coast', '#coast', 1.5, 'bed'], ['the mountains', '#mountains', 1.5, 'bed']] },
  // (changed on purpose November 6, N40: the fire's crackle brings its open stretch to the common level; it was quiet)
  { name: 'room wyoming', url: '/photography/wyoming/', recordings: true, settle: 3000, debug: '__wyomingRoomSound', riders: true, fire: true, at: [['the opener', null, null, 'bed'], ['the water', '#water', 0.8, 'bed'], ['the ride', '#ride', 0.8, 'bed'], ['the fire', '#fire', 0.6, 'bed']] },
];
for (const p of PLACES) {
  if (only && !only.test(p.name)) continue;
  await page.send('Page.navigate', { url: base + p.url });
  await waitFor(`${p.ready ?? `document.readyState === 'complete'`} && !!document.querySelector('.sound-toggle')`, 120000).catch(() => {});
  await sleep(2500);
  check(p.name, 'speaker shows on, no switch in the address', (await speakerOn()) === 'true');
  const s0 = await state(), n0 = await fetched();
  check(p.name, 'before a gesture: made when idle, suspended' + (p.recordings ? ', its recordings fetched' : ''), s0 && s0.ctx === 'suspended' && (!p.recordings || n0 > 0), JSON.stringify({ ctx: s0 && s0.ctx, fetched: n0 }));
  // (a zoned island is heard from where the eye is, and the scroll moves the island's camera: it goes back to the
  // start view after, so the start view is what is measured)
  const pose0 = p.pose ? await ev(`window.__island.handle.pose()`) : null;
  await scroll(H * 0.6);
  await sleep(1200);
  check(p.name, 'a scroll does not start it (the browsers do not count one)', ((await state()) || {}).ctx === 'suspended');
  await ev('scrollTo(0, 0)');
  if (pose0) await ev(`window.__island.handle.setPose(${JSON.stringify(pose0)})`);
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
    if (kind === 'none') { check(p.name, `${what}: silent`, !L || !(L.I > -60), `${fmt(L)}${w ? `; ${w}` : ''}`); continue; }
    const [lo, hi] = kind === 'quiet' ? [-42, -28] : [-34, -23];
    check(p.name, `${what}: ${kind === 'quiet' ? 'quiet, under the main passages' : 'its bed plays at the common level'}`, L && L.I >= lo && L.I <= hi && L.peak < -1, `${fmt(L)}${named ? `; ${named}` : ''}${moved}${w ? `; ${w}` : ''}`);
  }
  if (p.whiteout) {
    // Abisko's whiteout (changed on purpose November 6, 2026; Jack, §10: "I do not like the automatic scrolling
    // transition noise audio that plays. It's this big brush of air that doesn't really make sense ... It should match
    // the room, it shouldn't be a default"): its rush of white wind, 12 dB over the night at the cloud's full cover, is
    // gone; under the cloud the night's air and the day's snow cross as the ground does. At the gap's middle (the
    // cloud's full cover), no louder than the day's bed.
    await ev(`(() => { const e = document.querySelector('[data-ground-gap][data-to="light"]'); if (e) scrollTo(0, e.getBoundingClientRect().top + scrollY + e.offsetHeight / 2 - innerHeight / 2); })()`);
    if (await onPhoto()) await move(-5, -5);
    await sleep(3500);
    const L = await measure(6);
    const day = levels.find(([w, x]) => w === p.name && x === 'the day')?.[2];
    levels.push([p.name, 'the whiteout (its cover full)', L]);
    check(p.name, 'the whiteout: no rush of air, no louder than the day\'s bed', !!L && !!day && L.I >= -42 && L.I <= day.I + 1 && L.M <= day.M + 1 && L.peak < -1, `${fmt(L)}; the day ${day ? fmt(day) : 'not measured'}`);
  }
  if (p.lake) {
    // Elevation (changed on purpose, November 5, evening: Jack heard "a disproportionate amount of water noise" on a
    // still lake and asked for "gentle environmental noise"): while the pointer rests, the shore's birds and air at
    // the common level, no water; a hand moving through the water and a stone are heard over them, but barely (at
    // most 6 dB over the bed's loudest moment). Until then the room was silent at rest and the hand was its only sound.
    // Changed on purpose again November 6 (Jack, the night before: "the birds might be a little bit loud ... I also
    // don't think leaves make sense"): the forest lake's leaves, most of the shore's loudness, are gone with its
    // recording, and the spring birds that replace it sing 4 dB under the old ones, so the shore is a quiet bed now
    // (about -37 LUFS at the dawn, offline), as the library's or Jerusalem's nave are; the water is as it was ("I'm happy
    // with the water volume"), so a hand and a stone now stand higher over the birds: up to 9 dB over their loudest
    // moment (6.7 on the first build, its loudest momentary -27.7 LUFS as before).
    await ev('scrollTo(0, innerHeight)');
    await sleep(2500);
    const rest = await measure(4);
    levels.push([p.name, 'the shore at rest (birds, air)', rest]);
    check(p.name, 'the shore while the pointer rests: quiet, under the main passages', rest && rest.I >= -42 && rest.I <= -28 && rest.peak < -1, fmt(rest));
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
      check(p.name, 'a hand through the water and a stone: heard over the shore (0.5 to 9 dB over its loudest moment)', L && rest && L.M - rest.M >= 0.5 && L.M - rest.M <= 9 && L.peak < -1, `${fmt(L)}; ${(L && rest ? L.M - rest.M : NaN).toFixed(1)} dB over the shore`);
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
    if (p.holy) await holyCandles(p, L);
  }
  if (p.holy) await holyPalms(p);
  if (p.team && p.url.startsWith('/photography/')) await teamChecks(p);
  if (p.team && !p.url.startsWith('/photography/')) await islandTeamCheck(p);
  if (p.gull) await gullChecks(p);
  if (p.lamps) await lampChecks(p);
  if (p.riders) await ridersChecks(p);
  if (p.fire) await fireChecks(p);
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
  check(p.name, 'focus lost fades it out, back fades it in', gOff < 0.01 && gOn > 0.9 && s2.ctx === 'running', JSON.stringify({ gOff: Math.round(gOff * 1000) / 1000, gOn: Math.round(gOn * 1000) / 1000, ctx: s2.ctx, wanted: s2.wanted, focused: s2.focused, tripping: s2.tripping, retries: s2.retries }));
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

// The trip heard (November 6, 2026; Jack, the night before, §10: "I pressed the Wyoming room the audio from Palm Sunday
// keeps playing even as the intro film into Wyoming is playing but instead it should switch over and then there should
// be whatever dedicated intro flight audio we have for Wyoming"). From each room a click on another island's room in
// the site bar: the room's own sound out within 150 ms (its master at 0), the island's ground of sound in with the
// poster at the common level (its own mix, tapped: sound/trip.ts) and falling over the film's last third, the room's
// sound back as it was when the trip is cancelled (Escape), and the next room's own sound running when it opens.
const TRIPS = [
  ['room holy-cities', '/photography/holy-cities/', 'wyoming'],
  ['room wyoming', '/photography/wyoming/', 'holy-cities'],
  ['room abisko', '/photography/abisko/', 'australia'],
  ['room australia', '/photography/australia/', 'sand-to-sea'],
  ['room arrakis', '/photography/arrakis/', 'high-places'],
  ['room elevation', '/photography/elevation/', 'abisko'],
];
async function tripCheck(name, url, to) {
  const where = `trip ${name.replace('room ', '')}→${to}`;
  await goto(base + url, `document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && !!window.__trip`);
  await sleep(2500);
  const [x, y] = await neutral();
  await click(x, y);
  await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
  await sleep(2500);
  const href = await ev(`(() => { const d = JSON.parse(document.querySelector('[data-trips]').textContent); return d.islands.find((i) => i.id === ${JSON.stringify(to)}).href; })()`);
  const linkBox = () => ev(`(() => {
    const vis = (a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight ? r : null; };
    const a = [...document.querySelectorAll('[data-sitebar] a[href="${href}"]')].find(vis);
    if (a) { const r = a.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    const s = document.querySelector('[data-sitebar-fold] summary');
    if (!s || !vis(s)) return null;
    const r = s.getBoundingClientRect();
    return ['fold', r.left + r.width / 2, r.top + r.height / 2];
  })()`);
  let box = await linkBox();
  if (box && box[0] === 'fold') { await click(box[1], box[2]); await sleep(400); box = await linkBox(); }
  if (!box || box[0] === 'fold') { check(where, `a link to ${href} in the site bar`, false); return; }
  // every 10 ms from the click: the room's master, whether a trip is under way; every 100 ms the trip's sound (its
  // island, level and the film's progress), kept in the tab's sessionStorage to be read once the next room is open
  const watch = () => ev(`(() => {
    window.__tw = [];
    sessionStorage.removeItem('__tripReads');
    document.addEventListener('click', () => {
      const t0 = performance.now();
      const tick = () => { const s = window.__sound.state(); window.__tw.push([performance.now() - t0, s.master, s.tripping]); if (window.__tw.length < 120) setTimeout(tick, 10); };
      tick();
      const reads = [];
      setInterval(() => { if (window.__tripSound) { reads.push(window.__tripSound()); sessionStorage.setItem('__tripReads', JSON.stringify(reads)); } }, 100);
    }, { capture: true, once: true });
  })()`);
  const outIn = (tw) => { const z = tw.find(([, g]) => g !== null && g < 0.01); return z ? Math.round(z[0]) : null; };
  // (the readings are the page's own, every 10 ms: a long task on the page at the click holds them back, and the gap
  // before the first zero says so)
  const before = (tw) => { const i = tw.findIndex(([, g]) => g !== null && g < 0.01); return i > 0 ? `; the reading before it at ${Math.round(tw[i - 1][0])} ms, ${tw[i - 1][1].toFixed(2)}` : ''; };
  // first a trip cancelled: Escape half a second in, the room's sound back
  await watch();
  await click(box[0], box[1]);
  await sleep(500);
  const tw1 = await ev('window.__tw');
  const ts1 = await ev(`window.__tripSound ? window.__tripSound() : null`);
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(900);
  const s1 = await state();
  const tg1 = await ev(`window.__tripSound && window.__tripSound.mix ? window.__tripSound.mix().master.gain.value : null`);
  const o1 = outIn(tw1);
  check(where, 'the click: the room\'s sound out within 150 ms (its master at 0), a trip under way', o1 !== null && o1 <= 150 && tw1.some(([, , t]) => t), `master at 0 ${o1} ms after the click${before(tw1)}; ${ts1 ? `the trip's island ${ts1.id}` : 'no trip sound'}`);
  check(where, 'Escape: the room\'s sound back, the island\'s gone', !!s1 && !s1.tripping && s1.master > 0.9 && (tg1 === null || tg1 < 0.01) && ts1?.id === to, JSON.stringify({ tripping: s1?.tripping, master: s1 && Math.round(s1.master * 100) / 100, tripMaster: tg1 === null ? null : Math.round(tg1 * 1000) / 1000 }));
  // then the trip itself: the island's sound tapped over the poster and the film's first part, its level read until the
  // browser goes to the room
  await sleep(1500);
  box = await linkBox();
  if (!box || box[0] === 'fold') { check(where, `a link to ${href} in the site bar, again`, false); return; }
  await watch();
  await click(box[0], box[1]);
  await waitFor(`!!(window.__tripSound && window.__tripSound.mix && window.__sound.state().tripping)`, 3000).catch(() => {});
  await sleep(450);
  let L = null;
  await startCapture(1.6, 'window.__tripSound && window.__tripSound.mix()');
  try { L = await endCapture(); } catch { L = null; }
  const tw2 = await ev(`window.__tw`).catch(() => null);
  const o2 = Array.isArray(tw2) ? outIn(tw2) : null;
  levels.push([where, `${to}'s ground of sound over the poster`, L]);
  check(where, `${to}'s ground of sound in with the poster at the common level (-34 to -23 LUFS)`, !!L && L.I >= -34 && L.I <= -23 && L.peak < -1, `${fmt(L)}; the room's master at 0 ${o2 ?? '?'} ms after the click`);
  await waitFor(`!location.pathname.startsWith(${JSON.stringify(url)}) && document.readyState === 'complete'`, 30000).catch(() => {});
  const reads = JSON.parse((await ev(`sessionStorage.getItem('__tripReads')`).catch(() => null)) || '[]');
  const late = reads.filter((r) => r.p !== null && r.p >= 0.9), mid = reads.filter((r) => r.p !== null && r.p >= 0.2 && r.p <= 0.6);
  check(where, 'the island\'s sound whole through the film\'s first part, falling over its last third', mid.length > 0 && mid.every((r) => r.level > 0.95) && late.length > 0 && late.every((r) => r.level < 0.35), `${reads.length} reads; mid-film level ${mid.map((r) => r.level).join(',') || 'none'}; past 0.9 ${late.map((r) => r.level).join(',') || 'none'}`);
  await waitFor(`!location.pathname.startsWith(${JSON.stringify(url)}) && document.readyState === 'complete' && !!window.__sound`, 30000).catch(() => {});
  await sleep(2500);
  const s2 = await state().catch(() => null);
  check(where, 'the next room opens with its own sound running', !!s2 && s2.ctx === 'running' && s2.master > 0.5 && !s2.tripping, JSON.stringify({ path: await ev('location.pathname').catch(() => '?'), page: s2?.page, ctx: s2?.ctx, master: s2 && Math.round(s2.master * 100) / 100 }));
}
for (const [name, url, to] of TRIPS) if (!only || only.test(`trip ${name}`)) await tripCheck(name, url, to);

// 4. the first touch is heard: the click that starts the sound is a stone in the lake, heard whole (a stone alone
//    renders at a loudest momentary of -36 LUFS, peak -10 dBTP: samples.ts level-touch-elevation-stone; before the
//    master came up at once for a waiting touch, it played under the start's fade, at -38 and peak -26).
//    Changed November 6: the check asked for a capture's peak over -20 dBTP, and from November 5's shore on that was
//    the leafy shore's own (on 8818e993: M max -26.3, peak -16.3, three runs), whatever the stone did. With the shore
//    quiet the stone sets the capture again, and it varies with how much of its onset lands in the tap, which joins the
//    mix only once the context runs, a beat after the page has played the stone (seven runs on 1e48de2c's build: M max
//    -35.0 to -38.5, peak -18.6 to -25.7, every one with the stone played). So the fade is checked where it is made:
//    the master's gain 80 ms after the context runs is whole (it comes up in 15 ms for a waiting touch, over 0.35 s
//    otherwise: about 0.23 by then), the stone was played (a cue), and the capture is heard (M over -40).
if (!only || only.test('first touch')) {
  await page.send('Page.navigate', { url: `${base}/photography/elevation/` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && !!window.__sound && window.__sound.state().ctx === 'suspended'`, 60000).catch(() => {});
  await sleep(2500);
  const water = await findWater();
  const s0 = await state();
  if (!water) check('first touch', 'water found under the pointer', false);
  else {
    await ev(`(() => { const m = window.__sound.mix(), c = m.ctx; window.__gainAt = new Promise((r) => { const f = () => { if (c.state === 'running') { c.removeEventListener('statechange', f); setTimeout(() => r(m.master.gain.value), 80); } }; c.addEventListener('statechange', f); }); return true; })()`);
    await startCapture(2);
    await click(water[0], water[1]);
    const L = await endCapture();
    const s1 = await state();
    const g = await ev('window.__gainAt');
    check('first touch', "Elevation's first click, a stone in the water, starts the sound and is heard, the master up at once", s0.ctx === 'suspended' && s1.ctx === 'running' && s1.cues > 0 && g > 0.9 && L && L.M > -40, `${fmt(L)}; master ${Number(g).toFixed(2)} at 80 ms; cues ${s1.cues}, before ${JSON.stringify({ ctx: s0.ctx, queued: s0.queued })}`);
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

/** Holy Cities (November 6, Q3): ten candles lit fast along the nave's floor, each heard (a toy entry each, none cut
 *  off by the next), together a few people's matches, not a loud chord (at most 6 dB over one at the loudest moment). */
async function holyCandles(p, one) {
  await sleep(5000);
  const n0 = (await toyLog()).length;
  await startCapture(4);
  let lit = 0;
  for (let k = 0; k < 24 && lit < 10; k++) {
    await click(W * (0.2 + 0.6 * ((k * 0.37) % 1)), H * (0.66 + 0.24 * ((k * 0.61) % 1)));
    if ((await ev(`window.__candles && window.__candles.info().lastClick`)) === 'lit') lit++;
  }
  const L = await endCapture();
  const got = (await toyLog()).slice(n0).filter((e) => e.name === 'candle').length;
  levels.push([p.name, `${lit} candles lit fast`, L]);
  check(p.name, 'candles lit fast: every one heard, together a few dB over one', lit >= 6 && got === lit && L && one && L.M - one.M <= 6 && L.peak < -1, `${lit} lit, ${got} heard; ${fmt(L)}; ${(L && one ? L.M - one.M : NaN).toFixed(1)} dB over one`);
}

/** Holy Cities (November 6, Q4): the palms. Reached afresh with the pointer out of the window, the ghost pointer's
 *  pass and gust are silent; then the visitor's pointer through the fronds rustles them and a click there gusts. */
async function holyPalms(p) {
  await page.send('Page.navigate', { url: base + p.url });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle') && !!window.__palms`, 120000).catch(() => {});
  await sleep(2000);
  // (off the photographs: a click on one opens it over the window)
  const [x0, y0] = await neutral();
  await click(x0, y0);
  await waitFor(`window.__sound.state().ctx === 'running'`, 5000).catch(() => {});
  // the fronds' tips a little over the window's middle (they hang below the opener), the page left at rest
  await ev(`scrollTo(0, Math.max(0, window.__palms.state().head.tips - innerHeight * 0.55))`);
  await move(-5, -5);
  const n0 = (await toyLog()).length;
  await waitFor(`!!window.__ghost && window.__ghost.log.some((e) => e.name === 'palms') && !window.__ghost.running()`, 25000).catch(() => {});
  const g = await ev(`window.__ghost ? JSON.stringify(window.__ghost.log) : 'none'`);
  const heard = (await toyLog()).slice(n0).filter((e) => e.name.startsWith('holy-rustle') || e.name.startsWith('holy-gust'));
  // (should the ghost not play, its silence is by construction: it drives move() and click(), the cues are the
  // DOM listeners')
  if (g.includes('palms')) check(p.name, "the ghost's pass through the palms and its gust: silent", heard.length === 0, `ghost ${g.slice(0, 160)}; heard ${heard.length}`);
  else console.log(`note ${p.name.padEnd(18)} the palms' ghost did not play here in 25 s (its silence not tested); heard ${heard.length}`);
  // the visitor's pointer through the fronds' band, off the photographs, then clicks there until one gusts
  let band = null;
  const pts = await ev(`(() => { const s = window.__palms.state(), out = []; const a = s.head.tips - scrollY, z = Math.min(innerHeight - 4, s.head.rail - scrollY); for (let y = a + 20; y < z; y += 40) for (let x = innerWidth * 0.04; x < innerWidth * 0.96; x += innerWidth * 0.03) { const e = document.elementFromPoint(x, y); if (e && !e.closest('a, button, summary, input, [data-photo]')) out.push([x, y]); } return { out, a, z, sy: scrollY }; })()`).then((r) => { band = r; return r.out ?? []; });
  const n1 = (await toyLog()).length;
  await startCapture(6);
  for (const [x, y] of pts.slice(0, 60)) { await move(x, y); await sleep(16); }
  await sleep(400);
  let gusted = false;
  for (const [x, y] of pts.filter((_, i) => i % 5 === 2).slice(0, 12)) {
    await click(x, y);
    await sleep(250);
    if ((await toyLog()).slice(n1).some((e) => e.name === 'holy-gust')) { gusted = true; break; }
  }
  await sleep(2000);
  const L = await endCapture();
  const mine = (await toyLog()).slice(n1);
  const rustled = mine.some((e) => e.name === 'holy-rustle');
  levels.push([p.name, 'the palms: a pass and a gust', L]);
  check(p.name, 'the palms: the pointer through them rustles them, a click gusts', rustled && gusted && L && L.peak < -1, `${pts.length} open points (band ${JSON.stringify(band && [band.a, band.z, band.sy].map(Math.round))}); rustle ${rustled}, gust ${gusted}; ${fmt(L)}`);
}

function wav(pcm, sr) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24);
  h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
