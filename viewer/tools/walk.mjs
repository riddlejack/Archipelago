// Where does somebody get to who holds W? Nothing is drawn, so half a minute's walk takes a second once the world is open.
//   cd viewer && npx vite --port 5199 &
//   node tools/walk.mjs ../worlds/taj "0,-95,0,40" ["x,z,yaw,seconds[,y]" ...]     prints x, height and z of the feet every two seconds
// Who starts on a terrace over the ground gives the height of their eyes too (`y`, as in world.json's views), or they start under its floor.
// A spot inside a hollow platform, or a flight of stairs that nobody gets up, shows at once.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
const pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright');
const [world, ...ways] = process.argv.slice(2);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 320, height: 200 } });
p.on('pageerror', (e) => console.log('error', e.message.slice(0, 300)));
await p.goto(`http://localhost:${process.env.PORT ?? 5199}/?world=/@fs${resolve(world)}/&hold&webgl&show`);
await p.waitForFunction(() => window.photocopy?.show && window.photocopy.ready, null, { timeout: 300000 });
for (const w of ways) console.log(w, '->', await p.evaluate((w) => {
  const [x, z, yaw, s, eye] = w.split(',').map(Number), a = window.photocopy, r = a.show.rig, y = eye ?? a.street.footing(x, z, a.terrain.height(x, z)) + 1.65;
  r.set({ position: [x, y, z], yaw, pitch: 0, roll: 0, vfov: 60 }, 'walk'); r.hold(['KeyW']);
  const out = []; let t0 = performance.now(), n = 0;
  for (let i = 0; i < s * 30; i++) { r.update(1 / 30); n++; if (i % 60 === 0) out.push([r.pos.x, r.pos.y - 1.65, r.pos.z].map((v) => +v.toFixed(1)).join(' ')); }
  r.keys.clear();
  return out.join(' | ') + `  (${((performance.now() - t0) / n).toFixed(3)} ms a step)`;
}, w));
await b.close();
