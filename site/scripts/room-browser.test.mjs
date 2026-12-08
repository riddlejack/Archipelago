// Browser tests for the room component on the Hallstatt page (T4), against a built
// site and a real headless Chrome driven over the DevTools protocol. No test
// dependency is added: Node's own http server serves the build, and Node's WebSocket
// speaks CDP.
//
// What this proves, on this machine: the first photograph is the Largest
// Contentful Paint under 1.5 s from a local server with a cold cache, with zero
// layout shift and no loader; staggered arrival and ambient transitions exist
// with motion allowed and are replaced by their end states under
// prefers-reduced-motion (the planted negative); the map dot follows the photo in
// view; hover and focus reveal the exposure; the rail map is never taken for a photo
// (a pointer resting on its dot, focus, and the page's Tab order); the signature's
// text reads like the viewer's; the viewer works from the keyboard; and at 375 px
// nothing scrolls sideways. It says nothing about how the room looks to Jack.
//
// The Hallstatt page is left out of the upload since High places replaced it
// (tools/ship/cut.mjs), but it is still built, from its own fifteen photographs, and it
// is the plainest page on the shared Room component, so it stands in for the rooms here.
//
// The build under test is ROOM_DIST, a dist built from this tree; site/dist is never
// read by default, because a build left there can be any age and a test of an old
// build says nothing about this code. From site/ (about ten seconds, and a copy of
// public/ in the temp folder; Chrome runs headless):
//
//   export ROOM_DIST="$(mktemp -d)/dist" ASTRO_TELEMETRY_DISABLED=1
//   npx astro build --outDir "$ROOM_DIST" && node --test scripts/room-browser.test.mjs
//
// Every test here is skipped, with the reason printed, when ROOM_DIST is unset, has no
// Hallstatt page, is older than the room's sources, or has no renditions (public/photos
// is pipeline output and not in git), or when no Chrome is found (CHROME_PATH, else the
// standard macOS and Linux paths).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exposureParts, signature, signatureText } from '../src/components/room/room.ts';
import { CHROME as AGENTS_CHROME } from '../../tools/page-checks/chrome-path.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const PAGE = '/photography/hallstatt/';
const dist = process.env.ROOM_DIST ? resolve(process.env.ROOM_DIST) : null;
const pageFile = dist ? join(dist, 'photography/hallstatt/index.html') : null;
const built = !!pageFile && existsSync(pageFile);
/** The newest file under p (or p itself), ms. */
const newest = (p) => {
  const st = statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...readdirSync(p).map((e) => newest(join(p, e))));
};
// What the page is built from: the room component and its helpers, the sky and the relief, the page, the content set.
const SOURCES = ['src/components', 'src/lib', 'src/atmosphere/sky', 'src/atmosphere/relief', 'src/pages/photography/hallstatt', '../content/photography/content.json'];
const stale = built ? SOURCES.find((p) => newest(resolve(siteRoot, p)) > statSync(pageFile).mtimeMs) : undefined;
// The renditions of the page's first photograph (gitignored pipeline output, copied into the build from public/photos).
const firstPhoto = built ? /<figure class="photo[^"]*" data-photo="([^"]+)"/.exec(readFileSync(pageFile, 'utf8'))?.[1] : undefined;
const renditions = !!firstPhoto && existsSync(join(dist, 'photos', firstPhoto)) && readdirSync(join(dist, 'photos', firstPhoto)).length > 0;
const chromePath = [
  process.env.CHROME_PATH,
  AGENTS_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && existsSync(p));
const skip = !dist
  ? 'ROOM_DIST is not set: build the site into a temp folder and point ROOM_DIST at it (see the header); site/dist is not read'
  : !built
    ? `ROOM_DIST (${dist}) has no Hallstatt page: build it first`
    : stale
      ? `ROOM_DIST is older than ${stale} (path from site/): rebuild it`
      : !renditions
        ? 'renditions absent: run the pipeline first (it writes public/photos), then build'
        : !chromePath
          ? 'no Chrome found (set CHROME_PATH)'
          : false;

// --- a static server for dist/ ----------------------------------------------------------------
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
function serve(root) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root + sep) && file !== root) return res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// --- a minimal CDP client -----------------------------------------------------------------------
async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'room-chrome-'));
  const proc = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--disable-extensions',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  let stderr = '';
  proc.stderr.on('data', (d) => (stderr += d));
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
  if (!existsSync(portFile)) throw new Error(`Chrome did not start: ${stderr.slice(0, 2000)}`);
  const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((ok, fail) => {
    ws.onopen = ok;
    ws.onerror = () => fail(new Error(`CDP connection failed: ${stderr.slice(0, 2000)}`));
  });
  let seq = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) fail(new Error(`${msg.error.message} ${msg.error.data ?? ''}`));
      else ok(msg.result);
    } else if (msg.method) {
      for (const l of [...listeners]) l(msg);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, fail) => {
      const id = ++seq;
      pending.set(id, { ok, fail });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const once = (method, sessionId, ms = 15000) =>
    new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(new Error(`timeout waiting for ${method}`)), ms);
      const l = (m) => {
        if (m.method === method && m.sessionId === sessionId) {
          clearTimeout(timer);
          listeners.splice(listeners.indexOf(l), 1);
          ok(m.params);
        }
      };
      listeners.push(l);
    });
  const close = async () => {
    try {
      await send('Browser.close');
    } catch {}
    ws.close();
    await new Promise((r) => (proc.exitCode !== null ? r() : proc.once('exit', r)));
    rmSync(profile, { recursive: true, force: true });
  };
  return { send, once, close };
}

