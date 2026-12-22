"""Buildings as one compact mesh: walls that share their top edge with a fitted roof, and a row of facts per building.

The facade itself (windows, floors, shopfronts, rooms behind the glass) is drawn by the viewer's shader from the facts,
so a town of thousands is a handful of draw calls.
"""

from __future__ import annotations

import colorsys
import math
import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass

import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import QhullError

from .raster import Grid
from .roofs import fit, principal, shape_fn, snap_planes

# facade styles, in the order of viewer/src/facade.ts
HOUSE, MASONRY, GLASS, OFFICE, SHED, STONE, CIVIC, TOWER = range(8)
WALL, PITCHED, FLAT, BLANK, TRIM = range(5)

FLOOR = {HOUSE: 2.9, MASONRY: 3.3, GLASS: 3.9, OFFICE: 3.6, SHED: 6.0, STONE: 3.4, CIVIC: 5.0, TOWER: 3.0}

# wall and roof colours by part of the world (sRGB), drawn from ordinary streets there
PALETTES = {
    "mediterranean": dict(walls=["#e8d9bd", "#e3c9a0", "#d9a679", "#efe6d6", "#c98f6b", "#ddb892", "#f0ede4", "#d4b48c"], roofs=["#a8623f", "#9a5a3c", "#b57350", "#8e5238"], pitched=0.75, style=STONE),
    "north_europe": dict(walls=["#a4553d", "#b7694c", "#e6e1d6", "#d8cbb2", "#8d4a38", "#f1eee6", "#c9b796", "#93685a"], roofs=["#5c4a42", "#4b4d52", "#7d4634", "#3f4145"], pitched=0.8, style=MASONRY),
    "alpine": dict(walls=["#efe9dc", "#e5d9c0", "#8a5f3d", "#a77b50", "#f4f1ea", "#6e4a31"], roofs=["#4e443e", "#5a3f35", "#3e4043", "#6f5645"], pitched=0.95, style=STONE),
    "us_west": dict(walls=["#e9e2d2", "#d7dcd8", "#c4cfd2", "#e5cfae", "#b8c2ae", "#f0ece3", "#c9b9a6", "#9fb0b8", "#d9b9a0", "#8f9a93"], roofs=["#6b6661", "#57534f", "#7b736a", "#8a6a55"], pitched=0.55, style=HOUSE),
    "us_east": dict(walls=["#8c4b3a", "#a05f49", "#c8b79e", "#7a4437", "#b9a58a", "#e4ddd0", "#94705c", "#d0c8ba"], roofs=["#4a4a4c", "#5a5652", "#3d3e42", "#6b5f55"], pitched=0.5, style=MASONRY),
    "east_asia": dict(walls=["#d9d6cf", "#c8c3b8", "#e6e3dc", "#b3aea4", "#cdbfa9", "#a89f94", "#dcd2c0"], roofs=["#55585c", "#6a6c6e", "#474a50", "#7a7f80"], pitched=0.45, style=OFFICE),
    "tropics": dict(walls=["#e8d6b0", "#d9b98a", "#c6d2c0", "#efe4cf", "#d59e7a", "#bfcad0", "#cdb79a"], roofs=["#8a5a45", "#7c7a76", "#9a6a4d", "#6d7274"], pitched=0.45, style=MASONRY),
    "arid": dict(walls=["#d8bf98", "#cdb087", "#e3d2b4", "#c19f78", "#e9ddc6"], roofs=["#b89f7c", "#a58d6e", "#c4ad8b"], pitched=0.05, style=STONE),
}
WEST = {"CA", "OR", "WA", "NV", "AZ", "UT", "CO", "ID", "MT", "WY", "NM", "HI", "AK", "TX"}
REGION = {
    **dict.fromkeys("IT ES PT GR HR MT CY TR MC SM VA AL ME SI IL LB".split(), "mediterranean"),
    **dict.fromkeys("GB IE NL BE DE DK SE NO FI PL CZ SK HU EE LV LT LU FR IS UA BY RO RU".split(), "north_europe"),
    **dict.fromkeys("CH AT LI".split(), "alpine"), **dict.fromkeys("JP CN KR TW HK MO".split(), "east_asia"),
    **dict.fromkeys("MA DZ TN LY EG SA AE QA OM YE JO IQ IR KW BH ML NE TD SD".split(), "arid"),
    **dict.fromkeys("AU NZ CA".split(), "us_west"),
}


