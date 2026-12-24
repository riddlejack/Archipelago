// A place file's things alone, plainly lit, in seconds and before any world is built: for whoever is telling a landmark in parts.
//   node tools/things.mjs ../earth/n41e012/colosseum/place.json /tmp/a.jpg "x,y,z,yaw,pitch,vfov" ...
// Metres east, up and south of the place's first thing, as on the map; yaw 0 looks north, 90 east. --turned counts in that thing's own axes instead (0 looks at its
// front). --size 1600x1000, --sun azimuth,height, --only WORD (the things whose name has it), --ground colour, --beside photo.jpg (put to the left of each).
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright'); }
const opt = { size: '1600x1000', sun: '215,42', ground: '#8d8674', only: '' }, rest = [];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--turned') opt.turned = true; else if (a.startsWith('--')) opt[a.slice(2)] = process.argv[++i]; else rest.push(a);
}
const [file, out, ...views] = rest, dir = mkdtempSync(join(tmpdir(), 'things-')), [w, h] = opt.size.split('x').map(Number);
execFileSync('python3', ['-c', `
import json, math, sys
import numpy as np
import photocopy.things as T, photocopy.kit as K
from photocopy.facades import linear
d, only, turned, P0, P, N, C, I, n = json.load(open(sys.argv[1])), sys.argv[3].lower(), sys.argv[4] == '1', None, [], [], [], [], 0
for t in d['touches']:
    if 'thing' not in t: continue
    a, b = map(float, t['at'].split(',')); P0 = P0 or (a, b, float(t.get('turn', 0)))
    if only not in t['thing'].lower(): continue
    x, z = (b - P0[1]) * 111320 * math.cos(math.radians(a)), (P0[0] - a) * 111132
    M = T.moved(T.make(t['parts']), float(t.get('turn', 0)), (x, 0, z)); M = T.moved(M, -P0[2]) if turned else M
    tone = {c: linear(c) for c in set(M.C)}
    s = K.pack(M); p, i, c = K.solid(s, .0)
    P.append(p); I.append(i.reshape(-1, 3) + n); C.append(c); n += len(p); print(t['thing'], len(i.reshape(-1, 3)), 'triangles')
P, I, C = np.concatenate(P), np.concatenate(I), np.concatenate(C)
Q = P[I.ravel()].astype(np.float32); Q.tofile(sys.argv[2] + '/p'); C[I.ravel()].astype(np.float32).tofile(sys.argv[2] + '/c')
`, resolve(file), dir, opt.only, opt.turned ? '1' : '0'], { cwd: resolve(here, '../..'), stdio: 'inherit' });
const page_ = `<!doctype html><body style="margin:0"><script type="importmap">{"imports":{"three":"/three.module.js"}}</script><script type="module">
import * as THREE from 'three';
const [p, c] = await Promise.all(['p', 'c'].map(async (f) => new Float32Array(await (await fetch('/' + f)).arrayBuffer())));
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(${w}, ${h}); r.shadowMap.enabled = true; r.toneMapping = THREE.NoToneMapping; document.body.append(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color('#9db9d6'); const g = new THREE.BufferGeometry();
g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: ${opt.both ? 'THREE.DoubleSide' : 'THREE.FrontSide'}, shadowSide: THREE.DoubleSide })); m.castShadow = m.receiveShadow = true; s.add(m);
const f = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '${opt.ground}' })); f.position.y = -.05; f.receiveShadow = true; ${opt.ground === 'none' ? '' : 's.add(f);'}
const [az, up] = '${opt.sun}'.split(',').map((v) => v * Math.PI / 180), R = Math.min(g.boundingSphere.radius, 420), l = new THREE.DirectionalLight('#fff1dc', 2.7), q = g.boundingSphere.center;
l.position.set(q.x + Math.sin(az) * Math.cos(up) * R * 2, q.y + Math.sin(up) * R * 2, q.z - Math.cos(az) * Math.cos(up) * R * 2); l.target.position.copy(q); l.castShadow = true; l.shadow.mapSize.set(4096, 4096);
Object.assign(l.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: R * 4 }); l.shadow.bias = -2e-4; l.shadow.normalBias = R / 2048 * 1.2; s.add(l, l.target, new THREE.HemisphereLight('#bcd3ee', '#8a7c66', 1.25));
window.draw = (x, y, z, yaw, pitch, fov) => { const k = new THREE.PerspectiveCamera(fov, ${w / h}, .2, 3000); k.position.set(x, y, z); k.rotation.set(pitch * Math.PI / 180, -yaw * Math.PI / 180, 0, 'YXZ'); r.render(s, k); return r.domElement.toDataURL('image/jpeg', .9); };
window.ready = true;</script>`;
const three = resolve(here, '../node_modules/three/build'), server = createServer((q, a) => {
  const f = q.url.slice(1);
  if (!f) { a.setHeader('content-type', 'text/html'); return a.end(page_); }
  if (f.endsWith('.js')) { a.setHeader('content-type', 'text/javascript'); return a.end(readFileSync(join(three, f))); }
  if (f === 'p' || f === 'c') return a.end(readFileSync(join(dir, f)));
  a.statusCode = 404; a.end();
}).listen(0);
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await browser.newPage({ viewport: { width: w, height: h } });
page.on('pageerror', (e) => console.log('error', e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
for (const [i, v] of (views.length ? views : ['0,30,160,0,-5,50']).entries()) {
  const f = views.length > 1 ? out.replace(/(\.\w+)$/, `-${i}$1`) : out;
  writeFileSync(f, Buffer.from((await page.evaluate((a) => window.draw(...a), v.split(',').map(Number))).split(',')[1], 'base64'));
  console.log(f);
}
await browser.close(); server.close();
