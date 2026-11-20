"""wall_map.py: his cover's colour as wall A's own stone, over (s, y) (the cliff lane, November 19, 2026; `?wallmap=1`).

Not a projection. His cover is unwrapped once, here, onto the measured sheet (make_face.py's: the face-lookout.bin and
.json beside this file, read as baked, so a new sheet is a re-run), and divided by the island's own light on the wall
at his vantage, so what is written is the stone's colour: lit again by the island from any bearing it is the island's
light on his stone, and from his spot it comes back to his photograph. The scans' grain and the near look stay on top
(kit.ts, material.ts).

The light is the island's own, measured, not modelled here: a capture at his spot with the map's colour known (first a
flat grey under the mask, `?wallmap=1&wallmapgrey=0.5&heath=0`; then the map itself), each cell's light the frame's
linear colour over the albedo that made it, both blurred over LIGHT_SIGMA so the scans' own relief is not divided out.
Each round is A <- his / light; the tone curve and the haze are inside the light, so two or three rounds settle it.

Where his rays hold (the mask): the cell is on the sheet's face, cap or talus (not the bank), the first surface
along his ray (make_face.py sheet_depth, stain_map's depth buffer), seen at PPM_HOLD pixels a metre along the wall or
more (a grazing ray draws one pixel out into a bar), above his traced foot and darker than the sunlit sand, and his
pixel is stone, not a plant in front of it (the slump in
the alcove, the shrubs on the near ledges, the grass at his feet: green over red, grown a little). Holes are filled
from the stone round them, three times wider along the wall than up it (the beds are level), so no plant's colour is
ever stone's; past the ends of what holds, the
last 15 m's rows carry on and the mask feathers out over FEATHER metres into today's colour.

  pipeline/.venv/bin/python site/src/islands/australia/cliff/wall_map.py --work <dir> [--views views.json]
      [--render frame.png --prev grey:0.5|<folder with the wallmap.webp and .json the frame was made with>] [--write]

--views: the photographs cast onto the wall, a JSON list (default: his cover alone, the solved camera). Each view:
  {"name": "...", "image": "<path>", "camera": "cover" | "<camera.json>" | {...},
   "colour": {"matrix": [[3 x 3]], "offset": [3]}   (optional: the image's linear colour onto the cover's edit,
                                                   c' = M c + offset; default none: the image is already the edit),
   "foot": [[u, v], ...]                          (optional: his traced foot line in the camera's pixels),
   "weight": 1.0}                                 (optional: a view's say where several hold)
  A camera, inline or a file: {"eye": [x, y, z], "fwd": [3], "right": [3], "up": [3] (unit vectors), "f", "cx",
  "cy", "k1", "width", "height"}, all in the lookout cut's world (make_face.py camera's frame: x east, y up, z the
  cut's) and the camera's own pixels (width x height; the image may be any size of the same frame, it is scaled).
  The cover's is make_face.py camera() at 3200 x 2133. A view is used where its rays hold (the same tests as the
  cover's); where several hold, their colours are averaged, weighted by how squarely each sees the cell. The light
  is measured from the cover's frame alone (--render), and every view is divided by it, so a view's colour must be
  the cover's edit first.

--render: a capture at his spot (tools/capture.mjs his-spot, 4000 x 2400 at the cut's framing of his 3200 px cover)
made with the albedo --prev names. Without it only the cast and his colour are written (work dir previews).
--write puts wallmap.webp, wallmap-mask.png and wallmap.json beside this file.
"""
import argparse
import json
import os
import sys

import numpy as np
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import make_face as mf  # noqa: E402

COVER_BIG = os.path.join(mf.REPO, "site", "public", "photos", "australia-20260317-003", "4096.webp")  # gitignored
SOLVE_W = 3200.0                 # the solve's pixels (make_face.py camera)
DS = DY = 0.1                    # the map's cells, metres
MASK_DS = 0.5                    # the mask's cells
MARGIN = 60.0                    # metres either side of his frame cast
FEATHER = 25.0                   # metres over which the mask goes out past what holds
NEAR_S, NEAR_Y = 5.0, 1.0       # how far (sigma, metres) along and up the wall the map reaches from what holds
NEAR_K = (0.05, 0.25)            # the share of held cells around a cell where the map fades in and is full
BLEND = 8.0                      # the metres over which his detail eases into the carry at each end
CARRY = 15.0                     # the last metres of what holds whose rows carry on past it
PPM_HOLD = (2.0, 3.5)            # pixels (3200 px cover) a metre along the wall: none under 2, all over 3.5. His wall
                                 # runs nearly along his view (s 410 to 450 at 3 to 5 px a metre against 17 up it): a
                                 # pixel there is 0.3 m along the wall, which the level beds do not mind and a vertical
                                 # streak shows as a soft one; under 2 (14 degrees) it is a bar
SOLID = 0.8                      # (round two) a view holds only where at least this share of the cells within a metre
                                 # are its first surface: where the sheet folds (the near end on the round-two sheet,
                                 # s 335 to 365 from his spot) the cast passes in speckles, and the map took his pixels
                                 # interleaved and the light their texture
LOW_SIGMA = 0.3                  # metres: where several views hold, the cover's colour at this scale and above (his
                                 # spot matches his edit), the detail under it from the views that see it sharpest
