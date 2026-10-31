// Sound on by default (Jack, October 30, 2026): a headless check under the browser's own autoplay rule (Chrome told
// to require the visitor's activation, as a real Chrome does; muted, so nothing plays aloud).
//   node tools/sound/default-check.mjs <base-url>
// On each page with a scene, with no switch in the address: the speaker shows on; before any gesture nothing is made
// or fetched, and a scroll changes nothing; the first click starts the context and the page's sound (its level read
// at the mix's end for 3 s); a lost focus fades it out and back. Then reduced motion (the sound still starts), the
// speaker's "off" kept for the visit on the next page, and ?sound=off taking the module away. Prints a line a check.
import { launch, sleep } from '../page-checks/cdp.mjs';

const [base] = process.argv.slice(2);
if (!base) throw new Error('usage: default-check.mjs <base-url>');
const W = 1440, H = 900;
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
const click = async (x, y) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const scroll = (dy) => page.send('Input.synthesizeScrollGesture', { x: W * 0.7, y: H * 0.5, yDistance: -dy, speed: 1200, gestureSourceType: 'mouse' });
const results = [];
const check = (page, what, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${page.padEnd(16)} ${what}${detail ? `  (${detail})` : ''}`); };
const state = () => ev(`window.__sound ? window.__sound.state() : null`);
const fetched = () => ev(`performance.getEntriesByType('resource').filter((e) => e.name.includes('/_sound/')).length`);
const speakerOn = () => ev(`(() => { const b = document.querySelector('.sound-toggle'); return b ? b.getAttribute('aria-pressed') : null; })()`);
/** The mix's level at its end over `s` seconds, dBFS (RMS), and the loudest 100 ms. */
const level = (s = 3) => ev(`(async () => {
  const m = window.__sound && window.__sound.mix();
  if (!m) return null;
  const a = m.ctx.createAnalyser(); a.fftSize = 4096; m.out.connect(a);
  const d = new Float32Array(a.fftSize); let sum = 0, n = 0, top = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < ${s} * 1000) {
    a.getFloatTimeDomainData(d);
    let s2 = 0; for (const v of d) s2 += v * v;
    sum += s2; n += d.length; top = Math.max(top, Math.sqrt(s2 / d.length));
    await new Promise((r) => setTimeout(r, 100));
  }
  m.out.disconnect(a);
  const db = (x) => Math.round(20 * Math.log10(Math.max(1e-9, x)) * 10) / 10;
  return { rms: db(Math.sqrt(sum / Math.max(1, n))), top: db(top) };
})()`);
/** A point on the page's own ground: nothing a click would act on (a photograph, a link, a control, words). */
const neutral = () => ev(`(() => {
  const not = 'figure, img, picture, video, canvas[data-click], a, button, input, label, summary, p, h1, h2, h3, h4, li, nav, dialog, [role=dialog], [data-no-candle], .sound-toggle';
  for (const [fx, fy] of [[0.06, 0.95], [0.5, 0.06], [0.96, 0.5], [0.06, 0.5], [0.5, 0.95], [0.3, 0.3], [0.7, 0.7]]) {
    const e = document.elementFromPoint(innerWidth * fx, innerHeight * fy);
    if (e && !e.closest(not)) return [innerWidth * fx, innerHeight * fy];
  }
  return [innerWidth * 0.06, innerHeight * 0.95];
})()`);

// the rule itself: a context made without the visitor's activation stays suspended
await page.send('Page.navigate', { url: `${base}/` });
await waitFor(`document.readyState === 'complete'`);
check('chrome', 'a context made without a gesture is suspended (the real autoplay rule is on)', (await ev(`(() => { const c = new AudioContext(); const s = c.state; c.close(); return s; })()`)) === 'suspended');

const PAGES = [
  { name: 'islands', url: '/lab/islands/', ready: `'live' in document.documentElement.dataset` },
  { name: 'islands abisko', url: '/lab/islands/?island=abisko', ready: `document.documentElement.dataset.island === 'abisko' && 'live' in document.documentElement.dataset` },
  { name: 'islands wyoming', url: '/lab/islands/?island=wyoming', ready: `document.documentElement.dataset.island === 'wyoming' && 'live' in document.documentElement.dataset`, wyoming: true },
  { name: 'abisko', url: '/photography/abisko/', ready: `document.readyState === 'complete'` },
  { name: 'elevation', url: '/photography/elevation/', ready: `document.readyState === 'complete'` },
  { name: 'holy-cities', url: '/photography/holy-cities/', ready: `document.readyState === 'complete'`, candle: true },
];
for (const p of PAGES) {
  await page.send('Page.navigate', { url: base + p.url });
  await waitFor(`${p.ready} && !!document.querySelector('.sound-toggle')`, 120000).catch(() => {});
  await sleep(2000);
  check(p.name, 'speaker shows on, no switch in the address', (await speakerOn()) === 'true');
  const s0 = await state();
  check(p.name, 'before a gesture: no context, nothing fetched', s0 && s0.ctx === null && (await fetched()) === 0, JSON.stringify({ ctx: s0 && s0.ctx, fetched: await fetched() }));
  await scroll(H * 0.6);
  await sleep(1200);
  check(p.name, 'a scroll does not start it (the browsers do not count one)', ((await state()) || {}).ctx === null);
  await page.send('Runtime.evaluate', { expression: 'scrollTo(0, 0)' });
  await sleep(600);
  const [x, y] = await neutral();
  await click(x, y);
  await sleep(p.wyoming ? 4000 : 2000);
  const s1 = await state();
  check(p.name, 'the first click starts it', s1 && s1.ctx === 'running', JSON.stringify({ ctx: s1 && s1.ctx, at: [Math.round(x), Math.round(y)] }));
  if (p.candle) {
    // Jerusalem's nave, and a candle lit by a click on its floor
    const to = await ev(`(() => { const g = window.__candles && window.__candles.geometry && window.__candles.geometry(); return g ? g.top + g.height * 0.5 - innerHeight * 0.5 : -1; })()`);
    await page.send('Runtime.evaluate', { expression: `scrollTo(0, ${to})` });
    await sleep(5000);
    let lit = false;
    for (let fy = 0.62; fy <= 0.94 && !lit; fy += 0.04) for (const fx of [0.5, 0.42, 0.58]) {
      await click(W * fx, H * fy);
      await sleep(200);
      if ((await ev(`window.__candles && window.__candles.info().lastClick`)) === 'lit') { lit = true; break; }
    }
    const L = await level(3);
    check(p.name, 'a candle lit in the nave sounds', lit && L && L.top > -60, JSON.stringify(L));
  } else {
    const L = await level(3);
    const island = await ev(`document.documentElement.dataset.island || ''`);
    if (p.url.startsWith('/lab/islands/') && !['abisko', 'wyoming'].includes(island)) check(p.name, `its island (${island}) has no sound yet: silent`, L && L.rms < -75, JSON.stringify(L));
    else check(p.name, `its sound plays, quietly${island ? ` (${island})` : ''}`, L && L.rms > -75 && L.top < -6, JSON.stringify(L));
  }
  if (p.wyoming) {
    const w = await ev(`window.__wyomingSound && window.__wyomingSound.last() && Object.fromEntries(Object.entries(window.__wyomingSound.last().L).map(([k, v]) => [k, Math.round(v * 100) / 100]))`);
    check(p.name, "Wyoming's mix follows the eye", !!w, JSON.stringify(w));
  }
  // the window losing focus fades it out; coming back fades it in
  // (headless keeps its focus: the page is told it has lost it, as a real window's blur would)
  await ev(`(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); })()`);
  await sleep(800);
  const gOff = await ev(`window.__sound.mix().master.gain.value`);
  await ev(`(() => { delete document.hasFocus; window.dispatchEvent(new Event('focus')); })()`);
  await sleep(1200);
  const s2 = await state();
  const gOn = await ev(`window.__sound.mix().master.gain.value`);
  check(p.name, 'focus lost fades it out, back fades it in', gOff < 0.01 && gOn > 0.9 && s2.ctx === 'running', JSON.stringify({ gOff: Math.round(gOff * 1000) / 1000, gOn: Math.round(gOn * 1000) / 1000, ctx: s2.ctx }));
}

// reduced motion: the sound still starts at the first click (its beds and the visitor's sounds stay)
await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await page.send('Page.navigate', { url: `${base}/photography/abisko/` });
await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000);
await sleep(2000);
{
  const [x, y] = await neutral();
  await click(x, y);
  await sleep(2000);
  const L = await level(3);
  check('abisko reduced', 'under reduced motion it still starts and plays', ((await state()) || {}).ctx === 'running' && L && L.rms > -75, JSON.stringify(L));
}
await page.send('Emulation.setEmulatedMedia', { features: [] });

// the speaker: off for the visit, on the next page too
{
  const r = await ev(`(() => { const b = document.querySelector('.sound-toggle'); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await click(r[0], r[1]);
  await sleep(1000);
  const s = await state();
  check('abisko', 'the speaker turns it off', s.wanted === false && (await speakerOn()) === 'false' && s.ctx === 'suspended', JSON.stringify({ wanted: s.wanted, ctx: s.ctx }));
  await page.send('Page.navigate', { url: `${base}/photography/elevation/` });
  await waitFor(`document.readyState === 'complete' && !!document.querySelector('.sound-toggle')`, 60000);
  await sleep(1500);
  const [x, y] = await neutral();
  await click(x, y);
  await sleep(1500);
  const s3 = await state();
  check('elevation', 'off stays off on the next page of the visit', (await speakerOn()) === 'false' && s3.ctx === null && (await fetched()) === 0, JSON.stringify({ ctx: s3.ctx }));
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

await b.close();
const failed = results.filter((x) => !x).length;
console.log(`${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
