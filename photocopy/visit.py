"""The round a visitor makes: up to six spots from which `place see` shows a place whenever nobody says where from. The same ones each time, so that whoever
works on it sees all of it and not only the corner they are at, and beside each picture the open photos of what is seen there.

The worlds that agents made lost most of their marks at one or two spots which their makers had never looked from: trees before the castle, a street without
its cars, a church told without its back. Where one stands is reckoned from the map and from where people stood who took pictures. What grows there does not
count, and neither does the file: so whatever hides a landmark hides it in the picture too.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import numpy as np
import shapely

MOST = 6
EYE = 1.65
LENS = 55.0  # degrees the picture is high
WIDE = math.degrees(2 * math.atan(math.tan(math.radians(LENS / 2)) * 16 / 9))
REACH = 380.0
SQUARE = r"square|plaza|pla[çc]a|platz|markt|piazza|campo\b|place |plac |rynek|n[aá]m[eě]st|trg\b|praça|largo|torg|green\b|common\b"


def _bare(w) -> np.ndarray:
    """How high the ground and the houses on it stand, without a tree."""
    from . import surface
    houses = sorted(((p, float(h or 6)) for p, h, *_ in w.data.get("footprints") or []), key=lambda q: q[1])
    return np.asarray(w.ground[0]) + (surface.rasterize([(p, h) for p, h in houses], w.grids[0], np.float32) if houses else 0)


def _eyes(w, bare: np.ndarray) -> np.ndarray:
    """Where a visitor may stand, x, y, z: on streets, paths, bridges and squares, dry and clear of the walls."""
    from . import bridges
    g, P = w.grids[0], []
    near = w.data["near"]
    for f in near.get("segment", []):
        if f.props.get("subtype", "road") == "road" and f.geom.geom_type == "LineString" and f.geom.length > 8 and f.props.get("class") not in ("motorway", "trunk", "driveway"):
            P.append(shapely.get_coordinates(shapely.line_interpolate_point(f.geom, np.arange(4, f.geom.length, 12)))[:, :2])
    for k in ("land_use", "infrastructure", "land"):
        for f in near.get(k, []):
            if f.props.get("class") in ("plaza", "pedestrian", "square", "viewpoint", "park", "garden"):
                x0, z0, x1, z1 = f.geom.bounds
                X, Z = (v.ravel() for v in np.meshgrid(np.arange(x0, x1 + 1, 12), np.arange(z0, z1 + 1, 12)))
                m = shapely.contains_xy(f.geom, X, Z) if f.geom.area > 0 else np.ones(len(X), bool)
                P.append(np.column_stack([X[m], Z[m]]))
    P = np.concatenate(P) if P else np.zeros((0, 2))
    P = P[(np.hypot(*P.T) < REACH) & g.contains(P[:, 0], P[:, 1], 8)]
    if not len(P):
        return np.zeros((0, 3))
    x, z = P.T
    ground = w.height(x, z)
    deck = bridges.deck_height(w, x, z)
    foot = np.fmax(ground, deck)
    ring = [(3 * math.sin(a), 3 * math.cos(a)) for a in np.arange(0, 2 * math.pi, .785)]
    ok = np.all([g.sample(bare, x + a, z + b) < foot + 1.2 for a, b in ring], 0)  # no wall within an arm's reach
    wet = (w.data.get("wet") or {}).get(0)
    if wet is not None:
        ok &= (g.sample(np.asarray(wet, np.float32), x, z) < .01) | np.isfinite(deck)
    return np.column_stack([x, foot + EYE, z])[ok]


def _shown(w, bare: np.ndarray, E: np.ndarray, q: dict) -> np.ndarray:
    """The share of a landmark, foot to top and side to side, that each eye sees past the houses."""
    g, at = w.grids[0], np.array([q["x"], q["z"]])
    to = at - E[:, [0, 2]]
    d = np.maximum(np.hypot(*to.T), 1)
    side = np.column_stack([-to[:, 1], to[:, 0]]) / d[:, None] * min(q["wide"] / 2, 20)
    foot, f = float(w.height(*at)[0]), np.linspace(.03, .985, 60)
    own = q["own"].buffer(2.5)
    got = np.zeros(len(E))
    for j in (-.7, 0, .7):
        X = E[:, None, 0] + (to[:, None, 0] + side[:, None, 0] * j) * f
        Z = E[:, None, 2] + (to[:, None, 1] + side[:, None, 1] * j) * f
        stands = np.where(shapely.contains_xy(own, X, Z), -1e9, g.sample(bare, X.ravel(), Z.ravel()).reshape(X.shape))
        for k in (.2, .55, .92):
            got += (stands <= E[:, None, 1] + (foot + k * q["tall"] - E[:, None, 1]) * f + .1).all(1) / 9
    return got


def _free(w, bare: np.ndarray, E: np.ndarray, far: float = 160.0) -> np.ndarray:
    """How far each eye sees level before a wall stops it, for every ten degrees of the compass."""
    g, d = w.grids[0], np.concatenate([np.arange(2, 30, 1.5), np.arange(30, far + 1, 5)])
    out = np.zeros((len(E), 36))
    for i in range(36):
        a = math.radians(10 * i)
        X, Z = E[:, None, 0] + math.sin(a) * d, E[:, None, 2] - math.cos(a) * d
        stop = g.sample(bare, X.ravel(), Z.ravel()).reshape(X.shape) > E[:, None, 1] + .4
        out[:, i] = np.where(stop.any(1), d[stop.argmax(1)], far)
    return out


def _ahead(F: np.ndarray, yaw: np.ndarray, half: int = 2) -> np.ndarray:
    """The nearest wall in the middle of a look, in metres."""
    k = np.rint(np.asarray(yaw) / 10).astype(int)
    return np.min([F[np.arange(len(F)), (k + i) % 36] for i in range(-half, half + 1)], 0)


def _leaves(w, E: np.ndarray, far: float = 45.0) -> np.ndarray:
    """Whether a crown near by fills the level look of each eye, for every ten degrees of the compass. Nobody takes a picture into a tree."""
    from scipy.spatial import cKDTree
    out, T = np.zeros((len(E), 36)), w.data.get("trees")
    if T is None or not len(T) or not len(E):
        return out
    for i, some in enumerate(cKDTree(T[:, [0, 2]]).query_ball_point(E[:, [0, 2]], far)):
        t = T[some]
        dx, dz = t[:, 0] - E[i, 0], t[:, 2] - E[i, 2]
        d = np.maximum(np.hypot(dx, dz), .5)
        m = (t[:, 1] + t[:, 3] > E[i, 1] + .06 * d) & (t[:, 1] + .25 * t[:, 3] < E[i, 1] + .25 * d)  # its top over the line, its lowest leaves under it
        half = np.degrees(np.arctan2(t[m, 4], d[m]))
        az = np.degrees(np.arctan2(dx[m], -dz[m]))
        if m.any():
            out[i] = (np.abs((np.arange(36)[:, None] * 10 - az + 180) % 360 - 180) < half).any(1)
    return out


def _over(w, bare: np.ndarray, E: np.ndarray, G: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """From eyes that stand high over a town: how many of its houses the best look takes in, and which way that is."""
    g, n, yaw = w.grids[0], np.zeros(len(E)), np.zeros(len(E))
    H = [(p.centroid.x, p.centroid.y, float(h or 6)) for p, h, *_ in w.data.get("footprints") or [] if p.area > 40]
    if len(H) < 40 or not len(E):
        return n, yaw
    H = np.array(H)
    low = float(np.median(w.height(H[:, 0], H[:, 1])))
    high = np.flatnonzero(E[:, 1] - EYE > low + 5)
    top = w.height(H[:, 0], H[:, 1]) + .85 * H[:, 2]
    f, bare = np.linspace(.03, .96, 40), np.maximum(bare, np.asarray(w.top[0]))  # (here the woods do count: a path through them shows no town)
    for i in high[np.argsort(-E[high, 1])][:400]:
        e = E[i]
        d = np.hypot(H[:, 0] - e[0], H[:, 1] - e[2])
        m = (d > 40) & (d < 500)
        P = e + (np.column_stack([H[m, 0], top[m], H[m, 1]]) - e)[:, None] * f[None, :, None]
        seen = (g.sample(bare, P[..., 0].ravel(), P[..., 2].ravel()).reshape(P.shape[:2]) < P[..., 1] + .5).all(1)
        az = np.degrees(np.arctan2(H[m, 0] - e[0], e[2] - H[m, 1]))[seen]
        near = np.minimum(1, 120 / d[m][seen])  # (a roof far off is a speck)
        c = [near[np.abs((az - a + 180) % 360 - 180) < .4 * WIDE].sum() * G[i, a // 10] for a in range(0, 360, 10)]
        n[i], yaw[i] = max(c), 10 * int(np.argmax(c))
    return n, yaw


def spots(w, known: list[dict], cameras: list = (), most: int = MOST) -> list[dict]:
    """at: x, y, z, yaw, pitch, lens as `still` has them; up: metres above the ground, where that is not a man's height; of: which landmarks are seen there, the first the one it is for; what: in words.
    `known` is what scout.py keeps of the landmarks, the best known first, and `cameras` are spots, LAT, LON, where people took pictures."""
    bare = _bare(w)
    E = _eyes(w, bare)
    L, squares = [], []
    for i, q in enumerate(known):
        own = shapely.Polygon(np.column_stack(w.frame.xz(*np.array(q["poly"]).T))) if q.get("poly") else shapely.Point(*map(float, w.frame.xz(*q["at"]))).buffer(3)
        c = own.centroid
        if math.hypot(c.x, c.y) > REACH + 60:
            continue
        if q.get("poly") is None:
            squares.append((i, c, q["name"]))
            continue
        some = [float(h or 0) for p, h, *_ in w.data.get("footprints") or [] if p.intersects(own) and p.intersection(own).area > .3 * p.area]
        x0, z0, x1, z1 = own.bounds
        X, Z = (v.ravel() for v in np.meshgrid(np.arange(x0, x1, 1.0), np.arange(z0, z1, 1.0)))
        if (m := shapely.contains_xy(own, X, Z)).sum() > 8:  # a steeple the map says nothing of, as the survey has it
            some.append(min(float(np.percentile(w.height(X[m], Z[m], "top") - w.height(X[m], Z[m]), 99)), 120.0))
        L.append(dict(i=i, name=q["name"], front=q.get("front"), x=c.x, z=c.y, own=own, tall=max(float(q.get("tall") or 0), *some, 5.0), wide=max(math.sqrt(own.area), 4.0)))
    out: list[dict] = []
    add = lambda e, yaw, pitch, of, what: out.append(dict(at=[float(e[0]), float(e[1]), float(e[2]), float(yaw) % 360, round(float(pitch), 1), LENS], of=of, what=what))
    if len(E):
        F, B = _free(w, bare, E), _leaves(w, E)
        G = 1 - .8 * np.mean([B[:, (np.arange(36) + a) % 36] for a in (-2, -1, 0, 1, 2)], 0)  # how much of the middle of each look the leaves leave
        cams = np.column_stack(w.frame.xz(*np.array(cameras, float)[:, :2].T)) if len(cameras) else np.zeros((0, 2))
        here = np.array([min(float(np.exp(-((cams - e) ** 2).sum(1) / 2 / 15 ** 2).sum()) / 3, 1) if len(cams) else 0 for e in E[:, [0, 2]]])
        off = lambda q: np.degrees(np.arctan2(q["x"] - E[:, 0], E[:, 2] - q["z"]))
        S, D, Y = (np.array(v) if L else np.zeros((0, len(E))) for v in ([_shown(w, bare, E, q) for q in L], [np.hypot(E[:, 0] - q["x"], E[:, 2] - q["z"]) for q in L], [off(q) for q in L]))
        up = np.array([np.degrees(np.arctan2(w.height(q["x"], q["z"])[0] + q["tall"] - E[:, 1], np.maximum(D[k], 1))) for k, q in enumerate(L)])
        wide = np.array([2 * np.degrees(np.arctan(q["wide"] / 2 / np.maximum(D[k], 1))) for k, q in enumerate(L)])
        aside = lambda a, b: np.abs((a - b + 180) % 360 - 180)
        within = lambda yaw: [L[k]["i"] for k in range(len(L)) if aside(Y[k, j], yaw) < .42 * WIDE and S[k, j] > .5 and max(up[k, j] / 26, wide[k, j] / 48) > .1]
        # over the roofs, where the town has such a spot
        n, way = _over(w, bare, E, G)
        if (v := n * (1 + .5 * here) * (_ahead(F, way) > 20)).max() > 25:
            j = int(np.argmax(v))
            add(E[j], way[j], -6, within(way[j]), "the town from above its roofs")
        # across the square, to the fronts on its other side
        named = [q for q in squares if re.search(SQUARE, q[2], re.I)][:2]
        near = np.max([np.exp(-np.hypot(E[:, 0] - x, E[:, 2] - z) ** 2 / 2 / 70 ** 2) * k for x, z, k in [(0, 0, .8), *((c.x, c.y, 1.0) for _, c, _ in named)]], 0)
        cone = np.stack([F[:, (np.arange(36) + a) % 36] for a in (-3, -2, -1, 0, 1, 2, 3)])
        fit = np.clip(cone, 0, 90).mean(0) * (cone.min(0) > 9) * ((cone < 130).mean(0) > .8) * (near * (1 + .4 * here))[:, None] * G
        if fit.max() > 22:
            j, a = np.unravel_index(int(np.argmax(fit)), fit.shape)
            it = next((q for q in named if math.hypot(E[j, 0] - q[1].x, E[j, 2] - q[1].y) < 90), None)
            add(E[j], 10 * a, 5, [*([it[0]] if it else []), *within(10 * a)], it[2] if it else "the open place in the middle")
        # and before each landmark, the best known first: all of it in the picture, with something of its street, and another one beside it if there is
        taken = {i for s in out[1:] for i in s["of"][1:2]}
        for k, q in enumerate(L):
            if len(out) >= most - 1:
                break
            if q["i"] in taken:
                continue
            size = np.maximum(up[k] / 24, wide[k] / 42)
            fits = np.exp(-(np.log2(np.maximum(size, 1e-3)) / .8) ** 2 / 2) * (up[k] < 38) * (wide[k] < 62)
            clear = np.clip(_ahead(F, Y[k]) / np.minimum(.6 * np.maximum(D[k] - q["wide"] / 2, 8), 22), 0, 1)
            more = sum((aside(Y[m], Y[k]) < .42 * WIDE) & (S[m] > .6) & (np.maximum(up[m] / 24, wide[m] / 42) > .2) for m in range(len(L)) if m != k) if len(L) > 1 else 0
            far = np.min([np.hypot(E[:, 0] - s["at"][0], E[:, 2] - s["at"][2]) + aside(Y[k], s["at"][3]) for s in out], 0) if out else 1e3
            v = S[k] * fits * clear * (1 + .5 * here + .25 * np.minimum(more, 2)) * (far > 55) * (S[k] > .5)
            if q["front"] is not None:  # nobody photographs a church from behind when they can stand before its doors
                v = v * (.7 + .3 * np.cos(np.radians(Y[k] + 180 - q["front"])))
            v = v * G[np.arange(len(E)), np.rint(Y[k] / 10).astype(int) % 36]
            j = int(np.argmax(v))
            if v[j] > .2:
                low = math.degrees(math.atan2(float(w.height(q["x"], q["z"])[0]) - E[j, 1], D[k, j]))
                add(E[j], Y[k, j], np.clip((up[k, j] + max(low, -14)) / 2, max(up[k, j] - .42 * LENS, -12), 20), [q["i"], *(i for i in within(Y[k, j]) if i != q["i"])], q["name"])
                taken |= set(out[-1]["of"][1:2])
    # and all of it from the air, with the noon sun behind one: from there one sees roofs, trees and the backs of things
    a = math.radians(180 if w.frame.lat >= 0 else 0)
    x, z = 230 * math.sin(a), -230 * math.cos(a)
    y = max(float(w.height(0, 0)[0]) + 85, float(w.height(x, z)[0]) + 45)
    out.append(dict(at=[x, y, z, math.degrees(a + math.pi) % 360, -21.0, 50.0], of=[], up=y - float(w.height(x, z)[0]), what="all of it, from the air"))
    return out


def hidden(w, s: dict, known: list[dict]) -> int:
    """How many trees stand between the eye and what a spot is for."""
    T = w.data.get("trees")
    if not s["of"] or T is None or not len(T):
        return 0
    x, y, z = s["at"][:3]
    tx, tz = (float(v) for v in w.frame.xz(*known[s["of"][0]]["at"]))
    d = math.hypot(tx - x, tz - z)
    ux, uz = (tx - x) / max(d, 1), (tz - z) / max(d, 1)
    along, off = (T[:, 0] - x) * ux + (T[:, 2] - z) * uz, np.abs((T[:, 0] - x) * uz - (T[:, 2] - z) * ux)
    aim = y + along / max(d, 1) * (float(w.height(tx, tz)[0]) + .6 * float(known[s["of"][0]].get("tall") or 8) - y)
    return int(((along > 1) & (along < d - 3) & (off < T[:, 4]) & (T[:, 1] + T[:, 3] > aim)).sum())


def round_(w, out: Path) -> tuple[list[dict], list[dict]]:
    """The spots of a place, reckoned once and kept in its folder, and the landmarks they are for."""
    kept, told = out / "visit.json", out / "scout" / "known.json"
    try:
        q = json.loads(told.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        q = dict(known=[], cameras=[])
    if not kept.is_file() or told.is_file() and told.stat().st_mtime > kept.stat().st_mtime:
        kept.write_text(json.dumps(spots(w, q["known"], q["cameras"])))
    return json.loads(kept.read_text()), q["known"]


def photos(out: Path, s: dict, known: list[dict]) -> Path | None:
    """The sheet of open photos that shows what a spot is for, or else the town."""
    some = [out / "scout" / f"{known[k]['slug']}.jpg" for k in s["of"]]
    return next((p for p in [*some, out / "scout" / "town.jpg"] if p.is_file()), None)


def side_by_side(p: Path) -> list:
    """A sheet of photos that is taller than it is wide, cut between two of its rows into halves: beside a picture they show twice as large."""
    from PIL import Image
    im = Image.open(p).convert("RGB")
    if im.height < 1.2 * im.width:
        return [np.asarray(im)]
    white = np.flatnonzero((np.asarray(im.convert("L")) > 245).all(1))
    cut = white[np.argmin(np.abs(white - im.height / 2))] if len(white) else im.height // 2
    if not .25 * im.height < cut < .75 * im.height:
        cut = im.height // 2
    return [np.asarray(im)[:int(cut)], np.asarray(im)[int(cut) + 1:]]
