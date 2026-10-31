// The wording page's crops: every line of tools/wording/lines.json photographed where it sits on the rendered page,
// headless (no window on Jack's screen), at device pixels, from a static build (never a dev server: another thread's
// save reloads it).
//
//   node tools/wording/capture.mjs [--base http://127.0.0.1:4810] [--page <key>[,<key>]] [--id <id>[,<id>]]
//
// For each line: open its page (lines with the same address and viewport share one tab), scroll to it with real
// scroll gestures, let it settle, find it in the DOM by its text, and save
//   crops/<id>.jpg       the region round it at device pixels (2x at 2000x1200, Jack's window; 3x on the phone)
//   crops/<id>.full.jpg  the whole window at CSS pixels, for context
// and its record in crops/index.json (merged, so a run of one page keeps the others): where the line sat in the crop
// (the review page draws a box there), what text the page showed, and anything that went wrong.
// A line whose `capture.kind` is "meta" is not on the page (a description for search and links): nothing is captured.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, launch, sleep } from '../page-checks/cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const CROPS = arg('--out', join(HERE, 'crops'));
const BASE = arg('--base', 'http://127.0.0.1:4810').replace(/\/$/, '');
const ONLY_PAGES = arg('--page', '')?.split(',').filter(Boolean);
const ONLY_IDS = arg('--id', '')?.split(',').filter(Boolean);

const VIEWPORTS = {
  desk: { width: 2000, height: 1200, dpr: 2, mobile: false },
  laptop: { width: 1440, height: 900, dpr: 2, mobile: false },
  phone: { width: 390, height: 844, dpr: 3, mobile: true },
  // a touch screen at desk width (a tablet held long): hover none, pointer coarse, the desk layout
  tablet: { width: 1180, height: 820, dpr: 2, mobile: true },
};

const { lines } = JSON.parse(readFileSync(arg('--lines', join(HERE, 'lines.json')), 'utf8'));
mkdirSync(CROPS, { recursive: true });
const indexPath = join(CROPS, 'index.json');
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : { crops: {} };

const todo = lines.filter((l) => (!ONLY_PAGES.length || ONLY_PAGES.includes(l.page)) && (!ONLY_IDS.length || ONLY_IDS.includes(l.id)) && l.capture?.kind !== 'meta');
// one tab per address and viewport, in page order
const groups = [];
for (const l of todo) {
  const c = l.capture;
  const key = `${c.viewport ?? 'desk'}${c.reduced ? ' reduced' : ''} ${c.url}${c.fresh ? ' ' + l.id : ''}`;
  let g = groups.find((x) => x.key === key);
  if (!g) groups.push((g = { key, url: c.url, viewport: c.viewport ?? 'desk', reduced: !!c.reduced, waitFor: c.waitFor, settle: c.settle, lines: [] }));
  g.lines.push(l);
}
console.log(`${todo.length} lines in ${groups.length} tabs from ${BASE}`);

