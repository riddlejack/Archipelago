// Pictures of rock from the bench: node tools/rock.mjs OUT FOLDER 'name=kind,x,z,up,yaw,pitch,fov' ...   with vite running on PORT (PHOTOCOPY_FS=1). FOLDER holds rock.json and the files it names:
//   python3 -c "import json,pathlib,sys; from photocopy import library, stones; o=pathlib.Path(sys.argv[1]); o.mkdir(exist_ok=True); p,_=library.lend_surfaces('stone',[k['id'] for k in library.surfaces('stone')['kinds']],o); p['natures']={k: stones.nature(k) for k in stones.KINDS}; (o/'rock.json').write_text(json.dumps(p))" FOLDER
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const pw = createRequire(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/')('playwright');
const [out, folder, ...plan] = process.argv.slice(2), [w, h] = (process.env.SIZE ?? '800x500').split('x').map(Number);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 400, height: 300 } }); let n = 0;
page.on('console', (m) => { const t = m.text(); if (!/GPU stall|\[vite\]|ReadPixels/.test(t) && n++ < 8) console.log(m.type(), t.slice(0, 900)); });
page.on('pageerror', (e) => console.log('error', String(e.stack ?? e).slice(0, 600)));
await page.goto(`http://localhost:${process.env.PORT ?? 5199}/tools/rock.html?at=/@fs${folder}/${process.env.QUERY ? `&${process.env.QUERY}` : ''}`);
await page.waitForFunction(() => window.shot, null, { timeout: 60000, polling: 300 });
for (const p of plan) {
  const [name, rest] = p.split('='), [kind, ...at] = rest.split(','), t = Date.now(), u = await page.evaluate(([k, w, h, a, n]) => window.shot(k, w, h, ...a, n), [kind, w, h, at.map(Number), Number(process.env.N ?? 3)]);
  writeFileSync(`${out}/${name}.jpg`, Buffer.from(u.split(',')[1], 'base64')); console.log(name, Date.now() - t, 'ms');
}
await b.close();
