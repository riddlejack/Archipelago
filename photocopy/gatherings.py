"""When a whole square is full: what gathers people at one place, one day and one hour.

folk.py knows how many are about on any day like this one. Some hours are like no other: the Pope says Mass and the square is packed
from seven in the morning; it is New Year's Eve and nobody can move under the clock. What is certain to be there every week or every
year stands in KNOWN, with the few days of record. Whoever makes a world can look up what else went on that day (a match, a concert, a
protest, a market) and say so in a line of a file in WORLD/touches/ (touches.py):

    {"gathering": "the cup final on the big screen", "at": "LAT,LON", "from": "19:30", "to": "22:15", "people": 8000,
     "toward": "LAT,LON", "seated": 0, "front": "smart", "why": "local paper of that day"}

`at` is somewhere in the square, field or street, `toward` what they face. Where broad steps lead up to that, the public stays at their
foot; `front` is how those are dressed who have the chairs at their head (STYLES in viewer/src/folk.ts), left out where nobody has.
The viewer packs them (viewer/src/throng.ts).
"""

from __future__ import annotations

import math
import sys
from datetime import date

import numpy as np
import shapely

DAYS = "mon tue wed thu fri sat sun".split()
STANDING, SEATED = 1.9, 1.15  # people to a square metre: a crowd one can still get through, and rows of chairs

PETER, ALTAR = (41.90217, 12.45690), (41.90216, 12.45505)
# the flags people bring, plain ones that anybody can draw: v upright bands, h lying ones, from the pole out or from the top down
WORLD = "v:009246,ffffff,ce2b37 v:d91023,ffffff,d91023 v:0055a4,ffffff,ef4135 h:ffffff,dc143c h:aa151b,f1bf00,aa151b h:fcd116,003893,ce1126 h:74acdf,ffffff,74acdf v:006847,ffffff,ce1126 h:000000,dd0000,ffce00 v:169b62,ffffff,ff883e h:ffffff,0039a6 v:fdda24,ef3340 v:008751,ffffff,008751"
FLAGS = {PETER: (.0035, WORLD), (19.43260, -99.13320): (.02, "v:006847,ffffff,ce1126"), (43.31835, 11.33145): (.006, "h:000000,ffffff v:1b6e3c,f0c419 v:c8102e,ffffff h:12579b,f0c419"), (42.81825, -1.64425): (.004, "h:00843d,ffffff,d5002b")}
# who sits at the head of the steps when there are chairs below: bishops and priests in white, and those whom states have sent
FRONT = {PETER: "vestment formal"}
# where; within how many metres of the world's middle; what they face, or None for the grandest thing in sight; the days: a date, a feast's rule
# (folk_tables.FEASTS), or days of the week and months; from when to when; how many; how many of them on chairs; what it is; and who says so
KNOWN = [
    (PETER, 700, ALTAR, "2025-05-18", 10, 12.3, 200000, .22, "the Mass for the beginning of Leo XIV's ministry", "Holy See Press Office: more than 200,000"),
    (PETER, 700, ALTAR, "2025-04-26", 10, 12.4, 250000, .22, "the funeral of Pope Francis", "Holy See Press Office: about 250,000"),
    (PETER, 700, ALTAR, "2013-03-19", 9.5, 11.6, 180000, .22, "the Mass for the beginning of Francis's ministry", "Holy See Press Office: 150,000 to 200,000"),
    (PETER, 700, ALTAR, "easter+0", 10.25, 12.5, 45000, .4, "the Mass of Easter morning", "held there every year"),
    (PETER, 700, ALTAR, "easter-7", 10, 12, 45000, .4, "the Mass of Palm Sunday", "held there every year"),
    (PETER, 700, ALTAR, "12-25", 12, 12.6, 40000, 0, "the Christmas blessing", "held there every year"),
    (PETER, 700, ALTAR, "wed 3 4 5 6 9 10 11", 10, 11.4, 25000, .7, "the Pope's Wednesday audience", "held there on most Wednesdays out of the winter and July"),
    (PETER, 700, (41.90330, 12.45720), "sun 1 2 3 4 5 6 8 9 10 11 12", 12, 12.4, 18000, 0, "the Angelus", "said there on most Sundays"),
    ((40.75800, -73.98550), 500, (40.75635, -73.98640), "12-31", 18, 24.3, 60000, 0, "New Year's Eve under the ball", "held there every year"),
    ((40.41690, -3.70350), 400, (40.41655, -3.70380), "12-31", 23, 24.4, 15000, 0, "New Year's Eve under the clock", "held there every year"),
    ((43.31835, 11.33145), 400, None, "07-02", 18, 20.3, 28000, 0, "the Palio", "run there every 2 July"),
    ((43.31835, 11.33145), 400, None, "08-16", 18, 20, 28000, 0, "the Palio", "run there every 16 August"),
    ((42.81825, -1.64425), 300, (42.81845, -1.64440), "07-06", 11.3, 12.6, 12000, 0, "the rocket that opens San Fermín", "fired there every 6 July"),
    ((19.43260, -99.13320), 500, (19.43255, -99.13135), "09-15", 21.5, 23.6, 90000, 0, "the Cry of Independence", "given there every 15 September"),
    ((48.13740, 11.57550), 300, (48.13765, 11.57560), "mon tue wed thu fri sat sun", 11, 11.22, 500, 0, "the clock with the dancing figures", "strikes every day at eleven"),
    ((51.50140, -0.14060), 400, (51.50140, -0.14190), "mon wed fri sun", 11, 11.8, 4000, 0, "the changing of the guard", "held there on most of these mornings"),
]