def palette(country: str | None, region: str | None, elev: float) -> dict:
    if country == "US":
        return PALETTES["us_west" if (region or "").split("-")[-1] in WEST else "us_east"]
    return PALETTES[REGION.get(country or "", "tropics")]


def linear(hexcol: str) -> list[float]:
    h = hexcol.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


NAMED = {"white": "#eceae4", "black": "#2b2b2d", "grey": "#8d8d8d", "gray": "#8d8d8d", "red": "#9c4637", "brown": "#7a5540", "beige": "#d9c8a7", "yellow": "#d9b968",
         "orange": "#c4793f", "green": "#6f8465", "blue": "#6b87a3", "pink": "#d8a59b", "silver": "#b9bcbf", "tan": "#cbb189", "maroon": "#6b2f2c"}
MATERIAL = {"brick": "#94543f", "glass": "#7d8f98", "concrete": "#b3aea5", "stone": "#c2b69f", "wood": "#8b6a4a", "metal": "#a4a8ab", "plaster": "#e4dccb",
            "cement_block": "#a8a49b", "timber_framing": "#dcd0b8", "sandstone": "#c9a877", "limestone": "#d6cbb3", "marble": "#e6e2da", "clad": "#cfcac0"}
ROOF_MATERIAL = {"roof_tiles": "#a4603f", "slate": "#4b4e54", "metal": "#8f9496", "copper": "#7fa592", "concrete": "#9a968e", "thatch": "#9c8555", "tar_paper": "#4a4846",
                 "gravel": "#8f897d", "grass": "#6a7c48", "wood": "#7d6248", "glass": "#8aa0aa", "eternit": "#77797b"}


def tag_colour(v: str | None) -> list[float] | None:
    if not v:
        return None
    v = v.strip().lower()
    v = NAMED.get(v, v)
    try:
        return linear(v) if len(v.lstrip("#")) == 6 else None
    except ValueError:
        return None


@dataclass
class Job:
    poly: object
    base: float  # lowest ground at the footprint
    ground: float  # typical ground
    height: float | None  # from the map, metres above ground
    min_height: float
    floors: int | None
    shape: str | None
    pitched: bool
    style: int
    seed: int
    blank: list  # (edge key) handled by neighbours
    patch: np.ndarray | None  # measured roof heights around the footprint
    origin: tuple  # x, z of the patch's first sample, and its cell
    near: bool
    along: bool = True
    measured: bool = False


def _walls(loops, base, uvs, kinds, bay_offset=0.0):
    """Quads down each ring. Each wall carries metres along itself, its length, and height above the base."""
    P, N, UV, K, T = [], [], [], [], []
    n = 0
    for loop in loops:
        m = len(loop)
        for i in range(m):
            a, b = loop[i], loop[(i + 1) % m]
            dx, dz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dz)
            if L < 0.05:
                continue
            nx, nz = dz / L, -dx / L
            P += [(a[0], base, a[1]), (b[0], base, b[1]), (b[0], b[2], b[1]), (a[0], a[2], a[1])]
            N += [(nx, 0, nz)] * 4
            UV += [(0, 0, L), (L, 0, L), (L, b[2] - base, L), (0, a[2] - base, L)]
            K += [kinds] * 4
            T += [(n, n + 1, n + 2), (n, n + 2, n + 3)]
            n += 4
    return P, N, UV, K, T


def _outward(P, N, T, poly):
    """Turn every wall quad so its normal points out of the footprint."""
    for q in range(0, len(P), 4):
        mx, mz = (P[q][0] + P[q + 1][0]) / 2, (P[q][2] + P[q + 1][2]) / 2
        if shapely.contains_xy(poly, mx + N[q][0] * 0.05, mz + N[q][2] * 0.05):
            for j in range(q, q + 4):
                N[j] = (-N[j][0], 0, -N[j][2])
        # winding must agree with the normal
        a, b, d = np.array(P[q]), np.array(P[q + 1]), np.array(P[q + 3]) + np.array([0, 1e-3, 0])
        if np.dot(np.cross(b - a, d - a), N[q]) < 0:
            t = q // 2
            T[t], T[t + 1] = (q, q + 2, q + 1), (q, q + 3, q + 2)


