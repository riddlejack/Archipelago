"""Sand to sea island: the road to the lighthouse as the orthophoto shows it, for the road's own mesh (road.ts).

The bake's measured roads (meta.json `roads`, OpenStreetMap moved onto the survey's road bench by one shift for the
whole cape) lie on the asphalt within a metre or two. The 2024 25 cm orthophoto shows the asphalt itself: a cool grey
(sRGB about 142 151 153, blue over red by about 11 levels) against the limestone's neutral grey (blue level with red),
so each metre along a road the asphalt's two edges are found across it, and the run of them, smoothed along the road,
gives the road's own centre and width. Where a pale line (a wall's lit top) runs just past an edge on the side where
the ground falls away, a parapet is marked on that side.

Why a script of its own and not the bake: the orthophoto is read only here (the island cannot read it), the layouts
being added beside t (c, cb) each want their file, and the bake stays as it is. It reads the layout's meta.json and
heights (the bake's) and writes <folder>/road.json.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_road --layout t
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np

from pipeline import island_sand_to_sea as S
from pipeline import island_sand_to_sea_cape as C

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site/public/_islands/sand-to-sea"
STEP = 1.0             # metres between stations along a road
ACROSS = 8.0           # metres either side of the centreline searched for the asphalt's edges
ASPHALT = 6.0          # blue over red (sRGB levels, blurred over 25 cm) above which a pixel is asphalt
WIDTH = (4.4, 7.0)     # the widths kept (the Ma-2210 here is two narrow lanes; parked cars widen what is found)
SHIFT = 2.5            # metres the centre may move off the mapped line
PALE = 12.0            # sRGB levels by which a parapet's lit top stands over the stone past it
DROP = 1.0             # metres the ground 5 m past an edge must fall for a parapet there


def running_median(v, half):
    out = np.full_like(v, np.nan)
    for i in range(len(v)):
        w = v[max(0, i - half):i + half + 1]
        w = w[~np.isnan(w)]
        if len(w) >= max(3, half // 2):
            out[i] = np.median(w)
    return out


def smooth(v, sigma):
    """Gaussian along the road, NaNs filled from their neighbours first (the ends held)."""
    i = np.arange(len(v))
    good = ~np.isnan(v)
    if not good.any():
        return v
    v = np.interp(i, i[good], v[good])
    k = np.arange(-int(3 * sigma), int(3 * sigma) + 1)
    w = np.exp(-0.5 * (k / sigma) ** 2)
    w /= w.sum()
    p = np.pad(v, len(k) // 2, mode="edge")
    return np.convolve(p, w, mode="valid")


def bake(layout="t", log=print):
    import cv2
    import rasterio
    from rasterio.merge import merge
    from pyproj import Transformer

    folder = OUT / layout
    meta = json.loads((folder / "meta.json").read_text())
    lay = S.LAYOUTS[layout]
    frame = S.Frame(lay)
    to_utm = Transformer.from_crs(C.EPSG_GEO, C.EPSG_SHEET, always_xy=True)
    to_geo = Transformer.from_crs(C.EPSG_SHEET, C.EPSG_GEO, always_xy=True)

    def slab_to_utm(xs, zs):
        lon, lat = frame.to_lonlat(np.asarray(xs, float), np.asarray(zs, float))
        return np.array(to_utm.transform(lon, lat))

    def utm_to_slab(E, N):
        lon, lat = to_geo.transform(np.asarray(E, float), np.asarray(N, float))
        return np.array(frame.to_slab(lat, lon))

    roads = [r for r in meta.get("roads", []) if r.get("measured")]
    lines = []
    for r in roads:
        p = np.array(r["points"], float)
        E, N = slab_to_utm(p[:, 0], p[:, 1])
        Q = np.stack([E, N], 1)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(Q, axis=0).T))])
        n = max(2, int(round(s[-1] / STEP)) + 1)
        si = np.linspace(0, s[-1], n)
        lines.append((r, np.stack([np.interp(si, s, Q[:, 0]), np.interp(si, s, Q[:, 1])], 1), np.interp(si, s, p[:, 2])))
    allq = np.concatenate([q for _, q, _ in lines])
    box = (allq[:, 0].min() - ACROSS - 2, allq[:, 1].min() - ACROSS - 2, allq[:, 0].max() + ACROSS + 2, allq[:, 1].max() + ACROSS + 2)
    files = sorted(C.ORTHO_DIR.glob("pnoa2024-25cm-*.tif"))
    ds = [rasterio.open(f) for f in files]
    try:
        arr, tr = merge(ds, bounds=box, res=0.25, nodata=0)
    finally:
        for d in ds:
            d.close()
    rgb = np.moveaxis(arr[:3], 0, -1).astype(np.float32)
    br = cv2.GaussianBlur(rgb[..., 2] - rgb[..., 0], (0, 0), 1.0)
    hole = rgb.sum(-1) == 0

    lum = cv2.GaussianBlur(rgb.mean(-1), (0, 0), 0.5)
    # the bake's 2 m heights (row 0 the far edge, z = W; column 0 x = 0)
    hj = json.loads((folder / "heights.json").read_text())
    hraw = np.fromfile(folder / "heights.bin", "<u2").reshape(hj["height"], hj["width"]).astype(np.float32)
    hgt = (hj["min_m"] + hraw / 65535.0 * (hj["max_m"] - hj["min_m"])).astype(np.float32)
    cell = meta["size"]["L"] / (hj["width"] - 1)

    def at(img, E, N, fill=np.nan):
        c = ((np.asarray(E) - tr.c) / 0.25 - 0.5).astype(np.float32)
        rr = ((tr.f - np.asarray(N)) / 0.25 - 0.5).astype(np.float32)
        return cv2.remap(img, c.reshape(1, -1), rr.reshape(1, -1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=fill)[0]

    def height(xs, zs):
        c = (np.asarray(xs) / cell).astype(np.float32)
        rr = ((meta["size"]["W"] - np.asarray(zs)) / cell).astype(np.float32)
        return cv2.remap(hgt, c.reshape(1, -1), rr.reshape(1, -1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]

    offs = np.arange(-ACROSS, ACROSS + 1e-6, 0.25)
    mid = len(offs) // 2
    out, found_w, found_c, moved = [], [], [], []
    for r, Q, ys in lines:
        t = np.gradient(Q, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        nrm = np.stack([-t[:, 1], t[:, 0]], 1)                       # the left of the way's own direction
        cen, wid = np.full(len(Q), np.nan), np.full(len(Q), np.nan)
        for i, (q, m) in enumerate(zip(Q, nrm)):
            v = at(br, q[0] + m[0] * offs, q[1] + m[1] * offs)
            if np.isnan(v).any() or at(hole.astype(np.float32), [q[0]], [q[1]], 1)[0] > 0:
                continue
            win = np.arange(mid - 8, mid + 9)
            st = win[np.argmax(v[win])]
            if v[st] < ASPHALT + 1:
                continue
            a = b = st
            while a > 0 and v[a - 1] >= ASPHALT:
                a -= 1
            while b < len(v) - 1 and v[b + 1] >= ASPHALT:
                b += 1
            lo, hi = offs[a] - 0.125, offs[b] + 0.125
            if WIDTH[0] - 1.0 <= hi - lo <= WIDTH[1] + 1.5:
                cen[i], wid[i] = (lo + hi) / 2, hi - lo
        found_w += list(wid[~np.isnan(wid)])
        found_c += list(cen[~np.isnan(cen)])
        c = np.clip(smooth(running_median(cen, 7), 3.0), -SHIFT, SHIFT)
        w = np.clip(smooth(running_median(wid, 7), 3.0), *WIDTH)
        # the ends of a way meet the next way's: they keep the mapped line there, so the joins stay joined
        ramp = np.clip(np.minimum(np.arange(len(Q)), np.arange(len(Q))[::-1]) / 8.0, 0, 1)
        c *= ramp
        # the mapped line is a polyline (OpenStreetMap's nodes a few metres apart, corners at each): the road's own line
        # is that moved onto the asphalt and smoothed along its length (sigma 2 m; its ends held where the next way
        # meets it), so a hairpin is a curve, not a fan of chords
        P = Q + nrm * c[:, None]
        Ps = np.stack([smooth(P[:, 0], 2.0), smooth(P[:, 1], 2.0)], 1)
        P = P + (Ps - P) * ramp[:, None]
        moved += list(np.abs(c))
        xs, zs = utm_to_slab(P[:, 0], P[:, 1])
        # A parapet: the orthophoto shows its lit top as a pale line just past the asphalt's edge (brighter than the
        # stone beyond it), on the side where the ground falls away (the heights 5 m out under the road's).
        side = {}
        for name, sgn in (("left", 1), ("right", -1)):
            top = np.max([at(lum, *(P + nrm * (sgn * (w / 2 + d))[:, None]).T) for d in (0.15, 0.4, 0.65, 0.9)], axis=0)
            beyond = np.median([at(lum, *(P + nrm * (sgn * (w / 2 + d))[:, None]).T) for d in (1.75, 2.5, 3.25, 4.0)], axis=0)
            ex, ez = utm_to_slab(*(P + nrm * (sgn * (w / 2 + 5.0))[:, None]).T)
            drop = height(xs, zs) - height(ex, ez)
            on = (running_median(top - beyond, 2) > PALE) & (running_median(drop, 2) > DROP)
            runs, i = [], 0
            while i < len(on):
                if on[i]:
                    j = i
                    while j + 1 < len(on) and on[j + 1]:
                        j += 1
                    if j - i >= 5:
                        runs.append([int(i), int(j)])
                    i = j + 1
                else:
                    i += 1
            side[name] = runs
        out.append({
            "osmWay": r.get("osmWay"), "ref": r.get("ref"), "kind": r.get("kind"),
            "points": [[round(float(a), 2), round(float(b), 2), round(float(c_), 2), round(float(y), 2)] for a, b, c_, y in zip(xs, zs, w, ys)],
            "parapets": side,
        })
        log(f"road {r.get('osmWay')}: {len(P)} stations, asphalt found at {np.mean(~np.isnan(wid)) * 100:.0f}%, "
            f"width {np.median(w):.2f} m (p10 {np.percentile(w, 10):.2f}, p90 {np.percentile(w, 90):.2f}), "
            f"centre moved {np.median(np.abs(c)):.2f} m (max {np.abs(c).max():.2f}); parapets left {side['left']} right {side['right']}")
    doc = {
        "$comment": "Written by pipeline/island_sand_to_sea_road.py; do not edit by hand.",
        "says": "the measured roads' centrelines moved onto the asphalt the 2024 25 cm orthophoto shows, a point a metre: "
                "[slab x, slab z, width m, y] (y the mapped line's own height, as meta.json has it); parapets: runs of point indices [from, to] with a wall just past that edge "
                "(left is the left of the way's own direction, from its first point to its last)",
        "measured": {
            "stations": len(found_w),
            "widthM": {"p10": round(float(np.percentile(found_w, 10)), 2), "median": round(float(np.median(found_w)), 2),
                       "p90": round(float(np.percentile(found_w, 90)), 2)},
            "centreOffMappedM": {"median": round(float(np.median(found_c)), 2)},
            "movedM": {"median": round(float(np.median(moved)), 2), "max": round(float(np.max(moved)), 2)},
            "how": "asphalt where blue exceeds red by 6 sRGB levels (the limestone's is about 1, the asphalt's about 11), "
                   "its contiguous extent across each station; per-station runs median-filtered over 15 m and smoothed (sigma 3 m)",
        },
        "roads": out,
    }
    (folder / "road.json").write_text(json.dumps(doc, separators=(",", ":")))
    log(f"{layout}: wrote {folder / 'road.json'} ({(folder / 'road.json').stat().st_size / 1e3:.0f} kB); "
        f"asphalt width median {doc['measured']['widthM']['median']} m over {len(found_w)} stations")
    return doc


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--layout", default="t", help="the bake's folder (t, or a cape-only cut once it is baked)")
    a = ap.parse_args(argv)
    bake(a.layout)


if __name__ == "__main__":
    main()
