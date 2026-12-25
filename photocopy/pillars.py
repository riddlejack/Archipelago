"""Forests of stone pillars. Massive sandstone lying level in a wet land comes apart along two sets of upright joints: water and roots open them, block after block falls, and what is left stands by
itself a hundred metres and more over the woods, hardly wider than a house (Zhangjiajie, Danxiashan). A survey from orbit has one height for some thirty metres, which is the mean of the pillars and
of the gaps between them, and shows a steep green hill. But a mean says how much of the ground still stands: where it lies a third of the way up from the floor of the valley to the plateau, a third
of the blocks do. So the hill is cut along joints, and so many of its blocks are left as high as the plateau, and the others are gone. Which ones is a guess; how many, how high and where is not."""
from __future__ import annotations

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from .blocks import chaos

BLOCK = 40.0  # metres from the middle of one block to the next
NEAR = 95.0  # metres about, in which the plateau and the valley's floor are looked for
TALL = (75.0, 120.0)  # metres between those two, from which on some blocks stand by themselves and by which all may
STRIKE = np.radians(24)  # of one set of joints; the other lies across it
COUNTRIES = ("CN", "TW", "VN", "LA")
COARSE = 12.0  # metres between the survey's points: a finer one has seen the pillars


def here(w) -> bool:
    rock, wet = w.fact("rock"), w.fact("climate.wet")
    return bool(rock and wet) and w.place.get("cc") in COUNTRIES and (rock.shares or {}).get("sandstone", 0) >= .5 and wet.value > .3


def lie(h: np.ndarray, g) -> tuple:
    """Of the land as the survey has it, over a grid that sees far enough about: its height, the floor of the valley and the plateau, all smoothed. Every finer grid asks this one, so that they agree."""
    k = 2 * int(round(NEAR / g.cell)) + 1
    f = ndimage.gaussian_filter(h, 8 / g.cell)
    soft = lambda a: ndimage.gaussian_filter(a, 24 / g.cell)
    return g, f, soft(ndimage.minimum_filter(f, k)), soft(ndimage.maximum_filter(f, k))


def stand(h: np.ndarray, x: np.ndarray, z: np.ndarray, land: tuple, cell: float, keep: np.ndarray | None = None) -> np.ndarray:
    """The heights with the hill cut into blocks. Nothing changes where the land is gentle, nor under what is built (`keep`)."""
    g, *land = land
    f, lo, hi = (g.sample(a, x, z) for a in land)
    much = np.interp(hi - lo, TALL, (0, 1))
    if not much.any():
        return h
    x, z = np.broadcast_to(x, h.shape), np.broadcast_to(z, h.shape)
    c, q = np.cos(STRIKE), np.sin(STRIKE)
    u, v = (x * c + z * q) / BLOCK, (z * c - x * q) / BLOCK
    i, j = np.meshgrid(np.arange(np.floor(u.min()) - 2, np.ceil(u.max()) + 3).astype(np.int64), np.arange(np.floor(v.min()) - 2, np.ceil(v.max()) + 3).astype(np.int64))
    i, j = i.ravel(), j.ravel()
    own = i * 7919 + j * 104729
    a, b = i + .5 + .8 * (chaos(own, 1) - .5), j + .5 + .8 * (chaos(own, 2) - .5)
    on = much > 0
    # joints are drawn a little crooked, and blocks have corners: nearer to squares than to circles
    bend = .05 * np.sin(v[on] * 5.1) + .03 * np.sin(v[on] * 13.7 + 1), .05 * np.sin(u[on] * 4.7) + .03 * np.sin(u[on] * 12.1 + 2)
    far, near = cKDTree(np.column_stack([a, b])).query(np.column_stack([u[on] + bend[0], v[on] + bend[1]]), k=2, p=4)
    edge = np.full(h.shape, 99., np.float32)
    edge[on] = (far[:, 1] - far[:, 0]) / 2 * BLOCK
    mine, other = np.zeros((2, *h.shape), np.int64)
    mine[on], other[on] = near[:, 0], near[:, 1]
    # what each block is asked at its middle
    here_, low, high = (g.sample(o, (a * c - b * q) * BLOCK, (b * c + a * q) * BLOCK) for o in land)
    share = np.clip((here_ - low) / np.maximum(high - low, 1), 0, 1)
    whole = share > .84  # (the plateau itself: hardly a joint in it has opened)
    up = (chaos(own, 3) < share) | whole
    top = here_ + (high - here_) * (.45 + .5 * chaos(own, 4))
    floor = f + (lo - f) * .8
    a_top = top[mine]
    # two that stand side by side are one wall now and then; else there is a cleft between them
    pair = np.minimum(mine, other) * 31 + np.maximum(mine, other) * 17
    joined = up[mine] & up[other] & ((chaos(pair, 5) < .35) | (whole[mine] & whole[other]))
    gap = np.where(joined, 0, np.where(up[other], 2.5, 1.5 + 3 * chaos(own, 6)[mine]))
    rise = np.clip((edge - gap) / 5, 0, 1)  # (its walls lean by a few degrees)
    head = a_top - 9 * np.clip(1 - (edge - gap - 3) / 11, 0, 1) ** 2  # and its top is rounded off, with earth and pines on it
    tall = np.where(up[mine], floor + (np.maximum(head, floor) - floor) * rise ** .7, floor)
    # where the land is one plateau or one valley floor it stays what it was
    tall = np.where(up[mine] & (share[mine] > .9), np.maximum(tall, np.where(rise > .5, h, tall)), tall)
    if keep is not None and keep.any():
        much = much * np.clip((ndimage.distance_transform_edt(~keep) * cell - 8) / 30, 0, 1)
    return (h + (tall - h) * much).astype(np.float32)
