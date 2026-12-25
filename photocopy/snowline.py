"""Where the snow lay on the mountains when a photo was taken, read off the photo itself.

A satellite's picture is of another week, and as a rule of another year: it has the high ground white all over where the photo shows bare
buttresses with snow in the gullies between. The photo is lined up with the land to a pixel or two, so each cell of a mountainside
it looks at can be asked how much of it was white. For the slopes it does not see, what it does see gives the rule: how the share goes with
the height, the steepness, the side the slope faces, and with how white the satellite had it."""

from __future__ import annotations

import cv2
import numpy as np
from . import nd as ndimage

from .surface import ALBEDO, GRASS, GRAVEL, ROCK, SCRUB, SNOW, SOIL, patchy

NEAR = 1500.0  # metres: closer than this the ground is unfold's and dress's to read
LEAST = 400  # cells
OPEN = (SOIL, GRASS, ROCK, GRAVEL, SCRUB, SNOW)
LUMA = np.array([.3, .6, .1], np.float32)


def _split(v: np.ndarray) -> tuple[float, float, float, float]:
    """The level that parts light from dark best (Otsu's), how much of all the difference that explains, and the middle of either side."""
    n, edge = np.histogram(v, 128)
    at = (edge[1:] + edge[:-1]) / 2
    a, m = np.cumsum(n) / n.sum(), np.cumsum(n * at) / n.sum()
    between = (m[-1] * a - m) ** 2 / np.maximum(a * (1 - a), 1e-6)
    i = int(between[:-1].argmax())
    cut = float(edge[i + 1])
    return cut, float(between[i] / max(v.var(), 1e-9)), float(np.median(v[v <= cut])), float(np.median(v[v > cut]))


