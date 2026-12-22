// The islands page's first-visit explainer (site/src/islands/page/explainer.ts), checked headless on a static build.
//
//   node tools/page-checks/explainer.mjs <base, e.g. http://127.0.0.1:4836> <out dir> [desktop|phone|all]
//
// desktop: 2000 x 1200 CSS px at 2x (Jack's window). phone: 390 x 844 at 3x, a touch screen (the page's picture
// stands in for the island there). Each: navigator.webdriver is hidden from the page, so the first visit is a visitor's
// own; then, in order:
//   - it opens by itself only once the island answers the hand (data-live) or its picture is up (data-fallback), and
//     no file of the explainer is asked for before then (the network's log against the page's own marks);
//   - the first card: on a computer the island's film plays from the first instant while the live island's frame
//     (lab/islands-mini) comes up unseen, then the island takes over at the film's place (its flight's second within
//     a quarter second of the film's) and the film stops under it; it flies, the page's island holds still under the
//     dialog (its clock stands), a drag in the frame gives the island to the hand, and Escape pressed inside the frame
//     closes the dialog; on a phone the island's film plays in its 4:3 shape;
//   - each card's film plays once (no loop): run to its end at 16 times, it ends, the replay button shows, and
//     the button plays it again from the start; a capture of each card;
//   - while open, W held for 0.6 s does not move the eye (the camera's held keys and velocity stay empty), and the
//     page's own Enter (its door) never starts;
//   - Escape closes it, takes the live island's frame away and gives the keys and the clock back; "How this works"
//     opens it again; a click outside the card closes it;
//   - a reload does not open it again (the record in localStorage);
//   - under reduced motion it opens on the posters with Play, no frame made, nothing playing; Play plays the film.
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
  // the page's island's drawn frames (Mallorca's sea asks for one every frame while it runs)
  const clock = () => p.ev('window.__island?.info?.()?.frames ?? null');
  const shownVideo = () => p.ev(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); return v ? { src: v.currentSrc.replace(location.origin, ''), loop: v.loop, paused: v.paused, ended: v.ended, t: +v.currentTime.toFixed(2), d: +v.duration.toFixed(2), w: v.clientWidth, h: v.clientHeight, vw: v.videoWidth, vh: v.videoHeight } : null; })()`);
  const again = () => p.ev(`(() => { const b = document.querySelector('[data-explainer-card]:not([hidden]) [data-explainer-again]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, opacity: getComputedStyle(b).opacity, label: b.getAttribute('aria-label') }; })()`);
  // ---- the first card
  if (!phone) {
    // the film from the first instant, the island's frame made but not shown
    const film = await waitFor(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); return !!v && !v.paused && v.currentTime > 0.1; })()`, 8000);
    let st = await state();
    const v0 = await shownVideo();
    check(`${kind}: card 1 plays the island's film from the first instant, the live island coming up unseen`, film !== null && /island-1280x800/.test(v0?.src ?? '') && !!st.live && !st.live.shown, { filmMs: film, v: v0 && { src: v0.src, t: v0.t }, live: st.live });
    // the hand-over: the island at the film's place, then the film stopped under it
    const live = await waitFor('!!(__explainer.state().live && __explainer.state().live.shown)', 30000);
    const place = await p.ev(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); const f = document.querySelector('.xp-card__live'); const m = f.contentWindow.__mini.state(); return { film: v.currentTime, paused: v.paused, mini: m.t, clock: m.clock, mode: m.mode }; })()`);
    await sleep(700);
    const after = await shownVideo();
    st = await state();
    check(`${kind}: the live island takes over at the film's place, and the film stops under it`, live !== null && Math.abs(place.mini - place.film) < 0.25 && after?.paused && st.card === 'playing' && st.live?.src?.includes('/lab/islands-mini/'), { shownMs: live, place, filmPaused: after?.paused, card: st.card });
    const c0 = await clock();
    await sleep(2500);
    const c1 = await clock();
    check(`${kind}: the page's island holds still under it`, c0 !== null && c1 - c0 <= 2, { c0, c1 });
    const mini = () => p.ev(`(() => { const f = document.querySelector('.xp-card__live'); return f && f.contentWindow.__mini ? f.contentWindow.__mini.state() : null; })()`);
    const m0 = await mini();
    await shot('card-1');
    check(`${kind}: the island flies its turn`, m0 && m0.mode === 'flight' && m0.t > 1, m0 && { mode: m0.mode, t: m0.t, shown: m0.shown, tier: m0.tier });
    // a drag across the frame: the hand has it
    const fr = await p.ev(`(() => { const r = document.querySelector('.xp-card__live').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    const cx = fr.x + fr.w / 2, cy = fr.y + fr.h / 2;
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy });
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 10; k++) {
      await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + k * 12, y: cy + k * 3, button: 'left', buttons: 1 });
      await sleep(30);
    }
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + 120, y: cy + 30, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(500);
    const m1 = await mini();
    st = await state();
    check(`${kind}: a drag turns the island by hand`, m1 && m1.mode === 'hand' && Math.abs(m1.shown.el - m0.shown.el) > 2 && st.card === 'ended', m1 && { mode: m1.mode, az: m1.shown.az, el: m1.shown.el, card: st.card });
    const ag = await again();
    check(`${kind}: the replay button shows once the hand has it`, ag && ag.opacity === '1', ag);
    await click(ag.x, ag.y);
    await sleep(600);
    const m2 = await mini();
    check(`${kind}: replay flies the turn again`, m2 && m2.mode === 'flight' && m2.t < 1.5, m2 && { mode: m2.mode, t: m2.t });
    // Escape pressed inside the frame (it has the focus since the drag)
    await key('Escape', 'Escape');
    await sleep(400);
    st = await state();
    const frames = await p.ev(`document.querySelectorAll('.xp-card__live').length`);
    check(`${kind}: Escape inside the island's frame closes it, and the frame goes`, !st.open && frames === 0, { open: st.open, frames });
    await sleep(600);
    const c2 = await clock();
    await sleep(600);
    const c3 = await clock();
    check(`${kind}: closed, the page's island runs again`, c2 !== null && c3 - c2 > 3, { c2, c3 });
    // open again from the first card for the films
    await p.ev('__explainer.open()');
    await sleep(800);
  } else {
    await sleep(2500);
    const v = await shownVideo();
    const st = await state();
    check(`${kind}: card 1 plays the island's film in the phone's shape`, !st.live && v && !v.paused && /island-720x540/.test(v.src), { v, live: st.live });
    await shot('card-1');
  }
  // ---- the films: once, then the replay button
  for (let i = phone ? 0 : 1; i < 3; i++) {
    if (i > 0) {
      if (i === 1) await key('ArrowRight', 'ArrowRight');
      else {
        const r = await rectOf('[data-explainer-next]');
        await click(r.x, r.y);
      }
      await sleep(2500);
    }
    const started = await waitFor(`document.querySelector('[data-explainer-card]:not([hidden]) video').currentTime > 0.1`, 10000);
    const st = await state();
    const v = { ...(await shownVideo()), startedMs: started };
    check(`${kind}: card ${i + 1} plays its film once`, st.at === i && v && !v.paused && !v.loop && v.t > 0.1, v);
    if (i > 0) await shot(`card-${i + 1}`);
    // to its end at 16 times (a static server without ranges cannot seek a film it has not yet fetched)
    await p.ev(`document.querySelector('[data-explainer-card]:not([hidden]) video').playbackRate = 16`);
    await waitFor(`document.querySelector('[data-explainer-card]:not([hidden]) video').ended`, 20000);
    await sleep(400);
    const ve = await shownVideo();
    const ag = await again();
    const se = await state();
    check(`${kind}: card ${i + 1}'s film ends and the replay button shows`, ve.ended && se.card === 'ended' && ag.opacity === '1' && ag.label === 'Play again', { ended: ve.ended, card: se.card, again: ag });
    if (i === 2) await shot(`card-${i + 1}-ended`);
    await p.ev(`document.querySelector('[data-explainer-card]:not([hidden]) video').playbackRate = 1`);
    await click(ag.x, ag.y);
    await sleep(1200);
    const vr = await shownVideo();
    check(`${kind}: card ${i + 1}'s replay plays it from the start`, !vr.paused && vr.t > 0.3 && vr.t < 2.5, vr);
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
  const reopened = await waitFor('!!(window.__explainer && __explainer.state().open)', 30000);
  st = await state();
  check(`${kind}: a reload does not open it again`, reopened === null, st);
  // reduced motion
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.navigate', { url: `${URL0}?explainer=1` });
  await waitFor('!!(window.__explainer && __explainer.state().open)', 180000);
  await sleep(1500);
  const rm = await p.ev(`(() => { const v = document.querySelector('[data-explainer-card]:not([hidden]) video'); const b = document.querySelector('[data-explainer-card]:not([hidden]) [data-explainer-again]'); return { poster: v.getAttribute('poster'), src: v.getAttribute('src'), paused: v.paused, frames: document.querySelectorAll('.xp-card__live').length, button: getComputedStyle(b).opacity, label: b.getAttribute('aria-label') }; })()`);
  check(`${kind}: reduced motion opens on the posters, no island's frame`, rm.paused && !rm.src && !!rm.poster && rm.frames === 0 && rm.button === '1' && rm.label === 'Play', rm);
  await shot('reduced');
  const pl = await again();
  await click(pl.x, pl.y);
  await sleep(1500);
  const vp = await shownVideo();
  check(`${kind}: reduced motion's Play plays the film`, vp && !vp.paused && vp.t > 0.3, vp);
  await shot('reduced');
  check(`${kind}: no page errors`, errors.length === 0, errors.slice(0, 4));
  await c.close();
}

for (const k of WHICH === 'all' ? ['desktop', 'phone'] : [WHICH]) await run(k);
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(results.every((r) => r.ok) ? 0 : 1);
