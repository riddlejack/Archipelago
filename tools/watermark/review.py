"""Make Jack's review set for the mark, outside the repository (his photographs, marked with his key):

    PIPELINE_MODULE=tools.watermark.review pipeline/run.sh --out ~/Documents/ChatGPT/Portfolio/watermark/review

- flips/: for a few photographs, the largest rendition a 2x screen loads (AVIF, as the site serves it), unmarked
  and marked, cropped at device pixels (one image pixel per screen pixel) where the mark would show first (the
  flattest stretch) and at the centre; flips/index.html flips between them at device pixels; a x8 difference
  shows where the mark lives.
- samples/: marked photographs for the reveal page as a visitor would get them (a download, a screenshot with
  the page around it, an Instagram crop) and one unmarked control, with samples/manifest.json.

Never writes into the repository or the archive: sources are read, the output directory must be outside the repo.
"""

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pipeline import paths  # noqa: E402
from pipeline import renditions as R  # noqa: E402
from pipeline import watermark as wm  # noqa: E402
import bench as B  # noqa: E402

FLIPS = ["australia-20260320-005", "abisko-20250324-012", "wyoming-20250808-001", "rome-first-20250414-001"]
SAMPLES = [  # (photo, how a visitor got it, title)
    ("jerusalem-20250207-007", "download", "Downloaded from the site"),
    ("wyoming-20250808-001", "screenshot", "A screenshot, page and all"),
    ("morocco-20250403-002", "insta", "Cropped to 4:5 and re-saved, as Instagram does"),
    ("australia-20260320-005", "download", "Downloaded from the site"),
    ("hallstatt-feb-20250224-004", "crop", "Cropped and re-saved as JPEG"),
    ("jerusalem-20250207-007", "control", "The same photograph, never marked"),
]
CROP = (1000, 700)  # device pixels


def widths_for(pid, W):
    ws = [*paths.DEFAULT_WIDTHS, *R.load_extra_widths(paths.DEFAULT_RENDITIONS_CONFIG).get(pid, [])]
    return R.plan_widths(W, ws)


