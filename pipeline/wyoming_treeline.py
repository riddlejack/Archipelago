"""Where he stood on the sage flat on 11 August 2025, from the first tree row in his photographs; and what those trees are.

CLI (offline; reads the survey that pipeline/wyoming_survey.py made and the solved poses):

    pipeline/.venv/bin/python -m pipeline.wyoming_treeline surface   the 1 m ground-and-canopy grid (cached, 92 MB)
    pipeline/.venv/bin/python -m pipeline.wyoming_treeline rows      the first tree row in each of the four photographs
    pipeline/.venv/bin/python -m pipeline.wyoming_treeline solve     each eye from its row; writes data/seats.json
    pipeline/.venv/bin/python -m pipeline.wyoming_treeline frame     the check sheet (his rows, the lidar's from the eye)
    pipeline/.venv/bin/python -m pipeline.wyoming_treeline all       the four in order

WHY. The far skyline (pipeline/wyoming_island_poses.py) fixes each frame's heading, pitch, roll and lens to a tenth
of a degree, but leaves the eye loose along the line of sight (010's region is 552 x 413 m): the range is 20 km off.
The NEAR silhouette is not loose: the first tree row stands 20 m to 1.6 km out, and its angle changes with every
metre the eye moves. So, for a candidate eye, the 2022 lidar surface (the 1 m bare earth plus the 0.5 m height
model, max-pooled) gives the highest elevation angle along each column's bearing; that row, through the frame's
pose, is compared with the first tree row measured in his photograph. The eye is the candidate with the least mean
absolute difference (each column's difference capped at 40 px, so a column the lidar and the photograph disagree
on, a tree felled since 2022 or a rider, cannot steer it). Grid 20 m over the flat, then 4 m round the best.
Candidates inside a crown (canopy over 1.5 m at the eye) are skipped: he was on horseback in the open.
The pose's heading, pitch, roll and lens are kept from poses.json; the eye is 2.4 m over the ground (on a horse).

THE FRAME. East, north, up metres from the ranch gate (record.json `frame`). `up` carries the Earth's curvature
(wyoming_creek.up_of), so the angle from the eye is atan((up - eye) / d) with no curvature term added; refraction's
lift (0.13 d^2 / 2R) is under 3 cm inside 2 km and is left out.

THE ROWS (`rows`). Per column (every 8 px of the 2200 px rendition), from the band's top down, the first pixel that
is vegetation over sky: green over blue by more than 6, or darker than 95 of 255 (a shaded crown, a dark conifer),
as a 5 px box filter's share over 0.6. Columns a rider, a horse or a hat covers are masked by hand (SEATS[..]
["masks"], each with why).

THE CHECK (`solve`, in seats.json `far_skyline`): at the solved eye, with the pose's heading, pitch and roll kept,
the photograph's far skyline (wyoming_island_poses.photo_skyline) against the 10 m model's from there, in the
skyline solve's own truncated RMS; and the heading and pitch the skyline asks for at that eye (a fit of those two
alone), so a reader sees what keeping the pose costs.

THE CLASSES of those trees (labels from his 007 and 008, a lidar-structure rule) are not built yet: see
wyoming-log.md, the second lead's running notes.

Outputs:
    site/src/islands/wyoming/data/seats.json          the four eyes (creek.ts reads 007 and 008 as ?view=treeline, trail)
    pipeline/terrain_cache/source/wyoming-creek/      treeline-surface.npz, rows-<id>.npy
    docs/photography-run/islands/frames/wyoming-treeline-2026-10-08c-seats.jpg   the check sheet
"""

import argparse
import json
import math
import sys
import time

import numpy as np
from PIL import Image, ImageDraw

from . import paths
from . import wyoming_survey as ws

REPO = paths.REPO_ROOT
CACHE = paths.PIPELINE_DIR / "terrain_cache" / "source" / "wyoming-creek"
SURFACE = CACHE / "treeline-surface.npz"
POSES = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "poses.json"
SEATS_JSON = REPO / "site" / "src" / "islands" / "wyoming" / "data" / "seats.json"
PHOTOS = REPO / "site" / "public" / "photos"
FRAMES = REPO / "docs" / "photography-run" / "islands" / "frames"
SHEET_JPG = FRAMES / "wyoming-treeline-2026-10-08c-seats.jpg"

