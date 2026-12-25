// Does what is paved lie on the ground everywhere? Lays a built world's roads, pavements and squares as the viewer does, without a browser,
// and measures where the ground stands through them, how straight the kerbs lie, and where one jumps.
//
//   node tests/laid.mjs WORLD ... [--through 0.3] [--crooked 5] [--jumps 6] [--near X,Z,R] [--tell 6]
//
// It fails when more than `through` per cent of any of it is under the ground, more than `crooked` per cent of the kerbs is over 5 cm off
// a straight line ten metres long, or a kerb jumps by over 15 cm between two points beside each other in more than `jumps` places.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), viewer = join(root, 'viewer/'), args = process.argv.slice(2), opt = {}, worlds = [];
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else worlds.push(resolve(args[i]));
const tmp = mkdtempSync(join(tmpdir(), 'laid-')), most = { through: +(opt.through ?? 0.3), crooked: +(opt.crooked ?? 5), jumps: +(opt.jumps ?? 6) }, tell = +(opt.tell ?? 6), near = opt.near?.split(',').map(Number);
const { buildSync } = createRequire(createRequire(viewer).resolve('vite'))('esbuild');
buildSync({ stdin: { contents: "export * from './src/paving-sums'", resolveDir: viewer, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'sums.mjs') });
const S = await import(pathToFileURL(join(tmp, 'sums.mjs')));

