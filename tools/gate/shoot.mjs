// node tools/gate/shoot.mjs JOB.json OUT : draws one place in the site's own page, from the spot, hour and weather of its photo (BASE= the running site).
// JOB = {id, at: [lat, lon], when: '2024-05-01T10:20' (local clock), views: [{name, x, z, up, yaw, pitch, roll, vfov, w, h, plant?, undo?}]}; plant and undo are run in the page before and after a view
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('playwright');
const job = JSON.parse(readFileSync(process.argv[2])), out = process.argv[3], base = process.env.BASE ?? 'http://127.0.0.1:8080/'; mkdirSync(out, { recursive: true });
const gpu = process.env.GPU ? ['--use-angle=metal','--enable-gpu'] : ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];
const b = await chromium.launch({ args: gpu }), v0 = job.views[0], p = await b.newPage({ viewport: { width: 900, height: 160 } });
const t0 = Date.now(), log = (...a) => console.log(((Date.now()-t0)/1000).toFixed(1), ...a), kits = new Set(), marks = {};
p.on('request', r => { const m=/\/data\/kits\/([^/]+)\.json/.exec(r.url()); if (m) kits.add(m[1]); });
const errs = {}; p.on('pageerror', e => { const k = (e.stack||e.message).slice(0,200); errs[k] = (errs[k]??0)+1; if (errs[k]===1) log('PAGEERR', k); });
p.on('console', m => { if (m.type()==='error' && !/Failed to load|GPU stall/.test(m.text())) log('ERR', m.text().slice(0,260)); });
await p.goto(`${base}?at=${job.at}&name=${encodeURIComponent('Place')}${job.when ? `&when=${job.when}` : ''}&dry`); // (dry: the weather record is coarse, and drew rain on photos of a dry street)
const end = Date.now() + (+(process.env.MAX ?? 900))*1000; let ok = false;
while (Date.now() < end) { if (await p.evaluate(() => document.body.dataset.at).catch(()=>0) === 'there') { ok = true; break; } await p.waitForTimeout(500); }
marks.there = (Date.now()-t0)/1000; log(ok ? 'there' : 'NOT THERE');
if (!ok) { await p.screenshot({ path: `${out}/${job.id}-failed.jpg`, type:'jpeg', timeout: 200000 }).catch(()=>{}); await b.close(); process.exit(2); }
const furnished = await p.evaluate((ms) => Promise.race([window.photocopySite.app.all().then(()=>'all'), new Promise(r => setTimeout(()=>r('late'), ms))]), 900000).catch(e => 'ERR '+e.message.slice(0,200));
marks.all = (Date.now()-t0)/1000; log('furnished', furnished);
await p.evaluate(() => { const s=document.createElement('style'); s.textContent='body *{visibility:hidden!important} iframe{visibility:visible!important}'; document.head.append(s);
  const w=[...document.querySelectorAll('iframe')].map(q=>q.contentWindow).find(q=>q.photocopy), t=w.document.createElement('style'); t.textContent='body *{visibility:hidden!important} canvas#view{visibility:visible!important}'; w.document.head.append(t);
  const a=window.photocopySite.app; a.q.set('still','1'); if(a.temporal) a.temporal.settle=14; a.resize(); }).catch(e=>log('still', e.message.slice(0,200)));
for (const v of job.views) {
  if (v.plant) log('plant', v.name, await p.evaluate(v.plant).catch(e => 'ERR '+e.message.slice(0,200)));
  await p.setViewportSize({ width: v.w, height: v.h });
  const r = await p.evaluate(async (v) => { const a = window.photocopySite.app, g = a.street?.footing ? a.street.footing(v.x, v.z, a.terrain.height(v.x, v.z)) : a.terrain.height(v.x, v.z); a.resize?.(); a.show.rig.set({ position: [v.x, g + v.up, v.z], yaw: v.yaw, pitch: v.pitch, roll: v.roll, vfov: v.vfov }, 'fly'); await new Promise(r => requestAnimationFrame(r)); await a.steady(); await new Promise(r=>setTimeout(r,500)); await a.steady(); const c=a.camera.position; return { ground: g, solid: a.street?.plan?.solid?.(v.x, v.z), cam:[c.x,c.y,c.z], fov:a.camera.fov }; }, v).catch(e => ({ err: e.message.slice(0,300) }));
  await p.screenshot({ path: `${out}/${job.id}-${v.name}.jpg`, type:'jpeg', quality: 90, timeout: 300000 }); log('shot', v.name, JSON.stringify(r)); marks[v.name] = { t: (Date.now()-t0)/1000, ...r }; if (v.undo) await p.evaluate(v.undo).catch(e => log('undo ERR', e.message.slice(0,200)));
}
writeFileSync(`${out}/${job.id}.json`, JSON.stringify({ id: job.id, furnished, marks, kits: [...kits] })); log('kits', [...kits].join(' ')); await b.close();