BOX = (-1500.0, 2600.0, -1600.0, 1200.0)   # west, east, south, north of the surface grid (m, gate frame), 1 m cells
EYE_M = 2.4                                # on a horse
CAP_PX = 40.0                              # a column's difference is capped here
IN_CROWN_M = 1.5                           # a candidate eye under canopy this tall is skipped
COARSE = dict(east=(0.0, 2300.0), north=(-1300.0, 1000.0), step=20.0)
FINE = dict(half=60.0, step=4.0, seeds=4)   # the fine grid round each of the best `seeds` coarse minima (40 m apart)
NEAR_BEST = 1.10                           # the region: eyes on the fine grid within 10 % of the best

# The four 11 August frames on the flat (poses.json slugs). rows: the band searched for the first tree row; masks:
# columns (inclusive pixel ranges) a rider, a horse or a hat covers, with why; every second measured column is used.
SEATS = {
    "flat": dict(id="wyoming-20250811-010", rows=(520, 1000),
                 masks=[(856, 1030, "the far rider: white hat, head and shoulders"),
                        (1224, 1262, "the near rider's hat brim, left"),
                        (1456, 1640, "the near rider's hat crown and brim, right")]),
    "moran": dict(id="wyoming-20250811-011", rows=(250, 600),
                  masks=[(1328, 1584, "the near rider's hat"),
                         (1616, 2200, "the willow leaves and the near rider at the right")]),
    "treeline": dict(id="wyoming-20250811-007", rows=(500, 1000), masks=[]),
    "trail": dict(id="wyoming-20250811-008", rows=(60, 1000), masks=[]),
}
ORDER = ("treeline", "trail", "flat", "moran")


def log(*a):
    print(*a, flush=True)


def pose_x(slug):
    """The pose of a flat frame from poses.json: [heading, pitch, roll, focal, ppx, ppy] and the frame's record."""
    P = json.loads(POSES.read_text())
    f = next(x for x in P["frames"] if x.get("slug") == slug)
    return [f["heading_deg"], f["pitch_deg"], f["roll_deg"], f["focal_px"], *f["principal_point_px"]], f


def photo(fid):
    return np.asarray(Image.open(PHOTOS / fid / "2200.webp").convert("RGB")).astype(np.float32)


def veg_mask(im):
    """Vegetation over sky: green over blue by more than 6, or darker than 95, as a 5 px box's share over 0.6."""
    from scipy import ndimage as ndi
    R, G, B = im[..., 0], im[..., 1], im[..., 2]
    return ndi.uniform_filter((((G - B) > 6) | ((R + G + B) / 3 < 95)).astype(np.float32), 5) > 0.6


# ---------------------------------------------------------------- the surface

class Surface:
    """The 1 m grid: `ground` (bare earth, up) and `veg` (the 0.5 m height model max-pooled, nearest at 1 m)."""

    def __init__(self):
        if not SURFACE.exists():
            build_surface()
        z = np.load(SURFACE)
        self.G, self.V = z["ground"], z["veg"]
        self.W0, self.E1, self.S0, self.N1 = (float(v) for v in z["box"])
        self.top = self.G + self.V

    def ij(self, e, n):
        i = np.clip((self.N1 - np.asarray(n)).astype(int), 0, self.G.shape[0] - 1)
        j = np.clip((np.asarray(e) - self.W0).astype(int), 0, self.G.shape[1] - 1)
        return i, j

    def inside(self, e, n, pad=0.0):
        return (self.W0 + pad < e < self.E1 - pad) and (self.S0 + pad < n < self.N1 - pad)

    def ground(self, e, n):
        i, j = self.ij(e, n)
        return self.G[i, j]

    def canopy(self, e, n):
        i, j = self.ij(e, n)
        return self.V[i, j]

    def silhouette(self, e, n, az, d, eye_m=EYE_M):
        """The highest elevation angle (degrees) along each bearing `az` over distances `d`, and its distance."""
        eye = self.ground(e, n) + eye_m
        sa, ca = np.sin(np.radians(az)), np.cos(np.radians(az))
        PE, PN = e + d[None, :] * sa[:, None], n + d[None, :] * ca[:, None]
        i, j = self.ij(PE, PN)
        ok = (self.N1 - PN >= 0) & (self.N1 - PN < self.G.shape[0]) & (PE - self.W0 >= 0) & (PE - self.W0 < self.G.shape[1])
        h = np.where(ok, self.top[i, j], -1e3)
        ang = np.degrees(np.arctan((h - eye) / d[None, :]))
        k = ang.argmax(1)
        return ang[np.arange(len(az)), k], d[k], (PE[np.arange(len(az)), k], PN[np.arange(len(az)), k])


