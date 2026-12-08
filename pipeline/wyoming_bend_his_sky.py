"""The river bend's sky as his edit has it (November 6, 2026; N47): his cover's sky pixels, for the island to draw at
infinity through his camera (site/src/islands/wyoming/his-sky.ts).

His re-edit of "The river bend under the range" (wyoming-20250808-001, Lightroom, 6 November) has a pale sky with
streaky high cloud; the island's sky is the 8 August record (cumulus.ts). Jack chose to keep the record on the island
and to cross-fade the two at the hand-overs (the room's opening move, its way back up, the island's Enter), with his
sky on the whole island behind ?bendsky=his. Both need his sky as directions: the sky is at infinity for a camera
that moves a few hundred metres, so each of his sky pixels, laid on its direction through his camera (bend.json
`pose`, the same camera poseVantage gives the island at his pose), is exact for every direction inside his frame.

THE FRAME (his-sky.webp). The site's 4096 px rendition (4096 x 2731, his 3:2 frame since November 27), its sky rows only:
rows 0 to ROWS. Over the range's skyline his own pixels; under it a FILL that continues his sky down behind the
range (each column's sky just over the line, smoothed along it, carried straight down), so where the
island's camera has moved and the range has sunk under where it stood in his frame, the island shows sky, not his
rock. The line between: the Tetons' skyline from the 3DEP 1/3 arc-second model through his camera (the line the
pose was fitted on, 2.5 px RMS at 3200 px; what far.ts draws), refined per column on his pixels (the first row
under it where his picture turns from sky to range: darker than the sky above by DARK levels), soft over SOFT px and
held MARGIN px above the line. Nothing else in his frame stands into the sky (the far bank's trees are under the
range's foot; checked on the contact sheet).

THE EXTENSION (his-sky-ext.webp, for ?bendsky=his only). The upper hemisphere, equirectangular (bearing x
elevation, EXT_W x EXT_H): inside his frame his pixels resampled, outside it his sky continued: the gradient by
elevation of his clear sky (the darkest quarter of each 1 degree band), over his top eased into a zenith no brighter
than his top band, and his streaks (his sky over that gradient, as a ratio) carried past his side edges by mirroring
his frame in bearing (seamless at each edge), thinning out with the angle from his frame (40 degrees in bearing; over
his top mirrored once and gone within 3), so the sky far from his frame is his sky's gradient: an honest continuation, not more of his clouds.

Run: pipeline/.venv/bin/python -m pipeline.wyoming_bend_his_sky [--cache <main tree>/pipeline/terrain_cache]
Writes site/public/_islands/wyoming/bend/his-sky.webp, his-sky-ext.webp and his-sky.json (gitignored), and a check
sheet in --check (default: no sheet).
"""

import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from pipeline import paths

ROOT = paths.REPO_ROOT
PHOTO = ROOT / "site/public/photos/wyoming-20250808-001/4096.webp"
BEND = ROOT / "site/src/islands/wyoming/data/bend.json"
OUT = ROOT / "site/public/_islands/wyoming/bend"
RAD = math.pi / 180

MARGIN = 5.0   # px of 4096 his sky is held above the range's line
SOFT = 6.0     # px the sky's weight fades over, under the margin
DARK = 14.0    # levels darker than the sky just above: the range (the per-column refinement)
ROWS = 1360    # rows of his frame kept: the sky and the fill under the skyline (lowest skyline ~1220 in his 3:2 frame,
               # ~1140 in the 16:9 crop it was cut from until November 27, whose rows start 78 px of 4096 lower)
EXT_W, EXT_H = 2048, 512   # the extension: 360 degrees x 90 degrees


def axes(h, p, r):
    """pipeline/wyoming_island_poses.py axes (and site/src/islands/wyoming/views.ts axes): east, north, up."""
    h, p, r = h * RAD, p * RAD, r * RAD
    fwd = np.array([math.cos(p) * math.sin(h), math.cos(p) * math.cos(h), math.sin(p)])
    right0 = np.array([math.cos(h), -math.sin(h), 0.0])
    up0 = np.array([-math.sin(p) * math.sin(h), -math.sin(p) * math.cos(h), math.cos(p)])
    right = math.cos(r) * right0 + math.sin(r) * up0
    up = -math.sin(r) * right0 + math.cos(r) * up0
    return fwd, right, up


