// Moving about, checked: the island's free eye (site/src/islands/camera.ts; its head says what each control does)
// under real input, on any island, as numbers against bars. Headless only, at device pixels, built on cdp.mjs. Input
// goes in only through Input.dispatchKeyEvent and Input.dispatchMouseEvent; every frame is recorded with the
// requestAnimationFrame callback's own timestamp and the eye's numbers from __island.pose(); free poses are placed by
// __island.setPose(). Not a look: no pictures are made.
//
//   node tools/page-checks/move.mjs <islands page url> <outDir> [island ...]
//
// <page url> is the islands page (http://127.0.0.1:4388/lab/islands/); each island opens there with ?island=<name>
// (plus QUERY from the environment, e.g. QUERY='tier=2'). Islands default to all six. TESTS='keys,wheel' runs only
// those (default: all but enter). ENTER=1 adds `enter` (needs a static build: the page's Enter key plays the descent).
//   flight  (the gate's always-run test: TESTS=flight) a real flight: placed once by setPose at the west edge (2 m over the ground, heading -90),
//           3 s wait, then W held by key events alone (no setPose while flying) until the eye passes the far edge or 20 s;
//           the same at 20 m, and once 2 m over the sea where the island has any (failing at 20 s). FAIL on any console error, warning or page exception in the test (the first three distinct
//           are printed) and on any rAF gap over 2.5x the median frame time (count, and the worst in ms).
// WIDTH, HEIGHT, DPR as island.mjs (2000, 1200, 2). Per island, each test on a fresh load of the page:
//   keys    W, A, S, D, Space, Shift each held 1.5 s (after a first click, which ends the spawn's turn). Bars: the speed
//           in the first moving frame within 2% of the speed the camera reports (pose().speed) in that frame (no ramp from
//           zero), speed never falling by over 2% frame to frame while held (frames within 2% of the median only with
//           SPEED=old or QUERY 'speed=old'); W A S D
//           change no height (1 mm), heading or pitch (1e-4 deg); Space and Shift change no x, z (1 mm), heading or
//           pitch; after the release the last movement is no later than 0.15 s and no step goes back against the travel.
//           Reported, no bar: the distance a 100 ms tap of W moves, and the seconds to fly the slab's depth by W at 2 m
//           and 20 m over the surface (extrapolated from 10 s of flight: depth over the mean speed).
//   wheel   six wheel steps in, then six out, at one pointer (60 ms apart), twice: at the window's centre and at 30%
//           across, 62% down (the pose put back between). Bar: the eye back within 1% of its distance to the point
//           under the pointer (the drawn point, else the ground or sea there, else the slab's centre distance; named).
//   drag    400 px sideways and 200 down by the left button (after a first click; 20 moves, a pause at the half). Bar: heading and pitch turn
//           0.12 deg/px over the second half (free of the click slop) within 2%, in the sense that the scene follows
//           the hand (heading rises for a drag right, pitch rises for a drag down); the eye has not moved (1 mm).
//   orbit   the spawn's turn: running before the first input, stopped by it (no turn 0.3 s after a click) and not
//           resumed 30 s later (a 1 s sample at 30 s: no turn over 0.001 deg, no move over 1 mm, orbit flag off). An
//           island whose spawn does not turn passes with that said.
//   cliff   the eye 2 m over the surface, W held into the nearest surface ahead found by rig.surfaceAlong (8 headings
//           tried), started 30 m short of it: it goes in (passes it, no push) and its height holds (1 cm). Reported:
//           the eye's height under the ground at the end.
//   copy    C at an unrounded pose (the eye snaps onto its line), then the page reloaded with ?eye=<the line>, both
//           paused at ready: pose within 1 mm and 0.01 deg.
//   enter   (ENTER=1) the page's Enter from three free poses (low, facing away from the vantage; high and far; inside
//           a model), each on a fresh load. Bars: after the first flight frame the view turns under 120 deg/s every
//           frame; progress never falls and no frame's step is over 3x the median; the pop measure of enter.mjs
//           (run from ?eye=<the pose's line>) does not fail. Reported: the largest turn rate, step ratio, pop.
// Files: <outDir>/<island>-<test>.json (the checks and the data), summary.json. Stdout: one line per island and test,
// PASS or FAIL, then each check's number against its bar. Also per island a `mount` line: no console error, warning or
// page exception during the run. Exit 0 only if every line passes; 1 when an island did not come up; 4 on a failure.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir, ...names] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('usage: node tools/page-checks/move.mjs <islands page url> <outDir> [island ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const ISLANDS = names.length ? names : ['abisko', 'australia', 'sand-to-sea', 'high-places', 'holy-cities', 'wyoming'];
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
const QUERY = process.env.QUERY ?? '';
const ALL = ['flight', 'keys', 'wheel', 'drag', 'orbit', 'cliff', 'copy'];
const TESTS = process.env.TESTS ? process.env.TESTS.split(',') : process.env.ENTER === '1' ? [...ALL, 'enter'] : ALL;
const OLD = process.env.SPEED === 'old' || /speed=old/.test(QUERY);
const HERE = dirname(fileURLToPath(import.meta.url));

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const med = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
const n = (x, k = 4) => (typeof x === 'number' && Number.isFinite(x) ? +x.toFixed(k) : x);
/** One check: a name, the number, its bar as text, and whether it passed. */
const chk = (name, value, bar, ok) => ({ name, value: n(value, 5), bar, ok: !!ok });

