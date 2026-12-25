"""What grows along the top of a cliff, as a photo shows it. From above, the shoulder over a brink is a strip a few metres wide that land cover
and satellites take for bare earth; from the side anybody sees whether it is. Where a photo shows it green it is grown over, and the part of
the shoulder that the photo does not see is taken to be as green as the rest."""

from __future__ import annotations

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import surface
from .dress import LUMA, linear

WIDE = 170.0  # metres back from a brink that count as its top
FAR = 420.0  # metres to which a photo tells one bush from the earth beside it
BARE = (surface.SOIL, surface.ROCK, surface.GRAVEL, surface.SAND)


def undo(w, ident: str) -> bool:
    was = w.data.setdefault("verge", {}).pop(ident, None)
    if was is None:
        return False
    r, c, k, v = was["was"]
    w.data["classes"][0][r, c], w.data["colours"][0][r, c] = k, v
    return True


def lay(w, ident: str, up: dict | None, image: np.ndarray, log=print, sun: tuple[float, float] | None = None) -> bool:
    """Set the near ground along the brinks to scrub where the photo sees leaves, and to earth of the colour it sees between them. `sun` is how
    high it stood and its bearing, in degrees. True if that changes the place."""
    had = undo(w, ident)
    face = (w.data.get("cliff") or {}).get(0)
    if up is None or face is None or not face.any():
        return had
    g, h, K, C = w.grids[0], w.ground[0], w.data["classes"][0], w.data["colours"][0]
    n = K.shape[0]
    f = n // h.shape[0]
    cell = g.cell / f
    k = int(40 / g.cell) | 1
    lo, hi = ndimage.minimum_filter(h, k), ndimage.maximum_filter(h, k)
    slope = np.hypot(*np.gradient(ndimage.gaussian_filter(h, 1.5 / g.cell), g.cell))
    back = ndimage.distance_transform_edt(~face) * g.cell
    kinds = np.isin(K, BARE) | np.isin(K, (surface.GRASS, surface.SCRUB))
    zone = np.kron(~face & (back < WIDE) & (slope < 1.6), np.ones((f, f), bool)) & kinds
    top = zone & np.kron((hi - lo > 12) & (h - lo > .55 * (hi - lo)) & (back < 45), np.ones((f, f), bool))
    # what leans back above the wall is part of its face, and has its bushes too
    lean = np.kron(face & (slope < 1.5) & (hi - lo > 12) & (h - lo > .4 * (hi - lo)), np.ones((f, f), bool))
    r, c = np.nonzero(zone | lean)
    if len(r) < 200:
        return had
    x, z = g.cx - g.half + (c + .5) * cell, g.cz - g.half + (r + .5) * cell
    cam, land = up["camera"], up["land"]
    H, W = land.shape
    y, front = g.sample(h, x, z), ndimage.maximum_filter(land, 3)
    lin = linear(image).astype(np.float32)
    s = image.shape[0] / H
    lin = ndimage.gaussian_filter(lin, (.6 * s, .6 * s, 0))
    colour = lambda a: lin[(a[:, 1] * s).astype(int).clip(0, image.shape[0] - 1), (a[:, 0] * s).astype(int).clip(0, image.shape[1] - 1)]
    q, on, looks = np.zeros((len(x), 2)), np.zeros(len(x), bool), []
    for t in (.3, .9, 1.6, 2.3, 3.0):  # what stands behind a crest shows over it
        a, b = cam.project(np.column_stack([x, y + t, z]))
        k = np.flatnonzero((b > 5) & (b < FAR) & (a[:, 0] > 2) & (a[:, 1] > 2) & (a[:, 0] < W - 3) & (a[:, 1] < H - 3))
        k = k[front[a[k, 1].astype(int), a[k, 0].astype(int)] * b[k] < 1.05]
        looks.append((t, k, colour(a[k])))
        k = k[~on[k]]
        q[k], on[k] = a[k], True
    if on.sum() < 200:
        return had
    i, j = (q[on, 1] * s).astype(int).clip(0, image.shape[0] - 1), (q[on, 0] * s).astype(int).clip(0, image.shape[1] - 1)
    v = lin[i, j]
    # an edited photo has turned its greens, but not without the rock beside them
    rr, cc = np.nonzero(face)
    x_, z_ = g.cx - g.half + (cc + .5) * g.cell, g.cz - g.half + (rr + .5) * g.cell
    a, b = cam.project(np.column_stack([x_, h[rr, cc], z_]))
    m = (b > 5) & (b < FAR) & (a[:, 0] > 2) & (a[:, 1] > 2) & (a[:, 0] < W - 3) & (a[:, 1] < H - 3)
    m[np.flatnonzero(m)[np.abs(land[a[m, 1].astype(int), a[m, 0].astype(int)] * b[m] - 1) > .05]] = False
    rock = colour(a[m])
    turn = float(np.median(rock[:, 1] / np.maximum(rock[:, 0], 1e-3))) if len(rock) > 200 else .75
    fine = np.log(np.maximum(linear(image).astype(np.float32) @ LUMA, .004))
    rough = ndimage.gaussian_filter((fine - ndimage.gaussian_filter(fine, 2.5 * s)) ** 2, 4 * s) ** .5
    lawn = rough[i, j] < .1  # turf is smooth from afar, and bushes never are
    leafy = lambda v: ((v[:, 1] > np.clip(1.4 * turn, .75, 1.02) * v[:, 0]) & (v[:, 1] > 1.15 * v[:, 2])).astype(np.float32)
    leaf = leafy(v)
    tall = np.zeros(len(x), np.float32)
    for t, k, seen in looks:
        tall[k] = np.maximum(tall[k], t * leafy(seen))
    seen, much = np.zeros(K.shape, np.float32), np.zeros(K.shape, np.float32)
    r_on, c_on = r[on], c[on]
    seen[r[on], c[on]], much[r[on], c[on]] = 1, leaf
    near = ndimage.gaussian_filter(seen, 1.2 / cell)
    green = ndimage.gaussian_filter(much, 1.2 / cell) / np.maximum(near, 1e-3)
    share = float(leaf.mean())
    # beyond what the photo sees, as green as it is by the nearest that was seen
    wide = ndimage.gaussian_filter(seen, 14 / cell)
    about = np.where(wide > 1e-3, ndimage.gaussian_filter(much, 14 / cell) / np.maximum(wide, 1e-3), share)
    size = np.zeros(K.shape, np.float32)
    size[r, c] = tall
    some = ndimage.gaussian_filter((size > 0).astype(np.float32), 3 / cell)
    size = np.where(some > 1e-3, ndimage.gaussian_filter(size, 3 / cell) / np.maximum(some, 1e-3), .9)
    wob = sum(ndimage.gaussian_filter(np.random.default_rng(int(10 * q_)).standard_normal(K.shape), q_ / cell) * a * q_ / cell * 3.5 for q_, a in ((1.2, .8), (4.0, .6)))
    guess = about + .28 * wob
    smooth = np.zeros(K.shape, np.float32)
    smooth[r[on], c[on]] = lawn
    turf = ndimage.gaussian_filter(smooth, 3 / cell) > .5 * ndimage.gaussian_filter(seen, 3 / cell)
    grown = np.where(near > .12, zone & (green > .5), top & (guess > .5)) & (np.isin(K, BARE) | (K == surface.GRASS) & (near > .12) & ~turf)
    grown &= ~np.isin(K, (surface.SAND,)) | (near > .12)
    # a bush here and there on open ground, each where it is
    lone = (ndimage.gaussian_filter(much, .5 / cell) > .3 * np.maximum(ndimage.gaussian_filter(seen, .5 / cell), .12)) & (zone & ~turf | lean) & ~grown
    earth = zone & (top | (near > .12)) & np.isin(K, (surface.SOIL, surface.ROCK, surface.GRAVEL)) & ~grown
    r, c = np.nonzero(grown | lone)
    if len(r) * cell * cell < 20:
        return had
    rng = np.random.default_rng(21)
    x, z = g.cx - g.half + (c + rng.random(len(c))) * cell, g.cz - g.half + (r + rng.random(len(r))) * cell
    # heath stands crown to crown, and the wind keeps it low
    o = rng.permutation(len(x))[:60000]
    x, z = x[o], z[o]
    t = np.clip((.55 + .6 * rng.random(len(x)) ** 1.5) * size[r[o], c[o]], .4, 3) * np.where(lone[r[o], c[o]], .75, 1)
    tree, dead, keep = cKDTree(np.column_stack([x, z])), np.zeros(len(x), bool), []
    for a in range(len(x)):
        if not dead[a]:
            keep.append(a)
            dead[tree.query_ball_point((x[a], z[a]), .8 * t[a])] = True
    tone = _earth(w, h, np.column_stack([x_, z_])[m], rock, seen, (r_on, c_on), v, leaf, sun, cell) if len(rock) > 200 else None
    if tone is None:
        earth[:] = False
    bush = np.column_stack([x[keep], z[keep], t[keep]])
    if earth.any():  # what holds that slope together is too low to be told from it: tufts of heath, thickest where the ground looks dark
        dark = np.log(np.maximum(tone @ LUMA, 1e-3))
        dark = np.clip((ndimage.gaussian_filter(dark, 5 / cell) - ndimage.gaussian_filter(dark, .8 / cell)) / .25, -.4, 1)
        er, ec = np.nonzero(earth & top)
        o = rng.permutation(len(er))[:int(len(er) * cell * cell * .8)]
        er, ec = er[o], ec[o]
        o = rng.random(len(er)) < .32 + .5 * dark[er, ec] + .22 * np.clip(wob[er, ec], -1, 1)
        ex, ez = (g.cx - g.half + (ec[o] + rng.random(o.sum())) * cell, g.cz - g.half + (er[o] + rng.random(o.sum())) * cell)
        far_off = tree.query(np.column_stack([ex, ez]))[0] > .6 if len(ex) else np.zeros(0, bool)
        bush = np.vstack([bush, np.column_stack([ex, ez, .28 + .5 * rng.random(len(ex)) ** 2])[far_off]])
    r, c = np.nonzero(grown | earth)
    w.data["verge"][ident] = dict(was=(r, c, K[r, c].copy(), C[r, c].copy()), bush=bush.astype(np.float32))
    K[grown], K[earth] = surface.SCRUB, surface.SOIL
    base = surface.ALBEDO[surface.SCRUB] if tone is None else tone[grown]
    C[grown] = (base * rng.normal(1, .06, grown.sum())[:, None]).astype(C.dtype)
    if tone is not None:
        C[earth] = (tone[earth] * rng.normal(1, .05, earth.sum())[:, None]).astype(C.dtype)
    log(f"  {grown.sum() * cell * cell:,.0f} m² of a cliff's top is green in this photo, {100 * share:.0f}% of what it sees of it")
    return True


