// Which windows the Wyoming room's films hold (wyfilm coverage, October 28, 2026): for every window of a grid, the
// arrival's film and the ending's film it plays (or the live move / the live tilt), and the scale its part is drawn at.
//
//   node tools/page-checks/wyfilm-cover.mjs sweep <feet.jsonl> [--base http://127.0.0.1:4897] [--jobs 3] [--only 2056x1329@2,...] [--we] [--confirm]
//   node tools/page-checks/wyfilm-cover.mjs cover <feet.jsonl> [--json <out.json>] [--codec mac|avc] [--film <data.json>] [--end <data.json>]
//
// cover: the players' own choosers (site/src/pages/lab/_wyoming-room-film.ts chooseFilm and chooseEndFilm, bundled
// here with esbuild, with the film data in the tree or --film / --end), run in Node with canPlayType answered as
// Chrome and Safari on a Mac answer it (--codec mac: HEVC at every level and H.264; measured headless) or as a browser
// without HEVC (--codec avc). The arrival's window is the player's own guess of the room's layout (windowGuess, what
// the door prefetches; the sweep's v0 checks it against the room's). The ending needs the window's foot path, which
// the room works out from its page (the page's height, the strips' third of a window, the ground under its last
// window), so it is the room's own, measured by `sweep`; a window the sweep has not reached has no ending answer.
// For each pick:
//   k: what the chooser itself scores (the arrival: window device px per film px at the last frame; the ending: the
//      most over the tilt's frames), the file it picks;
//   kMax (arrival): the most over every frame of the move (the start, his photograph's field, is where a film whose
//      reference window is smaller than the window draws above 1:1);
//   kD (ending): k against the ending's design, k / dpr: the endings are encoded at half the recorded pixels (the live
//      tilt's own), so a 2x window draws a 2x film at 2 by design (kD 1) and a 1x window at 1; kRec, against the recorded px.
// Prints the counts, the windows on live and why (each film's first frame out of its frame), the windows over 1.1x,
// and a matrix of the grid.
// sweep: the room itself at each window (headless, the window's own dpr; a phone's page as a phone): its v0, the
// page's height, the strips' height and the edge strip, its foot path, and its own arrival pick (__wyFilm), one JSON
// line a window, appended (a window already in the file is skipped, so a sweep can be resumed). --confirm: also the
// ending's pick in the room (a wheel down, the move played, the page taken near its foot: __wyEndFilm), to check cover against.
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const [mode, feetFile] = argv;
if (!mode || !feetFile) { console.error('usage: wyfilm-cover.mjs sweep|cover <feet.jsonl> (see the head)'); process.exit(2); }

/** The grid (wyoming-film-2026-10-28.md, "windows with no film"): 21 widths x 26 heights at 2x, 1280 to 2560 wide,
 *  700 to 1440 high (his window 2000 x 1200, his display's full width 2056, its full height 1329 and 1204 with the
 *  Dock), then the wide and big screens, the dpr-1 desktops, and the phone class the films have. */
const GRID_W = [1280, 1366, 1440, 1512, 1536, 1600, 1680, 1728, 1792, 1800, 1856, 1920, 1960, 2000, 2024, 2056, 2100, 2240, 2304, 2400, 2560];
const GRID_H = [700, 768, 800, 836, 860, 900, 950, 982, 1000, 1050, 1080, 1100, 1117, 1135, 1150, 1180, 1200, 1204, 1230, 1250, 1270, 1300, 1329, 1350, 1400, 1440];
const EXTRA = [
  // ultrawide (1x)
  [2560, 1080, 1, 'ultrawide'], [3440, 1440, 1, 'ultrawide'], [3840, 1600, 1, 'ultrawide'], [5120, 1440, 1, 'ultrawide'], [3840, 1080, 1, 'ultrawide'],
  // 4K and 5K, 6K
  [3840, 2160, 1, '4K at 1x'], [2560, 1440, 2, '5K at 2x'], [3008, 1692, 2, '6K at 2x'], [2056, 1329, 2, 'his display'], [2056, 1204, 2, 'his display, the Dock'],
  [1920, 1080, 1, '1080p'], [1920, 985, 1, 'his Dell, in Chrome'], [1920, 1080, 2, '4K at 2x'],
];
const PHONES = [[400, 860, 2, 'phone'], [375, 667, 2, 'phone'], [390, 844, 2, 'phone'], [430, 932, 2, 'phone'], [360, 780, 2, 'phone']];
const keyOf = (W, H, dpr) => `${W}x${H}@${dpr}`;
function windows() {
  const out = new Map();
  for (const W of GRID_W) for (const H of GRID_H) out.set(keyOf(W, H, 2), { W, H, dpr: 2, grid: true });
  for (const [W, H, dpr, what] of [...EXTRA, ...PHONES]) { const k = keyOf(W, H, dpr); out.set(k, { ...(out.get(k) ?? { W, H, dpr }), what }); }
  // (the named windows first: a sweep cut short has them)
  return [...out.entries()].map(([key, w]) => ({ key, ...w })).sort((a, b) => (b.what ? 1 : 0) - (a.what ? 1 : 0));
}
/** the sweep's lines (cover: several files, comma-separated, a later line for a window over an earlier one) */
const readFeet = (files = feetFile) => files.split(',').flatMap((f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []));