// ---- the browser
let chrome, page, problems;
async function start() {
  chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'move-' });
  page = chrome.page;
  problems = [];
  page.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
      const t = (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300);
      if (!/favicon/.test(t)) problems.push(`console.${d.params.type}: ` + t);
    }
  });
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  await setViewport(page, W, H, DPR);
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
}
const q = (extra = '') => [QUERY, extra].filter(Boolean).join('&');
/** Load an address and wait for the island (and, on the islands page, its shell and fade). */
async function load(href, { pauseAtReady = false } = {}) {
  await page.send('Page.navigate', { url: href });
  let up = false;
  for (let i = 0; i < 400 && !up; i++) {
    up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
    if (!up) await sleep(50);
  }
  if (!up) throw new Error('no __island');
  const r = await page.ev(`Promise.race([__island.ready.then(() => { ${pauseAtReady ? '__island.pause();' : ''} return "ready"; }, (e) => "failed " + e), new Promise((r) => setTimeout(() => r("timeout"), 60000))])`);
  if (r !== 'ready') throw new Error('island ' + r);
  if (await page.ev('!!window.__islandsPage')) {
    for (let i = 0; i < 300; i++) {
      const st = await page.ev('__islandsPage.state()');
      if (st && st.up && !st.running) break;
      await sleep(50);
    }
    await sleep(600);
  }
  await frames(4);
}
const open = (island) => load(`${url}?island=${island}${q() ? '&' + q() : ''}`);
const frames = (k = 4) => page.ev(`new Promise((res) => { let n = ${k}; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const pose = () => page.ev('__island.pose()');

// ---- input (Input.dispatch* only)
const VK = { KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, KeyC: 67, Space: 32, ShiftLeft: 16, Enter: 13 };
const key = (type, code, k) => page.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: VK[code] ?? 0, nativeVirtualKeyCode: VK[code] ?? 0, ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) });
const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...extra });
const wheel = (x, y, deltaY) => page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
const click = async (x = W / 2, y = H / 2) => {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
};

// ---- the recorder: every frame's rAF timestamp and the eye's numbers; key events with performance.now()
const rec = () => page.ev(`(() => {
  window.__rec = []; window.__keys = [];
  const f = (ts) => { const p = __island.pose(); if (p) window.__rec.push({ t: ts, e: p.eye, h: p.heading, p: p.pitch, o: p.orbit, s: p.speed }); window.__recId = requestAnimationFrame(f); };
  if (!window.__keyHook) { window.__keyHook = 1; addEventListener('keydown', (e) => window.__keys.push(['d', e.code, performance.now()]), true); addEventListener('keyup', (e) => window.__keys.push(['u', e.code, performance.now()]), true); }
  window.__recId = requestAnimationFrame(f); return 1; })()`);
const stop = () => page.ev('(() => { cancelAnimationFrame(window.__recId); return { rec: window.__rec, keys: window.__keys }; })()');

// ---- keys
async function hold(code, k, ms, kind) {
  await rec();
  await sleep(250);
  await key('keyDown', code, k);
  await sleep(ms);
  await key('keyUp', code, k);
  await sleep(500);
  const { rec: r, keys } = await stop();
  const down = keys.find((x) => x[0] === 'd' && x[1] === code)?.[2];
  const up = keys.find((x) => x[0] === 'u' && x[1] === code)?.[2];
  const steps = [];
  for (let i = 1; i < r.length; i++) {
    const dt = (r[i].t - r[i - 1].t) / 1000;
    const d = dist(r[i].e, r[i - 1].e);
    steps.push({ t: r[i].t, dt, d, s: r[i].s, v: dt > 0 ? d / dt : 0, vec: r[i].e.map((x, j) => x - r[i - 1].e[j]) });
  }
  // a frame's timestamp is its start, which can fall before the key event the frame handled: look from two frames early
  const moving = steps.filter((s) => s.t > down - 34 && s.t <= up + 34 && s.d > 0);
  const first = moving[0];
  const mid = moving.slice(1).filter((s) => s.t < up - 1).slice(0, -1);
  const m = mid.length ? med(mid.map((s) => s.v)) : null;
  const held = r.filter((x) => x.t >= (first?.t ?? down) && x.t <= up);
  const base = held[0] ?? r[0];
  const dev = (f) => Math.max(0, ...held.map((x) => Math.abs(f(x) - f(base))));
  const dy = dev((x) => x.e[1]), dxz = Math.max(dev((x) => x.e[0]), dev((x) => x.e[2]));
  const dh = Math.max(0, ...held.map((x) => Math.abs(wrap(x.h - base.h)))), dp = dev((x) => x.p);
  const travel = base && held.length ? held.at(-1).e.map((x, j) => x - base.e[j]) : [0, 0, 0];
  const tl = Math.hypot(...travel) || 1;
  const back = steps.filter((s) => s.t > up - 34 && (s.vec[0] * travel[0] + s.vec[1] * travel[1] + s.vec[2] * travel[2]) / tl < -1e-5).length;
  const lastMove = steps.filter((s) => s.d > 1e-9).at(-1);
  // the speed the camera reports at the first moving frame (pose().speed): the first frame must run at it, no ramp from zero
  const reported = first?.s ?? null;
  const midv = mid.map((s) => s.v);
  let drops = 0;
  for (let i = 1; i < midv.length; i++) if (midv[i] < midv[i - 1] * 0.98) drops++;
  const out = {
    reportedSpeed: reported, firstVsReported: first && reported ? first.v / reported : null, speedDropsOver2pc: drops, speedFirstLast: midv.length ? [midv[0], midv.at(-1)] : null,
    key: code, heldFrames: held.length, speedSet: r.find((x) => x.s > 0)?.s ?? null, firstSpeed: first?.v ?? null, medianSpeed: m,
    firstVsMedian: first && m ? first.v / m : null, worstVsMedian: m ? Math.max(...mid.map((s) => Math.abs(s.v / m - 1))) : null,
    dHeight_m: dy, dXZ_m: dxz, dHeading_deg: dh, dPitch_deg: dp, lastMoveAfterUp_ms: lastMove ? lastMove.t - up : null, stepsBack: back, travel_m: tl,
  };
  const c = [
    chk(`${code} first frame speed / reported speed`, out.firstVsReported, '1 +- 0.02', out.firstVsReported !== null && Math.abs(out.firstVsReported - 1) <= 0.02),
    chk(`${code} frames where speed fell over 2%`, drops, '0 (non-decreasing)', drops === 0),
    ...(OLD ? [chk(`${code} steady (worst frame off median; ?speed=old)`, out.worstVsMedian, '<= 0.02', out.worstVsMedian !== null && out.worstVsMedian <= 0.02)] : []),
    chk(`${code} heading change deg`, dh, '<= 1e-4', dh <= 1e-4),
    chk(`${code} pitch change deg`, dp, '<= 1e-4', dp <= 1e-4),
    kind === 'v' ? chk(`${code} x,z change m`, dxz, '<= 0.001', dxz <= 0.001) : chk(`${code} height change m`, dy, '<= 0.001', dy <= 0.001),
    chk(`${code} last move after up ms`, out.lastMoveAfterUp_ms, '<= 150', out.lastMoveAfterUp_ms !== null && out.lastMoveAfterUp_ms <= 150),
    chk(`${code} steps back`, back, '0', back === 0),
  ];
  return { out, c };
}
async function tKeys() {
  await open(arguments[0]);
  await click();
  await sleep(300);
  const R = {}, checks = [];
  for (const [code, k, kind] of [['KeyW', 'w', 'h'], ['KeyA', 'a', 'h'], ['KeyS', 's', 'h'], ['KeyD', 'd', 'h'], ['Space', ' ', 'v'], ['ShiftLeft', 'Shift', 'v']]) {
    const r = await hold(code, k, 1500, kind);
    R[code] = r.out;
    checks.push(...r.c);
  }
  // reported, no bar: a 100 ms tap of W, and seconds to cross the slab by W at 2 m and 20 m over the surface
  const tap = async () => {
    const a = await pose();
    await key('keyDown', 'KeyW', 'w'); await sleep(100); await key('keyUp', 'KeyW', 'w'); await sleep(600);
    return dist((await pose()).eye, a.eye);
  };
  R.tap100ms_m = await tap();
  checks.push(chk('tap: distance moved by a 100 ms W tap m', R.tap100ms_m, 'reported', true));
  R.cross = {};
  for (const h of [2, 20]) {
    const set = await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, D = ctx.slab.depth; const z = D / 2 - 1;
      const g = rig.ground ? rig.ground(0, z) : ctx.heightAt(0, z); __island.setPose({ eye: [0, g + ${h}, z], heading: 0, pitch: 0 }); return { depth: D, z }; })()`);
    await sleep(500);
    const e0 = await pose();
    await key('keyDown', 'KeyW', 'w');
    await sleep(10000);
    const e1 = await pose();
    await key('keyUp', 'KeyW', 'w');
    await sleep(400);
    const covered = dist(e1.eye, e0.eye);
    R.cross[h + 'm'] = { slabDepth_m: set.depth, covered_in_10s_m: covered, speedNow: e1.speed, secondsToCross_extrapolated_at_mean: set.depth / (covered / 10) };
    checks.push(chk(`cross: seconds to fly the slab's depth by W at ${h} m (extrapolated from 10 s: ${n(covered, 1)} m of ${n(set.depth, 0)})`, R.cross[h + 'm'].secondsToCross_extrapolated_at_mean, 'reported', true));
  }
  return { checks, data: R };
}

