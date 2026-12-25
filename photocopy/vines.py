"""What terraces were built for. Behind the dry stone walls of a hillside by the Mediterranean, or over the Douro and Lake Geneva, stand rows of vines, each along its wall, and from
across the valley they are what one sees of it: green lines, with the walls half hidden. The walls are surveyed (drywall.py). That vines stand on them is known by the country; which of the
terraces have been given up, nobody has written down."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import knolls, surface

LAND = {"IT", "PT", "CH", "FR", "SI", "HR", "HU", "AT", "DE", "SM"}
ROWS = (1.0, 2.7, 4.4)  # metres behind the brink of the wall
APART = 1.25  # metres from one plant's shoots to the next one's
KIND = dict(form="hedge", name="grape vine", latin="Vitis vinifera", leaf=(.075, .125, .034), bloom=None, h=(1.3, 1.3), box=[1.35, .72, .2, .095, 2])
KEPT, MOST = .68, 14_000  # of all terraces, those still worked; plants at most


def grown(w) -> bool:
    """Whether people here grow wine on terraces, and it is a month with leaves on."""
    near = (w.data.get("near") or {}).get("land_use", []) + (w.data.get("mid") or {}).get("land_use", [])
    told = any(f.props.get("class") == "vineyard" for f in near)
    lat = w.frame.lat
    here = (w.place.get("cc") or "").upper() in LAND and 36 < lat < 51
    month = w.when.month if lat > 0 else (w.when.month + 5) % 12 + 1
    return (told or here) and 4 <= month <= 10


def rows(w) -> np.ndarray:
    """(n, 7), as garden.plant has its plants: a place for the kind, x, z, height, the way it is turned, how wide, how light."""
    walls, out = w.data.get("drywalls") or [], []
    if not walls or not grown(w):
        return np.zeros((0, 7), np.float32)
    g, k = w.grids[0], w.data["classes"][0]
    n, rng = k.shape[0], np.random.default_rng(43)
    worked = knolls.noise((g.n, g.n), g.cell, ((1, 45), (.5, 18)), 44)
    worked = worked < np.quantile(worked, KEPT)
    leaf = (w.data.get("canopy") or [None])[0]
    if leaf is not None:
        worked &= ~((leaf.top > 2.5) & (leaf.cover > .15))
    tree, who = cKDTree(np.vstack([v[:, :2] for v in walls])), np.repeat(np.arange(len(walls)), [len(v) for v in walls])
    from .garden import _run
    for i, v in enumerate(walls):
        if len(v) < 5:
            continue
        for far in ROWS:
            line = ndimage.gaussian_filter1d(v[:, :2] - v[:, 2:4] * far, 2, axis=0, mode="nearest")
            p, a = _run(line, APART)
            if not len(p):
                continue
            ok = (np.abs(p[:, 0] - g.cx) < g.half - 3) & (np.abs(p[:, 1] - g.cz) < g.half - 3)
            p, a = p[ok], a[ok]
            if not len(p):
                continue
            top = v[cKDTree(v[:, :2]).query(p)[1], 5]
            r, c = (np.clip(np.rint(q).astype(int), 0, g.n - 1) for q in g.rc(p[:, 0], p[:, 1]))
            level = np.abs(g.sample(w.ground[0], p[:, 0], p[:, 1]) - top) < .5 + .28 * far
            d, j = tree.query(p, k=min(6, len(who)))
            other = np.where(who[j] != i, d, np.inf).min(1) > 1.1  # (the next wall up begins there)
            soft = np.isin(k[r * n // g.n, c * n // g.n], (surface.GRASS, surface.SOIL, surface.SCRUB, surface.FIELD))
            ok = level & other & soft & worked[r, c] & (rng.random(len(p)) < .93)
            p, a = p[ok], a[ok]
            m = len(p)
            out.append(np.column_stack([np.zeros(m), p, KIND["h"][0] * rng.normal(1, .1, m), a + np.pi * rng.integers(0, 2, m), rng.uniform(.8, 1.2, m), rng.uniform(.82, 1.14, m)]))
    if not out:
        return np.zeros((0, 7), np.float32)
    A = np.vstack(out)
    A = A[np.argsort(np.hypot(A[:, 1], A[:, 2]), kind="stable")[:MOST]].astype(np.float32)
    if len(A):
        w.note("vines on the terraces", "inferred", "", f"{len(A):,} of them, in rows behind the walls the survey shows, for that is what such walls are built for in this country; which terraces are given up is made up")
    return A
