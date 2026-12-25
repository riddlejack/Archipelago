"""Great monuments after dark: lamps hidden round their feet throw light up their walls.

The Golden Temple, the Capitol and the television tower across the river stood black among lit windows, while in truth they are the brightest
things in their towns. Nothing is modelled for it: the bundle says where such a thing stands, how broad and how high it is and what colour its
lamps are, and the viewer (floodlight.ts) lights whatever of its walls lies there.
"""

from __future__ import annotations

import re

import numpy as np

MOST = 12  # as many as the viewer looks through for a wall (floodlight.ts)
WARM, WHITE = "#ffca88", "#ffe2bc"  # sodium's and halogen's gold on old stone, and white lamps on white marble and concrete
TONES = {"Golden Temple": "#ffc46a", "Christ the Redeemer": "#fff1dc", "St Basil's Cathedral": WHITE, "Hagia Sophia": "#ffcf94", "Capitol": WHITE, "White House": WHITE, "Palais du Louvre": "#ffd29a", "Lincoln Memorial": WHITE,
         "Oriental Pearl Tower": "#c86bff", "CN Tower": "#ff6a5e", "Space Needle": WHITE, "Tokyo Tower": "#ff9a4a", "Tokyo Skytree": "#8fb4ff", "Berliner Fernsehturm": WHITE}
CROWNS = {"Empire State Building": (.76, "#fff0d8"), "Chrysler Building": (.74, "#fff0d8")}  # of a tower full of offices only the head: from what share of its height
NONE = re.compile(r"\b(burj khalifa|petronas|shanghai tower|world financial|jin mao|taipei 101|one world trade|eiffel|tour eiffel|pyramid|stonehenge)\b", re.I)  # lit from within, by lights of their own, or not at all


def add(w, name: str, M, ground: float, tone: str | None = None) -> None:
    """Tells of one that has just been raised (a Kit): it is lit if it is high enough to be somebody's pride."""
    if NONE.search(name or ""):
        return
    P = [np.asarray(M.P, float).reshape(-1, 3)] if len(M.P) else []
    P += [np.array([m[:3] for m in M.members], float), np.array([m[4:7] for m in M.members], float)] if M.members else []
    if not P:
        return
    P = np.vstack(P)
    low, high = P.min(0), P.max(0)
    x, z, tall = (low[0] + high[0]) / 2, (low[2] + high[2]) / 2, float(high[1]) - ground
    if tall < 14:
        return
    r, at = float(np.hypot(P[:, 0] - x, P[:, 2] - z).max()), ground
    if crown := CROWNS.get(name):
        at, tall, tone = ground + crown[0] * tall, (1 - crown[0]) * tall, crown[1]
    w.data.setdefault("floodlit", []).append(dict(name=name, x=round(float(x), 1), z=round(float(z), 1), r=round(r + .5, 1), y=round(at, 1), high=round(tall, 1), tone=TONES.get(name) or tone or WARM))


def rows(w) -> list[dict]:
    """The greatest of them, as one sees them from the middle of the world, for the bundle."""
    F = sorted(w.data.get("floodlit") or [], key=lambda q: -q["high"] / (60 + float(np.hypot(q["x"], q["z"]))))
    return [{k: v for k, v in q.items() if k != "name"} for q in F[:MOST]]


# of the old buildings among the houses, which share of each kind a town lights up; in the new world fewer churches are
PROUD = {"castle": 1.0, "civic tower": 1.0, "bell tower": .8, "palace": .7, "church": .7, "mosque": .8, "temple": .5, "city wall": .8}


def proud(j, top: float) -> bool:
    """Whether a building of the town's own mesh is lit from its feet after dark. The viewer knows it by its record, not by the list above, so there may be any number."""
    from .landmarks import NEW
    look = j.tags.get("look")
    share = PROUD.get(getattr(look, "what", None), 0) * (.4 if (j.tags.get("cc") or "") in NEW else 1)
    return bool(share and top - j.ground > 9 and (j.poly.area > 240 or top - j.ground > 18) and j.seed // 13 % 100 < 100 * share)