def _earth(w, h: np.ndarray, at: np.ndarray, rock: np.ndarray, seen: np.ndarray, where, v: np.ndarray, leaf: np.ndarray, sun, cell: float) -> np.ndarray | None:
    """The colour of the bare ground up there, for every cell: against the stone below it, whose own colour is known, once the light that each of
    them stood in is taken off."""
    g, own = w.grids[0], w.data["colours"][0]
    stone = (w.data.get("stone") or {}).get("mean")
    if stone is None:
        k = own.shape[0] // h.shape[0]
        stone = np.median(own[::k, ::k][w.data["cliff"][0]], 0)
    f = ndimage.gaussian_filter(h, 1 / g.cell)
    gz, gx = np.gradient(f, g.cell)
    up = 1 / np.sqrt(1 + gx * gx + gz * gz)
    light = .15 + .2 * (1 + up)
    if sun is not None and sun[0] > 0:
        a, b = np.radians(sun[0]), np.radians(sun[1])
        light = light + np.maximum((-gx * np.sin(b) * np.cos(a) + np.sin(a) + gz * np.cos(b) * np.cos(a)) * up, 0)
    light = light.astype(np.float32)
    half = lambda q: np.median(q[(l := q @ LUMA) >= np.median(l)], 0)  # out of the cracks
    stood = half(rock / g.sample(light, at[:, 0], at[:, 1])[:, None])
    r, c = where
    k = own.shape[0] // h.shape[0]
    bare = v / light[r // k, c // k][:, None] * np.asarray(stone) / np.maximum(stood, 1e-3)
    m = leaf < .5
    if m.sum() < 200:
        return None
    usual = np.median(bare[m], 0)
    pick = np.zeros((*seen.shape, 3), np.float32)
    n = np.zeros(seen.shape, np.float32)
    pick[r[m], c[m]], n[r[m], c[m]] = np.log(np.clip(bare[m], usual / 3, usual * 3)), 1
    out = np.broadcast_to(np.log(usual).astype(np.float32), pick.shape).copy()
    for s in (12, 3, .6):
        d = ndimage.gaussian_filter(n, s / cell)
        few = .15 * float(d.max())
        for b in range(3):
            out[..., b] = (ndimage.gaussian_filter(pick[..., b], s / cell) + few * out[..., b]) / (d + few)
    return np.clip(np.exp(out), .01, .5)