def build_one(j: Job):
    poly = j.poly
    if poly.is_empty or poly.area < 4:
        return None
    rng = np.random.default_rng(j.seed)
    top_flat = True
    sample = None
    measured = False
    if j.patch is not None:
        x0, z0, cell = j.origin
        h, w = j.patch.shape
        gx, gz = np.meshgrid(x0 + np.arange(w) * cell, z0 + np.arange(h) * cell)
        core = poly.buffer(-0.7)
        if core.area < poly.area * 0.25:
            core = poly.buffer(-0.25)
        m = shapely.contains_xy(core, gx.ravel(), gz.ravel()).reshape(h, w) & np.isfinite(j.patch) if core.area > 1 else np.zeros((h, w), bool)
        if m.sum() >= 6:
            y = j.patch[m]
            med = float(np.median(y))
            if med - j.ground > 2.0:
                lo, hi = np.percentile(y, [8, 96])
                m2 = m & (j.patch > max(j.ground + 1.8, lo - 3.5)) & (j.patch < hi + (3.5 if j.style in (HOUSE, STONE) else 12))
                if m2.sum() >= 6:
                    yy, _ = snap_planes(gx[m2], gz[m2], j.patch[m2].astype(np.float64), tol=0.22 if cell < 0.8 else 0.35, rng=rng)
                    field = np.zeros((h, w))
                    field[m2] = yy
                    idx = ndimage.distance_transform_edt(~m2, return_distances=False, return_indices=True)
                    field = field[tuple(idx)]
                    slope = np.ptp(yy)
                    top_flat = slope < 0.9 or (np.abs(yy - np.median(yy)) < 0.25).mean() > 0.55

                    def sample(x, z, f=field):
                        r, c = (np.asarray(z) - z0) / cell, (np.asarray(x) - x0) / cell
                        return ndimage.map_coordinates(f, [r, c], order=1, mode="nearest")
                    measured = True
    if sample is None:
        H = j.height or ((j.floors or 0) * FLOOR[j.style] + (1.0 if j.floors else 0)) or None
        if H is None:
            a = poly.area
            H = {HOUSE: 6.4, SHED: 6.0, STONE: 8.5, CIVIC: 12}.get(j.style, 9.5) * (0.8 + 0.4 * rng.random()) * (0.55 if a < 35 else 1)
        kind = j.shape or ("gabled" if j.pitched and poly.area < 700 else "flat")
        kind = {"gambrel": "gabled", "saltbox": "gabled", "half_hipped": "hipped", "onion": "dome", "sawtooth": "flat", "spherical": "dome"}.get(kind, kind)
        ang, L, W = principal(poly)
        if kind == "gabled" and (poly.area / max(L * W, 1) < 0.78 or L / max(W, 1) < 1.05):
            kind = "hipped"
        pitch = {"gabled": 0.62, "hipped": 0.5, "pyramidal": 0.7, "skillion": 0.2}.get(kind, 0.5) * (0.85 + 0.3 * rng.random())
        rise = {"gabled": W / 2 * pitch, "hipped": W / 2 * pitch, "pyramidal": W / 2 * pitch}.get(kind, 0)
        rise = min(rise, 6.0)
        eave = max(2.2, H - (rise * (1.0 if j.height else 0.0)))
        sample = shape_fn(poly, j.ground + eave, kind, pitch, along=j.along, ridge=rise if rise else None)
        top_flat = kind == "flat"
    try:
        V, T, loops = fit(poly, sample, tol=0.3 if j.near else 0.8, max_pts=90 if j.near else 24, step=0.75 if j.near else 2.0)
    except (QhullError, ValueError, RuntimeError):  # a sliver of a footprint; counted by the caller
        return None
    if not len(T):
        return None
    base = j.base - 1.0 if j.min_height < 0.5 else j.ground + j.min_height
    parapet = 0.0
    if top_flat and j.near and poly.area > 60 and j.style not in (SHED,):
        parapet = 0.35 + 0.55 * rng.random()
    P, N, UV, K, W = _walls([[(p[0], p[1], p[2] + parapet) for p in lp] for lp in loops], base, None, WALL)
    _outward(P, N, W, poly)
    if parapet:  # the inside of the parapet and its cap
        n0 = len(P)
        nq = len(P) // 4
        for q in range(nq):
            i = q * 4
            nx, _, nz = N[i]
            a, b, c, d = P[i], P[i + 1], P[i + 2], P[i + 3]
            t = 0.28
            ai, bi = (a[0] - nx * t, a[2] - nz * t), (b[0] - nx * t, b[2] - nz * t)
            k = len(P)
            P += [(ai[0], d[1] - parapet, ai[1]), (bi[0], c[1] - parapet, bi[1]), (bi[0], c[1], bi[1]), (ai[0], d[1], ai[1])]
            N += [(-nx, 0, -nz)] * 4
            P += [(a[0], d[1], a[2]), (b[0], c[1], b[2]), (bi[0], c[1], bi[1]), (ai[0], d[1], ai[1])]
            N += [(0, 1, 0)] * 4
            UV += [(0, 0, 1)] * 8
            K += [TRIM] * 8
            for o in (k, k + 4):
                p0, p1, p2 = np.array(P[o]), np.array(P[o + 1]), np.array(P[o + 2])
                f = [(o, o + 1, o + 2), (o, o + 2, o + 3)]
                if np.dot(np.cross(p1 - p0, p2 - p0), N[o]) < 0:
                    f = [(o, o + 2, o + 1), (o, o + 3, o + 2)]
                W += f
    # roof triangles, flat shaded; steep ones are wall
    A = V[T]
    nrm = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
    flip = nrm[:, 1] < 0
    A[flip] = A[flip][:, ::-1]
    nrm[flip] *= -1
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    n0 = len(P)
    rk = np.where(nrm[:, 1] < 0.35, BLANK, np.where(nrm[:, 1] > 0.985, FLAT, PITCHED))
    down = np.column_stack([nrm[:, 0], nrm[:, 2]])
    ln = np.maximum(np.linalg.norm(down, axis=1, keepdims=True), 1e-6)
    down = np.where(ln > 0.02, down / ln, [[1.0, 0.0]])
    # tiles run down the slope: u across it, v along it
    c = A.reshape(-1, 3)
    d = np.repeat(down, 3, 0)
    ny = np.repeat(np.maximum(nrm[:, 1], 0.2), 3)
    u = -c[:, 0] * d[:, 1] + c[:, 2] * d[:, 0]
    v = (c[:, 0] * d[:, 0] + c[:, 2] * d[:, 1]) / ny
    cx, cz = poly.centroid.x, poly.centroid.y
    u0, v0 = np.floor(u.min()), np.floor(v.min())
    Pos = np.vstack([np.array(P, np.float64).reshape(-1, 3), c])
    Nor = np.vstack([np.array(N, np.float64).reshape(-1, 3), np.repeat(nrm, 3, 0)])
    Uv = np.vstack([np.array(UV, np.float64).reshape(-1, 3), np.column_stack([u - u0, v - v0, np.ones(len(u))])])
    Kin = np.concatenate([np.array(K, np.uint8), np.repeat(rk, 3).astype(np.uint8)])
    Tri = np.vstack([np.array(W, np.int64).reshape(-1, 3), np.arange(len(c)).reshape(-1, 3) + n0])
    top = float(V[:, 1].max())
    extras = []
    if j.near and top_flat and poly.area > 140:  # plant, stair heads and vents that the plane fit smoothed away
        inner = poly.buffer(-2.2)
        if inner.area > 12:
            bx0, bz0, bx1, bz1 = inner.bounds
            for _ in range(int(min(9, 1 + poly.area / 160))):
                x, z = rng.uniform(bx0, bx1), rng.uniform(bz0, bz1)
                if shapely.contains_xy(inner, x, z):
                    s = rng.uniform(0.5, 1.5, 2) * (1.6 if rng.random() < 0.25 else 1)
                    extras.append((x, float(sample(np.array([x]), np.array([z]))[0]), z, s[0], s[1], rng.uniform(0.6, 2.4), principal(poly)[0]))
    elif j.near and not top_flat and j.style in (HOUSE, STONE, MASONRY) and rng.random() < 0.8:
        r = V[V[:, 1].argmax()]
        x, z = r[0] * 0.72 + cx * 0.28 + rng.uniform(-1, 1), r[2] * 0.72 + cz * 0.28 + rng.uniform(-1, 1)
        if shapely.contains_xy(poly, x, z):
            extras.append((x, float(sample(np.array([x]), np.array([z]))[0]) - 0.4, z, 0.38, 0.55, 1.7, principal(poly)[0]))
    for x, y, z, sx, sz, h, a in extras:
        ca, sa = math.cos(a), math.sin(a)
        corner = [(-sx, -sz), (sx, -sz), (sx, sz), (-sx, sz)]
        q = [(x + p * ca - r * sa, z + p * sa + r * ca) for p, r in corner]
        BP, BN = [], []
        for i in range(4):
            (ax, az), (bx, bz) = q[i], q[(i + 1) % 4]
            l = math.hypot(bx - ax, bz - az)
            nx, nz = (bz - az) / l, -(bx - ax) / l
            BP += [(ax, y - .2, az), (ax, y + h, az), (bx, y + h, bz), (bx, y - .2, bz)]
            BN += [(nx, 0, nz)] * 4
        BP += [(q[0][0], y + h, q[0][1]), (q[3][0], y + h, q[3][1]), (q[2][0], y + h, q[2][1]), (q[1][0], y + h, q[1][1])]
        BN += [(0, 1, 0)] * 4
        o = len(Pos)
        Pos = np.vstack([Pos, BP]); Nor = np.vstack([Nor, BN]); Uv = np.vstack([Uv, np.zeros((20, 3))])
        Kin = np.concatenate([Kin, np.full(20, TRIM, np.uint8)])
        Tri = np.vstack([Tri, [(o + 4 * i + a_, o + 4 * i + b_, o + 4 * i + c_) for i in range(5) for a_, b_, c_ in ((0, 1, 2), (0, 2, 3))]])
    return Pos.astype(np.float32), Nor.astype(np.float32), Uv.astype(np.float32), Kin, Tri.astype(np.uint32), base, top, measured, top_flat


