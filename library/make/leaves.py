"""Leaves, needles and the twigs they sit on, as plain meshes: no Blender in here, so it can be read and tested without.

A *unit* is what one bit of foliage is made of: a leaf, a compound leaf, a piece of needled twig, a rosette. It lies along x
from its foot at the origin, z up, one unit long. A *spray* is a twig with units on it, foot at the origin and growing along
y, about one long. Trees are made of sprays, and up close a spray is drawn as its units, so both have to be the same thing.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from scipy.spatial import Delaunay

TWIG, LEAF, FLOWER = .35, .70, 1.0

# Half outlines, foot to tip, as (along, across) in leaf lengths; the other half is the mirror. `~` ones are rounded off.
OUTLINES = {
    "~lobed": [(0, .012), (.10, .04), (.17, .115), (.235, .125), (.275, .085), (.345, .115), (.41, .205), (.475, .205), (.515, .135), (.585, .165), (.645, .245), (.71, .235), (.745, .165), (.81, .175), (.875, .165), (.94, .115), (.985, .055), (1, 0)],
    "pointed": [(0, .01), (.13, .035), (.19, .06), (.17, .17), (.215, .155), (.25, .19), (.285, .11), (.32, .065), (.40, .075), (.415, .20), (.40, .32), (.455, .27), (.505, .33), (.525, .19), (.565, .085), (.64, .09), (.685, .20), (.70, .27), (.74, .19), (.79, .20), (.785, .10), (.82, .06), (.88, .085), (.935, .06), (1, 0)],
    "maple": [(0, .01), (-.03, .10), (-.10, .22), (-.02, .26), (.04, .40), (.09, .315), (.17, .27), (.26, .40), (.33, .44), (.40, .60), (.46, .49), (.55, .50), (.51, .36), (.45, .20), (.55, .19), (.66, .29), (.70, .19), (.80, .20), (.82, .11), (.92, .07), (1, 0)],
    "tulip": [(0, .01), (-.02, .16), (.03, .33), (.16, .42), (.30, .47), (.34, .40), (.42, .24), (.56, .28), (.74, .38), (.86, .33), (.80, .16), (.78, 0)],
    "~heart": [(0, .01), (-.075, .10), (-.08, .22), (0, .35), (.15, .44), (.34, .44), (.54, .345), (.73, .20), (.87, .075), (.95, .025), (1, 0)],
    "~peepul": [(0, .01), (-.05, .10), (-.05, .22), (.03, .34), (.17, .41), (.33, .38), (.48, .25), (.60, .11), (.72, .04), (.86, .016), (1, 0)],
    "~delta": [(0, .01), (-.01, .16), (.03, .33), (.12, .42), (.27, .40), (.46, .27), (.66, .135), (.84, .045), (1, 0)],
    "~birch": [(0, .01), (.03, .12), (.12, .27), (.25, .33), (.42, .285), (.62, .17), (.82, .065), (1, 0)],
    "~round": [(0, .01), (.02, .17), (.12, .36), (.30, .47), (.50, .47), (.70, .37), (.87, .19), (1, 0)],
    "~oval": [(0, .01), (.08, .12), (.24, .235), (.44, .27), (.64, .23), (.83, .125), (1, 0)],
    "~petal": [(0, .03), (.2, .07), (.45, .18), (.68, .29), (.85, .29), (.95, .20), (1, .07), (.985, 0)],
    "~obovate": [(0, .01), (.12, .07), (.32, .17), (.55, .255), (.73, .265), (.88, .18), (1, 0)],
    "fan": [(0, .004), (.25, .122), (.52, .255), (.60, .27), (.72, .165), (.86, .055), (1, 0)],
    "star": [(0, .004), (.20, .100), (.38, .188), (.47, .195), (.64, .135), (.84, .055), (1, 0)],  # one finger of a fan cut to its middle
    "~lance": [(0, .008), (.12, .05), (.32, .085), (.52, .085), (.74, .055), (.90, .022), (1, 0)],
    "~paddle": [(0, .012), (.05, .30), (.16, .44), (.40, .48), (.66, .46), (.84, .36), (.95, .17), (1, 0)],
    "~taro": [(.24, .012), (.10, .10), (0, .22), (.02, .33), (.16, .42), (.34, .42), (.56, .32), (.76, .18), (.92, .06), (1, 0)],
    "~needle": [(0, .01), (.2, .018), (.6, .018), (.92, .012), (1, 0)],
    "~robur": [(0, .012), (.012, .035), (.045, .036), (.12, .055), (.185, .122), (.235, .150), (.275, .135), (.29, .090), (.335, .100), (.41, .195), (.47, .232), (.515, .205), (.525, .140), (.575, .150), (.655, .262), (.72, .292), (.765, .255), (.77, .170), (.815, .170), (.87, .195), (.915, .165), (.93, .115), (.965, .10), (.992, .05), (1, 0)],
    "red oak": [(0, .01), (.02, .03), (.06, .06), (.1, .088), (.13, .10), (.185, .145), (.235, .23), (.275, .305), (.285, .205), (.32, .115), (.385, .23), (.435, .355), (.46, .315), (.52, .33), (.58, .355), (.645, .405), (.62, .27), (.60, .16), (.62, .115), (.69, .155), (.75, .185), (.835, .225), (.815, .135), (.825, .085), (.89, .075), (.925, .078), (.94, .045), (1, 0)],
    "~aspen": [(0, .01), (-.015, .1), (.01, .22), (.08, .345), (.2, .43), (.36, .46), (.52, .43), (.68, .335), (.81, .205), (.895, .095), (.94, .04), (1, 0)],
    "~trident": [(0, .02), (.15, .04), (.4, .075), (.62, .125), (.8, .19), (.93, .235), (.985, .20), (.90, .12), (.885, .085), (.97, .075), (1, 0)],
    "~cottonwood": [(0, .01), (-.02, .12), (-.015, .27), (.04, .4), (.13, .475), (.24, .485), (.38, .45), (.54, .362), (.69, .24), (.8, .13), (.885, .054), (.94, .02), (1, 0)],
    "~narrowleaf": [(0, .01), (.05, .045), (.14, .095), (.28, .14), (.42, .147), (.58, .122), (.74, .075), (.88, .028), (1, 0)],
    "~rhomb": [(0, .01), (.015, .12), (.07, .28), (.16, .39), (.26, .43), (.38, .40), (.54, .28), (.68, .17), (.8, .085), (.89, .035), (1, 0)],
    "~beech": [(0, .01), (.03, .07), (.11, .19), (.26, .3), (.45, .345), (.63, .325), (.79, .235), (.9, .115), (.965, .035), (1, 0)],
    "~hornbeam": [(0, .01), (.015, .09), (.07, .185), (.2, .265), (.38, .29), (.56, .27), (.72, .205), (.85, .11), (.94, .035), (1, 0)],
    "~lime": [(0, .01), (-.045, .08), (-.05, .19), (.01, .32), (.13, .415), (.3, .465), (.48, .45), (.64, .37), (.78, .245), (.87, .125), (.93, .045), (1, 0)],
    "~ash": [(0, .008), (.07, .045), (.2, .12), (.36, .17), (.5, .17), (.66, .13), (.8, .07), (.91, .023), (1, 0)],
    "~alder": [(0, .01), (.045, .085), (.14, .21), (.3, .33), (.49, .385), (.66, .41), (.8, .38), (.91, .285), (.975, .15), (.975, .05), (.955, 0)],
    "~willow": [(0, .008), (.08, .035), (.24, .08), (.44, .105), (.62, .092), (.79, .052), (.92, .016), (1, 0)],
    "~zelkova": [(0, .01), (.02, .075), (.1, .155), (.26, .2), (.43, .2), (.6, .16), (.75, .09), (.87, .03), (1, 0)],
    "~elm": [(0, .01), (.02, .1), (.1, .21), (.26, .295), (.45, .325), (.62, .3), (.75, .21), (.83, .115), (.9, .035), (1, 0)],
    "~locust": [(0, .02), (.04, .1), (.14, .165), (.34, .19), (.6, .185), (.8, .15), (.93, .085), (1, 0)],
    "tulip tree": [(0, .01), (-.005, .1), (.025, .22), (.09, .33), (.2, .415), (.34, .47), (.42, .505), (.505, .55), (.515, .45), (.505, .35), (.51, .285), (.545, .25), (.61, .25), (.7, .28), (.81, .315), (.9, .335), (.985, .37), (.965, .27), (.925, .17), (.9, .08), (.885, 0)],
    "~ginkgo": [(0, .012), (.06, .035), (.13, .105), (.205, .235), (.275, .41), (.335, .565), (.385, .69), (.45, .735), (.52, .71), (.58, .695), (.66, .64), (.73, .605), (.81, .495), (.88, .4), (.94, .245), (.985, .155), (1, .07), (.985, .03), (.91, .012), (.8, 0)],
    "~cherry": [(0, .01), (.015, .075), (.07, .165), (.17, .235), (.3, .27), (.45, .275), (.6, .24), (.72, .18), (.81, .115), (.875, .06), (.935, .025), (1, 0)],
    "~leaflet": [(0, .01), (.03, .095), (.1, .18), (.22, .25), (.38, .29), (.55, .3), (.72, .275), (.86, .21), (.95, .12), (.99, .045), (1, 0)],
    "~live oak": [(0, .01), (.06, .03), (.18, .085), (.34, .15), (.52, .2), (.68, .212), (.82, .182), (.92, .12), (.975, .055), (1, 0)],
    "~magnolia": [(0, .01), (.06, .05), (.18, .125), (.34, .195), (.52, .24), (.68, .245), (.81, .205), (.9, .14), (.96, .07), (1, 0)],
    "~camphor": [(0, .01), (.05, .065), (.14, .155), (.27, .22), (.41, .24), (.56, .215), (.69, .16), (.8, .095), (.88, .045), (.94, .018), (1, 0)],
    "~bodhi": [(0, .01), (-.045, .09), (-.045, .19), (.02, .29), (.13, .355), (.27, .37), (.41, .345), (.54, .285), (.65, .2), (.735, .115), (.8, .055), (.87, .025), (.94, .012), (1, 0)],
    "~mango": [(0, .01), (.05, .045), (.15, .085), (.3, .112), (.48, .12), (.65, .112), (.8, .085), (.91, .045), (.97, .015), (1, 0)],
    "~sword pinna": [(0, .03), (.02, .085), (.06, .075), (.2, .07), (.5, .062), (.8, .042), (.94, .018), (1, 0)],
    "~finger pinna": [(0, .085), (.05, .082), (.3, .085), (.6, .08), (.82, .062), (.94, .032), (1, 0)],
    "~conker": [(0, .012), (.12, .035), (.28, .085), (.45, .145), (.60, .195), (.72, .215), (.82, .185), (.90, .105), (.95, .04), (1, 0)],
    "~finger": [(0, .01), (.1, .045), (.25, .11), (.42, .165), (.58, .187), (.72, .17), (.83, .115), (.91, .045), (1, 0)],
    "~neem": [(0, .01), (.035, .065), (.11, .115), (.24, .143), (.42, .135), (.6, .1), (.78, .055), (.92, .018), (1, 0)],
    "~ovate": [(0, .012), (.03, .095), (.11, .19), (.25, .255), (.41, .252), (.58, .2), (.75, .115), (.88, .042), (1, 0)],
    "~catappa": [(0, .015), (.03, .045), (.12, .075), (.26, .135), (.42, .21), (.57, .268), (.7, .29), (.82, .268), (.91, .2), (.965, .115), (1, 0)],
    "~teak": [(0, .015), (.07, .03), (.14, .1), (.24, .205), (.36, .295), (.5, .345), (.63, .34), (.76, .275), (.87, .165), (.95, .06), (1, 0)],
    "~sal": [(0, .02), (.02, .13), (.09, .215), (.22, .262), (.4, .268), (.57, .235), (.73, .165), (.86, .075), (.94, .026), (1, 0)],
    "~gum": [(0, .01), (.04, .035), (.12, .066), (.24, .084), (.38, .085), (.54, .07), (.7, .046), (.84, .022), (.94, .008), (1, 0)],
    "~snow gum": [(0, .012), (.03, .055), (.1, .1), (.22, .128), (.36, .13), (.52, .112), (.68, .078), (.83, .04), (.94, .013), (1, 0)],
    "encina": [(0, .01), (.02, .12), (.08, .21), (.17, .27), (.225, .315), (.25, .29), (.36, .315), (.42, .35), (.445, .315), (.55, .31), (.61, .335), (.63, .29), (.73, .245), (.785, .255), (.80, .205), (.88, .13), (.925, .12), (.935, .07), (1, 0)],
    "~blue oak": [(0, .012), (.05, .05), (.14, .12), (.24, .17), (.33, .185), (.40, .18), (.50, .215), (.58, .235), (.65, .215), (.73, .225), (.80, .22), (.86, .17), (.92, .145), (.97, .08), (1, 0)],
    "~white oak": [(0, .01), (.10, .03), (.2, .065), (.27, .14), (.31, .15), (.335, .11), (.36, .065), (.42, .13), (.5, .25), (.55, .265), (.575, .19), (.565, .085), (.62, .11), (.7, .23), (.77, .26), (.795, .18), (.775, .085), (.83, .10), (.9, .155), (.945, .13), (.935, .065), (.975, .055), (1, 0)],
    "~nire": [(0, .01), (.03, .11), (.10, .23), (.20, .30), (.28, .29), (.36, .34), (.48, .37), (.56, .345), (.64, .35), (.76, .30), (.84, .235), (.91, .20), (.97, .10), (1, 0)],
    "~sycomore": [(0, .01), (-.04, .08), (-.045, .19), (.02, .30), (.14, .375), (.32, .40), (.50, .395), (.68, .35), (.82, .265), (.92, .16), (.975, .07), (1, 0)],
    "~konara": [(0, .012), (.06, .04), (.16, .10), (.30, .175), (.46, .235), (.60, .255), (.72, .235), (.83, .165), (.92, .075), (1, 0)],
    "~fan": [(0, .01), (.10, .03), (.28, .13), (.44, .36), (.52, .56), (.66, .60), (.80, .50), (.90, .33), (.95, .16), (.955, .06), (.80, 0)],
}

# Leaves whose ribs all start at the stalk, as a hand's fingers do. lobes: each one's angle from the middle (one half; the other is its mirror) and
# its length. cut: how far from the stalk the notches between them are, the last being where the leaf ends beside its stalk. edge: from a notch to
# the tip, (share of the way, half width as a share of what it is at the notch); one that goes back on itself is a tooth.
HANDS = {
    "cecropia": dict(lobes=[(0, 1), (40, .98), (80, .9), (120, .78), (158, .62)], cut=[.54, .52, .48, .42, .34], edge=[(0, 1), (.18, 1.14), (.42, 1.27), (.64, 1.2), (.82, .9), (.94, .48), (1, 0)]),
    "maple": dict(lobes=[(0, 1), (45, .93), (86, .7), (128, .4)], cut=[.54, .52, .4, .1], edge=[(0, 1), (.2, .93), (.38, 1.1), (.43, .7), (.6, .62), (.66, .36), (.84, .15), (1, 0)]),
    "red maple": dict(lobes=[(0, 1), (42, .74), (84, .34)], cut=[.47, .38, .16], edge=[(0, 1), (.07, 1.05), (.11, .86), (.20, 1.0), (.245, .70), (.34, .84), (.39, .52), (.50, .63), (.54, .34), (.65, .42), (.70, .18), (.81, .23), (.85, .07), (1, 0)]),
    "silver maple": dict(lobes=[(0, 1), (46, .88), (96, .52)], cut=[.36, .30, .10], edge=[(0, 1), (.12, .92), (.26, 1.15), (.36, 1.55), (.38, 1.12), (.50, 1.05), (.58, 1.25), (.60, .75), (.72, .62), (.78, .66), (.80, .34), (.90, .18), (1, 0)]),
    "plane": dict(lobes=[(0, 1), (47, .93), (94, .66)], cut=[.58, .52, .18], edge=[(0, 1), (.18, .96), (.34, 1.04), (.4, .68), (.6, .62), (.66, .34), (1, 0)]),
    "fingers": dict(lobes=[(0, 1), (32, .96), (68, .8), (108, .52)], cut=[.33, .31, .25, .08], edge=[(0, 1), (.12, 1.18), (.25, 1.36), (.28, 1.22), (.41, 1.22), (.44, 1.05), (.56, .9), (.59, .74), (.71, .52), (.74, .38), (.86, .18), (1, 0)]),
    "star": dict(lobes=[(0, 1), (52, .93), (103, .64)], cut=[.42, .40, .17], edge=[(0, 1), (.14, 1.07), (.34, .99), (.56, .74), (.78, .38), (.92, .12), (1, 0)]),
    "white poplar": dict(lobes=[(0, 1), (45, .71), (88, .44)], cut=[.61, .5, .22], edge=[(0, 1), (.15, 1.08), (.24, .95), (.42, 1.0), (.52, .80), (.66, .72), (.72, .54), (.84, .36), (.92, .16), (1, 0)]),
}


@dataclass
class Mesh:
    v: np.ndarray = field(default_factory=lambda: np.zeros((0, 3), np.float32))
    f: np.ndarray = field(default_factory=lambda: np.zeros((0, 3), np.int32))
    uv: np.ndarray = field(default_factory=lambda: np.zeros((0, 2), np.float32))  # along the leaf, and across it from its midrib (-1 to 1)
    tint: np.ndarray = field(default_factory=lambda: np.zeros((0, 3), np.float32))  # colour, linear
    what: np.ndarray = field(default_factory=lambda: np.zeros(0, np.float32))

    def moved(self, m: np.ndarray, at: np.ndarray, light: float = 1) -> "Mesh":
        return Mesh((self.v @ m.T + at).astype(np.float32), self.f, self.uv, np.where(self.what[:, None] > .5, self.tint * light, self.tint).astype(np.float32), self.what)


def join(parts: list[Mesh]) -> Mesh:
    parts = [p for p in parts if len(p.v)]
    if not parts:
        return Mesh()
    at = np.cumsum([0] + [len(p.v) for p in parts[:-1]])
    return Mesh(np.vstack([p.v for p in parts]), np.vstack([p.f + a for p, a in zip(parts, at)]), np.vstack([p.uv for p in parts]), np.vstack([p.tint for p in parts]), np.concatenate([p.what for p in parts]))


def unit(v) -> np.ndarray:
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-9)


def frame(ahead, up) -> np.ndarray:
    """Columns x (ahead), y (left), z (as near `up` as may be)."""
    x = unit(ahead)
    y = np.cross(up, x)
    y = unit(y) if np.linalg.norm(y) > 1e-4 else unit(np.cross([0.3, 0.9, 0.1], x))
    return np.column_stack([x, y, np.cross(x, y)])


def linear(hexed: str) -> np.ndarray:
    c = np.array([int(hexed[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


# ------------------------------------------------------------------------------------------------------------ one leaf

def _smooth(p: np.ndarray, n: int) -> np.ndarray:
    """Catmull-Rom through the points."""
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(q) - 2):
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        a, b, c, d = q[i - 1:i + 3]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return np.vstack([*out, p[-1:]])


def blade(shape: str, colour, wide: float = 1, teeth: int = 0, bite: float = .012, fold: float = .25, curl: float = .25, wave: float = .02, sickle: float = 0, stalk: float = 0, fine: int = 3, uneven: float = .09,
          stem=None, lop: float = 0, cup: float = 0, rng=None) -> Mesh:
    """One leaf blade. lop: how much farther down one half's foot starts than the other's, as on an elm. teeth: how many along each edge, and how deep they bite. fold: the angle its halves lift, cup: how far its edges roll down again, curl: how far its tip hangs,
    sickle: how far it bends sideways, stalk: the share of its length that is petiole."""
    rng = rng or np.random.default_rng(1)
    half = np.array(OUTLINES[shape], float) * [1, wide]
    half = _smooth(half, fine) if shape[0] == "~" else np.vstack([np.linspace(a, b, 2, endpoint=False) for a, b in zip(half[:-1], half[1:])] + [half[-1:]])
    if teeth:
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(half, axis=0).T))])
        t = np.linspace(0, 1, teeth * 3 + 1)
        half = np.column_stack([np.interp(t * run[-1], run, half[:, k]) for k in (0, 1)])
        d = np.gradient(half, axis=0)
        n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        saw = np.where(np.arange(len(half)) % 3 == 1, 1.0, np.where(np.arange(len(half)) % 3 == 2, .25, -.4)) * bite * np.sin(np.pi * np.clip(t, .02, .98)) ** .3
        half = half + n * saw[:, None]
        half[:, 1] = np.maximum(half[:, 1], .002)
        half[-1, 1] = 0
    # no leaf's halves are quite alike, nor any two leaves
    w = rng.normal(0, 1, (2, 3))
    own = lambda k: 1 + uneven * (w[k, 0] * .6 + w[k, 1] * np.sin(half[:, 0] * 7 + w[k, 2] * 3)) * np.sin(np.pi * np.clip(half[:, 0], 0, 1)) ** .5
    ring = np.vstack([half * np.column_stack([np.ones(len(half)), own(0)]), (half * np.column_stack([np.ones(len(half)), own(1)]))[-2:0:-1] * [1, -1]])
    inner = [(x, y) for x in np.linspace(half[:, 0].min(), half[:, 0].max(), 11)[1:-1] for y in np.linspace(-.5, .5, 11)]
    from matplotlib.path import Path
    path = Path(ring)
    inner = [p for p in inner if path.contains_point(p, radius=-.015) or path.contains_point(p, radius=.015) and path.contains_point(p)]
    P = np.vstack([ring, *([np.array(inner)] if inner else [])])
    T = Delaunay(P).simplices
    T = T[path.contains_points(P[T].mean(1))]
    a, b, c = (P[T[:, k]] for k in range(3))
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    T = np.where(turn[:, None] < 0, T[:, ::-1], T)
    x, y = P[:, 0], P[:, 1]
    top = max(half[:, 1].max(), 1e-3)
    uv = np.column_stack([x, y / top])
    z = np.abs(y) * math.tan(fold) - curl * np.clip(x, 0, 1) ** 2 * .6 + wave * np.sin(x * 17 + np.sign(y) * 1.3) * np.abs(y) / top - cup * (np.abs(y) / top) ** 2.4 * top
    x = x + lop * np.sign(y) * np.minimum(1, np.abs(y) / top * 3) * np.clip(1 - x / .55, 0, 1)
    y = y + sickle * (x - x**2) * 1.6
    s = 1 - stalk
    v = np.column_stack([stalk + x * s, y * s, z * s])
    blade_ = Mesh(v.astype(np.float32), T.astype(np.int32), uv.astype(np.float32), np.tile(np.asarray(colour, np.float32), (len(v), 1)), np.full(len(v), LEAF, np.float32))
    if stalk:
        return join([blade_, _petiole(stalk, stem if stem is not None else np.asarray(colour) * .9, rng)])
    return blade_


def _petiole(long: float, colour, rng) -> Mesh:
    """A leaf's stalk: never quite straight."""
    t, y, z = np.linspace(0, 1, 7), rng.normal(0, .10) * long, rng.uniform(.04, .16) * long + rng.uniform(0, .5) * max(0, long - .25)  # a long one bows over under its leaf
    return rod(np.column_stack([t * long, y * np.sin(np.pi * t), z * np.sin(np.pi * t)]), [.0065, .005, .0042, .004, .0042, .0045, .005], colour, 4)