if (mode === 'sweep') {
  const { launch, sleep } = await import('./cdp.mjs');
  const base = opt('base', 'http://127.0.0.1:4897').replace(/\/$/, '');
  const jobs = Number(opt('jobs', 3));
  const done = new Set(readFeet().filter((r) => !r.error).map((r) => r.key));
  const only = opt('only', '') ? new Set(opt('only', '').split(',')) : null;
  const todo = windows().filter((w) => !done.has(w.key) && (!only || only.has(w.key)));
  console.log(`sweep: ${todo.length} windows to go (${done.size} in ${feetFile})`);
  let next = 0;
  // --we: the page's ask only (measured as the page measures it, the moment the page has laid itself out for the room:
  // window.__wyRoom), not the room's foot; a quick pass to check the player's guess (windowGuess) against
  const WE = argv.includes('--we'), CONFIRM = argv.includes('--confirm');
  const WE_EXPR = `(() => { const sc = document.querySelector('.scroll'), cat = sc?.querySelector('[data-slot="caterpillar"]'); return sc && cat && matchMedia('(min-width: 960px)').matches ? { x: sc.getBoundingClientRect().right - 24, y: cat.getBoundingClientRect().top + scrollY - 24 } : null; })()`;
  const one = async (page, w) => {
    const t0 = Date.now();
    await page.send('Page.navigate', { url: 'about:blank' });
    await sleep(200);
    await page.send('Emulation.setDeviceMetricsOverride', { width: w.W, height: w.H, deviceScaleFactor: w.dpr, mobile: w.W < 720 });
    if (WE) {
      await page.send('Page.navigate', { url: `${base}/photography/wyoming/?wyfilm=0` });
      for (let t = Date.now(); Date.now() - t < 60000;) { if (await page.ev(`!!window.__wyRoom`)) break; await sleep(50); }
      const we = await page.ev(`JSON.stringify(${WE_EXPR})`);
      return { key: w.key, W: w.W, H: w.H, dpr: w.dpr, we: typeof we === 'string' ? JSON.parse(we) : null, secs: +((Date.now() - t0) / 1000).toFixed(1) };
    }
    await page.send('Page.navigate', { url: `${base}/photography/wyoming/?tier=0` });
    for (let t = Date.now(); Date.now() - t < 150000;) { const s = await page.ev(`window.__room?.state ?? null`); if (s === 'cover' || s === 'end') break; await sleep(150); }
    const r = await page.ev(`JSON.stringify((() => { const R = window.__room; if (!R) return { error: 'no room' }; const i = R.info(), f = R.film.foot(), why = window.__wyFilmWhy;
      return { state: R.state, v0: i.v0, pinned: i.pinned, total: R.total, SH: i.SH, edgeK: R.edgeK, inner: [innerWidth, innerHeight, devicePixelRatio],
        foot: { A0: f.A0, A1: f.A1, d0: f.d0, m0: f.m0, vc: f.vc }, arrival: window.__wyFilm ? (({ film, file, k, v0, v0own }) => ({ film, file, k, v0, v0own }))(window.__wyFilm.info()) : null,
        own: why?.path?.v0 ?? null,
        // the page's ask as the page measured it (photography/wyoming/_page.ts: the column's right less 24, 24 px above the caterpillar's slot)
        we: ${WE_EXPR} };
    })())`);
    const res = typeof r === 'string' ? JSON.parse(r) : { error: r?.__error ?? 'no answer' };
    // --confirm: the ending's pick in the room too (a wheel down: the move, then the page taken to five windows above
    // the ground's foot, where the ending asks for its film: __wyEndFilm, or __wyEndFilmWhy with none)
    if (CONFIRM && !res.error) {
      // a real first scroll (the move, the film where there is one), not ?tilt=0: that drops the arrival film and with it the
      // film's v0, which the room then works out itself (7 cm off at 1280 x 700), so its foot moves
      if (res.state === 'cover') await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: w.W / 2, y: w.H / 2, deltaX: 0, deltaY: 120 });
      for (let t = Date.now(); Date.now() - t < 30000;) { if ((await page.ev(`window.__room?.state ?? null`)) === 'end') break; await sleep(150); }
      await sleep(1500);
      await page.ev(`(() => { const foot = Math.round(window.__room?.ending?.footTop?.() ?? (document.documentElement.scrollHeight - innerHeight)); window.scrollTo(0, foot - 5 * innerHeight); return foot; })()`);
      let e = null;
      // (November 6) the answer once the room has it (__wyEndFilmDone: the film fetched and decoded, or none): reading
      // __wyEndFilmWhy alone (set at the pick, before the fetch) called a film still on its way "live", so the room's
      // pick looked unstable between runs (his laptop: big, or live, at the same foot)
      for (let t = Date.now(); Date.now() - t < 120000 && !e; await sleep(200)) e = await page.ev(`!window.__wyEndFilmDone ? null : window.__wyEndFilm ? JSON.stringify((({ film, file, k }) => ({ film, file, k }))(window.__wyEndFilm.info())) : JSON.stringify({ film: null, why: (window.__wyEndFilmWhy ?? []).filter((x) => x.out >= 0).length, error: window.__wyEndFilmError ?? undefined })`);
      res.ending = typeof e === 'string' ? JSON.parse(e) : { error: 'no ending answer in 120 s' };
    }
    return { key: w.key, W: w.W, H: w.H, dpr: w.dpr, ...res, secs: +((Date.now() - t0) / 1000).toFixed(1) };
  };
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, async () => {
    let b = await launch({ width: 1280, height: 800, dpr: 2, prefix: 'wyfilm-cover-' });
    await b.page.send('Runtime.enable'); await b.page.send('Page.enable');
    let since = 0;
    while (next < todo.length) {
      const w = todo[next++];
      // a fresh Chrome every 40 windows (its GPU process's memory)
      if (since++ >= 40) { await b.close(); b = await launch({ width: 1280, height: 800, dpr: 2, prefix: 'wyfilm-cover-' }); await b.page.send('Runtime.enable'); await b.page.send('Page.enable'); since = 1; }
      let rec;
      try { rec = await one(b.page, w); } catch (e) { rec = { key: w.key, W: w.W, H: w.H, dpr: w.dpr, error: String(e).slice(0, 200) }; }
      appendFileSync(feetFile, `${JSON.stringify(rec)}\n`);
      console.log(`${w.key}\t${rec.error ?? (WE ? `we ${JSON.stringify(rec.we)} ${rec.secs} s` : `${rec.state} v0 ${rec.v0?.toFixed(3)} vc ${rec.foot?.vc?.toFixed(3)} arrival ${rec.arrival?.film ?? 'live'}${rec.ending ? ` ending ${rec.ending.film ?? rec.ending.error ?? 'live'}` : ''} ${rec.secs} s`)}`);
    }
    await b.close();
  }));
}

