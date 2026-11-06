// Shared by preflight.mjs: headless Google Chrome with the GPU on, driven through the DevTools protocol, with the
// same flags, scroll gestures and screenshots as shot.mjs, scrollprof.mjs and trace.mjs (which keep their own copies).
// The debugging port is chosen by Chrome (port 0, read back from DevToolsActivePort), so a run can never attach to
// another thread's Chrome; the browser and its profile directory go when the run ends, however it ends.
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The WebSocket the DevTools connections use (r9-trip, October 15): the site's own undici (8.x) where it is installed.
 *  Node 24.14's built-in WebSocket (undici 7.24) drops the connection (1006) on a message over about 4 MB, so a
 *  4800 x 2400 screenshot (a poster's PNG, a bright trip frame's JPEG) never answered and the run hung; the site's
 *  undici took 16 MB. Else Node's own.
 *  (wyfilm coverage, October 28) A git worktree made for an agent has no site/node_modules, so there it fell back to
 *  Node's own without a word, and every screenshot over 4 MB (the Wyoming room's move at 2240 x 1462 at 2) hung the
 *  run and the connection with it, which looked like a hung page. Now the main tree's undici (found as the timing
 *  lock is, through git's common dir) stands in, and a fall back to Node's own says so. */
const WS = await (async () => {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const mods = [join(here, '..', '..', 'site', 'node_modules', 'undici', 'index.js')];
    try {
      const common = execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      mods.push(join(dirname(common), 'site', 'node_modules', 'undici', 'index.js'));
    } catch {}
    for (const mod of mods) if (existsSync(mod)) return (await import(mod)).WebSocket ?? globalThis.WebSocket;
  } catch {}
  console.error('cdp: the site\'s undici was not found; Node\'s own WebSocket drops a message over about 4 MB (a large screenshot never answers)');
  return globalThis.WebSocket;
})();

/** A DevTools websocket: send(method, params) resolves with the result; on(fn) sees every event. */
export async function connect(url) {
  const ws = new WS(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const handlers = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
    else for (const h of handlers) h(d);
  };
  const send = (method, params = {}) => new Promise((res) => {
    const i = ++id;
    pending.set(i, (d) => res(d.result ?? d));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  /** Evaluate an expression in the page (awaiting a promise) and return its value; a thrown error is returned as { __error }. */
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description?.split('\n').slice(0, 3).join(' ') ?? r.exceptionDetails.text };
    return r.result?.value;
  };
  return { send, ev, on: (h) => handlers.push(h), close: () => ws.close() };
}

/** The timing lock's quiet (timing-lock.sh quiet|loud): while the lock's holder benches, a new headless Chrome waits
 *  (at most 60 s) before it starts, so a capture does not share the GPU with a timing. The holder's own bench sets
 *  ISLAND_QUIET_SELF=1. The lock is the main tree's, found as timing-lock.sh finds it (one for every worktree). */
const QUIET = (() => {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const common = execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: here, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const tools = join(dirname(common), 'tools', 'page-checks');
    return join(existsSync(tools) ? tools : here, '.timing-lock', 'quiet');
  } catch { return null; }
})();
/** For a long capture that keeps one Chrome open (flight-capture.mjs, fallback-capture.mjs, between frames): while
 *  the lock's holder has quiet set, draw nothing; at most `max` ms. Returns the ms waited. */
export async function quietPause(max = 30 * 60 * 1000) {
  if (!QUIET || process.env.ISLAND_QUIET_SELF || !existsSync(QUIET)) return 0;
  console.error('cdp: a timing has the GPU (timing-lock.sh quiet): this capture waits between frames');
  const t0 = Date.now();
  while (existsSync(QUIET) && Date.now() - t0 < max) await sleep(1000);
  return Date.now() - t0;
}
async function quietWait() {
  if (!QUIET || process.env.ISLAND_QUIET_SELF) return;
  // ISLAND_WAIT_LOCK=1 (a long render queue's captures, flight28): no start at all while anyone holds the lock, quiet
  // or not, however long (the lock's owner file; timing-lock.sh status)
  if (process.env.ISLAND_WAIT_LOCK) {
    const owner = join(dirname(QUIET), 'owner');
    for (let t = 0; existsSync(owner); t += 2000) {
      if (t === 0) console.error(`cdp: waiting for the timing lock (held by ${(() => { try { return readFileSync(owner, 'utf8').trim(); } catch { return '?'; } })()})`);
      await sleep(2000);
    }
    return;
  }
  for (let t = 0; t < 60000 && existsSync(QUIET); t += 500) {
    if (t === 0) console.error('cdp: waiting while a timing runs (timing-lock.sh quiet)');
    await sleep(500);
  }
}

