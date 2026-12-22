"""Assets for the lab scene /lab/high-places-still/ (High places room, October 4, 2026).

A CLI, not an enrich stage: `PIPELINE_MODULE=pipeline.high_places_still pipeline/run.sh [--work DIR] [--sheet DIR]`.
Needs OpenCV and NumPy in the pipeline's venv (`pipeline/requirements-register.txt`), as register.py does.
It reads the 68 frames of the Hallstatt lake stack and the finished photograph (both named in
config/stacks.json), writes images only under site/public/_lab/high-places-still/ and touches no content
file, so it needs no pipeline lock.

What the scene needs, and what this writes (all in the finished photograph's own crop, OUT_W px wide):

- scene-01.avif   frame 1, the whole picture: the scene's first paint.
- water/NN.avif   the 68 single frames in capture order, cut to the band that changes (the water, from
                  BAND_TOP down). The village above the waterline is the same in every frame.
- mean/N.avif     the mean of the first 2, 4, 8, 16, 32 and all 68 frames, same band. Computed on
                  sRGB-encoded values, as stacks.py and Photoshop's mean stack mode do.
- final.avif      Jack's finished photograph, resized only.
- manifest.json   sizes, the band, the per-frame shutter from EXIF, every check below. `--print-ts`
                  prints the constants the page's module carries.
- .gitignore      `*`: photographs never enter git, and site/public/_lab is not in the repo's ignore list.

How the frames are brought onto the finished photograph (the old room's stack is `aligned: false`; this
one cannot be, because a visitor watches the village while the frames change under it):

1. Frame to frame. The tripod stood in the lake and sank a little: frame 2 to frame 68 drift by up to
   5 px (of 5568) and jump between the four bursts. Each frame is fitted to the reference frame
   (frame 2) by phase correlation in a grid of windows on the land, and an affine map through those
   shifts. The residual after the fit is printed and stored.
2. Reference to final. SIFT features and a RANSAC homography (register.homography) from the
   reference frame onto the finished photograph: Jack's crop and straightening, nothing more.
3. One warp per frame through both, at the final's pixel scale (Lanczos), then one Lanczos reduction.

The six frames taken at 1/5 s (49 to 54) came out of Lightroom about 10% darker than the 62 at 1/4 s.
Played in order they would dim the lake for two seconds, so each is matched to the reference frame's
tones on the land (per channel, by matching the two cumulative histograms of the same static pixels).
Nothing else is changed in any frame. The means are taken over the matched frames.

Checks stored in the manifest: frame-to-frame residuals; the SIFT fit (inliers, RMS); the shift left
between the all-frames mean and the finished photograph in a grid of land windows (edge images, phase
correlation), in output pixels; the correlation of the ripples in consecutive frames (the page uses it to
keep the ripples' contrast level through each crossfade).
"""

import argparse
import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from . import paths, register, stacks

Image.MAX_IMAGE_PIXELS = None

OUT_DIR = paths.REPO_ROOT / "site" / "public" / "_lab" / "high-places-still"
URL = "/_lab/high-places-still"
VERSION = "1"
OUT_W = 3600  # 0.9 x 2000 CSS px x 2: the scene full-bleed in Jack's window
LADDER = (2, 4, 8, 16, 32, 68)
REF_INDEX = 1  # frame 2, the first of the long burst
# Rows of the output above BAND_TOP never change between frames (land). Measured, then checked on every run.
BAND_TOP = 1296
FEATHER_ROWS = 28  # rows at the top of the band where the page fades the canvas into the still image under it
CACHE_TOP = 1200  # the work cache keeps rows from here down, so the band can be moved without re-warping
TONE_TOLERANCE = 0.02  # a frame whose land is more than this off the reference's mean is tone-matched

# Encoding. One format: AVIF (Chrome 85+, Safari 16.4+, Firefox 93+). The page shows the still final
# where it cannot be decoded.
Q_SCENE = 58
Q_FINAL = 62
Q_WATER = 44
Q_MEAN = 56
AVIF_SPEED = 3


