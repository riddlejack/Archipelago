// A PHOTO THE WHOLE WAY, without a hand on the page: its pixels and what an AI said of them go in, the camera it found and pictures come out.
//
//   node tools/photo.mjs question                       prints the question for the AI (reveal/guesses.ts; --tools https://…/spot/ says where it finds the map); give it the photo's pixels and nothing else
//   node tools/photo.mjs PHOTO --answer ANSWER.txt --out DIR [--base http://127.0.0.1:8080/] [--real] [--patient] [--no-copy] [--with begun=off]
//   (without --answer only the world's famous sights are found: reveal/sights.ts)
//   node tools/photo.mjs LIST.json --out DIR …          many: [{ "key", "file", "answer" }], one Chrome after the other
//
// The page has to be served already: npm run build && node tools/serve.mjs --data DATA. What the file says of its camera, its day and its place is taken out first (the
// picture is drawn anew), so that only the pixels can tell; --keep leaves it in. --real opens a window on the computer's own graphics card (a Mac); without it all is
// drawn in software, which takes minutes and says nothing of speed (--patient belongs to it).
// DIR/KEY.json: what the page says (found, may be, nothing fits well), what told the spot and how sure, the camera (lat, lon, eye in meters over the ground, yaw, pitch, roll, vfov), and the seconds from the photo to each step.
// DIR/KEY-*.jpg: the map with the guess, the photo beside the paper, the copy alone from the photo's camera at the photo's own size, and the photo at that size.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

const args = process.argv.slice(2), flag = (k) => args.includes(`--${k}`), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
if (args[0] === 'question') {
  console.log((await import('../src/reveal/guesses.ts')).question(opt('tools'))); // (Node 22.18 or newer reads it as it is)
  process.exit(0);
}
const out = opt('out', 'photo-out'), base = opt('base', 'http://127.0.0.1:8080/'), long = flag('patient') ? 1200000 : 90000;
mkdirSync(out, { recursive: true });
const list = args[0].endsWith('.json') ? JSON.parse(readFileSync(args[0], 'utf8')).map((t) => ({ ...t, file: resolve(dirname(args[0]), t.file) })) : [{ key: basename(args[0]).replace(/\.[^.]+$/, ''), file: args[0], answer: opt('answer') && readFileSync(opt('answer'), 'utf8') }];
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }
const { chromium } = pw;

