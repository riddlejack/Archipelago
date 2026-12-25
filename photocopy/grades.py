"""How steep a train may climb, and what follows from that for its bridges.

Where no laser saw a deck, `bridges.lay` lets it climb from the ground at one end over whatever passes under it, and down to the ground at the other.
A road does that. A railway does not: it comes to a river as high as it leaves it, on a bank, a viaduct or the upper floor of a station, and the ground
that the survey has at the end of the bridge is the street beside it. So a railway bridge that would go over a hump lies level at the hump's height, and so do
those it runs on into; and a footbridge hung along its side, which was built to the same height, goes with it.
"""
from __future__ import annotations

import numpy as np
import shapely

from .bridges import RAILS

TRAINS, TRAMS = .012, .05  # what they climb
HUMP = 2.5  # metres over the line between its two ends: more than this no railway does
NEAR = 45.0  # metres between two bridges of one line
BESIDE = 14.0  # metres between a railway bridge and a footbridge along its side
UNDER = .8  # metres that such a footbridge lies below the rails


def _climbs(b) -> float:
    kinds = {q[2] for q in b.lines} & RAILS | {str(b.tags.get("railway"))} & RAILS
    return TRAMS if kinds and kinds <= {"light_rail", "tram", "funicular", "monorail"} else TRAINS


def hump(b) -> float:
    """How far a deck rises over the straight line between its ends."""
    return float((b.y - np.interp(b.s, b.s[[0, -1]], b.y[[0, -1]])).max())


def railways(B) -> list:
    """Takes the humps out; gives the bridges it changed."""
    R = [b for b in B if b.rail and b.road is None and not b.more.get("build")]
    humped = [b for b in R if not b.more.get("seen") and hump(b) > HUMP]
    done, was = [], {id(b): b.y.copy() for b in R}
    left = [b for b in R if not any(b is q for q in humped)]
    group = list(humped)
    while group:  # and what it runs on into, as far as that is needed
        b = group.pop()
        done.append(b)
        for o in [o for o in left if not o.more.get("seen") and o.outline.distance(b.outline) < NEAR]:
            left = [q for q in left if q is not o]
            group.append(o)
    for b in done:
        g, y = _climbs(b), b.y
        for o in [o for o in R if o is b or o.outline.distance(b.outline) < 20 * NEAR]:
            if o is not b and not any(o is q for q in done) and not o.more.get("seen"):
                continue
            far = np.hypot(b.c[:, None, 0] - o.c[None, :, 0], b.c[:, None, 1] - o.c[None, :, 1])
            y = np.maximum(y, (was[id(o)][None] - g * far).max(1))
        b.y = y
    return done


def alongside(B) -> list:
    """Footbridges that run along a railway bridge lie as high as it does."""
    out = []
    for b in B:
        if b.road is not None or b.rail or b.more.get("seen") or b.more.get("rest") or b.length < 60 or hump(b) < 1.2 and abs(b.y[0] - b.y[-1]) < 2:
            continue
        for o in B:
            if not o.rail or o.road is not None or o.length < .6 * b.length or o.outline.distance(b.outline) > BESIDE:
                continue
            p, line = shapely.points(b.c), shapely.LineString(o.c)
            s = shapely.line_locate_point(line, p)
            on = (shapely.distance(line, p) < np.interp(s, o.s, o.half) + b.half + BESIDE) & (s > 0) & (s < o.length)
            if on.mean() > .6:
                b.y = np.interp(s, o.s, o.y) - UNDER
                out.append(b)
                break
    return out


def settle(w, B) -> None:
    level = railways(B)
    along = alongside(B)
    for b in level + along:
        if b.low is not None and len(b.low) == len(b.y):
            b.y = np.maximum(b.y, b.low)
    if level or along:
        w.note("railways over water and streets", "invented", "photocopy", f"{len(level)} bridges for trains lie level, as high as what passes under them asks for, since no survey here saw their decks"
               + (f"; {len(along)} footbridges along their sides lie as high as they do" if along else ""))