def flattest(Y, cw, ch):
    """Top-left of the cw x ch window with the least fine texture (where a pattern would show first)."""
    g = np.abs(np.diff(Y, axis=1))[:-1, :] + np.abs(np.diff(Y, axis=0))[:, :-1]
    H, W = g.shape
    step = 50
    best = (1e18, 0, 0)
    c = np.pad(g.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    for y in range(0, H - ch, step):
        for x in range(0, W - cw, step):
            s = c[y + ch, x + cw] - c[y, x + cw] - c[y + ch, x] + c[y, x]
            if s < best[0]:
                best = (s, x, y)
    return best[1], best[2]


def one_flip(args):
    pid, out, key = args
    meta = B.photo_meta()[pid]
    src = B.load_source(meta)
    M, rep = wm.embed(src, pid, key)
    w = max(widths_for(pid, src.width))
    a = B.as_rgb(B.encode(B.resize_w(src, w), "avif"))
    b = B.as_rgb(B.encode(B.resize_w(M, w), "avif"))
    Y = wm.luma(np.asarray(a))
    cw, ch = min(CROP[0], a.width), min(CROP[1], a.height)
    fx, fy = flattest(Y, cw, ch)
    cx, cy = (a.width - cw) // 2, (a.height - ch) // 2
    rows = []
    for region, (x, y) in (("flat", (fx, fy)), ("centre", (cx, cy))):
        box = (x, y, x + cw, y + ch)
        base = f"{pid}-{region}"
        a.crop(box).save(out / f"{base}-original.png")
        b.crop(box).save(out / f"{base}-marked.png")
        d = np.asarray(b.crop(box), np.float32) - np.asarray(a.crop(box), np.float32)
        Image.fromarray(np.clip(128 + 8 * d, 0, 255).astype(np.uint8)).save(out / f"{base}-difference-x8.png")
        rows.append({"photo": pid, "region": region, "rendition_width": w, "box": box, "base": base})
    psnr_avif = B.psnr(a, b)
    return {"photo": pid, "embed": rep.__dict__, "avif_vs_avif_psnr": round(psnr_avif, 2), "crops": rows}


def one_sample(args):
    i, (pid, how, title), out, key = args
    meta = B.photo_meta()[pid]
    src = B.load_source(meta)
    M = src if how == "control" else wm.embed(src, pid, key)[0]
    r1600 = B.resize_w(M, min(1600, M.width))
    if how in ("download", "control"):
        im, ext = B.encode(r1600, "webp"), "webp"
    elif how == "screenshot":
        r2200 = B.as_rgb(B.encode(B.resize_w(M, min(2200, M.width)), "avif"))
        im, ext = B.screenshot(r2200, 900, 2), "png"
    elif how == "insta":
        r2200 = B.as_rgb(B.encode(B.resize_w(M, min(2200, M.width)), "avif"))
        im, ext = B.insta(r2200, 4 / 5), "jpg"
    else:  # crop: a tenth or so off each side of the largest download, saved again as JPEG
        r = B.as_rgb(B.encode(B.resize_w(M, min(2200, M.width)), "webp"))
        im, ext = B.encode(B.crop_frac(r, 0.10, 0.08, 0.14, 0.10), "jpeg", q=85), "jpg"
    name = f"{i + 1:02d}-{pid}-{how}.{ext}"
    if ext == "png":
        im.save(out / name, icc_profile=im.info.get("icc_profile"))
    else:
        im.save(out / name, **({"quality": 90} if ext == "jpg" else R.WEBP_OPTS))
    return {"file": name, "title": title, "photo": pid, "how": how, "marked": how != "control", "size": list(im.size)}


FLIP_PAGE = """<!doctype html><meta charset="utf-8"><title>Riddlemark flips</title>
<meta name="viewport" content="width=device-width">
<style>
:root{--bg:#141210;--fg:#ece5d8;--muted:#9d9287;--accent:#e0913f;color-scheme:dark}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif}
header{padding:14px 20px;display:flex;gap:24px;align-items:baseline;flex-wrap:wrap}
h1{font:600 20px ui-serif,'Iowan Old Style',Georgia,serif;margin:0}
.state{font:600 13px ui-monospace,Menlo,monospace;color:var(--accent);min-width:7em}
.muted{color:var(--muted)}
figure{margin:0 20px 28px}figcaption{margin:6px 0;color:var(--muted)}
img{display:block;image-rendering:auto}
button{font:inherit;background:none;color:var(--fg);border:1px solid var(--muted);padding:3px 10px;border-radius:3px;cursor:pointer}
</style>
<header><h1>Unmarked or marked?</h1>
<span class="state" id="state">unmarked</span>
<span class="muted">Each crop is shown at device pixels (one image pixel per screen pixel), cut from the largest AVIF rendition a 2x screen loads.
Space or click flips every crop at once; A runs a flip every 0.8 s.</span>
<button id="auto">Auto-flip</button></header>
<main id="m"></main>
<script>
const rows = __ROWS__;
const dpr = window.devicePixelRatio || 1;
const m = document.getElementById('m');
let marked = false, timer = null;
for (const r of rows) {
  const f = document.createElement('figure');
  const img = new Image();
  img.src = r.base + '-original.png';
  img.dataset.base = r.base;
  img.onload = () => { img.style.width = (img.naturalWidth / dpr) + 'px'; };
  const c = document.createElement('figcaption');
  c.textContent = `${r.photo}, ${r.region === 'flat' ? 'its flattest stretch' : 'the centre'} (rendition ${r.rendition_width} px wide; crop at ${r.box[0]},${r.box[1]})`;
  f.append(c, img);
  m.append(f);
}
function flip() {
  marked = !marked;
  document.getElementById('state').textContent = marked ? 'MARKED' : 'unmarked';
  for (const img of m.querySelectorAll('img')) img.src = img.dataset.base + (marked ? '-marked.png' : '-original.png');
}
for (const r of rows) { const i = new Image(); i.src = r.base + '-marked.png'; }
addEventListener('keydown', e => { if (e.key === ' ') { e.preventDefault(); flip(); } if (e.key === 'a') document.getElementById('auto').click(); });
m.addEventListener('click', flip);
document.getElementById('auto').onclick = () => { if (timer) { clearInterval(timer); timer = null; } else timer = setInterval(flip, 800); };
if (location.hash === '#marked') flip();
</script>
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--only", choices=["flips", "samples"])
    a = ap.parse_args()
    out = Path(a.out).expanduser().resolve()
    if out == ROOT or ROOT in out.parents:
        sys.exit("--out must be outside the repository (these are his photographs, marked with his key)")
    key = wm.load_key()
    jobs = []
    with ProcessPoolExecutor(a.jobs) as ex:
        if a.only != "samples":
            (out / "flips").mkdir(parents=True, exist_ok=True)
            jobs.append(("flips", ex.map(one_flip, [(p, out / "flips", key) for p in FLIPS])))
        if a.only != "flips":
            (out / "samples").mkdir(parents=True, exist_ok=True)
            jobs.append(("samples", ex.map(one_sample, [(i, s, out / "samples", key) for i, s in enumerate(SAMPLES)])))
        for kind, it in jobs:
            res = list(it)
            if kind == "flips":
                rows = [c for r in res for c in r["crops"]]
                (out / "flips" / "index.html").write_text(FLIP_PAGE.replace("__ROWS__", json.dumps(rows)))
                (out / "flips" / "report.json").write_text(json.dumps(res, indent=1))
                for r in res:
                    print(f"flip {r['photo']}: embed psnr {r['embed']['psnr']} dB, marked vs unmarked AVIF {r['avif_vs_avif_psnr']} dB")
            else:
                (out / "samples" / "manifest.json").write_text(json.dumps(res, indent=1))
                for r in res:
                    print(f"sample {r['file']} {r['size']}")


if __name__ == "__main__":
    main()