def style_of(p: dict, height: float | None, area: float, pal: dict, rng, old: bool) -> int:
    c, s, m = p.get("class"), p.get("subtype"), p.get("facade_material")
    h = height or 0
    if s == "religious" or c in ("church", "cathedral", "chapel", "mosque", "temple", "castle", "government", "civic", "monument", "library", "museum", "train_station"):
        return CIVIC
    if s in ("industrial", "agricultural", "outbuilding", "service") or c in ("warehouse", "hangar", "garage", "garages", "shed", "barn", "greenhouse", "roof", "carport"):
        return SHED
    if m == "glass":
        return GLASS
    if h > 70:
        return GLASS if rng.random() < 0.6 else TOWER
    if h > 32:
        return TOWER if rng.random() < 0.45 or s == "residential" else (OFFICE if rng.random() < 0.6 else GLASS)
    if c in ("house", "detached", "bungalow", "semidetached_house", "terrace", "cabin", "farm"):
        return STONE if pal["style"] == STONE else HOUSE
    if s == "commercial" and area > 1800 and h < 12:
        return SHED
    if s in ("commercial", "medical", "education") and h > 12:
        return OFFICE if rng.random() < 0.5 else MASONRY
    if s == "commercial":
        return MASONRY
    if h > 14 and pal["style"] == HOUSE:
        return MASONRY
    return pal["style"]


