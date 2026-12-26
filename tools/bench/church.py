"""One church alone, in fifteen seconds instead of a ten minute build: raised from the map as a world would, drawn on a bare plain.

    python3 tools/bench/church.py 48.3985,9.9925 DE germany OUT.png -- -120,3,60,0,60,0,70 [another camera …]
    python3 tools/bench/church.py 50.0617,19.9373 PL east_europe=palace OUT.png -- …      the building there, as a palace
    python3 tools/bench/church.py 48.4478,1.4878 FR kit OUT.png -- …                       a cathedral that has a kit of its own (gothic.py)

A camera is where it stands (x, y, z), what it looks at (x, y, z) and its lens in degrees, in metres from the church's middle: x east, y up,
z south; or the word `front`: from before its doors. `germany` is a region of facades.py. Windows that the viewer draws in a wall's shader are not shown: this is for shapes. Wants viewer/node_modules, and Playwright's Chromium."""

import hashlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from photocopy import buildings as B, coats, gothic, landmarks, soot  # noqa: E402
from photocopy.sources import overture  # noqa: E402

RGB = {B.GLASS: (.05, .06, .09), B.PITCHED: (.32, .2, .15), B.LEVEL: (.45, .42, .38), B.TRIM: (.72, .66, .54), B.SHEET: (.25, .42, .37), B.IRON: (.08, .08, .08), B.GILT: (.7, .5, .1), B.TIMBER: (.2, .12, .07)}
PAGE = """
import * as T from 'three';
const f = (s) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
window.go = (P, C, W, H) => {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(f(P), 3)); g.setAttribute('color', new T.BufferAttribute(f(C), 3)); g.computeVertexNormals();
  const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.shadowMap.enabled = true;
  const s = new T.Scene(); s.background = new T.Color(0x7fa4cc); s.add(new T.HemisphereLight(0xcfe0ff, 0x998877, 1.5));
  const d = new T.DirectionalLight(0xfff0dd, 3); d.position.set(-160, 170, 110); d.castShadow = true; d.shadow.mapSize.set(4096, 4096); d.shadow.normalBias = .15;
  Object.assign(d.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, far: 600 }); s.add(d);
  const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: .9 })); m.castShadow = m.receiveShadow = true; s.add(m);
  const p = new T.Mesh(new T.PlaneGeometry(900, 900), new T.MeshStandardMaterial({ color: 0x9a948c })); p.rotation.x = -Math.PI / 2; p.receiveShadow = true; s.add(p);
  window.shot = (q) => { const c = new T.PerspectiveCamera(q[6], W / H, .3, 900); c.position.set(q[0], q[1], q[2]); c.lookAt(q[3], q[4], q[5]); r.render(s, c); return r.domElement.toDataURL('image/png'); };
};
"""
RUN = """
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage();
  await p.addScriptTag({ path: 'page.out.js' });
  await p.evaluate(([P, C]) => go(P, C, 1200, 760), ['p', 'c'].map((k) => fs.readFileSync(k + '.bin').toString('base64')));
  for (const [i, q] of JSON.parse(process.argv[2]).entries()) fs.writeFileSync(i + '.png', Buffer.from((await p.evaluate((q) => shot(q), q)).split(',')[1], 'base64'));
  await b.close();
})();
"""


