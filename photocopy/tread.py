"""The ground as the photo lays it: where the track runs, where the grass begins, sand and bare earth.

No map knows a farm track, a worn edge or a heap of rubble, and land cover comes in squares of ten metres. The photo shows them to the
decimetre for the first thirty metres or so, so what it shows there is burnt into the place's own ground, which then wears its own
fine texture and stays right from any side."""
from __future__ import annotations

import cv2
import numpy as np
from . import nd as ndimage

from . import parts, surface
from .dress import LUMA, linear

FAR = 45.0
WIDE = 80.0  # as far as a yard of gravel or a bare patch can still be told, seen from standing height
KEEP = (surface.BED, surface.ROOFTOP, surface.DECK, surface.PITCH, surface.COBBLE, surface.PAVING, surface.SNOW)  # better known than a photo can tell
GREEN = (surface.GRASS, surface.SCRUB, surface.FIELD, surface.FOREST)
SAID = {parts.ROAD: surface.ASPHALT, parts.EARTH: surface.SOIL, parts.GRASS: surface.GRASS, parts.SAND: surface.SAND, parts.ROCK: surface.ROCK}
BARE = (surface.SOIL, surface.GRAVEL, surface.ASPHALT, surface.SAND)


def undo(w, ident: str) -> None:
    was = w.data.setdefault("trodden", {}).pop(ident, None)
    if was is not None:
        r, c, k, v = was
        w.data["classes"][0][r, c] = k
        w.data["colours"][0][r, c] = v


def _behind(on: np.ndarray, eye: tuple[float, float], way: np.ndarray, cell: float) -> np.ndarray:
    """A track runs on under the photographer and out of the frame: carry the strip nearest the feet back along its own line."""
    r, c = np.nonzero(on)
    if len(r) < 40:
        return on
    d = np.column_stack([c - eye[1], r - eye[0]]) * cell
    ahead = d @ way
    side = d @ np.array([-way[1], way[0]])
    near = float(np.percentile(ahead, 2))
    strip = (ahead < near + 9) & (ahead > near)
    if near > 14 or strip.sum() < 30:
        return on
    rows = [(a, *np.percentile(side[(ahead >= a) & (ahead < a + 1.5)], (6, 94))) for a in np.arange(near, near + 8, 1.5) if ((ahead >= a) & (ahead < a + 1.5)).sum() > 6]
    if len(rows) < 4:
        return on
    a, lo, hi = np.array(rows).T
    wide = float(np.median(hi - lo))
    if wide > 9 or wide < .8 or np.ptp(ahead) < 1.8 * wide:  # a yard, or a scrap
        return on
    k, m = np.polyfit(a, (lo + hi) / 2, 1)
    if abs(k) > .6:
        return on
    R, C = np.mgrid[0:on.shape[0], 0:on.shape[1]]
    D = np.stack([C - eye[1], R - eye[0]], -1) * cell
    A, S = D @ way, D @ np.array([-way[1], way[0]])
    return on | ((A < near + 1) & (A > -24) & (np.abs(S - (k * A + m)) < wide / 2 + .25 * np.sin(A * 1.7) + .15 * np.sin(A * 4.1)))


def _told(light: np.ndarray, tell: np.ndarray, soft: np.ndarray) -> np.ndarray:
    """What the network calls earth beside a road is gravel, bare soil and dry grass in one: tell them apart by how far each has gone
    from the road's own gray toward the hue of what grows there. Both are read in this photo, so its light and its edit fall out."""
    road, grown, earth = tell == surface.ASPHALT, np.isin(tell, GREEN), tell == surface.SOIL
    if min(road.sum(), grown.sum(), earth.sum()) < 400:
        return tell
    hue = np.log(np.maximum(soft, 1e-4))
    hue -= (hue @ LUMA)[:, None]
    a, b = np.median(hue[road], 0), np.median(hue[grown], 0)
    much = float((b - a) @ (b - a))
    if much < .06:  # all one hue: a gray day, a black and white photo, red ground
        return tell
    t = (hue - a) @ (b - a) / much
    out = tell.copy()
    out[earth & (t < .38)] = surface.GRAVEL
    out[earth & (t > .66)] = surface.GRASS
    return out


