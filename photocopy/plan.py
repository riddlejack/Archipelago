"""The houses of a place on a numbered map, and a list that says of each where it is and what the program takes it for.

Whoever has a photo of a street wants to say "the third house from the corner is ochre", and a touch wants a spot on the Earth: this is the way from one to the other.
"""

from __future__ import annotations

import math
import unicodedata
from pathlib import Path

import numpy as np
import shapely

LEAST = 25  # square metres: what is smaller is a shed or a kiosk


def rows(w, x: float, z: float, within: float) -> list[dict]:
    """The houses round a spot, from north to south in strips and from west to east in each, so that neighbours on the map are neighbours in the list."""
    known = {f.props.get("id"): f for f in (w.data.get("near") or {}).get("building", [])}
    kin = dict(zip((s[0] for s in (w.data.get("buildings") or {}).get("spans", [])), w.data.get("faces") or []))
    out = []
    for (poly, tall, *_), key in zip(w.data["footprints"], w.data["footprint_keys"]):
        if poly.is_empty or poly.area < LEAST or poly.distance(shapely.Point(x, z)) > within:
            continue
        p = poly.representative_point()
        f = known.get(key) or known.get(str(key).split("/")[0])
        la, lo = w.frame.latlon(p.x, p.y)
        out.append(dict(key=key, poly=poly, x=p.x, z=p.y, spot=f"{la:.6f},{lo:.6f}", tall=float(tall), kin=kin.get(key, ""), name=(f.name if f else None) or "", mapped=[f"{k} {v}" for k, t in (("wall", "facade_color"), ("roof", "roof_color")) if f and (v := f.props.get(t))], what=(f.props.get("class") or f.props.get("subtype") or "") if f else ""))
    out.sort(key=lambda q: (int((q["z"] - z) // 40), q["x"]))
    return out


def draw(w, some: list[dict], x: float, z: float, within: float, into: Path, wide: int = 1500) -> Path:
    from PIL import Image, ImageDraw, ImageFont
    k = wide / (2 * within)
    at = lambda q: [((a - x + within) * k, (b - z + within) * k) for a, b in q]
    im = Image.new("RGB", (wide, wide), "#f3f1ec")
    d = ImageDraw.Draw(im)
    near, said = w.data.get("near") or {}, []
    for f in near.get("segment", []):
        if f.geom.geom_type != "LineString" or f.props.get("subtype") != "road" or f.geom.distance(shapely.Point(x, z)) > 1.5 * within:
            continue
        foot = f.props.get("class") in ("footway", "path", "steps", "cycleway")
        d.line(at(f.geom.coords), fill="#e2ddd2" if foot else "#ffffff", width=max(1, round((2 if foot else 7) * k)), joint="curve")
        here = shapely.box(x - within, z - within, x + within, z + within).intersection(f.geom)
        if f.name and not foot and here.length > 30:
            said.append((here.length, f.name, here.interpolate(.5, normalized=True)))
    for q in some:
        d.polygon(at(q["poly"].exterior.coords), fill="#d9c7a8" if not q["name"] else "#e9b98f", outline="#6b5a44")
    step = 50 if within > 60 else 10
    for i in range(-math.floor(within / step), math.floor(within / step) + 1):
        for a in (((i * step + within) * k, 0, (i * step + within) * k, wide), (0, (i * step + within) * k, wide, (i * step + within) * k)):
            d.line(a, fill="#9fb4c4", width=1)
    named: list = []
    for _, name, p in sorted(said, key=lambda q: -q[0]):
        plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()  # the letters that the font has
        if len(plain) < .6 * len(name):
            continue
        name = plain
        (a, b), = at([(p.x, p.y)])
        if name not in [n for n, *_ in named] and all(abs(a - u) > 150 or abs(b - v) > 22 for _, u, v in named):
            named.append((name, a, b))
            d.text((a, b), name, fill="#2b5c86", anchor="mm", font=ImageFont.load_default(16), stroke_width=3, stroke_fill="white")
    for n, q in enumerate(some, 1):
        (a, b), = at([(q["x"], q["z"])])
        d.text((a, b), str(n), fill="black", anchor="mm", font=ImageFont.load_default(17 if q["poly"].area * k * k > 1200 else 12), stroke_width=2, stroke_fill="white")
    d.text((12, 8), f"north is up, a square is {step} m", fill="black", font=ImageFont.load_default(18), stroke_width=3, stroke_fill="white")
    into.parent.mkdir(parents=True, exist_ok=True)
    im.save(into)
    return into


def plan(w, at: tuple[float, float], within: float, into: Path) -> str:
    x, z = (float(v) for v in w.frame.xz(*at))
    some = rows(w, x, z, within)
    draw(w, some, x, z, within, into)
    say = lambda n, q: f"{n} {q['spot']} {q['tall']:.0f}m {q['kin']}" + "".join(f", {v}" for v in (q["what"], q["name"], *(f"the map says {m}" for m in q["mapped"])) if v)
    return "\n".join([f"{into}: {len(some)} houses with their numbers. Number, a spot inside it, height, what it is built as now, and what the map says it is:", *(say(n, q) for n, q in enumerate(some, 1))])


def spot(w, at: tuple[float, float]) -> str:
    """What is at one point: how high the ground lies, and the house, with its corners in metres from there as a thing's parts have them."""
    x, z = (float(v) for v in w.frame.xz(*at))
    if not w.grids[0].contains(x, z, 0):
        return "that is too far from the middle of the place"
    high = lambda a, b: float(w.height(a, b)[0])
    here, mid = high(x, z), high(0.0, 0.0)
    round_ = ", ".join(f"{high(x + 10 * a, z + 10 * b) - here:+.1f} m {name}" for name, a, b in (("north", 0, -1), ("east", 1, 0), ("south", 0, 1), ("west", -1, 0)))
    L = [f"the ground lies {here + w.origin_elevation:.1f} m over the sea, {here - mid:+.1f} m from that of the place's middle; ten metres on: {round_}"]
    for q in rows(w, x, z, 0):
        if not q["poly"].contains(shapely.Point(x, z)):
            continue
        g = shapely.Polygon(q["poly"].exterior).simplify(.15)
        c = np.asarray(g.exterior.coords)[:-1]
        side = shapely.minimum_rotated_rectangle(g)
        e = np.asarray(side.exterior.coords)
        l = np.hypot(*(e[1:3] - e[:2]).T) if side.geom_type == "Polygon" else (0, 0)
        L.append(f"{q['name'] or 'a house'}, {q['tall']:.1f} m high, {max(l):.1f} x {min(l):.1f} m, built as {q['kin']}" + "".join(f", {v}" for v in (q["what"], *(f"the map says {m}" for m in q["mapped"])) if v))
        L.append(f"  its foot lies {min(high(*p) for p in c) - here:+.1f} to {max(high(*p) for p in c) - here:+.1f} m from the ground here")
        L.append("  its corners, metres east and south of here: " + str([[round(float(a - x), 1), round(float(b - z), 1)] for a, b in c]).replace(" ", ""))
    return "\n".join(L if len(L) > 1 else [*L, "no house stands there"])