def build_surface():
    import rasterio
    from rasterio.windows import Window
    from scipy import ndimage as ndi
    from scipy.ndimage import map_coordinates
    from .wyoming_creek import survey_doc, up_of
    W0, E1, S0, N1 = BOX
    e = np.arange(W0, E1, 1.0) + 0.5
    n = np.arange(N1, S0, -1.0) - 0.5
    E, N = np.meshgrid(e, n)
    dem = ws.Raster("dem-1m.tif")
    h = np.empty(E.shape, np.float32)
    for i in range(0, E.shape[0], 400):
        h[i:i + 400] = dem.sample(E[i:i + 400].ravel(), N[i:i + 400].ravel(), None, order=1)[0].reshape(-1, E.shape[1])
    chm = ws.Raster("chm-0.5m.tif")
    c, r = chm.to(E.ravel(), N.ravel(), h.ravel())
    c0, r0 = int(np.nanmin(c)) - 3, int(np.nanmin(r)) - 3
    c1, r1 = int(np.nanmax(c)) + 3, int(np.nanmax(r)) + 3
    a = chm.ds.read(1, window=Window(c0, r0, c1 - c0, r1 - r0)).astype(np.float32)
    a[a < -100] = 0
    a = ndi.maximum_filter(np.maximum(a, 0), size=2)
    v = map_coordinates(a, [r - r0 - 0.5, c - c0 - 0.5], order=0, mode="constant", cval=0).reshape(E.shape)
    up = up_of(h.astype(np.float64), E, N, survey_doc("dem-1m.tif")).astype(np.float32)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez(SURFACE, ground=up, veg=v.astype(np.float32), box=np.array(BOX))
    log(f"surface: {E.shape[1]} x {E.shape[0]} m, ground up {np.nanmin(up):.1f} to {np.nanmax(up):.1f}, "
        f"no data {np.isnan(up).mean():.4f}, canopy to {v.max():.1f} m -> {SURFACE}")


# ---------------------------------------------------------------- the rows in his photographs

def measure_rows(slug):
    c = SEATS[slug]
    im = photo(c["id"])
    veg = veg_mask(im)
    r0, r1 = c["rows"]
    cols = np.arange(4, im.shape[1], 8)
    top = np.full(len(cols), np.nan)
    for k, col in enumerate(cols):
        v = veg[r0:r1, col]
        j = int(np.argmax(v))
        if v[j]:
            top[k] = r0 + j
    for a, b, _why in c["masks"]:
        top[(cols >= a) & (cols <= b)] = np.nan
    return cols, top


def rows(args=None):
    CACHE.mkdir(parents=True, exist_ok=True)
    for slug in ORDER:
        cols, top = measure_rows(slug)
        np.save(CACHE / f"rows-{SEATS[slug]['id']}.npy", np.stack([cols, top]))
        log(f"rows: {slug} ({SEATS[slug]['id']}): {int(np.isfinite(top).sum())} of {len(cols)} columns, "
            f"rows {np.nanmin(top):.0f} to {np.nanmax(top):.0f}")


def load_rows(slug):
    p = CACHE / f"rows-{SEATS[slug]['id']}.npy"
    if not p.exists():
        rows()
    return np.load(p)