async function openPage(browser, { width, height, mobile = false, reduce = false }) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p) => browser.send(m, p, sessionId);
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  // The page keeps focus, as a window in front would: in headless Chrome 155 an Escape key event otherwise turns the
  // page hidden (visibilityState), and a hidden page draws no frames.
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }],
  });
  // Record LCP and layout shifts from the first byte.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__perf = { lcp: [], cls: 0, shifts: [] };
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.lcp.push({ t: e.startTime, size: e.size, url: e.url, photo: e.element && e.element.closest('[data-photo]') ? e.element.closest('[data-photo]').dataset.photo : null, tag: e.element ? e.element.tagName : null }); }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__perf.shifts.push({ v: e.value, input: e.hadRecentInput }); if (!e.hadRecentInput) window.__perf.cls += e.value; } }).observe({ type: 'layout-shift', buffered: true });`,
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  const goto = async (url) => {
    const loaded = browser.once('Page.loadEventFired', sessionId);
    await send('Page.navigate', { url });
    await loaded;
    await evaluate(`new Promise((ok) => { const t = () => document.querySelector('[data-room-ready]') ? ok() : setTimeout(t, 20); t(); })`);
  };
  const frames = (n = 2) => evaluate(`new Promise((ok) => { let i = ${n}; const f = () => (--i <= 0 ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
  const key = async (k) => {
    const codes = { Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35, Tab: 9 };
    const base = { key: k, code: k, windowsVirtualKeyCode: codes[k], nativeVirtualKeyCode: codes[k] };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : {}) });
    if (k === 'Enter') await send('Input.dispatchKeyEvent', { type: 'char', ...base, text: '\r' });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  };
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
  const close = () => browser.send('Target.closeTarget', { targetId });
  return { send, evaluate, goto, frames, key, mouse, close };
}

// Parse "oklch(L C H)" into numbers.
const oklch = (s) => {
  const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(s ?? '');
  return m ? m.slice(1).map(Number) : null;
};
const close = (a, b, tol = 0.002) => a && b && Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol && (b[1] < 0.002 || Math.abs(a[2] - b[2]) < 0.5);

// The content set (kept in the public repo), for the lines the room should print for a photograph.
const content = JSON.parse(readFileSync(resolve(siteRoot, '../content/photography/content.json'), 'utf8'));
const record = (id) => content.photos.find((p) => p.id === id);
const exposureOf = (id) => exposureParts(record(id)).join(' · ');
const signatureOf = (id) => signatureText(signature(record(id), content.trips.find((t) => t.id === record(id).trip)));

