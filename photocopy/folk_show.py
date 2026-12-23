"""See who a place gets without building it: `python -m photocopy folk --at LAT,LON --when …`, or of a world already built.

It prints the people, the hours and the spots, and draws the spots on a plan of the place.
"""

from __future__ import annotations

from datetime import datetime

import numpy as np

from . import build, net, surface, water
from .raster import Grid

INK = {"bench": "#8a4fff", "cafe": "#ff7a00", "wait": "#0057ff", "photo": "#ff00c8", "look": "#c400ff", "fish": "#003cff", "stall": "#b03a00", "queue": "#ff0040", "talk": "#d4006a", "pray": "#7a0000", "camp": "#006b2d", "perform": "#ff0000", "guard": "#000000",
       "sunbathe": "#ff9d00", "swim": "#00b7ff", "wade": "#5ad1ff", "paddle": "#00e0d0", "sit": "#a05a2c", "surf": "#0048b8", "picnic": "#37b000", "play": "#ffd000", "football": "#007a1f", "basketball": "#e05a00", "tennis": "#9adf00", "golf": "#00a86b", "farm": "#8a5a00", "herd": "#5a3a00", "market": "#ff4d00",
       "stroll": "#e0007a", "ski": "#2b2bff", "skate": "#00a0ff", "dig": "#6b4a00", "exercise": "#00c070", "hike": "#d00000", "jog": "#ff2a6d", "cycle": "#1f7a00", "ride": "#7a4a00", "promenade": "#a000a0", "climb": "#444444", "row": "#0077aa"}


def glance(lat: float, lon: float, when: datetime, log=lambda *_: None):
    """As much of a world as its people are worked out from: ground, water, streets, houses and the map; no colours, trees or walls."""
    from concurrent.futures import ThreadPoolExecutor

    from .geo import Frame
    from .sources import dem, imagery, overture, weather

    def or_none(fn, *a):
        try:
            return fn(*a)
        except (net.Unavailable, OSError):
            return None
    fr = Frame(lat, lon)
    w = build.World(fr, when, None)
    w.place = or_none(build.locate_names, fr) or {}
    w.grids = [Grid(512, 1024), Grid(4096, 1024), Grid(32768, 512), Grid(131072, 256)]
    with ThreadPoolExecutor(4) as ex:
        G = list(ex.map(lambda g: dem.ground(fr, g, w.place.get("cc")), w.grids))
        covers = list(ex.map(lambda g: or_none(imagery.worldcover, fr, g), w.grids))
    G = [dem.bare(d, g, None, c) for d, g, c in zip(G, w.grids, covers)]
    w.origin_elevation = float(w.grids[0].sample(G[0], 0., 0.))
    w.ground = [(a - w.origin_elevation).astype(np.float32) for a in G]
    try:
        idx = overture.index()
        near = ("building", "infrastructure", "land", "land_use", "water", "place", "segment")
        got = net.many(lambda j: overture.query(j[0], fr, j[1], idx), [(t, 512) for t in near] + [("water", 4096), ("land_use", 4096)], 5)
        w.data["near"], w.data["mid"] = dict(zip(near, got)), dict(water=got[-2], land_use=got[-1])
    except (net.Unavailable, OSError):
        w.data["near"], w.data["mid"] = {}, {}
    w.data.update(scans=[None, None], covers=covers, sats=[None] * 4, aerial=None, canopy=[None] * 3, weather=(or_none(weather.at, lat, lon, when) or [None])[0])
    water.fill(w)
    build._classes(w)
    w.top = [a.copy() for a in w.ground]
    houses = [(f.geom, float(f.props.get("height") or 3.2 * (f.props.get("num_floors") or 2.5))) for f in w.data["near"].get("building", [])]
    if houses:
        w.top[0] += surface.rasterize(houses, w.grids[0], np.float32)
    return w


