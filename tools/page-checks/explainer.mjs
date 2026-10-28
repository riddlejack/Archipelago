// The islands page's first-visit explainer (site/src/islands/page/explainer.ts), checked headless on a static build.
//
//   node tools/page-checks/explainer.mjs <base, e.g. http://127.0.0.1:4836> <out dir> [desktop|phone|all]
//
// desktop: 2000 x 1200 CSS px at 2x (Jack's window). phone: 390 x 844 at 3x, a touch screen (the page's picture
// stands in for the island there). Each: navigator.webdriver is hidden from the page, so the first visit is a visitor's
// own; then, in order:
//   - it opens by itself only once the island answers the hand (data-live) or its picture is up (data-fallback), and
//     no file of the explainer is asked for before then (the network's log against the page's own marks);
//   - a capture of each card once its clip has played 2.5 s (Next, then Next), with the clip's source and state;
//   - while open, W held for 0.6 s does not move the eye (the camera's held keys and velocity stay empty), and the
//     page's own Enter (its door) never starts;
//   - Escape closes it and gives the keys back; "How this works" opens it again; a click outside the card closes it;
//   - a reload does not open it again (the record in localStorage);
//   - under reduced motion it opens on the posters, nothing playing.
// Prints one line per check (PASS or FAIL and what was seen); captures go to <out dir>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, sleep } from './cdp.mjs';