def lay(w, ident: str, up: dict, image: np.ndarray, named, people: np.ndarray | None = None, log=print) -> bool:
    """Burn the ground near the camera into the place; returns whether anything changed."""
    undo(w, ident)
    if up is None or up.get("near") is None or named is None:
        return False
    g, K, C = w.grids[0], w.data["classes"][0], w.data["colours"][0]
    n = K.shape[0]
    cell = 2 * g.half / n
    q = np.where(up["lies"], up["near"], 0)
    h, wide = q.shape
    kind, sure = (cv2.resize(np.asarray(v, np.float32), (wide, h), interpolation=cv2.INTER_NEAREST) for v in named)
    ok = (q > 1 / WIDE) & (sure > .45)
    if people is not None:
        ok &= cv2.resize(ndimage.maximum_filter(people, 9).astype(np.float32), (wide, h)) < .2
    said = np.full(q.shape, 255, np.uint8)
    for a, b in SAID.items():
        said[kind == a] = b
    ok &= said < 255
    if ok.sum() < 1500:
        return False
    r, c = np.nonzero(ok)
    cam = up["camera"]
    R = cam.rays(np.column_stack([c + .5, r + .5]))
    P = cam.position + R * (1 / q[r, c] / (R @ -cam.rotation()[:, 2]))[:, None]
    whole = linear(cv2.resize(image, (wide, h), interpolation=cv2.INTER_AREA))
    light = whole[r, c]
    tell = _told(light, said[r, c], cv2.blur(whole, (7, 7))[r, c])
    near = q[r, c] > 1 / FAR
    # what the network calls a road or earth is told apart by its colour: a dirt road is warmer than the light on it
    grey = np.median(light[tell == surface.ASPHALT], 0) if (tell == surface.ASPHALT).sum() > 200 else None
    x, z = ((P[:, i] - m + g.half) / cell for i, m in ((0, g.cx), (2, g.cz)))
    inside = (x >= 2) & (z >= 2) & (x < n - 2) & (z < n - 2) & (near | np.isin(tell, (surface.SOIL, surface.GRAVEL, surface.SAND)))
    low = (tell == surface.GRASS) & (said[r, c] == surface.SOIL)  # so short that the network took it for earth
    x, z, tell, light, low = x[inside].astype(int), z[inside].astype(int), tell[inside], light[inside], low[inside]
    if len(x) < 40:
        return False
    pad = 60
    r0, r1, c0, c1 = max(0, z.min() - pad), min(n, z.max() + pad), max(0, x.min() - pad), min(n, x.max() + pad)
    shape = (r1 - r0, c1 - c0)
    kinds = sorted(set(tell.tolist()))

    def count(m: np.ndarray) -> np.ndarray:
        return np.bincount((z - r0)[m] * shape[1] + (x - c0)[m], minlength=shape[0] * shape[1]).reshape(shape).astype(np.float32)

    votes = np.stack([count(tell == k) for k in kinds])
    seen = ndimage.binary_closing(votes.sum(0) > 0, iterations=2)
    # rows far off fall more than a cell apart: let the votes spread to fill between them
    votes = np.stack([ndimage.gaussian_filter(v / np.maximum(votes.sum(0), 1), 1.0) for v in votes])
    new = np.array(kinds, np.uint8)[votes.argmax(0)]
    old = K[r0:r1, c0:c1]
    made = np.isin(old, (surface.ASPHALT, surface.GRAVEL)) | np.isin(old, KEEP)
    if grey is not None:
        # a road the map has is what the map says; one it has not is a dirt road if it is warm, gravel or worn tar if not
        warm = grey[0] / max(grey[2], 1e-4)
        green = light[np.isin(tell, GREEN)]
        base = 1.0 if len(green) < 200 else 1.15
        new[(new == surface.ASPHALT)] = surface.SOIL if warm > 1.35 * base else surface.GRAVEL
    new = ndimage.median_filter(new, 5)
    bare = np.isin(new, BARE) & seen
    p = cam.position
    eye = ((p[2] - g.cz + g.half) / cell - r0, (p[0] - g.cx + g.half) / cell - c0)
    a = np.radians(cam.yaw)
    grown = _behind(bare & ~made, eye, np.array([np.sin(a), -np.cos(a)]), cell)
    first = np.bincount(new[bare]).argmax() if bare.any() else surface.SOIL
    new = np.where(grown & ~bare, first, new)
    seen = seen | grown
    change = seen & ~made & (new != old) & ~(np.isin(new, GREEN) & np.isin(old, GREEN))
    short = ndimage.gaussian_filter(count(low), 1.0) > .5 * ndimage.gaussian_filter(count(np.isin(tell, GREEN)), 1.0)
    change |= seen & short & (new == surface.GRASS) & (old == surface.SCRUB)  # no brush where the photo has a strip of dry grass
    change = ndimage.binary_opening(change, iterations=1)
    # bare ground seen from above, of which a good part of what the photo sees is gravel, is a yard of it to its far end
    yards, many = ndimage.label(old == surface.SOIL)
    if many:
        much = np.bincount(yards[seen], minlength=many + 1)
        laid = np.bincount(yards[change & (new == surface.GRAVEL)], minlength=many + 1)
        yard = (laid > .2 * much) & (laid * cell**2 > 15)
        yard[0] = False
        new = np.where(yard[yards], surface.GRAVEL, new)
        change |= yard[yards]
    # the gravel the map or the picture from above has too, as pale as the photo has it, and what lies beyond the frame with it
    loose = (old == surface.GRAVEL) & ~change & (seen & (new == surface.GRAVEL)).any()
    R, Q = np.mgrid[0:shape[0], 0:shape[1]]
    loose &= np.hypot(R - eye[0], Q - eye[1]) * cell < WIDE
    if (change | loose).sum() * cell**2 < 3:
        return False
    new = np.where(loose, surface.GRAVEL, new)
    change |= loose
    rr, cc = np.nonzero(change)
    rr, cc = rr + r0, cc + c0
    # its colour: as much lighter and warmer than what stays as the photo has it
    stays = seen & ~change
    was_k, was_c = K[rr, cc].copy(), C[rr, cc].copy()
    at = np.zeros(shape, bool)
    at[:] = stays
    held = at[z - r0, x - c0] & (tell != surface.ASPHALT) & (K[z, x] != surface.ASPHALT)  # (how pale the tar has gone is read later, against this very ground)
    ref_photo = np.median(light[held], 0) if held.sum() > 300 else None
    ref_place = np.median(C[z[held], x[held]].astype(np.float32), 0) if held.sum() > 300 else None  # the same spots, each as often as the photo shows it
    for k in set(new[change].tolist()):
        m = new[rr - r0, cc - c0] == k
        v = surface.ALBEDO[k].copy()
        mine = (new[z - r0, x - c0] == k) & ~held
        if ref_photo is not None and mine.sum() > 200:
            much = float(ref_place.mean() * np.median(light[mine], 0).mean() / max(ref_photo.mean(), 1e-4) / v.mean())
            v = v * np.clip(np.sqrt(much), .6, 1.6)
            # its hue against that of the ground beside it, whose own is known: what the edit did to both falls out
            hue = np.log(np.maximum(ref_place * np.median(light[mine], 0) / np.maximum(ref_photo, 1e-4), 1e-4) / v)
            hue -= hue @ LUMA
            v = v * np.exp(np.clip(.7 * hue, -.35, .35))
        grain = np.random.default_rng(int(k)).normal(1, .05, m.sum())[:, None]
        C[rr[m], cc[m]] = (v * grain).astype(C.dtype)
    K[rr, cc] = new[change]
    w.data["trodden"][ident] = (rr, cc, was_k, was_c)
    names = np.bincount(new[change], minlength=16)
    log("  ground as the photo lays it: " + ", ".join(f"{names[i] * cell**2:.0f} m² of {surface.NAMES[i]}" for i in np.argsort(-names) if names[i] * cell**2 >= 3))
    return True