# ---------------------------------------------------------------- the solve

DIST = np.concatenate([np.arange(6.0, 100.0, 1.0), np.geomspace(100.0, 3000.0, 340)])


def residual_px(S, x, e, n, az, top):
    from .wyoming_island_poses import dir_to_pix
    a, _, _ = S.silhouette(e, n, az, DIST)
    _, v, _ = dir_to_pix(x, az, a)
    return v - top


def score_grid(S, x, az, top, es, ns):
    M = np.full((len(ns), len(es)), np.nan)
    for a_, n in enumerate(ns):
        for b_, e in enumerate(es):
            if not S.inside(e, n, 50) or S.canopy(e, n) > IN_CROWN_M:
                continue
            M[a_, b_] = np.mean(np.minimum(np.abs(residual_px(S, x, e, n, az, top)), CAP_PX))
    return M


def best(M, es, ns):
    k = int(np.nanargmin(M))
    a, b = divmod(k, len(es))
    return float(es[b]), float(ns[a]), float(M[a, b])


def far_skyline(slug, x, e, n, eye_up):
    """The photograph's far skyline against the 10 m model's from (e, n), the pose kept; and the heading and pitch
    the skyline asks for there."""
    from . import wyoming_island_poses as wp
    P = json.loads(POSES.read_text())
    gate = P["gate"]
    lat, lon = wp.offset(gate["lat"], gate["lon"], e, n)
    c = wp.FRAMES[slug]
    pts, _lab, _im = wp.photo_skyline(slug)
    m = wp.model_skyline(lat, lon, c["eye_m"], c["sector"], 0.02, "mid", c["d_max"])
    T = c["width"] * wp.TRUNC_FRAC
    kept = wp.residuals(np.array(x, float), pts, m)
    lo, hi = [-wp.INF, -60, -15, 0, 0, 0], [wp.INF, 60, 15, 1e5, 1e5, 1e5]
    xf, ef = wp.fit_camera(pts, m, np.array(x, float), [1, 1, 0, 0, 0, 0], lo, hi)
    return {
        "columns": int(len(pts)),
        "kept_pose_truncated_rms_px": round(wp.trunc_rms(kept, T), 2),
        "kept_pose_median_abs_px": round(float(np.median(np.abs(kept))), 2),
        "refit_heading_deg": round(float(xf[0]), 3), "refit_pitch_deg": round(float(xf[1]), 3),
        "refit_truncated_rms_px": round(wp.trunc_rms(ef, T), 2),
        "what": ("his far skyline (the range, 20 km off) against the 10 m model's from this eye: with the pose's heading, "
                 "pitch and roll kept, and with heading and pitch refitted here (roll and lens held); truncated at "
                 f"{T:.0f} px as the skyline solve is"),
    }