LIGHT_SIGMA = 0.4                # metres: the light measured at this scale and above (the scans' relief left on top)
ALBEDO_MAX = 0.92
# the cut's framing of his cover in the capture (BASELINE.md, Line-up): scale 1.25 from his 3200 px, rows from 106.5
FRAME_SCALE, FRAME_V0 = 1.25, 106.5


def srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def load_wall(cut_name="lookout"):
    """Wall A as make_face.py's run() holds it, read back from the baked .bin and .json (the sheet in metres)."""
    meta = json.load(open(os.path.join(HERE, f"face-{cut_name}.json")))
    buf = open(os.path.join(HERE, f"face-{cut_name}.bin"), "rb").read()
    nr, nf = meta["rows"]["n"], len(meta["station_fields"])
    wm = meta["walls"][0]
    n = wm["stations"]
    st = np.frombuffer(buf, "<f4", n * nf, wm["station_offset"]).reshape(n, nf).astype(np.float64)
    O = np.frombuffer(buf, "<i2", n * nr, wm["offsets_offset"]).reshape(n, nr).astype(np.float64) / 100
    K = np.frombuffer(buf, "<u1", n * nr, wm["kind_offset"]).reshape(n, nr)
    rows = meta["rows"]["y0"] + meta["rows"]["dy"] * np.arange(nr)
    w = {"name": wm["name"], "station": st, "x": st[:, 0], "z": st[:, 1], "nx": st[:, 2], "nz": st[:, 3], "rows": rows,
         "O": O, "kind": K, "photo_s": wm["photo_s"], "s": np.arange(n, dtype=float)}
    return meta, w


def cast(w, cam, shape=None):
    """Every cell's world point, kind, where a view's ray meets it (the camera's pixels; shape its rows and columns,
    default the cover's 3200 px), whether it is the first surface, and the pixels a metre along the wall and up."""
    lo, hi = w["photo_s"]
    n = len(w["x"])
    s0, s1 = max(0.0, np.floor(lo - MARGIN)), min(n - 1.0, np.ceil(hi + MARGIN))
    S = np.arange(s0, s1 + 1e-9, DS)
    y_top = float(np.max(w["station"][int(s0):int(s1) + 1, 5]))
    Y = np.arange(-2.0, np.ceil(y_top) + 1e-9, DY)
    sg, yg = np.meshgrid(S, Y, indexing="ij")
    P, kind, _ = mf.sheet_at(w, sg.ravel(), yg.ravel())
    lo_y = np.interp(sg.ravel(), w["s"], w["station"][:, 4])
    hi_y = np.interp(sg.ravel(), w["s"], w["station"][:, 5])
    live = (yg.ravel() >= lo_y) & (yg.ravel() <= hi_y)
    proj = mf.cam_project if "k2" not in cam else view_project
    u, v = proj(cam, P)
    eye = cam.get("eye", mf.EYE)
    d = np.linalg.norm(P - eye, axis=1)
    if shape is None:
        shape = (int(round(SOLVE_W * 2133 / 3200)), int(SOLVE_W))
    zb = mf.sheet_depth(w, cam, shape, lo, hi) if "k2" not in cam else view_depth(w, cam, shape, lo, hi)
    Hh, Wh = zb.shape
    iu, iv = np.round(u / 2).astype(int), np.round(v / 2).astype(int)
    front = (P - eye) @ cam["fwd"] > 1.0
    inside = (u >= 6) & (u < shape[1] - 6) & (v >= 6) & (v < shape[0] - 6) & (d > 1) & front
    u2, v2 = proj(cam, mf.sheet_at(w, sg.ravel() + 1.0, yg.ravel())[0])
    ppm_s = np.hypot(u2 - u, v2 - v)
    # the depth buffer's texel is 2 px and each takes the nearest of its 3 x 3: on a wall seen this obliquely the
    # sheet's own depth changes by 6 / ppm_s metres across that, so the tolerance grows with it (make_face.py's 0.6 m
    # at a face seen square on; at most 4 m, far under the promontory's tens of metres in front of what it hides)
    tol = np.minimum(0.6 + 6.0 / np.maximum(ppm_s, 1.0), 4.0)
    first = np.zeros_like(inside)
    first[inside] = d[inside] <= zb[iv[inside].clip(0, Hh - 1), iu[inside].clip(0, Wh - 1)] + tol[inside]
    u3, v3 = proj(cam, mf.sheet_at(w, sg.ravel(), yg.ravel() + 1.0)[0])
    ppm_y = np.hypot(u3 - u, v3 - v)
    sh = (len(S), len(Y))
    return {"S": S, "Y": Y, "kind": kind.reshape(sh), "live": live.reshape(sh), "u": u.reshape(sh), "v": v.reshape(sh),
            "d": d.reshape(sh), "first": first.reshape(sh), "inside": inside.reshape(sh), "ppm_s": ppm_s.reshape(sh),
            "ppm_y": ppm_y.reshape(sh)}


