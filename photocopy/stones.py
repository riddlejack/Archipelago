"""Which rock a place's cliffs are made of, and lending it to the world out of the library (library/make/stone.py).

What was measured of a cliff ends at some size: a metre, or the pixel of a photo. Finer than that, the viewer draws the kind of rock it
is (viewer/src/grain.ts). What a geological map or a photo says of it comes first, as the fact `rock`; where neither does, the colour from above
and whether it lies in beds tell the great kinds apart, and the receipt calls that a guess."""

from __future__ import annotations

import numpy as np

from . import library

PACK = "stone"
KINDS = ("granite", "limestone", "karst", "sandstone", "basalt", "gneiss", "slate", "conglomerate", "tuff", "chalk")


def named(words: str) -> str | None:
    """The kind that a geological map's words for a rock mean: the longest word of ours that is in them."""
    said = words.lower()
    best = max(((len(q), k["id"]) for k in library.surfaces(PACK)["kinds"] for q in k["for"] if q in said), default=None)
    return best and best[1]


def likely(colour, bedded: float) -> str:
    """The kind of rock whose cliffs look so from above: `colour` in linear light, `bedded` from 0, massive, to 1, in level beds."""
    r, g, b = (float(q) for q in colour)
    light, warm = .21 * r + .72 * g + .07 * b, (r - b) / max(r, 1e-4)
    if light < .13:
        return "basalt" if warm < .45 else "sandstone"
    if light > .5 and warm < .25:
        return "chalk"
    if bedded > .5:
        return "karst" if warm < .3 else "limestone" if g / max(r, 1e-4) > .7 else "sandstone"
    return "granite" if warm > .06 or light > .24 else "gneiss"


def choose(w) -> tuple[str, str, str, str]:
    """The kind, and for the receipt how it is known, where from, and more of it."""
    told = w.fact("rock")
    if told and told.value in KINDS and (told.how == "told" or told.sure > .7):
        return told.value, "surveyed" if told.how == "told" else "mapped", told.source, told.detail
    faces = w.data["cliffs"]
    many = np.concatenate([t[2][:: max(1, len(t[2]) // 500)] for t in faces])
    kind = likely(np.median(many, 0), w.data["rock"].bedded)
    if told and told.value in KINDS and told.shares.get(kind, 0) < .12:  # the world's map of rocks is coarse, but knows what is not there
        return told.value, "inferred", "the world's map of rock kinds", "a guess: " + ", ".join(f"{k} {v:.0%}" for k, v in list(told.shares.items())[:3])
    return kind, "inferred", "colour from above, and how the slope is stepped" + (", among the rocks the world's map has here" if told else ""), "a guess: no finer geological map was asked"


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
