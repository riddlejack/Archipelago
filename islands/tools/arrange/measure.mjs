// The drawn pieces' sizes and pictures, for the arranging page: each room at his laptop's window (2000x1200), every piece
// (a slot of the room's parts: anything between the photographs) and every passage between two parts measured and shot
// (up to three frames down a long one), with the photographs inside it, each clip of a row, and each part's ground colour.
//   ~/.local/bin/render-guard --lock arrange -- node tools/arrange/measure.mjs <base> <state dir>/pieces [room path...]
// The build must be one made with ARRANGE_DIR, as coded or arranged.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHROME } from '../page-checks/chrome-path.mjs';

const [base, out, ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const W = 2000, H = 1200, COL = 340;
const paths = only.length ? only : ['arrakis', 'abisko', 'elevation', 'australia', 'holy-cities', 'wyoming'];
const file = join(out, 'pieces.json');
const all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9300 + Math.floor(Math.random() * 500), prof = mkdtempSync(join(tmpdir(), 'arr-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, `--window-size=${W},${H}`, '--use-angle=metal', '--enable-gpu', '--enable-unsafe-webgpu', '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 60 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch {} await sleep(200); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, (d) => res(d.result ?? d)); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) console.log('!', r.exceptionDetails.exception?.description?.slice(0, 300)); return r.result?.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
// each section's elements told apart: an item's own, or a piece (everything between two items)
const FIND = `(() => { const d = JSON.parse(document.querySelector('[data-arrange]').textContent); const out = []; const ids = (els) => [...new Set(els.flatMap((e) => [...e.querySelectorAll('img')].map((i) => ((i.currentSrc || i.src).match(/\\/photos\\/([a-z0-9-]+-\\d{8}-\\d{3})\\//) ?? [])[1]).filter(Boolean)))];
  for (const s of d.sections) { const g = document.getElementById(s.id)?.closest('section.visit')?.previousElementSibling; if (s.drawnIn || !g?.matches('[data-ground-gap]')) continue; const b = g.getBoundingClientRect(); out.push({ sec: s.id, gap: true, name: 'before-' + s.id, top: b.top + scrollY, h: Math.round(b.height), ids: ids([g]) }); }
  for (const s of d.sections) { const el = document.getElementById(s.id); if (!el?.matches('section')) continue;
    const kids = [...el.children].filter((k) => !['SCRIPT','STYLE','LINK'].includes(k.tagName) && !k.matches('.layer-slot, .visit__label:not(.visit__label--sub)') && !['absolute', 'fixed'].includes(getComputedStyle(k).position));
    const own = (k) => k.matches('.photo, .row, .row-wrap, .duo, .pair, .visit__label--sub');
    let i = 0;
    for (let n = 0; n < s.items.length; n++) { const it = s.items[n];
      if (it.kind !== 'slot') { while (i < kids.length && !own(kids[i])) i++; if (it.kind === 'row' && kids[i]) it.cells.forEach((c, k) => { const cell = kids[i].querySelectorAll('.row__cell')[k], name = c.slot ?? c.under?.slot; if (!cell || !name) return; const b = (c.slot ? cell : cell.querySelector('.row__under'))?.getBoundingClientRect(); if (b?.width > 8) out.push({ sec: s.id, clip: true, name, top: b.top + scrollY, left: b.left, w: Math.round(b.width), h: Math.round(b.height), ids: [] }); }); i++; continue; }
      const run = []; for (let m = n + 1; s.items[m]?.kind === 'slot'; m++) run.push(s.items[m].name);
      const says = (name, k) => name.split('-').some((t) => (k.className + ' ' + k.id).split(/[\\s_-]+/).includes(t)); // (a drawing with nothing in the flow, before one that has: the element is the other's)
      const others = kids[i] && !own(kids[i]) && !says(it.name, kids[i]) && run.some((r) => says(r, kids[i]));
      const got = []; while (!others && i < kids.length && !own(kids[i])) { got.push(kids[i]); i++; if (s.items[n + 1]?.kind === 'slot') break; }
      const bs = got.map((k) => k.getBoundingClientRect()); const top = Math.min(...bs.map((b) => b.top)) + scrollY, bot = Math.max(...bs.map((b) => b.bottom)) + scrollY;
      out.push({ sec: s.id, name: it.name, top, h: got.length ? Math.round(bot - top) : 0, ids: ids(got) }); }
  }
  return { id: d.id, pieces: out, secs: d.sections.map((s) => { const b = document.getElementById(s.id)?.getBoundingClientRect(); return { id: s.id, top: b ? b.top + scrollY : 0, h: !b ? 0 : s.drawnIn ? 600 : b.height }; }) }; })()`;
for (const path of paths) {
  await send('Page.navigate', { url: `${base}/photography/${path}/` }); await sleep(7000);
  const d = await ev(FIND);
  if (!d) { console.log(path, 'no data-arrange: build with ARRANGE_DIR'); continue; }
  const room = (all[d.id] = { pieces: {}, gaps: {}, clips: {}, ground: {} });
  for (const p of d.pieces.sort((a, b) => a.top - b.top)) {
    const rec = { h: p.h, ...(p.ids.length ? { ids: p.ids } : {}) };
    (p.clip ? room.clips : p.gap ? room.gaps : room.pieces)[p.gap ? p.sec : p.name] = rec;
    if (p.h < 40 || p.name === 'colophon') continue;
    const n = p.h <= 1.1 * H ? 1 : p.h <= 2.2 * H ? 2 : 3;
    rec.shots = [];
    for (let i = 0; i < n; i++) {
      const y = n === 1 ? p.top + p.h / 2 - H / 2 : p.top + ((p.h - H) * i) / (n - 1);
      // up to it by wheel, as a hand does: some rooms take a jump as a link into their middle
      for (let k = 0; k < 400; k++) { const now = await ev('scrollY'); const left = y - now; if (Math.abs(left) < 60) break; const before = now; await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: W * 0.6, y: H / 2, deltaX: 0, deltaY: Math.max(-700, Math.min(700, left)) }); await sleep(90); if (k > 90 && Math.abs((await ev('scrollY')) - before) < 1) break; }
      await sleep(2600);
      const box = p.clip ? { x: p.left, y: p.top, width: p.w, height: p.h, scale: Math.min(1, 600 / p.w) } : { x: COL, y: await ev('scrollY'), width: W - COL, height: H, scale: 0.4 };
      const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: box }); // (a clip is in the page's own pixels)
      const name = `${d.id}-${p.name}${i ? `-${i + 1}` : ''}.jpg`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-');
      writeFileSync(join(out, name), Buffer.from(s.data, 'base64'));
      rec.shots.push(name);
    }
    console.log(path, p.sec, p.name, p.h, rec.shots.length, rec.ids?.join(' ') ?? '');
  }
  // the ground beside the photographs, a 12 px patch at the column's left margin half way down each part
  for (const s of d.secs) {
    if (s.h < 200) continue;
    const y = Math.max(0, s.top + s.h / 2 - H / 2);
    await ev(`window.scrollTo({ top: ${y}, behavior: 'instant' })`); await sleep(1600);
    const c = await send('Page.captureScreenshot', { format: 'png', clip: { x: COL + 6, y: (await ev('scrollY')) + H / 2 - 6, width: 12, height: 12, scale: 1 } });
    const t = join(prof, 'c.png'); writeFileSync(t, Buffer.from(c.data, 'base64'));
    const px = execFileSync('ffmpeg', ['-v', 'error', '-i', t, '-vf', 'scale=1:1:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    room.ground[s.id] = '#' + px.subarray(0, 3).toString('hex');
  }
  console.log(path, JSON.stringify(room.ground));
  writeFileSync(file, JSON.stringify(all, null, 1));
}
ws.close(); chrome.kill(); await sleep(400); try { rmSync(prof, { recursive: true, force: true }); } catch {}