// Headless Chromes play to Chrome's fake audio output (a timer), not CoreAudio (November 6, 2026). With a dozen
// headless Chromes each holding an output stream, coreaudiod sat at 200% CPU, new AudioContexts stayed 'suspended'
// and the sound checks hung in measure(); the trip check's fades ran at half speed. The checks tap the mix before the
// destination, so levels are unchanged (zones-fixes-2's probe: running, 2.99 s of clock in 3 s, a 0.1 sine read at rms
// 0.0707). SOUND_DEVICE=1 keeps the device (to hear a check's Chrome); tools/sound/no-device.mjs does the same per page.
const NO_AUDIO_OUTPUT = process.env.SOUND_DEVICE ? [] : ['--disable-audio-output'];

/**
 * Launch Chrome headless (GPU on, Metal) and connect to its first tab.
 * Returns { page, browser, port, pid, newTab(), close() }; await close() at the end. On exit, Ctrl-C and uncaught
 * errors Chrome is killed and its profile removed without waiting.
 */
export async function launch({ width = 2000, height = 1200, dpr = 2, prefix = 'pagecheck-', args = [] } = {}) {
  await quietWait();
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const chrome = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, `--window-size=${width},${height}`,
    `--force-device-scale-factor=${dpr}`, '--use-angle=metal', '--enable-gpu', '--no-first-run', '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required', ...NO_AUDIO_OUTPUT, ...args, 'about:blank',
  ], { stdio: 'ignore' });
  let closed = false;
  const exited = new Promise((res) => chrome.once('exit', res));
  /** Stop Chrome, wait for it to go (at most 5 s), and remove its profile directory. */
  const close = async () => {
    if (!closed) { closed = true; try { chrome.kill('SIGTERM'); } catch {} }
    await Promise.race([exited, sleep(5000)]);
    if (chrome.exitCode === null && chrome.signalCode === null) { try { chrome.kill('SIGKILL'); } catch {} await Promise.race([exited, sleep(2000)]); }
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  };
  // on a sudden exit only synchronous work is possible: the signal, and the directory as far as it can go
  const onExit = () => { if (!closed) { closed = true; try { chrome.kill('SIGKILL'); } catch {} } try { rmSync(dir, { recursive: true, force: true }); } catch {} };
  process.on('exit', onExit);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { onExit(); process.exit(130); });
  process.on('uncaughtException', (e) => { console.error(e); onExit(); process.exit(2); });
  process.on('unhandledRejection', (e) => { console.error(e); onExit(); process.exit(2); });
  let port = 0;
  let wsPath = '';
  for (let i = 0; i < 100 && !port; i++) {
    try { const [p, w] = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n'); port = Number(p); wsPath = w; } catch {}
    if (!port) await sleep(100);
  }
  if (!port) { await close(); throw new Error('Chrome did not start (no DevToolsActivePort)'); }
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!target) await sleep(100);
  }
  const page = await connect(target.webSocketDebuggerUrl);
  const browser = await connect(`ws://127.0.0.1:${port}${wsPath.trim()}`);
  const newTab = async (url = 'about:blank') => {
    const t = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
    return connect(t.webSocketDebuggerUrl);
  };
  return { page, browser, port, pid: chrome.pid, newTab, close };
}

/** The viewport Jack sees: width x height CSS px at the given device pixel ratio. */
export const setViewport = (page, width, height, dpr = 2) =>
  page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: false });

/** A real wheel-style scroll gesture (compositor), as shot.mjs and scrollprof.mjs make them: dy > 0 scrolls down. */
export const gesture = (page, dy, { x = 1000, y = 600, speed = 3000 } = {}) =>
  page.send('Input.synthesizeScrollGesture', { x, y, yDistance: -dy, speed, gestureSourceType: 'mouse' });

/** A screenshot of the viewport as base64 JPEG; scale < 1 shrinks it (in CSS px: 0.5 of a 2000 px window is 1000 px wide). */
export async function capture(page, { quality = 72, scale = 1, width, height, dpr = 2 } = {}) {
  const params = { format: 'jpeg', quality, optimizeForSpeed: true };
  // a clip's scale is applied on top of the device pixel ratio, so 1/dpr gives an image in CSS px
  if (width && height) params.clip = { x: 0, y: 0, width, height, scale: scale / dpr };
  const r = await page.send('Page.captureScreenshot', params);
  return r.data;
}