def solve(args=None):
    from .wyoming_island_poses import pix_to_dir
    S = Surface()
    out = {}
    for slug in ORDER:
        t = time.time()
        x, f = pose_x(slug)
        cols, top = load_rows(slug)
        ok = np.isfinite(top)
        cu, tu = cols[ok][::2], top[ok][::2]
        az, _ = pix_to_dir(x, cu, tu)
        es = np.arange(COARSE["east"][0], COARSE["east"][1], COARSE["step"])
        ns = np.arange(COARSE["north"][0], COARSE["north"][1], COARSE["step"])
        Mc = score_grid(S, x, az, tu, es, ns)
        e0, n0, s0 = best(Mc, es, ns)
        seeds, flat = [], np.argsort(np.where(np.isfinite(Mc), Mc, 1e9).ravel())
        for k in flat:
            a_, b_ = divmod(int(k), len(es))
            if all(math.hypot(es[b_] - p[0], ns[a_] - p[1]) >= 40 for p in seeds):
                seeds.append((float(es[b_]), float(ns[a_])))
            if len(seeds) == FINE["seeds"]:
                break
        tries = []
        for se, sn in seeds:
            fe = np.arange(se - FINE["half"], se + FINE["half"] + 1, FINE["step"])
            fn = np.arange(sn - FINE["half"], sn + FINE["half"] + 1, FINE["step"])
            Mf = score_grid(S, x, az, tu, fe, fn)
            tries.append((best(Mf, fe, fn), Mf, fe, fn))
        (e1, n1, s1), Mf, fe, fn = min(tries, key=lambda t: t[0][2])
        near = np.isfinite(Mf) & (Mf <= s1 * NEAR_BEST)
        EE, NN = np.meshgrid(fe, fn)
        res = residual_px(S, x, e1, n1, az, tu)
        a, dist, (he, hn) = S.silhouette(e1, n1, az, DIST)
        sk = f["from_gate"]
        at_sky = (float(np.mean(np.minimum(np.abs(residual_px(S, x, sk["east_m"], sk["north_m"], az, tu)), CAP_PX)))
                  if S.canopy(sk["east_m"], sk["north_m"]) <= IN_CROWN_M else None)
        ground = float(S.ground(e1, n1))
        log(f"solve: {slug} coarse ({e0:.0f}, {n0:.0f}) {s0:.2f}; fine ({e1:.0f}, {n1:.0f}) {s1:.2f} px over {len(cu)} columns; "
            f"skyline's eye ({sk['east_m']}, {sk['north_m']}) scores {at_sky if at_sky is None else round(at_sky, 1)} ({time.time() - t:.0f} s)")
        fs = far_skyline(slug, x, e1, n1, ground + EYE_M)
        log(f"       far skyline at the seat: kept pose {fs['kept_pose_truncated_rms_px']} px; refit heading "
            f"{fs['refit_heading_deg']} (pose {x[0]:.3f}), pitch {fs['refit_pitch_deg']} (pose {x[1]:.3f}), {fs['refit_truncated_rms_px']} px")
        out[slug] = {
            "id": f["id"], "title": f["title"],
            "eye": {"east_m": e1, "north_m": n1, "ground_up_m": round(ground, 2), "eye_up_m": round(ground + EYE_M, 2),
                    "eye_height_m": EYE_M},
            "pose_kept": {"heading_deg": x[0], "pitch_deg": x[1], "roll_deg": x[2], "focal_px": x[3],
                          "principal_point_px": [x[4], x[5]], "from": "poses.json (the far skyline's solve)"},
            "residual": {"mean_abs_px_capped": round(s1, 2), "cap_px": CAP_PX,
                         "median_abs_px": round(float(np.median(np.abs(res))), 2),
                         "within_10px": round(float(np.mean(np.abs(res) <= 10)), 3)},
            "columns": {"used": int(len(cu)), "measured": int(ok.sum()), "of": int(len(cols)), "every_px": 16,
                        "rows_band": list(SEATS[slug]["rows"]),
                        "masks": [{"from": a_, "to": b_, "why": w} for a_, b_, w in SEATS[slug]["masks"]]},
            "region": {"what": f"fine-grid eyes within {int((NEAR_BEST - 1) * 100)} % of the best",
                       "count": int(near.sum()),
                       "east_m": [float(EE[near].min()), float(EE[near].max())],
                       "north_m": [float(NN[near].min()), float(NN[near].max())]},
            "evidence": {
                "tree_row_distance_m_percentiles_10_50_90": [round(float(v), 0) for v in np.percentile(dist, [10, 50, 90])],
                "coarse": {"east_m": e0, "north_m": n0, "score_px": round(s0, 2)},
                "fine_seeds": [{"east_m": t[0][0], "north_m": t[0][1], "score_px": round(t[0][2], 2)} for t in tries],
                "skyline_eye": {"east_m": sk["east_m"], "north_m": sk["north_m"],
                                "score_px": None if at_sky is None else round(at_sky, 2),
                                "moved_m": round(math.hypot(e1 - sk["east_m"], n1 - sk["north_m"]), 0)},
                "far_skyline": fs,
            },
        }
    doc = {
        "$comment": "Written by pipeline/wyoming_treeline.py (its docstring is the method); do not edit by hand.",
        "what": ("Where he stood for the four 11 August 2025 frames on the sage flat: each eye solved from the first tree "
                 "row in his photograph against the 2022 lidar surface (1 m bare earth plus the 0.5 m height model), "
                 "the pose's heading, pitch, roll and lens kept from poses.json."),
        "frame": "east, north, up metres from the ranch gate (record.json frame); up carries the Earth's curvature",
        "creek_cut": "east 1220 to 1640, north -730 to -330 (creek.json cuts.wide): treeline and trail stand inside it; flat and moran do not",
        "seats": out,
    }
    SEATS_JSON.write_text(json.dumps(doc, indent=1) + "\n")
    log(f"solve: wrote {SEATS_JSON}")
    return doc