// ---- wheel
async function tWheel() {
  await open(arguments[0]);
  await click();
  await sleep(300);
  const start = await pose();
  const R = {}, checks = [];
  for (const [name, px, py] of [['centre', W / 2, H / 2], ['off-centre', W * 0.3, H * 0.62]]) {
    await page.ev(`__island.setPose(${JSON.stringify({ eye: start.eye, heading: start.heading, pitch: start.pitch })})`);
    await sleep(500);
    const e0 = await pose();
    // the point under the pointer: the drawn point, else the ground or sea there, else the slab centre's distance
    const pt = await page.ev(`(async () => { const rig = __island.handle.ctx.rig; const d = rig.drawnAt ? await rig.drawnAt(${px}, ${py}) : null; if (d) return { p: [d.x, d.y, d.z], how: 'drawn' };
      const g = rig.pickAt ? rig.pickAt(${px}, ${py}) : null; if (g) return { p: [g.x, g.y, g.z], how: 'surface' }; const c = rig.centre; return { p: [c.x, c.y, c.z], how: 'centre (void)' }; })()`);
    const d0 = dist(e0.eye, pt.p);
    for (let i = 0; i < 6; i++) { await wheel(px, py, -100); await sleep(60); }
    await sleep(1000);
    const e1 = await pose();
    for (let i = 0; i < 6; i++) { await wheel(px, py, 100); await sleep(60); }
    await sleep(1000);
    const e2 = await pose();
    const err = dist(e2.eye, e0.eye);
    R[name] = { point: pt.how, distToPoint_m: d0, movedIn_m: dist(e1.eye, e0.eye), backError_m: err, share: err / Math.max(1e-9, d0), dHeading: wrap(e2.heading - e0.heading), dPitch: e2.pitch - e0.pitch };
    checks.push(chk(`wheel ${name} back error / distance to ${pt.how} point`, R[name].share, '<= 0.01', R[name].share <= 0.01));
  }
  return { checks, data: R };
}

