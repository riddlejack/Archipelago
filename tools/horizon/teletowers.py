"""Writes photocopy/teletowers.json: the world's great observation and television towers, each in the words of a place file (photocopy/things.py).

    python3 tools/horizon/needles.py [--only NAME,...] [-o FILE]

Heights and breadths are those of OpenStreetMap's building parts and the towers' own published figures; where those are silent, of the outline
in open photos, scaled by the tower's height. `at` is the middle of the shaft. North is up on the map: a thing's front looks south."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

OUT = Path(__file__).parents[2] / "photocopy" / "teletowers.json"
CONCRETE, PALE, WHITE, STEEL, DARK, PANE, RED = "#aea595", "#c9c4b8", "#dddcd6", "#a9aeb1", "#4d5052", "#39444b", "#b2382a"
T: list[dict] = []


class Tower(list):
    """The parts of one, and short words to add them."""

    def __init__(self, name: str, at: tuple[float, float], high: float, turn: float = 0, also=()):
        super().__init__()
        T.append({"thing": name, "at": f"{at[0]:.6f},{at[1]:.6f}", "high": high, **({"turn": turn} if turn else {}), **({"also": list(also)} if also else {}), "parts": self})

    def part(self, kind: str, colour: str, of: str = "concrete", **k):
        self.append({"is": kind, "of": of, "colour": colour, **k})

    def turned(self, colour: str, *line, of: str = "concrete", **k):
        """A round body: (radius, height) from below. It is closed at its top; a ring that is open in its middle says `sweep` 359.8."""
        self.part("round", colour, of, line=[[round(r, 2), round(y, 2)] for r, y in line], **k)

    def shaft(self, colour: str, *line, of: str = "concrete", **k):
        """One bent smoothly through a few breadths."""
        from scipy.interpolate import PchipInterpolator
        import numpy as np
        y, r = [q[1] for q in line], [q[0] for q in line]
        f = PchipInterpolator(y, r)
        n = max(2, min(14, int((y[-1] - y[0]) / 12)))
        self.turned(colour, *[(float(f(v)), float(v)) for v in np.linspace(y[0], y[-1], n)], of=of, **k)

    def storeys(self, r0: float, r1: float, y0: float, y1: float, n: int, wall: str = WHITE, posts: int = 0, glass: str = PANE, share: float = .5, of: str = "plate"):
        """So many floors one over another round a drum that opens from r0 to r1: a parapet, and a strip of windows over it, set back."""
        d = (y1 - y0) / n
        at = lambda y: r0 + (r1 - r0) * (y - y0) / (y1 - y0)
        line = []
        for i in range(n):
            a, b, c = y0 + i * d, y0 + i * d + d * (1 - share), y0 + (i + 1) * d
            line += [(at(a), a), (at(b), b), (at(b) - .45, b + .02), (at(c) - .45, c - .02)]
        self.turned(glass, (r0 - .5, y0), (r1 - .5, y1), of="glass")
        for i in range(n):
            a, b = y0 + i * d, y0 + i * d + d * (1 - share)
            self.turned(wall, (at(a) - 1.2, a), (at(a), a + .02), (at(b), b), (at(b) - 1.2, b + .02), of=of)
        self.turned(wall, (r1 - 1.2, y1 - .02), (r1, y1), (r1, y1 + .45), of=of)
        if posts:
            self.part("bar", wall, "metal", **{"from": [0, y0, r0 - .25], "to": [0, y1, r1 - .25]}, wide=.22, deep=.3, times={"n": posts, "round": [0, 0]})

    def deck(self, colour: str, r: float, y: float, thick: float = .6, inner: float = 1, rail: bool = True, of: str = "concrete"):
        """An open platform with its railing."""
        self.turned(colour, (inner, y - thick * 1.6), (r - .3, y - thick), (r, y - thick * .8), (r, y), of=of)
        if rail:
            n = max(8, int(r * 1.6))
            a = math.pi / n
            self.part("bar", "#8d9294", "metal", **{"from": [-(r - .15) * math.sin(a), y + .6, (r - .15) * math.cos(a)], "to": [(r - .15) * math.sin(a), y + .6, (r - .15) * math.cos(a)]}, wide=1.2, sort="rail", times={"n": n, "round": [0, 0]})

    def mast(self, y0: float, y1: float, r0: float, r1: float, bands: int = 0, a: str = RED, b: str = WHITE, of: str = "metal"):
        """Narrowing towards its tip, in bands of two paints (the lowest `a`)."""
        n = max(bands, 1)
        for i in range(n):
            s, t = i / n, (i + 1) / n
            self.turned(a if i % 2 == 0 else b, (r0 + (r1 - r0) * s, y0 + (y1 - y0) * s), (r0 + (r1 - r0) * t, y0 + (y1 - y0) * t), of=of)

    def steps(self, colour: str, *rungs, of: str = "metal"):
        """A mast that narrows in steps: (radius, from, to)."""
        for r, a, b in rungs:
            self.turned(colour, (r, a), (r, b), of=of)

    def rod(self, colour: str, a, b, wide: float, n: int = 1, of: str = "metal", **k):
        self.part("bar", colour, of, **{"from": [round(v, 2) for v in a], "to": [round(v, 2) for v in b]}, wide=wide, **({"times": {"n": n, "round": [0, 0]}} if n > 1 else {}), **k)

    def dishes(self, y: float, r: float, n: int, wide: float = 2.6, colour: str = "#dfe0dc"):
        """Drums of radio links, looking outwards from a platform."""
        self.part("bar", colour, "metal", **{"from": [0, y + wide / 2, r - .8], "to": [0, y + wide / 2, r]}, wide=wide, sort="rod", times={"n": n, "round": [0, 0]})


def polar(r: float, deg: float, y: float) -> list[float]:
    """A point of the thing at so many degrees clockwise from its front, seen from above."""
    a = math.radians(deg)
    return [-r * math.sin(a), y, r * math.cos(a)]


def bent(points, y: float) -> float:
    from scipy.interpolate import PchipInterpolator
    return float(PchipInterpolator([p[1] for p in points], [p[0] for p in points])(y))


def seattle():
    t = Tower("Space Needle", (47.620510, -122.349300), 184.4)
    white, core = "#dedcd4", "#4b4a43"
    legs = [(16.2, 0), (13.4, 30), (10.6, 60), (7.6, 90), (6.3, 113.7), (7.2, 128), (10.2, 146), (11.4, 150.4)]
    half = [(3.0, 0), (2.5, 30), (1.9, 60), (1.25, 90), (.95, 113.7), (1.3, 128), (2.2, 146), (2.5, 150.4)]
    ys = [0, 15, 30, 45, 60, 75, 90, 102, 113.7, 122, 130, 138, 146, 150.4]
    three = lambda a, b, wide, deep, c=white: t.rod(c, a, b, wide, 3, deep=deep)
    for a, b in zip(ys, ys[1:]):
        for s in (-1, 1):
            three([s * bent(half, a), a, bent(legs, a)], [s * bent(half, b), b, bent(legs, b)], 1.0, 1.75)
    for y in ys[1:-1]:
        three([-bent(half, y), y, bent(legs, y)], [bent(half, y), y, bent(legs, y)], .7, .9)
    # the core with its three lifts, tied to the legs
    t.part("truss", core, "metal", rings=[[0, 5.4, 5.4], [150, 5.4, 5.4]], panels=26, post=.42, web=.2, brace="x")
    t.part("block", "#6b6a62", "metal", size=[2.6, 150, 2.6], at=[0, 0, 0])
    for y in ys[2:-2:2]:
        three([0, y, 2.5], [0, y, bent(legs, y)], .5, .6)
    t.rod("#b98a3a", [0, 86, 4.0], [0, 90.5, 4.0], 2.7, 3, deep=2.3)  # the lift cabins, gold
    # the hall at 30 metres and the drum it stands on
    t.turned("#8f8b80", (15.5, 0), (15.5, 4.6), (16.2, 4.7), (16.2, 5.3))
    t.turned(PANE, (13.6, 27.2), (15.2, 28), (15.8, 31.4), of="glass")
    t.turned(white, (5, 26.2), (15.4, 27.2), (15.6, 28.2), (13, 28.3), of="plate")
    t.turned(white, (17.2, 31.4), (17.4, 32.4), (8, 33.2), of="plate")
    # the saucer: a sunburst of white ribs, dark windows, an open ring of louvres round them, the deck and the roof
    t.turned("#4d4e49", (7.4, 148.6), (12.4, 150.2), (15.6, 151.8), (13.8, 152.2), of="metal")
    for a, b in (([0, 149, 8.4], [0, 150, 12.8]), ([0, 150, 12.8], [0, 152.3, 16.8])):
        t.rod(white, a, b, .42, 48, deep=.85)
    t.turned(PANE, (13.7, 152.1), (15.1, 157), of="glass")
    t.rod(DARK, [0, 152.1, 13.75], [0, 157, 15.15], .16, 48, deep=.2)
    t.turned("#c9c6bb", (14.6, 157), (16.2, 157.6), (17, 158.4), (17, 158.8), (13, 158.9), of="plate")
    t.rod("#c2bda9", [0, 158, 15.8], [0, 155.6, 20.7], .16, 96, deep=.5)
    t.turned("#a2967a", (20.5, 155.2), (21, 155.35), (21, 155.9), (20.6, 156), (20.5, 155.2), of="plate", sweep=359.8)
    for r, y in ((17.4, 157.2), (19.1, 156.4)):
        t.turned("#b3ab93", (r, y - .1), (r + .14, y - .1), (r + .14, y + .1), (r, y + .1), (r, y - .1), of="metal", sweep=359.8)
    t.part("bar", "#9aa3a5", "metal", **{"from": [-1.1, 159.9, 16.75], "to": [1.1, 159.9, 16.75]}, wide=2.2, sort="rail", times={"n": 48, "round": [0, 0]})  # the rail of the open deck
    t.turned(PANE, (14.2, 158.8), (14.6, 161.4), of="glass")
    t.rod("#d8d6cd", [0, 158.8, 14.3], [0, 161.4, 14.7], .14, 48, deep=.2)
    t.turned(white, (14.4, 161.2), (15.7, 161.5), (15.7, 161.8), (11.4, 162.9), (7.2, 163.5), of="plate")
    t.turned(white, (6.9, 163.4), (6.1, 164.6), (6, 165.4), (6.4, 166.8), (7, 168), (6.8, 168.3), (5.6, 168.4), of="plate")
    t.turned(DARK, (5.3, 168.3), (5.3, 170.2), (4.4, 170.3), of="metal")
    t.steps("#8b8c88", (1, 170.2, 171.6), (.16, 171.6, 184.4))
    t.part("flag", "#8b8c88", "metal", whose="us", at=[0, 171.6, .4], tall=12.4, wide=4.6)


def toronto():
    t = Tower("CN Tower", (43.642565, -79.387087), 553.3, turn=-15)
    grey = "#aca699"
    out = [(33, 0), (28.5, 20), (23.5, 50), (19, 90), (15.2, 140), (12.4, 190), (10.6, 240), (9.3, 300), (8.8, 336)]
    ys = [0, 12, 30, 50, 75, 105, 140, 180, 225, 275, 336]
    for d in range(3):
        rings = []
        for y in ys:
            r, w = bent(out, y), 7.4 - 2.6 * y / 336
            p = polar(r / 2, d * 120, y)
            rings.append([y, round(w, 2), round(r, 2), round(p[0], 2), round(p[2], 2), d * 120])
        t.part("loft", grey, "concrete", rings=rings, plan="square")
    t.turned(grey, (9.2, 0), (7.2, 140), (6.2, 336))
    for d in (60, 180, 300):  # the glass lifts run in the hollows between the legs
        a, b = polar(8.4, d, 8), polar(5.6, d, 334)
        t.rod("#59656a", a, b, 2.4, deep=2.0, of="glass")
    t.turned("#d9d8d2", (7, 332.5), (14, 333), (19.8, 334), (21.7, 336.3), (20.6, 338.6), (18.4, 339.4), of="plate")
    t.storeys(18.2, 22.6, 339.4, 347, 2, "#8f9391", 48, share=.62)
    t.storeys(22.8, 22.8, 347.4, 355, 2, "#a5a8a5", 48, share=.55)
    t.turned("#b9bab5", (23.4, 355), (23.4, 357), (19, 358.2), (18.8, 366), (15, 368), (9, 370), of="plate")
    t.shaft(grey, (6.6, 368), (5.6, 400), (5.2, 444), lobes=6, deep=.08)
    t.storeys(6.2, 9.6, 443, 450.5, 2, "#c9c9c3", 24, share=.6)
    t.turned("#d5d4ce", (9.9, 450.5), (9.6, 453), (5, 456.6), of="plate")
    t.steps("#d8d7d1", (3.2, 455, 478), (2.5, 478, 498), (1.8, 498, 518), (1.2, 518, 536), (.6, 536, 550))
    t.steps(RED, (.62, 545, 553.3))


def berlin():
    t = Tower("Berliner Fernsehturm", (52.520817, 13.409414), 368, also=("Fernsehturm", "Berlin TV Tower"))
    t.shaft("#c3bfb4", (16, 0), (12, 8), (9.6, 26), (8.6, 80), (6.8, 150), (5.4, 197))
    t.turned("#a9a79f", (7, 196.4), (7.4, 197), (7.4, 198.4), (6, 199.4))
    ball = [(16 * math.sin(math.radians(a)), 214 - 16 * math.cos(math.radians(a))) for a in range(24, 171, 7)]
    low = [q for q in ball if q[1] < 203.4]
    t.turned("#a6acaf", *low, (14.2, 203.4), of="metal")
    t.turned(PANE, (13.9, 203.3), (15.1, 207.6), of="glass")
    t.turned("#b4b9bb", (14.4, 206.0), (15.0, 206.2), (15.3, 207), (15.2, 207.2), of="metal")
    t.turned(PANE, (15.0, 207.2), (15.6, 210.4), of="glass")
    t.rod("#b4b9bb", [0, 203.3, 14.1], [0, 210.6, 15.8], .3, 60, deep=.3)
    t.turned("#b6bcbf", (15.8, 210.4), *[q for q in ball if q[1] > 210.6], of="plate")
    t.rod("#c4c9cb", [0, 214, 16.1], [0, 226.2, 10.5], .25, 40, deep=.25)
    t.turned("#8e9293", (7, 229), (7, 232), of="metal")
    for y in (233, 237.4, 241.8, 246.2):
        t.deck("#a8a9a5", 7.6, y, .5, inner=3, of="metal")
    t.turned("#8b8d8b", (4, 232), (3.6, 250), of="metal")
    t.turned("#a8a9a5", (7.6, 250), (6.6, 252), (3, 254), of="metal")
    t.steps(WHITE, (2.7, 253, 262))
    t.mast(262, 330, 1.9, 1.1, 8, RED, WHITE)
    t.mast(330, 368, .9, .35, 5, RED, WHITE)


def auckland():
    t = Tower("Sky Tower", (-36.848463, 174.762183), 328)
    c, blue = "#b9b9b3", "#a7b4b6"
    t.shaft(c, (6.2, 0), (6, 150))
    for y in range(52, 146, 10):  # slots down the shaft
        t.rod("#6c706e", [0, y, 5.75], [0, y + 7, 5.75], 1.3, 8, deep=.8)
    for d in range(8):
        t.rod(c, polar(13.5, d * 45 + 22.5, 0), polar(6.6, d * 45 + 22.5, 40), 1.9, of="concrete")
    t.turned(c, (6, 40), (7.8, 41), (7.8, 45), (6, 46))
    t.turned(c, (6, 146), (9.6, 158), (10.4, 163))
    t.turned(PANE, (10.2, 163), (10.6, 171), of="glass")
    t.turned(blue, (10.6, 171), (11.4, 180), (13.2, 183), of="plate")
    t.storeys(13, 16.2, 183.4, 191, 2, blue, 40, share=.6)
    t.deck(blue, 17.6, 192.4, .7, inner=10, of="metal")
    t.turned(PANE, (12.6, 192.6), (12.6, 196), of="glass")
    t.turned(blue, (13.8, 196), (13.4, 197.6), (10.2, 200), (7.8, 208), (6.4, 218), of="plate")
    t.turned(blue, (6.4, 218), (8.3, 219.6), (8.3, 221.2), (6, 222.4), (4.9, 230), of="plate")
    t.turned(blue, (6.2, 229), (6.2, 230.6), (4.3, 232), (3.4, 244), of="plate")
    t.steps("#b3bbbc", (2.1, 243, 268), (1.6, 268, 290), (1.1, 290, 310), (.5, 310, 328))


def sydney():
    t = Tower("Sydney Tower", (-33.870440, 151.208890), 309, also=("Sydney Tower Eye",))
    gold, brown = "#b99a55", "#5b4f45"
    t.shaft(brown, (3.4, 0), (3.4, 244), of="metal")
    for y in range(60, 240, 9):
        t.turned("#77695b", (3.4, y), (3.75, y + .1), (3.75, y + .8), (3.4, y + .9), of="metal")
    for s in (-1, 1):  # the fifty-six stays, crossing on their way
        for (r0, y0), (r1, y1) in (((13, 52), (5.4, 128)), ((5.4, 128), (8.6, 243))):
            t.rod("#c5c2ba", polar(r0, 0, y0), polar(r1, s * (24 if y0 < 100 else 30), y1), .16, 28, sort="cable")
    t.turned("#8f8371", (3.4, 126.6), (5.7, 127.4), (5.7, 129), (3.4, 129.6), of="metal")
    t.turned(gold, (5, 243), (9.6, 245.4), (12.6, 249), (13.6, 251), of="plate")
    t.storeys(13.6, 14.8, 251, 271, 4, gold, 40, "#3d352b", .5)
    t.turned("#cfc6ab", (14.8, 271.4), (12.6, 273), (10.6, 273.6), of="plate")
    t.turned("#d8cfb4", (10.2, 273.4), (9.8, 284), of="plate")
    t.turned("#c4b78f", (9.8, 284), (6, 286), of="plate")
    t.turned("#d6d2c6", (3.6, 285), (3, 292), of="metal")
    t.steps(WHITE, (1.1, 291, 302), (.45, 302, 309))


def vienna():
    t = Tower("Donauturm", (48.240244, 16.410052), 252)
    c = "#a8a294"
    t.shaft(c, (6, 0), (4.6, 40), (3.8, 90), (3.2, 146))
    t.turned(c, (3.2, 143), (6.4, 148.6), (11.2, 150.6), (11.8, 151), (11.8, 151.8))
    t.turned("#b0382c", (11.9, 151), (11.9, 151.7), of="metal")
    t.deck(PALE, 11.8, 152, .4, inner=5)
    t.turned(PANE, (6.4, 152), (6.4, 156), of="glass")
    t.storeys(8.4, 9.4, 156, 170, 3, "#b8b9b3", 32, share=.45)
    t.turned("#9b9d99", (9.4, 170.4), (5.4, 171.6), (4.6, 172), (4.6, 177), of="metal")
    t.deck("#8f918d", 5.6, 178, .4, inner=2, of="metal")
    t.mast(178, 252, 1.9, .35, 9, RED, WHITE)


def munich():
    t = Tower("Olympiaturm", (48.174424, 11.553756), 291.3, also=("Olympic Tower",))
    c = "#b3ad9f"
    t.shaft(c, (8.3, 0), (6.6, 60), (5.2, 120), (4.6, 150), (4.4, 192))
    for y, r in ((148, 10), (153, 11.4), (158, 11.4), (163, 11.4)):
        t.deck("#a7a498", r, y, .9, inner=4.4)
    t.dishes(154, 11, 14, 2.4)
    t.turned("#b9b6ab", (5, 170.6), (11.4, 173.4), (14, 174.6), (14, 175.4))
    t.storeys(14, 14, 175.4, 182, 2, "#c2c0b6", 40, share=.55)
    t.deck("#b9b6ab", 14.2, 184.6, .7, inner=6)
    t.turned("#9a988e", (8, 184.6), (8, 188), (4.4, 189))
    t.deck("#b9b6ab", 10, 192.6, .8, inner=4)
    t.shaft(c, (3.1, 192), (2.5, 248))
    t.mast(248, 291.3, 1.5, .45, 6, WHITE, RED)


def stuttgart():
    t = Tower("Fernsehturm Stuttgart", (48.755762, 9.190168), 216.6, also=("Fernsehturm",))
    t.shaft("#bdbab0", (5.4, 0), (4.2, 30), (3.3, 80), (2.6, 138))
    t.turned("#6d6c66", (2.6, 135), (5.6, 138), of="metal")
    t.storeys(5.8, 7.4, 138, 150, 4, "#c3c7c8", 32, share=.48)
    t.deck("#b9bbb9", 7.6, 150.7, .4, inner=3, of="metal")
    t.turned("#a9aba9", (4.4, 150.7), (4.4, 153.6), (4.9, 153.7), (4.9, 154.1), of="metal")
    t.turned("#c7c5bd", (2.6, 154), (2.2, 161))
    t.part("truss", RED, "metal", rings=[[161, 2.2, 2.2], [185, 1.6, 1.6]], panels=9, post=.24, web=.12, brace="x")
    t.mast(185, 216.6, .7, .3, 6, WHITE, RED)


def moscow():
    t = Tower("Ostankino Tower", (55.819742, 37.611658), 540.1, also=("Останкинская телебашня", "Ostankino TV Tower"))
    c = "#aeaaa0"
    t.shaft(c, (23.6, 17), (15.4, 34), (10.6, 50), (9.2, 63))
    for d in range(10):
        p = lambda r, y, w, k, d=d: [y, w, k, round(polar(r, d * 36, 0)[0], 2), round(polar(r, d * 36, 0)[2], 2), d * 36]
        t.part("loft", c, "concrete", rings=[p(29, 0, 4.4, 3.4), p(22.4, 18.4, 6.4, 3.2), p(17, 30, 6, 2)], plan="square")
    t.turned("#6d7376", (15, 0), (15, 17), of="glass")
    t.shaft(c, (9.2, 63), (8.4, 120), (6.8, 240), (4.8, 321))
    for y, r in ((63, 10.6), (86, 10), (147, 8.6), (197, 8), (248, 7.6), (269, 7.4), (305, 7)):
        t.deck("#a5a299", r, y, .7, inner=4)
    t.turned("#b5b2a8", (4.8, 320), (8.8, 324.6))
    t.storeys(8.8, 9.7, 325, 337, 4, "#b9bab5", 24, share=.5)
    t.deck("#b0aea6", 10, 337.8, .5, inner=5, of="metal")
    t.turned("#a5a59f", (7, 337.8), (7, 342), (7.8, 342.4), (7.8, 347), (6.4, 349), (6.4, 356), (4.6, 358))
    t.shaft(c, (4.4, 357), (3.9, 385))
    t.deck("#a5a299", 5.4, 366, .5, inner=3, rail=False)
    t.deck("#a5a299", 5, 385, .5, inner=2)
    t.steps(WHITE, (2, 385, 420.5), (1.5, 420.5, 454), (1.2, 454, 478.5), (.9, 478.5, 504), (.42, 504, 540.1))
    for y, r in ((420, 3), (455.5, 3.2), (479.6, 2.7), (504.4, 2.3)):
        t.turned("#c9c8c2", (1, y - .8), (r, y - .4), (r, y + .4), (1, y + .8), of="metal")


def shanghai():
    t = Tower("Oriental Pearl Tower", (31.242136, 121.495323), 468, turn=27, also=("东方明珠广播电视塔", "Oriental Pearl Radio & Television Tower"))
    c, pink, silver = "#aca69a", "#9a4a63", "#a79fa3"
    three = [0, 120, 240]
    for d in three:
        x, _, z = polar(9.2, d, 0)
        t.turned(c, (4.5, 0), (4.5, 272), at=[round(x, 2), round(z, 2)])
        t.rod(c, polar(52, d + 60, 0), polar(8, d + 60, 86), 7, of="concrete", sort="rod")
        x, _, z = polar(46, d + 60, 0)
        t.part("dome", pink, "metal", wide=11, tall=5.5, at=[round(x, 2), 9.6, round(z, 2)])
        t.turned(silver, (2, 4.4), (5.2, 7.6), (5.5, 9.6), at=[round(x, 2), round(z, 2)], of="metal")

    def ball(y, r, low, high):
        q = [(r * math.sin(math.radians(a)), y - r * math.cos(math.radians(a))) for a in range(8, 181, 8)] + [(0, y + r)]
        t.turned(silver, *[v for v in q if v[1] < low], (math.sqrt(r * r - (y - low) ** 2), low), of="plate")
        t.turned(PANE, (math.sqrt(r * r - (y - low) ** 2) - .3, low), *[(a - .3, b) for a, b in q if low < b < high], (math.sqrt(r * r - (y - high) ** 2) - .3, high), of="glass")
        t.turned(pink, (math.sqrt(r * r - (y - high) ** 2), high), *[v for v in q if v[1] > high], of="plate")
        for s in (-1, 1):  # its skin of triangles
            for a, b in ((60, 90), (90, 120), (120, 150)):
                p = lambda e, d: [round(r * 1.004 * math.sin(math.radians(e)) * -math.sin(math.radians(d)), 2), round(y - r * 1.004 * math.cos(math.radians(e)), 2), round(r * 1.004 * math.sin(math.radians(e)) * math.cos(math.radians(d)), 2)]
                t.rod("#b98d9b", p(a, 0), p(b, s * 7.5), .35, 24)
    ball(93, 25, 90, 98)
    ball(272.5, 22.5, 262, 271)
    for y in (122.5, 145, 167.4, 189.8, 212.2, 234.6):
        t.turned(silver, (0, y - 6), (3.2, y - 5.1), (5.6, y - 2), (6, y), (5.6, y + 2), (3.2, y + 5.1), (0, y + 6), of="plate")
        t.rod("#8c8780", polar(3, 0, y), polar(8, 0, y), 1.6, 3)
    t.turned("#7e7a75", (2.4, 60), (2.4, 262), of="metal")
    t.shaft(c, (5, 293), (4.4, 340))
    for y in range(300, 338, 6):
        t.turned("#8d8880", (4.6, y), (5.3, y + .2), (5.3, y + .8), (4.6, y + 1))
    ball(347, 8, 344, 350)
    t.steps("#9d988e", (2.7, 354, 382), (2.2, 382, 406), (1.6, 406, 432), (1, 432, 452), (.4, 452, 468))
    for y in (382, 406, 432):
        t.turned("#8d8880", (1.6, y - 1.4), (3.1, y - .4), (3.1, y + .6), (1.4, y + 1.6), of="metal")


def guangzhou():
    t = Tower("Canton Tower", (23.109014, 113.319148), 604, also=("广州塔", "Guangzhou Tower"))
    white, twist = "#d8dadb", 135
    foot, top, tall = (30, 40), (20.5, 27.5), 454  # half axes of the two ellipses that the straight columns join
    col = lambda a, y: (lambda s: (foot[0] * math.cos(a) * (1 - s) + s * (top[0] * math.cos(a) * math.cos(math.radians(twist)) - top[1] * math.sin(a) * math.sin(math.radians(twist))),
                                    foot[1] * math.sin(a) * (1 - s) + s * (top[0] * math.cos(a) * math.sin(math.radians(twist)) + top[1] * math.sin(a) * math.cos(math.radians(twist)))))(y / tall)
    A = [i * math.tau / 24 for i in range(24)]
    P = lambda i, y: [round(col(A[i % 24], y)[0], 2), round(y, 2), round(col(A[i % 24], y)[1], 2)]
    for i in range(24):
        for a, b, w in ((0, 150, 1.9), (150, 300, 1.6), (300, tall, 1.3)):
            t.rod(white, P(i, a), P(i, b), w, sort="rod")
    ys = [tall * k / 40 for k in range(1, 41)]
    for y in ys:
        g = [[[v[0] * .985, v[1] + h, v[2] * .985] for v in (P(i, y) for i in range(24))] for h in (-.4, .4)]
        t.part("skin", white, "metal", grid=[[[round(c, 2) for c in p] for p in row] for row in g], closed=True, smooth=2, thick=.35)
    for j in range(8):  # the braces that climb the other way
        run = [P(3 * j - k // 2, tall * k / 40) for k in range(41)]
        t.part("skin", white, "metal", grid=[[[p[0], round(p[1] + h, 2), p[2]] for p in run] for h in (-.45, .45)], smooth=1, thick=.25)
    t.turned("#8a9296", (8.4, 0), (7, tall), of="glass")
    for a, b in ((0, 30), (84, 116), (147, 168), (334, 355), (376, 446)):
        rings = []
        for y in (a, b):
            q = [col(v, y) for v in A]
            big = max(q, key=lambda p: math.hypot(*p))
            small = min(math.hypot(*p) for p in q)
            rings.append([y, round(1.84 * small, 2), round(1.84 * math.hypot(*big), 2), 0, 0, round(-math.degrees(math.atan2(big[0], big[1])), 1)])
        if abs(rings[0][5] - rings[1][5]) > 90:
            rings[1][5] += 180 if rings[1][5] < rings[0][5] else -180
        t.part("loft", "#56646b", "glass", rings=rings)
    t.part("truss", WHITE, "metal", rings=[[452, 9, 9], [480, 6.6, 6.6], [500, 4.2, 4.2]], panels=9, post=.6, web=.3, brace="x")
    t.mast(498, 604, 1.7, .4, 9, WHITE, RED)


def tokyo():
    t = Tower("Tokyo Tower", (35.658584, 139.745433), 332.9, turn=3, also=("東京タワー",))
    orange, white = "#c94a22", "#dcdad4"
    half = [(40, 0), (31.5, 20), (25, 40), (19.6, 60), (15.4, 84), (11.6, 115), (8.9, 145), (6.7, 175), (5, 205), (3.9, 226), (2.9, 250)]
    wide = lambda y: 2 * bent(half, y)
    for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        foot = [[y, w, w, round(i * (bent(half, y) - w / 2), 2), round(j * (bent(half, y) - w / 2), 2)] for y, w in ((0, 11), (14, 10.4), (28, 11), (40, 12.6))]
        t.part("truss", orange, "metal", rings=foot, panels=5, post=.95, web=.42, brace="star")
    t.part("arch", orange, "metal", at=[0, 2, 29.6], radius=24, half=62, ring=2.6, cells=18, rim=.5, web=.25, brace="x", lean=.36, times={"n": 4, "round": [0, 0]})
    for y0, y1, c, n, p, w, col_ in ((40, 145, orange, 10, .95, .4, 2), (160, 192, orange, 5, .6, .3, 1), (192, 222, white, 6, .5, .26, 1), (232, 250, white, 5, .42, .2, 1)):
        t.part("truss", c, "metal", rings=[[y, round(wide(y), 2), round(wide(y), 2)] for y in ([40, 60, 84, 115, 145] if y0 == 40 else [y0, y1])], panels=n, post=p, web=w, brace="star", columns=col_)
    t.part("block", "#9c9a94", "metal", size=[5, 222, 5], at=[0, 14, 0])
    t.part("block", "#b9b4aa", "concrete", size=[46, 15, 46], at=[0, 0, 0])  # the hall between its feet
    t.part("block", PANE, "glass", size=[24.6, 14.6, 24.6], at=[0, 145.2, 0])
    for y, h in ((144.6, 2.4), (149.6, 1.9), (154.4, 1.9), (158.6, 1.8)):
        t.part("block", white, "plate", size=[25.6, h, 25.6], at=[0, y, 0])
    t.rod(white, [12.9, 145, -11], [12.9, 160, -11], .3, 1)
    t.part("block", PANE, "glass", size=[11.6, 8, 11.6], at=[0, 222.4, 0])
    for y in (222, 226, 229.8):
        t.part("block", orange, "plate", size=[12.4, 1.4, 12.4], at=[0, y, 0])
    t.mast(250, 332.9, 1.9, .5, 5, orange, white)


def skytree():
    t = Tower("Tokyo Skytree", (35.710061, 139.810775), 634, also=("東京スカイツリー",))
    c = "#c9d2d8"
    # three feet on the ground that have become a round tower at three hundred metres
    def spot(i, y, n=24):
        s = min(y / 300, 1)
        a = i * 360 / n
        r0 = 39.5 / (math.cos(math.radians(a % 120 - 60)) * 2)  # a triangle's side at that angle
        r1 = bent([(18.6, 0), (18.2, 150), (17.4, 300), (16.4, 345), (15.6, 450)], y)
        k = (1 - s) ** 1.25
        return polar(max(r0, 20) * k + r1 * (1 - k), a, y)
    ys = [0, 18, 37, 57, 78, 100, 123, 147, 172, 198, 225, 252, 280, 309, 338]
    for i in range(8):  # a third of it, set three times
        for a, b in ((0, 37), (37, 100), (100, 198), (198, 338)):
            t.rod(c, spot(i, a), spot(i, b), round(2.1 - 1.0 * a / 340, 2), 3, sort="rod")
    for k, (a, b) in enumerate(zip(ys, ys[1:])):
        for i in range(0, 8, 2):
            t.rod(c, spot(i + k % 2, b), spot(i + k % 2 + 1, a), .8, 3, sort="rod")
    for y in ys[1:-1]:
        g = [[[round(v, 2) for v in (lambda p: [p[0], y + h, p[2]])(spot(i, y))] for i in range(24)] for h in (-.5, .5)]
        t.part("skin", c, "metal", grid=g, closed=True, smooth=1, thick=.4)
    t.turned("#aeb7bc", (6.4, 0), (5.4, 480), of="concrete")
    t.turned("#aab4ba", (15, 336), (18.6, 341), (21, 345), of="plate")
    t.storeys(21, 25.4, 345, 357, 3, "#b6c0c6", 48, share=.6)
    t.turned("#b6c0c6", (25.6, 357.4), (25.4, 361), (22, 364), (20.6, 364.6), (20.6, 374), (17, 375.6), of="plate")
    t.part("truss", c, "metal", rings=[[375, 22, 22], [444, 20, 20]], panels=6, post=1.2, web=.6, brace="x", columns=2)
    for y in (386, 398, 410, 422, 434):
        t.deck("#bcc5ca", 15.6, y, .7, inner=9, of="metal")
    t.storeys(13.6, 17, 444, 452, 2, "#b6c0c6", 36, share=.6)
    t.turned("#c3ccd1", (17.2, 452.4), (16, 455), (13, 456), (12.6, 462), (9, 463.4), of="plate")
    t.turned(c, (8.4, 462), (7.6, 496), of="plate")
    for y in (470, 478, 486, 496):
        t.deck("#c9d2d8", 10, y, .6, inner=6, of="metal", rail=False)
    t.steps("#d2d7d9", (4, 496, 540), (3.7, 541, 568), (3.4, 569, 596), (3.0, 597, 622), (2.2, 622, 634))
    for y in (540.5, 568.5, 596.5, 622):
        t.turned("#9da5a9", (3, y - 1.2), (4.7, y - 1), (4.7, y + .2), (3, y + .4), of="metal")


def macau():
    t = Tower("Macau Tower", (22.179813, 113.536794), 338, also=("Torre de Macau", "澳門旅遊塔"))
    c = "#99958b"
    t.shaft(c, (8, 0), (6.6, 80), (6, 205))
    for d in range(4):
        a, b = polar(15.5, d * 90 + 20, 0), polar(7.4, d * 90 + 20, 82)
        for s in (-1, 1):
            q = polar(1, d * 90 + 110, 0)
            t.rod(c, [a[0] + s * 1.9 * q[0], 0, a[2] + s * 1.9 * q[2]], [b[0] + s * .8 * q[0], 82, b[2] + s * .8 * q[2]], 1.7, of="concrete", deep=3)
        t.rod(c, polar(6.4, d * 90 + 20, 80), polar(6.2, d * 90 + 20, 205), 1.8, of="concrete", deep=2)
    t.turned("#8f938f", (6.4, 196), (8, 204), (12.6, 212), of="plate")
    t.turned("#4d6463", (12.4, 212), (16.6, 218), of="glass")
    t.storeys(16.8, 18, 218, 228, 2, "#6f7d7a", 40, "#2f4442", .66)
    t.turned("#7d8583", (18.4, 228.4), (17.4, 233), (13, 234), (9.4, 239), (5, 241), of="plate")
    t.turned(c, (3.6, 240), (2.4, 262), of="metal")
    for y in (246, 252, 258):
        t.deck("#8f938f", 4.6, y, .4, inner=2, rail=False, of="metal")
    t.steps("#a3a6a3", (1.5, 262, 292), (1, 292, 314), (.5, 314, 338))


def kuala_lumpur():
    t = Tower("Kuala Lumpur Tower", (3.152859, 101.703760), 421, also=("Menara Kuala Lumpur", "KL Tower", "Menara KL"))
    c = "#c6c1b8"
    t.turned("#a59f94", (27, 0), (26, 7), (21, 8), (20, 14), (12, 16))
    t.shaft(c, (11, 12), (8.8, 40), (8, 120), (7.2, 236), lobes=12, deep=.07)
    t.turned(c, (7.2, 236), (7.8, 246), (10.6, 258))
    for k, (r, y) in enumerate(((11, 259), (13.4, 264), (15.8, 269), (18, 274), (20, 279), (20.6, 284.4))):
        t.turned("#4a5052", (r - 1.6, y), (r - 1.4, y + 5.1), of="glass")
        t.deck("#b9b6ae", r, y + .9, .9, inner=6, rail=k > 3)
    t.turned("#b9b6ae", (20, 288.4), (20.4, 289.6), (15.6, 291), (15.4, 297), (13, 298.6), (12.6, 304), (8, 306))
    for y, r in ((309, 8.4), (315, 7.4), (321, 6.4)):
        t.deck("#aeaba3", r, y, .6, inner=3, rail=False)
    t.shaft(c, (5, 304), (3.2, 335))
    t.steps("#b5b5af", (2.4, 334, 358), (1.7, 358, 385), (1.1, 385, 406), (.5, 406, 421))


def seoul():
    t = Tower("N Seoul Tower", (37.551170, 126.988227), 236.7, also=("N서울타워", "Namsan Seoul Tower", "남산서울타워"))
    t.turned("#8fa39d", (9.4, 0), (9.4, 9), (8.6, 10))
    t.shaft("#d6d5cf", (5.6, 8), (4.9, 60), (4.8, 90))
    for y in (24, 31.5, 34.5):
        t.deck("#a3a49f", 7.4, y, .5, inner=4.6, of="metal")
    t.dishes(25, 7, 8, 2)
    t.turned("#6b6e70", (4.8, 85), (10, 88), (11.6, 89), of="metal")
    t.storeys(11.8, 11.8, 89, 103, 4, "#8d9091", 40, share=.55)
    t.storeys(9.6, 9.2, 103.6, 113, 3, "#a2a4a3", 32, share=.4)
    for y, r in ((116, 6.4), (119.5, 5.6), (123, 5)):
        t.deck("#9a9c9b", r, y, .4, inner=2, of="metal")
    t.turned("#a2a4a3", (4.2, 113), (3.4, 124), of="metal")
    t.part("truss", RED, "metal", rings=[[123, 4.4, 4.4], [145, 3, 3]], panels=7, post=.3, web=.16, brace="x")
    t.mast(145, 236.7, 1.3, .3, 11, WHITE, RED)


def rotterdam():
    t = Tower("Euromast", (51.905423, 4.466612), 184.6)
    t.turned("#aaa79c", (4.6, 0), (4.6, 109))
    t.turned(WHITE, (4.4, 27.4), (12.6, 29.2), (13, 29.6), (13, 32.4), (12, 32.8), of="plate")
    t.turned(PANE, (12.2, 30.2), (13.06, 30.4), (13.06, 31.6), (12.2, 31.8), of="glass")
    t.turned("#8d979c", (4.6, 86.6), (9.6, 89.2), (12.6, 92), of="metal")
    t.storeys(12.6, 14.8, 92, 99.2, 2, "#c4cbce", 36, share=.6)
    t.deck("#b9c0c3", 14.8, 99.8, .5, inner=5, of="metal")
    t.turned(PANE, (8.6, 99.8), (8.6, 103), of="glass")
    t.turned("#b9c0c3", (10.2, 103), (10.4, 104), (5, 104.6), of="plate")
    t.turned("#3c3f41", (5.6, 109), (5.6, 113), of="metal")
    t.rod("#3c3f41", [-4.6, 100, 0], [-4.6, 113.4, 0], 2.8, sort="rod")
    t.turned(WHITE, (1.6, 112), (1.6, 178), of="plate")
    t.turned("#35383a", (3.2, 150.6), (3.4, 151), (3.4, 155.4), (3.2, 155.8), of="metal")
    t.turned("#5b6063", (1.8, 177), (3.6, 178.6), (3.6, 181), (1.6, 182), of="metal")
    t.steps("#8b8f91", (.4, 182, 184.6))


def dallas():
    t = Tower("Reunion Tower", (32.775410, -96.808930), 171, turn=35)
    c = "#a9a396"
    t.turned(c, (3.6, 0), (3.6, 138))
    for d in range(3):
        x, _, z = polar(8.6, d * 120, 0)
        t.turned(c, (2.3, 0), (2.3, 140), at=[round(x, 2), round(z, 2)])
        for y in range(12, 136, 18):
            t.rod(c, polar(3, d * 120, y), polar(7, d * 120, y), .9, of="concrete")
    t.turned("#8f8b81", (18.5, 0), (18.5, 4.4), (17.4, 4.8))
    mid, R = 153, 18
    t.turned("#7d8184", (4, 137.6), (9.6, 140.2), (13.6, 143.6), of="metal")
    t.storeys(13.6, 16, 143.6, 156, 3, "#8d9498", 36, "#46545d", .66)
    t.turned("#a7a9a8", (15.6, 156.5), (12, 160), (7.4, 161), (6.6, 165.6), (0, 166.4), of="plate")
    # the ball of aluminium struts round it
    p = lambda e, d: [round(v, 2) for v in (lambda r, y: polar(r, d, y))(R * math.sin(math.radians(e)), mid - R * math.cos(math.radians(e)))]
    rows = [34, 50, 66, 82, 98, 114, 130, 146, 162]
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for s in (-1, 1):
            t.rod("#b9bdbf", p(a, 6 * (k % 2)), p(b, 6 * (k % 2) + s * 6), .24, 30, sort="rod")
    for k, a in enumerate(rows):
        t.rod("#b9bdbf", p(a, 6 * (k % 2)), p(a, 6 * (k % 2) + 12), .22, 30, sort="rod")
    t.steps("#a7a9a8", (.3, 166, 171))


def niagara():
    t = Tower("Skylon Tower", (43.085139, -79.079660), 160)
    c = "#b7ad97"
    t.shaft(c, (6.4, 0), (4.6, 50), (4.2, 122))
    for d in range(3):
        rings = []
        for y in (0, 30, 60, 90, 122):
            r = bent([(11.5, 0), (9, 30), (7.4, 60), (6.4, 90), (6, 122)], y)
            x, _, z = polar(r * .6, d * 120, 0)
            rings.append([y, 5.0 - y / 122, round(r * .8, 2), round(x, 2), round(z, 2), d * 120])
        t.part("loft", c, "concrete", rings=rings, plan="square")
    t.turned(c, (6, 118), (11, 122.4), (15.4, 124.6), (17.4, 125.4))
    t.storeys(17.4, 17.6, 125.4, 135, 3, "#c0b79f", 40, share=.5)
    t.deck("#bdb49f", 17.8, 137, .5, inner=8)
    t.turned("#a09882", (12.4, 137), (12.4, 140), (14.6, 140.2), (14.2, 141), (7, 143.4), (6.4, 143.6), (6.2, 146), (3, 147.6))
    t.mast(147, 160, 1.2, .3, 1, "#c3bcab")


def calgary():
    t = Tower("Calgary Tower", (51.044300, -114.063135), 190.8)
    c, red = "#ada695", "#a72c33"
    t.shaft(c, (6.2, 0), (5, 30), (4.8, 134))
    t.turned(c, (4.8, 134), (6.6, 139), (9, 141.6))
    t.turned("#a89f8d", (9, 141.6), (11, 143.4), lobes=40, deep=.03)
    t.turned(red, (11, 143.4), (12.2, 149.6), of="plate")
    t.turned(PANE, (11.7, 149.6), (12.3, 152), of="glass")
    t.turned(red, (12.5, 152), (12.9, 154.4), of="plate")
    t.turned(PANE, (12.6, 154.4), (13.3, 157), of="glass")
    t.rod("#8d2a30", [0, 143.4, 11], [0, 157, 13.4], .25, 36, deep=.3)
    t.turned("#c9ccca", (14.6, 157), (14.8, 157.8), (12.4, 159.4), (8, 161), (6, 161.2), of="plate")
    t.turned("#6b3a34", (5.2, 161), (5, 164.4), of="metal")
    t.turned("#8a8c8b", (1.6, 164.4), (1.8, 167), (2.4, 167.6), (1.2, 168.4), of="metal")
    t.steps("#b7b9b7", (.5, 168, 180), (.22, 180, 190.8))


def san_antonio():
    t = Tower("Tower of the Americas", (29.419037, -98.483573), 228.6)
    c = "#aca494"
    t.shaft(c, (6.4, 0), (6.2, 168))
    for d in range(12):
        t.rod(c, polar(6.5, d * 30, 0), polar(6.4, d * 30, 168), 1.5, of="concrete", deep=1.5) if d == 0 else None
    t[-1]["times"] = {"n": 12, "round": [0, 0]}
    t.turned(c, (6.6, 164), (9, 168), (13.4, 171))
    t.storeys(13.4, 15.6, 171, 181, 3, "#a39b8c", 36, share=.55)
    t.deck("#a39b8c", 16.4, 182, .6, inner=8)
    t.turned("#8f887b", (12, 182), (12, 185.4), (13.2, 185.6), (13, 186.4), (7, 187.4), (6.6, 190))
    t.part("truss", RED, "metal", rings=[[189, 2.4, 2.4], [206, 1.4, 1.4]], panels=8, post=.22, web=.12, brace="x")
    t.mast(206, 228.6, .55, .2, 4, WHITE, RED)


def las_vegas():
    t = Tower("The STRAT Tower", (36.147370, -115.155480), 350.2, also=("Stratosphere Tower", "The Strat", "The STRAT"))
    c = "#cfc8bb"
    t.turned(c, (5, 0), (5, 238))
    for d in range(3):
        rings = []
        for y in (0, 25, 55, 90, 130, 170, 205, 238):
            r = bent([(17, 0), (13, 25), (10.4, 55), (8.6, 90), (7.6, 130), (7.8, 170), (9, 205), (11.6, 238)], y)
            x, _, z = polar(r * .62, d * 120, 0)
            rings.append([y, 5.2, round(r * .76, 2), round(x, 2), round(z, 2), d * 120])
        t.part("loft", c, "concrete", rings=rings, plan="square")
    t.turned("#8d8a83", (9, 236), (13.4, 243), (17, 249), of="plate")
    t.storeys(17, 21.4, 249, 264, 4, "#5e6163", 40, "#2c3338", .62)
    t.deck("#77797a", 21.8, 265, .7, inner=10, of="metal")
    t.turned("#4d5052", (15.4, 265), (15.4, 270), (17, 270.4), (17, 275), (12, 277), (10.4, 281), (6, 283), of="metal")
    t.turned("#b9b6ae", (4, 282), (2.8, 294), of="metal")
    t.mast(293, 350.2, 1.6, .5, 5, WHITE, RED)


def tehran():
    t = Tower("Milad Tower", (35.744702, 51.375274), 435, also=("برج میلاد", "Borj-e Milad"))
    c = "#ada190"
    t.turned("#a3988a", (33, 0), (30, 6), (31, 12), (33, 18), (30, 19.6))
    t.turned(PANE, (30.4, 6), (31.8, 15), of="glass")
    t.shaft(c, (14, 0), (11.6, 40), (10.4, 140), (9.6, 250))
    for d in range(4):
        t.rod(c, polar(11.4, d * 90, 18), polar(8.4, d * 90, 250), 6.4, of="concrete", deep=6) if d == 0 else None
    t[-1]["times"] = {"n": 4, "round": [0, 0]}
    t.rod("#57534c", polar(13.6, 45, 30), polar(9.8, 45, 246), 1.6, 4, of="glass", deep=1)
    t.turned("#988b77", (10, 246), (10.4, 252), (22, 278), of="metal")
    t.turned("#b3a78f", (22, 278), (27, 288), of="plate")
    for s in (-1, 1):
        t.rod("#c3b79f", polar(10.8, 0, 252), polar(23, s * 11.25, 278), .7, 16)
        t.rod("#c3b79f", polar(23, 11.25, 278), polar(27.6, 11.25 + s * 11.25, 289), .6, 16)
    t.storeys(27, 28, 288, 296, 2, "#b3a78f", 48, share=.55)
    t.deck("#a99d87", 28, 297, .8, inner=12)
    t.turned("#a99d87", (21, 297), (20, 301), (17, 302), (16, 306), (12.6, 307), (11.6, 311), (8.4, 313))
    t.turned("#7d8588", *[(8.4 * math.cos(math.radians(a)), 313 + 8 * math.sin(math.radians(a))) for a in range(0, 81, 16)], (0, 321), of="glass")
    t.mast(319, 435, 2.6, .5, 4, "#c3b79f", "#b9ab90")


def prague():
    t = Tower("Žižkov Television Tower", (50.081022, 14.451058), 216, turn=60, also=("Žižkovský vysílač", "Žižkov TV Tower", "Žižkovská televizní věž"))
    steel, pale = "#9fa6ab", "#b9bfc2"
    # three tubes; the great one is the mast
    mid = [polar(r, d, 0) for r, d in ((0, 0), (13, -30), (13, 30))]
    t.turned(steel, (3.2, 0), (3.2, 134), of="plate")
    for x, _, z in mid[1:]:
        t.turned(steel, (2.4, 0), (2.4, 132), (1.6, 133.4), (0, 134), at=[round(x, 2), round(z, 2)], of="plate")
    c = polar(7.4, 0, 0)
    for y0, y1, n in ((61, 72, 2), (92, 101, 2), (103, 112, 2)):
        for x, _, z in mid:  # a cabin on every side of the tubes
            k = 1 if x or z else -1
            px, pz = c[0] + (x - c[0]) * 1.12, c[2] + (z - c[2]) * 1.12
            t.part("loft", pale, "plate", rings=[[y0, 8, 6, round(px, 2), round(pz, 2)], [y0 + 1.4, 11, 8.6, round(px, 2), round(pz, 2)], [y1 - 1.4, 11, 8.6, round(px, 2), round(pz, 2)], [y1, 8, 6, round(px, 2), round(pz, 2)]], plan="square")
            t.part("block", PANE, "glass", size=[11.2, 2.2, 8.8], at=[round(px, 2), round((y0 + y1) / 2 - .6, 2), round(pz, 2)])
        t.part("prism", "#8f969a", "metal", line=[[round(v, 2) for v in (p[0], p[2])] for p in (polar(3, 180, 0), mid[1], mid[2])], foot=y0 + 3, tall=1.2)
    for y in (116, 121, 126):
        t.part("block", "#878e92", "metal", size=[12, .4, 12], at=[c[0], y, round(c[2], 2)])
    t.turned("#d7d8d4", (3.6, 134), (3.6, 175), of="plate")
    for y in range(138, 175, 4):
        t.turned("#a9adad", (3.6, y), (3.75, y + .05), (3.75, y + .5), (3.6, y + .55), of="metal")
    t.turned(steel, (3.6, 175), (2, 178), (1.7, 186), of="metal")
    t.mast(186, 216, 1.3, .9, 5, RED, WHITE)


def hamburg():
    t = Tower("Heinrich-Hertz-Turm", (53.563131, 9.975812), 279.2, also=("Hamburger Fernsehturm", "Telemichel"))
    c = "#cbc8bf"
    t.shaft(c, (8.2, 0), (6.6, 30), (4.8, 80), (3.8, 126), (3.4, 162))
    t.turned(c, (3.8, 121), (9, 125.6), (13.4, 127.4))
    t.storeys(13.4, 14, 127.4, 134, 2, "#d3d1c9", 36, share=.6)
    t.turned(c, (14, 134.4), (9, 136), (3.8, 137.4))
    t.turned(c, (3.6, 144), (10, 147.6), (19.8, 149.4), (20.4, 150), (20.4, 151.4), (19.6, 151.4), (19.6, 150.4), (6, 150.6))
    t.deck("#c4c1b8", 12, 156, .6, inner=3)
    t.dishes(151, 18.6, 16, 2.4)
    for y, r in ((164, 8.6), (174, 10.4), (184, 8.9), (194, 7.4), (204, 5.9)):
        t.turned(c, (2.6, y - 2), (r, y), (r, y + .7), (r - .4, y + .7), (r - .4, y + .1), (2, y + .1))
    t.shaft(c, (2.9, 160), (2.3, 208))
    t.mast(208, 279.2, 1.5, .4, 9, RED, WHITE)


def dusseldorf():
    t = Tower("Rheinturm", (51.217955, 6.761650), 240.5)
    c = "#a89f8d"
    t.turned("#9a917f", (14, 0), (13, 3.6), (9.6, 5))
    t.shaft(c, (9, 3), (7.6, 50), (5.8, 110), (5, 148))
    t.turned(c, (5, 146), (6.4, 153), (10.4, 161), (14.6, 166.4), (15.6, 168))
    t.storeys(15.6, 18.4, 168, 177, 3, "#8e8f8a", 48, share=.64)
    t.deck("#99948a", 19, 178.4, .8, inner=9)
    t.turned("#6f716e", (11, 178.4), (11, 184), of="metal")
    for y, r in ((186.6, 17.8), (194.4, 15.6)):
        t.turned("#8a8478", (6, y - 2), (r - 1, y - .8), (r, y), (r, y + 1), (r - .5, y + 1), (r - .5, y + .2), (4, y + .2))
    t.dishes(187, 16.6, 12, 2.6)
    t.shaft(c, (6, 184), (5.4, 196))
    t.turned(c, (5.4, 196), (2.4, 199), (2.1, 219))
    t.mast(219, 240.5, 1.2, .9, 2, RED, WHITE)


def cologne():
    t = Tower("Colonius", (50.947133, 6.931922), 266)
    c = "#b5b0a5"
    t.shaft(c, (7.4, 0), (5.6, 60), (4.5, 150), (4.4, 200))
    t.turned(c, (4.4, 158), (10, 163), (18, 166))
    t.storeys(18, 22, 166, 181.4, 4, "#a89d86", 48, share=.45)
    t.turned("#a7a197", (22, 181.8), (14, 183), (5, 184))
    for y, r in ((188, 17.3), (194.8, 12.1)):
        t.deck("#a7a197", r, y, .8, inner=4)
    t.dishes(188, 16.6, 14, 2.6)
    t.turned(c, (3, 199), (1.7, 203), (1.5, 240))
    t.mast(240, 266, 1.3, .6, 4, WHITE, RED)


def frankfurt():
    t = Tower("Europaturm", (50.135324, 8.654634), 337.5, also=("Ginnheimer Spargel",))
    c = "#a79f8f"
    t.shaft(c, (9.3, 0), (7.6, 80), (6.4, 170), (5.8, 212))
    t.turned(c, (5.8, 207), (9.6, 213), (22, 220), (28, 224))
    t.turned("#6f6d68", (27.6, 224), (28.4, 226.6), of="glass")
    t.turned("#aaa396", (29, 226.6), (29.4, 228), (24, 228.4))
    t.turned("#9d3a30", (22.4, 228.4), (22.6, 232.6), of="plate")
    t.turned(PANE, (22.7, 229.6), (22.8, 231.6), of="glass")
    t.turned("#d2cfc6", (24.4, 232.6), (24.4, 234), (15, 236), (6, 236.6), of="plate")
    t.shaft(c, (4, 236), (3.2, 292))
    for y, r in ((243, 9.6), (250, 9.2), (257, 8.8), (264, 8.4), (271, 8), (278, 7.6), (285, 7)):
        t.turned("#a29c90", (3, y - 1.4), (r, y - .3), (r, y + .8), (r - .4, y + .8), (r - .4, y + .1), (3, y + .1))
    t.steps(WHITE, (1.9, 291, 296))
    t.mast(296, 337.5, 1.6, .5, 5, RED, WHITE)


def dortmund():
    t = Tower("Florianturm", (51.496620, 7.476588), 208.6)
    c = "#aeb0ae"
    t.shaft(c, (6.2, 0), (4.6, 40), (3.4, 128))
    t.turned(c, (3.4, 126), (7.4, 130))
    t.storeys(7.4, 7.8, 130, 141.4, 3, "#a4adb5", 28, share=.55)
    t.deck("#a4a6a4", 8.4, 143, .5, inner=3)
    t.turned("#8f918f", (3.2, 143), (3, 148.4))
    t.storeys(6.8, 7, 148.6, 158.2, 2, "#8e8f96", 24, share=.4)
    t.deck("#a4a6a4", 5, 163, .5, inner=2)
    t.turned(c, (2.8, 158), (2.4, 171))
    t.steps("#7d6068", (1.5, 171, 188))
    t.mast(188, 208.6, .8, .45, 4, WHITE, RED)


def mannheim():
    t = Tower("Fernmeldeturm Mannheim", (49.486940, 8.492173), 217.8)
    c = "#bdb8ac"
    t.shaft(c, (6.8, 0), (5.2, 50), (4.2, 118))
    t.turned(c, (4.2, 114), (9, 119.4), (13, 121))
    t.storeys(13, 15.2, 121, 129, 2, "#c5c2b9", 40, share=.5)
    t.turned("#c5c2b9", (15.4, 129.4), (13, 131.4), (10.4, 132), (10.2, 136), (5, 138.4))
    for y, r in ((143.6, 7.4), (149, 6.4), (155, 5.4), (161, 4.6)):
        t.deck("#b5b1a6", r, y, .5, inner=2.4, rail=False)
    t.shaft(c, (3.4, 137), (2.6, 172))
    t.mast(172, 217.8, 1.6, .4, 4, "#c5c2b9", WHITE)


def dresden():
    t = Tower("Fernsehturm Dresden", (51.040044, 13.838825), 252, also=("Fernsehturm Dresden-Wachwitz", "Fernsehturm"))
    c = "#b9a987"
    t.shaft(c, (5.6, 0), (4.3, 50), (4.1, 84), (4.6, 98), (6.6, 110), (8.6, 117))
    t.turned(c, (8.8, 117), (9.3, 120), (9.3, 122))
    for y in (118.6, 121, 123.4, 125.8):
        t.turned("#8f836a", (8.6, y), (9.8, y + .1), (9.8, y + 1.1), (8.6, y + 1.2))
    t.turned("#a5977a", (8.4, 122), (8, 128))
    t.turned("#6b6459", (5.4, 128), (5.4, 140), of="metal")
    t.dishes(130, 6.6, 8, 2.4)
    for y in (131, 135, 139.6):
        t.deck("#a5977a", 7.6, y, .5, inner=4)
    t.storeys(7.6, 8.4, 140.4, 147, 2, "#a5977a", 28, share=.6)
    t.turned("#b9a987", (8.6, 147.4), (5, 148.6), (2.8, 149), (2.6, 153))
    t.turned("#b9b3a3", (1.8, 152), (1.5, 161), of="metal")
    t.mast(161, 252, 1.35, .7, 13, RED, WHITE)


def nuremberg():
    t = Tower("Fernmeldeturm Nürnberg", (49.425979, 11.038923), 292.8, also=("Nürnberger Ei", "Fernsehturm Nürnberg"))
    c = "#a9a498"
    t.shaft(c, (8, 0), (6.6, 60), (5, 140), (4.4, 172))
    egg = [(4.4, 171), (8.6, 175), (12.6, 180.6), (15, 186.6)]
    t.turned("#7d6f64", *egg, of="plate")
    t.turned(PANE, (14.8, 186.6), (15.2, 190), of="glass")
    t.turned("#7d6f64", (15.5, 190), (15.5, 192), of="plate")
    t.turned("#a55e43", (13.4, 192), (12.6, 198), (9.9, 206), (7, 210), of="plate")
    t.deck("#7d6f64", 15.5, 200.6, .9, inner=8)
    for y, r in ((209.4, 14), (218.2, 12), (227, 8.2)):
        t.deck("#8d8578", r, y, .8, inner=3)
    t.dishes(209.6, 13.2, 10, 2.6)
    t.shaft(c, (3.4, 206), (2.6, 262))
    t.steps(RED, (1.9, 262, 272))
    t.steps(WHITE, (1.5, 272, 292.8))


def tampere():
    t = Tower("Näsinneula", (61.504969, 23.743288), 168)
    c = "#b5ab99"
    t.shaft(c, (7, 0), (5, 14), (4.9, 111))
    t.turned(c, (4.9, 108), (6.8, 112), (7, 113.4), (10.8, 118.4))
    t.storeys(10.8, 11, 118.4, 124, 1, "#b9b0a0", 32, share=.62)
    t.turned("#5c5a55", (12.2, 124.4), (12.4, 127), of="glass")
    t.turned("#b9b0a0", (12.8, 127), (12.8, 128.4), (8, 129.6), (6, 130), (6, 133), (4, 134.5))
    t.steps("#b9bbb9", (.8, 134, 152), (.35, 152, 168))


def tallinn():
    t = Tower("Tallinn TV Tower", (59.471193, 24.887440), 314, also=("Tallinna teletorn",))
    c = "#a19b8f"
    t.turned("#a8a296", (19, 0), (19, 9), (18, 10))
    t.shaft(c, (7.8, 8), (6.8, 60), (6.2, 162))
    t.turned(c, (6.2, 160), (8, 168), (12.4, 178))
    for d in range(1):
        t.rod(c, polar(6.6, 0, 162), polar(16.6, 0, 179.6), .9, 24, of="concrete", deep=1.6)
    t.turned(PANE, (12.4, 176), (14.6, 180), of="glass")
    t.turned("#8f8a80", (17.6, 180), (18, 181), (18, 185.6), (17, 186))
    t.turned(PANE, (18.06, 181.8), (18.06, 184.4), of="glass")
    t.turned("#8b6b5b", (12, 186), (11, 189.6), (8.8, 190), (8.4, 193), (6.8, 193.4), (5.4, 197), (2.6, 199))
    for y, r in ((203, 5), (209, 4.4)):
        t.deck("#8b6b5b", r, y, .4, inner=2, of="metal", rail=False)
    t.mast(198, 314, 2.2, .5, 10, RED, WHITE)


def vilnius():
    t = Tower("Vilnius TV Tower", (54.687147, 25.214721), 326.5, also=("Vilniaus televizijos bokštas", "TV bokštas"))
    c = "#b3aea3"
    t.turned("#aaa59a", (19, 0), (17.4, 8), (18.4, 9), (18, 13.6), (8, 15))
    t.shaft(c, (7.6, 10), (6.2, 70), (4.6, 155))
    t.turned(c, (4.6, 153), (9, 158), (16.4, 161))
    t.turned("#c06a45", (16.6, 161), (18.2, 162), (18.3, 163.4), of="plate")
    t.turned(PANE, (18, 163.4), (18, 166.4), of="glass")
    t.turned("#c06a45", (18.4, 166.4), (18.2, 168), of="plate")
    t.turned("#7e866f", (17.8, 168), (12, 172.6), (5, 178), of="plate")
    t.shaft(c, (3, 176), (2, 190))
    t.mast(190, 326.5, 1.6, .4, 11, RED, WHITE)


def riga():
    t = Tower("Riga Radio and TV Tower", (56.923953, 24.136933), 368.5, turn=20, also=("Rīgas radio un televīzijas tornis", "Zaķusala TV Tower"))
    rust, pale = "#7d4434", "#b98d5c"
    leg = [(33, 0), (22, 40), (14.6, 80), (9.4, 120), (6.4, 170), (4.4, 222)]
    ys = [0, 20, 40, 60, 80, 100]
    for a, b in zip(ys, ys[1:]):
        t.rod(pale, polar(bent(leg, a), 0, a), polar(bent(leg, b), 0, b), 4.6, 3, deep=5.6)
    t.part("block", "#a8a093", "concrete", size=[4.4, 90, 4.4], at=[0, 0, 0])
    t.part("loft", rust, "plate", rings=[[88, 25, 25, 0, 0, 30], [120, 17, 17, 0, 0, 30], [170, 11.4, 11.4, 0, 0, 30], [222, 7.4, 7.4, 0, 0, 30]], plan=[[0, 1], [-.87, -.5], [.87, -.5]])
    t.turned("#8b7f73", (13, 84), (14, 86), (14, 92), (12, 94), of="plate")
    t.turned(PANE, (14.05, 88), (14.05, 90.6), of="glass")
    for y in (160, 200, 222):
        t.deck("#9a8d80", bent(leg, y) + 2.4, y, .5, inner=2, of="metal", rail=False)
    t.mast(222, 368.5, 2.2, .5, 10, WHITE, RED)


def barcelona():
    t = Tower("Torre de Collserola", (41.417260, 2.114264), 288.4, turn=15)
    steel = "#a7adb0"
    t.shaft("#aaa79d", (2.25, 0), (2.25, 205))
    for k in range(13):  # thirteen platforms, round a triangle with swollen sides
        y = 84 + k * 5.6
        t.part("loft", "#9aa1a5" if k % 3 else "#b7bdbf", "metal", rings=[[y, 27, 27, 0, 0], [y + .9, 27.6, 27.6, 0, 0]], plan=[[round(-math.sin(a) * (1 - .16 * math.sin(1.5 * a) ** 2), 3), round(math.cos(a) * (1 - .16 * math.sin(1.5 * a) ** 2), 3)] for a in (i * math.tau / 30 for i in range(30))])
    t.rod(steel, polar(11, 0, 84), polar(11, 0, 152), .5, 9)
    t.turned("#5b666c", (8.6, 129), (8.6, 134), of="glass")
    t.turned("#78828a", (5, 84), (5, 152), of="metal")
    for d in (0, 120, 240):
        t.rod(steel, polar(12.4, d, 90), polar(62, d, -4), .42, sort="cable")
        t.rod(steel, polar(12.4, d, 152), polar(2, d, 220), .3, sort="cable")
    t.part("truss", steel, "metal", rings=[[205, 3.6, 3.6], [243, 3, 3]], panels=11, post=.3, web=.15, brace="x")
    t.steps(steel, (1.3, 150, 205), (.7, 243, 268), (.35, 268, 288.4))


def madrid():
    t = Tower("Torrespaña", (40.420516, -3.664196), 231, also=("El Pirulí", "Piruli"))
    c = "#b3a58c"
    t.turned("#a89b84", (14, 0), (13, 4), (8, 5))
    t.shaft(c, (7.2, 3), (5.4, 60), (4.5, 120))
    t.turned(c, (4.5, 119), (6, 126), (9.4, 132.6))
    t.storeys(9.4, 12, 132.7, 137.9, 2, "#8a7156", 28, share=.4)
    t.turned("#3d3833", (12.2, 137.9), (12.2, 142.1), of="glass")
    t.turned("#8a7156", (12.4, 142.1), (12.2, 143.6), (9.4, 147.7), (3, 148.4), of="plate")
    t.dishes(133, 11, 10, 2.4)
    for y, r in ((154, 5.3), (157.2, 4.1), (163.2, 3.6), (167.2, 3.2), (172.6, 2.6)):
        t.turned(c, (1.4, y - 2), (r, y - .5), (r, y + .5), (1.4, y + .6))
    t.turned(c, (2, 147), (1.3, 175))
    t.mast(175, 231, .95, .3, 7, RED, WHITE)


def london():
    t = Tower("BT Tower", (51.521438, -0.138805), 189, also=("Post Office Tower",))
    steel = "#a3a8a6"
    t.turned("#8c918f", (6.5, 0), (6.5, 24), of="metal")
    t.storeys(7.6, 7.6, 24, 100, 20, "#aab4ae", 0, "#5f7772", .6)
    t.rod("#b3bab6", [0, 24, 7.5], [0, 100, 7.5], .35, 32, deep=.4)
    t.turned("#7e8482", (5, 100), (4.6, 146), of="metal")
    for y in (104, 110, 116, 122, 128, 134, 140):  # the open floors where the horns once stood
        t.deck(steel, 6.8, y, .6, inner=3, of="metal")
        t.dishes(y + .3, 6.4, 6, 2)
    t.storeys(9.2, 9.4, 144, 157, 4, "#b1b5b2", 32, share=.45)
    t.turned("#35424e", (10.2, 157.6), (10.2, 163), of="glass")  # the band of screens, dark
    t.turned("#b1b5b2", (10.3, 163), (10.3, 164.4), (9.4, 165), (8, 165.2), (8, 170), (8.4, 170.2), (8.4, 172), (3, 173), of="plate")
    t.part("truss", steel, "metal", rings=[[172, 3.6, 3.6], [180, 2.6, 2.6]], panels=4, post=.22, web=.12, brace="x")
    t.steps(steel, (.6, 178, 186), (.25, 186, 189))


def kyoto():
    t = Tower("Kyoto Tower", (34.987552, 135.759330), 131, also=("京都タワー",))
    white, red = "#dedbd3", "#bb4a33"
    t.turned("#c9c7c0", (9, 30.6), (12.4, 38), (14, 45.4), (13, 46.6), of="plate")
    t.turned(PANE, (11.9, 36.6), (13.9, 43.6), of="glass")
    t.shaft(white, (6.6, 44), (4.4, 58), (3.1, 80), (3, 95), of="plate")
    t.turned(red, (3, 94.4), (5.6, 97), (8.2, 98.6), of="plate")
    t.turned(PANE, (7.4, 98.6), (7.6, 103.6), of="glass")
    t.rod(white, [0, 98.6, 7.6], [0, 103.6, 7.8], .3, 24, deep=.3)
    t.turned(red, (9.4, 98.4), (9.6, 98.8), (9.6, 99.7), (8.2, 99.8), of="plate")
    t.turned(red, (8.6, 103.4), (8.6, 104.2), (5, 105.6), (3, 106), of="plate")
    t.turned("#c98a45", (2.8, 106), (2.6, 114.5), of="plate")
    t.turned(white, (1.9, 114.5), (1.7, 122), of="plate")
    t.steps(red, (.5, 122, 131))


def kobe():
    t = Tower("Kobe Port Tower", (34.682628, 135.186724), 108, also=("神戸ポートタワー",))
    red = "#b52b2b"
    half = lambda y: bent([(11.6, 0), (8.6, 22), (7.2, 45), (7, 55), (7.6, 70), (9.8, 90), (11, 100)], y)
    for s in (-1, 1):  # two sets of sixteen straight pipes
        t.rod(red, polar(12.2, 0, 0), polar(11, s * 101, 100), .5, 16, sort="rod")
    for y in range(7, 100, 7):
        r = 7.0 + 4.9 * abs((y - 52) / 50) ** 1.7
        t.turned(red, (r - .3, y - .25), (r, y - .25), (r, y + .25), (r - .3, y + .25), (r - .3, y - .25), of="metal", sweep=359.8)
    t.turned("#c9c8c3", (3.2, 0), (3.2, 84), of="metal")
    t.turned("#b9b7b0", (12, 0), (12, 6), (11, 6.6))
    t.storeys(6.4, 9.6, 78, 98, 5, "#d5d4ce", 24, share=.6)
    t.turned("#d5d4ce", (11.4, 98.6), (11.6, 99.2), (11.6, 102.6), (10, 103.4), of="plate")
    t.turned("#8f9192", (3, 103), (2.6, 105), of="metal")
    t.steps("#8f9192", (.2, 105, 108))


def tashkent():
    t = Tower("Tashkent TV Tower", (41.345682, 69.284863), 375, also=("Toshkent teleminorasi", "Tashkent Tower"))
    c, blue = "#cdc9bf", "#5f7f97"
    t.shaft("#8ba0ad", (6.4, 0), (5.6, 95), (4.6, 223), of="metal")
    for y in range(12, 200, 8):
        t.turned("#c1c7c8", (5.6, y), (6.5 - y / 130, y + .1), (6.5 - y / 130, y + .7), (5, y + .8), of="metal")
    for d in range(1):
        t.part("loft", c, "concrete", rings=[[0, 4.6, 4.6, *[round(v, 2) for v in polar(45, 0, 0)[::2]]], [40, 6.4, 6.4, *[round(v, 2) for v in polar(28, 0, 0)[::2]]], [93, 9.4, 9.4, *[round(v, 2) for v in polar(5.4, 0, 0)[::2]]]], times={"n": 3, "round": [0, 0]})
    t.turned(c, (8, 88), (11.2, 94), (11.6, 97.6))
    t.storeys(13, 13.6, 97.8, 110, 3, blue, 36, share=.5)
    t.turned(blue, (13.8, 110.4), (11, 113), (6, 115), of="plate")
    t.deck("#a9adad", 9, 142, .5, inner=4, of="metal")
    t.deck("#a9adad", 9, 172, .5, inner=4, of="metal")
    t.turned(c, (4.6, 199), (9.6, 203.6), of="plate")
    t.storeys(10.6, 11.4, 204, 218, 3, blue, 28, share=.4)
    t.turned("#b9bbb8", (10.6, 218.4), (9, 222), (3, 223.6), of="plate")
    t.steps("#c9c9c3", (2.2, 223, 241), (1.6, 241, 270), (1.2, 270, 300), (.8, 300, 340), (.4, 340, 375))
    for y in (241, 270, 300):
        t.deck("#a9adad", 4.4, y, .4, inner=1, rail=False, of="metal")


def baku():
    t = Tower("Baku TV Tower", (40.351560, 49.823373), 310, also=("Bakı Televiziya Qülləsi", "Azeri TV Tower"))
    c = "#b7b09f"
    t.turned("#a8a190", (16, 0), (15, 7), (11, 8))
    t.shaft(c, (9.6, 6), (6.8, 60), (5, 170))
    t.turned(c, (5, 167), (10, 173), (13.6, 175))
    t.storeys(13.6, 13.6, 175, 184, 2, "#b1aa9a", 36, share=.6)
    t.turned("#b1aa9a", (14, 184.4), (10, 186), (9.4, 192), (5, 194))
    t.shaft(c, (3.4, 193), (2.6, 210))
    for y in (199, 206):
        t.deck("#a8a190", 5.4, y, .5, inner=2)
    t.mast(210, 310, 1.7, .4, 9, RED, WHITE)


def bratislava():
    t = Tower("Kamzík TV Tower", (48.182525, 17.094856), 196, turn=45, also=("Televízna veža Kamzík", "Kamzík", "Televízny vysielač Kamzík"))
    steel, dark = "#c2c6c7", "#5e6b74"
    half = [(9, 0), (12.6, 28), (11.4, 46), (7, 82), (3.4, 112), (2, 132)]
    ys = [0, 14, 28, 40, 54, 70, 88, 106, 124]
    for a, b in zip(ys, ys[1:]):
        w0, w1 = bent(half, a), bent(half, b)
        t.rod(steel, [w0, a, w0], [w1, b, w1], 1.0, 4, deep=1.0)
    t.part("block", "#a3a7a6", "metal", size=[5.6, 124, 5.6], at=[0, 0, 0])
    for y in (6, 12, 18, 24, 30, 36, 42, 50, 57, 63, 69, 75, 81, 87, 93, 99):
        w = 2 * bent(half, y) - 1.4
        t.part("block", "#a9b0b2", "metal", size=[round(w, 2), .8, round(w, 2)], at=[0, y, 0])
        if y < 50 or 60 < y < 74:
            t.part("block", dark, "glass", size=[round(w - 1.4, 2), 4.6, round(w - 1.4, 2)], at=[0, y + .6, 0])
    t.steps("#c9cbc9", (1.6, 122, 150), (1.2, 150, 170))
    t.mast(170, 196, .9, .6, 5, RED, WHITE)


def beijing():
    t = Tower("Central Radio and TV Tower", (39.918130, 116.300200), 405, also=("中央电视塔", "中央广播电视塔", "CCTV Tower"))
    c = "#b1a48f"
    t.turned("#a89c88", (30, 0), (30, 12), (28, 13))
    t.shaft(c, (14, 10), (10.6, 60), (8.6, 140), (7.2, 200))
    t.turned(c, (7.2, 198), (12, 208), (19, 214))
    t.turned("#b49a6b", (19, 214), (25, 219), of="plate")
    t.storeys(25, 25.4, 219, 230, 3, "#b49a6b", 48, share=.5)
    t.deck("#a99170", 25.6, 238, .8, inner=10)
    t.turned("#a99170", (21, 230.4), (21, 237))
    t.turned("#a99170", (14, 238), (12.6, 246), (9, 250), (6, 257), (4, 259))
    t.shaft(c, (3.8, 257), (3, 300))
    t.mast(300, 405, 2.2, .5, 9, RED, WHITE)


def tianjin():
    t = Tower("Tianjin Radio and Television Tower", (39.091907, 117.175345), 415.2, also=("天津广播电视塔", "Tianta", "天塔"))
    c = "#a89c8b"
    t.turned("#b9b2a6", (25, 0), (25, 9), (23, 10))
    t.turned("#5d7f9c", (25.1, 3), (25.1, 7), of="glass")
    t.shaft(c, (17, 8), (12, 50), (9, 130), (7, 244))
    t.turned(c, (7, 240), (13, 248), (19, 252))
    t.storeys(19, 22, 252, 262, 3, "#9d9486", 44, share=.55)
    t.turned("#9d9486", (22.2, 262.4), (18, 266), (11, 271), (10, 276), (5, 279))
    t.shaft(c, (3.8, 278), (3, 315))
    t.mast(315, 415.2, 2, .5, 9, RED, WHITE)


def johannesburg():
    t = Tower("Hillbrow Tower", (-26.186991, 28.049276), 269, also=("Telkom Joburg Tower", "Telkom Tower"))
    c = "#9b9489"
    t.shaft(c, (7.2, 0), (6.6, 60), (6.4, 178))
    t.turned(c, (6.4, 176), (9.6, 181))
    t.storeys(9.8, 9.8, 181, 196, 4, "#8f8a82", 24, share=.4)
    t.turned("#8f8a82", (9.8, 196), (11, 204), (13.6, 207))
    t.storeys(14.4, 14.4, 207, 217, 3, "#87837c", 30, share=.5)
    t.deck("#8f8a82", 14.8, 220, .6, inner=8)
    t.dishes(220, 14, 14, 3)
    t.turned("#8f8a82", (11, 217), (11, 226), (6, 227.4), (5.6, 233), (2.2, 234))
    t.part("truss", "#a8a9a6", "metal", rings=[[233, 3.4, 3.4], [258, 2, 2]], panels=8, post=.28, web=.14, brace="x")
    t.steps("#b5b6b3", (.4, 257, 269))


def canberra():
    t = Tower("Telstra Tower", (-35.275535, 149.097773), 195.2, also=("Black Mountain Tower",))
    c = "#c7c4ba"
    t.turned("#aeaba1", (22, 0), (22, 6), (21, 7))
    t.shaft(c, (6.4, 5), (6, 32), (6, 52))
    t.turned(c, (6, 44), (10, 49), (17, 53.4), (17.2, 54))
    for y, r in ((54.8, 17.4), (62, 17), (69.6, 13.4)):
        t.deck("#a6a49b", r, y, .8, inner=6)
    t.dishes(55.4, 16.8, 16, 3.4)
    t.dishes(62.6, 16.4, 14, 3.2)
    t.turned("#8f8d85", (9.4, 54), (9.4, 70))
    t.storeys(11.6, 11.6, 70, 80, 3, "#cfccc3", 32, share=.45)
    t.deck("#a6a49b", 12.4, 81, .6, inner=5)
    t.turned(c, (6.4, 80), (6, 86), (3.4, 88), (2.4, 132))
    for y in (98, 110, 122):
        t.deck("#a6a49b", 4, y, .4, inner=2, rail=False)
    t.turned("#a9aaa6", (1.8, 132), (1.2, 160), of="metal")
    t.steps("#b9bab6", (.7, 160, 182), (.3, 182, 195.2))


ALL = [seattle, toronto, berlin, auckland, sydney, vienna, munich, stuttgart, moscow, shanghai, guangzhou, tokyo, skytree, macau, kuala_lumpur, seoul, rotterdam, dallas, niagara, calgary, san_antonio, las_vegas,
       tehran, prague, hamburg, dusseldorf, cologne, frankfurt, dortmund, mannheim, dresden, nuremberg, tampere, tallinn, vilnius, riga, barcelona, madrid, london, kyoto, kobe, tashkent, baku, bratislava, beijing,
       tianjin, johannesburg, canberra]


def main():
    q = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    q.add_argument("--only", default="")
    q.add_argument("-o", type=Path, default=OUT)
    a = q.parse_args()
    for f in ALL:
        if not a.only or f.__name__ in a.only.split(","):
            f()
    for t in T:
        t["parts"] = json.loads(json.dumps(list(t["parts"])), parse_float=lambda v: round(float(v), 2))
    a.o.write_text("[" + ",\n".join(json.dumps(t, ensure_ascii=False, separators=(",", ":")) for t in T) + "]\n", encoding="utf-8")
    print(len(T), "towers,", a.o.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