def view_project(cam, P):
    """A full-size frame's camera (the lane's shape-fullres/cams: a second radial term k2): world points to its pixels."""
    d = np.asarray(P, float) - cam["eye"]
    x, y, z = d @ cam["right"], d @ cam["up"], d @ cam["fwd"]
    xn, yn = x / z, y / z
    r2 = xn * xn + yn * yn
    k = 1 + cam["k1"] * r2 + cam["k2"] * r2 * r2
    return cam["cx"] + cam["f"] * xn * k, cam["cy"] - cam["f"] * yn * k


def view_depth(w, cam, shape, s0, s1):
    """make_face.py sheet_depth through view_project: the sheet's depth buffer from a view's eye, at half its size."""
    R, O, st = w["rows"], w["O"], w["station"]
    Hh, Wh = shape[0] // 2, shape[1] // 2
    zb = np.full((Hh, Wh), np.inf, np.float32)
    sa, ya = np.meshgrid(np.arange(max(0.0, s0 - 30), min(len(O) - 1.0, s1 + 30), 0.25), np.arange(R[0], R[-1], 0.25), indexing="ij")
    P, kind, _ = mf.sheet_at(w, sa.ravel(), ya.ravel())
    live = (ya.ravel() >= np.interp(sa.ravel(), np.arange(len(O)), st[:, 4])) & (ya.ravel() <= np.interp(sa.ravel(), np.arange(len(O)), st[:, 5]))
    P = P[live]
    front = (P - cam["eye"]) @ cam["fwd"] > 1.0
    P = P[front]
    u, v = view_project(cam, P)
    d = np.linalg.norm(P - cam["eye"], axis=1)
    iu, iv = np.round(u / 2).astype(int), np.round(v / 2).astype(int)
    ok = (iu >= 0) & (iu < Wh) & (iv >= 0) & (iv < Hh)
    np.minimum.at(zb, (iv[ok], iu[ok]), d[ok].astype(np.float32))
    return ndimage.minimum_filter(zb, 3)


def lane_camera(c, cut):
    """The lane's camera block (x, y, z, yaw = true bearing, pitch up +, roll + clockwise, f, cx, cy, k1, k2, size: the
    same frame as make_face.py camera()) as this file's camera."""
    import math
    yaw, pitch, roll = map(math.radians, (c["yaw"], c["pitch"], c["roll"]))
    fwd = np.array([math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)])
    right0 = np.array([math.cos(yaw), -math.sin(yaw), 0.0])
    up0 = np.cross(right0, fwd)
    right = math.cos(roll) * right0 - math.sin(roll) * up0
    up = math.sin(roll) * right0 + math.cos(roll) * up0
    conv = lambda v: np.array([cut.dir_en(v[0], v[1])[0], v[2], cut.dir_en(v[0], v[1])[1]])
    return ({"eye": np.array([c["x"], c["y"], c["z"]], float), "fwd": conv(fwd), "right": conv(right), "up": conv(up),
             "f": float(c["f"]), "cx": float(c["cx"]), "cy": float(c["cy"]), "k1": float(c.get("k1", 0.0)),
             "k2": float(c.get("k2", 0.0))}, (int(c["size"][1]), int(c["size"][0])))


def his_cover():
    return read_image(COVER_BIG, SOLVE_W)


def read_image(path, cam_w):
    """A view's photograph in linear light, and its pixels per camera pixel."""
    from PIL import Image
    if not os.path.exists(path):
        raise SystemExit(f"wall_map: reads a photograph that is not committed: {path}")
    im = Image.open(path).convert("RGB")
    img = np.asarray(im).astype(np.float32) / 255
    return srgb_to_lin(img), im.size[0] / cam_w


def load_views(path, cut):
    """The views: --views's list, or his cover alone."""
    cover = {"name": "cover", "image": COVER_BIG, "camera": "cover", "weight": 1.0}
    if path is None:
        vs = [cover]
    else:
        vs = json.load(open(path))
        base = os.path.dirname(os.path.abspath(path))
    out = []
    for v in vs:
        v = dict(v)
        cam = v.get("camera", "cover")
        if cam == "cover":
            v["cam"], v["shape"] = mf.camera(cut), (int(round(SOLVE_W * 2133 / 3200)), int(SOLVE_W))
            if "foot" not in v:
                # his traced foot (cliff.json, the 3200 px cover)
                v["foot"] = json.load(open(os.path.join(mf.ROCK, "cliff.json")))["traced_px"]["foot"]
            v["is_cover"] = True
            v.setdefault("image", COVER_BIG)
        else:
            if isinstance(cam, str):
                cam = json.load(open(cam if os.path.isabs(cam) else os.path.join(base, cam)))
            if "camera" in cam and "yaw" in cam["camera"]:
                cam = cam["camera"]
            if "yaw" in cam:
                v["cam"], v["shape"] = lane_camera(cam, cut)
                v["is_cover"] = False
            else:
              v["cam"] = {"eye": np.array(cam["eye"], float), "fwd": np.array(cam["fwd"], float), "right": np.array(cam["right"], float),
                        "up": np.array(cam["up"], float), "f": float(cam["f"]), "cx": float(cam["cx"]), "cy": float(cam["cy"]),
                        "k1": float(cam.get("k1", 0.0))}
              v["shape"] = (int(cam["height"]), int(cam["width"]))
              v["is_cover"] = False
        if path is not None and not os.path.isabs(v["image"]):
            v["image"] = os.path.join(base, v["image"])
        v.setdefault("weight", 1.0)
        out.append(v)
    if not any(v["is_cover"] for v in out):
        raise SystemExit("wall_map: the views must include the cover (the light is measured in its frame)")
    return out