// ---- drag
async function tDrag() {
  await open(arguments[0]);
  await click(); // the first input ends the spawn's turn, which would move the eye under the drag's baseline
  await sleep(300);
  const d0 = await pose();
  const x0 = 700, y0 = 400;
  await mouse('mouseMoved', x0, y0);
  await mouse('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', x0 + i * 20, y0 + i * 10, { buttons: 1 }); await sleep(16); }
  await sleep(400);
  const dm = await pose();
  for (let i = 11; i <= 20; i++) { await mouse('mouseMoved', x0 + i * 20, y0 + i * 10, { buttons: 1 }); await sleep(16); }
  await sleep(100);
  await mouse('mouseReleased', x0 + 400, y0 + 200, { button: 'left', buttons: 0, clickCount: 1 });
  await sleep(500);
  const d1 = await pose();
  const rateH = wrap(d1.heading - dm.heading) / 200, rateP = (d1.pitch - dm.pitch) / 100;
  const R = { totalHeading: wrap(d1.heading - d0.heading), totalPitch: d1.pitch - d0.pitch, rateHeading_degPerPx: rateH, ratePitch_degPerPx: rateP, eyeMoved_m: dist(d1.eye, d0.eye) };
  const checks = [
    chk('drag heading deg/px (2nd half)', rateH, '0.12 +2%, rising', Math.abs(rateH - 0.12) <= 0.0024),
    chk('drag pitch deg/px (2nd half)', rateP, '0.12 +2%, rising', Math.abs(rateP - 0.12) <= 0.0024),
    chk('drag eye moved m', R.eyeMoved_m, '<= 0.001', R.eyeMoved_m <= 0.001),
  ];
  return { checks, data: R };
}

