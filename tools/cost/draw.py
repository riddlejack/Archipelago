"""Draws a world from the judges' spots (spots.json), whoever made it: a folder that Photocopy built, or any page that takes lat, lon, up, bearing, tilt and fov and sets window.ready.

    python tools/cost/draw.py cesky-krumlov worlds/try-cesky-krumlov/after --out /tmp/pictures/with
    python tools/cost/draw.py cesky-krumlov ../alone/dist --page --out /tmp/pictures/alone
"""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photocopy import still  # noqa: E402
from photocopy.geo import Frame  # noqa: E402

PAGE = r"""
const { chromium } = require('playwright');
const [size, out, port, ...asks] = process.argv.slice(1), [width, height] = size.split('x').map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const [i, ask] of asks.entries()) {
    const p = await b.newPage({ viewport: { width, height } }), t = Date.now();
    await p.goto(`http://127.0.0.1:${port}/index.html?${ask}`);
    await p.waitForFunction('window.ready === true', null, { timeout: 600000, polling: 500 });
    await p.screenshot({ path: `${out}-${i + 1}.jpg`, quality: 93, type: 'jpeg', timeout: 200000 });
    console.log(`${out}-${i + 1}.jpg`, Math.round((Date.now() - t) / 1000) + ' s');
    await p.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
"""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("town")
    ap.add_argument("world", type=Path)
    ap.add_argument("--page", action="store_true", help="a page of its own, and not a folder that Photocopy built")
    ap.add_argument("--out", type=Path, required=True, help="FOLDER/NAME: the pictures are FOLDER/NAME-1.jpg and so on")
    ap.add_argument("--only", help="some of the spots by number, as in 1,4")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--samples", type=int, default=8)
    a = ap.parse_args()
    spots = json.loads((Path(__file__).parent / "spots.json").read_text())[a.town]["spots"]
    which = [int(n) for n in a.only.split(",")] if a.only else list(range(1, len(spots) + 1))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    if a.page:
        port = 8700 + hash(str(a.out)) % 200
        server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "-d", str(a.world)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            time.sleep(1)
            for n in which:
                s = spots[n - 1]
                ask = "&".join(f"{k}={s[k]}" for k in ("lat", "lon", "up", "bearing", "tilt", "fov"))
                subprocess.run(["node", "-e", PAGE, a.size, f"{a.out}-{n}-", str(port), ask], check=True)
                Path(f"{a.out}-{n}--1.jpg").replace(f"{a.out}-{n}.jpg")
        finally:
            server.terminate()
        return 0
    at = json.loads((a.world / "world.json").read_text())["anchor"]
    frame = Frame(at["lat"], at["lon"])
    views = []
    for n in which:
        s = spots[n - 1]
        x, z = (float(v) for v in frame.xz(s["lat"], s["lon"]))
        views.append(f"at={x:.2f},0,{z:.2f},{s['bearing']},{s['tilt']},{s['fov']} over={s['up']}")
    for n, got in zip(which, still.take(a.world, views, tuple(int(v) for v in a.size.split("x")), a.samples, soft=True)):
        if not isinstance(got, bytes):
            print(n, got)
            continue
        Path(f"{a.out}-{n}.jpg").write_bytes(got)
        print(f"{a.out}-{n}.jpg", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
