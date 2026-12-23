"""Where a careful look pays most: what fills the picture, how sure the program is of it, and real photos to hold it against.

A world is thousands of guesses and an agent has one pair of eyes. From each spot where people will stand, rays go out over the ground
until they meet something, and every degree of the picture is put down to the fact that decided how it looks: the walls to
`house.wall`, the lane to `road.residential.surface`. A fact that paints a third of the view and is half a guess comes first; one
that is sure, or that hardly shows, comes last. `sheet` writes that down with the words to correct each one with (touches.py), and
puts openly licensed photos taken near by next to the world's own pictures.
"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path

import numpy as np
import shapely

from . import almanac, dossier, net, surface

WIDE, TALL = 70.0, 24.0  # degrees either side of the way one looks, and up and down
# what of a surface's look each fact decides
OF_WALL = {"wall": .4, "wall_colour": .35, "floors": .1, "roof_shape": .1, "roof": .05}
GROUND = {surface.GRASS: "plants", surface.SCRUB: "plants", surface.FOREST: "plants", surface.ROCK: "rock", surface.GRAVEL: "rock", surface.SAND: "rock"}
ASK = {"wall": "what the walls are made of", "wall_colour": "the colours they are painted", "floors": "how many floors", "roof_shape": "the shape of the roofs", "roof": "what covers the roofs",
       "surface": "what the street is laid with", "width": "how wide it is from kerb to kerb", "rock": "which rock it is, and whether it lies in beds", "plants": "what grows low down", "trees": "which trees stand there"}


def _painted(w) -> tuple[np.ndarray, list[str]]:
    """Which building stands on each metre of the near ring, plus one; and the kind of each."""
    g, some = w.grids[0], [p for p, _, near in w.data.get("footprints") or [] if near]
    by = {f.props.get("id"): f for f in (w.data.get("near") or {}).get("building", [])}
    kinds = []
    for (p, h, near), k in zip(w.data.get("footprints") or [], w.data.get("footprint_keys") or []):
        if near:
            q = by[k].props if k in by else {}
            kinds.append(almanac.HOMES[almanac.kind_of(q.get("class"), q.get("subtype"), p.area, q.get("num_floors") or h / 3.2)])
    return (surface.rasterize([(p, i + 1) for i, p in enumerate(some)], g, np.int32) if some else np.zeros((g.n, g.n), np.int32)), kinds


def _road_kind(w, x: float, z: float) -> str:
    at = shapely.Point(x, z)
    roads = [f for f in (w.data.get("near") or {}).get("segment", []) if f.props.get("class") in surface.CARRIAGE and f.props.get("subtype") == "road"]
    best = min(roads, key=lambda f: f.geom.distance(at), default=None)
    return almanac.ROADS[almanac.OF_ROAD.get(best.props["class"], 3)] if best is not None else "residential"


def seen(w, x: float, z: float, eye: float, yaw: float | None, step: float = 1.0) -> dict[str, float]:
    """The share of the picture from a spot that each fact decides; `sky` and `sure` (ground whose look was measured) make up the rest."""
    tag, kinds = _painted(w) if "_painted" not in w.data else w.data["_painted"]
    d = np.concatenate([np.arange(1.5, 60, .5), np.geomspace(60, 480, 90)])
    az = np.radians(np.arange((yaw or 0) - (WIDE / 2 if yaw is not None else 180), (yaw or 0) + (WIDE / 2 if yaw is not None else 180), step))
    X, Z = x + np.sin(az)[:, None] * d, z - np.cos(az)[:, None] * d
    g = w.grids[0]
    on = g.contains(X, Z, 1)
    r, c = (np.clip(np.rint(v).astype(int), 0, g.n - 1) for v in g.rc(X, Z))
    ground, top = (np.where(on, np.asarray(a[0])[r, c], np.nan) for a in (w.ground, w.top))
    house, cls = np.where(on, tag[r, c], 0), w.data["classes"][0][::2, ::2][r, c]
    lift = lambda y: np.degrees(np.arctan2(np.nan_to_num(y, nan=-1e3) - eye, d))
    G, T = np.clip(lift(ground), -TALL, TALL), np.clip(lift(top), -TALL, TALL)
    near = _road_kind(w, x, z)
    out: dict[str, float] = {}

    def add(k, v):
        out[k] = out.get(k, 0) + float(v)
    for i in range(len(az)):
        cur = -TALL
        for j in range(len(d)):
            if not on[i, j]:
                continue
            if G[i, j] > cur:
                k = int(cls[i, j])
                gain = G[i, j] - cur
                if house[i, j]:
                    pass
                elif k in (surface.ASPHALT, surface.PAVING, surface.COBBLE):
                    add(f"road.{near}.surface", gain * .8)
                    add(f"road.{near}.width", gain * .2)
                else:
                    add(GROUND.get(k, "sure"), gain)
                cur = G[i, j]
            if T[i, j] > cur and top[i, j] - ground[i, j] > 1.2:
                gain = T[i, j] - cur
                if house[i, j]:
                    for t, s in OF_WALL.items():
                        add(f"{kinds[house[i, j] - 1]}.{t}", gain * s)
                else:
                    add("trees", gain)
                cur = T[i, j]
        add("sky", TALL - cur)
    total = sum(out.values()) or 1
    return {k: v / total for k, v in out.items()}


def rank(w, most: int = 4) -> list[dict]:
    """The facts by how much is to be won by looking: the share of the picture they decide, from the places where people stand,
    times how unsure they are. What an agent told already is not asked again."""
    from .build import _stands
    stands = _stands(w)[:most]
    w.data["_painted"] = _painted(w)
    try:
        views = [seen(w, *q) for q in stands]
    finally:
        w.data.pop("_painted")
    out = []
    for k in sorted({k for v in views for k in v} - {"sky", "sure"}):
        f = w.fact(k)
        # the first view is the one a world opens on
        weigh = [2.0] + [1.0] * (len(views) - 1)
        share = sum(a * v.get(k, 0) for a, v in zip(weigh, views)) / sum(weigh)
        sure = f.sure if f else .3
        if f and f.how == "told":
            continue
        # knowing that half the walls are brick is not knowing which half
        if f and f.shares:
            sure *= .55 + .45 * next(iter(f.shares.values()))
        out.append(dict(fact=k, share=round(share, 3), sure=round(sure, 2), gain=round(share * (1 - sure), 4), value=(f.shares or f.value) if f else None))
    return sorted(out, key=lambda q: -q["gain"])


def _line(i: int, q: dict) -> str:
    v = q["value"]
    says = ", ".join(f"{k} {s:.0%}" for k, s in list(v.items())[:4]) if isinstance(v, dict) else ", ".join(v[:6]) if isinstance(v, list) else str(v)
    part, _, rest = q["fact"].partition(".")
    ask = ASK.get(rest.rpartition(".")[2] or part, ASK.get(part, "what it is"))
    who = {"house": "Houses", "flats": "Blocks", "work": "Shops and halls", "shed": "Sheds"}.get(part, "Street" if part == "road" else "")
    return f"{i}. {f'{who}: {ask}' if who else ask[0].upper() + ask[1:]}. {q['share']:.0%} of the view, {q['sure']:.0%} sure. The program has: {says}.\n   {{\"fact\": \"{q['fact']}\", \"value\": ...}}"


def photos(w, into: Path, most: int = 6, reach: float = 500, wait: float = 40) -> list[dict]:
    """Openly licensed photos from round here to compare with, small enough to read many at once, with their makers' names: as many as
    come within `wait` seconds."""
    until = time.monotonic() + wait
    from .sources import commons
    found = commons.near(w.frame.lat, w.frame.lon, reach, patient=False)
    into.mkdir(parents=True, exist_ok=True)
    out, by = [], {}
    x0 = lambda p: math.hypot(*(float(v) for v in w.frame.xz(p.lat, p.lon)))
    near = sorted(found, key=x0)
    order = [q for i, q in enumerate(near) if q.by not in {p.by for p in near[:i]}]  # everybody's nearest first, then their second
    for p in order + [q for q in near if q not in order]:
        if len(out) >= most or time.monotonic() > until:
            break
        if by.get(p.by, 0) >= 2 or not .5 < p.width / p.height < 2.4:
            continue
        try:
            raw = commons.glance(p)
        except net.Unavailable:
            continue
        f = into / f"{len(out) + 1}.jpg"
        f.write_bytes(raw)
        by[p.by] = by.get(p.by, 0) + 1
        out.append(dict(file=f.name, title=p.title, credit=p.credit, page=p.page, away_m=round(x0(p)), bearing=p.bearing, when=p.when))
    (into / "credits.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


def side_by_side(ours: list[Path], theirs: list[Path], out: Path, tall: int = 420) -> None:
    """One picture to look at: the world above, the place below."""
    from PIL import Image
    rows = []
    for files in (ours, theirs):
        ims = [Image.open(p).convert("RGB") for p in files]
        ims = [im.resize((max(1, round(im.width * tall / im.height)), tall), Image.LANCZOS) for im in ims]
        if ims:
            row = Image.new("RGB", (sum(im.width + 8 for im in ims) - 8, tall), "white")
            x = 0
            for im in ims:
                row.paste(im, (x, 0))
                x += im.width + 8
            rows.append(row)
    if rows:
        whole = Image.new("RGB", (max(r.width for r in rows), sum(r.height + 10 for r in rows) - 10), "white")
        y = 0
        for r in rows:
            whole.paste(r, (0, y))
            y += r.height + 10
        whole.save(out, quality=88)


def _kin(w) -> dict[str, float]:
    """The kinds of house a street here is made of, and their shares."""
    from . import facades as fa, vernacular
    if not any(near for _, _, near in w.data.get("footprints") or []):
        return {}
    at = w.place or {}, w.frame.lat, w.frame.lon
    home = vernacular.local(*at)
    home = vernacular.told(home and vernacular.counted(home, vernacular.Counted(*at[1:], w.fact)), w.fact)
    mix = home.low if home else fa.MIX[fa.region(*at, w.origin_elevation or 0)]
    whole = sum(s for _, s in mix)
    return {k: s / whole for k, s in sorted(mix, key=lambda q: -q[1])[:6]}


def sheet(w, world: Path, most: int = 8, pictures: list[Path] = (), ask: bool = True) -> str:
    """Write WORLD/review/ and give back its text: what to look at, the likeliest gain first, and how to say what one saw."""
    at = world / "review"
    at.mkdir(exist_ok=True)
    top = [q for q in rank(w) if q["gain"] > .002][:most]
    L = ["Where a look pays most, best first. Look at the photos, then write what differs into " + str(world / "touches") + "/anything.json, a list of such lines (photocopy/touches.py has the other kinds: one road, one house, a tree):", ""]
    L += [_line(i + 1, q) for i, q in enumerate(top)]
    if kin := _kin(w):
        L += ["", "Houses here are drawn from these kinds: " + ", ".join(f"{k} {s:.0%}" for k, s in kin.items()) + ". If the photos show others, naming them does more than any fact above:",
              '   {"fact": "house.family", "value": {"' + next(iter(kin)) + '": 0.8, ...}}   (all of them: FAMILIES in photocopy/facades.py)']
    took = []
    if ask:
        try:
            took = photos(w, at / "photos")
        except net.Unavailable as e:
            L += ["", f"No photos to compare with: {e}"]
    if took:
        L += ["", "Photos of the place, nearest first, in " + str(at / "photos") + ":"]
        L += [f"  {p['file']}  {p['title']}, {p['away_m']} m away" + (f", looking {p['bearing']:.0f}°" if p["bearing"] is not None else "") + f" ({p['credit']})" for p in took]
    if took or pictures:
        side_by_side(list(pictures), [at / "photos" / p["file"] for p in took], at / "side-by-side.jpg")
        L += ["", f"{at / 'side-by-side.jpg'}: the world above, the place below"]
    text = "\n".join(L)
    (at / "look.md").write_text(text + "\n", encoding="utf-8")
    return text