// ---- orbit
async function tOrbit() {
  await open(arguments[0]);
  const p0 = await pose();
  await sleep(1000);
  const p1 = await pose();
  const turn = Math.abs(wrap(p1.heading - p0.heading));
  await click();
  await frames(3);
  const q0 = await pose();
  await sleep(300);
  const q1 = await pose();
  const after = Math.abs(wrap(q1.heading - q0.heading));
  await sleep(29000);
  const r0 = await pose();
  await sleep(1000);
  const r1 = await pose();
  const later = Math.abs(wrap(r1.heading - r0.heading)), moved = dist(r1.eye, r0.eye);
  const R = { orbitBefore: p0.orbit, turnedIn1s_deg: turn, orbitAfterClick: q0.orbit, turnIn0p3sAfterClick_deg: after, orbitAt30s: r1.orbit, turnAt30s_deg: later, moveAt30s_m: moved };
  const checks = [
    chk('spawn turn before input (deg in 1 s; 0 = island does not turn)', turn, 'reported', true),
    chk('turn 0.3 s after the click deg', after, '<= 0.001', after <= 0.001),
    chk('turn in a 1 s sample at 30 s deg', later, '<= 0.001', later <= 0.001),
    chk('move in that sample m', moved, '<= 0.001', moved <= 0.001),
    chk('orbit flag at 30 s', r1.orbit ? 1 : 0, '0', !r1.orbit),
  ];
  return { checks, data: R };
}

const chromeCount = () => { try { return execFileSync('pgrep', ['-f', 'Chrome.*--headless']).toString().trim().split('\n').filter(Boolean).length; } catch { return 0; } };

// ---- flight: low and mid flights across the slab under W, for what a default-view gate misses
async function tFlight() {
  await open(arguments[0]);
  await click();
  await sleep(300);
  const info = await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig, hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
    const gh = (x, z) => (rig.ground ? rig.ground(x, z) : ctx.heightAt(x, z));
    const lvl = ctx.def.water ? ctx.def.water.level : null; let wz = null;
    if (lvl !== null) { let best = 0; for (let k = -9; k <= 9; k++) { const z = hd * k / 10; let c = 0; for (let i = 0; i <= 40; i++) if (ctx.heightAt(-hw + 2 * hw * i / 40, z) < lvl - 0.5) c++; if (c > best) { best = c; wz = z; } } }
    return { hw, hd, level: lvl, waterZ: wz }; })()`);
  const legs = [['2 m', 2, 0], ['20 m', 20, 0]];
  if (info.waterZ !== null) legs.push(['water', 2, info.waterZ, true]);
  const R = { info, legs: {} }, checks = [];
  const p0 = problems.length;
  for (const [name, h, z, sea] of legs) {
    // placed once; then W is held for real (key events only, no setPose) until the eye passes the far edge or 20 s
    await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig; const x = ${-info.hw}, z = ${z}; const g = rig.ground ? rig.ground(x, z) : ctx.heightAt(x, z); const y = (${sea ? 'true' : 'false'} && ctx.def.water ? ctx.def.water.level : g) + ${h}; return __island.setPose({ eye: [x, y, z], heading: -90, pitch: 0 }); })()`);
    await sleep(3000);
    await rec();
    await key('keyDown', 'KeyW', 'w');
    const t0 = Date.now();
    let ex = -info.hw;
    while (Date.now() - t0 < 20000 && ex <= info.hw) { await sleep(100); ex = (await pose()).eye[0]; }
    await key('keyUp', 'KeyW', 'w');
    const secs = (Date.now() - t0) / 1000;
    const { rec: r } = await stop();
    const dts = []; for (let i = 1; i < r.length; i++) dts.push(r[i].t - r[i - 1].t);
    const m = med(dts), gaps = [];
    dts.forEach((d, i) => { if (d > 2.5 * m) gaps.push({ x_m: n(r[i + 1].e[0], 1), y_m: n(r[i + 1].e[1], 1), ms: n(d, 1), at_s: n((r[i + 1].t - r[0].t) / 1000, 2) }); });
    const chromes = chromeCount();
    R.legs[name] = { seconds: secs, frames: r.length, medianFrame_ms: m, gapCount: gaps.length, worstGap_ms: Math.max(...dts), headlessChromes: chromes, gaps: gaps.slice(0, 40) };
    checks.push(chk(`flight ${name}: ${n(secs, 1)} s, ${r.length} frames, rAF gaps over 2.5x median (${n(m, 1)} ms); worst ms ${n(R.legs[name].worstGap_ms, 1)}; headless Chromes ${chromes}`, gaps.length, '0', gaps.length === 0 && secs < 20));
  }
  const fresh = [...new Set(problems.slice(p0).map((x) => x.slice(0, 200)))];
  R.problems = fresh;
  checks.push(chk('flight: console errors, warnings, exceptions' + (fresh.length ? ': ' + fresh.slice(0, 3).join(' || ') : ''), problems.length - p0, '0', problems.length === p0));
  return { checks, data: R };
}