def camera(scale):
    """His camera on the cover as the site shows it: heading, pitch, roll and focal length from bend.json's solved pose,
    the principal point of `pose.image` (his whole 3:2 frame since November 27: the pose's 16:9 band's, moved down by
    the band's top), all at `scale` x the 3200 px rendition."""
    b = json.loads(BEND.read_text())
    h, p, r, f, _cx, _cy = b["pose"]["camera_x"]
    cx, cy = b["pose"]["image"]["principal_point_px"]
    return dict(h=h, p=p, r=r, f=f * scale, cx=cx * scale, cy=cy * scale, lat=b["pose"]["lat"], lon=b["pose"]["lon"],
                eye=b["pose"]["eye_navd88_m"])


def to_pix(cam, d):
    fwd, right, up = axes(cam["h"], cam["p"], cam["r"])
    zc = d @ fwd
    ok = zc > 0.05
    zc = np.where(ok, zc, 1.0)
    return cam["cx"] + cam["f"] * (d @ right) / zc, cam["cy"] - cam["f"] * (d @ up) / zc, ok


def to_dir(cam, u, v):
    fwd, right, up = axes(cam["h"], cam["p"], cam["r"])
    a = (u - cam["cx"]) / cam["f"]
    b = -(v - cam["cy"]) / cam["f"]
    d = fwd[None, :] + a[:, None] * right[None, :] + b[:, None] * up[None, :]
    return d / np.linalg.norm(d, axis=1)[:, None]


def dir_of(bearing_deg, elev_deg):
    b, e = np.asarray(bearing_deg) * RAD, np.asarray(elev_deg) * RAD
    return np.stack([np.cos(e) * np.sin(b), np.cos(e) * np.cos(b), np.sin(e)], axis=-1)