const READ = `
import json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, sys.argv[3])
from photocopy.squeeze import unpack
world, to = Path(sys.argv[1]), Path(sys.argv[2])
d = json.loads((world / "world.json").read_text())
files, ring, paving = d.get("files", {}), d["rings"][0], d.get("paving") or {}
read = lambda n: unpack((world / (files[n] if n in files and not (world / n).exists() else n)).read_bytes())
def heights(sheet, name):
    h = sheet["height"]
    a = np.frombuffer(read(h["file"]), "u1").reshape(2, h["n"], h["n"]).astype("u2")
    a = np.cumsum(a[0] * 256 + a[1], 1, dtype="u2") / 65535 * (h["max"] - h["min"]) + h["min"]
    a.astype("<f4").tofile(to / name)
    return {k: sheet[k] for k in ("cx", "cz", "half", "cell")} | {"n": h["n"]}
sheets = [heights(s, f"h{i}") for i, s in enumerate(q for q in (d.get("close"), ring) if q and q.get("height"))]  # (near the middle the ground is told every 25 cm)
def triangles(b, n):
    for t in ("<u4", "<u2"):
        if len(b) % (3 * np.dtype(t).itemsize) == 0 and (v := np.frombuffer(b, t)).max(initial=0) < n:
            return v.astype("<u4")
out = {"sheets": sheets, "runs": paving.get("runs"), "doc": paving.get("carriage")}
for k in ("carriage", "squares"):
    if q := paving.get(k):
        (to / k).write_bytes(read(q["at"]))
        triangles(read(q["index"]), q["points"]).tofile(to / (k + "_i"))
        out[k] = True
if paving.get("runs"):
    (to / "kerbs").write_bytes(read(paving["kerbs"]))
(to / "d").write_text(json.dumps(out))
`;
const buf = (f) => { const b = readFileSync(join(tmp, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const spread = (list, apart, n) => { const out = []; for (const q of list) { if (out.length >= n) break; if (out.every((p) => Math.hypot(p.x - q.x, p.z - q.z) > apart)) out.push(q); } return out; };
const here = (x, z) => !near || Math.hypot(x - near[0], z - near[1]) < near[2];

function look(world) {
  execFileSync('python3', ['-c', READ, world, tmp, root], { stdio: ['ignore', 'inherit', 'inherit'] });
  const { doc, sheets: told, runs, squares } = JSON.parse(readFileSync(join(tmp, 'd'))), sheets = told.map((s, i) => ({ ...s, h: new Float32Array(buf(`h${i}`)) })), ring = told.at(-1), wrong = [];
  const got = S.paved({
    sheets, sink: sheets.map((_, i) => i), ring, n: 2048, road: doc ? { points: buf('carriage'), index: buf('carriage_i'), doc } : null, kerbs: runs?.length ? { points: buf('kerbs'), runs, mats: [] } : null,
    squares: squares ? { points: buf('squares'), index: buf('squares_i') } : null, paint: null,
  });
  const ground = new S.Lie(sheets), low = new S.Lie(sheets.map((s, i) => ({ ...s, h: got.sunk[i] })));
  for (const kind of ['road', 'stones', 'squares']) {
    let all = 0, bad = 0;
    const cells = new Map();
    for (const p of got[kind]) {
      const v = p.lists.position, I = p.index;
      for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], area = Math.abs((v[b] - v[a]) * (v[c + 2] - v[a + 2]) - (v[c] - v[a]) * (v[b + 2] - v[a + 2])) / 2;
        if (area < 1e-4 || !here(v[a], v[a + 2]) || [a, b, c].every((k) => v[k + 1] < ground.height(v[k], v[k + 2]) - 0.05)) continue; // (what lies under a told floor is meant to)
        const m = Math.max(1, Math.ceil(Math.sqrt(area) * 3));
        let n = 0, q = 0, top = 0, X = 0, Z = 0;
        for (let s = 0; s < m; s++) for (let t = 0; t < m - s; t++) {
          const e = (s + 0.33) / m, f = (t + 0.33) / m, g = 1 - e - f, at = (k) => v[a + k] * g + v[b + k] * e + v[c + k] * f, x = at(0), z = at(2);
          if (Math.max(Math.abs(x - ring.cx), Math.abs(z - ring.cz)) > ring.half - 3) continue;
          const d = low.height(x, z) - at(1);
          n++;
          if (d > 0.002) { q++; if (d > top) { top = d; X = x; Z = z; } }
        }
        all += area;
        if (!q) continue;
        bad += (area * q) / n;
        const k = `${Math.round(X / 8)},${Math.round(Z / 8)}`, o = cells.get(k) ?? { much: 0, top: 0, x: X, z: Z };
        o.much += (area * q) / n;
        if (top > o.top) Object.assign(o, { top, x: X, z: Z });
        cells.set(k, o);
      }
    }
    if (!all) continue;
    const part = (100 * bad) / all;
    console.log(`  ${kind}: ${Math.round(all).toLocaleString('en')} m², the ground stands through ${bad.toFixed(1)} m² of it (${part.toFixed(2)}%)`);
    for (const c of [...cells.values()].sort((p, q) => q.much - p.much).slice(0, tell)) if (c.much > 0.3) console.log(`      ${c.x.toFixed(1)}, ${c.z.toFixed(1)}: ${c.much.toFixed(1)} m², up to ${(c.top * 100).toFixed(0)} cm`);
    if (part > most.through) wrong.push(`${kind} under the ground`);
  }
  if (!runs?.length || !doc) return wrong;
  const { bed } = S.layRoad(new Float32Array(buf('carriage')), new Uint32Array(buf('carriage_i')), doc, ground), P = new Float32Array(buf('kerbs')), C = P.length / Math.max(...runs.map((r) => r[0] + r[1])), out = [], jumps = [];
  let all = 0, off = 0;
  for (const [first, count] of runs) {
    const q = [];
    let s = 0;
    for (let i = first; i < first + count; i++) {
      const o = i * C, [x, z, nx, nz] = P.subarray(o, o + 4);
      if (P[o + 10] < 0.05 || !here(x, z)) continue;
      const ys = [0.06, 0.15, 0.3, 0.6].map((t) => bed.height(x - nx * t, z - nz * t)), y = ys.find((v) => v !== null);
      if (y == null) continue;
      const was = q.at(-1), step = was ? Math.hypot(x - was.x, z - was.z) : 0;
      s += step;
      const much = was ? Math.min(Infinity, ...ys.flatMap((v, k) => (v === null || was.ys[k] === null ? [] : [Math.abs(v - was.ys[k])]))) : 0; // (as far in from the one as from the other)
      if (was && step < 1.5 && much < 1e9 && much > 0.15 + 0.35 * step) jumps.push({ x, z, much });
      q.push({ s, x, z, y, ys });
    }
    for (const a of q) {
      let n = 0, u = 0, v = 0, uu = 0, uv = 0;
      for (const b of q) { const d = b.s - a.s; if (Math.abs(d) < 5) { n++; u += d; v += b.y; uu += d * d; uv += d * b.y; } }
      const D = n * uu - u * u;
      if (n < 6 || Math.abs(D) < 1e-6) continue;
      const much = Math.abs(a.y - (v * uu - u * uv) / D);
      all++; off += much > 0.05 ? 1 : 0;
      out.push({ much, x: a.x, z: a.z });
    }
  }
  if (!all) return wrong;
  const many = spread(jumps.sort((a, b) => b.much - a.much), 5, 99), crooked = (100 * off) / all;
  console.log(`  kerbs: ${crooked.toFixed(1)}% over 5 cm off a straight line, jumps in ${many.length} places`);
  for (const c of spread(out.sort((a, b) => b.much - a.much), 12, tell)) if (c.much > 0.05) console.log(`      ${c.x.toFixed(1)}, ${c.z.toFixed(1)}: ${(c.much * 100).toFixed(0)} cm off`);
  for (const c of many.slice(0, tell)) console.log(`      ${c.x.toFixed(1)}, ${c.z.toFixed(1)}: a jump of ${(c.much * 100).toFixed(0)} cm`);
  if (crooked > most.crooked) wrong.push('crooked kerbs');
  if (many.length > most.jumps) wrong.push('kerbs that jump');
  return wrong;
}

let bad = 0;
for (const w of worlds) { console.log(w.split('/').pop()); const wrong = look(w); if (wrong.length) { bad++; console.log(`  WRONG: ${wrong.join(', ')}`); } }
rmSync(tmp, { recursive: true });
process.exit(bad ? 1 : 0);