// ---- cliff
async function tCliff() {
  await open(arguments[0]);
  await click();
  await sleep(300);
  const set = await page.ev(`(() => {
    const ctx = __island.handle.ctx, rig = ctx.rig, V = rig.centre.constructor;
    const surf = (x, z) => (rig.ground ? rig.ground(x, z) : ctx.heightAt(x, z));
    const door = ctx.def.descent, p = __island.pose();
    const sx = door ? door.position[0] * 0.6 : p.eye[0], sz = door ? door.position[2] * 0.6 : p.eye[2];
    let best = null;
    for (let k = 0; k < 8; k++) {
      const h = k * 45, dx = -Math.sin(h * Math.PI / 180), dz = -Math.cos(h * Math.PI / 180);
      const o = new V(sx, surf(sx, sz) + 2, sz);
      const hit = rig.surfaceAlong ? rig.surfaceAlong(o, new V(dx, 0, dz)) : null;
      if (!hit) continue;
      const d = Math.hypot(hit.x - o.x, hit.z - o.z);
      if (d >= 5 && d <= 2000 && (!best || d < best.d)) best = { d, h, dx, dz, hit: [hit.x, hit.y, hit.z] };
    }
    if (!best) return { none: true };
    // start 30 m short of the surface, 2 m over the ground there (but never beyond the first hit's own distance)
    const back = Math.min(30, best.d), ex = best.hit[0] - best.dx * back, ez = best.hit[2] - best.dz * back;
    const eye = [ex, surf(ex, ez) + 2, ez];
    __island.setPose({ eye, heading: best.h, pitch: 0 });
    return { ...best, back, eye };
  })()`);
  if (set.none) return { checks: [chk('cliff: a surface ahead of the low pose', 0, 'none found: nothing to fly into (not a failure)', true)], data: set };
  await sleep(500);
  await rec();
  await sleep(200);
  await key('keyDown', 'KeyW', 'w');
  const t0 = Date.now();
  let prog = 0;
  while (Date.now() - t0 < 25000 && prog < set.back + 5) {
    await sleep(100);
    const e = await page.ev('__island.pose().eye');
    prog = (e[0] - set.eye[0]) * set.dx + (e[2] - set.eye[2]) * set.dz;
  }
  await key('keyUp', 'KeyW', 'w');
  await sleep(500);
  const { rec: r } = await stop();
  const end = r.at(-1).e;
  const under = await page.ev(`(() => { const ctx = __island.handle.ctx, rig = ctx.rig; const g = rig.ground ? rig.ground(${end[0]}, ${end[2]}) : ctx.heightAt(${end[0]}, ${end[2]}); return g; })()`);
  const ys = r.map((x) => x.e[1]);
  const R = { surfaceAhead_m: set.back, travelled_m: prog, heightRange_m: Math.max(...ys) - Math.min(...ys), endHeightOverGround_m: end[1] - under, seconds: (Date.now() - t0) / 1000, pose: set };
  const checks = [
    chk('cliff: travelled past the surface (m beyond it)', prog - set.back, '>= 1', prog - set.back >= 1),
    chk('cliff: height range while flying m', R.heightRange_m, '<= 0.01', R.heightRange_m <= 0.01),
    chk('cliff: eye height over the ground at the end m (negative: under it)', R.endHeightOverGround_m, 'reported', true),
  ];
  return { checks, data: R };
}