describe('Hallstatt room in Chrome', { skip, timeout: 180_000 }, () => {
  let server;
  let browser;
  let base;

  before(async () => {
    server = await serve(dist);
    base = `http://127.0.0.1:${server.address().port}`;
    browser = await launchChrome();
  });
  after(async () => {
    await browser?.close();
    await new Promise((r) => (server ? server.close(r) : r()));
  });

  test('first photo is the LCP under 1.5 s, zero layout shift, no loader', async () => {
    const page = await openPage(browser, { width: 1280, height: 800 });
    try {
      await page.goto(base + PAGE);
      await new Promise((r) => setTimeout(r, 1200));
      const perf = await page.evaluate(`({ ...window.__perf, first: document.querySelector('[data-visit] [data-photo]').dataset.photo,
        firstImg: (() => { const i = document.querySelector('[data-visit] [data-photo] img'); return { complete: i.complete, src: i.currentSrc, top: i.getBoundingClientRect().top, h: i.getBoundingClientRect().height }; })(),
        busy: document.querySelectorAll('[aria-busy="true"], progress, [role="progressbar"]').length })`);
      const lcp = perf.lcp.at(-1);
      assert.ok(lcp, 'an LCP entry was recorded');
      assert.equal(lcp.tag, 'IMG');
      assert.equal(lcp.photo, perf.first, 'the LCP element is the first photograph');
      assert.ok(lcp.t < 1500, `LCP ${lcp.t.toFixed(0)} ms`);
      assert.equal(perf.cls, 0, `layout shifts: ${JSON.stringify(perf.shifts)}`);
      assert.ok(perf.firstImg.complete && perf.firstImg.top < 800 && perf.firstImg.h > 300, JSON.stringify(perf.firstImg));
      assert.equal(perf.busy, 0);
      console.log(`# LCP ${lcp.t.toFixed(0)} ms (${lcp.url.replace(base, '')}), CLS ${perf.cls}`);
    } finally {
      await page.close();
    }
  });

  test('motion allowed: photos below the fold arrive staggered and the ambient transitions (positive control)', async () => {
    const page = await openPage(browser, { width: 1280, height: 800 });
    try {
      await page.goto(base + PAGE);
      const before = await page.evaluate(`(() => {
        const vh = innerHeight;
        const below = [...document.querySelectorAll('[data-arrive-target]')].filter((el) => el.getBoundingClientRect().top >= vh);
        const room = document.querySelector('[data-room]');
        return { below: below.map((el) => ({ arrive: el.dataset.arrive, opacity: getComputedStyle(el).opacity })),
          transition: getComputedStyle(room).transitionDuration, prop: getComputedStyle(room).transitionProperty,
          ambient: room.dataset.ambient, dot: document.querySelector('.rail [data-map-dot]').dataset.mapPhoto };
      })()`);
      assert.ok(before.below.length >= 1, 'something starts below the fold, so the check is not vacuous');
      for (const b of before.below) assert.deepEqual(b, { arrive: 'pending', opacity: '0' });
      assert.match(before.prop, /background-color/);
      assert.notEqual(before.transition, '0s');

      // Jump (not smooth-scroll) to the April photo and watch the ambient move toward it.
      const target = await page.evaluate(`(() => { const el = document.querySelector('[data-visit="hallstatt-apr"] [data-photo]');
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' }); return el.dataset.photo; })()`);
      await page.frames(3);
      const mid = await page.evaluate(`(() => { const room = document.querySelector('[data-room]'); return { bg: getComputedStyle(room).backgroundColor, ambient: room.dataset.ambient }; })()`);
      assert.notEqual(mid.ambient, before.ambient, 'the April set has its own ambient');
      assert.ok(!close(oklch(mid.bg), oklch(mid.ambient)), `mid-transition the colour is still moving: ${mid.bg} vs ${mid.ambient}`);
      await new Promise((r) => setTimeout(r, 1400));
      const end = await page.evaluate(`(() => { const room = document.querySelector('[data-room]'); const el = document.querySelector('[data-visit="hallstatt-apr"] [data-photo]');
        return { bg: getComputedStyle(room).backgroundColor, ambient: room.dataset.ambient, arrive: el.dataset.arrive, opacity: getComputedStyle(el).opacity,
          dot: document.querySelector('.rail [data-map-dot]').dataset.mapPhoto, now: document.querySelector('[data-room-now]').textContent }; })()`);
      assert.ok(close(oklch(end.bg), oklch(end.ambient)), `settles on the ambient: ${end.bg} vs ${end.ambient}`);
      assert.equal(end.arrive, 'in');
      assert.equal(end.opacity, '1');
      assert.equal(end.dot, target, 'the map dot follows the photo in view');
      assert.equal(before.dot === target, false);
    } finally {
      await page.close();
    }
  });

  test('planted negative: with prefers-reduced-motion, arrival and ambient transitions are end states', async () => {
    const page = await openPage(browser, { width: 1280, height: 800, reduce: true });
    try {
      await page.goto(base + PAGE);
      const s = await page.evaluate(`(() => {
        const vh = innerHeight;
        const targets = [...document.querySelectorAll('[data-arrive-target]')];
        const room = document.querySelector('[data-room]');
        const dot = document.querySelector('.rail [data-map-dot]');
        return { reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
          below: targets.filter((el) => el.getBoundingClientRect().top >= vh).length,
          pending: document.querySelectorAll('[data-arrive]').length,
          styles: targets.map((el) => [getComputedStyle(el).opacity, getComputedStyle(el).transform, getComputedStyle(el).transitionDuration]),
          room: getComputedStyle(room).transitionDuration, dot: getComputedStyle(dot).transitionDuration,
          smooth: getComputedStyle(document.documentElement).scrollBehavior, ambient: room.dataset.ambient };
      })()`);
      assert.equal(s.reduce, true);
      assert.ok(s.below >= 1, 'something starts below the fold, so the check is not vacuous');
      assert.equal(s.pending, 0, 'no photo is held back for arrival');
      for (const [opacity, transform, duration] of s.styles) {
        assert.equal(opacity, '1');
        assert.equal(transform, 'none');
        assert.match(duration, /^0s(, 0s)*$/);
      }
      assert.match(s.room, /^0s(, 0s)*$/, 'no ambient transition');
      assert.match(s.dot, /^0s(, 0s)*$/, 'the map dot jumps');
      assert.equal(s.smooth, 'auto');

      await page.evaluate(`(() => { const el = document.querySelector('[data-visit="hallstatt-apr"] [data-photo]');
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' }); })()`);
      await page.frames(3);
      const after = await page.evaluate(`(() => { const room = document.querySelector('[data-room]'); return { bg: getComputedStyle(room).backgroundColor, ambient: room.dataset.ambient }; })()`);
      assert.notEqual(after.ambient, s.ambient, 'the ambient did change');
      assert.ok(close(oklch(after.bg), oklch(after.ambient)), `end state at once: ${after.bg} vs ${after.ambient}`);
    } finally {
      await page.close();
    }
  });

  test('hover and keyboard focus reveal the exposure and pulse the map dot', async () => {
    const page = await openPage(browser, { width: 1280, height: 800, reduce: true });
    try {
      await page.goto(base + PAGE);
      const read = `(() => { const f = document.querySelector('[data-visit] [data-photo]'); const e = f.querySelector('[data-exposure]');
        return { id: f.dataset.photo, opacity: getComputedStyle(e).opacity, text: e.textContent, pulse: document.querySelector('.rail [data-map]').hasAttribute('data-pulse') }; })()`;
      const rest = await page.evaluate(read);
      assert.deepEqual([rest.opacity, rest.pulse], ['0', false]);
      assert.equal(rest.text, exposureOf(rest.id));
      const box = await page.evaluate(`(() => { const r = document.querySelector('[data-visit] [data-photo] img').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await page.mouse('mouseMoved', box[0], box[1]);
      await page.frames(2);
      const hovered = await page.evaluate(read);
      assert.deepEqual([hovered.opacity, hovered.pulse], ['1', true]);
      await page.mouse('mouseMoved', 5, 5);
      await page.frames(2);
      const left = await page.evaluate(read);
      assert.deepEqual([left.opacity, left.pulse], ['0', false]);
      await page.evaluate(`document.querySelector('[data-visit] [data-open]').focus()`);
      await page.frames(2);
      const focused = await page.evaluate(read);
      assert.deepEqual([focused.opacity, focused.pulse], ['1', true]);
    } finally {
      await page.close();
    }
  });

  // The rail map shows where the photo in view was taken; it is not a photo. Attempt 1
  // bound the photo listeners to every [data-photo], the map's dot included, so a
  // resting pointer or keyboard focus on the dot moved the map to the first photo.
  const jumpToApril = `(() => { const el = document.querySelector('[data-visit="hallstatt-apr"] figure[data-photo]');
    window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' }); return el.dataset.photo; })()`;
  const railState = `(() => { const map = document.querySelector('.rail [data-map]'); const dot = map.querySelector('[data-map-dot]');
    return { dot: dot.dataset.mapPhoto, transform: dot.style.transform, pulse: map.hasAttribute('data-pulse'),
      now: document.querySelector('[data-room-now] [data-now-title]').textContent, caption: document.querySelector('[data-room-now]').textContent,
      active: document.querySelector('[data-room]').dataset.active,
      exposures: [...document.querySelectorAll('figure[data-photo] [data-exposure]')].map((e) => getComputedStyle(e).opacity) }; })()`;
  const titleOf = async (page, id) => (await page.evaluate(`JSON.parse(document.querySelector('[data-room-payload]').textContent)`)).photos.find((p) => p.id === id).title;

  test('the rail map is not a photo: a pointer resting on its dot leaves the map on the photo in view', async () => {
    const page = await openPage(browser, { width: 1280, height: 800 });
    try {
      await page.goto(base + PAGE);
      const apr = await page.evaluate(jumpToApril);
      await new Promise((r) => setTimeout(r, 1000)); // the dot's 700 ms move has finished
      const rest = await page.evaluate(railState);
      assert.equal(rest.dot, apr, 'the dot is on the April photo, which fills the screen');
      assert.equal(rest.now, await titleOf(page, apr));
      assert.equal(rest.pulse, false);
      const at = await page.evaluate(`(() => { const r = document.querySelector('.rail [data-map-dot] .rmap__core').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      // Not vacuous: the point the pointer will rest on is the dot itself.
      assert.equal(await page.evaluate(`!!document.elementFromPoint(${at[0]}, ${at[1]})?.closest('.rail [data-map-dot]')`), true);
      await page.mouse('mouseMoved', at[0], at[1]);
      // Over 1.4 s with no further movement: no jump to another photo, no flicker, no pulse.
      for (let i = 0; i < 12; i++) {
        await new Promise((r) => setTimeout(r, 120));
        assert.deepEqual(await page.evaluate(railState), rest, `sample ${i} with the pointer resting on the dot`);
      }
    } finally {
      await page.close();
    }
  });

  test('the rail map is not a photo: its dot cannot take focus, and focus or pointer events on it move nothing', async () => {
    const page = await openPage(browser, { width: 1280, height: 800, reduce: true });
    try {
      await page.goto(base + PAGE);
      const apr = await page.evaluate(jumpToApril);
      await page.frames(3);
      const rest = await page.evaluate(railState);
      assert.equal(rest.dot, apr);
      const r = await page.evaluate(`(() => {
        const map = document.querySelector('.rail [data-map]');
        const tried = [...map.querySelectorAll('*')].map((el) => { el.focus(); return document.activeElement === el; });
        // Events sent straight at the dot, bubbling, as a delegated handler would see them.
        const dot = map.querySelector('[data-map-dot]');
        for (const type of ['pointerover', 'pointerenter', 'mouseover', 'focus', 'focusin']) {
          const init = { bubbles: !['pointerenter', 'focus'].includes(type), pointerType: 'mouse' };
          dot.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, init) : type.startsWith('focus') ? new FocusEvent(type, init) : new MouseEvent(type, init));
        }
        return { elements: tried.length, focused: tried.filter(Boolean).length, active: document.activeElement === document.body };
      })()`);
      assert.ok(r.elements > 5, 'the map has elements to try');
      assert.equal(r.focused, 0, 'nothing inside the rail map can take focus');
      assert.equal(r.active, true);
      await page.frames(3);
      assert.deepEqual(await page.evaluate(railState), rest, 'the map still shows the photo in view');
    } finally {
      await page.close();
    }
  });

  // Since T4 the page has gained the site bar (99f016b3), story controls and ledger lines between the photographs,
  // and lost its two-visits pair (1f2406a7). What holds: the visits' links in the rail, then every photograph once in
  // scroll order among the page's other stops; none in a map; each named as assistive tech sees it (Chrome's
  // accessibility tree, which also names a focusable cell from the image inside it).
  test('keyboard: the rail\'s visit links, then the photographs in scroll order; no stop is in a map or unnamed', async () => {
    const page = await openPage(browser, { width: 1280, height: 800, reduce: true });
    try {
      await page.send('Accessibility.enable');
      await page.goto(base + PAGE);
      const { order, visits } = await page.evaluate(`({ order: JSON.parse(document.querySelector('[data-room-payload]').textContent).order,
        visits: [...document.querySelectorAll('section[data-visit]')].filter((v) => v.dataset.visit !== v.id).map((v) => v.id) })`);
      assert.ok(order.length >= 2 && visits.length >= 2, JSON.stringify({ order, visits }));
      const stop = `(() => { const a = document.activeElement; if (!a || a === document.body || a === document.documentElement) return null;
        return { tag: a.tagName, href: a.getAttribute('href'), open: a.dataset.open ?? null, rail: !!a.closest('.rail'),
          inMap: !!a.closest('[data-map]'), svg: a instanceof SVGElement }; })()`;
      const stops = [];
      for (let i = 0; i < 150; i++) {
        await page.key('Tab');
        const s = await page.evaluate(stop);
        if (s) {
          const { result } = await page.send('Runtime.evaluate', { expression: 'document.activeElement' });
          const { nodes } = await page.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
          stops.push({ ...s, name: String(nodes[0]?.name?.value ?? '').trim() });
        } else if (stops.length) break; // focus has left the page: one full round
      }
      assert.ok(stops.length < 150, 'focus came round to the start');
      for (const s of stops) {
        assert.equal(s.inMap || s.svg, false, `no Tab stop inside a map: ${JSON.stringify(s)}`);
        assert.ok(s.name.length > 0, `every Tab stop has a name: ${JSON.stringify(s)}`);
      }
      const links = stops.filter((s) => s.rail && s.tag === 'A' && s.href?.startsWith('#')).map((s) => s.href);
      const photos = stops.filter((s) => s.open).map((s) => s.open);
      assert.deepEqual(links, visits.map((v) => `#${v}`));
      assert.deepEqual(photos, order);
      assert.ok(stops.findIndex((s) => s.rail && s.href === links.at(-1)) < stops.findIndex((s) => s.open), 'the rail\'s links come before the first photograph');
    } finally {
      await page.close();
    }
  });

  // The photographs' locations and times differ since T4 (verified, approximate and area only; the camera's clock marked
  // since 1f2406a7), so each badge is checked where it occurs, and both kinds must occur.
  test('the signature line reads as text like the viewer\'s: "13.64° E (area only)", with nothing moved on screen', async () => {
    const page = await openPage(browser, { width: 1280, height: 800, reduce: true });
    try {
      await page.goto(base + PAGE);
      const s = await page.evaluate(`(() => { const byId = new Map(JSON.parse(document.querySelector('[data-room-payload]').textContent).photos.map((p) => [p.id, p.signature]));
        return [...document.querySelectorAll('figure[data-photo]')].map((f) => { const sig = f.querySelector('[data-signature]');
          const badges = [...sig.querySelectorAll('.sig__note')].map((note) => { const prev = note.previousElementSibling?.previousElementSibling;
            const [a, b] = [prev.getBoundingClientRect(), note.getBoundingClientRect()];
            return { after: prev.className, text: note.textContent, gap: b.left - a.right, sameLine: a.top < b.bottom && b.top < a.bottom, margin: parseFloat(getComputedStyle(note).marginLeft) }; });
          const plain = [...sig.querySelectorAll('.sig__plain')].map((x) => x.getBoundingClientRect().width);
          return { id: f.dataset.photo, text: sig.textContent, want: byId.get(f.dataset.photo), badges, plain }; }); })()`);
      assert.ok(s.length >= 2);
      for (const f of s) {
        assert.equal(f.text, f.want, f.id);
        assert.equal(f.text, signatureOf(f.id), f.id);
        // The separators are text only: on screen the badge's own margin is still the only gap.
        assert.equal(f.plain.length, 2 * f.badges.length, f.id);
        assert.ok(f.plain.every((w) => w === 0), `${f.id}: ${f.plain}`);
        for (const b of f.badges) {
          assert.match(b.after, /sig__(coords|time)/, f.id);
          if (b.sameLine) assert.ok(b.margin > 0 && Math.abs(b.gap - b.margin) < 0.01, `${f.id} ${b.text}: gap ${b.gap}, margin ${b.margin}`);
        }
      }
      const shown = s.flatMap((f) => f.badges.filter((b) => b.sameLine).map((b) => b.text));
      assert.ok(shown.includes('area only') && shown.includes('camera clock, unconfirmed'), `both badges are checked on one line: ${shown}`);
      assert.ok(s.some((f) => /° E \(area only\) · /.test(f.text)));
    } finally {
      await page.close();
    }
  });

  // The viewer draws a map only in a room on the OpenStreetMap basemap; this page's map is the relief (1f2406a7), so
  // the viewer's dot left this test. Its signature and exposure lines are the content set's for the photograph.
  test('the viewer opens, steps and closes from the keyboard, and returns focus', async () => {
    const page = await openPage(browser, { width: 1280, height: 800 });
    try {
      await page.goto(base + PAGE);
      const order = await page.evaluate(`JSON.parse(document.querySelector('[data-room-payload]').textContent).order`);
      assert.ok(order.length >= 2);
      await page.evaluate(`document.querySelector('[data-visit] [data-open]').focus()`);
      await page.key('Enter');
      await page.frames(2);
      const state = `(() => { const d = document.querySelector('[data-viewer]'); const a = document.activeElement;
        return { open: d.open, photo: d.dataset.photo, img: d.querySelector('[data-viewer-img]').getAttribute('src'), count: d.querySelector('[data-viewer-count]').textContent,
          sig: d.querySelector('[data-viewer-sig]').textContent, exposure: d.querySelector('[data-viewer-exposure]').textContent,
          focus: a ? (a.dataset.viewerClose !== undefined ? 'close' : a.dataset.open ?? a.tagName) : null, inDialog: d.contains(a) }; })()`;
      let s = await page.evaluate(state);
      assert.equal(s.open, true);
      assert.equal(s.photo, order[0]);
      assert.equal(s.focus, 'close');
      assert.ok(s.img.includes(order[0]));
      assert.equal(s.count, `1 / ${order.length}`);
      assert.equal(s.sig, signatureOf(order[0]));
      assert.equal(s.exposure, exposureOf(order[0]));
      await page.key('ArrowRight');
      s = await page.evaluate(state);
      assert.deepEqual([s.photo, s.count, s.sig, s.exposure], [order[1], `2 / ${order.length}`, signatureOf(order[1]), exposureOf(order[1])]);
      assert.ok(s.img.includes(order[1]));
      await page.key('ArrowLeft');
      assert.equal((await page.evaluate(state)).photo, order[0]);
      await page.key('End');
      assert.equal((await page.evaluate(state)).photo, order.at(-1));
      await page.key('Home');
      assert.equal((await page.evaluate(state)).photo, order[0]);
      for (let i = 0; i < 6; i++) await page.key('Tab');
      assert.equal((await page.evaluate(state)).inDialog, true, 'focus stays inside the modal viewer');
      await page.key('Escape');
      await page.frames(2);
      s = await page.evaluate(state);
      assert.equal(s.open, false);
      assert.equal(s.focus, order[0], 'focus returns to the photo that opened the viewer');
    } finally {
      await page.close();
    }
  });

  test('touch: the first tap shows the exposure, the second opens the viewer; scrolling releases the map', async () => {
    const page = await openPage(browser, { width: 375, height: 812, mobile: true, reduce: true });
    try {
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await page.goto(base + PAGE);
      const at = await page.evaluate(`(() => { const r = document.querySelector('[data-visit] [data-photo] img').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      const tap = async () => {
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at[0], y: at[1] }] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.frames(3);
      };
      const read = `(() => { const f = document.querySelector('[data-visit] [data-photo]');
        return { exposure: getComputedStyle(f.querySelector('[data-exposure]')).opacity, revealed: f.hasAttribute('data-revealed'),
          open: document.querySelector('[data-viewer]').open, dot: document.querySelector('.rail [data-map-dot]').dataset.mapPhoto, first: f.dataset.photo }; })()`;
      const rest = await page.evaluate(read);
      assert.deepEqual([rest.exposure, rest.revealed, rest.open], ['0', false, false]);
      await tap();
      const once = await page.evaluate(read);
      assert.deepEqual([once.exposure, once.revealed, once.open, once.dot], ['1', true, false, once.first]);
      await page.evaluate(`(() => { const el = document.querySelector('[data-visit="hallstatt-apr"] [data-photo]');
        window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' }); })()`);
      await page.frames(3);
      const scrolled = await page.evaluate(read);
      assert.notEqual(scrolled.dot, once.first, 'after scrolling, the map follows the photo in view again');
      await page.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
      await page.frames(3);
      await tap();
      const twice = await page.evaluate(read);
      assert.equal(twice.open, true, 'the second tap opens the viewer');
    } finally {
      await page.close();
    }
  });

  test('375 px wide: no horizontal scroll, first photo on the first screen', async () => {
    const page = await openPage(browser, { width: 375, height: 812, mobile: true });
    try {
      await page.goto(base + PAGE);
      await page.evaluate(`new Promise((ok) => { const t0 = performance.now(); const t = () => (window.__perf.lcp.length || performance.now() - t0 > 3000 ? ok() : setTimeout(t, 25)); t(); })`);
      await new Promise((r) => setTimeout(r, 500));
      const s = await page.evaluate(`(() => {
        // The night frame's computed sky runs past the column by design, decorative and clipped by the room (0129aaa9:
        // "nothing may widen the page", checked by the scroll widths here); anything else past the edge is a fault.
        const over = [...document.querySelectorAll('body *')].filter((el) => !el.closest('dialog') && !el.closest('svg') && !el.closest('.photo-sky[aria-hidden="true"]') && el.getBoundingClientRect().right > innerWidth + 0.5).map((el) => el.tagName + '.' + el.className);
        const sky = document.querySelector('.photo-sky');
        const img = document.querySelector('[data-visit] [data-photo] img').getBoundingClientRect();
        return { iw: innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, over, img: [img.left, img.right, img.top], perf: window.__perf,
          skyClipped: !!sky && getComputedStyle(sky.closest('.room')).overflowX === 'clip' };
      })()`);
      assert.equal(s.iw, 375);
      assert.equal(s.perf.cls, 0, `layout shifts at 375 px: ${JSON.stringify(s.perf.shifts)}`);
      assert.equal(s.perf.lcp.at(-1)?.tag, 'IMG');
      assert.ok(s.doc <= 375 && s.body <= 375, JSON.stringify(s));
      assert.deepEqual(s.over, []);
      assert.ok(s.skyClipped, 'the sky that runs past the column is inside the room, which clips it');
      assert.deepEqual(s.img.slice(0, 2), [0, 375], 'edge to edge');
      assert.ok(s.img[2] < 812 * 0.6, `first photo starts at ${s.img[2]} px`);
      await page.evaluate(`window.scrollTo(0, document.body.scrollHeight)`);
      await page.frames(2);
      const end = await page.evaluate(`[document.documentElement.scrollWidth, window.scrollX]`);
      assert.deepEqual(end, [375, 0]);
    } finally {
      await page.close();
    }
  });
});