def _on(when: str, d: date, lon: float) -> bool:
    """Whether one of the days in KNOWN is this one."""
    from .folk import _falls
    if when[:4].isdigit():
        return when == d.isoformat()
    words = when.split()
    if words[0] in DAYS:
        months = [int(m) for m in words if m.isdigit()]
        return DAYS[d.weekday()] in words and (not months or d.month in months)
    return _falls(when, d, lon)


def _clock(said) -> float:
    if isinstance(said, (int, float)):
        return float(said)
    h, _, m = str(said).partition(":")
    return int(h) + int(m or 0) / 60


def _place(L, x: float, z: float, room: float, toward=None):
    """The square, field or street round a point, or as much open ground as they need."""
    from .folk_spots import _areas
    at, best = shapely.Point(x, z), None
    for f in _areas(L, "plaza", "pedestrian", "park", "pitch", "stadium", "beach", "recreation_ground", "marketplace", "retail") + _areas(L, "public_plaza"):
        d = f.geom.distance(at)
        if d < 45 and f.geom.area > 250 and (best is None or (d, f.geom.area) < best[0]):
            best = (d, f.geom.area), f.geom
    # a small paved piece on the map is not all there is, where many more are known to have come
    if best is None or best[0][1] < room * .12:
        round_ = at.buffer(min(max(math.sqrt(room / math.pi), 14), 160))
        best = 0, round_ if best is None else round_.union(best[1])
    q = best[1]
    # the map often draws a great square as several pieces; a crowd too large for one of them reaches up to what it has come to see
    if toward is not None and room > q.area * 1.2 and q.distance(shapely.Point(toward)) < 250:
        q = q.union(shapely.union_all([q, shapely.Point(toward).buffer(45)]).convex_hull)
    return L.cut(q)


