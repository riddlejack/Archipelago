// Moving about, checked (ISLANDS.md section 12, "Moving about"): from each island's closest view, travel by the keys
// and by shift-drag without zooming out, zoom out a little and back in at the same pointer, drag hard past the
// elevation limits, and read the camera's own numbers frame by frame for a spring. Headless only, at device pixels;
// built on cdp.mjs. The camera is site/src/islands/camera.ts (its head says what each control does).
//
//   node tools/page-checks/move.mjs <page url> <outDir> [island ...]
//
// <page url> is the islands page (http://127.0.0.1:4386/lab/islands/); each island is opened there with ?island=<name>
// (plus QUERY from the environment, e.g. QUERY='tier=2'). Islands default to all six. Per island, in order, each from
// the opening view unless said:
//   floor      a hard drag up the window (840 px: 168 degrees of elevation asked) with a sideways part: the lowest
//              elevation shown against the limit where the centre is, how far the azimuth still turned, and any
//              rise after the release (a pull back)
//   ceiling    the same drag down: the highest elevation shown against the upper limit
//   ratchet    at the floor, zoom in by the wheel at the centre to the closest view, then back out by the wheel at the
//              same pointer to the opening distance: the elevation at the end against where it began (the close
//              band and the ground may hold the camera up while they apply, never after); then the other way: at
//              the closest view down to the floor there (the close band's), out to the opening distance (held up by
//              the floor there), and back in: the elevation back at the floor it was set to
//   closest    zoom in by the wheel at the screen point of the orbit's centre until the distance stops falling (the
//              closest view where the centre is); its distance, centre, and a frame (<name>-closest.jpg)
//   zoom       from the closest view, twice, with the pointer on the centre and off it (30% across, 62% down): six
//              wheel steps out (x2 in all), a pause longer than a gesture's gap, six steps back in at the same
//              pointer; how far the centre ended from where it began (metres over the ground, and in 3D), the
//              distance's ratio, and any turn in the distance's direction within either half
//   keys       from the closest view, the key with the most slab ahead of it held (W, A, S or D) until the centre has
//              travelled TRAVEL metres (default 200) or stopped at the slab's edge, then let go; then again with Shift
//              held. Seconds to the distance, the top speed (m/s and window widths a second), and the frames after
//              the key's release: any step back along the travel (a reversal) or past where it came to rest
//              (an overshoot), in metres, and how far it coasted
//   drag       from the closest view, shift-drags across 80% of the window in the same direction (each 20 moves over
//              about a third of a second, a short gap between) until TRAVEL metres or the edge: drag count, seconds,
//              and the same reversal and overshoot after the last one
// Every frame's camera numbers (ms, azimuth, elevation, distance, centre x y z, the elevation's lower limit) are
// saved per island and test to <outDir>/<name>-<test>.json, frames as <name>-closest.jpg, <name>-keys.jpg,
// <name>-drag.jpg (1000 px wide), and the summary to summary.json. The idle drift is held off for the check (it turns
// the view about the centre, which is not the hand's).
//
// Exit 0 when every island passes: the centre back within min(RETURN, 10% of the closest distance) metres after the
// zoom out and in (RETURN default 3), the travel reached by keys and by drag (or 90% of the slab ahead, reported), no
// reversal or overshoot over 1 cm after a release, the elevation never past a limit by more than 0.01 degree and
// never rising after a release, the ratchet back within 0.1 degree. 1 when an island did not come up, 4 on a failed
// check. (Key events carry no nativeVirtualKeyCode: on this Mac a Shift-held letter sent with one hangs headless
// Chrome's page.)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, setViewport, sleep, capture } from './cdp.mjs';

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
const TRAVEL = Number(process.env.TRAVEL ?? 200);
const RETURN = Number(process.env.RETURN ?? 3);
const QUERY = process.env.QUERY ?? '';

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'move-' });
const { page } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'page error'));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
  }
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });

const KEYS = {
  w: { key: 'w', code: 'KeyW', keyCode: 87 },
  a: { key: 'a', code: 'KeyA', keyCode: 65 },
  s: { key: 's', code: 'KeyS', keyCode: 83 },
  d: { key: 'd', code: 'KeyD', keyCode: 68 },
  shift: { key: 'Shift', code: 'ShiftLeft', keyCode: 16 },
};
const key = (type, k, modifiers = 0) =>
  page.send('Input.dispatchKeyEvent', { type, key: modifiers & 8 && k.key.length === 1 ? k.key.toUpperCase() : k.key, code: k.code, windowsVirtualKeyCode: k.keyCode, modifiers });
const mouse = (type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
const wheel = (x, y, dy) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY: dy });
const jpeg = async (file) => (process.env.NOJPEG ? null : writeFileSync(join(outDir, file), Buffer.from(await capture(page, { width: W, height: H, dpr: DPR, scale: 1000 / W, quality: 70 }), 'base64')));
/** A drag from (x0, y0) to (x1, y1) in 20 moves over about a third of a second; modifiers 8 is Shift. */
const drag = async (x0, y0, x1, y1, modifiers = 0) => {
  await mouse('mouseMoved', x0, y0, { modifiers });
  await mouse('mousePressed', x0, y0, { button: 'left', buttons: 1, clickCount: 1, modifiers });
  for (let i = 1; i <= 20; i++) {
    await mouse('mouseMoved', x0 + ((x1 - x0) * i) / 20, y0 + ((y1 - y0) * i) / 20, { button: 'left', buttons: 1, modifiers });
    await sleep(16);
  }
  await mouse('mouseReleased', x1, y1, { button: 'left', buttons: 0, clickCount: 1, modifiers });
};

// in the page: the rig, a recorder of every animation frame's camera numbers, and the drift held off
const SETUP = `(() => {
  const rig = __island.handle.ctx.rig;
  const rec = { on: false, rows: [] };
  window.__move = { rig, rec };
  const f = (now) => {
    if (!window.__move || window.__move.rig !== rig) return;
    rig.drift = false;
    if (rec.on) { const v = rig.view(); rec.rows.push([Math.round(now * 10) / 10, v.az, v.el, v.dist, v.centre[0], v.centre[1], v.centre[2], rig.minEl * 180 / Math.PI, rig.maxEl * 180 / Math.PI]); }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
  return true;
})()`;
const view = () =>
  page.ev(`(() => {
    const r = __move.rig, v = r.view(), D = 180 / Math.PI;
    // the pose the camera heads for, worked out afresh from the hand's pose, the limits and the ground (the camera's own rule)
    const el = Math.min(r.maxEl, Math.max(r.minEl, r.tEl)), lg = Math.min(r.maxLog, Math.max(r.minLog, r.tLog));
    const fresh = r.ground || r.colliders.length ? r.resolve(r.tTarget, r.tAz, el, lg) : [el, lg];
    return { ...v, hand: r.tEl * D, handDist: Math.exp(r.tLog), heading: Math.exp(r.eLog ?? r.tLog), fresh: fresh[0] * D, minDistance: Math.exp(r.minLog), minEl: r.minEl * D, maxEl: r.maxEl * D, fitted: r.fittedDistance, area: r.o.area };
  })()`);
/** The orbit's centre on the screen, CSS px. */
const centreOnScreen = () =>
  page.ev(`(() => { const c = __move.rig.centre.clone().project(__island.handle.ctx.camera); return [(c.x + 1) / 2 * innerWidth, (1 - c.y) / 2 * innerHeight]; })()`);