def colour_onto_cover(lin, colour):
    """A view's linear colour onto the cover's edit: a 3 x 3 matrix and offset in linear light, or the lane's fit
    (shape-fullres/colour-fullres.json transform_to_cover: cover_sRGB = [r g b r^2 g^2 b^2 1] @ W, in sRGB 0..1)."""
    if not colour:
        return lin
    if "W" in colour:
        W = np.array(colour["W"], np.float32)
        c = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(np.maximum(lin, 0), 1 / 2.4) - 0.055)
        X = np.concatenate([c, c * c, np.ones(c.shape[:-1] + (1,), np.float32)], -1)
        return srgb_to_lin(np.clip(X @ W, 0, 1)).astype(np.float32)
    M, off = np.array(colour.get("matrix", np.eye(3)), np.float32), np.array(colour.get("offset", [0, 0, 0]), np.float32)
    return np.maximum(lin @ M.T + off, 0)


def plants(lin):
    """Where his pixel is a plant, not stone: green over red (his stone is gold, cream, grey; the slump, the ledges'
    shrubs and the grass are green), grown 6 px, small specks dropped."""
    r, g, b = lin[..., 0], lin[..., 1], lin[..., 2]
    # (the slump in the alcove's shade is blue-green, its blue as high as its green: green over red is enough there;
    # his stone, in sun or shade, is always redder than green, 1.2 to 1.3)
    green = (g > r * 1.12) | ((g > r * 1.0) & (g > b * 1.12))
    green = ndimage.binary_opening(green, iterations=1)
    green = ndimage.binary_closing(green, iterations=3)
    return ndimage.binary_dilation(green, iterations=6)


def sample(img, x, y):
    return np.stack([ndimage.map_coordinates(img[..., c], [y, x], order=1, mode="nearest") for c in range(3)], -1)


def masked_blur(a, m, sig):
    """a (cells x cells x c) blurred over sig cells where m holds, normalised; and the weight."""
    wsum = ndimage.gaussian_filter(m.astype(np.float32), sig)
    out = np.stack([ndimage.gaussian_filter(a[..., c] * m, sig) for c in range(a.shape[-1])], -1) / np.maximum(wsum, 1e-6)[..., None]
    return out, wsum


def fill_holes(a, m):
    """Holes filled from what holds round them, nearest scale first: a normalised blur three times as wide along the wall
    as up it (the beds are level, so a hole takes its own beds' colour, and the dark of an alcove's roof over a plant
    stays dark, not the face beside it), at four scales; the cells that hold are kept as they are."""
    out = a.copy()
    todo = ~m
    for sg in ((6, 2), (15, 5), (40, 13), (120, 40)):
        den = ndimage.gaussian_filter(m.astype(np.float32), sg)
        num = np.stack([ndimage.gaussian_filter(a[..., c] * m, sg) for c in range(a.shape[2])], -1)
        ok = todo & (den > 0.08)
        out[ok] = num[ok] / den[ok][:, None]
        todo &= ~ok
    if todo.any():
        out[todo] = np.median(a[m], axis=0)
    return out