def whiteness(image: np.ndarray, on: np.ndarray) -> np.ndarray | None:
    """How white each pixel is, 0 to 1, of a mountainside that has snow on it and rock between; None if the two can't be told apart. `on` is
    where the picture shows such ground. Haze lifts what is far, so each part of the picture is judged against its own surroundings
    as far as those have both."""
    import cv2
    v = np.sqrt(image[..., :3].astype(np.float32) / 255 @ LUMA)
    if on.sum() < LEAST:
        return None
    cut, told, dark, light = _split(v[on])
    if told < .68 or light < dark * 1.3 + .04:
        return None
    white = on & (v > cut)
    hue = np.ptp(image[..., :3].astype(np.float32), axis=-1) / np.maximum(image[..., :3].max(-1), 1)
    if np.median(hue[white]) > .3:  # sunlit straw or red rock
        return None
    size, low = max(image.shape) / 16 / 4, lambda a: cv2.resize(a.astype(np.float32), (image.shape[1] // 4, image.shape[0] // 4), interpolation=cv2.INTER_AREA)
    blur = lambda a: cv2.GaussianBlur(low(a), (0, 0), size)
    up = lambda a: cv2.resize(a, (image.shape[1], image.shape[0]))
    all_, apart = np.maximum(blur(on), 1e-4), light - dark
    level = np.full(v.shape, cut, np.float32)
    for _ in range(5):
        w = blur(on & (v > level))
        hi, lo = blur(np.where(on & (v > level), v, 0)) / np.maximum(w, 1e-4), blur(np.where(on & (v <= level), v, 0)) / np.maximum(all_ - w, 1e-4)
        sure = np.clip((hi - lo) / apart * 2.5 - 1, 0, 1) * np.clip(np.minimum(w, all_ - w) / all_ * 12 - .2, 0, 1)  # as far as both are there
        level = up(sure * (hi + lo) / 2 + (1 - sure) * cut)
    return np.clip((v - level) / (.45 * apart) + .5, 0, 1)


def _lay_of(w, r: int) -> np.ndarray:
    """What decides whether snow stays, for each cell of a ring: a row of numbers for each."""
    g, y = w.grids[r], w.ground[r]
    dz, dx = np.gradient(ndimage.gaussian_filter(y, .7), g.cell)
    steep = np.hypot(dx, dz)
    south, west = -dz / np.maximum(np.hypot(steep, 1), 1), dx / np.maximum(np.hypot(steep, 1), 1)
    hollow = (ndimage.gaussian_filter(y, 3) - y) / g.cell
    up = y / 1000
    return np.stack([np.ones_like(y), up, up * up, np.minimum(steep, 3), np.minimum(steep, 3) ** 2, south, west, np.clip(hollow, -1.5, 1.5)], -1).astype(np.float32)


def _melted(w, image: np.ndarray, seen: dict, on: np.ndarray) -> bool:
    """Whether the ground that a satellite had under snow is no lighter in a photo than the bare rock beside it: by then it had gone."""
    v = np.sqrt(image[..., :3].astype(np.float32) / 255 @ LUMA)
    white, bare = [], []
    for r, (i, q, _, _) in seen.items():
        k, x, y = w.data["classes"][r].ravel()[i], q[:, 0].astype(int), q[:, 1].astype(int)
        there = on[y, x]
        white.append(v[y, x][there & (k == SNOW)])
        bare.append(v[y, x][there & np.isin(k, (ROCK, GRAVEL))])
    white, bare = np.concatenate(white), np.concatenate(bare)
    if min(len(white), len(bare)) < LEAST / 4 or np.subtract(*np.percentile(bare, [90, 10])) < .12 * np.median(bare):  # (all of one shade is haze, or snow from top to foot)
        return False
    return np.median(white) < 1.12 * np.median(bare) and np.percentile(white, 90) < 1.12 * np.percentile(bare, 90)


def read(w, camera, image: np.ndarray, people: np.ndarray | None = None, free: np.ndarray | None = None) -> dict | None:
    """The share of each cell that is snow, by ring, from one photo; None where it has nothing to say. `free` is how
    near what each pixel shows is, one over metres (unfold.py): a tree in front of a mountain is no rock on it."""
    import cv2

    from . import sight
    h, wd = image.shape[:2]
    c = camera.scaled(wd)
    say, rows, vals = {}, [], []
    snowy = [r for r in range(1, min(len(w.grids), 3)) if w.data["sats"][r] is not None and (w.data["classes"][r] == SNOW).sum() >= 40]
    if not snowy:
        return None
    doc = patchy(w)
    if doc is None:
        return None
    grey = float(np.array(doc["bare"]) @ LUMA)
    low = min(float(np.percentile(w.ground[r][w.data["classes"][r] == SNOW], 4)) for r in snowy) - 250
    free = np.ones((h, wd), bool) if free is None else cv2.resize(free.astype(np.float32), (wd, h)) < 1 / 500
    if people is not None:
        free &= ~ndimage.binary_dilation(cv2.resize(people.astype(np.float32), (wd, h)) > .1, iterations=2)
    half = c.hfov / 2 + 3
    fans = [sight.fan(w, c.position, c.yaw - half, c.yaw + half, .04, 60000, what, start) for what, start in (("ground", 30.), ("top", 400.))]
    seen = {}
    for r in snowy:
        g, y, k = w.grids[r], w.ground[r], w.data["classes"][r]
        Z, X = np.mgrid[0:g.n, 0:g.n]
        X, Z = g.cx - g.half + (X + .5) * g.cell, g.cz - g.half + (Z + .5) * g.cell
        zone = np.isin(k, OPEN) & (y > low)
        far = np.hypot(X - c.x, Z - c.z)
        i = np.flatnonzero(zone & (far > NEAR) & (far < 45000))
        P = np.column_stack([X.ravel()[i], y.ravel()[i], Z.ravel()[i]])
        q, d = c.project(P)
        ok = (d > 0) & (q[:, 0] > 1) & (q[:, 1] > 1) & (q[:, 0] < wd - 2) & (q[:, 1] < h - 2)
        i, P, q, d = i[ok], P[ok], q[ok], d[ok]
        dz, dx = np.gradient(y, g.cell)
        N = np.column_stack([-dx.ravel()[i], np.ones(len(i)), -dz.ravel()[i]])
        N /= np.linalg.norm(N, axis=1, keepdims=True)
        see = c.position - P
        ok = ((N * see).sum(1) > .06 * np.linalg.norm(see, axis=1)) & fans[0].sees(P, .03) & fans[1].sees(P, .03) & free[q[:, 1].astype(int), q[:, 0].astype(int)]
        seen[r] = i[ok], q[ok], d[ok], zone
    on = np.zeros((h, wd), bool)
    for r, (i, q, d, _) in seen.items():
        on[q[:, 1].astype(int), q[:, 0].astype(int)] = True
    wide = int(np.ceil(max((w.grids[r].cell * h / 2 / np.tan(np.radians(c.vfov) / 2) / np.median(d) for r, (i, q, d, _) in seen.items() if len(i)), default=1)))
    on = ndimage.binary_closing(np.pad(on, 2 * wide), np.ones((2 * wide + 1,) * 2))[2 * wide:-2 * wide, 2 * wide:-2 * wide]
    on = cv2.erode(on.astype(np.uint8), np.ones((2 * round(wd / 700) + 1,) * 2), borderValue=1).astype(bool) & free  # (the sky shines over the edge)
    gone = lambda: dict(share={r: np.where(q[3], 0, 255).astype(np.uint8) for r, q in seen.items()}, cells=int(sum(len(q[0]) for q in seen.values())), fit=1.0, mean=0.0) if _melted(w, image, seen, on) else None
    white = whiteness(image, on)
    if white is None:
        return gone()
    for r, (i, q, d, zone) in seen.items():
        if len(i) < LEAST:
            continue
        px = float(w.grids[r].cell * h / 2 / np.tan(np.radians(c.vfov) / 2) / np.median(d))
        a = cv2.blur(np.where(on, white, 0).astype(np.float32), (max(1, round(px)),) * 2), cv2.blur(on.astype(np.float32), (max(1, round(px)),) * 2)
        v, n = ((a[0] / np.maximum(a[1], 1e-3))[at := (q[:, 1].astype(int), q[:, 0].astype(int))], a[1][at])
        i, v = i[n > .3], v[n > .3]
        # the satellite's own share of snow, and by how much it is out
        had = np.clip((w.data["colours"][r] @ LUMA - grey) / (doc["full"] - grey), 0, 1).astype(np.float32)
        L = _lay_of(w, r)
        L = np.concatenate([L, had[..., None], L[..., 3:4] * had[..., None]], -1)
        A = L.reshape(-1, L.shape[-1])[i]
        rule = np.linalg.solve(A.T @ A + np.diag(np.full(A.shape[1], len(A) * 1e-4)), A.T @ (v - had.ravel()[i]))
        guess = np.clip(had + L @ rule, 0, np.minimum(1, 1.5 * had + .1))  # (where it saw none at all, there is none behind the ridge either)
        fit = float(np.corrcoef(guess.ravel()[i], v)[0, 1])
        # what the slope just beside does says more than the rule
        own, n = np.zeros(zone.shape, np.float32), np.zeros(zone.shape, np.float32)
        own.ravel()[i], n.ravel()[i] = v - guess.ravel()[i], 1
        by = ndimage.gaussian_filter(n, 4)
        share = np.clip(guess + ndimage.gaussian_filter(own, 4) / (by + .05), 0, 1)
        share.ravel()[i] = v
        say[r] = np.where(zone, np.rint(share * 254), 255).astype(np.uint8)
        rows.append(len(i)), vals.append((fit, float(v.mean())))
    if vals and max(f for f, _ in vals) < .4:  # snow keeps to the heights and out of the walls: light that does not is something else
        return gone()
    return dict(share=say, cells=int(sum(rows)), fit=max(f for f, _ in vals), mean=float(np.average([m for _, m in vals], weights=rows))) if say else None


def _swap(w, laid: dict) -> dict:
    """Put these cells in, and give back what was there."""
    out = {}
    for r, (i, c, k) in laid.items():
        C, K = w.data["colours"][r].reshape(-1, 3), w.data["classes"][r].reshape(-1)
        out[r] = i, C[i].copy(), K[i].copy()
        C[i], K[i] = c, k
    return out


def lay(w, say: dict) -> dict:
    """Put the snow of a world where a photo has it. Gives back what lay there."""
    doc = patchy(w)
    bare, new = np.array(doc["bare"], np.float32), {}
    pale = ALBEDO[SNOW] / (ALBEDO[SNOW] @ LUMA) * doc["full"]
    for r, share in say["share"].items():
        i = np.flatnonzero(share < 255)
        c, k, s = w.data["colours"][r].reshape(-1, 3)[i], w.data["classes"][r].reshape(-1)[i], share.ravel()[i].astype(np.float32) / 254
        # what was seen of the ground itself stays, but for the white in it
        base = np.where(((k == SNOW) | (c @ LUMA > .8 * doc["full"]))[:, None], bare, c)
        new[r] = i, base + s[:, None] * (pale - base), np.where(s > .5, SNOW, np.where(k == SNOW, ROCK, k)).astype(k.dtype)
    return _swap(w, new)


def settle(w, ident: str, hours: float, camera=None, image: np.ndarray | None = None, people: np.ndarray | None = None, free: np.ndarray | None = None) -> tuple[bool, dict | None]:
    """Let one photo say where the snow lies, if it can. One day's snow lies in a world: that of the photo taken nearest to the
    world's own hour, `hours` from it. Gives whether anything has changed, and what was read."""
    had = w.data.get("snowed")
    if had and had["photo"] != ident and had["hours"] <= hours:
        return False, None
    before = _swap(w, had["was"]) if had else None  # it is read against the satellite's, and not against another photo's
    say = None if camera is None else read(w, camera, image, people, free)
    if say is None:
        if had and had["photo"] != ident:
            _swap(w, before)
            return False, None
        w.data.pop("snowed", None)
        return bool(had), None
    w.data["snowed"] = dict(photo=ident, hours=hours, was=lay(w, say))
    return True, say


def lying(image: np.ndarray, likely: np.ndarray, people: np.ndarray | None = None) -> tuple[np.ndarray, float, float]:
    """Snow on the ground at the photographer's feet and round about: where in the picture it lies, how much of the open ground it covers, and how much of the picture that ground is.
    A weather record speaks for ten kilometres, and by the sea it has two centimetres on a day when the lighthouse stands deep in it."""
    from . import parts
    h, w = image.shape[:2]
    k = cv2.resize(likely.argmax(-1).astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST)
    lab = cv2.cvtColor(image, cv2.COLOR_RGB2LAB).astype(np.float32)
    light, a, b = lab[..., 0] / 2.55, lab[..., 1] - 128, lab[..., 2] - 128
    open_ = ~np.isin(k, (parts.SKY, parts.WATER, parts.HOUSE, parts.TREE, parts.BUSH, parts.PERSON, parts.CAR))
    if people is not None:
        open_ &= cv2.resize(np.asarray(people, np.float32), (w, h)) < .3
    top = float(np.percentile(light, 98))  # white in the sun; in the shade it is blue and half as bright, and never brown
    white = (light > .66 * top) & (light > 48) & (b < 9) & (np.abs(a) < 13) | (light > .5 * top) & (light > 40) & (b < -3) & (np.abs(a) < 10)
    white = cv2.medianBlur((white & (open_ | (k != parts.SKY) & (k != parts.WATER))).astype(np.uint8), 5) > 0
    n = float(open_.sum())
    return white, float((white & open_).sum()) / max(n, 1), n / open_.size


def told(w, image: np.ndarray, likely: np.ndarray, people: np.ndarray | None = None) -> tuple[float | None, np.ndarray | None]:
    """How deep the snow has to lie for the world to look as its photo does (None: as the weather record has it), and where the photo shows it."""
    air = w.data.get("weather") or {}
    deep, warm = air.get("snow_depth"), air.get("temperature_2m")
    if deep is None or warm is None:
        return None, None
    white, share, much = lying(image, likely, people)
    if much < .1:
        return None, None
    if share > .6 and warm < 5:
        return (None if deep >= .05 else .15), white
    return (0.0 if share < .02 and much > .25 and deep >= .05 else None), None
