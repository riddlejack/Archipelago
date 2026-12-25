"""What a photo shows of the buildings in it: the colour of each front, its windows, its cornice, and which are not there.

The map says where a wall stands and how tall it is, and the solved camera says where that wall lies in the photo. So each
front can be laid flat, as if seen square on, and measured. A regular run of windows is looked for by trying every spacing;
the wall's colour is what is left between them. All of it is a measurement with a weight, and `told` lets a building take
only what the photo is sure of. What no photo sees keeps the guess its region gives it (facades.py).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import cv2
import numpy as np
import shapely
from . import nd as ndimage

from . import dress
from . import facades as fa
from .camera import Camera

REACH = 260.0  # metres; past this a front is a smudge
FINE = 12  # samples a metre
KEPT = 5.0  # pixels of the photo to a metre of wall: from here up the front keeps the photo itself (viewer/src/photo.ts, CLEAR)
WINDOW = .45  # how much more than the wall round it a spot has to look like a window to be counted as one
LUMA = np.array([.3, .6, .1])
SKYLIGHT = np.array([.86, 1.0, 1.22])


@dataclass
class Wall:
    key: str
    p: np.ndarray  # its left and right foot, seen from the street
    q: np.ndarray
    n: np.ndarray  # outward
    foot: float
    h: float
    top: float = 0.0  # the highest thing on the building, where that is a storey or two above this wall: a tower set back from it

    @property
    def long(self) -> float:
        return float(np.hypot(*(self.q - self.p)))

    def points(self, x: np.ndarray, y: np.ndarray) -> np.ndarray:
        """World points x metres along it and y above its foot."""
        d = (self.q - self.p) / self.long
        return np.stack([self.p[0] + d[0] * x, self.foot + y, self.p[1] + d[1] * x], -1)


def walls(w, cam: Camera, reach: float = REACH) -> list[Wall]:
    """Every wall that turns its face to the camera."""
    eye, out = np.array([cam.x, cam.z]), []
    highest = {s[0]: s[7] for s in w.data["buildings"]["spans"]} if w.data.get("buildings") else {}
    for (poly, h, near), key in zip(w.data["footprints"], w.data["footprint_keys"]):
        if "/" in key:  # steps, statues: put there by us, with no front to read
            continue
        if poly.is_empty or shapely.distance(poly, shapely.Point(eye)) > reach or poly.contains(shapely.Point(eye)):
            continue
        r = np.asarray(shapely.geometry.polygon.orient(poly.simplify(0.6)).exterior.coords)[:-1]  # anticlockwise in (x, z)
        foot = float(np.median(w.height(r[:, 0], r[:, 1])))
        top = float(highest.get(key, -1e9)) - foot
        for p, q in zip(r, np.roll(r, -1, 0)):
            L = float(np.hypot(*(q - p)))
            if L < 0.3:
                continue
            n = np.array([q[1] - p[1], p[0] - q[0]]) / L
            if np.dot(eye - p, n) > 0.2:
                out.append(Wall(key, q, p, n, foot, float(h), top if top > h + 7 else float(h)))
    return out


def _clip(P: np.ndarray, cam: Camera) -> np.ndarray | None:
    """A polygon of the world in the photo's pixels, cut off where it passes the camera."""
    v, out = (P - cam.position) @ cam.rotation(), []
    for a, b in zip(v, np.roll(v, -1, 0)):
        s, t = -a[2] - 0.3, -b[2] - 0.3
        if s > 0:
            out.append(a)
        if s * t < 0:
            out.append(a + (b - a) * s / (s - t))
    if len(out) < 3:
        return None
    o = np.array(out)
    return np.column_stack([cam.cx + cam.f * o[:, 0] / -o[:, 2], cam.cy - cam.f * o[:, 1] / -o[:, 2]])


def shown(W: list[Wall], cam: Camera, wide: int = 800) -> tuple[np.ndarray, Camera]:
    """Which wall each pixel of a small picture shows, by the map alone; -1 for none. Painted far to near."""
    c = cam.scaled(wide)
    m = np.full((round(c.height), round(c.width)), -1, np.int32)
    far = [float(np.hypot(*((a.p + a.q) / 2 - (c.x, c.z)))) for a in W]
    for i in np.argsort(far)[::-1]:
        a = W[i]
        px = _clip(a.points(np.array([0, a.long, a.long, 0]), np.array([-1, -1, a.h, a.h])), c)
        if px is not None:
            cv2.fillPoly(m, [np.clip(px, -30000, 30000).round().astype(np.int32)], int(i))
    return m, c