def _steps(w, q, toward):
    """What is left of the square before a broad flight that leads up to what they face, the place at its head, and the middle of that.
    Steps are kept free of people everywhere: nobody could get through, and whoever stood there would hide the rest."""
    from . import stairs
    if not getattr(w, "grids", None):
        return q, None, None
    q, top, at = shapely.Polygon(q.exterior), None, None  # what lies within it the viewer finds out by itself
    for s, t in sorted(stairs.things(w), key=lambda f: -f[0].area):
        if not s.intersects(q):
            continue
        a, b = t["run"][0][0], t["run"][0][-1]
        e = (b - a) / max(float(np.hypot(*(b - a))), 1e-6)
        n, far = np.array([-e[1], e[0]]), 400.0
        beyond = lambda c, half: shapely.Polygon([c - n * half, c + n * half, c + n * half + e * far, c - n * half + e * far])
        if top is None and t["wide"] > 12 and s.intersection(q).area > .5 * s.area and float(np.dot(np.asarray(toward) - b, e)) > 0:
            low, high = _largest(q.difference(beyond(a - e * 2.5, far))), _largest(q.intersection(beyond(b + e * 1.5, t["wide"] / 2 - 1)))
            if low is not None and low.area > .3 * q.area:
                q, top = low, high
                at = b + e * min(8.0, .3 * float(np.dot(np.asarray(toward) - b, e)))
                continue
        q = _largest(q.difference(s.buffer(.6))) or q
    return q, top, at


def _largest(q):
    parts = [s for s in getattr(q, "geoms", [q]) if s.geom_type == "Polygon" and s.area > 12]
    return max(parts, key=lambda s: s.area) if parts else None


def find(w, L, p) -> list[dict]:
    """The gatherings of this day in reach, for the viewer: outline, what they face, hours, how many, how many of them seated."""
    from .folk_spots import _grand, ring
    out, d = [], p.local.date()

    def add(x, z, toward, start, stop, n, seated, name, how, who, flags=None, front=None):
        q = _place(L, x, z, n * (seated / SEATED + (1 - seated) / STANDING), toward)
        if q is None or q.area < 60:
            return
        if toward is None:
            c = q.representative_point()
            yaw, far = _grand(L, c.x, c.y), math.sqrt(q.area)
            toward = c.x + math.sin(yaw) * far, c.y + math.cos(yaw) * far
        q, top, at = _steps(w, q, toward)
        stage = {"stage": {"area": ring(top), "at": [round(float(v), 1) for v in at], "wear": front.split()}} if front and seated and top is not None and top.area > 120 else {}
        out.append({"name": name, "area": ring(q), "toward": [round(float(v), 1) for v in toward], "from": round(start, 2), "to": round(stop, 2), "n": int(n), "seated": round(seated, 2), **({"flags": [flags[0], flags[1].split()]} if flags else {}), **stage})
        w.note("a gathering", how, who, f"{name}, from {int(start)}:{int(start % 1 * 60):02d} to {int(stop % 24)}:{int(stop % 1 * 60):02d}, {n:,} people there or as many as the place holds; who they are and where each one is, is made up")

    def here(at):
        return tuple(float(v) for v in w.frame.xz(*at))

    for at, reach, toward, when, start, stop, n, seated, name, who in KNOWN:
        x, z = here(at)
        if math.hypot(x, z) < reach and not out and _on(when, d, p.lon):
            add(x, z, here(toward) if toward else None, start, stop, n, seated, name, "surveyed" if when[:4].isdigit() else "inferred", who, FLAGS.get(at), FRONT.get(at))
    for t in w.data.get("touches") or []:
        if "gathering" not in t:
            continue
        try:
            at = [here([float(v) for v in t[k].split(",")]) if t.get(k) else None for k in ("at", "toward")]
            start, stop = _clock(t["from"]), _clock(t["to"])
            add(*at[0], at[1], start, stop + (24 if stop < start else 0), max(1, int(t["people"])), min(max(float(t.get("seated", 0)), 0), 1), str(t["gathering"]), "surveyed", t.get("why") or "whoever looked it up", front=t.get("front"))
        except (KeyError, TypeError, ValueError, AttributeError) as e:
            if not getattr(p, "again", False):
                print(f"  touch left out: a gathering needs at, from, to and people ({type(e).__name__}: {e}): {t}", file=sys.stderr)
    return out