// In the page: find the line's element. The smallest elements whose collapsed text holds `find` (an attribute's value
// where `attr` is given), the first one that is rendered (has a box), else the first. Returns its box in the window.
const FIND = `(spec) => {
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const want = norm(spec.find);
  const pool = spec.selector ? [...document.querySelectorAll(spec.selector)] : [...document.body.querySelectorAll('*')];
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg']);
  const has = (el) => spec.attr ? norm(el.getAttribute(spec.attr)).includes(want) : norm(el.textContent).includes(want);
  let hits = pool.filter((el) => !skip.has(el.tagName) && has(el));
  // a short label ("First frame") is also inside longer ones ("First frame to last"): the exact ones first
  if (!spec.attr && want) { const exact = hits.filter((el) => norm(el.textContent) === want); if (exact.length) hits = exact; }
  // the smallest: none that holds another hit (within the selector's elements, where one is given)
  if (!spec.attr) { const all = hits; hits = all.filter((el) => !all.some((o) => o !== el && el.contains(o))); }
  if (spec.selector && !want) hits = pool;
  // not in any element's text: an attribute's (a tooltip's title, a screen reader's aria-label, a data-tip)
  let via = spec.attr ? 'attr:' + spec.attr : 'text';
  if (!hits.length && want) {
    const inAttr = (el) => [...el.attributes].find((a) => a.name !== 'class' && a.name !== 'style' && norm(a.value).includes(want));
    hits = pool.filter((el) => !skip.has(el.tagName) && inAttr(el));
    if (hits.length) via = 'attr:' + inAttr(hits[0]).name;
  }
  const shown = (el) => {
    if (!el.getClientRects().length) return false;
    // inside a closed <details> (not its summary): Chrome still gives it a box, so ask the details itself
    const shut = el.closest('details:not([open])');
    if (shut && el.closest('summary')?.parentElement !== shut) return false;
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) return false;
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return false;
    }
    return true;
  };
  let el = hits.find(shown);
  // inside a closed <details> ("About this", "How these were measured"): open it, as a click would (closed again
  // after the photograph)
  if (!el && spec.open !== false) {
    for (const h of hits) {
      if (!h.closest('details:not([open])')) continue;
      for (let d = h.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) { d.open = true; (window.__wordingOpened ||= []).push(d); }
      if (shown(h)) { el = h; via += ', opened'; break; }
    }
  }
  el ||= hits[0];
  if (!el) return { found: false, count: 0 };
  window.__wordingEl = el;
  const r = el.getBoundingClientRect();
  let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
  // pinned (sticky or fixed): the stretch of page it is pinned in (its pinned ancestor's parent), where it shows
  let pos = 'static', track = null;
  for (let e = el; e; e = e.parentElement) {
    const p = getComputedStyle(e).position;
    if (p === 'fixed' || p === 'sticky') { pos = p; const t = e.parentElement?.getBoundingClientRect(); if (t) track = { top: t.top + scrollY, h: t.height }; break; }
  }
  // a point the pointer can rest on that reaches the element itself (a ring's middle does not)
  let hoverAt = null;
  for (let i = 0; i < 81 && !hoverAt; i++) {
    const px = r.left + r.width * (0.5 + ((i % 9) - 4) / 9), py = r.top + r.height * (0.5 + (Math.floor(i / 9) - 4) / 9);
    const at = document.elementFromPoint(px, py);
    if (at && (at === el || el.contains(at))) hoverAt = { x: px, y: py };
  }
  return { found: true, via, hoverAt, count: hits.length, shown: shown(el), opacity: Math.round(op * 100) / 100, position: pos, track,
    text: norm(spec.attr ? el.getAttribute(spec.attr) : el.textContent).slice(0, 2000),
    rect: { x: r.left, y: r.top, w: r.width, h: r.height }, scrollY: scrollY, vw: innerWidth, vh: innerHeight, docH: document.documentElement.scrollHeight };
}`;

const evalIn = async (tab, expr) => {
  const r = await tab.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description?.split('\n')[0] ?? r.exceptionDetails.text);
  return r.result?.value;
};
const findIn = (tab, spec) => evalIn(tab, `(${FIND})(${JSON.stringify(spec)})`);

/** Scroll by real gestures until the page's scrollY is near `y` (at most three tries: a room may hold a moment). */
async function scrollTo(tab, vp, y) {
  for (let i = 0; i < 8; i++) {
    const at = await evalIn(tab, 'scrollY');
    const d = Math.round(y - at);
    if (process.env.DEBUG) console.log(`  scroll ${i}: at ${Math.round(at)} want ${Math.round(y)}`);
    if (Math.abs(d) < 8) return;
    await tab.send('Input.synthesizeScrollGesture', { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), yDistance: -d, speed: Math.min(12000, Math.max(3000, Math.abs(d) * 2)), gestureSourceType: vp.mobile ? 'touch' : 'mouse', preventFling: true });
    // until the page stops moving (a room may hold the scroll a moment at a signature scene)
    let last = -1, still = 0;
    for (let t = 0; t < 5000 && still < 3; t += 120) { await sleep(120); const now = await evalIn(tab, 'scrollY'); still = Math.abs(now - last) < 1 ? still + 1 : 0; last = now; }
  }
}

