"""Which rock a place's cliffs are made of, and lending it to the world out of the library (library/make/stone.py).

What was measured of a cliff ends at some size: a metre, or the pixel of a photo. Finer than that, the viewer draws the kind of rock it
is (viewer/src/grain.ts). Which that is, the geological map says in broad terms (almanac/rock.py), and the colour from above and whether the
slope lies in beds choose among what the map allows."""

from __future__ import annotations

import math

import numpy as np

from . import library
from .almanac import rock as ROCK

PACK = "stone"
KINDS = ("granite", "limestone", "karst", "sandstone", "basalt", "gneiss", "slate", "conglomerate", "tuff", "chalk")


def named(words: str) -> str | None:
    """The kind that a geological map's words for a rock mean: the longest word of ours that is in them."""
    said = words.lower()
    best = max(((len(q), k["id"]) for k in library.surfaces(PACK)["kinds"] for q in k["for"] if q in said), default=None)
    return best and best[1]


def suits(colour, bedded: float) -> dict[str, float]:
    """How well each kind's own cliffs go with what is seen from above: `colour` in linear light, `bedded` from 0, massive, to 1, in level beds."""
    def told(q):
        r, g, b = (max(float(v), 1e-3) for v in q)
        return np.array([math.log(.21 * r + .72 * g + .07 * b) * .5, math.log(r / b), math.log(g / r) * 1.5])  # light, which soil and wet change most, then hue
    at, out = told(colour), {}
    for k in library.surfaces(PACK)["kinds"]:
        off = at - told(k["colour"])
        out[k["id"]] = float(np.exp(-(off @ off) / .22) * (1 - .6 * abs(ROCK.BEDS[k["id"]] - bedded))) + .02
    return out


def scores(w, colour, bedded: float) -> tuple[dict[str, float], dict]:
    """How likely each kind is here, adding up to one, and what the map said."""
    if isinstance(told := w.data.get("rock_kind"), str) and told in KINDS:  # somebody who knows has said
        return {k: float(k == told) for k in KINDS}, {}
    known = ROCK.at(w.frame.lat, w.frame.lon)
    seen = suits(colour, bedded)
    score = {k: seen[k] * (known["kinds"].get(k, 0) + .03) for k in KINDS}
    total = sum(score.values())
    return {k: v / total for k, v in score.items()}, known


def usual(w, colour, bedded: float) -> np.ndarray:
    """The colour of the kinds of rock it can be, each by how likely it is. A wall is a sliver from above, and grass, dust and glare are most of what is seen there."""
    score, _ = scores(w, colour, bedded)
    return np.exp(sum(score[k["id"]] * np.log(np.maximum(k["colour"], 1e-3)) for k in library.surfaces(PACK)["kinds"]))


def choose(w) -> tuple[str, str, str, str]:
    """The kind, and for the receipt how it is known, where from, and more of it."""
    many = np.concatenate([t[2][:: max(1, len(t[2]) // 500)] for t in w.data["cliffs"]])
    score, known = scores(w, w.data.get("rock_seen", np.median(many, 0)), w.data["rock"].bedded)
    order = sorted(score, key=score.get, reverse=True)
    if not known:
        return order[0], "mapped", "whoever built this world", ""
    if known["kinds"]:
        w.credits["rock"] = ROCK.FINE if known["formations"] else ROCK.CREDIT
    by = f"{known['formations'][0]['name']}, on a geological map" if known["formations"] else "world map of the rock at the surface" if known["kinds"] else ""
    return order[0], "inferred", ", ".join(q for q in (by, "colour from above, and how the slope is stepped") if q), f"{score[order[0]]:.0%} sure; else {order[1]}"


def lend(w, doc: dict, out) -> int:
    """Write the place's rock into a world that has cliffs. Gives its size in bytes."""
    if not doc.get("cliffs"):
        return 0
    kind, how, source, more = choose(w)
    lent, size = library.lend_surfaces(PACK, [kind], out)
    doc["cliffs"]["kind"] = kind
    doc.setdefault("materials", dict(steep=lent["steep"], list=[]))["list"] += lent["list"]
    w.note("kind of rock", how, source, "; ".join(q for q in (f"{lent['list'][0]['name']}: how it breaks and what it is like close by comes from the library, not from this place", more) if q))
    return size