def flat(image: np.ndarray, cam: Camera, a: Wall, over: float = 2.5) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The wall seen square on, FINE samples a metre and `over` metres past its top; where each sample came from; which are in the frame."""
    k = 2 * FINE
    x, y = (np.arange(max(1, round(a.long * k))) + 0.5) / k, a.h + over - (np.arange(max(1, round((a.h + over) * k))) + 0.5) / k
    X, Y = np.meshgrid(x[:len(x) // 2 * 2], y[:len(y) // 2 * 2])
    px, d = cam.project(a.points(X.ravel(), Y.ravel()))
    px = np.where(d[:, None] > 0.3, px, -1e4).reshape(*X.shape, 2).astype(np.float32)
    got = cv2.remap(image, px[..., 0] - 0.5, px[..., 1] - 0.5, cv2.INTER_LINEAR)
    half = (X.shape[1] // 2, X.shape[0] // 2)
    at = cv2.resize(px, half, interpolation=cv2.INTER_AREA)
    ok = (at[..., 0] > 2) & (at[..., 1] > 2) & (at[..., 0] < cam.width - 2) & (at[..., 1] < cam.height - 2)
    return cv2.resize(got, half, interpolation=cv2.INTER_AREA), at, ok


def windows(f: np.ndarray, ok: np.ndarray, h: float, over: float = 2.5) -> dict | None:
    """The windows of a flattened wall `h` metres tall, `f` its colours and `ok` what of it can be seen: how many to a floor, where, and how sure.

    A window has two upright sides that run unbroken from sill to lintel, a sill and a lintel as wide as itself, and is of another
    colour than the wall on both sides of it. So every spot of the wall is asked how much it looks like one, against the rest of its
    own storey, as low floors lie in the dark; and then every regular grid is laid on the answers. Fire escapes, wires and
    the joints between houses look like a window here and there, but never in every place of a grid."""
    H, wide = ok.shape
    up = h + over - (np.arange(H) + 0.5) / FINE
    o = (ok & (up[:, None] < h + 0.1)).astype(np.float32)
    c = np.flatnonzero(o.sum(0) > 2.5 * FINE)
    if len(c) < 2.4 * FINE:
        return None
    c0, c1 = int(c[0]), int(c[-1]) + 1
    whole = c1 - c0 > wide - 0.6 * FINE  # from one end of the house to the other
    f, o = f[:, c0:c1], o[:, c0:c1]
    W, long = c1 - c0, (c1 - c0) / FINE
    L = _lab(f.reshape(-1, 3)).reshape(f.shape)
    L[..., 0] = np.log(np.maximum(L[..., 0], 0) + 6) * 22
    soft = 1.6 * FINE
    D = (L - cv2.GaussianBlur(L * o[..., None], (0, 0), soft) / np.maximum(cv2.GaussianBlur(o, (0, 0), soft), 1e-3)[..., None]) * np.float32([1, .8, .8]) * o[..., None]
    q, clear = cv2.GaussianBlur(L, (0, 0), .8), cv2.erode(o, np.ones((3, 3)))[..., None]
    gx, gy = (cv2.Sobel(q, cv2.CV_32F, *d, ksize=3) / 8 * clear for d in ((1, 0), (0, 1)))

    def box(a, w, t):
        return cv2.blur(a, (max(1, round(w * FINE)), max(1, round(t * FINE))), borderType=cv2.BORDER_CONSTANT)

    def moved(a, x, y=0.0):
        return cv2.warpAffine(a, np.float32([[1, 0, -x * FINE], [0, 1, -y * FINE]]), (W, H))

    def storey(a):
        return cv2.boxFilter((a * o).astype(np.float32), -1, (2 * W + 1, 2 * FINE + 1), normalize=False, borderType=cv2.BORDER_CONSTANT)[:, :1]
    seen = np.maximum(storey(np.ones_like(o)), 1)

    def rare(a):  # against the rest of the two metres it is in
        m = storey(a) / seen
        return np.clip((a - m) / np.sqrt(np.maximum(storey(a * a) / seen - m * m, 1e-3)), -2, 2.5)
    x0, best = np.arange(W), None
    shapes = []  # of windows, with what the wall looks like as one of them, and how plain that is to the eye
    for wh in (1.4, 1.7, 2.0, 2.3):
        E = cv2.dilate(np.linalg.norm(box(gx, 1 / FINE, wh), axis=2), np.ones((1, 3)))
        for ww in (.8, .95, 1.1, 1.3, 1.55):
            sides = np.sqrt(moved(E, ww / 2) * moved(E, -ww / 2))
            Y = cv2.dilate(np.linalg.norm(box(gy, ww, 1 / FINE), axis=2), np.ones((3, 1)))
            ends = np.sqrt(moved(Y, 0, wh / 2) * moved(Y, 0, -wh / 2))
            beside = box(D, .35, wh * .85)
            apart = np.linalg.norm(box(D, ww * .85, wh * .85) - (moved(beside, -ww / 2 - .25) + moved(beside, ww / 2 + .25)) / 2, axis=2)
            like = .45 * rare(sides) + .2 * rare(ends) + .35 * rare(apart)
            shapes.append((ww, wh, np.where(box(o, ww, wh) > .75, like, np.nan), apart))
    # every way the floors may lie
    ways, P = [], []
    for n, (ww, wh, S, _) in enumerate(shapes):
        for fh in np.arange(2.7, 4.2, .1):
            if wh > .72 * fh:
                continue
            for low in np.arange(0, fh, .15):
                m = low + fh * np.arange(int(h / fh) + 2)
                m = m[(m - wh / 2 > .3) & (m + wh / 2 < h - .2)]
                R = S[np.clip(np.round((h + over - m) * FINE - .5).astype(int), 0, H - 1)]
                R = R[np.isfinite(R).mean(1) > .4]
                if len(R) < 2:
                    continue
                k = np.isfinite(R).sum(0)
                P.append(np.where(k >= max(2, .6 * len(R)), np.nansum(R, 0) / np.maximum(k, 1), np.nan))
                # few windows are far from a metre by a metre eighty, few floors from three and a quarter, and few top floors have a blind strip over them
                usual = -.5 * (math.log(ww / 1.05) / .35) ** 2 - .5 * (math.log(wh / 1.8) / .3) ** 2 - .5 * ((fh - 3.25) / .45) ** 2 - .5 * (max(h - m[-1] - wh / 2 - 1.6, 0) / 1.5) ** 2
                ways.append((n, ww, wh, fh, m, .35 * usual, math.sqrt(min(len(R), 5))))
    if not ways:
        return None
    P = np.nan_to_num(np.array(P, np.float32), nan=WINDOW)  # what cannot be seen speaks neither for nor against
    size, usual, floors = np.array([w[1] for w in ways]), np.array([w[5] for w in ways]), np.array([w[6] for w in ways])
    for k in range(1, int(long / 1.45) + 2):
        for bay in np.arange(1.45, 4.2, .08) if k > 1 else (0.0,):
            free = long - (k - 1) * bay  # of wall outside the first and the last
            if free < 1.0 or free > (2 * bay + .6 if k > 1 else 5):
                continue
            first = np.arange(max(.5, free / 2 - .7), min(free - .5, free / 2 + .7) + .01, .09)
            if not len(first):
                continue
            v = P[:, np.clip(((first[:, None] + np.arange(k) * bay) * FINE).astype(int), 0, W - 1)]  # way, first, window
            mean = v.mean(2)
            s = (mean - WINDOW) * math.sqrt(k) + .4 * (v.min(2) - mean)
            edge = np.maximum(first, free - first)
            s -= np.maximum(edge - (.8 * bay if k > 1 else 2.0), 0) * (.6 if k > 1 else 1.2)
            s -= .075 * ((bay - 2.2) / .6) ** 2 if k > 1 else 0
            if whole:  # most fronts are the same from left to right
                s -= .37 * (first - free / 2) ** 2
            t = s * floors[:, None] + usual[:, None]
            t[(size[:, None] / 2 + .12 > np.minimum(first, free - first)) | (k > 1) & (size[:, None] > .68 * bay)] = -np.inf
            i, j = np.unravel_index(t.argmax(), t.shape)
            if best is None or t[i, j] > best[0]:
                best = float(t[i, j]), i, first[j] + np.arange(k) * bay, float(bay), float(mean[i, j]), float(v[i, j].min())
    if best is None:
        return None
    _, i, cols, bay, like, least = best
    n, ww, wh, fh, rows, _, _ = ways[i]
    r = np.clip(np.round((h + over - rows) * FINE - .5).astype(int), 0, H - 1)
    A = np.where(np.isfinite(shapes[n][2]), shapes[n][3], np.nan)[np.ix_(r, np.clip((cols * FINE).astype(int), 0, W - 1))]
    plain = float(np.nanmedian(A)) if np.isfinite(A).any() else 0.0
    k = len(cols)
    if k > 1 and whole:  # one cut in two by the joint between two houses, as the map has it, is still one
        k += max(0, int((long - (k - 1) * bay) / bay - .8))
    mask = np.zeros((H, wide), bool)
    for x in cols + c0 / FINE:
        for y in rows:
            mask[max(round((h + over - y - wh / 2) * FINE), 0):round((h + over - y + wh / 2) * FINE), max(round((x - ww / 2) * FINE), 0):round((x + ww / 2) * FINE)] = True
    return dict(bay=bay or long, ww=float(ww), fh=float(fh), wh=float(wh), bays=k if whole else 0, cols=len(cols), left=float(cols[0] + c0 / FINE), rows=[round(float(y), 2) for y in rows],
                like=like, least=least, plain=plain, mask=mask)


def sure_of(g: dict) -> bool:
    """Noise gives a grid as well, but a faint one: hardly any blank wall gets as far as either of these."""
    if g["cols"] < 2:
        return g["bays"] == 1 and g["bay"] < 6.5 and g["like"] > 1.5 and g["plain"] > 5
    return g["like"] > 1.05 and g["least"] > 0.4 and g["plain"] > 4


def _counted(g: dict, a: Wall) -> dict:
    """What a building is told of its windows. `head` is how high over its foot the top ones end, `floors` how many storeys of
    them there are over the ground floor, and `bays` how many stand side by side on the wall from `front`'s first x, z to its last."""
    head = g["rows"][-1] + g["wh"] / 2
    t = dict(bay=g["bay"], ww=g["ww"], fh=g["fh"], wh=g["wh"], head=head, floors=1 + max(0, int((head - g["wh"] - 2.6) / g["fh"])))
    if g["bays"]:
        t |= dict(bays=g["bays"], front=[round(float(v), 2) for v in (*a.p, *a.q)])
    return {k: round(v, 3) if isinstance(v, float) else v for k, v in t.items()}