def told(q) -> str:
    """The people of a place as a page of text."""
    p, a = q.place, q.air
    few = lambda d, n=5: " ".join(f"{k} {v:.0%}" for k, v in sorted(d.items(), key=lambda t: -t[1])[:n])
    out = [f"{p.cc} {p.rc} {p.city or ''} {p.local:%a %d %b %Y %H:%M}  town {p.town:.2f}  rest {bool(p.rest)}  {p.feast or ''}  strangers {q.strangers:.2f}  shops {q.close:.2f}",
           f"air: feels {a.now:.0f} (day {a.feels.min():.0f} to {a.feels.max():.0f}), wind {a.wind:.1f}, wet {a.wet:.1f}, sun {a.sun:.2f}{', snow' if a.snow else ''}{'' if a.told else ' - from what the month is like'}"]
    for g in q.kin:
        out.append(f"  {g['id']:9} {g['share']:4.0%} {g['look']:12} dressed {g['way']:14} skin {np.dot(g['skin'], range(9)):.1f}  {g['tall'][0]:.2f}/{g['tall'][1]:.2f}  women {g['women']:.0%}  ages {' '.join(f'{v:.0%}' for v in g['ages'])}")
        for who, name in (("f", "women"), ("m", "men"), ("c", "children")):
            out.append(f"      {name:8} {few(g['wear'][who])}" + (f"  |  {few(g['cover'][who], 4)}" if who != "c" else ""))
    now = {k: float(np.interp(p.hour, np.arange(25), np.append(v, v[0]))) for k, v in q.hours.items()}
    out.append(f"street {q.street}, at this hour {q.street * now['street']:.2f}")
    out.append("           0     6     12    18    ")
    keep = "street work leisure meals evening night worship market sights".split()
    for k in keep:
        out.append(f"  {k:8} " + "".join("_.:-=+*#%@"[min(int(v * 9.99), 9)] for v in q.hours[k]) + f"  now {now[k]:.2f}")
    for c in q.crush:
        out.append(f"crowd: {c['name']}, {c['walk']:g} on foot to a metre of pavement and {c['stand']:g} standing to a square metre at its busiest, now {float(np.interp(p.hour, np.arange(25), [*c['hours'], c['hours'][0]])):.0%}")
    total: dict = {}
    for s in q.spots:
        n, m, k = total.get(s["do"], (0, 0, 0))
        total[s["do"]] = (n + s["n"], m + s["n"] * now[s["hours"]], k + 1)
    out.append(f"spots {len(q.spots)}: " + ", ".join(f"{k} {n:.1f} in {c} (now {m:.1f})" for k, (n, m, c) in sorted(total.items(), key=lambda t: -t[1][0])))
    return "\n".join(out)


def picture(w, q, scale: int = 1):
    """The spots on a plan of the near ring, north up. Areas are drawn as outlines, points with a tick the way they face."""
    import math

    from PIL import Image, ImageDraw
    g = w.grids[0]
    k = w.data["classes"][0]
    k = k[::2, ::2] if k.shape[0] == 2 * g.n else k
    tone = np.array([[205, 190, 165], [196, 220, 176], [150, 190, 140], [170, 170, 175], [225, 222, 215], [250, 235, 180], [190, 185, 180], [215, 205, 190], [230, 220, 150], [250, 250, 255], [185, 200, 150], [165, 205, 235], [215, 208, 200], [150, 215, 170], [200, 180, 170], [205, 180, 140]], np.uint8)
    im = tone[k].copy()
    wet = (w.data.get("wet") or {}).get(0)
    if wet is not None:
        im[wet] = tone[11]
    im = Image.fromarray(im).resize((g.n * scale, g.n * scale), 0)
    d = ImageDraw.Draw(im)
    at = lambda xz: [tuple(float(v) * scale for v in g.rc(x, z)[::-1]) for x, z in xz]
    for f in (w.data.get("near") or {}).get("building", []):
        for q_ in getattr(f.geom, "geoms", [f.geom]):
            if q_.geom_type == "Polygon":
                d.polygon(at(np.asarray(q_.exterior.coords)[:, :2]), fill="#8d8884")
    for f in (w.data.get("near") or {}).get("segment", []):
        if f.geom.geom_type == "LineString" and f.props.get("class") not in surface.CARRIAGE:
            d.line(at(np.asarray(f.geom.coords)[:, :2]), fill="#b98a5a")
    for s in q.spots:
        ink = INK.get(s["do"], "#000000")
        if "area" in s:
            v = at(np.reshape(s["area"], (-1, 2)))
            d.line(v + v[:1], fill=ink, width=2)
            d.text(np.mean(v, 0), f"{s['do']} {s['n']:g}", fill=ink)
        elif "line" in s:
            v = at(np.reshape(s["line"], (-1, 2)))
            d.line(v, fill=ink, width=2)
            d.text(v[len(v) // 2], f"{s['do']} {s['n']:g}", fill=ink)
        else:
            for x, z, yaw in np.reshape(s["at"], (-1, 3)):
                (u, v), = at([(x, z)])
                d.line([u, v, u + 6 * math.sin(yaw), v + 6 * math.cos(yaw)], fill=ink)
                d.ellipse([u - 1.6, v - 1.6, u + 1.6, v + 1.6], fill=ink)
            d.text((u + 5, v - 5), f"{s['do']} {s['n']:g}", fill=ink)
    return im