def main():
    from PIL import Image
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--render", default=None)
    ap.add_argument("--prev", default="grey:0.5")
    # a round from a map moves its stone only part of the way to his/light: in the dark (the alcove's roof) the tone
    # curve's toe is far from linear, and a full step swings the roof blue-green one round and rust red the next
    ap.add_argument("--damp", type=float, default=0.5)
    ap.add_argument("--views", default=None)
    # (round two of the reshape) the sheet to cast onto (face-<sheet>.*) and the files' tag (wallmap-<tag>.*)
    ap.add_argument("--sheet", default="lookout")
    ap.add_argument("--tag", default="")
    # --write's folder (default beside this file, the names tagged); with --out the plain names, as ?wallmapsrc reads them
    ap.add_argument("--out", default=None)
    ap.add_argument("--write", action="store_true")
    # (round two) the stone's ceiling: on the lowered clifftop his gold upper half wants red up to 0.99 under the light
    # measured there (7% of the cells held at 0.92, the frame's red 1.6% under his)
    ap.add_argument("--albedo-max", type=float, default=ALBEDO_MAX)
    # (round two) no holds before this s: on the round-two sheet the near turn (s 326 to 368 from his spot) came out
    # pale, blue and orange however the rounds went, the cover seeing it too obliquely for its light; today's paint
    # and the carried rows there
    ap.add_argument("--s-min", type=float, default=None)
    ap.add_argument("--light-clamp", type=float, default=None)
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    meta, w = load_wall(a.sheet)
    cut = mf.Cut("lookout")
    views = load_views(a.views, cut)
    # the face, the cap and the talus under the slump (his photograph shows its grey rock between the shrubs); not the
    # bank, which is soil under the heath
    num = den = None
    holds = None
    parts = []
    for vw in views:
        Cv = cast(w, vw["cam"], vw["shape"])
        stone = (Cv["kind"] == 0) | (Cv["kind"] == 1) | (Cv["kind"] == 3)
        lin, k = read_image(vw["image"], vw["shape"][1])
        lin = colour_onto_cover(lin, vw.get("colour"))
        ux, vy = Cv["u"] * k, Cv["v"] * k
        his_v = sample(ndimage.gaussian_filter(lin, (0.7, 0.7, 0)), ux.ravel(), vy.ravel()).reshape(Cv["u"].shape + (3,))
        pl = plants(lin)
        plant = ndimage.map_coordinates(pl.astype(np.float32), [vy.ravel(), ux.ravel()], order=0, mode="nearest").reshape(Cv["u"].shape) > 0.5
        seen_v = Cv["live"] & Cv["inside"] & Cv["first"] & stone
        # pixels a metre along the wall as the cover's lens at its 3200 px would draw them from this eye (the test is
        # how obliquely the ray meets the wall, not the view's own resolution)
        f_cover = mf.camera(cut)["f"]
        hold_px = mf.smoothstep(PPM_HOLD[0], PPM_HOLD[1], Cv["ppm_s"] * (f_cover / vw["cam"]["f"]))
        # the pixel is not the wall: below his traced foot (where the sheet's foot is lower than his he sees the beach
        # there), or the sunlit sand or sky (his stone in its own shade is at most 0.3 in linear luminance, p99; the
        # sand in sun 0.37 to 0.6)
        below = np.zeros_like(seen_v)
        if vw.get("foot"):
            fu, fv = np.array([q[0] for q in vw["foot"]], float), np.array([q[1] for q in vw["foot"]], float)
            below = Cv["v"] > np.interp(Cv["u"], fu, fv, left=np.inf, right=np.inf) + 3
        bright = his_v @ np.array([0.2126, 0.7152, 0.0722]) > 0.34
        holds_v = seen_v & ~plant & ~below & ~bright & (hold_px > 0.5)
        solid = ndimage.uniform_filter(seen_v.astype(np.float32), (int(1 / DS) | 1, int(1 / DY) | 1)) >= SOLID
        holds_v &= ndimage.binary_erosion(solid, iterations=2)
        if vw["is_cover"]:
            C, his_c, seen, k_c, plant_c, holds_c = Cv, his_v, seen_v, k, plant, holds_v
        parts.append((vw["is_cover"], his_v, holds_v, np.minimum(Cv["ppm_s"], Cv["ppm_y"]) * k))
        # where several views hold, each weighted by how squarely it sees the cell, softened over 0.5 m
        wv = ndimage.gaussian_filter((holds_v * hold_px).astype(np.float32), 0.5 / DS) * holds_v * float(vw["weight"])
        num = his_v * wv[..., None] if num is None else num + his_v * wv[..., None]
        den = wv if den is None else den + wv
        holds = holds_v if holds is None else holds | holds_v
        print(f"view {vw['name']}: {int(holds_v.sum())} cells hold", file=sys.stderr)
        if len(views) > 1:
            # each view unwrapped where it holds (grey elsewhere), to check they agree before they are averaged
            from PIL import Image as _I
            pv = np.where(holds_v[..., None], his_v, 0.18)
            _I.fromarray((np.clip(pv, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8).transpose(1, 0, 2)[::-1]).save(
                os.path.join(a.work, f"view-{vw['name']}.png"))
    stone = (C["kind"] == 0) | (C["kind"] == 1) | (C["kind"] == 3)
    if a.s_min is not None:
        holds &= (C["S"] >= a.s_min)[:, None]
        holds_c &= (C["S"] >= a.s_min)[:, None]
        parts = [(c, h, hl & (C["S"] >= a.s_min)[:, None], r) for c, h, hl, r in parts]
    his = np.where(holds[..., None], num / np.maximum(den, 1e-12)[..., None], his_c).astype(np.float32)
    if len(views) == 1:
        his = his_c
    else:
        # the cover's colour at LOW_SIGMA and above where it holds (feathered over a metre), the other views' weighted
        # mean beyond it; under that scale each view's detail (its colour over its own low pass), weighted by the
        # square of its pixels a metre on the wall, so the sharpest view draws the stains' edges
        sg = LOW_SIGMA / DS
        lo_c, _ = masked_blur(his_c, holds_c, sg)
        lo_o = np.zeros_like(his_c); w_o = np.zeros(his_c.shape[:2], np.float32)
        dnum = np.zeros_like(his_c); dden = np.zeros(his_c.shape[:2], np.float32)
        for is_c, hv, hl, res in parts:
            lo, wl = masked_blur(hv, hl, sg)
            wv = ndimage.gaussian_filter(hl.astype(np.float32), 0.5 / DS) * hl
            if not is_c:
                lo_o += lo * wv[..., None]; w_o += wv
            det = np.log(np.clip(hv / np.maximum(lo, 1e-4), 0.2, 5))
            wd = wv * np.square(res)
            dnum += det * wd[..., None]; dden += wd
        lo_o = lo_o / np.maximum(w_o, 1e-9)[..., None]
        # the other views' level matched to the cover's round each cell (their exposure and the transform leave them
        # some 13% off his at a metre, both ways): the ratio where both hold, over 3 m, and over 12 m where that is thin
        oth = w_o > 0
        both = holds_c & oth
        if both.any():
            lr = np.log(np.maximum(lo_c, 1e-4) / np.maximum(lo_o, 1e-4))
            g3, w3 = masked_blur(lr, both, 3.0 / DS)
            g12, _ = masked_blur(lr, both, 12.0 / DS)
            t = mf.smoothstep(0.05, 0.3, w3)[..., None]
            lo_o = lo_o * np.exp(g3 * t + g12 * (1 - t))
        wc = mf.smoothstep(0.3, 0.8, ndimage.gaussian_filter(holds_c.astype(np.float32), 1.0 / DS))[..., None]
        low = np.where(w_o[..., None] > 0, wc * lo_c + (1 - wc) * lo_o, lo_c)
        det = np.exp(dnum / np.maximum(dden, 1e-12)[..., None])
        his = np.where(holds[..., None], low * det, his_c).astype(np.float32)
        # how far the merge moved his colour at the light's scale, where the cover holds (1 = his spot unchanged)
        hm, _ = masked_blur(his, holds_c, LIGHT_SIGMA / DS)
        hc, _ = masked_blur(his_c, holds_c, LIGHT_SIGMA / DS)
        rr = (hm / np.maximum(hc, 1e-4))[holds_c] @ np.array([0.2126, 0.7152, 0.0722])
        print(f"merged over the cover's own at {LIGHT_SIGMA} m: p10 {np.percentile(rr, 10):.3f} p50 {np.median(rr):.3f} p90 {np.percentile(rr, 90):.3f}", file=sys.stderr)
    plant = plant_c
    k = k_c
    # metres a pixel on the wall (his 4096 px), where the cover holds
    mpp = 1 / (np.minimum(C["ppm_s"], C["ppm_y"]) * k)
    hc = holds & seen
    near_far = (float(np.percentile(mpp[hc], 5)), float(np.percentile(mpp[hc], 95)))
    S = C["S"]

    # ---- where the map is used: along the wall, what holds with FEATHER metres out past its ends; up it, the face
    # and the cap, softened over 0.3 m at the talus and the bank
    cov = holds.sum(1) / np.maximum((C["live"] & stone).sum(1), 1)
    # (over 3 m, so a stray column past the promontory's edge does not carry the ends out)
    cov = ndimage.uniform_filter1d(cov, int(3 / DS))
    good = np.nonzero(cov > 0.3)[0]
    if not len(good):
        raise SystemExit("wall_map: nothing of his holds on the wall")
    i_lo, i_hi = good[0], good[-1]
    s_lo, s_hi = S[i_lo], S[i_hi]
    # (with --s-min the near end fades over 6 m, not FEATHER: the carried rows there smeared the foot's view up the wall)
    f_lo = 6.0 if a.s_min is not None else FEATHER
    m_s = mf.smoothstep(s_lo - f_lo, s_lo, S) * (1 - mf.smoothstep(s_hi, s_hi + FEATHER, S))
    m_y = ndimage.gaussian_filter((C["live"] & stone).astype(np.float32), (0.5, 3))
    # and only near what holds: a hole narrower than about 10 m along the wall (a drape, a shrub) takes the fill; a
    # wide one under the holds (the alcove's floor behind the slump, the near wall's foot) is today's colour, not one
    # colour spread over it from a few cells at its edge. Past the ends, the carry's own rows.
    near = ndimage.gaussian_filter(holds.astype(np.float32), (NEAR_S / DS, NEAR_Y / DY))
    nC = int(CARRY / DS)
    near[:i_lo] = near[i_lo:i_lo + nC].max(0)[None]
    near[i_hi + 1:] = near[i_hi - nC:i_hi + 1].max(0)[None]
    mask = m_s[:, None] * m_y * mf.smoothstep(NEAR_K[0], NEAR_K[1], near)

    # ---- the light: the frame's linear colour over the albedo that made it (a flat grey, or a map as the GPU had
    # it: its webp decoded), at LIGHT_SIGMA and above, where the map was used in full
    if a.prev.startswith("grey:"):
        A_prev = np.full(his.shape, float(a.prev[5:]), np.float32)
    else:
        pj = json.load(open(os.path.join(a.prev, "wallmap.json")))["colour"]
        pm = (np.asarray(Image.open(os.path.join(a.prev, "wallmap.webp")).convert("RGB")).astype(np.float32) / 255) ** 2.2
        # (--prev is a folder the frame was made from, ?wallmapsrc's: the three files under their plain names)
        A_prev = np.full(his.shape, np.nan, np.float32)
        i0, j0 = int(round((pj["s0"] - S[0]) / DS)), int(round((pj["y0"] - C["Y"][0]) / DY))
        A_prev[i0:i0 + pj["ns"], j0:j0 + pj["ny"]] = pm.transpose(1, 0, 2)
    sig = LIGHT_SIGMA / DS
    if a.render:
        fr = np.asarray(Image.open(a.render).convert("RGB")).astype(np.float32) / 255
        frl = srgb_to_lin(fr)
        fx, fy = C["u"] * FRAME_SCALE, (C["v"] - FRAME_V0) * FRAME_SCALE
        in_fr = (fx >= 2) & (fx < fr.shape[1] - 2) & (fy >= 2) & (fy < fr.shape[0] - 2)
        R = sample(frl, fx.ravel().clip(0, fr.shape[1] - 1), fy.ravel().clip(0, fr.shape[0] - 1)).reshape(his.shape)
        rv = seen & in_fr & (mask > 0.98) & np.isfinite(A_prev).all(-1)
        # (the light only where the cover's cast is solid, as its holds)
        rv &= ndimage.binary_erosion(ndimage.uniform_filter(seen.astype(np.float32), (int(1 / DS) | 1, int(1 / DY) | 1)) >= SOLID, iterations=2)
        A_prev = np.nan_to_num(A_prev, nan=0.5)
        # (the light capture is made with ?heath=0, so the model's plants are not in front. No guard on green in the
        # frame: it took his moss on the alcove's roof, drawn by the map itself, for a plant, borrowed the bluer light
        # from round it, and the next round's stone came out rust red there)
        lR, wR = masked_blur(R, rv, sig)
        lA, _ = masked_blur(A_prev, rv, sig)
        light = lR / np.maximum(lA, 1e-4)
        # where the frame has nothing near (off its rows, behind a plant), the light from farther round
        lR2, _ = masked_blur(R, rv, sig * 8)
        lA2, _ = masked_blur(A_prev, rv, sig * 8)
        light2 = lR2 / np.maximum(lA2, 1e-4)
        t = mf.smoothstep(0.05, 0.3, wR)[..., None]
        light = light * t + light2 * (1 - t)
        # and where the cover's frame sees nothing near at all (only another view holds there), its median light
        _, wR2 = masked_blur(R, rv, sig * 8)
        t2 = mf.smoothstep(0.02, 0.1, wR2)[..., None]
        light = light * t2 + np.median((lR / np.maximum(lA, 1e-4))[rv], axis=0) * (1 - t2)
        if a.light_clamp:
            # (round two) the light kept within a factor of its own over 3 m: where the engine's wall and the sheet
            # differ by decimetres (the stain's edge at s 434, the grey change at s 375 to 385) the ratio takes the
            # edge, and the rounds bake it in as pale and dark blots that match his spot and show from every other view
            lb, _ = masked_blur(R, rv, 3.0 / DS)
            la, _ = masked_blur(A_prev, rv, 3.0 / DS)
            big = lb / np.maximum(la, 1e-4)
            light = np.clip(light, big / a.light_clamp, big * a.light_clamp)
        A = his / np.maximum(light, 1e-4)
        if not a.prev.startswith("grey:"):
            A = A_prev * (np.maximum(A, 1e-4) / np.maximum(A_prev, 1e-4)) ** a.damp
        np.save(os.path.join(a.work, "light.npy"), light.astype(np.float32))
        # how far the frame is from his, where the map is used in full (linear, ratio of the 0.4 m means)
        hb, _ = masked_blur(his_c, rv, sig)
        ratio = lR / np.maximum(hb, 1e-4)
        q = rv & holds
        print("frame over his, where it holds: median", np.median(ratio[q], axis=0).round(3).tolist(),
              "p10", np.percentile(ratio[q], 10, axis=0).round(3).tolist(), "p90", np.percentile(ratio[q], 90, axis=0).round(3).tolist())
        if len(views) > 1:
            oth = np.zeros(q.shape, bool)
            for is_c, _, hl, _ in parts:
                if not is_c:
                    oth |= hl
            for nm, qq in (("cover alone", q & ~oth), ("other views too", q & oth)):
                if qq.sum():
                    print(f"  where {nm} ({qq.sum() / q.sum():.0%}): median", np.median(ratio[qq], axis=0).round(3).tolist(),
                          "p10", np.percentile(ratio[qq], 10, axis=0).round(3).tolist(), "p90", np.percentile(ratio[qq], 90, axis=0).round(3).tolist())
        # and in his darkest quarter of the wall (the alcove's roof, the stains), where it swings first
        lum = hb @ np.array([0.2126, 0.7152, 0.0722])
        qd = q & (lum < np.percentile(lum[q], 25))
        print("  in his darkest quarter: median", np.median(ratio[qd], axis=0).round(3).tolist(),
              "p10", np.percentile(ratio[qd], 10, axis=0).round(3).tolist(), "p90", np.percentile(ratio[qd], 90, axis=0).round(3).tolist())
    else:
        A = his.copy()
    clipped = float((A[holds] > a.albedo_max).any(-1).mean())
    if os.environ.get("WALLMAP_DEBUG"):
        cm = holds & (A > a.albedo_max).any(-1)
        ii, jj = np.nonzero(cm)
        print("clipped s", np.percentile(S[ii], [5, 50, 95]).round(1).tolist(), "y", np.percentile(C["Y"][jj], [5, 50, 95]).round(1).tolist(),
              "A max p50", np.median(A[cm].max(-1)).round(3), "light p50", np.median(light[cm], 0).round(3).tolist() if a.render else "", file=sys.stderr)
    A = np.clip(A, 0.01, a.albedo_max)

    # ---- holes along the rows, the ends carried on
    Af = fill_holes(A, holds)
    nC = int(CARRY / DS)
    left = np.median(Af[i_lo:i_lo + nC], axis=0)
    right = np.median(Af[i_hi - nC:i_hi + 1], axis=0)
    # his detail eases into the carried rows over the last BLEND metres that hold, not a column where it stops dead
    # (from the sea and P2 that column was a seam down the whole wall)
    nB = int(BLEND / DS)
    tl = mf.smoothstep(0.0, 1.0, np.arange(nB) / nB)[:, None, None]
    Af[i_lo:i_lo + nB] = left[None] * (1 - tl) + Af[i_lo:i_lo + nB] * tl
    Af[i_hi - nB + 1:i_hi + 1] = right[None] * tl + Af[i_hi - nB + 1:i_hi + 1] * (1 - tl)
    Af[:i_lo] = left[None]
    Af[i_hi + 1:] = right[None]
    # the map's own extent: columns where the mask is anything
    keep = np.nonzero(mask.max(1) > 0.004)[0]
    j_keep = np.nonzero(mask.max(0) > 0.004)[0]
    c0, c1, r0, r1 = keep[0], keep[-1] + 1, j_keep[0], j_keep[-1] + 1
    Af, mask = Af[c0:c1, r0:r1], mask[c0:c1, r0:r1]
    info = {"s0": float(S[c0]), "ds": DS, "ns": int(c1 - c0), "y0": float(C["Y"][r0]), "dy": DY, "ny": int(r1 - r0),
            "holds_s": [float(s_lo), float(s_hi)], "metres_per_pixel_his_4096": [round(near_far[0], 4), round(near_far[1], 4)],
            "cells_hold": round(float(holds.sum() / max((C["live"] & stone).sum(), 1)), 3),
            "plant_cells": round(float((seen & plant).sum() / max(seen.sum(), 1)), 3), "clipped_at_albedo_max": round(clipped, 4), "albedo_max": a.albedo_max, "s_min": a.s_min, "light_clamp": a.light_clamp}

    # previews (s across, y up)
    def img(x):
        return Image.fromarray((np.clip(x, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8).transpose(1, 0, 2)[::-1])
    img(his).save(os.path.join(a.work, "his-unwrapped.png"))
    img(A).save(os.path.join(a.work, "albedo-raw.png"))
    img(np.where(holds[..., None], A, A * 0.25 + np.array([0.2, 0, 0.2]))).save(os.path.join(a.work, "holds.png"))
    img(Af * mask[..., None]).save(os.path.join(a.work, "map-masked.png"))
    if a.render:
        img(np.clip(light / max(np.percentile(light, 99), 1e-4), 0, 1)).save(os.path.join(a.work, "light.png"))
        # the frame over his where the map is used in full: 1 is mid grey, twice as bright white, half black
        rr = np.where(rv[..., None], np.clip(0.5 + 0.5 * np.log2(np.maximum(ratio, 1e-3)), 0, 1), 0.0) ** 2.2
        img(rr).save(os.path.join(a.work, "ratio.png"))
    json.dump(info, open(os.path.join(a.work, "info.json"), "w"), indent=1)
    print(json.dumps(info))

    if a.write:
        od = a.out or HERE
        os.makedirs(od, exist_ok=True)
        t_ = f"-{a.tag}" if (a.tag and not a.out) else ""
        N = {"webp": f"wallmap{t_}.webp", "mask": f"wallmap{t_}-mask.png", "json": f"wallmap{t_}.json"}
        enc = (np.clip(Af, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8).transpose(1, 0, 2)  # rows: y up from y0
        Image.fromarray(enc).save(os.path.join(od, N["webp"]), quality=88, method=6)
        # the mask at MASK_DS (smooth: it carries no detail of its own)
        f = int(round(MASK_DS / DS))
        mk = ndimage.zoom(mask, 1 / f, order=1)
        Image.fromarray((np.clip(mk, 0, 1) * 255 + 0.5).astype(np.uint8).T).save(os.path.join(od, N["mask"]), optimize=True)
        out = {"$comment": "Written by wall_map.py; do not edit by hand. His cover's colour as wall A's stone (kit.ts, material.ts; ?wallmap=1). "
                           "wallmap.webp: sRGB-encoded (gamma 2.2) albedo, rows from y0 up, columns from s0 along; wallmap-mask.png: where it is used.",
               "wall": 0, "colour": {k_: info[k_] for k_ in ("s0", "ds", "ns", "y0", "dy", "ny")},
               # (scipy's zoom keeps both ends: the mask's cell k is at s0 + k * ds with this ds)
               "mask": {"s0": info["s0"], "ds": (Af.shape[0] - 1) * DS / (mk.shape[0] - 1), "ns": int(mk.shape[0]),
                        "y0": info["y0"], "dy": (Af.shape[1] - 1) * DY / (mk.shape[1] - 1), "ny": int(mk.shape[1])},
               "sheet": a.sheet, "sheet_bytes": meta["bytes"], "views": [v_["name"] for v_ in views], "provenance": info,
               "prev": a.prev, "render": os.path.basename(a.render) if a.render else None}
        json.dump(out, open(os.path.join(od, N["json"]), "w"), indent=1)
        print("wrote", {f_: os.path.getsize(os.path.join(od, f_)) for f_ in N.values()})


if __name__ == "__main__":
    main()