def stack_entry():
    entries = stacks.load_manifest(stacks.DEFAULT_MANIFEST) or []
    for e in entries:
        if "hallstattphotostack" in str(e.get("file", "")):
            return e
    raise SystemExit("config/stacks.json has no entry for the Hallstatt lake stack")


def frames_and_final():
    e = stack_entry()
    final = paths.DEFAULT_ARCHIVE / e["file"]
    frames_dir = stacks.resolve_frames_dir(e["frames_dir"], paths.DEFAULT_ARCHIVE)
    problems = stacks.entry_path_problems(e, paths.DEFAULT_ARCHIVE)
    if problems:
        raise SystemExit("; ".join(problems))
    frames, _ = stacks.sort_frames(frames_dir, e.get("frame_glob"), final)
    if len(frames) != e["frames"]:
        raise SystemExit(f"{len(frames)} frames in {frames_dir}, the manifest declares {e['frames']}")
    ordered, info = stacks.order_frames(frames)
    return ordered, info, final


def load_rgb(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        return np.asarray(ImageOps.exif_transpose(im).convert("RGB"))


def luma(rgb: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)


# --- frame to frame ---------------------------------------------------------------------------


def land_windows(w: int, h: int, waterline: float = 0.52):
    """A grid of windows on the land of a frame (above the waterline), as (x, y, w, h)."""
    ww, wh = 896, 640
    xs = np.linspace(120, w - 120 - ww, 6).round().astype(int)
    ys = np.linspace(140, int(h * waterline) - wh, 3).round().astype(int)
    return [(int(x), int(y), ww, wh) for y in ys for x in xs]


_HANN = {}


def _phase(a: np.ndarray, b: np.ndarray):
    """Where b's content sits relative to a's: content at x in a is at x + d in b."""
    key = a.shape
    if key not in _HANN:
        _HANN[key] = cv2.createHanningWindow((a.shape[1], a.shape[0]), cv2.CV_32F)
    (dx, dy), resp = cv2.phaseCorrelate(a, b, _HANN[key])
    return dx, dy, resp


def _phase_selftest():
    rng = np.random.default_rng(1)
    a = cv2.GaussianBlur(rng.random((256, 256)).astype(np.float32), (0, 0), 2)
    b = np.roll(a, (2, 3), axis=(0, 1))  # content moved 3 right, 2 down
    dx, dy, _ = _phase(a, b)
    if abs(dx - 3) > 0.2 or abs(dy - 2) > 0.2:
        raise SystemExit(f"phase correlation sign convention is not the one assumed ({dx:.2f}, {dy:.2f})")


def fit_frame(ref_l: np.ndarray, cur_l: np.ndarray, wins) -> tuple:
    """The affine map G (2x3) taking a reference pixel to where the same thing is in `cur`, and the
    RMS of the windows' shifts about the fit (px)."""
    pts, ds, ws = [], [], []
    for x, y, w, h in wins:
        dx, dy, resp = _phase(ref_l[y:y + h, x:x + w], cur_l[y:y + h, x:x + w])
        pts.append((x + w / 2, y + h / 2))
        ds.append((dx, dy))
        ws.append(max(resp, 1e-3))
    pts, ds, ws = np.array(pts), np.array(ds), np.array(ws)
    A = np.c_[pts, np.ones(len(pts))]
    keep = np.ones(len(pts), bool)
    for _ in range(3):  # drop windows that disagree with the rest (a bird, a flag), refit
        sw = np.sqrt(ws[keep])[:, None]
        P, *_ = np.linalg.lstsq(A[keep] * sw, ds[keep] * sw, rcond=None)
        res = np.linalg.norm(A @ P - ds, axis=1)
        lim = max(0.15, 3 * np.median(res[keep]))
        new = res <= lim
        if new.sum() < 8 or (new == keep).all():
            break
        keep = new
    rms = float(np.sqrt(np.mean(res[keep] ** 2)))
    G = np.array([[1 + P[0, 0], P[1, 0], P[2, 0]], [P[0, 1], 1 + P[1, 1], P[2, 1]]])
    shift_mid = A.mean(0) @ P
    return G, rms, int(keep.sum()), (float(shift_mid[0]), float(shift_mid[1]))


# --- tone -------------------------------------------------------------------------------------


def cdf_lut(cur: np.ndarray, ref: np.ndarray) -> np.ndarray:
    """256-entry table taking cur's values to ref's, by matching cumulative histograms of the same pixels."""
    hc = np.bincount(cur.ravel(), minlength=256).astype(np.float64)
    hr = np.bincount(ref.ravel(), minlength=256).astype(np.float64)
    cc, cr = np.cumsum(hc) / hc.sum(), np.cumsum(hr) / hr.sum()
    lut = np.interp(cc, cr, np.arange(256))
    # a value cur never takes: carry the nearest measured slope instead of a flat step
    seen = hc > 0
    lut = np.interp(np.arange(256), np.flatnonzero(seen), lut[seen])
    return np.clip(np.maximum.accumulate(lut), 0, 255)


def apply_lut(img: np.ndarray, luts) -> np.ndarray:
    out = np.empty_like(img)
    for c in range(3):
        # dither the rounding so a stretched table leaves no banding in smooth water
        f = luts[c][img[..., c]]
        noise = np.random.default_rng(c).random(f.shape, dtype=np.float32) - 0.5
        out[..., c] = np.clip(np.rint(f + noise), 0, 255).astype(np.uint8)
    return out


# --- warp -------------------------------------------------------------------------------------


def warp_to_final(rgb: np.ndarray, G: np.ndarray, H: np.ndarray, final_size, out_size) -> np.ndarray:
    """`rgb` (a frame) drawn in the finished photograph's frame, then reduced to out_size."""
    fw, fh = final_size
    G3 = np.vstack([G, [0, 0, 1]])
    M = G3 @ np.linalg.inv(H)  # final pixel -> reference pixel -> this frame's pixel
    big = cv2.warpPerspective(rgb, M, (fw, fh), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP,
                              borderMode=cv2.BORDER_REPLICATE)
    return np.asarray(Image.fromarray(big).resize(out_size, Image.Resampling.LANCZOS))


def edges(rgb: np.ndarray) -> np.ndarray:
    g = cv2.GaussianBlur(luma(rgb), (0, 0), 1.2)
    return cv2.magnitude(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))


