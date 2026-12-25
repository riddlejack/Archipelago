"""Famous arches by the sea, measured once.

A map of heights knows nothing from under a stone, and few countries give away the laser's own returns; over the sea the keepers of a survey even take the
span out, as they do with bridges. What is left is the outline from above, good to half a metre. The rest is measured in photographs, against heights that the survey has:
how wide and how high the opening is, where it is highest, how thick the stone over it, and how far the leg goes on beyond it. `windowrock` builds from that."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage

from .raster import Grid


@dataclass(frozen=True)
class Arch:
    name: str
    lat: float  # the middle of the opening
    lon: float
    toward: float  # degrees from north, along the rock to its free end
    wide: float  # metres of the opening at the water
    high: float  # and from there to its crown
    over: float  # metres of stone above the crown
    leg: float  # metres that the rock goes on past the opening
    broad: float  # metres across, at most
    crown: float = 0.  # where it is highest: -1 at the land's side, 1 at the leg
    round: float = 2.4  # 2 is an ellipse, less comes to a point
    slim: float = 12.  # metres across where the survey has lost the stone
    crest: tuple = ()  # (metres from the opening's middle toward the free end, height) where it has lost the leg too


KNOWN = (
    Arch("Porte d'Aval", 49.70715, .19376, 328, 20, 40, 8, 24, 44, crown=-.6, round=1.6, slim=13),
    Arch("Manneporte", 49.70432, .18880, 270, 28, 46, 14, 32, 64, crown=.1, round=2.1),
    Arch("Rocher Percé", 48.52348, -64.19769, 111, 25, 19, 30, 40, 60, round=2.2),
    Arch("Durdle Door", 50.62117, -2.27657, 270, 19, 23, 12, 40, 34, crown=-.35, round=2., slim=14,
         crest=((-35, 31), (-28, 32.5), (-22, 36), (-13, 40.5), (-4, 40), (6, 39), (16, 40.5), (22, 42), (26, 39), (29, 32), (30, 22), (31, 14), (35, 5), (37, 1), (37.5, -30))),
)
NEAR = 120.0  # metres round one of them in which no other opening is guessed


def same(name: str, x: float, z: float, had: list[tuple[str, float, float]]) -> bool:
    """Whether a name on the map means one of those that stand already."""
    return any(np.hypot(x - a, z - b) < NEAR or e.casefold() in name.casefold() for e, a, b in had)


def about(w, reach: float):
    """Those that stand in the near square, each with where."""
    for e in KNOWN:
        if abs(e.lat - w.frame.lat) < .1 and abs(e.lon - w.frame.lon) < .2:
            x, z = (float(v) for v in w.frame.xz(e.lat, e.lon))
            if w.grids[0].contains(x, z, reach):
                yield e, x, z


def rock(T: np.ndarray, g: Grid, e: Arch, x: float, z: float) -> dict | None:
    """One of them, as windowrock takes an arch. `T` holds the top of the stone, `x, z` is the middle of its opening."""
    b = np.radians(e.toward)
    u = np.array([np.sin(b), -np.cos(b)])
    inner = int(max(14 + e.wide / 2, 6 - e.crest[0][0] if e.crest else 0))
    n = int(inner + e.wide / 2 + e.leg)
    q = dict(at=np.array([x, z]), along=u, s0=-float(inner))
    cell = .5
    s, d = np.arange(-6, n + 4, cell), np.arange(-e.broad / 2 - 4, e.broad / 2 + 4 + cell, cell)
    S, D = np.meshgrid(s + q["s0"], d, indexing="ij")
    H = g.sample(T, x + S * u[0] - D * u[1], z + S * u[1] + D * u[0])
    foot = float(max(np.percentile(H, 3), -3.))
    if H.max() < foot + e.high * .5:  # (nothing stands there: another place, or a map that never saw it)
        return None
    # the rock itself, without what else lies within the width
    lab, _ = ndimage.label(ndimage.binary_opening(H > foot + 5, iterations=2), np.ones((3, 3)))
    middle = np.abs(d) < e.broad / 4 + 4
    mine = np.isin(lab, np.setdiff1d(np.unique(lab[:, middle]), [0]))
    H = np.where(mine, H, foot)
    top = H.max(1)
    # where the span was taken out, it goes from the stone on this side to the stone on that
    a = int(round(inner - e.wide / 2))
    z_ = a + int(round(e.wide))
    t = (s - (a + z_) / 2) / (e.wide / 2)
    arc = lambda t: foot + e.high * np.clip(1 - np.abs(np.where(t < e.crown, (t - e.crown) / (1 + e.crown), (t - e.crown) / (1 - e.crown))) ** e.round, 0, 1) ** (1 / e.round)
    lost = (np.abs(t) < 1.35) & (top < arc(t) + .8 * e.over)
    told = np.full(len(s), -1e3)
    if e.crest:
        told = np.where(s + q["s0"] < e.crest[0][0], told, np.interp(s + q["s0"], *np.array(e.crest, float).T))
        lost |= top < np.minimum(told - 2, told * .95)
    sound = ~lost & (top > foot + 6)
    keep = np.flatnonzero(ndimage.binary_erosion(sound, iterations=3, border_value=1))  # (at a torn edge the survey has corners only)
    keep = keep if len(keep) else np.flatnonzero(sound)
    if lost.any() and len(keep):
        weight = np.maximum(H - foot - 4, 0) ** 2 + 1e-9
        mid = np.interp(s, s[keep], ndimage.median_filter(((weight * d).sum(1) / weight.sum(1))[keep], 9, mode="nearest"))
        high = np.maximum(ndimage.gaussian_filter1d(np.interp(s, s[keep], ndimage.maximum_filter1d(top, 5)[keep]), 3), np.where(np.abs(t) < 1, arc(t) + e.over, 0))
        high = np.where(told > -1e3, told, high)
        r = np.abs(d[None] - mid[:, None]) / (e.slim / 2)
        span = np.where(r < 1, high[:, None] - 1.2 * r**3, foot + (high[:, None] - 1.2 - foot) * np.clip(1 - (r - 1) / .4, 0, 1))  # (a little broader at its foot)
        wide = ndimage.binary_dilation(lost, iterations=6)
        H = np.where(wide[:, None], np.maximum(H, span), H)
        top = H.max(1)
    # a leg that the survey has lost too
    has = H > foot + 5
    every = np.arange(n)
    row = lambda v: np.interp(every, s, v)
    left = np.where(has.any(1), d[has.argmax(1)], np.nan)
    right = np.where(has.any(1), d[len(d) - 1 - has[:, ::-1].argmax(1)], np.nan)
    if not np.isfinite(left).any():
        return None
    ok = np.isfinite(left)
    left, right = (np.interp(s, s[ok], v[ok]) for v in (left, right))
    k = every + 0.
    hi = np.minimum(arc((k + .5 - (a + z_) / 2) / (e.wide / 2)), row(top) - .6 * e.over)
    level = np.full(n, foot)
    last = s[np.flatnonzero(has.any(1))[-1]]
    if last < n - 1:
        q["until"] = float(last) + 2
    if e.crest:
        q["since"] = 4.
    return dict(q, top=row(top), side=np.column_stack([row(left), row(right)]), hi=hi, lo=level, low=level.copy(), open=(a, z_), crest=(s, d, np.where(has, H, foot - 30)), seen=~lost.any(), name=e.name)