for (const t of list) {
  const browser = await chromium.launch(flag('real') ? { headless: false, channel: 'chrome' } : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: flag('real') ? 2 : 1 })).newPage(), r = { key: t.key, seconds: {}, told: null, camera: null, errors: [] };
  let t0 = 0;
  const since = () => +((Date.now() - t0) / 1000).toFixed(1), mark = (k) => { r.seconds[k] ??= since(); };
  page.on('pageerror', (e) => r.errors.push(String(e.message).slice(0, 300)));
  page.on('console', (m) => { const s = m.text(), g = /^camera: (yes|maybe|no) (\S+) (\S+) (\{.*?\})(?: agree (\S+))?(?: loose (\S+))?/.exec(s); if (g) { (r.finder ??= []).push({ sure: g[1], match: +g[2], shape: +g[3], agree: +g[5], loose: +g[6] }); mark('camera'); } else if (s.startsWith('course: ')) r.course = JSON.parse(s.slice(8)); else if (/^(street|hills|tried|sight|roofs from the photo): /.test(s)) (r.hints ??= []).push(s.slice(0, 400)); });
  const shot = (n) => page.screenshot({ path: `${out}/${t.key}-${n}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }).catch(() => 0), until = (f, ms) => page.waitForFunction(f, null, { timeout: ms, polling: 100 }).then(() => true, () => false);
  try {
    await page.goto(`${base}?photo${flag('patient') ? '&patient' : ''}${opt('with') ? `&${opt('with')}` : ''}`);
    await page.waitForTimeout(2500);
    // the bare picture: drawn anew in a page, so that nothing of the file but its pixels is left
    const data = readFileSync(t.file).toString('base64'), kind = /png$/i.test(t.file) ? 'image/png' : /webp$/i.test(t.file) ? 'image/webp' : /avif$/i.test(t.file) ? 'image/avif' : 'image/jpeg';
    const bare = flag('keep') ? data : await page.evaluate(async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()), c = new OffscreenCanvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); const f = new FileReader(); f.readAsDataURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 })); await new Promise((d) => { f.onload = d; }); return f.result.split(',')[1]; }, `data:${kind};base64,${data}`);
    await page.setInputFiles('input[type=file]', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(bare, 'base64') });
    t0 = Date.now();
    if (!flag('keep')) {
      if (t.answer) { await page.click('text=Ask my AI'); await page.fill('.lying textarea', t.answer); }
      if (!(await until(() => document.querySelector('.reveal')?.dataset.do === 'spot', t.answer ? 30000 : long))) { r.told = (await page.textContent('.lying').catch(() => '')) || 'nothing'; throw new Error('no place in the answer, or it would rather not guess'); }
      // (it goes on by itself where it is sure; else what it would show first is taken after it has looked)
      await until(() => { const r = window.photocopyReveal?.now; return !r || r.doing !== 'spot' || (!r.looking && !r.trial); }, long);
      mark('spot'); await shot('1-map');
      await until(() => document.querySelector('.reveal')?.dataset.do !== 'spot', 5000);
      if (await page.evaluate(() => document.querySelector('.reveal')?.dataset.do === 'spot')) { r.pressed = true; await page.evaluate(() => { const r = window.photocopyReveal.now; if (r.hint && r.guess < 0) r.show(0); }); await page.waitForTimeout(2000); await page.click('.reveal .main'); }
    }
    r.told = await page.evaluate(() => { const r = window.photocopyReveal.now, h = r.hint; return h && { by: h.by, sure: h.sure, spots: h.spots.map(({ lat, lon, error, name }) => ({ lat, lon, error, name })) }; });
    if (await until(() => /^(line|slide)$/.test(document.querySelector('.reveal')?.dataset.do ?? ''), 120000)) mark('paper'); else throw new Error('no paper');
    await until(() => { const r = window.photocopyReveal.now; return r.seeking === 'done' && (r.doing === 'slide' || r.maybe > 0 || r.missed || r.touched || (r.unsure && r.doing === 'line')); }, long * 2);
    mark('lined'); r.says = await page.evaluate(() => { const r = window.photocopyReveal.now; return r.lined ? 'found' : r.unsure ? 'nothing fits well' : 'may be'; });
    r.camera = await page.evaluate(() => window.photocopyReveal.told());
    await page.waitForTimeout(600); await shot('2-paper');
    if (!flag('no-copy')) {
      if (await until(() => document.body.dataset.reveal === 'copy', long * 4)) { mark('copy'); await page.waitForTimeout(flag('real') ? 2500 : 15000); }
      else r.errors.push('no copy');
      // (what hour it is there, by its own clocks, and how light)
      r.light = await page.evaluate(() => { const a = window.photocopySite?.app; return a?.show && { hour: +a.show.localHour().toFixed(1), day: +a.sky.day.value.toFixed(2), lamps: +a.sky.lamplit.value.toFixed(2), night: +a.sky.night.value.toFixed(2) }; }).catch(() => null);
      for (const [n, look] of [['3-photo', { split: 1, photo: 1, over: 0, paper: 1, lamp: 0 }], ['4-copy', { split: 0, photo: 0, over: 0, paper: r.seconds.copy ? 0 : 1, lamp: 0 }]]) {
        const box = await page.evaluate((l) => window.photocopyReveal.bare(l), look); await page.waitForTimeout(flag('real') ? 300 : 3000);
        await page.screenshot({ path: `${out}/${t.key}-${n}.png`, clip: box, timeout: 120000 }).catch(() => 0);
      }
    }
  } catch (e) { r.errors.push(String(e.message ?? e).slice(0, 300)); await shot('9-error'); }
  writeFileSync(`${out}/${t.key}.json`, JSON.stringify(r, null, 1));
  console.log(t.key, r.told?.by ?? '-', r.told?.sure ?? '-', r.says ?? '-', JSON.stringify(r.camera), JSON.stringify(r.seconds), JSON.stringify(r.course ?? null), r.errors.join(' / '));
  await browser.close();
}