async function act(tab, a, vp) {
  if (a.wait) return sleep(a.wait);
  if (a.eval) return evalIn(tab, a.eval);
  if (a.scrollY !== undefined) return scrollTo(tab, vp, a.scrollY);
  // one gesture of `gesture` px and no more (a scene that holds the scroll and plays on a clock: caught while it plays)
  if (a.gesture !== undefined) return tab.send('Input.synthesizeScrollGesture', { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), yDistance: -a.gesture, speed: 3000, gestureSourceType: vp.mobile ? 'touch' : 'mouse', preventFling: true });
  if (a.scrollTo) {
    const f = await findIn(tab, a.scrollTo);
    // the element's middle at `at` of the window, or with `top` its top edge (a tall section's head)
    if (f.found) await scrollTo(tab, vp, Math.max(0, f.scrollY + f.rect.y + (a.top ? 0 : f.rect.h / 2) - vp.height * (a.at ?? (a.top ? 0 : 0.5))));
    return;
  }
  // the pointer brought to a point of the window (fractions of it) and left there
  if (a.point) {
    const x = Math.round(vp.width * a.point[0]), y = Math.round(vp.height * a.point[1]);
    await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - 12, y });
    await sleep(80);
    return tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  }
  // a tap (a click where there is a mouse) at a point of the window, as fractions of it
  if (a.tap) {
    const x = Math.round(vp.width * a.tap[0]), y = Math.round(vp.height * a.tap[1]);
    if (vp.mobile) { await tab.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await tab.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    return;
  }
  // the page scrolled on a step at a time (then back the other way) until the line is shown inside the window: a
  // label that sits where the camera puts its star
  if (a.seekScroll) {
    const inside = (f) => f.found && f.shown && f.opacity > 0.05 && f.rect.x > 20 && f.rect.y > 20 && f.rect.x + f.rect.w < vp.width - 20 && f.rect.y + f.rect.h < vp.height - 20;
    const start = await evalIn(tab, 'scrollY');
    for (const dir of [1, -1]) {
      for (let i = dir > 0 ? 0 : 1; i <= (a.max ?? 16); i++) {
        if (i) { await scrollTo(tab, vp, Math.max(0, start + dir * i * vp.height * (a.step ?? 0.2))); await sleep(a.settle ?? 900); }
        if (inside(await findIn(tab, a.seekScroll))) return;
      }
    }
    return;
  }
  if (a.click) {
    const f = await findIn(tab, a.click);
    if (!f.found) throw new Error(`nothing to click: ${JSON.stringify(a.click)}`);
    const x = f.rect.x + f.rect.w / 2, y = f.rect.y + f.rect.h / 2;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    return;
  }
  if (a.hover) {
    const f = await findIn(tab, a.hover);
    const p = f.hoverAt ?? (f.found ? { x: f.rect.x + f.rect.w / 2, y: f.rect.y + f.rect.h / 2 } : null);
    if (p) { await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x - 3, y: p.y }); await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); }
    return;
  }
  // the pointer swept over the window until the line shows (a name that comes up near its star), then held there
  if (a.seek) {
    const spec = a.seek;
    const now = await findIn(tab, spec);
    if (now.found && now.shown && now.opacity > 0.05) return sleep(a.hold ?? 2200);
    for (let j = 0; j < 9 * 14; j++) {
      const x = Math.round(vp.width * (0.04 + 0.92 * ((j % 14) / 13))), y = Math.round(vp.height * (0.06 + 0.88 * (Math.floor(j / 14) / 8)));
      await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await sleep(a.rest ?? 140);
      const f = await findIn(tab, spec);
      if (f.found && f.shown && f.opacity > 0.05) return sleep(a.hold ?? 2200);
    }
    return;
  }
  if (a.key) {
    for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: a.key, code: a.code ?? `Key${a.key.toUpperCase()}`, text: type === 'keyDown' ? a.key : undefined, windowsVirtualKeyCode: a.key.toUpperCase().charCodeAt(0) });
    return;
  }
  throw new Error(`unknown action ${JSON.stringify(a)}`);
}