const settled = async (ms = 1500) => {
  // wait until the shown pose stops moving (or ms passes)
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    await sleep(120);
    const v = await view();
    const k = [v.dist, v.el, v.az, ...v.centre].map((x) => x.toFixed(4)).join();
    if (k === last) return v;
    last = k;
  }
  return view();
};
const setView = async (v) => {
  await page.ev(`__island.setView(${JSON.stringify({ az: v.az, el: v.el, dist: v.dist, centre: v.centre })})`);
  await sleep(300);
};
const hdist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const recStart = () => page.ev('(__move.rec.rows = [], __move.rec.on = true)');
const recStop = () => page.ev('(__move.rec.on = false, __move.rec.rows)');
const now = () => page.ev('performance.now()');
const r2 = (x, n = 2) => (x === null || x === undefined ? x : +x.toFixed(n));

/** The rows after time t0 (ms): the centre's progress along a unit ground direction u from the first of them; any
 *  step back (reversal) and how far past the final value it went (overshoot), metres. */
function spring(rows, t0, u) {
  const after = rows.filter((r) => r[0] >= t0);
  if (after.length < 3) return { frames: after.length, reversal: 0, overshoot: 0, coast: 0 };
  const s = after.map((r) => r[4] * u[0] + r[6] * u[1]);
  let reversal = 0;
  for (let i = 1; i < s.length; i++) reversal = Math.max(reversal, s[i - 1] - s[i]);
  const end = s[s.length - 1];
  const overshoot = Math.max(0, Math.max(...s) - end);
  return { frames: after.length, reversal: r2(reversal, 4), overshoot: r2(overshoot, 4), coast: r2(end - s[0], 3) };
}
/** Path length over the ground of the shown centre, the time the travel mark was first passed, the top speed (m/s,
 *  and in widths of the window on the ground at that frame's distance a second; fov is the island's). */
function travelled(rows, t0, fov = 32) {
  let len = 0;
  let at = null;
  let top = 0;
  let topWidths = 0;
  const cum = [0];
  for (let i = 1; i < rows.length; i++) {
    len += Math.hypot(rows[i][4] - rows[i - 1][4], rows[i][6] - rows[i - 1][6]);
    cum.push(len);
    if (at === null && len >= TRAVEL) at = (rows[i][0] - t0) / 1000;
  }
  // speeds over a tenth of a second (single headless frames come unevenly)
  for (let i = 1, j = 0; i < rows.length; i++) {
    while (j < i - 1 && rows[i][0] - rows[j + 1][0] >= 100) j++;
    const dt = (rows[i][0] - rows[j][0]) / 1000;
    if (dt < 0.08) continue;
    const v = (cum[i] - cum[j]) / dt;
    top = Math.max(top, v);
    topWidths = Math.max(topWidths, v / (2 * rows[i][3] * Math.tan((fov * Math.PI) / 360) * (W / H)));
  }
  return { len, at, top, topWidths };
}