def church(lat: float, lon: float, cc: str, where: str) -> tuple[B.Mesh, float]:
    where, _, what = where.partition("=")
    f, idx = overture.Frame(lat, lon), overture.index()
    b = max((q for q in overture.query("building", f, 90, idx) if what or q.props.get("class") in ("church", "cathedral", "chapel") or q.props.get("subtype") == "religious"), key=lambda q: (bool(what) and q.geom.contains(shapely.Point(0, 0)), q.geom.area))
    c, p = b.geom.centroid, dict(b.props)
    here = lambda g: shapely.affinity.translate(g, -c.x, -c.y)
    parts = [(q.props, here(g)) for q in overture.query("building_part", f, 200, idx) if q.props.get("building_id") == p["id"] for g in getattr(q.geom, "geoms", [q.geom])]
    if parts:
        p["parts"] = parts
    p["name"] = b.name
    seed = int(hashlib.sha1(p["id"].encode()).hexdigest()[:8], 16)
    look, family = landmarks.look(what or "church", p, where, b.geom.area, seed, cc, lat, lon)
    j = B.Job(poly=here(b.geom), base=0.0, ground=0.0, height=p.get("height") or 16.0, min_height=0.0, floors=None, shape=None, family=family, seed=seed, near=True, where=where, tags=p | {"look": look, "cc": cc})
    M = B.Mesh()
    top = landmarks.build(j, M, np.random.default_rng(seed))[0]
    M.walls = tuple((int(family.walls[0][i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))
    return M, top


def cathedral(lat: float, lon: float, cc: str) -> tuple[np.ndarray, np.ndarray]:
    """One of gothic.py's: its triangles and their colors, darker where soot lies."""
    f, idx = overture.Frame(lat, lon), overture.index()
    b = max(overture.query("building", f, 60, idx), key=lambda q: (q.geom.contains(shapely.Point(0, 0)), q.geom.area))
    parts = [(q.props, q.geom) for q in overture.query("building_part", f, 120, idx) if q.props.get("building_id") == b.props["id"]]
    w = SimpleNamespace(frame=f, place={"cc": cc}, data={}, height=lambda x, z: np.zeros(np.shape(x)))
    S = gothic.find(w, b.props, b.geom, parts, 0.0)
    if S is None:
        raise SystemExit("no kit stands there: a world raises it from the map (give a region instead)")
    M = gothic.raise_(S)
    P, T, hue = np.array(M.P, np.float32), np.array(M.T), {}
    C = np.array([hue.setdefault(c, [(int(c[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]) for c in M.C], np.float32)
    under = np.clip(soot.CODE - np.array(M.F, np.float32), 0, 60)  # metres below the ledge
    C *= np.where((np.array(M.F) < soot.CODE + 1) & (under < 12), .55 + .45 * under / 12, 1)[:, None]
    c = b.geom.centroid
    return (P - np.float32([c.x, 0, c.y]))[T].reshape(-1, 3), C[T].reshape(-1, 3), np.array(S.c) - [c.x, c.y], -np.array(S.e)


def main(argv: list[str]) -> None:
    cut = argv.index("--")
    (at, cc, where, out), cams = argv[:cut], [a if a == "front" else [float(v) for v in a.split(",")] for a in argv[cut + 1:]]
    lat, lon = map(float, at.split(","))
    if where == "kit":
        P, C, at, n = cathedral(lat, lon, cc)
    else:
        M = church(lat, lon, cc, where)[0]
        T, K = np.array(M.T), np.array(M.K)
        K = K if K.ndim == 1 else K[:, 0]
        P, C = np.array(M.P, np.float32)[T].reshape(-1, 3), np.array([RGB.get(int(k), M.walls) for k in K], np.float32)[T].reshape(-1, 3)
        for *box, how in getattr(M, "coats", []):  # storeys in stones of their own (photocopy/coats.py)
            c, k3 = P.reshape(-1, 3, 3).mean(1), K[T[:, 0]]
            on = coats.inside(c, box)
            for kind, key in ((B.BLANK, "wall"), (B.WALL, "wall"), (B.TRIM, "trim"), (B.PITCHED, "roof"), (B.SHEET, "accent")):
                C.reshape(-1, 3, 3)[on & (k3 == kind)] = how[key]
        n = np.array(getattr(M, "faces", (-1.0, 0.0)), float)
        out_, high = float((P[:, [0, 2]] @ n).max()), float(P[:, 1].max())
        at = P[(P[:, [0, 2]] @ n > out_ - 12) & (P[:, 1] > .2 * high)][:, [0, 2]].mean(0)
    if "front" in cams:
        high = float(P[:, 1].max())
        eye = at + n * max(1.25 * high, 60)
        cams = [[eye[0], 2, eye[1], at[0], .47 * high, at[1], 46] if q == "front" else q for q in cams]
    print(f"{P[:, 1].max():.0f} m high, {len(P) // 3:,} triangles")
    from PIL import Image
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        P.astype(np.float32).tofile(d / "p.bin")
        C.astype(np.float32).tofile(d / "c.bin")
        (d / "page.js").write_text(PAGE)
        (d / "run.cjs").write_text(RUN)
        subprocess.run([ROOT / "viewer/node_modules/.bin/esbuild", "page.js", "--bundle", "--outfile=page.out.js", "--log-level=error"], cwd=d, check=True, env=os.environ | {"NODE_PATH": str(ROOT / "viewer/node_modules")})
        subprocess.run(["node", "run.cjs", str([[float(v) for v in q] for q in cams])], cwd=d, check=True)
        shots = [Image.open(d / f"{i}.png").convert("RGB") for i in range(len(cams))]
        sheet = Image.new("RGB", (1200 * min(len(shots), 2), 760 * ((len(shots) + 1) // 2)))
        for i, s in enumerate(shots):
            sheet.paste(s, (i % 2 * 1200, i // 2 * 760))
        sheet.save(out)


if __name__ == "__main__":
    main(sys.argv[1:])