def model_line(cam, W, cache):
    """The range's skyline row in each column of his frame, from the DEM through his camera."""
    from pipeline import wyoming_range as wr
    if cache:
        wr.CACHE = Path(cache)
    from pipeline import wyoming_island_poses as wip
    em = cam["eye"] - wip.ground_m(cam["lat"], cam["lon"])
    m = wip.model_skyline(cam["lat"], cam["lon"], em, (220.0, 315.0), 0.01, "fine", 45000.0)
    u, v, ok = to_pix(cam, dir_of(m.b, m.sky))
    keep = ok & (u > -50) & (u < W + 50)
    order = np.argsort(u[keep])
    return np.interp(np.arange(W) + 0.5, u[keep][order], v[keep][order])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=None, help="the terrain cache with source/USGS_13_n44w111.tif")
    ap.add_argument("--check", default=None, help="a folder for the check sheet")
    a = ap.parse_args()

    im = np.asarray(Image.open(PHOTO).convert("RGB"), np.float64)
    H, W = im.shape[:2]
    cam = camera(W / 3200.0)
    line = model_line(cam, W, a.cache)

    # the line refined on his pixels: the first row from 24 px over the model's line where the picture is DARK levels
    # under the sky over it (mean of the 8 rows 10 to 18 px higher), searched down to 16 px under the line
    lum = im @ np.array([0.2126, 0.7152, 0.0722])
    edge = line.copy()
    for x in range(W):
        y0 = int(round(line[x]))
        ref = lum[max(0, y0 - 42):max(1, y0 - 34), x].mean()
        for y in range(max(0, y0 - 24), min(H - 1, y0 + 16)):
            if lum[y, x] < ref - DARK:
                edge[x] = y
                break
    # the line where the photograph's own edge is within 10 px of the model's, else the model's (snow at a summit, haze)
    use = np.where(np.abs(edge - line) <= 10, np.minimum(edge, line + 3), line)
    use = ndi.minimum_filter1d(use, 9)  # the line's lowest notch of a pixel or two kept clear of his rock

    rows = np.arange(H)[:, None]
    w = np.clip((use[None, :] - MARGIN - rows) / SOFT, 0, 1)
    # nothing that is not sky over the line either: the far bank's tallest crowns at his frame's right reach a few
    # pixels over the range's foot there (green over blue, or dark and not blue), kept out with 6 px round them; looked
    # for only within 80 px over the line (his deep blue at the top right is as dark as a crown, but blue)
    R_, G_, B_ = im[..., 0], im[..., 1], im[..., 2]
    notsky = ((G_ > B_) | ((lum < 110) & (B_ - R_ < 40))) & (rows > use[None, :] - 80)
    notsky = ndi.binary_dilation(notsky, iterations=6)
    w = np.where(notsky, 0.0, w)
    w = ndi.gaussian_filter(w, 1.5) * (w > 0)
    w = w * w * (3 - 2 * w)
    # THE FILL under the line: each column's sky just over the line (the median of the rows 12 to 48 px over the
    # margin, sky only), smoothed along the line (a Gaussian of 150 px), carried straight down
    band = np.full((W, 3), np.nan)
    for x in range(W):
        y1 = int(use[x] - MARGIN - SOFT)
        col = im[max(0, y1 - 48):max(1, y1 - 12), x]
        ww = w[max(0, y1 - 48):max(1, y1 - 12), x] > 0.99
        if ww.sum() >= 6:
            band[x] = np.median(col[ww], axis=0)
    good = np.isfinite(band[:, 0])
    for c in range(3):
        band[:, c] = np.interp(np.arange(W), np.flatnonzero(good), band[good, c])
    band = ndi.gaussian_filter1d(band, 150, axis=0, mode="nearest")
    fill = np.broadcast_to(band[None, :, :], im.shape)
    out = im * w[..., None] + fill * (1 - w[..., None])
    sky = np.clip(np.round(out[:ROWS]), 0, 255).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(sky).save(OUT / "his-sky.webp", quality=94, method=6)

    # ---- the extension: equirectangular, bearing 0 at the left column, elevation 90 at the top row and 0 at the bottom
    eb = (np.arange(EXT_W) + 0.5) / EXT_W * 360.0
    ee = (np.arange(EXT_H) + 0.5) / EXT_H * 90.0
    B, E = np.meshgrid(eb, ee[::-1])
    Bf, Ef = B.ravel(), E.ravel()
    d = dir_of(Bf, Ef)
    u, v, ok = to_pix(cam, d)
    inside = ok & (u >= 0) & (u < W - 1) & (v >= 0) & (v < ROWS - 1)
    # his clear sky by elevation: per 1 degree band of his sky pixels (w = 1), the mean of the darkest quarter (the
    # streaks are the bright part; the upper left of his frame is mostly cloud)
    ug, vg = np.meshgrid(np.arange(0, W, 4) + 0.5, np.arange(0, ROWS, 4) + 0.5)
    iu, iv = ug.ravel().astype(int), vg.ravel().astype(int)
    elg = np.degrees(np.arcsin(to_dir(cam, ug.ravel(), vg.ravel())[:, 2]))
    wg = w[iv, iu] >= 0.999
    colg = im[iv, iu]
    bands, prof = [], []
    for e0 in np.arange(np.floor(elg[wg].min()), np.ceil(elg[wg].max())):
        sel = wg & (elg >= e0) & (elg < e0 + 1)
        if sel.sum() < 200:
            continue
        c = colg[sel]
        l = c @ np.array([0.2126, 0.7152, 0.0722])
        bands.append(e0 + 0.5)
        prof.append(c[l <= np.quantile(l, 0.25)].mean(axis=0))
    bands, prof = np.array(bands), ndi.gaussian_filter1d(np.array(prof), 1.0, axis=0, mode="nearest")
    prof = np.minimum.accumulate(prof, axis=0)  # a clear sky deepens with elevation: never paler higher up
    # over his top (about 21.7 degrees): his top bands' trend, halved, never brighter than his top band, into a zenith
    k = bands >= bands.max() - 6
    slope = np.minimum(np.polyfit(bands[k], prof[k], 1)[0], 0) * 0.5
    zen = np.clip(prof[-1] + slope * (90 - bands[-1]), prof[-1] - 40, prof[-1])

    def grad(el):
        el = np.asarray(el, np.float64)
        lo = np.stack([np.interp(el, bands, prof[:, c]) for c in range(3)], axis=-1)
        t = np.clip((el - bands[-1]) / (90 - bands[-1]), 0, 1)[..., None]
        t = 1 - (1 - t) ** 2
        return np.where(el[..., None] > bands[-1], prof[-1] * (1 - t) + zen * t, lo)

    gE = grad(Ef)
    tex = out[:ROWS]
    # his streaks as a ratio over that gradient, carried past his side edges by mirroring his frame in bearing (a
    # triangle wave: seamless at each edge), at elevations up to just under his top; thinning out with the angle from
    # his frame (40 degrees in bearing, 3 over his top), so the sky far from his frame is his sky's gradient
    edges = to_dir(cam, np.array([0.0, W - 1.0]), np.array([cam["cy"]] * 2))
    b_l, b_r = (np.degrees(np.arctan2(edges[:, 0], edges[:, 1])) % 360.0)
    span = (b_r - b_l) % 360.0
    rel = (Bf - b_l) % 360.0
    # (measured from his frame's middle, so both edges mirror themselves: seamless at either; the one seam left is
    # behind him, due east, where the streaks have thinned to 3%)
    b_c = (b_l + span / 2) % 360.0
    per = (((Bf - b_c + 180.0) % 360.0 - 180.0) + span / 2) / span
    f2 = per % 2.0
    fold = np.where(f2 <= 1.0, f2, 2.0 - f2)
    top_el = float(np.degrees(np.arcsin(to_dir(cam, np.array([W / 2]), np.array([0.0]))[0, 2])))
    # (over his top, his frame mirrored back down about its top row once: seamless at the edge, gone within 3 degrees,
    # 150 px; under his range's line his fill, which is his sky's own colour there)
    uf, vf, _ = to_pix(cam, dir_of(b_l + fold * span, Ef))
    over = np.maximum(-vf, 0)
    uf = np.clip(uf, 0, W - 1).astype(int)
    vf = np.clip(np.abs(vf), 0, ROWS - 1).astype(int)
    el_s = np.degrees(np.arcsin(to_dir(cam, uf + 0.5, vf + 0.5)[:, 2]))
    ratio = tex[vf, uf] / np.maximum(grad(el_s), 1)
    out_b = np.where(rel <= span, 0.0, np.minimum(rel - span, 360.0 - rel))
    amp = np.exp(-out_b / 40.0) * np.exp(-over / 150.0)
    ext = gE * (1 + (ratio - 1) * amp[:, None])
    # inside his frame: his pixels, feathered into the rest over its last 3% at the sides and 5% at the top
    ui, vi = np.clip(u, 0, W - 1), np.clip(v, 0, ROWS - 1)
    hisp = tex[vi.astype(int), ui.astype(int)]
    feather = np.clip(np.minimum.reduce([ui / (W * 0.03), (W - 1 - ui) / (W * 0.03), vi / (ROWS * 0.05)]), 0, 1)
    feather = np.where(inside, feather, 0)[:, None]
    ext = hisp * feather + ext * (1 - feather)
    ext = np.clip(np.round(ext.reshape(EXT_H, EXT_W, 3)), 0, 255).astype(np.uint8)
    Image.fromarray(ext).save(OUT / "his-sky-ext.webp", quality=92, method=6)

    meta = {
        "what": "his edit's sky for the river bend (pipeline/wyoming_bend_his_sky.py): his-sky.webp is rows 0 to "
                f"{ROWS} of the {W} x {H} rendition, his pixels over the range's line and a push-pull fill under it; "
                "his-sky-ext.webp the upper hemisphere (bearing 0 to 360 left to right, elevation 90 at the top to 0 "
                "at the bottom) with his frame inside and his sky continued outside",
        "frame": {"width": W, "height": H, "rows": ROWS, "f": cam["f"], "cx": cam["cx"], "cy": cam["cy"],
                  "heading": cam["h"], "pitch": cam["p"], "roll": cam["r"]},
        "line": {"model_vs_photo_px_median": float(np.median(np.abs(edge - line))),
                 "lowest_row": float(use.max()), "highest_row": float(use.min())},
        "ext": {"width": EXT_W, "height": EXT_H, "bands_deg": [float(bands[0]), float(bands[-1])],
                "his_top_deg": top_el, "his_bearings_deg": [float(b_l), float(b_r)]},
    }
    (OUT / "his-sky.json").write_text(json.dumps(meta, indent=1))
    print(json.dumps(meta, indent=1))

    if a.check:
        ck = Path(a.check)
        ck.mkdir(parents=True, exist_ok=True)
        vis = im[:ROWS].copy()
        for x in range(W):
            for yy, col in ((line[x], (255, 0, 0)), (use[x], (255, 255, 0))):
                y = int(round(yy))
                if 0 <= y < ROWS:
                    vis[y, x] = col
        Image.fromarray(vis.astype(np.uint8)).save(ck / "line.png")
        Image.fromarray((w[:ROWS] * 255).astype(np.uint8)).save(ck / "weight.png")
        Image.fromarray(sky).save(ck / "his-sky.png")
        Image.fromarray(ext).save(ck / "ext.png")


if __name__ == "__main__":
    main()