const summary = {};
let failed = false;
const fail = (res, why) => {
  failed = true;
  res.failed.push(why);
};
for (const name of ISLANDS) {
  const res = (summary[name] = { failed: [], problems: [] });
  const before = problems.length;
  const sep = url.includes('?') ? '&' : '?';
  await page.send('Page.navigate', { url: `${url}${sep}island=${name}${QUERY ? '&' + QUERY : ''}` });
  let up = false;
  for (let i = 0; i < 300 && !up; i++) {
    await sleep(100);
    up = (await page.ev(`!!(window.__islandsPage ? (__islandsPage.state().awake === '${name}' && __islandsPage.state().up && window.__island && __island.handle) : (window.__island && __island.handle))`)) === true;
  }
  if (!up) {
    console.log(`${name}: did not come up`);
    res.error = 'did not come up';
    failed = true;
    continue;
  }
  await page.ev(SETUP);
  await sleep(600);
  const v0 = await view();
  const fov = await page.ev('__island.handle.ctx.camera.fov');
  res.opening = { dist: r2(v0.dist), el: r2(v0.el), centre: v0.centre.map((x) => r2(x)), fitted: r2(v0.fitted), slab: [v0.area.hw * 2, v0.area.hd * 2], minEl: r2(v0.minEl), maxEl: r2(v0.maxEl) };
  const save = (test, rows) => writeFileSync(join(outDir, `${name}-${test}.json`), JSON.stringify(rows));

  // ---- the elevation's limits: a hard drag past each, with a sideways part
  for (const [test, dir] of [['floor', -1], ['ceiling', 1]]) {
    await setView(v0);
    await recStart();
    await drag(W * 0.4, H * (dir < 0 ? 0.88 : 0.16), W * 0.55, H * (dir < 0 ? 0.18 : 0.86));
    const tRel = await now();
    await sleep(1200);
    const rows = await recStop();
    save(test, rows);
    const past = Math.max(...rows.map((r) => (dir < 0 ? r[7] - r[2] : r[2] - r[8])));
    const after = rows.filter((r) => r[0] >= tRel);
    let back = 0;
    for (let i = 1; i < after.length; i++) back = Math.max(back, dir < 0 ? after[i][2] - after[i - 1][2] : after[i - 1][2] - after[i][2]);
    const turned = Math.abs(rows[rows.length - 1][1] - rows[0][1]);
    res[test] = { reached: r2(dir < 0 ? Math.min(...rows.map((r) => r[2])) : Math.max(...rows.map((r) => r[2])), 3), limit: r2(dir < 0 ? Math.min(...rows.map((r) => r[7])) : rows[0][8], 3), past: r2(past, 4), pullBack: r2(back, 4), azimuthTurned: r2(turned, 1) };
    if (past > 0.01) fail(res, `${test}: ${r2(past, 3)} degrees past the limit`);
    if (back > 0.01) fail(res, `${test}: pulled back ${r2(back, 3)} degrees after the release`);
  }

  // ---- the ratchet: at the floor, in to the closest view by the wheel and back out to the opening distance
  {
    await setView(v0);
    await drag(W * 0.5, H * 0.88, W * 0.5, H * 0.18);
    const a = await settled(1500);
    await recStart();
    const p = await centreOnScreen();
    let lastD = Infinity;
    for (let i = 0; i < 120; i++) {
      await wheel(p[0], p[1], -120);
      await sleep(18);
      if (i % 10 === 9) {
        const d = (await view()).dist;
        if (d > lastD * 0.999) break;
        lastD = d;
      }
    }
    const c = await settled(2500);
    await sleep(400);
    for (let i = 0; i < 160; i++) {
      await wheel(p[0], p[1], 120);
      await sleep(18);
      if ((await view()).heading >= a.dist * 0.995) break;
    }
    const b = await settled(2500);
    const rows = await recStop();
    save('ratchet', rows);
    res.ratchet = { start: r2(a.el, 3), hand: r2(a.hand, 3), closest: r2(c.el, 3), closestDist: r2(c.dist), highest: r2(Math.max(...rows.map((r) => r[2])), 3), end: r2(b.el, 3), endDist: r2(b.dist), handAtEnd: r2(b.hand, 3), off: r2(b.el - b.fresh, 3) };
    if (Math.abs(b.hand - a.hand) > 0.01) fail(res, `ratchet: the hand's elevation moved from ${r2(a.hand, 2)} to ${r2(b.hand, 2)} with no hand on it`);
    if (Math.abs(b.el - a.el) > 0.1 && Math.abs(b.el - b.fresh) > 0.1) fail(res, `ratchet: the elevation ended ${r2(b.el - a.el, 2)} degrees from where it began`);
  }

  // ---- the ratchet the other way: at the closest view, down to the floor there (the close band's, where an island
  // has one), out by the wheel to the opening distance (the floor there holds the camera up), and back in: the
  // elevation back at the floor it was set to
  {
    await setView(v0);
    const p = await centreOnScreen();
    for (let i = 0; i < 120; i++) {
      await wheel(p[0], p[1], -120);
      await sleep(18);
    }
    await settled(2500);
    await drag(W * 0.5, H * 0.88, W * 0.5, H * 0.18);
    const a = await settled(2000);
    await recStart();
    let n = 0;
    for (; n < 160; n++) {
      await wheel(p[0], p[1], 120);
      await sleep(18);
      if ((await view()).heading >= v0.dist * 0.98) break;
    }
    const out = await settled(2500);
    await sleep(400);
    for (let i = 0; i < 160; i++) {
      await wheel(p[0], p[1], -120);
      await sleep(18);
    }
    const b = await settled(2500);
    const rows = await recStop();
    save('ratchet-close', rows);
    res.ratchetClose = { start: r2(a.el, 3), hand: r2(a.hand, 3), startDist: r2(a.dist, 2), out: r2(out.el, 3), outDist: r2(out.dist), end: r2(b.el, 3), endDist: r2(b.dist, 2), handAtEnd: r2(b.hand, 3), limitAtEnd: r2(b.minEl, 3), off: r2(b.el - b.fresh, 3) };
    if (Math.abs(b.hand - a.hand) > 0.01) fail(res, `ratchet (close): the hand's elevation moved from ${r2(a.hand, 2)} to ${r2(b.hand, 2)} with no hand on it`);
    // at rest the camera is where the hand's pose, the limits and the ground put it now (not where a hold left it)
    if (Math.abs(b.el - b.fresh) > 0.1) fail(res, `ratchet (close): the elevation ended ${r2(b.el - b.fresh, 2)} degrees from the hand's pose as the limits hold it`);
  }

  // ---- the closest view, zoomed in at the centre
  await setView(v0);
  const [cx, cy] = await centreOnScreen();
  let lastD = Infinity;
  for (let i = 0; i < 120; i++) {
    await wheel(cx, cy, -120);
    await sleep(18);
    if (i % 10 === 9) {
      const d = (await view()).dist;
      if (d > lastD * 0.999) break;
      lastD = d;
    }
  }
  const closest = await settled(2500);
  res.closest = { dist: r2(closest.dist, 3), minDistance: r2(closest.minDistance, 3), el: r2(closest.el), centre: closest.centre.map((x) => r2(x)) };
  await jpeg(`${name}-closest.jpg`);
  const returnTol = Math.min(RETURN, 0.1 * closest.dist);

  // ---- zoom out x2 and back in at the same pointer
  res.zoom = [];
  for (const [label, at] of [['centre', null], ['off-centre', [0.3 * W, 0.62 * H]]]) {
    await setView(closest);
    const p = at ?? (await centreOnScreen());
    const a = await view();
    await recStart();
    for (let i = 0; i < 6; i++) {
      await wheel(p[0], p[1], 96.25);
      await sleep(20);
    }
    const mid = await settled(1200);
    await sleep(400); // past the gesture's gap: the way back in is a new gesture
    for (let i = 0; i < 6; i++) {
      await wheel(p[0], p[1], -96.25);
      await sleep(20);
    }
    const b = await settled(2000);
    const rows = await recStop();
    save(`zoom-${label}`, rows);
    // the distance must not turn back within either half (a spring on the zoom)
    let turns = 0;
    for (let i = 2; i < rows.length; i++) {
      const s1 = rows[i - 1][3] - rows[i - 2][3];
      const s2 = rows[i][3] - rows[i - 1][3];
      if (s1 * s2 < 0 && Math.abs(s2) > 1e-6 * rows[i][3] && Math.abs(s1) > 1e-6 * rows[i][3]) turns++;
    }
    const q = {
      pointer: label,
      outRatio: r2(mid.dist / a.dist, 3),
      backRatio: r2(b.dist / a.dist, 4),
      centreMovedOut: r2(hdist(mid.centre, a.centre)),
      centreError: r2(hdist(b.centre, a.centre), 3),
      centreError3d: r2(d3(b.centre, a.centre), 3),
      distTurns: turns,
    };
    res.zoom.push(q);
    if (q.centreError > returnTol) fail(res, `zoom (${label}): the centre came back ${q.centreError} m off (allowed ${r2(returnTol)})`);
    if (turns > 1) fail(res, `zoom (${label}): the distance turned back ${turns} times`);
  }

  // ---- travel by keys, then by shift-drag, each from the closest view, in the direction with the most slab ahead
  const room = await page.ev(`(() => {
    const r = __move.rig, a = r.o.area, c = r.centre, az = r.view().az * Math.PI / 180;
    const dirs = { w: [-Math.sin(az), -Math.cos(az)], s: [Math.sin(az), Math.cos(az)], d: [Math.cos(az), -Math.sin(az)], a: [-Math.cos(az), Math.sin(az)] };
    const out = {};
    for (const [k, u] of Object.entries(dirs)) {
      let t = Infinity;
      if (u[0] > 1e-9) t = Math.min(t, (a.hw - c.x) / u[0]); else if (u[0] < -1e-9) t = Math.min(t, (-a.hw - c.x) / u[0]);
      if (u[1] > 1e-9) t = Math.min(t, (a.hd - c.z) / u[1]); else if (u[1] < -1e-9) t = Math.min(t, (-a.hd - c.z) / u[1]);
      out[k] = { room: t, u };
    }
    return out;
  })()`);
  const [k, { room: ahead, u }] = Object.entries(room).sort((x, y) => y[1].room - x[1].room)[0];
  res.direction = { key: k.toUpperCase(), slabAhead: r2(ahead, 1) };

  const travelBy = async (how) => {
    await setView(closest);
    await sleep(100);
    const t0 = await now();
    await recStart();
    let tRelease = 0;
    let drags = 0;
    const startWall = Date.now();
    if (how === 'keys' || how === 'keys+shift') {
      const mods = how === 'keys+shift' ? 8 : 0;
      if (mods) await key('keyDown', KEYS.shift, 8);
      await key('keyDown', KEYS[k], mods);
      let stall = 0;
      let lastLen = 0;
      while (Date.now() - startWall < 90000) {
        await sleep(100);
        const t = travelled(await page.ev('__move.rec.rows'), t0);
        if (t.len >= TRAVEL) break;
        if (t.len - lastLen < 0.002 * Math.max(1, closest.dist)) stall++;
        else stall = 0;
        lastLen = t.len;
        if (stall >= 8 && t.len > 0.5) break; // the slab's edge
        if (stall >= 30) break; // nothing moves at all
      }
      tRelease = await now();
      await key('keyUp', KEYS[k], mods);
      if (mods) await key('keyUp', KEYS.shift, 0);
    } else {
      // a drag moves the ground with the hand: forward travel is a drag down the window, left travel a drag right
      const along = { w: [0, 1], s: [0, -1], a: [1, 0], d: [-1, 0] }[k];
      const [x0, y0, x1, y1] = along[0] !== 0 ? [W * (0.5 - 0.4 * along[0]), H * 0.62, W * (0.5 + 0.4 * along[0]), H * 0.62] : [W * 0.5, H * (0.61 - 0.31 * along[1]), W * 0.5, H * (0.61 + 0.31 * along[1])];
      let lastLen = 0;
      while (drags < 80 && Date.now() - startWall < 120000) {
        await drag(x0, y0, x1, y1, 8);
        drags++;
        tRelease = await now();
        await sleep(120);
        const t = travelled(await page.ev('__move.rec.rows'), t0);
        if (t.len >= TRAVEL) break;
        if (t.len - lastLen < 0.05) break; // the slab's edge
        lastLen = t.len;
      }
    }
    await sleep(1500);
    const rows = await recStop();
    const t = travelled(rows, t0, fov);
    const end = await view();
    return {
      metres: r2(t.len, 1),
      seconds: r2(t.at),
      totalSeconds: r2((tRelease - t0) / 1000),
      drags: how === 'drag' ? drags : undefined,
      topSpeed: r2(t.top, 1),
      widthsPerSecond: r2(t.topWidths),
      distRange: [r2(Math.min(...rows.map((r) => r[3])), 1), r2(Math.max(...rows.map((r) => r[3])), 1)],
      edge: t.len < TRAVEL,
      distAfter: r2(end.dist, 3),
      afterRelease: spring(rows, tRelease, u),
      rows,
    };
  };
  for (const how of ['keys', 'keys+shift', 'drag']) {
    const r = await travelBy(how);
    if (how !== 'keys+shift') await jpeg(`${name}-${how}.jpg`);
    const { rows, ...rest } = r;
    res[how] = rest;
    save(how, rows);
    if (r.metres < Math.min(TRAVEL, 0.9 * ahead)) fail(res, `${how}: travelled ${r.metres} m of ${r2(Math.min(TRAVEL, ahead), 0)}`);
    if (r.afterRelease.reversal > 0.01 || r.afterRelease.overshoot > 0.01) fail(res, `${how}: after the release, reversal ${r.afterRelease.reversal} m, overshoot ${r.afterRelease.overshoot} m`);
  }
  res.problems = problems.slice(before);

  const tr = (q) => `${q.metres} m${q.seconds !== null ? ` in ${q.seconds} s` : ` (edge) in ${q.totalSeconds} s`}${q.drags !== undefined ? `, ${q.drags} drags` : ''}, top ${q.topSpeed} m/s (${q.widthsPerSecond} widths/s; distance ${q.distRange.join(' to ')} m); after the release: back ${q.afterRelease.reversal} m, past ${q.afterRelease.overshoot} m, coast ${q.afterRelease.coast} m`;
  console.log(`${name}: opening ${res.opening.dist} m at ${res.opening.el} deg; closest ${res.closest.dist} m (limit ${res.closest.minDistance}) at ${res.closest.el} deg; slab ${res.opening.slab.map((x) => Math.round(x)).join('x')} m; ${res.direction.key} has ${res.direction.slabAhead} m ahead`);
  for (const t of ['floor', 'ceiling']) console.log(`  ${t}: reached ${res[t].reached} deg against ${res[t].limit}, past ${res[t].past}, pulled back ${res[t].pullBack}, azimuth turned ${res[t].azimuthTurned} deg`);
  const rt = res.ratchet;
  console.log(`  ratchet: ${rt.start} deg (the hand's ${rt.hand}) -> ${rt.closest} at ${rt.closestDist} m (highest ${rt.highest}) -> ${rt.end} at ${rt.endDist} m (the hand's ${rt.handAtEnd}); off the fresh pose by ${rt.off}`);
  const rc = res.ratchetClose;
  console.log(`  ratchet (close): ${rc.start} deg (the hand's ${rc.hand}) at ${rc.startDist} m -> ${rc.out} at ${rc.outDist} m -> ${rc.end} at ${rc.endDist} m (the hand's ${rc.handAtEnd}, limit ${rc.limitAtEnd}); off the fresh pose by ${rc.off}`);
  console.log(`  zoom x2 out and in: ${res.zoom.map((q) => `${q.pointer} ${q.centreError} m (on the way out ${q.centreMovedOut} m, distance back x${q.backRatio}, turns ${q.distTurns})`).join('; ')}`);
  console.log(`  keys: ${tr(res.keys)}`);
  console.log(`  keys+shift: ${tr(res['keys+shift'])}`);
  console.log(`  drag: ${tr(res.drag)}`);
  console.log(`  ${res.failed.length ? 'FAILED: ' + res.failed.join('; ') : 'passed'}`);
  if (res.problems.length) console.log('  problems: ' + [...new Set(res.problems)].slice(0, 6).join(' | '));
}
writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
await chrome.close();
process.exit(failed ? 4 : 0);