def residual_to_final(mean_out: np.ndarray, final_out: np.ndarray, band_top: int) -> dict:
    """Shift left between the all-frames mean and the finished photograph, in windows over the land, in
    output px. Edge images, because the two are graded differently."""
    h, w = mean_out.shape[:2]
    ea, eb = edges(mean_out), edges(final_out)
    ww, wh = 512, 384
    out = []
    for y in np.linspace(40, band_top - wh - 20, 3).round().astype(int):
        for x in np.linspace(40, w - ww - 40, 6).round().astype(int):
            dx, dy, resp = _phase(ea[y:y + wh, x:x + ww], eb[y:y + wh, x:x + ww])
            out.append({"x": int(x + ww // 2), "y": int(y + wh // 2), "dx": round(dx, 3), "dy": round(dy, 3),
                        "response": round(resp, 3)})
    good = [o for o in out if o["response"] > 0.08]
    mags = [float(np.hypot(o["dx"], o["dy"])) for o in good]
    return {"windows": out, "used": len(good), "median_px": round(float(np.median(mags)), 3) if mags else None,
            "max_px": round(max(mags), 3) if mags else None}


# --- the cache of warped frames ---------------------------------------------------------------


def build_cache(work: Path, ordered, info, final_path: Path, force: bool) -> dict:
    """Warp every frame into the final's crop; keep the rows from CACHE_TOP down as .npy, frame 1 and the
    all-frames mean whole. Returns the record of what was measured."""
    rec_file = work / "cache.json"
    sig = hashlib.sha256("|".join([VERSION, str(OUT_W), str(CACHE_TOP), str(REF_INDEX)]
                                  + [f"{f.name}:{f.stat().st_size}:{f.stat().st_mtime_ns}" for f in ordered]
                                  + [f"{final_path.stat().st_size}:{final_path.stat().st_mtime_ns}"]).encode()).hexdigest()
    if not force and rec_file.is_file():
        rec = json.loads(rec_file.read_text())
        if rec.get("sig") == sig and all((work / f"band-{i + 1:02d}.npy").is_file() for i in range(len(ordered))):
            print(f"cache: {work} is current")
            return rec
    work.mkdir(parents=True, exist_ok=True)
    _phase_selftest()
    final = load_rgb(final_path)
    fh, fw = final.shape[:2]
    out_size = (OUT_W, round(fh * OUT_W / fw))
    ref = load_rgb(ordered[REF_INDEX])
    ref_l = luma(ref)
    wins = land_windows(ref.shape[1], ref.shape[0])
    H, inliers, matches, rms = register.homography(ref, final)
    print(f"reference frame onto the final: {inliers} inliers of {matches}, RMS {rms:.2f} px (final px)")
    print("  H =", np.round(H, 6).tolist())
    ref_out = warp_to_final(ref, np.array([[1.0, 0, 0], [0, 1.0, 0]]), H, (fw, fh), out_size)
    land = slice(40, BAND_TOP - 40)
    ref_land_mean = ref_out[land].reshape(-1, 3).mean(0)

    def one(i):
        rgb = load_rgb(ordered[i])
        if i == REF_INDEX:
            G, res, used, mid = np.array([[1.0, 0, 0], [0, 1.0, 0]]), 0.0, len(wins), (0.0, 0.0)
        else:
            G, res, used, mid = fit_frame(ref_l, luma(rgb), wins)
        out = warp_to_final(rgb, G, H, (fw, fh), out_size)
        ratio = float((out[land].reshape(-1, 3).mean(0) / ref_land_mean).mean())
        matched = abs(ratio - 1) > TONE_TOLERANCE
        if matched:
            out = apply_lut(out, [cdf_lut(out[land][..., c], ref_out[land][..., c]) for c in range(3)])
        after = float((out[land].reshape(-1, 3).mean(0) / ref_land_mean).mean())
        return i, out, {"frame": i + 1, "file": ordered[i].name, "shift_px": [round(mid[0], 3), round(mid[1], 3)],
                        "fit_rms_px": round(res, 3), "windows_used": used, "land_ratio": round(ratio, 4),
                        "tone_matched": matched, "land_ratio_after": round(after, 4)}

    n = len(ordered)
    acc = np.zeros((out_size[1], out_size[0], 3), np.float64)
    l1 = np.zeros((out_size[1], out_size[0]), np.float64)  # for the map of where the frames differ
    l2 = np.zeros_like(l1)
    frames_rec = [None] * n
    with ThreadPoolExecutor(max_workers=6) as pool:
        for i, out, r in pool.map(one, range(n)):
            np.save(work / f"band-{i + 1:02d}.npy", out[CACHE_TOP:])
            if i == 0:
                np.save(work / "scene-01.npy", out)
            acc += out
            g = luma(out).astype(np.float64)
            l1 += g
            l2 += g * g
            frames_rec[i] = r
            print(f"  frame {r['frame']:2d}: shift {r['shift_px']}, fit rms {r['fit_rms_px']}, "
                  f"land {r['land_ratio']}{' -> ' + str(r['land_ratio_after']) + ' (tone-matched)' if r['tone_matched'] else ''}")
    mean_all = np.clip(np.rint(acc / n), 0, 255).astype(np.uint8)
    np.save(work / "mean-all.npy", mean_all)
    np.save(work / "std-all.npy", np.sqrt(np.maximum(l2 / n - (l1 / n) ** 2, 0)).astype(np.float32))
    final_out = np.asarray(Image.fromarray(final).resize(out_size, Image.Resampling.LANCZOS))
    np.save(work / "final.npy", final_out)
    resid = residual_to_final(mean_all, final_out, BAND_TOP)
    print(f"all-frames mean against the final, land windows: median {resid['median_px']} px, max {resid['max_px']} px "
          f"({resid['used']} of {len(resid['windows'])} windows)")
    rec = {"sig": sig, "out": list(out_size), "final_px": [fw, fh], "frame_px": [ref.shape[1], ref.shape[0]],
           "homography": {"H": np.round(H, 8).tolist(), "inliers": inliers, "matches": matches, "rms_px": round(rms, 3)},
           "frames": frames_rec, "residual_to_final": resid}
    rec_file.write_text(json.dumps(rec, indent=1))
    return rec


def band(work: Path, i: int) -> np.ndarray:
    return np.load(work / f"band-{i:02d}.npy", mmap_mode="r")


# --- measurements on the warped frames --------------------------------------------------------


def measure(work: Path, n: int) -> dict:
    """Where the frames differ (so the band can be checked), and how alike the ripples of consecutive frames
    are: the correlation of frame i's and frame i+1's difference from the all-frames mean, over the water, at
    output resolution, for each pair in playing order (68 back to 1 last). The page keeps the ripples'
    contrast level through a crossfade with it."""
    top = BAND_TOP - CACHE_TOP
    mean = luma(np.load(work / "mean-all.npy")[BAND_TOP:])
    water = slice(48, None)  # below the feather and the waterline's docks

    def dev(i):
        d = luma(np.asarray(band(work, i)[top:]))[water] - mean[water]
        return d - d.mean()

    def corr(a, b):
        return float((a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum()))

    devs = [dev(i) for i in range(1, n + 1)]
    pair = [corr(devs[i], devs[(i + 1) % n]) for i in range(n)]
    lag2 = [corr(devs[i], devs[i + 2]) for i in range(n - 2)]
    rms = float(np.sqrt(np.mean([float((d * d).mean()) for d in devs])))
    std = np.load(work / "std-all.npy")
    rows = cv2.blur(std, (9, 1)).mean(1)
    first = next((int(y) for y in range(CACHE_TOP, len(rows) - 8) if rows[y:y + 8].min() > 3.0), None)
    return {"first_changing_row": first,
            "row_std_at_band_top": round(float(rows[BAND_TOP:BAND_TOP + 28].max()), 2),
            "ripple_correlation": [round(c, 3) for c in pair],
            "ripple_correlation_lag1_median": round(float(np.median(pair)), 3),
            "ripple_correlation_lag2_median": round(float(np.median(lag2)), 3),
            "ripple_rms": round(rms, 2)}


# --- encode -----------------------------------------------------------------------------------


def save_avif(arr: np.ndarray, path: Path, quality: int, subsampling: str = "4:2:0") -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr).save(path, "AVIF", quality=quality, speed=AVIF_SPEED, subsampling=subsampling)
    return path.stat().st_size