if (mode === 'cover') {
  const codec = opt('codec', 'mac');
  // the players' own module, bundled for Node with the film data given (default: the tree's)
  const esbuild = createRequire(join(ROOT, 'site', 'package.json'))('esbuild');
  const tmp = mkdtempSync(join(tmpdir(), 'wyfilm-cover-'));
  const filmData = opt('film', join(ROOT, 'site', 'src', 'pages', 'lab', '_wyoming-film.json'));
  const endData = JSON.parse(readFileSync(opt('end', join(ROOT, 'site', 'src', 'pages', 'lab', '_wyoming-end-film.json')), 'utf8'));
  const out = join(tmp, 'film.mjs');
  await esbuild.build({
    entryPoints: [join(ROOT, 'site', 'src', 'pages', 'lab', '_wyoming-room-film.ts')], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    // (November 6) lib/media.ts reads import.meta.env and the build's __MEDIA_LOCAL__: a review build's answer (the
    // files over Pages' limit served from the site) unless --published (then only with PUBLIC_MEDIA_BASE set)
    define: { 'import.meta.env': JSON.stringify({ BASE_URL: '/', PUBLIC_MEDIA_BASE: process.env.PUBLIC_MEDIA_BASE ?? '' }), __MEDIA_LOCAL__: argv.includes('--published') ? 'false' : 'true' },
    tsconfigRaw: '{}', plugins: [{ name: 'data', setup: (b) => b.onResolve({ filter: /_wyoming-film\.json$/ }, () => ({ path: filmData })) }],
  });
  globalThis.document = { createElement: () => ({ canPlayType: (m) => (codec === 'avc' && /hvc1/.test(m) ? '' : 'probably') }) };
  const P = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const films = JSON.parse(readFileSync(filmData, 'utf8')).films;
  // (the sweeps' lines merged by window: a --we pass's ask beside a full pass's foot)
  const feet = new Map();
  for (const r of readFeet().filter((x) => !x.error)) feet.set(r.key, { ...(feet.get(r.key) ?? {}), ...r });
  const q = new URLSearchParams('');
  const rows = [];
  for (const w of windows()) {
    // the room's own window where the sweep measured the page's ask, else the player's guess (what the door asks for)
    const ft = feet.get(w.key), guess = P.windowGuess(w.W, w.H, w.dpr);
    const fw = ft?.we ? { W: w.W, H: w.H, dpr: w.dpr, waterEnd: ft.we } : guess;
    const a = P.chooseFilm(fw, q);
    const row = { key: w.key, W: w.W, H: w.H, dpr: w.dpr, grid: !!w.grid, what: w.what ?? null };
    if (a) {
      const Fw = a.f.frame.W * a.f.dpr, sc = a.file.w / Fw;
      const ks = a.crops.map((c) => (w.W * w.dpr) / (c[2] * sc));
      row.arrival = { film: a.f.name, file: a.file.file, codec: a.file.codec, k: +a.k.toFixed(3), kMax: +Math.max(...ks).toFixed(3), kStart: +ks[0].toFixed(3) };
    } else row.arrival = null;
    row.arrivalWhy = a ? null : (() => { const why = []; for (const f of Object.values(films)) { const c = P.cropOf(f, fw); const Fw = f.frame.W * f.dpr, Fh = f.frame.H * f.dpr; let o = 0, j0 = -1; c.forEach(([x, y, cw, ch], j) => { const e = Math.max(-x, -y, x + cw - Fw, y + ch - Fh); if (e > 1.5 && j0 < 0) j0 = j; o = Math.max(o, e); }); why.push([f.name, j0, Math.round(o)]); } return why.sort((p, r) => p[2] - r[2]).slice(0, 2); })();
    // the door's guess against the page's own ask (px), where a sweep measured it
    if (ft?.we && guess.waterEnd) row.guessPx = [+(guess.waterEnd.x - ft.we.x).toFixed(2), +(guess.waterEnd.y - ft.we.y).toFixed(2)];
    if (ft?.we || ft?.foot) row.guessFilm = (P.chooseFilm(guess, q)?.f.name ?? null) !== (a?.f.name ?? null) ? (P.chooseFilm(guess, q)?.f.name ?? 'live') : undefined;
    if (ft?.foot) {
      row.guessOff = +(P.pathOf(guess).v0 - (ft.own ?? ft.v0)).toFixed(4);
      row.roomArrival = ft.arrival?.film ?? null;
      if (ft.ending) row.roomEnding = ft.ending.film ?? (ft.ending.error ? `? ${ft.ending.error}` : null);
      const { pick, why } = P.chooseEndFilm({ W: w.W, H: w.H, dpr: w.dpr }, ft.foot, q, endData.films);
      if (pick) {
        const Fw = pick.f.frame.W * pick.f.dpr;
        const need = Math.max(...pick.crops.map((c) => (w.W * w.dpr) / c[2]));
        row.ending = { film: pick.f.name, file: pick.file.file, codec: pick.file.codec, k: +pick.k.toFixed(3), kRec: +need.toFixed(3), kD: +(pick.k / Math.max(1, w.dpr)).toFixed(3), half: +(pick.file.w / Fw).toFixed(3) };
      } else row.ending = null;
      row.endingWhy = pick ? null : why.map((x) => [x.film, x.out]).filter((x) => x[1] >= 0).slice(0, 3);
    } else row.ending = undefined;
    rows.push(row);
  }
  // ---- the summary
  const grid = rows.filter((r) => r.grid), measured = rows.filter((r) => r.ending !== undefined);
  const soft = (r) => r.arrival && r.arrival.kMax > 1.1;
  const line = (rs, label) => {
    const m = rs.filter((r) => r.ending !== undefined);
    return `${label}: ${rs.length} windows; arrival film ${rs.filter((r) => r.arrival).length} (live ${rs.filter((r) => !r.arrival).length}; over 1.1x ${rs.filter(soft).length}); ending film ${m.filter((r) => r.ending).length} of ${m.length} swept (live ${m.filter((r) => !r.ending).length}; over 1.1x of the design ${m.filter((r) => r.ending && r.ending.kD > 1.1).length})`;
  };
  console.log(`codec: ${codec}; films: ${Object.keys(films).join(', ')}; endings: ${Object.keys(endData.films).join(', ')}`);
  console.log(line(grid, 'grid (2x)'));
  console.log(line(rows.filter((r) => !r.grid || r.what), 'named windows'));
  console.log(line(rows, 'all'));
  const fmt = (r) => `${r.key}${r.what ? ` (${r.what})` : ''}`;
  console.log('\nnamed windows:');
  for (const r of rows.filter((x) => x.what)) console.log(`  ${fmt(r).padEnd(36)} arrival ${r.arrival ? `${r.arrival.film} ${r.arrival.file} k ${r.arrival.k} max ${r.arrival.kMax}` : `LIVE ${JSON.stringify(r.arrivalWhy)}`}   ending ${r.ending === undefined ? '(not swept)' : r.ending ? `${r.ending.film} ${r.ending.file} k ${r.ending.k} (design ${r.ending.kD})` : `LIVE ${JSON.stringify(r.endingWhy)}`}`);
  const live = rows.filter((r) => !r.arrival), liveEnd = measured.filter((r) => !r.ending);
  console.log(`\narrival on live (${live.length}): ${live.map((r) => r.key).join(' ')}`);
  console.log(`ending on live (${liveEnd.length}): ${liveEnd.map((r) => r.key).join(' ')}`);
  const over = rows.filter(soft);
  console.log(`arrival over 1.1x (${over.length}): ${over.map((r) => `${r.key} ${r.arrival.film} ${r.arrival.kMax}`).join(', ')}`);
  const overE = measured.filter((r) => r.ending && r.ending.kD > 1.1);
  console.log(`ending over 1.1x of its design (k / dpr) (${overE.length}): ${overE.map((r) => `${r.key} ${r.ending.film} ${r.ending.kD}`).join(", ")}`);
  const off = rows.filter((r) => r.guessPx && Math.hypot(...r.guessPx) > 0.5);
  console.log(`the door's guess of the page's ask off by over 0.5 px (${off.length} of ${rows.filter((r) => r.guessPx).length} measured): ${off.slice(0, 40).map((r) => `${r.key} ${r.guessPx.join(',')}`).join('; ')}`);
  const offF = rows.filter((r) => r.guessFilm !== undefined);
  console.log(`the door would warm another arrival film (${offF.length}): ${offF.map((r) => `${r.key} door ${r.guessFilm} room ${r.arrival?.film ?? 'live'}`).join(', ')}`);
  const disagree = measured.filter((r) => (r.roomArrival ?? null) !== null && r.roomArrival !== r.arrival?.film);
  console.log(`the room's own arrival pick differs (films as swept: only meaningful for the data the sweep ran with) (${disagree.length}): ${disagree.slice(0, 20).map((r) => `${r.key} room ${r.roomArrival} here ${r.arrival?.film ?? 'live'}`).join(', ')}`);
  const confirmed = rows.filter((r) => r.roomEnding !== undefined), endDiff = confirmed.filter((r) => (r.roomEnding ?? null) !== (r.ending?.film ?? null));
  if (confirmed.length) console.log(`the room confirmed the ending at ${confirmed.length} windows (--confirm); its pick differs at ${endDiff.length}: ${endDiff.map((r) => `${r.key} room ${r.roomEnding ?? "live"} here ${r.ending?.film ?? "live"}`).join(", ")}`);
  // the matrix: rows by width, columns by height; arrival/ending initials, '-' live, '?' not swept
  const ab = (r, k) => (r[k] === undefined ? '?' : r[k] ? r[k].film.slice(0, 2) : '--');
  console.log(`\n      ${GRID_H.map((h) => String(h).padStart(6)).join('')}`);
  for (const W of GRID_W) console.log(`${String(W).padStart(5)} ${GRID_H.map((H) => { const r = rows.find((x) => x.key === keyOf(W, H, 2)); return `${ab(r, 'arrival')}/${ab(r, 'ending')}`.padStart(6); }).join('')}`);
  if (opt('json', '')) writeFileSync(opt('json', ''), JSON.stringify({ codec, made: new Date().toISOString(), rows }, null, 1));
}