// ---- copy
async function tCopy() {
  const island = arguments[0];
  await load(`${url}?island=${island}${q() ? '&' + q() : ''}`, { pauseAtReady: true });
  await page.ev(`(() => { const p = __island.pose(), c = __island.handle.ctx.rig.centre;
    const eye = [c.x + (p.eye[0] - c.x) * 0.6 + 1.2345, c.y + (p.eye[1] - c.y) * 0.6 + 0.6789, c.z + (p.eye[2] - c.z) * 0.6 - 2.3456];
    return __island.setPose({ eye, heading: p.heading + 13.3737, pitch: p.pitch - 2.0404 }); })()`);
  await frames(3);
  await key('keyDown', 'KeyC', 'c');
  await key('keyUp', 'KeyC', 'c');
  await sleep(300);
  await frames(3);
  const line = await page.ev('__island.copied');
  const a = await pose();
  if (!line) return { checks: [chk('copy: C produced a line', 0, 'a line', false)], data: {} };
  await load(`${url}?eye=${encodeURIComponent(line).replace(/%20/g, '_')}${q() ? '&' + q() : ''}`, { pauseAtReady: true });
  await frames(3);
  const b = await pose();
  const dm = dist(a.eye, b.eye), dh = Math.abs(wrap(a.heading - b.heading)), dp = Math.abs(a.pitch - b.pitch);
  const R = { line, copied: a, loaded: b, opened: await page.ev('__islandsPage.state().awake') };
  return { checks: [
    chk('copy: eye differs m', dm, '<= 0.001', dm <= 0.001),
    chk('copy: heading differs deg', dh, '<= 0.01', dh <= 0.01),
    chk('copy: pitch differs deg', dp, '<= 0.01', dp <= 0.01),
    chk('copy: opened on ' + island, R.opened === island ? 1 : 0, '1', R.opened === island),
  ], data: R };
}

// ---- enter
const POSES = `(() => {
  const ctx = __island.handle.ctx, rig = ctx.rig, p = __island.pose(), c = rig.centre;
  const surf = (x, z) => (rig.ground ? rig.ground(x, z) : ctx.heightAt(x, z));
  const door = ctx.def.descent;
  if (!door) return [];
  const lx = door.position[0] * 0.6, lz = door.position[2] * 0.6;
  let ax = -(door.target[0] - door.position[0]), az = -(door.target[2] - door.position[2]);
  if (Math.hypot(ax, az) < 1e-6) { ax = lx - door.position[0]; az = lz - door.position[2]; }
  const low = { name: 'low', eye: [lx, surf(lx, lz) + 2, lz], heading: Math.atan2(-ax, -az) * 180 / Math.PI, pitch: -5 };
  const e = p.eye;
  const high = { name: 'high', eye: [c.x + (e[0] - c.x) * 3, c.y + (e[1] - c.y) * 3, c.z + (e[2] - c.z) * 3], heading: p.heading, pitch: p.pitch };
  const hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
  const cs = (rig.colliders || []).map((k) => 'sphere' in k ? { c: k.sphere.slice(0, 3), r: k.sphere[3] } : { c: [(k.box[0] + k.box[3]) / 2, (k.box[1] + k.box[4]) / 2, (k.box[2] + k.box[5]) / 2], r: Math.min(k.box[3] - k.box[0], k.box[4] - k.box[1], k.box[5] - k.box[2]) / 2 })
    .filter((k) => Math.abs(k.c[0]) < hw && Math.abs(k.c[2]) < hd && k.c[1] > ctx.heightAt(k.c[0], k.c[2]) - 0.5).sort((a, b) => b.r - a.r);
  const inside = cs.length ? { name: 'inside', eye: cs[0].c, heading: p.heading + 60, pitch: 0 } : { name: 'inside', eye: [0, ctx.heightAt(0, 0) - 4, 0], heading: p.heading + 60, pitch: -10 };
  return [low, high, inside];
})()`;
const CAMREC = `(() => { window.__cam = []; const ctx = __island.handle.ctx, cam = ctx.camera;
  const f = (ts) => { const m = cam.matrixWorld.elements; window.__cam.push({ t: ts, f: [-m[8], -m[9], -m[10]], d: ctx.descent }); requestAnimationFrame(f); };
  requestAnimationFrame(f); return 1; })()`;