# ---------------------------------------------------------------- the check sheet

def frame(args=None):
    from .wyoming_island_poses import pix_to_dir, dir_to_pix
    S = Surface()
    doc = json.loads(SEATS_JSON.read_text())
    panels = []
    for slug in ORDER:
        s = doc["seats"][slug]
        x, _f = pose_x(slug)
        e, n = s["eye"]["east_m"], s["eye"]["north_m"]
        im = Image.open(PHOTOS / s["id"] / "2200.webp").convert("RGB")
        W, H = im.size
        cols = np.arange(0, W, 4.0)
        az, _ = pix_to_dir(x, cols, np.full_like(cols, x[5]))
        d = np.concatenate([np.arange(6.0, 100.0, 0.5), np.geomspace(100.0, 3000.0, 600)])
        a, dist, _ = S.silhouette(e, n, az, d)
        _, v, _ = dir_to_pix(x, az, a)
        dr = ImageDraw.Draw(im)
        pc, pt = load_rows(slug)
        for c_, t_ in zip(pc, pt):
            if np.isfinite(t_):
                dr.rectangle([c_ - 3, t_ - 3, c_ + 3, t_ + 3], fill=(255, 0, 0))
        for m in s["columns"]["masks"]:
            dr.rectangle([m["from"], s["columns"]["rows_band"][0], m["to"], s["columns"]["rows_band"][0] + 8], fill=(255, 0, 255))
        dr.line(list(zip(cols, v)), fill=(0, 255, 255), width=4)
        for c_, vv, dd in list(zip(cols, v, dist))[::45]:
            ws._text(dr, (c_, vv - 34), f"{dd:.0f} m", 22, fill=(0, 255, 255), stroke=2)
        lo = int(max(0, np.nanmin(v[np.isfinite(v)]) - 120)) if np.isfinite(v).any() else 0
        lo = min(lo, int(np.nanmin(pt)) - 120) if np.isfinite(pt).any() else lo
        lo = max(0, lo)
        hi = min(H, lo + 640)
        ws._text(dr, (20, lo + 12), f"{s['id'][-3:]} {s['title']}: eye ({e:.0f}, {n:.0f}), "
                 f"{s['residual']['mean_abs_px_capped']} px over {s['columns']['used']} columns. Red his first tree row, "
                 f"cyan the 2022 lidar's from the eye", 26, bold=True, stroke=3)
        panels.append(im.crop((0, lo, W, hi)))
    Wd = 1600
    rs = [p.resize((Wd, int(p.size[1] * Wd / p.size[0]))) for p in panels]
    sheet = Image.new("RGB", (Wd, sum(r.size[1] for r in rs) + 6 * (len(rs) - 1)), (20, 20, 20))
    y = 0
    for r in rs:
        sheet.paste(r, (0, y))
        y += r.size[1] + 6
    FRAMES.mkdir(parents=True, exist_ok=True)
    ws._fit_jpeg(sheet, SHEET_JPG, 1_600_000)
    log(f"frame: {SHEET_JPG}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("step", choices=["surface", "rows", "solve", "frame", "all"])
    a = ap.parse_args(argv)
    steps = {"surface": lambda: build_surface(), "rows": rows, "solve": solve, "frame": frame}
    if a.step == "all":
        for k in ("surface", "rows", "solve", "frame"):
            steps[k]()
    else:
        steps[a.step]()


if __name__ == "__main__":
    main()