def assemble(items: list, workers: int | None = None) -> dict:
    """Run every job and pack the results. `items` is a list of (Job, facts) with facts a dict of colours and flags."""
    workers = workers or os.cpu_count() or 2
    jobs = [j for j, _ in items]
    if len(jobs) > 200 and workers > 1:
        with ProcessPoolExecutor(workers) as ex:
            res = list(ex.map(build_one, jobs, chunksize=max(8, len(jobs) // (workers * 12))))
    else:
        res = [build_one(j) for j in jobs]
    pos, nor, uv, kind, tri, bid, facts, spans = [], [], [], [], [], [], [], []
    nv = nt = 0
    for (j, f), r in zip(items, res):
        if r is None:
            continue
        P, N, U, K, T, base, top, measured, flat = r
        i = len(facts)
        facts.append([*f["wall"], j.style, *f["roof"], (j.seed % 997) / 997, FLOOR[j.style], j.ground, top, f.get("shop", 0),
                      f.get("near", 1), j.base, 1.0 if measured else (0.5 if j.height else 0.0), 1.0 if flat else 0.0])
        spans.append([f["key"], nt * 3, len(T) * 3, *map(float, (P[:, 0].min(), base, P[:, 2].min(), P[:, 0].max(), top, P[:, 2].max()))])
        pos.append(P); nor.append(N); uv.append(U); kind.append(K); tri.append(T + nv); bid.append(np.full(len(P), i, np.uint32))
        nv += len(P)
        nt += len(T)
    lost = sum(r is None for r in res)
    if lost > 0.05 * len(res) + 3:
        print(f"warning: {lost} of {len(res)} footprints could not be roofed")
    if not pos:
        return {}
    return dict(position=np.vstack(pos), normal=np.vstack(nor), uv=np.vstack(uv), kind=np.concatenate(kind), index=np.vstack(tri), building=np.concatenate(bid),
                facts=np.array(facts, np.float32), spans=spans)
