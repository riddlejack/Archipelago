// The window's focus lost and given back, many times over, in a few places: the sound comes back each time (bead
// site-fqa8, November 6, 2026). Under the fleet's load a context's resume() at the focus's return came to nothing and
// the place stayed silent until the next click; the controller (site/src/sound/index.ts, wake) now tries again every
// second while the visitor wants it on, the window has its focus and no trip is under way.
//   node tools/sound/focus-stress.mjs <base-url> [cycles per place, 12] [only: a regexp over the places' paths]
// Two kinds of cycle a place, under the browser's own autoplay rule (activation required, as default-check):
// - plain: blur (the page told it has lost its focus, as default-check does), 0.1 to 0.9 s, focus; the context
//   running again and the master up within 4 s;
// - lost: as plain, but the first resume() after the focus's return is made to fail (rejected), as the fleet saw;
//   only a retry brings it back (main before site-fqa8: it stays suspended, the master at its level over a context
//   that does not run).
// Run it under sound-slot.sh like the other sound checks.
import { launch, sleep } from '../page-checks/cdp.mjs';

const [base, cyclesArg, onlyArg] = process.argv.slice(2);
if (!base) throw new Error('usage: focus-stress.mjs <base-url> [cycles] [only]');
const cycles = Number(cyclesArg ?? 12);
const only = onlyArg ? new RegExp(onlyArg) : null;
const W = 1440, H = 900;
const places = ['/photography/arrakis/', '/photography/high-places/', '/photography/australia/', '/photography/holy-cities/', '/lab/islands/?island=wyoming']
  .filter((u) => !only || only.test(u));
const b = await launch({ width: W, height: H, dpr: 1, prefix: 'sound-focus-', args: ['--mute-audio', '--autoplay-policy=document-user-activation-required'] });
const { page } = b;
await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('islands-explainer-seen', '1') } catch (e) {}` });
const ev = (x) => page.ev(x);
const waitFor = async (expr, ms) => {
  const t = Date.now();
  while (Date.now() - t < ms) { if ((await ev(expr)) === true) return Date.now() - t; await sleep(100); }
  return -1;
};
const click = async (x, y) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await sleep(60);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const neutral = () => ev(`(() => {
  const not = 'figure, img, picture, video, canvas[data-click], a, button, input, label, summary, p, h1, h2, h3, h4, li, nav, dialog, [role=dialog], [data-no-candle], .sound-toggle';
  for (const [fx, fy] of [[0.06, 0.95], [0.5, 0.06], [0.96, 0.5], [0.06, 0.5], [0.5, 0.95], [0.3, 0.3], [0.7, 0.7]]) {
    const e = document.elementFromPoint(innerWidth * fx, innerHeight * fy);
    if (e && !e.closest(not)) return [innerWidth * fx, innerHeight * fy];
  }
  return [innerWidth * 0.06, innerHeight * 0.95];
})()`);
const blur = () => ev(`(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); })()`);
const focus = () => ev(`(() => { delete document.hasFocus; window.dispatchEvent(new Event('focus')); })()`);
// the next resume() made fails, once (installed before the focus comes back)
const loseNext = () => ev(`(() => {
  const P = (window.AudioContext || window.webkitAudioContext).prototype;
  if (!P.__resume) P.__resume = P.resume;
  window.__lost = 0;
  P.resume = function () { if (window.__lose) { window.__lose = false; window.__lost++; return Promise.reject(new DOMException('lost (focus-stress)', 'InvalidStateError')); } return P.__resume.call(this); };
  window.__lose = true;
})()`);
const st = () => ev(`window.__sound ? (() => { const s = window.__sound.state(); return { ctx: s.ctx, master: s.master, retries: s.retries ?? null, lost: window.__lost ?? 0 }; })() : null`);

let pass = 0, fail = 0;
const rows = [];
for (const url of places) {
  await ev('window.__leaving = true');
  await page.send('Page.navigate', { url: base.replace(/\/$/, '') + url });
  if ((await waitFor(`!window.__leaving && !!window.__sound`, 60000)) < 0) { console.log(`FAIL ${url} no window.__sound`); fail++; continue; }
  await sleep(2500);
  const [x, y] = await neutral();
  await click(x, y);
  const t0 = await waitFor(`window.__sound.state().ctx === 'running'`, 8000);
  if (t0 < 0) { console.log(`FAIL ${url} the first click did not start it ${JSON.stringify(await st())}`); fail++; continue; }
  await sleep(1200);
  for (const kind of ['plain', 'lost']) {
    let ok = 0;
    const back = [];
    for (let i = 0; i < cycles; i++) {
      await blur();
      if (kind === 'lost') {
        // the context asleep first (its suspend comes 0.45 s after the blur), so the focus's return must resume it
        await sleep(800);
        await waitFor(`window.__sound.state().ctx === 'suspended'`, 3000);
        await loseNext();
      } else await sleep(100 + Math.round(Math.random() * 800));
      await focus();
      const t = await waitFor(`window.__sound.state().ctx === 'running'`, 4000);
      // the master up (default-check's bar: over 0.9), read 0.6 s after it runs
      await sleep(600);
      const s = await st();
      const g = await ev(`window.__sound.mix().master.gain.value`);
      const good = t >= 0 && s.ctx === 'running' && g > 0.9;
      if (good) ok++;
      back.push(t >= 0 ? t : 'never');
      if (!good) console.log(`  ${url} ${kind} #${i + 1}: ${JSON.stringify({ ...s, gain: Math.round(g * 1000) / 1000 })}`);
    }
    const s = await st();
    const line = `${ok === cycles ? 'ok  ' : 'FAIL'} ${url.padEnd(28)} ${kind.padEnd(5)} ${ok}/${cycles} back (ms): ${back.join(' ')}${kind === 'lost' ? `  lost ${s.lost}, retries ${s.retries}` : ''}`;
    console.log(line);
    rows.push(line);
    if (ok === cycles) pass++; else fail++;
    if (kind === 'lost') await ev(`(() => { const P = (window.AudioContext || window.webkitAudioContext).prototype; if (P.__resume) P.resume = P.__resume; window.__lose = false; })()`);
  }
}
console.log(`\n${pass}/${pass + fail} passed`);
await b.close();
process.exit(fail ? 1 : 0);