const chrome = await launch({ width: 2000, height: 1200, dpr: 2, prefix: 'wording-' });
const t0 = Date.now();
let n = 0;
try {
  for (const g of groups) {
    const vp = VIEWPORTS[g.viewport];
    const { targetId } = await chrome.browser.send('Target.createTarget', { url: 'about:blank' });
    const tab = await connect(`ws://127.0.0.1:${chrome.port}/devtools/page/${targetId}`);
    await tab.send('Page.enable');
    await tab.send('Runtime.enable');
    await tab.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: vp.dpr, mobile: vp.mobile });
    if (vp.mobile) {
      await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await tab.send('Emulation.setUserAgentOverride', { userAgent: g.viewport === 'tablet' ? 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    }
    // a visitor who asks for less motion
    if (g.reduced) await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await tab.send('Page.navigate', { url: BASE + g.url });
    // the page's own sign that it is ready (an island live), else a fixed settle
    if (g.waitFor) {
      for (let t = 0; t < 30000; t += 250) { try { if (await evalIn(tab, g.waitFor)) break; } catch {} await sleep(250); }
      await sleep(1500);
    } else await sleep(g.settle ?? 5000);
    for (const l of g.lines) {
      const c = l.capture;
      const rec = { id: l.id, page: l.page, url: g.url, viewport: g.viewport, reduced: g.reduced || undefined, at: new Date().toISOString(), problems: [] };
      try {
        for (const a of c.actions ?? []) await act(tab, a, vp);
        const spec = { find: c.find ?? '', selector: c.selector, attr: c.attr };
        let f = await findIn(tab, spec);
        if (!f.found) { rec.problems.push('not found on the page'); }
        else if (!c.noScroll && f.position === 'static') {
          const target = f.scrollY + f.rect.y + f.rect.h / 2 - vp.height * (c.at ?? 0.5);
          await scrollTo(tab, vp, Math.max(0, Math.min(f.docH - vp.height, target)));
          await sleep(c.wait ?? 1400);
          f = await findIn(tab, spec);
        } else if (!c.noScroll && f.track && f.track.h < f.docH * 0.8 && (!f.shown || f.opacity < 0.5 || f.rect.y + f.rect.h < 0 || f.rect.y > vp.height)) {
          // pinned and not showing: into the stretch it is pinned in, a quarter of a window down it (a title asked for)
          await scrollTo(tab, vp, Math.max(0, Math.min(f.docH - vp.height, f.track.top + Math.min(vp.height * (c.trackAt ?? 0.25), f.track.h / 2))));
          await sleep(c.wait ?? 2500);
          f = await findIn(tab, spec);
          for (let i = 0; i < 8 && f.found && (!f.shown || f.opacity < 0.5); i++) {
            await scrollTo(tab, vp, (await evalIn(tab, 'scrollY')) + vp.height * 0.12);
            await sleep(900);
            f = await findIn(tab, spec);
          }
        } else await sleep(c.wait ?? 600);
        // a tooltip (or a line the pointer brings in): the pointer on the element
        const hovered = f.found && (c.hover || f.via.startsWith('attr:title') || f.via.startsWith('attr:data-tip'));
        if (hovered) {
          const p = f.hoverAt ?? { x: f.rect.x + f.rect.w / 2, y: f.rect.y + f.rect.h / 2 };
          await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x - 3, y: p.y });
          await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
          if (!f.hoverAt) await evalIn(tab, 'window.__wordingEl?.focus?.({ preventScroll: true }), 0');
          await sleep(700);
        }
        for (const a of c.after ?? []) await act(tab, a, vp);
        // looked at again after any wait: a panel this opened, or a line the pointer brought, may have been fading in
        if (c.after?.length || c.hover || f.via?.includes('opened')) f = await findIn(tab, spec);
        const sy = await evalIn(tab, 'scrollY'), sx = await evalIn(tab, 'scrollX');
        if (process.env.DEBUG) console.log('  found', JSON.stringify({ via: f.via, pos: f.position, shown: f.shown, rect: f.rect, open: await evalIn(tab, '(window.__wordingOpened || []).map((d) => d.open)') }));
        // the crop: the line's box with room round it, kept inside the window
        let box = f.found ? f.rect : { x: 0, y: 0, w: vp.width, h: vp.height };
        const inWindow = f.found && box.y + box.h > 0 && box.y < vp.height && box.x + box.w > 0 && box.x < vp.width;
        if (f.found && !inWindow) rec.problems.push('outside the window when photographed');
        if (f.found && !f.shown) rec.problems.push('not rendered (hidden or display:none)');
        if (f.found && f.opacity < 0.5) rec.problems.push(`faint (opacity ${f.opacity})`);
        if (f.found && f.count > 1) rec.matches = f.count;
        const padX = c.padX ?? (vp.mobile ? 24 : 280), padY = c.padY ?? (vp.mobile ? 60 : 170);
        const minW = Math.min(vp.width, c.minW ?? (vp.mobile ? vp.width : 1100)), minH = Math.min(vp.height, c.minH ?? (vp.mobile ? 300 : 460));
        let w = Math.max(minW, Math.min(vp.width, box.w + 2 * padX)), h = Math.max(minH, Math.min(vp.height, box.h + 2 * padY));
        if (!inWindow) { box = { x: 0, y: 0, w: vp.width, h: vp.height }; w = vp.width; h = vp.height; }
        let x = Math.round(Math.max(0, Math.min(vp.width - w, box.x + box.w / 2 - w / 2)));
        let y = Math.round(Math.max(0, Math.min(vp.height - h, box.y + box.h / 2 - h / 2)));
        w = Math.round(w); h = Math.round(h);
        // a second thing to mark (the photograph a rail line names)
        const also = c.markAlso ? await findIn(tab, c.markAlso) : null;
        const crop = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 86, clip: { x: sx + x, y: sy + y, width: w, height: h, scale: 1 } });
        const full = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 78, clip: { x: sx, y: sy, width: vp.width, height: vp.height, scale: 1 / vp.dpr } });
        if (!crop.data || !full.data) throw new Error('no screenshot');
        writeFileSync(join(CROPS, `${l.id}.jpg`), Buffer.from(crop.data, 'base64'));
        writeFileSync(join(CROPS, `${l.id}.full.jpg`), Buffer.from(full.data, 'base64'));
        Object.assign(rec, {
          crop: { x, y, w, h, dpr: vp.dpr },
          // where the line sits in the crop and in the window, CSS px
          mark: f.found && inWindow ? { x: Math.round(f.rect.x - x), y: Math.round(f.rect.y - y), w: Math.round(f.rect.w), h: Math.round(f.rect.h) } : null,
          markFull: f.found && inWindow ? { x: Math.round(f.rect.x), y: Math.round(f.rect.y), w: Math.round(f.rect.w), h: Math.round(f.rect.h) } : null,
          markAlsoFull: also?.found ? { x: Math.round(also.rect.x), y: Math.round(also.rect.y), w: Math.round(also.rect.w), h: Math.round(also.rect.h) } : null,
          markAlso: also?.found ? { x: Math.round(also.rect.x - x), y: Math.round(also.rect.y - y), w: Math.round(also.rect.w), h: Math.round(also.rect.h) } : null,
          window: { w: vp.width, h: vp.height }, scrollY: Math.round(sy),
          shownText: f.found ? f.text : null, via: f.found ? f.via : null,
        });
        await evalIn(tab, '(window.__wordingOpened || []).splice(0).forEach((d) => { d.open = false; }), 0');
        if (hovered) await tab.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(vp.width / 2), y: vp.height - 2 });
      } catch (e) {
        rec.problems.push('capture failed: ' + e.message);
      }
      index.crops[l.id] = rec;
      n++;
      console.log(`${String(n).padStart(3)} ${l.page.padEnd(12)} ${l.id.padEnd(34)} ${rec.problems.length ? 'PROBLEM: ' + rec.problems.join('; ') : 'ok'}`);
      writeFileSync(indexPath, JSON.stringify(index, null, 1) + '\n');
    }
    tab.close();
    await chrome.browser.send('Target.closeTarget', { targetId });
  }
} finally {
  index.base = BASE;
  index.updated = new Date().toISOString();
  writeFileSync(indexPath, JSON.stringify(index, null, 1) + '\n');
  await chrome.close();
}
console.log(`done: ${n} lines in ${Math.round((Date.now() - t0) / 1000)} s`);