def _tiles(ring: np.ndarray, inner: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A flat outline and points inside it as triangles, all the same way up."""
    from matplotlib.path import Path
    path = Path(ring)
    P = np.vstack([ring, inner[path.contains_points(inner, radius=-.01) & path.contains_points(inner, radius=.01)]]) if len(inner) else ring
    T = Delaunay(P).simplices
    T = T[path.contains_points(P[T].mean(1))]
    a, b, c = (P[T[:, k]] for k in range(3))
    turn = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    return P, np.where(turn[:, None] < 0, T[:, ::-1], T)


def hand(shape: str, colour, wide: float = 1, fold: float = .25, curl: float = .25, stalk: float = 0, uneven: float = .09, stem=None, rng=None) -> Mesh:
    """A leaf of `HANDS`. Every lobe is a piece of its own, from the stalk out to the notches beside it, folded along its own rib."""
    rng = rng or np.random.default_rng(1)
    k, parts = HANDS[shape], []
    half = [(math.radians(a), L) for a, L in k["lobes"]]
    lobes = [(-a, L) for a, L in half[:0:-1]] + half
    cuts = k["cut"][::-1] + k["cut"]  # one more than there are lobes
    lengths = [L * (1 + uneven * rng.normal(0, .8)) for _, L in lobes]
    between = [(p[0] + q[0]) / 2 for p, q in zip(lobes[:-1], lobes[1:])]
    end = half[-1][0] + (half[-1][0] - (half[-2][0] + half[-1][0]) / 2)
    between = [-end, *between, end]
    cuts = [c * (1 + uneven * rng.normal(0, .5)) for c in cuts]
    for i, (a, _) in enumerate(lobes):
        L, sides = lengths[i], []
        for s, d, c in ((-1, a - between[i], cuts[i]), (1, between[i + 1] - a, cuts[i + 1])):
            u, v = c * math.cos(d), c * math.sin(d)
            sides.append([(u + t * (L - u), s * w * v * (1 + rng.normal(0, .04) * (0 < t < 1))) for t, w in k["edge"]])
        ring = np.array([(0, 0), *sides[0], *sides[1][-2::-1]])
        inner = np.array([(x * L, y * L) for x in (.12, .25, .38, .5, .62, .74, .86, .95) for y in (-.12, -.05, 0, .05, .12)])
        P, T = _tiles(ring, inner)
        x, y = P.T
        far, wave = np.hypot(x, y), rng.normal(0, .05)
        z = (np.sqrt(y**2 + (.09 * L) ** 2) - .09 * L) * math.tan(fold) - curl * far**2 * .55 + wave * x * np.maximum(0, x / L - .4)
        co, si = math.cos(a), math.sin(a)
        v = np.column_stack([stalk + (x * co - y * si) * (1 - stalk), (x * si + y * co) * wide * (1 - stalk), z * (1 - stalk)])
        parts.append(Mesh(v.astype(np.float32), T.astype(np.int32), np.column_stack([x / L, y / (.30 * L)]).astype(np.float32), np.tile(np.asarray(colour, np.float32), (len(v), 1)), np.full(len(v), LEAF, np.float32)))
    if stalk:
        parts.append(_petiole(stalk, stem if stem is not None else np.asarray(colour) * .9, rng))
    return join(parts)


def rod(path, radius, colour, sides: int = 5) -> Mesh:
    """A thin round thing along a path."""
    p, r = np.asarray(path, float), np.asarray(radius, float) * np.ones(len(path))
    d = np.gradient(p, axis=0)
    ring, uv = [], []
    side = unit(np.cross(d[0], [.31, .2, .93]))
    for i in range(len(p)):
        t = unit(d[i])
        side = unit(side - t * (side @ t))
        o = np.cross(t, side)
        a = np.arange(sides) * 2 * np.pi / sides
        ring.append(p[i] + r[i] * (np.cos(a)[:, None] * side + np.sin(a)[:, None] * o))
        uv.append(np.column_stack([np.full(sides, i / max(1, len(p) - 1)), np.zeros(sides)]))
    f = []
    for i in range(len(p) - 1):
        for k in range(sides):
            a, b, c, e = i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides
            f += [(a, b, c), (b, e, c)]
    v = np.vstack(ring).astype(np.float32)
    return Mesh(v, np.array(f, np.int32), np.vstack(uv).astype(np.float32), np.tile(np.asarray(colour, np.float32), (len(v), 1)), np.full(len(v), TWIG, np.float32))


# ------------------------------------------------------------------------------------------------------------ units

def compound(sp: dict, rng) -> Mesh:
    """A leaf of many leaflets: `pairs` along a stalk (ash, walnut, jacaranda), or fingers from its end (horse chestnut)."""
    c, k = sp["colour"], sp["compound"]
    n, size = k["pairs"], k["size"]
    make = lambda: blade(sp["shape"], c * rng.uniform(.85, 1.15), sp.get("wide", 1), sp.get("teeth", 0), sp.get("bite", .012), fold=rng.uniform(.05, .35), curl=rng.uniform(.1, .5) + sp.get("curl", 0), sickle=sp.get("sickle", 0) * rng.uniform(.5, 1.3), rng=rng, fine=2)
    parts, stem = [], np.asarray(sp.get("stem", c * .9))
    if k.get("fingers"):
        for i in range(k["fingers"]):
            a = (i / (k["fingers"] - 1) - .5) * 3.6
            L = size * (1 - .42 * abs(i / (k["fingers"] - 1) - .5) * 2)
            m, d = make(), np.array([math.cos(a), math.sin(a), -k.get("droop", .18) * rng.uniform(.5, 1.5)])
            m.v[:, 1] *= float(np.clip(1.15 * .55 * 3.6 / (k["fingers"] - 1) / max(np.ptp(m.v[:, 1]), 1e-6), .55, 1))
            foot = np.array([.42, 0, 0]) + d * size * k.get("stalks", .13)  # each on a little stalk of its own
            parts += [m.moved(frame(d, [rng.normal(0, .25), rng.normal(0, .25), 1]) * L, foot), rod([(.42, 0, 0), foot], .005, stem, 4)]
        parts.append(rod([(0, 0, 0), (.42, 0, 0)], .008, stem))
        return join(parts)
    arch, bend = k.get("arch", .34) * rng.uniform(.6, 1.4), rng.normal(0, .07)
    line = lambda t: np.array([t - arch * .35 * t**3, bend * math.sin(t * 2.6), .12 * math.sin(t * 2.6) - arch * t * t])
    first = k.get("from", .2)
    room = (1 - first) / n * (1 if k.get("opposite", True) else 1.15)  # from one leaflet to the next: none is broader than that, so there is sky between them
    for i in range(n):
        t = first + (1 - first) * (i / n) ** .95 * .97
        L = size * (math.sin(math.pi * (.2 + .68 * (i + .5) / n)) ** .5)
        for s in (-1, 1):
            a = s * (k.get("angle", 1.15) - .35 * t + rng.normal(0, .07))
            at = line(t + (0 if k.get("opposite", True) else s * .3 / n))
            if k.get("twice"):  # a fern of ferns: each leaflet a small comb, cut as one toothed blade so that it stays light
                m = _comb(c * rng.uniform(.85, 1.15), k["twice"], rng, min(k.get("pinna", .19), room * .42 / size))
            else:
                m = make()
                m.v[:, 1] *= float(np.clip(room * .80 / max(np.ptp(m.v[:, 1]) * L, 1e-6), .55, 1))
            parts.append(m.moved(frame([math.cos(a), math.sin(a), rng.normal(-.05, .1)], [rng.normal(0, .2), rng.normal(0, .2), 1]) * L, at))
    if k.get("end", True) and not k.get("twice"):
        parts.append(make().moved(frame([1, 0, -.3], [0, 0, 1]) * size, line(.97)))
    parts.append(rod([line(t) for t in np.linspace(0, .97, 7)], np.linspace(.006, .002, 7), stem))
    return join(parts)


def _comb(c, pairs: int, rng, long: float = .19) -> Mesh:
    v, f, uv = [], [], []
    for i in range(pairs):
        t = (i + .6) / pairs
        L = long * math.sin(math.pi * (.15 + .75 * t)) ** .5
        for s in (-1, 1):
            k, w = len(v), .31 / pairs  # a little narrower than the gaps, or it closes up from afar
            v += [(t - w * .7, 0, 0), (t + w * .7, 0, 0), (t + w + .045, s * L * .75, .01), (t + .055, s * L, .012), (t + .035 - w, s * L * .72, .01)]
            uv += [(t, 0)] * 5
            f += [(k, k + 1, k + 2), (k, k + 2, k + 4), (k + 4, k + 2, k + 3)] if s > 0 else [(k, k + 2, k + 1), (k, k + 4, k + 2), (k + 4, k + 3, k + 2)]
    k = len(v)
    v += [(0, -.006, 0), (1, -.003, 0), (1, .003, 0), (0, .006, 0)]
    uv += [(0, 0)] * 4
    f += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    return Mesh(np.array(v, np.float32), np.array(f, np.int32), np.array(uv, np.float32), np.tile(np.asarray(c, np.float32), (len(v), 1)), np.full(len(v), LEAF, np.float32))


def needles(sp: dict, rng) -> Mesh:
    """A piece of twig with its needles, one unit long. `needle`: long (share of the piece), wide, many, open (the angle they stand at), how they lie:
    round the twig, flat in two ranks, in bunches along it, or a tuft at its end."""
    k, c = sp["needle"], sp["colour"]
    n, L, w, lie = k["many"], k["long"], k["wide"], k.get("lie", "round")
    bare = k.get("bare", 0)
    bend = rng.uniform(-.06, .06)
    line = lambda t: np.array([t, bend * math.sin(t * 3), -k.get("sag", .05) * t * t])
    v, f, uv, tint = [], [], [], []
    end = k.get("end", .97)
    for i in range(n):
        if lie == "bunch":
            b = k["bunches"]
            q = (i * b // n + .5) / b
            t, a, op = bare + (end - bare) * q, rng.uniform(0, 6.283), rng.uniform(.35, 1.5)
        elif lie == "tuft":
            t = end - (1 - bare) * rng.random() ** 1.6 * .8
            a, op = i * 2.39996 + rng.normal(0, .2), k["open"] * rng.uniform(.35, 1.15) * (1 - .55 * max(0, (t - .8) / .2))
        else:
            t, a, op = bare + (end - bare) * (i / n), i * 2.39996 + rng.normal(0, .25), k["open"] * rng.uniform(.8, 1.2) * (1 - .4 * (i / n) ** 4)
        d = np.array([math.cos(op), math.sin(op) * math.cos(a), math.sin(op) * math.sin(a)])
        if lie == "flat":
            d = unit([math.cos(op), math.sin(op) * (1 if i % 2 else -1), rng.normal(.10, .12)])
        l = L * rng.uniform(k.get("short", .82), 1.12) * (1 - .35 * (t > .9)) * (k.get("taper", 0) * (1 - t) + 1 - k.get("taper", 0))
        o = line(t)
        s = unit(np.cross(d, [rng.normal(0, .3), rng.normal(0, .3), 1])) * w / 2
        m, e = o + d * l * .55, o + d * l + np.array([0, 0, -k.get("droop", .08) * l])
        z = len(v)
        v += [o - s * .7, o + s * .7, m + s, m - s, e]
        uv += [(0, -.2), (0, .2), (.5, .2), (.5, -.2), (1, 0)]
        f += [(z, z + 1, z + 2), (z, z + 2, z + 3), (z + 3, z + 2, z + 4)]
        young = 1 + k.get("young", .25) * (t > .72)
        tint += [c * rng.uniform(.72, 1.2) * young] * 5
    leaf = Mesh(np.array(v, np.float32), np.array(f, np.int32), np.array(uv, np.float32), np.array(tint, np.float32), np.full(len(v), LEAF, np.float32))
    return join([leaf, rod([line(t) for t in np.linspace(0, end, 6)], np.linspace(k.get("twig", .012), k.get("twig", .012) * .5, 6), sp["twig"])])


def scales(sp: dict, rng) -> Mesh:
    """Foliage pressed flat to its twigs, as cypress, cedar, juniper and sheoak have it: branching threads."""
    k, c = sp["scale"], sp["colour"]
    parts = []

    def thread(p, d, L, w, n):
        steps, q, line = 5, np.array(p, float), []
        for i in range(steps + 1):
            line.append(q.copy())
            d = unit(d + rng.normal(0, .06, 3) * [1, 1, .6])
            q = q + d * L / steps
        thick = np.linspace(w, w * k.get("blunt", .55), steps + 1)
        if k.get("rough"):  # scales that stand off the shoot like awls: its edge is a saw's, not a wire's
            m = max(6, int(L * 60))
            t = np.sort(np.concatenate([np.linspace(0, 1, m + 1), (np.arange(m) + .82) / m]))
            old, line_ = np.linspace(0, 1, steps + 1), np.array(line)
            thick = np.interp(t, old, thick) * (1 + k["rough"] * np.where(np.arange(len(t)) % 2, 1, -.45))
            r = rod([np.array([np.interp(q, old, line_[:, a]) for a in range(3)]) for q in t], thick, c * rng.uniform(.72, 1.25), 4)
        else:
            r = rod(line, thick, c * rng.uniform(.72, 1.25), 4)
        r.what[:] = LEAF
        parts.append(r)
        if n:
            m = k["side"][0] if n == len(k["side"]) else k["side"][1]
            for i in range(m):
                t = .08 + .86 * (i + rng.random() * .5) / m
                a = (1 if i % 2 else -1) * k.get("angle", .75) * rng.uniform(.8, 1.2)
                o = line[int(t * steps)] + (line[min(steps, int(t * steps) + 1)] - line[int(t * steps)]) * (t * steps % 1)
                if k.get("round"):  # threads stand all round the shoot, as a sequoia's; else in one plane
                    u = unit(np.array([-d[1], d[0], .001]))
                    s = d * math.cos(a) + math.sin(abs(a)) * (u * math.cos(i * 2.4) + np.cross(d, u) * math.sin(i * 2.4))
                else:
                    s = np.array([d[0] * math.cos(a) - d[1] * math.sin(a), d[0] * math.sin(a) + d[1] * math.cos(a), d[2] + rng.normal(0, k.get("deep", .2))])
                thread(o, unit(s), L * k.get("less", .5) * (1.15 - .6 * t) * rng.uniform(.75, 1.2), w * .82, n - 1)

    thread([0, 0, 0], np.array([1, 0, 0]), .98, k["wide"], len(k["side"]))
    return join(parts)


def bell(k: dict, colour, throat, rng) -> Mesh:
    """A trumpet all of one skin: a narrow neck that swells and leans over, a mouth, and lobes joined at their feet that roll back and ruffle. Its neck is at 0, its mouth to x; `size` is 1."""
    n, m = k["petals"], k["petals"] * 6
    tube, mouth, flare, neck = k["tube"], k["mouth"], k.get("cup", .75), k.get("neck", .22)
    t = np.array([0, .12, .3, .5, .7, .86, 1.0, 1.14, 1.32, 1.52, 1.68])
    a = np.arange(m + 1) * 2 * math.pi / m
    wave, lean, rim = rng.uniform(0, 6.28, 3), rng.uniform(.10, .22), rng.normal(0, .08, n)
    V, uv, tint = [], [], []
    for q in t:
        lobe = np.abs(np.cos(a * n / 2)) ** .38  # 1 along the middle of a lobe, 0 between two
        r = mouth * np.interp(q, [0, .12, .3, .5, .7, .86, 1], [neck, neck * 1.25, .55 + (neck - .22) * .8, .82, .96, .95, 1.0])
        x = tube * (min(q, 1) - 1) * np.ones(m + 1)
        r = r * np.ones(m + 1) * (1 + .05 * np.cos(2 * a))  # a little flat, as these are
        if q > 1:
            out = (q - 1) / .68 * (.25 + .75 * lobe) * (1 + rim[(np.round(a * n / 6.2832).astype(int)) % n])
            r = r + out * k.get("wide", 1.6) * .30
            x = x + out * flare * .34 - .20 * out**2 + .05 * out * np.sin(a * n * 1.5 + wave[0]) + .035 * out * np.sin(a * n * 3 + wave[1])
        V.append(np.column_stack([x, r * np.cos(a), r * np.sin(a) - lean * np.clip(tube + x, 0, None) ** 2 / tube]))
        uv.append(np.column_stack([np.full(m + 1, min(q / 1.68, 1)), 2 * np.abs((a * n / 6.2832 + .5) % 1 - .5) * 2 - 1]))
        in_ = float(np.interp(q, [0, .6, 1, 1.25], [.92, .86, .74, 1.04]))
        tint.append(np.tile(colour * in_ * (throat * (1 - min(1, q / 1.2)) + min(1, q / 1.2)), (m + 1, 1)) * (.93 + .10 * lobe[:, None]))
    f = [tri for i in range(len(t) - 1) for j in range(m) for o in [i * (m + 1) + j] for tri in ((o, o + 1, o + m + 1), (o + 1, o + m + 2, o + m + 1))]
    v = np.vstack(V).astype(np.float32)
    return Mesh(v, np.array(f, np.int32), np.vstack(uv).astype(np.float32), np.vstack(tint).astype(np.float32), np.full(len(v), FLOWER, np.float32))


def petals(sp: dict, rng) -> Mesh:
    """A truss of flowers: `flower` has colour, petals, size (of the unit), many, and whether they hang. Or with `ball`, a fruit."""
    k = sp["flower"]
    c, parts = linear(k["colour"]), []
    throat = linear(k["throat"]) / c if "throat" in k else np.array([.86, .80, .78])
    if k.get("ball") and k["many"] > 1:  # a truss of berries, each on its stalk
        for i in range(k["many"]):
            t, a = 1.8 * (i + .5) / k["many"], i * 2.39996  # round, open only where the stalk comes in: its berries hide their stalks
            wide, r = k.get("girth", .2), (.72 if i % 3 == 2 else 1) * rng.uniform(.88, 1.08)
            round_ = wide * r * math.sqrt(max(1 - (1 - t) ** 2, 0))
            at = np.array([.52 + wide * .72 * r * (1 - t), round_ * math.cos(a), round_ * math.sin(a)]) + rng.normal(0, k["size"] * .4, 3)
            v, size = np.linspace(0, math.pi, 7), k["size"] * rng.uniform(.85, 1.1)
            out = unit(at - [.44, 0, 0])
            m = rod([at + out * size * (1 - math.cos(q)) for q in v], (size * np.sin(v).clip(.05)).tolist(), c * rng.uniform(.80, 1.15), 8)
            m.tint *= np.repeat([.45, .62, .85, 1.0, 1.08, 1.0, .22], 8)[:, None].astype(np.float32)  # dark at its foot, and a dark star where its flower was
            m.what[:] = FLOWER
            parts += [m] if i % 4 else [m, rod([(.30, 0, 0), at], .004, sp["twig"] * .6, 3)]
        return join([*parts, rod([(0, 0, 0), (.30, 0, 0)], .010, sp["twig"], 4)])
    if k.get("ball"):
        v = np.linspace(0, math.pi, 7)
        m = rod([(.12 + k["size"] * (1 - math.cos(q)), 0, k["size"] * .9) for q in v], (k["size"] * np.sin(v).clip(.05)).tolist(), c, 16)
        m.what[:] = FLOWER
        return join([m, rod([(0, 0, 0), (.14, 0, k["size"] * .9)], .02, sp["twig"], 3)])
    if k.get("stamens"):  # a powder puff: threads that stand out of one spot, so close that its heart is solid
        foot, R = np.array([.42, 0, 0]), k["size"]
        v = np.linspace(0, math.pi * .62, 6)
        heart = rod([foot + [R * .5 * (1 - math.cos(math.pi - q)) - R * .5, 0, 0] for q in v[::-1]], (R * .52 * np.sin(v[::-1]).clip(.1)).tolist(), c * .62, 9)
        heart.what[:] = FLOWER
        parts += [heart, rod([(0, 0, 0), foot], .012, sp["twig"], 4)]
        for i in range(k["stamens"]):
            t, a = (i + .5) / k["stamens"], i * 2.39996
            q = 1.75 * math.sqrt(t)  # to the sides as well as ahead, never quite straight
            d = np.array([math.cos(q), math.sin(q) * math.cos(a), math.sin(q) * math.sin(a)])
            tip = foot + (d + rng.normal(0, .09, 3)) * R * rng.uniform(.82, 1.1)
            m = rod([foot + d * R * .3, foot + d * R * .72 + rng.normal(0, .02, 3) * R, tip], [.011, .010, .014], c * rng.uniform(.8, 1.25), 3)
            m.what[:] = FLOWER
            parts.append(m)
        return join(parts)
    for i in range(k["many"]):
        t = (i + .5) / k["many"]
        a = i * 2.39996
        girth = k.get("girth", .16)  # of a spike at its foot, in shares of its length
        at = np.array([.12 + .8 * t, math.cos(a) * girth * (1.2 - t), math.sin(a) * girth * (1.2 - t)]) if k.get("spike") else np.array([k.get("at", .75) + .22 * math.cos(a) * math.sqrt(t), .30 * math.sin(a) * math.sqrt(t), .10 * (1 - t)])
        face = unit(at - [.3 if k.get("spike") else .55, 0, 0] + rng.normal(0, .12, 3) + [0, 0, .30 - k.get("nod", 0)])  # shown from the side: they look toward us as well as up
        F = frame(face, [0, 0, 1])
        if "mouth" in k:
            parts += [bell(k, c * rng.uniform(.88, 1.1), throat, rng).moved(F * k["size"] * rng.uniform(.85, 1.1), at), rod([(max(.04, at[0] - .13), 0, 0) if k.get("spike") else (.45, 0, 0), at - F[:, 0] * k["size"] * k["tube"]], .0035, c * .35 + sp["twig"] * .5, 3)]
            continue
        for p in range(k["petals"]):
            b = p * 6.283 / k["petals"] + a
            d = F @ np.array([k.get("cup", .35) * (.25 + 1.1 * (p % 3 > 0) if "heart" in k else 1), math.cos(b), math.sin(b)])  # every third lies open, the rest stand about the middle
            m = blade("~petal", c * rng.uniform(.88, 1.1), k.get("wide", 1.15), fold=.08, curl=rng.uniform(.1, .45), wave=.05, fine=2, rng=rng)
            m.tint *= (throat + (1 - throat) * np.clip(m.v[:, :1] * 2.2, 0, 1)).astype(np.float32)  # deeper toward its throat
            m.what[:] = FLOWER
            parts.append(m.moved(frame(d, F[:, 0]) * k["size"], at))
        if "heart" in k:  # a cone of carpels in a ring of stamens
            z, w = np.array([.05, .14, .22, .38, .48]), np.array([.06, .14, .085, .075, .02])
            cone = rod([at + F[:, 0] * k["size"] * q for q in z], (w * k["size"]).tolist(), linear(k["heart"]), 9)
            cone.tint[:] *= np.repeat([.75, .95, 1.0, .85, .8], len(cone.v) // 5)[:, None] if len(cone.v) % 5 == 0 else 1
            cone.what[:] = FLOWER
            parts.append(cone)
        if k.get("tube"):  # a trumpet
            neck = rod([at - F[:, 0] * k["size"] * k["tube"], at - F[:, 0] * k["size"] * .3, at + F[:, 0] * k["size"] * .12], [k["size"] * .06, k["size"] * .17, k["size"] * .24], c * .86, 6)
            neck.what[:] = FLOWER
            parts.append(neck)
        parts.append(rod([(.1 + .5 * t, 0, 0) if k.get("spike") else (.45, 0, 0), at - F[:, 0] * k["size"] * k.get("tube", 0)], .0025, sp["twig"], 3))
    return join(parts)


def piece(sp: dict, rng) -> Mesh:
    """One unit of this species' foliage."""
    if "sprig" in sp:
        return sprig(sp, rng)
    m = _leaf(sp, rng)
    return m.moved(np.eye(3) / sp["past"], np.zeros(3)) if "past" in sp else m


def _leaf(sp: dict, rng) -> Mesh:
    if sp.get("form") == "palm":
        return leaflet(sp, rng)
    if "needle" in sp:
        return needles(sp, rng)
    if "scale" in sp:
        return scales(sp, rng)
    if "compound" in sp:
        return compound(sp, rng)
    if sp["shape"] in HANDS:
        return hand(sp["shape"], sp["colour"], sp.get("wide", 1), rng.uniform(.08, .26), rng.uniform(.10, .55) + sp.get("curl", 0), sp.get("stalk", .15), stem=sp.get("stem"), rng=rng)
    return blade(sp["shape"], sp["colour"], sp.get("wide", 1), sp.get("teeth", 0), sp.get("bite", .012), rng.uniform(.10, .40), rng.uniform(.05, .5) + sp.get("curl", 0), rng.uniform(.0, sp.get("wave", .04)), sp.get("sickle", 0) * rng.uniform(.5, 1.3), sp.get("stalk", .15), stem=sp.get("stem"), lop=sp.get("lop", 0) * rng.choice([-1, 1]), cup=sp.get("cup", 0), rng=rng)


def sprig(sp: dict, rng) -> Mesh:
    """A last bit of twig with its leaves, for a kind whose leaves are too small or too many to be counted one by one.
    `sprig`: many leaves, each `leaf` of the sprig long, at `open` from it, `thorns` long if it has any, on such a share (`armed`) of its knots."""
    k = sp["sprig"]
    n, bend = k["many"], rng.uniform(-.10, .10)
    knee = lambda t: abs((t * n / 2) % 1 * 2 - 1) - .5  # from leaf to leaf it goes this way and that
    line = lambda t: np.array([t, bend * math.sin(t * 2.6) + k.get("zig", 0) * knee(t), -k.get("sag", .06) * t * t])
    kinds = [_leaf(sp, rng) for _ in range(3)]
    parts = [rod([line(t) for t in np.linspace(0, .94, 7 if not k.get("zig") else n + 1)], np.linspace(k.get("twig", .010), k.get("twig", .010) * .5, 7 if not k.get("zig") else n + 1), sp["twig"], 4)]
    for i in range(n):
        t = .06 + .88 * (i + rng.uniform(.2, .8)) / n
        a = i * 2.39996 + rng.normal(0, .3) if not sp.get("ranks") else (i % 2) * math.pi + rng.normal(0, .16)  # in two flat rows, where the kind has them so
        o = k.get("open", .9) * rng.uniform(.7, 1.25) * (1 if i < n - 1 else .1)
        d = np.array([math.cos(o), math.sin(o) * math.cos(a), math.sin(o) * math.sin(a) * .7 - k.get("hang", .1)])
        m = kinds[i % 3]
        parts.append(m.moved(frame(d, np.array([0, 0, 1.]) + rng.normal(0, .4, 3)) * k["leaf"] * float(np.clip(rng.lognormal(0, .2), .5, 1.5)) * (1.1 - .35 * t), line(t), rng.uniform(.75, 1.25)))
        if k.get("thorns") and i % 2 and rng.random() < k.get("armed", 1):
            for s in (-1, 1):
                e = unit([.25, s * math.cos(a), math.sin(a)]) * k["thorns"] * rng.uniform(.5, 1.1)
                parts.append(rod([line(t), line(t) + e], [k.get("thorn", .006), .001], linear("#ded8ca"), 3))
    m = join(parts)
    return m.moved(np.eye(3) / k.get("reach", 1), np.zeros(3))


# ------------------------------------------------------------------------------------------------------------ a spray

@dataclass
class Spray:
    at: np.ndarray  # n x 3, the foot of each unit
    turn: np.ndarray  # n x 3 x 3, its frame, scaled
    light: np.ndarray  # n
    bloom: np.ndarray  # n, whether it is a truss of flowers
    wood: list  # (path, radii)


def _whole(sp: dict) -> dict:
    """A sprig's last leaves reach past its twig, and the last of a feather's past its stalk: measured against all it covers, so that its
    picture cuts none of them off."""
    sp = {k: v for k, v in sp.items() if k != "past"}
    far = max(float(piece(sp, np.random.default_rng(i)).v[:, 0].max()) for i in range(4, 14))
    if "sprig" in sp:
        return sp | dict(long=sp["long"] * far, sprig=sp["sprig"] | dict(reach=far))
    return sp | dict(long=sp["long"] * far, past=far) if far > 1 else sp


def grouped(sp: dict, most: int = 300) -> dict:
    """A twig of small leaves has hundreds. Then what is counted, and drawn one by one close by, is not a leaf but a sprig of a few,
    so that every leaf keeps its own size and none has to stand in for its neighbours."""
    if "sprig" in sp:
        return _whole(sp)
    if sp.get("form") == "palm":
        return sp
    if "shape" not in sp:
        return _whole(sp)
    n = len(spray(sp, np.random.default_rng(1)).at)
    if n <= most:
        return _whole(sp)
    m = int(np.clip(round(n / 170), 2, 8))
    k, hang = .8 + .34 * m, sp.get("hang", .2)
    return _whole(sp | dict(long=sp["long"] * k, hang=hang * .6, stalk=min(sp.get("stalk", .15), .2) if "compound" not in sp else sp.get("stalk", .15),
                     sprig=dict(many=m, leaf=1 / k, open=sp.get("open", .9), hang=.1 + hang * .8, sag=.06 + .1 * hang, twig=.012 / k)))


def spray(sp: dict, rng) -> Spray:
    """A twig in leaf, its leaves as close as it takes to fill it (`fill`: their area against the twig's own square; needles go as they are told)."""
    if sp.get("form") == "palm":
        return plume(sp, rng)
    want = sp.get("fill", 0 if "needle" in sp or "scale" in sp else .60)
    one = piece(sp, np.random.default_rng(3))
    a, b, d = (one.v[one.f[:, k]] for k in range(3))
    area = np.linalg.norm(np.cross(b - a, d - a), axis=1).sum() / 2 * (sp["long"] / sp["spray"]) ** 2 * .7
    seed = int(rng.integers(1 << 30))
    s, k = _spray(sp, np.random.default_rng(seed)), 1.0
    for _ in range(6):
        have = len(s.at) * area
        if have >= want * .9 or k < .12:
            break
        k *= max(.45, have / want)
        s = _spray(sp, np.random.default_rng(seed), k)
    return s


def _spray(sp: dict, rng, closer: float = 1) -> Spray:
    """A twig `sp['spray']` metres long with units `sp['long']` metres long on it, both in shares of the spray.

    It is a thing in the round, with z to the light. Leaves stand round the shoot, each a golden turn on from the last, on stalks that
    bring them up out of each other's shade; then each lies as flat to the light as it can, and hangs from its stalk by its own
    weight (`hang`). The twig itself arches (`droop`). One that hangs from the tree (`hang_sprays`) has its weight pull along it."""
    size, S = sp["long"] / sp["spray"], sp.get("twigs", {})
    order, opposite = [], sp.get("opposite", False)
    wood, at, turn, light = [], [], [], []
    hang, open_, depth = sp.get("hang", .2), sp.get("open", .9), S.get("deep", .28)
    gap = S.get("gap", .55) * size * closer  # between one leaf and the next
    pitch = sp.get("pitch", -.98 if sp.get("strands") else 0.) if "shape" in sp else -.98 * (sp.get("hang_sprays", 0) > .5)  # how steep twigs stand on the tree
    pendent, steep = pitch < -.4, pitch < -.4 or pitch > .6
    down = -np.array([0, pitch, math.sqrt(1 - pitch**2)])
    droop, flat, stray = S.get("droop", .5 if not pendent else .05), S.get("flat", .55), S.get("stray", .30)
    leafy = "needle" not in sp and "scale" not in sp
    clothed = "needle" in sp and sp["needle"].get("lie", "round") in ("round", "flat", "bunch")
    ranks = sp.get("ranks")  # leaves in two rows, left and right of the shoot, as on a beech or an elm

    def put(p, d, k=1.0, shade=1.0):
        d = unit(np.asarray(d) + rng.normal(0, stray * .5, 3))
        up = np.array([0, 0, 1.]) - down * .5 + rng.normal(0, stray, 3)
        if leafy:
            d = unit(d + down * hang * rng.uniform(.45, 1.6))
            if steep:  # an upright or a hanging twig has no upper side: its leaves face any way that is out
                up = np.array([rng.normal(0, .8), 0, 1.]) + rng.normal(0, stray, 3)
        order.append(p[2])
        at.append(p)
        turn.append(frame(d, unit(up)) * size * k * float(np.clip(rng.lognormal(0, S.get("vary", .17)), .55, 1.45)))
        light.append(shade * rng.uniform(.78, 1.2))

    def grow(p, d, L, w, level, bare):
        n = max(4, int(L / .04))
        path, dirs, run, i = [np.array(p, float)], [], rng.uniform(0, gap), int(rng.integers(100))
        d = np.asarray(d, float)
        lean = S.get("up", .12) if level else 0
        curve = rng.normal(0, S.get("curve", .55), 3) * [1, 1, .5]  # no shoot is a ruler
        for j in range(n):
            t = (j + 1) / n
            d = unit(d + rng.normal(0, S.get("crook", .11), 3) * [1, 1, .8] + np.array([0, lean, -droop * (.4 + 1.2 * t)]) * L / n * 1.6 + curve * L / n)
            q = path[-1] + d * L / n
            dirs.append(d)
            run += L / n
            while run > gap * (1.35 - .6 * t):  # closer toward the end, where the light is
                run -= gap * (1.35 - .6 * t)
                i += 1
                if t < bare:
                    continue
                x = unit(np.cross(d, [0, 0, 1]))
                z = np.cross(x, d)
                turns = i * (np.pi / 2) if opposite else i * 2.39996 if not ranks else (i % 2) * np.pi
                for s in ((0, np.pi) if opposite else (0,)):
                    b, a = turns + s + rng.normal(0, .2), open_ * rng.uniform(.78, 1.2)
                    side = unit(x * math.cos(b) + z * (math.sin(b) * (1 - flat) + (.22 if not ranks else .08)))
                    young = 1 - .30 * max(0, t - .75) / .25
                    put(q, d * math.cos(a) + side * math.sin(a), (S.get("small", 1) + (1 - S.get("small", 1)) * t) * young, .88 + .22 * t)
            path.append(q)
        if clothed:  # needles stand along the whole of a shoot, not only on its side shoots
            step, reach = max(1, round(size * .82 / (L / n))), int(n * bare)
            for j in range(reach, n, step):
                put(path[j], dirs[min(j + step // 2, n - 1)], .95, .85)
        for k in range(S.get("end", 1)):
            if k and S.get("rosette"):  # they ring the bud and spread to the light, as an oak's
                x = unit(np.cross(d, [0, 0, 1]))
                b, a = k * 2.39996 + rng.normal(0, .25), S["rosette"] * rng.uniform(.8, 1.75)
                put(path[-1], d * math.cos(a) + (x * math.cos(b) + np.cross(x, d) * (math.sin(b) * .6 + .1)) * math.sin(a), 1.0, 1.12)
                continue
            put(path[-1], unit(d + rng.normal(0, .45 if k else .05, 3)), 1.0, 1.12)
        wood.append((np.array(path), np.linspace(w, w * .45, n + 1)))
        return np.array(path), dirs

    main, dirs = grow([0, 0, 0], unit([0, 1, droop * .45]), S.get("main", .80), sp.get("thick", .0046), 0, S.get("bare", .45))
    m = S.get("many", 9)
    for k in range(m):
        t = S.get("from", .10) + (.92 - S.get("from", .10)) * (k + rng.uniform(.1, .7)) / m
        i = min(len(dirs) - 1, int(t * len(dirs)))
        for s in ((-1, 1) if opposite else (1 if k % 2 else -1,)):
            a = S.get("angle", .85) * (1.12 - .35 * t) * rng.uniform(.75, 1.2)
            x = unit(np.cross(dirs[i], [0, 0, 1]))
            d = dirs[i] * math.cos(a) + unit(x * s + np.cross(x, dirs[i]) * rng.normal(.10, depth * 1.8)) * math.sin(a)
            L = S.get("side", .44) * (S.get("shape", .55) + (1 - S.get("shape", .55)) * math.sin(math.pi * min(1, .25 + .75 * t))) * (1.15 - .55 * t) * rng.uniform(.55, 1.25)
            p2, d2 = grow(main[i], d, L, sp.get("thick", .0046) * .6, 1, S.get("clear", .14))
            for j in range(S.get("sub", 0)):
                u = rng.uniform(.25, .85)
                e = d2[int(u * len(d2))]
                a2 = (1 if j % 2 else -1) * rng.uniform(.5, .95)
                f = np.array([e[0] * math.cos(a2) - e[1] * math.sin(a2), e[0] * math.sin(a2) + e[1] * math.cos(a2), e[2] + rng.normal(0, depth * .8)])
                grow(p2[int(u * len(d2))], unit(f), L * .45 * (1.2 - u * .6), sp.get("thick", .0046) * .4, 2, .1)
    at_, turn_ = np.array(at), np.array(turn)
    bloom = np.zeros(len(at), bool)
    if "flower" in sp:
        ends = np.argsort(-at_[:, 1] - np.abs(at_[:, 0]) * .8)[:max(1, int(len(at) * sp["flower"].get("share", .15)))] if not sp["flower"].get("all") else rng.permutation(len(at))[:int(len(at) * sp["flower"]["share"])]
        bloom[ends] = True
        if sp["flower"].get("plumb") or sp["flower"].get("stand"):  # strings of fruit hang straight down, however their twig lies, and candles stand up
            for i in ends:
                turn_[i] = frame((down if sp["flower"].get("plumb") else -down) + rng.normal(0, .12, 3), rng.normal(0, 1, 3)) * np.linalg.norm(turn_[i][:, 0])
    return Spray(at_, turn_, np.array(light), bloom, wood)


def assemble(sp: dict, s: Spray, rng, pieces: int = 5) -> Mesh:
    """The spray with every unit in place, as one mesh."""
    kinds = [piece(sp, rng) for _ in range(pieces)]
    truss = [petals(sp, rng) for _ in range(2)] if "flower" in sp else []
    parts = [rod(p, r, sp["twig"], 5) for p, r in s.wood]
    for i in range(len(s.at)):
        m = truss[i % 2] if s.bloom[i] else kinds[i % pieces]
        k = sp["flower"].get("grow", 1) if s.bloom[i] else 1
        parts.append(m.moved(s.turn[i] * k, s.at[i], s.light[i]))
    return join(parts)


def leaflet(sp: dict, rng) -> Mesh:
    """One finger of a palm's leaf, or one feather of a tree fern's. `dry`: withered."""
    k, dry = sp["frond"], sp.get("dry")
    c = linear(k.get("withered", "#8a7350")) if dry else sp["colour"]
    if k.get("fern"):
        return _comb(c, k["fern"], rng, k.get("pinna", .19))
    fan = "fan" in k
    curl = k.get("tips", .35) * (.08 if dry else 1) if fan else k.get("hang", .5) * (1.7 if dry else 1)
    if not fan:
        return blade("~lance", c, k.get("breadth", .5), fold=.5, curl=curl * rng.uniform(.7, 1.3), rng=rng, fine=3)
    # a fan is one pleated sheet from its hub to near its middle: there each finger is just as broad as the room it has. Then they part, and their ends hang
    m = blade(k["fan"] if k["fan"] in OUTLINES else "fan", c, k.get("span", 4.4) / k["leaflets"] * (.62 if dry else 1.26), fold=.45, curl=0, rng=rng)
    t = np.clip(m.v[:, 0] - k.get("bends", .60) - rng.normal(0, .08), 0, 1)
    m.v[:, 2] -= curl * rng.uniform(.6, 1.4) * t ** 1.6
    m.v[:, 0] -= curl * .55 * t ** 1.9
    return m


def falls(sp: dict, x, much: float = 1) -> np.ndarray:
    """How far a palm's leaflet has bent by its own weight at `x`, a share of its length: (how much shorter it seems, how far down)."""
    k, dry, x = sp["frond"], sp.get("dry"), np.asarray(x, float)
    if "fan" in k:
        curl, t = k.get("tips", .35) * (.08 if dry else 1) * much, np.clip(x - k.get("bends", .60), 0, 1)
        return np.stack([curl * .55 * t**2.4, curl * 1.12 * t**2.0], -1)
    curl = k.get("hang", .5) * (1.7 if dry else 1) * much
    return np.stack([.16 * curl**2 * x**3, curl * .6 * x**2], -1)


def joint(sp: dict, j: int) -> tuple[Mesh, float]:
    """The first, second or third length of a palm's leaflet, straightened out, from 0 to 1 of itself, and how broad it is in shares of the leaflet. What hangs in a bow can't be
    one flat picture, so near by it is three."""
    k = sp["frond"]
    straight = {q: v for q, v in sp.items() if q != "frond"} | dict(frond=k | (dict(tips=0) if "fan" in k else dict(hang=0)))
    m = leaflet(straight, np.random.default_rng(5))
    a, b = joints(sp)[j:j + 2]
    x, y = m.v[:, 0], np.abs(m.v[:, 1])
    edge = np.vstack([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]])
    broad = [y[(x >= a) & (x <= b)].max(initial=.002)]
    for c in (a, b):
        p, q = edge[(x[edge[:, 0]] < c) & (x[edge[:, 1]] >= c)].T
        if len(p):
            broad.append((y[p] + (y[q] - y[p]) * (c - x[p]) / np.maximum(x[q] - x[p], 1e-9)).max())
    m.v[:, 0] = (x - a) / (b - a)
    return m, float(max(broad)) * 2.04


def joints(sp: dict) -> list[float]:
    """Where those lengths part."""
    k = sp["frond"]
    return [0, k.get("bends", .60) + .04, k.get("bends", .60) * .5 + .5 + .03, 1] if "fan" in k else [0, .42, .74, 1]


def length(k: dict) -> tuple[float, float]:
    """A palm's frond is made of lengths, all alike, each as long as its own leaflets ask. In shares of the picture of one: how long a leaflet is, and how much of
    the midrib it covers."""
    a, share = k.get("angle", 1.0), k.get("length", .62)
    q = .97 / max(2 * math.sin(a), share + math.cos(a))
    return q, q * share


def plume(sp: dict, rng) -> Spray:
    """What a palm has for a twig: a length of its feathered frond, or a whole fan on its stalk. Its foot is at (0, 0, 0), its upper side to z."""
    k, dry = sp["frond"], sp.get("dry")
    at, turn, light = [], [], []

    def put(p, d, up, size):
        at.append(p); turn.append(frame(unit(d), unit(up)) * size); light.append(rng.uniform(.82, 1.16))
    if "fan" in k:
        n, stalk = k["leaflets"], k.get("stalk", .42)
        for i in range(n):
            a = (i / (n - 1) - .5) * k.get("span", 4.4) * (k.get("folds", .17) if dry else 1)  # a withered one has folded up like a fan, and hangs head down with its fingers straight
            d = np.array([math.sin(a), math.cos(a), -.05 + (k.get("keel", .16) if not dry else .16) * abs(math.sin(a)) + rng.normal(0, .008 if not dry else .055)])
            put([0, stalk, 0], d, [0, 0, 1], (1 - stalk) * (1 - .14 * abs(a)) * rng.uniform(.93 if not dry else .80, 1.05))
            light[-1] = 1 + (light[-1] - 1) * k.get("pleats", .35)  # one leaf, so one colour, but for its pleats
        path = np.array([(0, stalk * t, 0) for t in np.linspace(0, 1, 5)])
        return Spray(np.array(at, float), np.array(turn), np.array(light), np.zeros(len(at), bool), [(path, np.linspace(.011, .007, 5))])
    q, run = length(k)
    n = max(3, round(k["leaflets"] * run / q * k["leaflet"] / (1 - k.get("bare", .1))))
    for i in range(n):
        for s in (-1, 1):
            a = s * (k.get("angle", 1.0) + rng.normal(0, k.get("ruffle", .06)))
            d = np.array([math.sin(a), math.cos(a), k.get("vee", .15) + k.get("plumy", 0) * (1 if (i + (s > 0)) % 2 else -1) + rng.normal(0, k.get("ruffle", .06) * 2)])
            if dry:
                d = d * [.55, 1, 1] + rng.normal(0, .22, 3) - [0, 0, .3]
            put([0, run * (i + .5 + .25 * s) / n, 0], d, [-.3 * s, 0, 1] + rng.normal(0, .12, 3), q * rng.uniform(.9, 1.04))
    return Spray(np.array(at, float), np.array(turn), np.array(light), np.zeros(len(at), bool), [(np.array([(0, run * t, 0) for t in np.linspace(0, 1, 4)]), np.full(4, 0.0 if "fern" not in k else k.get("rib", .010) * q))])  # its midrib is one of the tree's limbs, bent as a whole