def _linear(rgb: np.ndarray) -> np.ndarray:
    v = np.asarray(rgb, np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def _lab(rgb: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(np.asarray(rgb, np.float32).reshape(1, -1, 3) / 255, cv2.COLOR_RGB2LAB)[0]


def _usual(rgb: np.ndarray) -> np.ndarray:
    """The colour most of these pixels are near: the middle of the fullest part, not of everything."""
    L = _lab(rgb)
    c = np.median(L, 0)
    for r in (28, 18, 12):
        near = np.linalg.norm(L - c, axis=1) < r
        if near.sum() < 20:
            break
        c = np.median(L[near], 0)
    return np.median(rgb[np.linalg.norm(L - c, axis=1) < 14], 0) if (np.linalg.norm(L - c, axis=1) < 14).sum() > 20 else np.median(rgb, 0)


def _paint(c: np.ndarray, rgb: np.ndarray) -> bool:
    """Whether this can be a wall: a tree or a hillside in front of one is green, a lake blue, and a muddle no colour at all."""
    L = _lab(c)[0]
    strong, hue = float(np.hypot(L[1], L[2])), math.degrees(math.atan2(L[2], L[1])) % 360
    return not (strong > 14 and 98 < hue < 200 or strong > 26 and 200 <= hue < 320) and (np.linalg.norm(_lab(rgb) - L, axis=1) < 16).mean() > 0.35


def whole_fronts(W: list[Wall], cam: Camera, image: np.ndarray, u: dict, who: np.ndarray) -> tuple[set, np.ndarray]:
    """The buildings whose real fronts the photo shows clean and whole, and which pixels of the photo's distances those are.

    A wall has one source. Half a photo on it, with a tree printed across and a torn edge where a neighbour stood in the way, is
    worse than none. So nearly all of a wall has to be in sight and found to lie where the map has the wall, with no leaves before
    it, for all but a little of what is seen of the building. Such a wall then gets the photo from edge to edge."""
    Q, c = u.get("built"), u["camera"]
    on = np.zeros(u["near"].shape if u.get("near") is not None else u["above"].shape, bool)
    if Q is None or u.get("walls") is None or u.get("near") is None:
        return set(), on
    ids, small = shown(W, cam)
    s, h, wide, by = small.width / cam.width, *image.shape[:2], {}
    for i in np.flatnonzero(np.bincount(ids[ids >= 0], minlength=len(W)) >= 250):
        a = W[i]
        away = float(np.hypot(*((a.p + a.q) / 2 - (cam.x, cam.z))))
        grain = cam.f / away * abs(np.dot((a.p + a.q) / 2 - (cam.x, cam.z), a.n)) / away
        if a.long < 2.5 or a.h < 5:  # of a shed there is little over the hedge and the parked cars
            continue
        f, at, ok = flat(image, cam, a)
        j = np.clip((at * s).astype(int), 0, (ids.shape[1] - 1, ids.shape[0] - 1))
        k = np.clip(at.astype(int), 0, (wide - 1, h - 1))
        mine = ok & (ids[j[..., 1], j[..., 0]] == i)
        X, Y = np.meshgrid((np.arange(f.shape[1]) + 0.5) / FINE, a.h + 2.5 - (np.arange(f.shape[0]) + 0.5) / FINE)
        px, d = c.project(a.points(X.ravel(), Y.ravel()))
        q = np.clip(px.astype(int), 0, (Q.shape[1] - 1, Q.shape[0] - 1))
        hold = (u["walls"][q[:, 1], q[:, 0]] & (np.abs(Q[q[:, 1], q[:, 0]] * d - 1) < 0.1)).reshape(mine.shape)
        L = _lab(f.reshape(-1, 3)).reshape(f.shape)
        hue = np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360
        leaf = cv2.blur(((hue > 98) & (hue < 200) & (np.hypot(L[..., 1], L[..., 2]) > 7)).astype(np.float32), (9, 9)) > 0.5
        b = slice(3 * FINE, max(f.shape[0] - 3 * FINE, round(4.5 * FINE)))  # not the eaves, nor the cars and hedges along its foot
        m = mine[b]
        n = int(m.sum())
        if n < FINE**2 or m.mean() < 0.65:  # one that a neighbour half hides has no say
            continue
        good = grain > KEPT and hold[b][m].mean() > 0.8 and leaf[b][m].mean() < 0.12 and (who[k[..., 1], k[..., 0]][b][m] > 0).mean() < 0.1
        by.setdefault(a.key, []).append((i, n * d.reshape(mine.shape)[b][m].mean() ** -2, good))
    whole = {key for key, some in by.items() if sum(v for _, v, good in some if good) > 0.7 * sum(v for _, v, _ in some)}
    ids, _ = shown(W, c, Q.shape[1])
    ids = np.pad(ids, ((0, max(0, Q.shape[0] - ids.shape[0])), (0, max(0, Q.shape[1] - ids.shape[1]))), constant_values=-1)[:Q.shape[0], :Q.shape[1]]
    keep = [i for key in whole for i, _, good in by[key] if good]
    on = np.isin(ids, keep) & (Q > 0) & (cv2.resize(who, Q.shape[::-1], interpolation=cv2.INTER_NEAREST) == 0)
    if u.get("above") is not None:
        on &= ~u["above"]
    return whole, on


def _cap(f: np.ndarray, ok: np.ndarray, sky: np.ndarray, wall: np.ndarray, head: int | None, top: int) -> np.ndarray | None:
    """The colour of the wall above its highest windows (from row `head` up; else just under its `top`), if it is clearly another
    than the wall's: a cornice, a parapet, a painted frieze."""
    if (ok & sky).sum() > 60:  # the last of the sky, that the network left along the roofs
        like = np.linalg.norm(_lab(f) - _lab(np.median(f[ok & sky], 0)), axis=1).reshape(sky.shape) < 7
        like[top + round(0.3 * FINE):] = False  # but white paint is not sky
        sky = sky | like
    b = head - round(0.35 * FINE) if head is not None else top + round(1.3 * FINE)
    band = slice(max(b - round(0.9 * FINE), 0), max(b, 0))
    got = f[band][(ok & ~sky)[band]]
    if len(got) < 40 or len(got) < 0.4 * f[band].shape[0] * f.shape[1]:
        return None
    c = _usual(got)
    return c if np.linalg.norm((_lab(c) - _lab(wall))[0] * (0.7, 1, 1)) > 11 else None


def read(w, cam: Camera, image: np.ndarray, u: dict | None = None, people: np.ndarray | None = None, sun: tuple[float, float] | None = None, old: bool = False, chart: dict | None = None) -> dict:
    """By building: `wall` and `trim` colours (linear, in plain light), its windows (_counted), a new `height`, `gone`, or `kept` where the
    photo itself is the front, fire escapes and all, and nothing is to be hung before it (whole_fronts, which also leaves its pixels in `u`).
    `image` is the photo with its lens's bending taken out, `cam` its camera, `u` what unfold.py made of it, `chart` how it has the colours of the ground against what they measure (dress.learn):
    a photo whose oranges were pushed pushes the oranges of its walls as well, and that much is taken off again."""
    cam = replace(cam.scaled(image.shape[1]), k1=0.0)
    W = walls(w, cam)
    if not W:
        return {}
    h, wide = image.shape[:2]

    def mask(m):
        return np.zeros((h, wide), np.uint8) if m is None else cv2.resize(m.astype(np.uint8), (wide, h), interpolation=cv2.INTER_NEAREST)
    above, who = mask(u and u.get("above")), mask(people)
    out: dict = {}
    for _ in range(6):  # behind one that has gone there may stand another
        T = [replace(a, h=a.top) for a in W] if old else W
        more = {k: t for k, t in _standing(w, T, *shown(T, cam), u, old).items() if k not in out}
        out |= more
        W = [replace(a, h=low, top=low) if (low := more.get(a.key, {}).get("height")) else a for a in W if not more.get(a.key, {}).get("gone")]
        if not more or not W:
            break
    if _trusted(u) or u is not None and u.get("walls") is not None:
        whole, u["fronts"] = whole_fronts(W, cam, image, u, who)
    else:
        whole = set()
    ids, small = shown(W, cam)
    seen, dark, s = [], [], small.width / wide
    light = None if sun is None or sun[0] < 3 else np.array([math.sin(math.radians(sun[1])), -math.cos(math.radians(sun[1]))]) * math.cos(math.radians(sun[0]))
    for i, n in enumerate(np.bincount(ids[ids >= 0], minlength=len(W))):
        a = W[i]
        if n < 250 or a.long < 2.5 or a.h < 3:
            continue
        away = float(np.hypot(*((a.p + a.q) / 2 - (cam.x, cam.z))))
        square = abs(np.dot((a.p + a.q) / 2 - (cam.x, cam.z), a.n)) / away
        grain = cam.f / away * square  # pixels a metre along it
        if grain < 3:
            continue
        f, at, ok = flat(image, cam, a)
        j = np.clip((at * s).astype(int), 0, (ids.shape[1] - 1, ids.shape[0] - 1))
        k = np.clip(at.astype(int), 0, (wide - 1, h - 1))
        over = round(2.5 * FINE)
        mine = ok & (ids[j[..., 1], j[..., 0]] == i)
        mine[:over + FINE] = ok[:over + FINE]  # it may stand taller than the map has it
        mine &= who[k[..., 1], k[..., 0]] == 0
        sky = above[k[..., 1], k[..., 0]] > 0
        if _trusted(u):  # nearer things the map has no word of hide a wall: trees, posts, buses. The depth network sees them
            from . import unfold
            Y, X = np.mgrid[0:f.shape[0], 0:f.shape[1]]
            P = a.points((X.ravel() + 0.5) / FINE, a.h + 2.5 - (Y.ravel() + 0.5) / FINE)
            mine &= ~unfold.seen_through(u, P, 0.55, before=True)[1].reshape(mine.shape)
        if u is not None and u.get("walls") is not None:  # and where the photo was found to lie on this very wall
            c = u["camera"]
            X, Y = np.meshgrid((np.arange(f.shape[1]) + 0.5) / FINE, a.h + 2.5 - (np.arange(f.shape[0]) + 0.5) / FINE)
            px, d = c.project(a.points(X.ravel(), Y.ravel()))
            q = np.clip(px.astype(int), 0, (u["built"].shape[1] - 1, u["built"].shape[0] - 1))
            hold = (u["walls"] & (u["built"] > 0))[q[:, 1], q[:, 0]] & (np.abs(u["built"][q[:, 1], q[:, 0]] * d - 1) < 0.1)
            mine[over + FINE:] &= hold.reshape(mine.shape)[over + FINE:]
        body = np.zeros_like(mine)
        body[over + round(1.4 * FINE):max(f.shape[0] - round(3.8 * FINE), over + round(2.5 * FINE))] = True
        body &= mine & ~sky
        if body.sum() < 10 * FINE**2:
            continue
        c = np.flatnonzero(body.sum(0) > FINE)
        if len(c) < FINE:
            continue
        r = np.flatnonzero(body[:, c].mean(1) > 0.3)
        if len(r) < FINE:
            continue
        r, c = slice(r[0], r[-1] + 1), slice(c[0], c[-1] + 1)
        g = windows(f, mine & ~sky, a.h) if grain >= 4.7 else None  # its colour carries further than its windows
        sure = g is not None and sure_of(g)
        between = f[body & ~g["mask"]] if sure else f[body]
        wall = _usual(between)
        if not _paint(wall, between) or _lab(wall)[0, 0] < 12:  # and what is black in a photo is a hole or deep shade, whatever its paint
            continue
        dark.append(np.percentile(_linear(f[body]), 1, axis=0))
        facing = 0.0 if light is None else max(0.0, float(np.dot(light, a.n)))
        seen.append(dict(key=a.key, far=grain < 7, area=float(body.sum()) / FINE**2, kept=a.key in whole, wall=wall, trim=_cap(f[:, c], mine[:, c], sky[:, c], wall, int(np.flatnonzero(g["mask"].any(1))[0]) if sure else None, over), facing=facing, grid=_counted(g, a) if sure else None))
    tall = {k: float(h) for (_, h, _), k in zip(w.data["footprints"], w.data["footprint_keys"])}
    for key, over in tops(w, W, cam, u).items():
        t = out.setdefault(key, {})
        # a flat roof is set right by moving the wall's top; a ridge is a thing of its own
        if key not in (w.data.get("footprint_laser") or ()) and 0.4 < abs(over) < 4 and not t and max(a.top - a.h for a in W if a.key == key) < 2.5 and tall[key] - over > 2.5:
            t["height"] = round(tall[key] - over, 2)
        elif not t:
            del out[key]
    if not seen:
        return out
    veil = np.min(dark, 0) * 0.8  # a lens lays a little of all the light in the frame over its darkest places
    lum = np.log([max(float(np.maximum(_linear(q["wall"]) - veil, 0) @ LUMA), 1e-4) for q in seen])
    lit, weight = np.array([q["facing"] for q in seen]), np.sqrt([q["area"] for q in seen])
    # fronts that face the same way share their light. How much stronger the sun is than the shade, the two kinds say together
    sunny, m = lit > 0.25, 0
    strong = math.log(5.0)
    if sunny.any() and not sunny.all():
        m = min(len({q["key"] for q, on in zip(seen, sunny) if on}), len({q["key"] for q, on in zip(seen, sunny) if not on}))
        strong = (strong + m * float(np.clip(np.average(lum[sunny], weights=weight[sunny]) - np.average(lum[~sunny], weights=weight[~sunny]), math.log(1.5), math.log(16)))) / (1 + m)
    E = np.log(1 + (math.exp(strong) - 1) * np.minimum(lit / max(float(lit[sunny].mean()) if sunny.any() else 1, 0.25), 1.3))
    # and what is left is the paint, as bright on the whole as this region's is
    usual = float(np.average(lum - E, weights=weight))
    settle = min(1.0, 0.55 + 0.08 * len({q["key"] for q in seen}))  # one front alone says little of how bright its paint is
    plain = _region(w)
    # behind a mountain the morning is blue for hours: where most fronts seem blue with the sun still low, it is that light
    bluish = lambda v: v[0] < .7 * v[2]
    early = sun is not None and (sun[0] < 10 or sun[0] < 28 and np.average([bluish(np.maximum(_linear(q["wall"]) - veil, 1e-4)) for q in seen], weights=weight) >= .5)
    for i in np.argsort(weight):
        q = seen[i]

        def paint(rgb, e=E[i], shade=m > 0 and not sunny[i]):
            v = np.maximum(_linear(rgb) - veil, 1e-4)
            if shade:  # only the blue of the sky falls there
                v = v / SKYLIGHT
            if chart:
                v = v * dress.unedited(chart, v)
            l = max(float(v @ LUMA), 1e-4)
            v = v / l * plain * math.exp((math.log(l) - e - usual) * settle)
            return np.maximum(v * min(1, 0.62 / float(v.max())), 0.012).round(4).tolist()
        got = paint(q["wall"])
        dim = q["far"] or m > 0 and not sunny[i] or early
        # blue from a long way off, in the shade or at sunrise is air and light more often than paint; and what is not blue in the photo itself
        # became so by taking the photographer's warm light off a wall that had none of it
        if bluish(got) and (dim or not bluish(np.maximum(_linear(q["wall"]) - veil, 1e-4))):
            continue
        t = out.setdefault(q["key"], {})
        t.update(wall=got, area=round(max(q["area"], t.get("area", 0)), 1))
        if q["kept"]:
            t["kept"] = True
        if q["trim"] is not None:
            trim = paint(q["trim"])
            if not dim or trim[0] >= 0.7 * trim[2]:
                t["trim"] = trim
        if q["grid"]:
            t.update(q["grid"])
    return out


def _trusted(u: dict | None) -> bool:
    """Whether the distances the network read are worth holding against the map's."""
    return u is not None and u.get("near") is not None and u.get("share", 0) > 0.3


def _standing(w, W: list[Wall], ids: np.ndarray, small: Camera, u: dict | None, old: bool) -> dict:
    """Buildings the photo sees over or straight through: lowered where their height was a guess, gone where nothing of them is left.
    An old photo may also take away what has been built since."""
    if u is None or u.get("above") is None:
        return {}
    from . import unfold
    sees = dict(u, free=np.where(u["above"], 0, u["free"] if _trusted(u) else 1e6).astype(np.float32))
    guessed = {s[0]: f[36] == 0 for s, f in zip(w.data["buildings"]["spans"], w.data["buildings"]["facts"])} if w.data.get("buildings") else {}
    out, by = {}, {}
    n = np.bincount(ids[ids >= 0], minlength=len(W))
    for i in np.flatnonzero(n >= 60):
        if old or guessed.get(W[i].key):
            by.setdefault(W[i].key, []).append(i)
    for key, some in by.items():
        tops, weight, bare = [], [], []
        for i in some:
            a, got = W[i], []
            x, y = np.linspace(0.02, 0.98, 32) * a.long, np.linspace(0.02, 0.99, 48) * a.h
            X, Y = np.meshgrid(x, y)
            P = a.points(X.ravel(), Y.ravel())
            inside, through = (v.reshape(X.shape) for v in unfold.seen_through(sees, P, 2.2))
            px, _ = small.project(P)
            j = np.clip(px.astype(int), 0, (ids.shape[1] - 1, ids.shape[0] - 1))
            mine = inside & (ids[j[:, 1], j[:, 0]] == i).reshape(X.shape)
            for c in range(len(x)):
                r = np.flatnonzero(mine[:, c])
                if len(r) < 3:
                    continue
                solid = r[~through[r, c]]
                top = float(y[solid[-1]]) if len(solid) else 0.0 if r[0] < 5 else float(y[r[0]])
                got.append((top if through[r[-1], c] else a.h, y[r[-1]] - top > max(3.0, min(0.15 * a.h, 0.6 * (y[r[-1]] - y[r[0]]))) and through[r[-1], c]))
            if got:
                tops += [g[0] for g in got]
                bare += [g[1] for g in got]
                weight += [n[i] / len(got)] * len(got)
        if len(tops) < 6:
            continue
        h, open_ = max(W[i].h for i in some), float(np.average(bare, weights=weight))
        if open_ < 0.5:
            continue
        o = np.argsort(tops)
        top = float(np.array(tops)[o][np.searchsorted(np.cumsum(np.array(weight)[o]), 0.75 * sum(weight))])
        if not guessed.get(key) or top < 2.5:
            out[key] = dict(gone=True)
        elif top < h - 1.5:
            out[key] = dict(height=round(top, 1))
    return out


def tops(w, W: list[Wall], cam: Camera, u: dict | None) -> dict:
    """By building: how many metres its roof stands above the one in the photo (below, if negative), where the photo shows both the wall and what is over it.
    The map's walls give the photo its distances (unfold.by_walls); going up a wall, the photo's reading leaves it at the real roof line."""
    if u is None or u.get("walls") is None:
        return {}
    Q, near, on, above, c = u["built"], u["read"], u["walls"], u["above"], u["camera"]
    ids, _ = shown(W, c, Q.shape[1])
    ids = ids[:Q.shape[0], :Q.shape[1]]
    found: dict = {}
    for i in np.unique(ids[ids >= 0]):
        a = W[i]
        m = (ids == i) & on
        xs = np.flatnonzero(m.sum(0) >= 12)
        for x in xs[::max(1, len(xs) // 60)]:
            foot = int(np.flatnonzero(m[:, x])[len(np.flatnonzero(m[:, x])) // 2])
            r = foot
            while r > 0 and Q[r - 1, x] > 0 and abs(Q[r - 1, x] / Q[r, x] - 1) < 0.05:
                r -= 1
            top = c.position + (v := c.rays(np.array([[x + 0.5, r + 0.5]]))[0]) / (Q[r, x] * float(v @ -c.rotation()[:, 2]))
            if abs(top[1] - a.foot - a.h) > 3:  # a front with a dome or a tower behind it has a height of its own
                continue
            s, q = foot, Q[foot, x]
            while s > 0 and not above[s - 1, x] and abs(near[s - 1, x] / (Q[s - 1, x] if s > r else q) - 1) < 0.25:
                s -= 1
                q = Q[s, x] if s >= r else q
            if min(r, s) > 3:
                found.setdefault(a.key, []).append((s - r) / c.f / Q[foot, x])
    out = {}
    for key, v in found.items():
        lo, mid, hi = np.percentile(v, [25, 50, 75])
        if len(v) >= 10 and hi - lo < 1.2:
            out[key] = float(mid)
    return out


def towers(w, u: dict | None) -> dict:
    """By building: how its tower stands in the photo, where the photo has it clear of what is behind: `side`, how wide its shaft is;
    `eave`, how high in the world the shaft ends and the spire begins; and `peak`, the tip of that. The map knows none of the three."""
    if u is None or (r := u.get("read") if u.get("read") is not None else u.get("near") if _trusted(u) else None) is None:
        return {}
    c, (h, wide), out = u["camera"], r.shape, {}
    fwd = -c.rotation()[:, 2]
    for key, some in (w.data.get("towers") or {}).items():
        for x, z, side, ang, eave, peak in some:
            base = float(w.height(x, z)[0])
            px, d = c.project(np.array([[x, y, z] for y in (base, eave, peak)]))
            far = float(d[1])
            if not 20 < far < 600 or side * c.f / far < 9 or not 0 <= px[1, 0] < wide:
                continue
            on = (r * far > 0.72) & (r * far < 1.45)
            row = lambda y: int(np.clip(round(y), 0, h - 1))
            guess, mid = side * c.f / far, px[1, 0]
            runs, at, lost = [], mid, 0  # from under its eave up: the stretch of pixels as far off as it is, that goes on from the last one
            start = row(px[1, 1] + 0.35 * (px[0, 1] - px[1, 1]))
            for y in range(start, -1, -1):
                k = int(round(np.clip(at, 0, wide - 1)))
                near = np.flatnonzero(on[y, max(k - round(guess * .6), 0):k + round(guess * .6) + 1])
                if not len(near):
                    lost += 1
                    if lost > 3:
                        break
                    continue
                k = max(k - round(guess * .6), 0) + int(near[np.argmin(np.abs(near - min(k, round(guess * .6))))])
                off = np.flatnonzero(~on[y, :k])
                a = off[-1] + 1 if len(off) else 0
                off = np.flatnonzero(~on[y, k:])
                b = k + off[0] if len(off) else wide
                lost = 0
                runs.append((y, a, b))
                if b - a < 2.2 * guess:
                    at = (a + b) / 2
            R = np.array(runs, float)
            if len(R) < 8 or R[-1, 0] < 3:  # its tip is not in the frame
                continue
            n = R[:, 2] - R[:, 1]
            free = n < 2.2 * guess
            first = len(n) - int(np.argmin(np.r_[free[::-1], False]))  # from here up it stands clear of the roofs
            R, n = R[first:], ndimage.median_filter(n[first:], 5)
            if len(n) < max(8, guess):
                continue
            shaft = float(np.median(n[:max(4, round(.25 * len(n)))]))
            under = np.flatnonzero(n > 0.92 * shaft)
            tip = len(n) - 1
            e = int(under[-1])
            # seen from a corner a square is wider than its side
            turn = math.atan2(z - c.z, x - c.x) - ang
            broad = shaft * far / c.f / (abs(math.cos(turn)) + abs(math.sin(turn)))
            if not 0.5 < broad / side < 1.8 or e < 0.3 * shaft:
                continue

            def up(i, nearer):
                v = c.rays(np.array([[(R[i, 1] + R[i, 2]) / 2, R[i, 0] + 0.5]]))[0]
                return float(c.y + v[1] * (far - nearer) / float(v @ fwd))
            y0, y1 = up(e, broad / 2), up(tip, 0.0)
            if y1 - y0 > 6.5 * broad or y0 - base < 1.2 * broad:
                continue
            out.setdefault(key, []).append([round(v, 2) for v in (x, z, broad, y0, max(y1, y0))])
    return out


def _region(w) -> float:
    """How much of the light an ordinary front of these parts gives back."""
    where = fa.region(w.place, w.frame.lat, w.frame.lon, w.origin_elevation)
    mix = [(fa.FAMILIES[n], q) for n, q in fa.MIX[where + "+"] + fa.MIX[where]]
    return math.exp(sum(q * np.mean([math.log(float(np.array(fa.linear(c)) @ LUMA)) for c in f.walls]) for f, q in mix) / sum(q for _, q in mix))


def merge(w) -> dict:
    """What all the photos say together: for each building the one that saw most of it."""
    out: dict = {}
    for one in w.data.get("fronts", {}).values():
        for key, t in one.items():
            if key not in out or t.get("area", 0) > out[key].get("area", 0):
                out[key] = {**out.get(key, {}), **t}
            else:
                out[key] = {**t, **out[key]}
    return out


def told(t: dict | None, f: fa.Family, where: str, tall: bool, year: int | None = None) -> fa.Family:
    """A building's family once the photo has had its say: the region's own that comes nearest, then the measured numbers."""
    if not t or "wall" not in t or f.wall != fa.PUNCHED:
        return f
    wall = np.array(t["wall"])
    lab = _lab(_srgb(wall))[0]
    warm, hue = float(np.hypot(lab[1], lab[2])), math.degrees(math.atan2(lab[2], lab[1]))
    brick = warm > 11 and 10 < hue < 82 and lab[0] < 80

    def far(g: fa.Family) -> float:
        d = min(np.linalg.norm((_lab(_srgb(np.array(fa.linear(c))))[0] - lab) * (0.6, 1, 1)) for c in g.walls) / 16
        d += 0.7 * (brick and g.skin in (fa.STUCCO, fa.CONCRETE)) + 0.7 * (warm < 6 and g.skin == fa.BRICK)
        d += 0.9 * (lab[0] > 62 and max(_lab(_srgb(np.array(fa.linear(c))))[0][0] for c in g.walls) < 60)  # bare timber goes grey, never as pale as plaster
        if "bay" in t:
            d += abs(math.log(g.bay / t["bay"])) / 0.35 + abs(math.log(g.ww / t["ww"])) / 0.5 + abs(math.log(g.fh / t["fh"])) / 0.3
        return d
    mix = [fa.FAMILIES[n] for n, _ in fa.standing(fa.MIX[where + "+" if tall else where], year)]
    if f.name in {g.name for g in mix}:
        best = min(mix, key=far)
        if far(best) < far(f) - 0.4:
            f = best
    f = replace(f, walls=(_hex(wall),))
    if "trim" in t:
        f = replace(f, trim=(_hex(np.array(t["trim"])),))
    if "bay" in t:
        f = replace(f, bay=t["bay"], ww=min(t["ww"], t["bay"] * 0.7), fh=t["fh"], wh=min(t["wh"], t["fh"] * 0.7), head=t.get("head", 0.0))
    if t.get("kept") and not t.get("told"):  # the photo itself is the front, fire escape and all: nothing made up is hung before it
        f = replace(f, escape=0.0, ac=False, shutters=0.0, balconies=0.0, projecting=0.0, stoop=0.0, surround=fa.NONE, band=0.0, brackets=False, cornice=(0.0, min(f.cornice[1], 0.5)))
    return f


def painted(t: dict | None, f: fa.Family) -> fa.Family:
    """A landmark keeps its make, and takes the colour of its stone from the photo: as warm and as bright as that is. Between
    green and purple stones hardly differ, and photos do, so there it is held to the line from white marble to brown sandstone."""
    if not t or "wall" not in t:
        return f
    v = np.array(t["wall"])
    warm = math.log(v[0] / v[2])
    if warm < 1.1:  # and no church is as blue as its shade at sunrise
        a = np.linspace(0, 0.45, 91)
        a = float(np.interp(max(warm, 0.05), np.log((1 + a) / (1 - 1.4 * a)), a))
        stone = np.array([1 + a, 1, 1 - 1.4 * a])
        v = stone * float(v @ LUMA) / float(stone @ LUMA)
    trim = np.minimum((v + float(v @ LUMA)) / 2 * 1.4, 0.74)  # dressed stone, washed whiter by the rain
    return replace(f, walls=(_hex(v),), trim=(_hex(trim),))


def _srgb(v: np.ndarray) -> np.ndarray:
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055).clip(0, 1) * 255


def _hex(v: np.ndarray) -> str:
    return "#" + "".join(f"{int(c + 0.5):02x}" for c in _srgb(v))