def encode(work: Path, rec: dict, ordered, info, out_dir: Path) -> dict:
    n = len(ordered)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / ".gitignore").write_text("*\n")
    top = BAND_TOP - CACHE_TOP
    sizes = {}
    scene = np.load(work / "scene-01.npy")
    sizes["scene-01.avif"] = save_avif(scene, out_dir / "scene-01.avif", Q_SCENE)
    sizes["final.avif"] = save_avif(np.load(work / "final.npy"), out_dir / "final.avif", Q_FINAL)

    def water(i):
        return i, save_avif(np.ascontiguousarray(band(work, i)[top:]), out_dir / "water" / f"{i:02d}.avif", Q_WATER)

    with ThreadPoolExecutor(max_workers=6) as pool:
        for i, size in pool.map(water, range(1, n + 1)):
            sizes[f"water/{i:02d}.avif"] = size
    acc = None
    for i in range(1, n + 1):
        b = np.asarray(band(work, i)[top:], np.float64)
        acc = b if acc is None else acc + b
        if i in LADDER:
            m = np.clip(np.rint(acc / i), 0, 255).astype(np.uint8)
            sizes[f"mean/{i}.avif"] = save_avif(m, out_dir / "mean" / f"{i}.avif", Q_MEAN)
    shutters = [float(info[f]["exposure_time"]) for f in ordered]
    total = sum(sizes.values())
    measured = measure(work, n)
    first = measured["first_changing_row"]
    if first is None or first < BAND_TOP + FEATHER_ROWS:
        raise SystemExit(f"the frames differ from row {first}, inside the band's feather (BAND_TOP {BAND_TOP} + {FEATHER_ROWS}); "
                         "move BAND_TOP up and set bandTop in the page's module to match")
    manifest = {
        "$comment": "Written by pipeline/high_places_still.py; do not edit by hand.",
        "version": VERSION, "url": URL, "width": rec["out"][0], "height": rec["out"][1],
        "band_top": BAND_TOP, "band_height": rec["out"][1] - BAND_TOP,
        "frames": n, "ladder": list(LADDER),
        "shutter_s": shutters, "exposure_total_s": round(sum(shutters), 3),
        "first_frame_camera_clock": info[ordered[0]].get("dto"), "last_frame_camera_clock": info[ordered[-1]].get("dto"),
        "tone_matched_frames": [r["frame"] for r in rec["frames"] if r["tone_matched"]],
        "registration": {"frame_to_frame_rms_px_max": max(r["fit_rms_px"] for r in rec["frames"]),
                         "frame_shift_px_max": round(max(float(np.hypot(*r["shift_px"])) for r in rec["frames"]), 3),
                         "reference_to_final": rec["homography"], "mean_to_final_residual": {
                             k: rec["residual_to_final"][k] for k in ("median_px", "max_px", "used")}},
        "measured": measured,
        "bytes": sizes, "bytes_total": total,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    return manifest


def print_ts(m: dict) -> None:
    cum, s = [], 0.0
    for x in m["shutter_s"]:
        s += x
        cum.append(round(s, 3))
    print("// Printed by `pipeline/high_places_still.py --print-ts`; paste over the block in _high-places-still.ts.")
    print(f"export const STILL = {{\n  base: '{m['url']}',\n  v: '{m['version']}',\n  w: {m['width']},\n  h: {m['height']},\n"
          f"  bandTop: {m['band_top']},\n  frames: {m['frames']},\n  ladder: {json.dumps(m['ladder'])},\n"
          f"  rho: {json.dumps(m['measured']['ripple_correlation'])},\n  open: {json.dumps(cum)},\n}} as const;")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--work", type=Path, default=paths.DEFAULT_CACHE_DIR / "high-places-still",
                    help="where the warped frames are cached (about 800 MB)")
    ap.add_argument("--out", type=Path, default=OUT_DIR)
    ap.add_argument("--force", action="store_true", help="re-warp even when the cache is current")
    ap.add_argument("--cache-only", action="store_true", help="warp and measure, write no image")
    ap.add_argument("--print-ts", action="store_true", help="print the constants for the page's module")
    args = ap.parse_args(argv)
    ordered, info, final = frames_and_final()
    rec = build_cache(args.work, ordered, info, final, args.force)
    if args.cache_only:
        m = measure(args.work, len(ordered))
        print(json.dumps({k: v for k, v in m.items() if k != "ripple_correlation"}, indent=1))
        return 0
    m = encode(args.work, rec, ordered, info, args.out)
    print(f"wrote {len(m['bytes'])} images, {m['bytes_total'] / 1e6:.2f} MB, to {args.out}")
    shown = {k: m[k] for k in ("registration", "tone_matched_frames")}
    shown["measured"] = {k: v for k, v in m["measured"].items() if k != "ripple_correlation"}
    print(json.dumps(shown, indent=1))
    if args.print_ts:
        print_ts(m)
    return 0


if __name__ == "__main__":
    sys.exit(main())