const [BASE = 'http://127.0.0.1:4836', OUT = '/tmp/explainer-check', WHICH = 'all'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const URL0 = `${BASE}/lab/islands/`;
const results = [];
const check = (name, ok, seen) => {
  results.push({ name, ok, seen });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${typeof seen === 'string' ? seen : JSON.stringify(seen)}`);
};

const MARKS = `(() => {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  const t0 = performance.now();
  window.__marks = {};
  const mark = (k) => { if (window.__marks[k] === undefined) window.__marks[k] = Date.now(); };
  // <html> does not exist yet when this runs: the document is watched, its root's attributes read
  new MutationObserver(() => {
    const r = document.documentElement;
    if (!r) return;
    if (r.hasAttribute('data-live')) mark('live');
    if (r.hasAttribute('data-fallback')) mark('fallback');
    if (r.hasAttribute('data-explaining')) mark('open');
  }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-live', 'data-fallback', 'data-explaining'] });
  addEventListener('islands:up', () => mark('up'));
})();`;

async function run(kind) {
  const phone = kind === 'phone';
  const W = phone ? 390 : 2000, H = phone ? 844 : 1200, D = phone ? 3 : 2;
  const c = await launch({ width: W, height: H, dpr: D, prefix: 'explainer-check-' });
  const p = c.page;
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Network.enable');
  const errors = [];
  const asked = [];
  p.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails?.exception?.description?.split('\n')[0]);
    if (d.method === 'Network.requestWillBeSent' && /\/_islands\/explainer\//.test(d.params.request.url)) asked.push({ url: d.params.request.url.replace(BASE, ''), at: Math.round(d.params.wallTime * 1000) });
  });
  await p.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: D, mobile: phone });
  if (phone) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: MARKS });
  const shot = async (name) => {
    const r = await p.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(OUT, `${kind}-${name}.png`), Buffer.from(r.data, 'base64'));
  };
  const key = async (code, k, ms = 0) => {
    const desc = { code, key: k, windowsVirtualKeyCode: { KeyW: 87, Escape: 27, ArrowRight: 39, ArrowLeft: 37, Enter: 13 }[code] };
    await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...desc });
    if (ms) await sleep(ms);
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...desc });
  };
  const click = async (x, y) => {
    if (phone) {
      await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    }
  };
  const rectOf = (sel) => p.ev(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const state = () => p.ev('window.__explainer ? __explainer.state() : null');
  const waitFor = async (js, ms) => {
    const t = Date.now();
    while (Date.now() - t < ms) {
      if (await p.ev(js)) return Date.now() - t;
      await sleep(250);
    }
    return null;
  };

  // ---- the first visit
  await p.send('Page.navigate', { url: URL0 });
  const opened = await waitFor('!!(window.__explainer && __explainer.state().open)', 180000);
  const marks = await p.ev('window.__marks');
  const ground = phone ? marks.fallback ?? marks.live : marks.live;
  check(`${kind}: opens by itself after the island answers`, opened !== null && !!ground && marks.open >= ground, { openMsAfterGround: marks.open - ground, marks });
  const early = asked.filter((a) => a.at < (ground ?? Infinity));
  check(`${kind}: nothing of it asked for before then`, early.length === 0, early.length ? early : `first ask ${asked.length ? asked[0].at - ground : '-'} ms after`);
  for (let i = 0; i < 3; i++) {
    await sleep(2500);
    const st = await state();
    const shown = await p.ev(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); return v ? { src: v.currentSrc.replace(location.origin, ''), paused: v.paused, t: +v.currentTime.toFixed(2), w: v.clientWidth, h: v.clientHeight, ready: v.readyState } : null; })()`);
    check(`${kind}: card ${i + 1} plays its clip`, st.at === i && shown && !shown.paused && shown.t > 0.5, shown);
    await shot(`card-${i + 1}`);
    if (i < 2) {
      if (i === 0) await key('ArrowRight', 'ArrowRight');
      else {
        const r = await rectOf('[data-explainer-next]');
        await click(r.x, r.y);
      }
    }
  }
  // the keys while it is open
  if (!phone) {
    const before = await p.ev('(() => { const s = window.__island?.pose?.(); return s ? JSON.stringify({ speed: s.speed, v: s.velocity }) : null; })()');
    await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    await sleep(300);
    const during = await p.ev('(() => { const s = window.__island?.pose?.(); return s ? JSON.stringify({ speed: s.speed, v: s.velocity }) : null; })()');
    await sleep(300);
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    const keyCaps = await p.ev(`!!document.querySelector('.keys [data-key="KeyW"][data-down]')`);
    check(`${kind}: W held while open does not fly the island`, before === during && !keyCaps, { before, during, keyCaps });
  }
  // Escape
  await key('Escape', 'Escape');
  await sleep(400);
  let st = await state();
  check(`${kind}: Escape closes it`, !st.open, st);
  if (!phone) {
    // the control: the same W, closed, flies
    await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    await sleep(300);
    const flying = await p.ev('(() => { const s = window.__island?.pose?.(); return s ? s.speed : null; })()');
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 });
    check(`${kind}: closed, the keys are the island's again`, flying > 0, { speed: flying });
  }
  const entering = await p.ev('__islandsPage.state().entering');
  check(`${kind}: the page's door never started`, !entering, { entering });
  // "How this works" opens it again; a click outside closes it
  const how = await rectOf('[data-explainer-open]');
  if (how) {
    await click(how.x, how.y);
    await sleep(800);
    st = await state();
    check(`${kind}: How this works opens it again`, st.open && st.at === 0, { how, st });
    await shot('reopened');
    await click(phone ? 10 : 40, phone ? 20 : 600);
    await sleep(500);
    st = await state();
    check(`${kind}: a click outside closes it`, !st.open, st);
  } else check(`${kind}: How this works is on the page`, false, 'no visible [data-explainer-open]');
  await shot('closed');
  // a reload: not again
  await p.send('Page.reload');
  await sleep(2000);
  const again = await waitFor('!!(window.__explainer && __explainer.state().open)', 30000);
  st = await state();
  check(`${kind}: a reload does not open it again`, again === null, st);
  // reduced motion
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.navigate', { url: `${URL0}?explainer=1` });
  await waitFor('!!(window.__explainer && __explainer.state().open)', 180000);
  await sleep(1500);
  const rm = await p.ev(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); return { poster: v.getAttribute('poster'), src: v.getAttribute('src'), paused: v.paused, button: getComputedStyle(document.querySelector('[data-explainer-card]:not([hidden]) .xp-card__play')).opacity }; })()`);
  check(`${kind}: reduced motion opens on the posters`, rm.paused && !rm.src && !!rm.poster && rm.button === '1', rm);
  await shot('reduced');
  check(`${kind}: no page errors`, errors.length === 0, errors.slice(0, 4));
  await c.close();
}

for (const k of WHICH === 'all' ? ['desktop', 'phone'] : [WHICH]) await run(k);
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(results.every((r) => r.ok) ? 0 : 1);
