"""Registration of one photograph onto another's frame (Australia room, October 1, 2026).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.register pipeline/run.sh [--sheet DIR]`.
Needs OpenCV and NumPy in the pipeline's venv (`pipeline/.venv/bin/python -m pip install -r
pipeline/requirements-register.txt`); the main pipeline does not.

config/registration.json declares:
- "pairs": an original (the room as shot) and the edit made from it. The original is mapped onto the
  edit's frame (the crop, rotation and any small shift between the two), so a drag comparison can show
  the two at one size with nothing moving under the handle.
- "flipbooks": frames of one scene from one spot (the surf notch, four frames). Each is mapped onto the
  reference frame so the rock does not jump; all are then cut to the region every warped frame covers.

Method: SIFT features on copies scaled to REG_PX on the long side, Lowe's ratio test (0.75), a RANSAC
homography (3 px), refined once on the inliers; the matrix is scaled back to full resolution. Water,
people and anything else that differs between the two are outliers, so the fit follows what stands still
(desks and lamps, rock). Checks written beside each result: inlier count, the inliers' RMS reprojection
error in full-resolution pixels, and the correlation of the two images' gradient magnitude after
warping (an edge that moved lowers it). A pair whose RMS error is over MAX_RMS_PX or with fewer than
MIN_INLIERS inliers is marked not registered, and the page falls back to side by side.

Outputs: the warped renditions (WebP at the room's widths) in site/public/derived/<room>/<id>/
(gitignored, like the photo renditions; regenerate with this command), and the matrices and checks in
site/src/atmosphere/records/generated/<room>/registration.json (committed). --sheet DIR writes blink
sheets (the two images alternating, and their difference) for checking by eye.
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from . import paths

Image.MAX_IMAGE_PIXELS = None
CONFIG = paths.PIPELINE_DIR / "config" / "registration.json"
REG_PX = 2400
MAX_RMS_PX = 6.0
MIN_INLIERS = 60
MIN_KEPT = 0.85  # share of the edit's frame a registered comparison may show
WIDTHS = (960, 1440, 2200, 3200)


def load_rgb(rel: str) -> np.ndarray:
    p = paths.source_path(paths.DEFAULT_ARCHIVE, rel)
    im = ImageOps.exif_transpose(Image.open(p)).convert("RGB")
    return np.asarray(im)


def _small(img: np.ndarray):
    h, w = img.shape[:2]
    k = REG_PX / max(h, w)
    g = cv2.cvtColor(cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
    return g, k


def homography(src: np.ndarray, dst: np.ndarray, mask_dst=None):
    """H mapping src pixels to dst pixels (full resolution), the inliers and their RMS error."""
    gs, ks = _small(src)
    gd, kd = _small(dst)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    gs, gd = clahe.apply(gs), clahe.apply(gd)
    sift = cv2.SIFT_create(nfeatures=12000)
    ka, da = sift.detectAndCompute(gs, None)
    kb, db = sift.detectAndCompute(gd, None)
    m = cv2.BFMatcher(cv2.NORM_L2).knnMatch(da, db, k=2)
    good = [a for a, b in (x for x in m if len(x) == 2) if a.distance < 0.75 * b.distance]
    ps = np.float32([ka[g.queryIdx].pt for g in good]) / ks
    pd = np.float32([kb[g.trainIdx].pt for g in good]) / kd
    if mask_dst is not None:
        keep = np.array([mask_dst(x, y) for x, y in pd], bool)
        ps, pd = ps[keep], pd[keep]
    H, inl = cv2.findHomography(ps, pd, cv2.RANSAC, 3.0 / kd, maxIters=20000, confidence=0.999)
    inl = inl.ravel().astype(bool)
    H, inl2 = cv2.findHomography(ps[inl], pd[inl], cv2.RANSAC, 2.0 / kd)
    sel = np.zeros(len(ps), bool)
    sel[np.flatnonzero(inl)[inl2.ravel().astype(bool)]] = True
    proj = cv2.perspectiveTransform(ps[sel].reshape(-1, 1, 2), H).reshape(-1, 2)
    rms = float(np.sqrt(np.mean(np.sum((proj - pd[sel]) ** 2, axis=1))))
    return H, int(sel.sum()), len(good), rms


def edge_corr(a: np.ndarray, b: np.ndarray, valid: np.ndarray) -> float:
    def grad(x):
        g = cv2.cvtColor(x, cv2.COLOR_RGB2GRAY).astype(np.float32)
        g = cv2.resize(g, (g.shape[1] // 4, g.shape[0] // 4), interpolation=cv2.INTER_AREA)
        return cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))
    ga, gb = grad(a), grad(b)
    v = cv2.resize(valid.astype(np.uint8), (ga.shape[1], ga.shape[0]), interpolation=cv2.INTER_NEAREST).astype(bool)
    x, y = ga[v] - ga[v].mean(), gb[v] - gb[v].mean()
    return float((x * y).sum() / np.sqrt((x * x).sum() * (y * y).sum()))


def aspect_box(valid: np.ndarray, ar: float) -> dict:
    """The largest box of aspect `ar` inside `valid` (a mask), found by shrinking a centred box and sliding it."""
    h, w = valid.shape
    ii = cv2.integral(valid.astype(np.uint8))
    def full(x, y, bw, bh):
        return ii[y + bh, x + bw] - ii[y, x + bw] - ii[y + bh, x] + ii[y, x] == bw * bh
    bw = w if w / h <= ar else round(h * ar)
    while bw > 16:
        bh = round(bw / ar)
        for y in range(0, h - bh + 1, max(1, (h - bh) // 24 or 1)):
            for x in range(0, w - bw + 1, max(1, (w - bw) // 24 or 1)):
                if full(x, y, bw, bh):
                    return {"x": int(x), "y": int(y), "w": int(bw), "h": int(bh)}
        bw -= max(2, w // 400)
    return {"x": 0, "y": 0, "w": 0, "h": 0}


def write_renditions(img: np.ndarray, out_dir: Path, url: str) -> list:
    out_dir.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(img)
    sizes = []
    for w in WIDTHS:
        if w > im.width:
            continue
        h = round(im.height * w / im.width)
        f = out_dir / f"{w}.webp"
        im.resize((w, h), Image.LANCZOS).save(f, "WEBP", quality=84, method=6)
        sizes.append({"w": w, "h": h, "webp": f"{url}/{w}.webp", "sha256": hashlib.sha256(f.read_bytes()).hexdigest()})
    return sizes


def blink(a: np.ndarray, b: np.ndarray, path: Path, label: str) -> None:
    """Three panels at one size: A, B, and |A - B| boosted, so a shifted edge shows as a double line."""
    h = 700
    w = round(a.shape[1] * h / a.shape[0])
    ra = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    rb = cv2.resize(b, (w, h), interpolation=cv2.INTER_AREA)
    d = np.clip(np.abs(ra.astype(int) - rb.astype(int)) * 3, 0, 255).astype(np.uint8)
    Image.fromarray(np.hstack([ra, rb, d])).save(path, quality=85)
    # and a crop at full size of the centre, alternating, as a GIF to blink
    cy, cx = a.shape[0] // 2, a.shape[1] // 2
    ca = Image.fromarray(a[cy - 450:cy + 450, cx - 700:cx + 700])
    cb = Image.fromarray(b[cy - 450:cy + 450, cx - 700:cx + 700])
    ca.save(path.with_suffix(".gif"), save_all=True, append_images=[cb], duration=600, loop=0)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--sheet", type=Path, help="write blink sheets here")
    ap.add_argument("--only", help="one pair or flipbook id")
    args = ap.parse_args(argv)
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    room = cfg["room"]
    out_json = paths.REPO_ROOT / cfg["out"]
    derived = paths.REPO_ROOT / "site" / "public" / "derived" / room
    url0 = f"/derived/{room}"
    doc = json.loads(out_json.read_text(encoding="utf-8")) if out_json.is_file() else {}
    doc.update({"$comment": "Written by pipeline/register.py; do not edit by hand.", "room": room,
                "method": "SIFT features, ratio test 0.75, RANSAC homography (3 px at 2400 px), refined on the inliers; "
                          f"registered when RMS error <= {MAX_RMS_PX} px and inliers >= {MIN_INLIERS}"})
    pairs = doc.setdefault("pairs", {})
    books = doc.setdefault("flipbooks", {})
    for p in cfg.get("pairs", []):
        if args.only and p["id"] != args.only:
            continue
        src, dst = load_rgb(p["original"]), load_rgb(p["edit"])
        H, n, good, rms = homography(src, dst)
        h, w = dst.shape[:2]
        warped = cv2.warpPerspective(src, H, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT)
        valid = cv2.warpPerspective(np.full(src.shape[:2], 255, np.uint8), H, (w, h)) > 0
        cover = float(valid.mean())
        corr = edge_corr(warped, dst, valid)
        # The original may not reach every corner of the edit (another frame of the same minute): both are
        # then cut to the largest box of the edit's aspect inside what the original covers.
        crop = aspect_box(valid, w / h) if cover < 0.9999 else {"x": 0, "y": 0, "w": w, "h": h}
        kept = crop["w"] * crop["h"] / (w * h)
        ok = rms <= MAX_RMS_PX and n >= MIN_INLIERS and kept >= MIN_KEPT
        why = None if ok else ("the original covers too little of the edit's frame (the edit is a composite reaching past it)"
                               if kept < MIN_KEPT else "the fit is not tight enough")
        sizes, edit_sizes = [], []
        if ok:
            cut = lambda im: im[crop["y"]:crop["y"] + crop["h"], crop["x"]:crop["x"] + crop["w"]]  # noqa: E731
            sizes = write_renditions(cut(warped), derived / p["id"] / "original", f"{url0}/{p['id']}/original")
            edit_sizes = write_renditions(cut(dst), derived / p["id"] / "edit", f"{url0}/{p['id']}/edit")
        pairs[p["id"]] = {"original": p["original"], "edit": p["edit"], "registered": ok, "why_not": why, "H": np.round(H, 8).tolist(),
                          "inliers": n, "matches": good, "rms_px": round(rms, 2), "covered": round(cover, 5),
                          "crop": crop, "kept": round(kept, 4),
                          "edge_correlation": round(corr, 4), "width": w, "height": h,
                          "sizes": sizes, "edit_sizes": edit_sizes}
        print(f"register {p['id']}: {n} inliers of {good}, RMS {rms:.2f} px, covers {cover:.4f} of the edit's frame "
              f"(box kept {kept:.4f}), edge correlation {corr:.3f}: {'registered' if ok else 'NOT registered: ' + why}")
        if args.sheet:
            args.sheet.mkdir(parents=True, exist_ok=True)
            blink(warped, dst, args.sheet / f"blink-{p['id']}.jpg", p["id"])
    for fb in cfg.get("flipbooks", []):
        if args.only and fb["id"] != args.only:
            continue
        ref_rel = fb["reference"]
        ref = load_rgb(ref_rel)
        h, w = ref.shape[:2]
        mats, frames, valid_all, checks = {}, {}, np.ones((h, w), bool), {}
        for rel in fb["frames"]:
            img = load_rgb(rel)
            if rel == ref_rel:
                H, n, good, rms = np.eye(3), None, None, 0.0
            else:
                H, n, good, rms = homography(img, ref)
            warped = cv2.warpPerspective(img, H, (w, h), flags=cv2.INTER_LANCZOS4)
            valid = cv2.warpPerspective(np.full(img.shape[:2], 255, np.uint8), H, (w, h)) > 0
            valid_all &= valid
            frames[rel], mats[rel] = warped, H
            checks[rel] = {"inliers": n, "matches": good, "rms_px": round(rms, 2)}
            print(f"flipbook {fb['id']}: {Path(rel).name}: " + (f"{n} inliers of {good}, RMS {rms:.2f} px" if n else "reference"))
        # the largest axis-aligned box inside the region every frame covers (shrink from each side)
        ys, xs = np.where(valid_all)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        while not valid_all[y0:y1 + 1, x0:x1 + 1].all():
            sub = valid_all[y0:y1 + 1, x0:x1 + 1]
            bad = {"t": (~sub[0]).sum(), "b": (~sub[-1]).sum(), "l": (~sub[:, 0]).sum(), "r": (~sub[:, -1]).sum()}
            k = max(bad, key=bad.get)
            y0, y1, x0, x1 = y0 + (k == "t"), y1 - (k == "b"), x0 + (k == "l"), x1 - (k == "r")
        crop = {"x": int(x0), "y": int(y0), "w": int(x1 - x0 + 1), "h": int(y1 - y0 + 1)}
        entry = {"reference": ref_rel, "crop": crop, "frames": []}
        for rel in fb["frames"]:
            img = frames[rel][y0:y1 + 1, x0:x1 + 1]
            fid = Path(rel).stem
            sizes = write_renditions(img, derived / fb["id"] / fid, f"{url0}/{fb['id']}/{fid}")
            ok = checks[rel]["inliers"] is None or (checks[rel]["rms_px"] <= MAX_RMS_PX and checks[rel]["inliers"] >= MIN_INLIERS)
            entry["frames"].append({"file": rel, "H": np.round(mats[rel], 8).tolist(), "registered": ok, **checks[rel], "sizes": sizes})
        books[fb["id"]] = entry
        print(f"flipbook {fb['id']}: common region {crop['w']}x{crop['h']} of {w}x{h}")
        if args.sheet:
            args.sheet.mkdir(parents=True, exist_ok=True)
            f0 = frames[fb["frames"][0]][y0:y1 + 1, x0:x1 + 1]
            for rel in fb["frames"][1:]:
                blink(f0, frames[rel][y0:y1 + 1, x0:x1 + 1], args.sheet / f"blink-{fb['id']}-{Path(rel).stem}.jpg", rel)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out_json.relative_to(paths.REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