async function tEnter(island, out) {
  const checks = [], data = [];
  await open(island);
  const nPoses = (await page.ev(POSES)).length;
  if (!nPoses) return { checks: [chk('enter: the island has a descent', 0, 'a descent', false)], data };
  for (let k = 0; k < nPoses; k++) {
    await open(island);
    const ps = (await page.ev(POSES))[k];
    await page.ev(`__island.setPose(${JSON.stringify({ eye: ps.eye, heading: ps.heading, pitch: ps.pitch })})`);
    await sleep(500);
    ps.line = await page.ev('__island.pose().line');
    await page.ev(CAMREC);
    await sleep(300);
    await key('keyDown', 'Enter', 'Enter');
    await key('keyUp', 'Enter', 'Enter');
    let cam = [];
    for (let i = 0; i < 80; i++) {
      await sleep(150);
      let got = null;
      try { got = await page.ev(`window.__cam ? window.__cam.slice(${cam.length}) : null`); } catch { got = null; }
      if (!got) break; // the room took the page
      cam = cam.concat(got);
      if (cam.length && cam.at(-1).d >= 1) break;
    }
    const i0 = cam.findIndex((c) => c.d > 0);
    const fl = i0 < 1 ? [] : cam.slice(i0 - 1).filter((c) => c.d < 1);
    let maxTurn = null, ratio = null, falls = null;
    if (fl.length > 4) {
      const turn = [], dd = [];
      for (let i = 1; i < fl.length; i++) {
        const a = fl[i - 1].f, b = fl[i].f, dt = (fl[i].t - fl[i - 1].t) / 1000;
        const ang = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
        turn.push(ang / dt);
        dd.push(fl[i].d - fl[i - 1].d);
      }
      maxTurn = Math.max(...turn.slice(1)); // after the first flight frame
      falls = dd.filter((x) => x < -1e-9).length;
      const pos = dd.filter((x) => x > 0);
      ratio = Math.max(...dd) / med(pos);
    }
    // the pop: enter.mjs on the islands page opened on this pose's line
    let pop = null, popFail = null;
    try {
      const href = `${url}?eye=${encodeURIComponent(ps.line).replace(/%20/g, '_')}${q() ? '&' + q() : ''}`;
      const o = execFileSync('node', [join(HERE, 'enter.mjs'), href, join(out, `enter-${island}-${ps.name}`), '--base', new URL(url).origin], { encoding: 'utf8', timeout: 240000, env: { ...process.env, CAST: '1' } });
      pop = (o.match(/^pop: (.*)$/m) ?? [])[1] ?? 'no pop line';
      popFail = /pop: FAIL/.test(o);
    } catch (e) {
      const o = String(e.stdout ?? '');
      pop = (o.match(/^pop: (.*)$/m) ?? [])[1] ?? 'enter.mjs failed: ' + String(e.message).split('\n')[0];
      popFail = /pop: FAIL/.test(o) || e.status === 4;
    }
    data.push({ pose: ps, flightFrames: fl.length, maxTurn_degPerS: maxTurn, stepRatio: ratio, falls, pop, popFail });
    checks.push(
      chk(`enter ${ps.name}: largest turn deg/s after frame 1`, maxTurn, '< 120', maxTurn !== null && maxTurn < 120),
      chk(`enter ${ps.name}: progress falls`, falls, '0', falls === 0),
      chk(`enter ${ps.name}: largest step / median step`, ratio, '<= 3', ratio !== null && ratio <= 3),
      chk(`enter ${ps.name}: pop (enter.mjs: ${String(pop).slice(0, 90)})`, popFail === null ? null : popFail ? 1 : 0, '0 = no pop fail', popFail === false),
    );
  }
  return { checks, data };
}

// ---- run
const RUN = { flight: tFlight, keys: tKeys, wheel: tWheel, drag: tDrag, orbit: tOrbit, cliff: tCliff, copy: tCopy, enter: tEnter };
const summary = {};
let failed = false, dead = false;
for (const island of ISLANDS) {
  summary[island] = {};
  try {
    await start();
    for (const t of TESTS) {
      let res;
      try {
        res = await RUN[t](island, outDir);
      } catch (e) {
        res = { checks: [chk(`${t} ran`, 0, 'no exception', false)], data: { error: String(e.message ?? e) } };
        if (/no __island|island (timeout|failed)/.test(String(e.message))) dead = true;
      }
      const ok = res.checks.every((c) => c.ok);
      if (!ok) failed = true;
      summary[island][t] = { pass: ok, checks: res.checks };
      writeFileSync(join(outDir, `${island}-${t}.json`), JSON.stringify(res, null, 1));
      console.log(`${island} ${t} ${ok ? 'PASS' : 'FAIL'}`);
      for (const c of res.checks) if (!c.ok || process.env.VERBOSE) console.log(`    ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.value} (bar ${c.bar})`);
      if (dead) break;
    }
    const mok = problems.length === 0;
    if (!mok) failed = true;
    summary[island].mount = { pass: mok, problems };
    console.log(`${island} mount ${mok ? 'PASS' : 'FAIL'}${mok ? '' : ' ' + problems.slice(0, 3).join(' | ')}`);
  } catch (e) {
    console.log(`${island} FAILED to run: ${e.message}`);
    summary[island].error = String(e.message);
    failed = true;
    dead = true;
  } finally {
    if (chrome) await chrome.close();
  }
}
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
process.exit(dead ? 1 : failed ? 4 : 0);
