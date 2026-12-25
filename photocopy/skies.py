"""The sky in a photo: which of it is cloud, how much light each piece holds, and what sort of cloud it is.

The viewer hangs the photo's own clouds back where the camera saw them and carries the same sort on all round.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from . import weave
from .camera import Camera

WIDE = 1024  # pixels across the picture of the clouds
PAINT = 2048  # and of the sky's own colours
NIGHT = -9.0  # how high the sun is when nothing in the sky is lit by it any more


@dataclass
class Sky:
    kind: str  # heap: fair-weather cumulus | sheet: a layer | flock: small high dapples | veil: thin ice only | night: not told | dusk: only a scrap of it was seen
    cover: float | None  # share of the sky under cloud one cannot see through, 0..1; None for dusk
    high: float | None  # share under thin high cloud
    cloud: np.ndarray | None  # how much of what lies behind is hidden, 0..1; None when only the light on the ground told of it
    light: np.ndarray | None  # how bright the cloud is among its own kind, 0..1
    known: np.ndarray | None  # 1 where the photo shows sky, less the further what is there was carried in from beside
    paint: np.ndarray | None = None  # the photo with nothing but sky in it
    glow: float | None = None  # by night only: how strong its aurora is, 0..1
    ember: tuple[float, float] | None = None  # at dusk only: the reddest of its cloud, red and blue beside green, as logs
    air: float | None = None  # share of green light a metre of the air took, by how far mountains had faded

    def picture(self) -> np.ndarray:
        q = lambda a, n: (np.rint(np.clip(a, 0, 1) * n) * (255 / n)).astype(np.uint8)  # no more shades than show
        return np.dstack([q(self.cloud, 128), q(self.known, 24), q(self.light, 40)])

    def doc(self) -> dict:
        if self.glow is not None:
            return dict(kind=self.kind, glow=round(self.glow, 3))
        if self.cover is None:
            return dict(kind=self.kind)
        return dict(kind=self.kind, cover=round(self.cover, 3), high=round(self.high, 3)) | ({} if self.air is None else dict(air=round(self.air, 8)))


def blush(sky: Sky, chart: dict | None = None) -> float | None:
    """How red the clouds burned, 0 for not at all to 1 for all the last light can do. `chart` is how the photo has the colours of
    the ground against what they measure (dress.learn): a warm edit is no sunset, and a cool one hides none."""
    if sky.ember is None:
        return None
    red = sky.ember[0]
    if chart:
        from . import dress
        off, sure = dress.edit(chart, sky.ember, "trees")
        red -= float(np.clip(off[0] * sure, -0.4, 0.4))
    return round(float(np.clip((red - 0.15) / 0.5, 0, 1)), 3)


def _smooth(a: np.ndarray, w: np.ndarray, s: float) -> np.ndarray:
    """a blurred, counting only what w holds, and carried on where it holds nothing."""
    return cv2.GaussianBlur(a * w, (0, 0), s) / np.maximum(cv2.GaussianBlur(w, (0, 0), s), 1e-5)


def _follow(a: np.ndarray, guide: np.ndarray, w: np.ndarray, r: float = 7, eps: float = 2e-4) -> np.ndarray:
    """a made to follow the edges of guide, near by near. A photo keeps its brightness sharp and its colours in coarse blocks."""
    m = lambda x: _smooth(x, w, r)
    ma, mg = m(a), m(guide)
    k = (m(a * guide) - ma * mg) / (np.maximum(m(guide * guide) - mg * mg, 0) + eps)
    return m(k) * guide + m(ma - k * mg)


def _clear(blue: np.ndarray, sky: np.ndarray, el: np.ndarray, side: np.ndarray) -> np.ndarray | None:
    """How blue the open sky is in every direction: a smooth surface laid along the bluest of what shows."""
    x, y = el / 45, side
    F = np.stack([np.ones_like(x), x, y, x * x, x * y, y * y], -1)
    at = np.flatnonzero(sky & (blue > 1e-3))
    if len(at) < 500:
        return None
    at = at[:: max(1, len(at) // 20000)]
    A, v = F.reshape(-1, 6)[at], np.log(blue.flat[at])
    lean = np.diag([0, .02, .2, .4, 4, 4]) * len(at) * 0.05  # height matters most; a veil over one side is not the sky's own doing
    w = np.ones(len(at))
    for _ in range(40):
        c = np.linalg.solve((A * w[:, None]).T @ A + lean, (A * w[:, None]).T @ v)
        r = v - A @ c
        w = np.where(r > 0, 1.0, 0.045) / np.maximum(np.abs(r), 0.02)
    lo, hi = np.percentile(A @ c, [0.5, 99.5])  # no guessing past what was seen
    return np.exp(np.clip(F @ c, lo, hi))


def _carry(a: np.ndarray, w: np.ndarray) -> np.ndarray:
    """a where w holds it, and carried on softly from there to everywhere else."""
    w = w.astype(np.float32)[..., None]
    pull = [(a.astype(np.float32).reshape(*w.shape[:2], -1) * w, w)]
    while min(pull[-1][1].shape[:2]) > 2:
        a, b = (cv2.pyrDown(v) for v in pull[-1])
        a, b = a.reshape(*a.shape[:2], -1), b.reshape(*b.shape[:2], 1)
        k = np.maximum(b, 1e-4) / np.minimum(np.maximum(b, 1e-4) * 4, 1)  # half covered is as good as covered, one level up
        pull.append((a / k, b / k))
    out = pull[-1][0] / np.maximum(pull[-1][1], 1e-4)
    for a, b in reversed(pull[:-1]):
        out = a + cv2.pyrUp(out, dstsize=a.shape[1::-1]).reshape(a.shape) * (1 - np.minimum(b, 1))
    return out


def _fill(a: np.ndarray, sky: np.ndarray, mend=None) -> np.ndarray:
    out = np.clip(_carry(a, np.clip((cv2.distanceTransform(sky.astype(np.uint8), cv2.DIST_L2, 5) - 1) / 3, 0, 1))[..., 0], 0, 1)
    return out if mend is None else np.clip(weave.take(out, mend[0], mend[1], mend[2], _carry), 0, 1)


def _mend(im: np.ndarray, sky: np.ndarray, behind: np.ndarray, close: float = 3.0):
    """Where to take the sky from that something hides, `behind` being all that would be sky with nothing standing before it."""
    clear = cv2.erode(sky.astype(np.uint8), np.ones((5, 5), np.uint8), borderValue=1)  # clear of the bright line a phone draws round things
    n, tag, stat, _ = cv2.connectedComponentsWithStats(clear, connectivity=4)
    small = stat[:, cv2.CC_STAT_AREA] < 0.004 * sky.size  # a scrap between two branches is not to colour all that lies behind them
    small[0] = False
    clear = (clear > 0) & ~small[tag]
    away = cv2.distanceTransform((~clear).astype(np.uint8), cv2.DIST_L2, 5)
    hole = behind & ~clear & (away < weave.REACH * sky.shape[1])
    # specks and seams are filled softly; a patch would show more than it hides
    disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(0.018 * sky.shape[1]) | 1,) * 2)
    core = cv2.erode(hole.astype(np.uint8), disc, borderValue=1)
    hole &= cv2.dilate(core, cv2.dilate(disc, np.ones((3, 3), np.uint8))) > 0
    at = weave.weave(im, clear, hole, close)
    return None if at is None else (at, clear, hole)


def _paint(rgb: np.ndarray, sky: np.ndarray, mend=None) -> np.ndarray:
    """The photo with its sky carried on behind whatever stands before it: woven out of pieces of itself where that can be
    seen, and softly below."""
    s = min(1, PAINT / rgb.shape[1])
    im = cv2.resize(rgb, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else rgb
    d = cv2.resize(cv2.distanceTransform(sky.astype(np.uint8), cv2.DIST_L2, 5), im.shape[1::-1])
    out = _carry(im, np.clip((d - 3) / 4, 0, 1))  # clear of the edge, where a phone draws a bright line
    if mend is not None:
        at, clear, hole = mend
        H, W = out.shape[:2]
        k = W / hole.shape[1]
        there = np.stack(np.mgrid[:H, :W], -1).astype(np.float32)
        go = (at - np.stack(np.mgrid[:hole.shape[0], :hole.shape[1]], -1)).astype(np.float32) * k
        gap, clear = (cv2.resize(m.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0 for m in (hole, clear))
        there += cv2.resize(go, (W, H), interpolation=cv2.INTER_NEAREST) * gap[..., None]
        out = weave.take(out, np.clip(there, 0, (H - 1, W - 1)).astype(np.float32), clear, gap, _carry)
    return np.clip(out, 0, 255).round().astype(np.uint8)


def _lamps(P: np.ndarray, lum: np.ndarray, sky: np.ndarray) -> np.ndarray:
    """The glow round lamps that stand against a dark sky or shine up from behind the skyline. It belongs to the lamp and
    not to the sky. The moon stands clear of everything, so it is left alone."""
    H, W = sky.shape
    out = np.zeros_like(sky)
    if not sky.any():
        return out
    core = (P[..., 0] > 0.4) & (P[..., 1] > 0.3) & (lum > 2.4 * np.median(lum[sky]))  # white, yellow or red, never the green of an aurora
    n, tag, stat, _ = cv2.connectedComponentsWithStats(cv2.dilate(core.astype(np.uint8), np.ones((3, 3), np.uint8)), connectivity=8)
    solid = cv2.distanceTransform((sky | core).astype(np.uint8), cv2.DIST_L2, 5) < 0.012 * W
    edge = cv2.dilate(sky.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    lit = [i for i in range(1, n) if 6 < stat[i, cv2.CC_STAT_AREA] < 0.02 * H * W and (edge & (tag == i)).any() and (solid & (tag == i)).any()]
    if not lit:
        return out
    step = 0.004 * W
    each = [cv2.distanceTransform((tag != i).astype(np.uint8), cv2.DIST_L2, 5) for i in lit]
    clear = cv2.erode(sky.astype(np.uint8), np.ones((9, 9), np.uint8), borderValue=1) > 0
    usual = _carry(lum, clear & (np.min(each, 0) > 0.07 * W))[..., 0]  # the sky as it is further off
    for r in each:
        reach = 0.0
        for a in np.arange(0, 0.1 * W, step):  # out to where it is only itself again
            on = clear & (r >= a) & (r < a + step)
            if on.sum() < 12:
                continue
            if np.percentile(lum[on] / np.maximum(usual[on], 1e-4), 75) < 1.12:
                break
            reach = a + step
        out |= r < reach * 1.2 + step
    return out


def _sort(glow: np.ndarray, sky: np.ndarray, el: np.ndarray, side: np.ndarray) -> str:
    """Tell small high dapples from large low heaps by the size of their detail, laid out flat as on the cloud's own floor."""
    N, reach = 700, 5.0  # heights of the cloud floor
    m = sky & (el > 9)
    if m.sum() < 2000:
        return "heap"
    r = 1 / np.tan(np.radians(el[m]))
    a = side[m]
    u, v = r * np.sin(a), r * np.cos(a)
    ok = (np.abs(u) < reach) & (v < 2 * reach)
    i = np.clip(((u[ok] + reach) / (2 * reach) * N).astype(int), 0, N - 1), np.clip((v[ok] / (2 * reach) * N).astype(int), 0, N - 1)
    n, s = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
    np.add.at(n, i, 1)
    np.add.at(s, i, glow[m][ok].astype(np.float32))
    w = (n > 0).astype(np.float32)
    g, px = s / np.maximum(n, 1), N / (2 * reach)
    mean = _smooth(g, w, 0.35 * px)
    grain = np.abs(_smooth(g, w, 0.035 * px) - _smooth(g, w, 0.11 * px)) / np.maximum(mean, 1e-3)
    inside = (w > 0) & (mean > 0.25 * np.percentile(g[w > 0], 95))
    # heaps are ragged at their rims and smooth within; dapples are grainy all through
    return "flock" if inside.any() and np.median(grain[inside]) > 0.11 else "heap"


def of(w, fit, rgb: np.ndarray, sun: float, above: np.ndarray | None = None, bare: bool = False) -> Sky | None:
    """The sky of a photo whose camera has been found in world w. `rgb` has had its lens's bending taken out; `above` marks
    what may be sky, for whoever knows: without it only a daylit sky can be read. `bare` is for black and white."""
    from . import sight
    seen, c = fit.debug.get("seen"), fit.camera
    if seen is None:
        return None
    far = f = None
    if fit.confidence in ("high", "medium"):
        half = c.hfov / 2 + 4
        f = sight.fan(w, c.position, c.yaw - half, c.yaw + half, 0.1, what="ground", start=90)
        far = f.az, f.skyline
    sky = read(rgb, seen.sky_y, c, far=far, hole=seen.hole, sun=sun, above=above, bare=bare, record=None if (r := (w.data.get("weather") or {}).get("cloud_cover")) is None else r / 100)
    if sky is not None and f is not None and sun > 5 and not bare:
        sky.air = _air(rgb, seen.sky_y, c, f)
    return sky


def grey(rgb: np.ndarray, above: np.ndarray | None = None) -> float | None:
    """How grey a day it was, 0 for plain sun to 1 for overcast, by the light on things alone. None where nothing tells.

    What stands in the sun is lit twice as strongly as the shade beside it, or more, and it is warmer, because shade is lit by
    the blue of the sky. Under cloud there are only dark things beside bright ones, and dark things are as often the warmer."""
    H0, W0 = rgb.shape[:2]
    H = round(H0 * WIDE / W0)
    P = ((cv2.resize(rgb, (WIDE, H), interpolation=cv2.INTER_AREA if W0 > WIDE else cv2.INTER_LINEAR).astype(np.float32) + 0.5) / 255.5) ** 2.2
    up = np.zeros((H, WIDE), np.uint8) if above is None else cv2.resize(above.astype(np.uint8), (WIDE, H), interpolation=cv2.INTER_NEAREST)
    G = cv2.GaussianBlur(P, (0, 0), 1.6) + 0.004
    L = np.log(G @ np.array([.3, .6, .1], np.float32))
    gx, gy = cv2.Sobel(L, cv2.CV_32F, 1, 0) / 8, cv2.Sobel(L, cv2.CV_32F, 0, 1) / 8
    m = np.hypot(gx, gy)
    y, x = np.nonzero((m > 0.12) & (cv2.dilate(up, np.ones((15, 15), np.uint8)) == 0))
    sides = []
    for s in (7, -7):  # a little way to either side of every edge
        sides.append(G[np.clip(np.rint(y + s * gy[y, x] / m[y, x]).astype(int), 0, H - 1), np.clip(np.rint(x + s * gx[y, x] / m[y, x]).astype(int), 0, WIDE - 1)])
    bright, dark = sides
    r = np.log(bright / dark)
    ok = (r[:, 1] > 0.7) & (r[:, 1] < 2.6) & (bright.max(1) < 0.97) & (dark.min(1) > 0.008)
    if ok.sum() < 0.003 * H * WIDE:
        return None
    r = r[ok]
    warm = r[:, 0] - r[:, 2]
    like = ((warm > 0.12 * r[:, 1]) & (warm < 1.2) & (r.min(1) > 0.3)).mean()
    g = float(np.clip((0.36 - like) / 0.14, 0, 1) * np.clip((0.12 - np.median(warm)) / 0.12, 0, 1))
    # a scrap of sky between two roofs says more than all of them
    bit = cv2.erode(up, np.ones((5, 5), np.uint8), borderValue=1) > 0
    if bit.mean() > 0.002:
        blue = ((P[..., 2] - P[..., 0])[bit] > 0.08).mean()
        g = min(g, 0.2) if blue > 0.5 else min(1.0, g + 0.25) if blue < 0.1 and np.median(P[bit].min(1)) > 0.3 else g
    return g


def scrap(rgb: np.ndarray, sun: float, above: np.ndarray | None) -> Sky | None:
    """What a scrap of sky at dusk or dawn still tells: that nothing in it burned. Red in it may as well be the horizon's glow."""
    if above is None or not -8 < sun < 6:
        return None
    H0, W0 = rgb.shape[:2]
    H = round(H0 * WIDE / W0)
    P = ((cv2.resize(rgb, (WIDE, H), interpolation=cv2.INTER_AREA if W0 > WIDE else cv2.INTER_LINEAR).astype(np.float32) + 0.5) / 255.5) ** 2.2
    m = cv2.erode(cv2.resize(above.astype(np.uint8), (WIDE, H), interpolation=cv2.INTER_NEAREST), np.ones((7, 7), np.uint8), borderValue=1) > 0
    if m.mean() < 0.004:
        return None
    red, blue = np.log((P[..., 0] + 0.002) / (P[..., 1] + 0.002))[m], np.log((P[..., 2] + 0.002) / (P[..., 1] + 0.002))[m]
    if np.percentile(red, 90) > 0.1:
        return None
    return Sky("dusk", None, None, None, None, None, ember=(float(np.percentile(red, 90)), float(np.median(blue))))


def guess(rgb: np.ndarray, sun: float, weather: dict | None, above: np.ndarray | None = None) -> Sky | None:
    """The sky over a photo that shows too little of it to read: by the light on the ground, and where that leaves it open, by
    the weather record, which knows the day but may miss the hour or the valley. None where the record can stand as it is."""
    if sun < 5:
        return None
    g, w = grey(rgb, above), None if weather is None else weather.get("cloud_cover")
    if g is None:
        return None
    if g > 0.75 and (w is None or w > 40):  # shade under a clear sky looks just as grey, so a clear day's record is believed
        return Sky("sheet", 1.0, 0.0, None, None, None)
    if g < 0.15 and w is not None and w > 45:  # the sun was out, whatever the record says
        return Sky("heap", 0.35, 0.2, None, None, None)
    return None


def _air(rgb: np.ndarray, line: np.ndarray, cam: Camera, f) -> float | None:
    """What a metre of air takes, from far ridges: their darkest places hold little light but the air's own, and the sky
    just over them shows what that comes to in the end."""
    W = len(line)
    H = round(rgb.shape[0] * W / rgb.shape[1])
    P = ((cv2.resize(rgb, (W, H), interpolation=cv2.INTER_AREA)[..., 1].astype(np.float32) + 0.5) / 255.5) ** 2.2
    a, e, d = np.radians(f.az), np.radians(f.skyline), f.skyline_distance()
    way = np.column_stack([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])
    px, deep = cam.scaled(W).project(cam.position + way * 1e5)
    out = []
    for (x, y), D, z in zip(px, d, deep):
        i, j = int(x), int(y)
        if z <= 0 or not (0 <= i < W and 30 < j < H - 30) or not 4000 < D < 70000 or not line[i] > y + 14:
            continue  # only where the ridge itself shows, over any trees before it
        over, under = np.median(P[j - 20:j - 8, i]), np.percentile(P[j + 6:min(j + 22, int(line[i]) - 3), i], 15)
        out.append((min(under / max(over, 1e-3), 0.95), D))
    if len(out) < 40:
        return None
    veil, D = np.array(out).T
    return float(np.median(-np.log(1 - 0.8 * veil) / D))  # a phone lifts its shadows, and no shade is quite black


def _trust(sky: np.ndarray, mend=None, far: float = 0.06) -> np.ndarray:
    """1 where there is sky and close by, less the further it had to be carried: a beam's width in, clouds of the same sort made up
    for the place look better than any smear."""
    d = cv2.distanceTransform((~sky).astype(np.uint8), cv2.DIST_L2, 5) / WIDE
    t = np.exp(-np.maximum(d - 0.016, 0) / 0.028)
    if mend is not None:  # what was woven is as good as seen for some way in
        t = np.maximum(t, np.exp(-np.maximum(d - far, 0) / (0.8 * far)) * cv2.GaussianBlur(mend[2].astype(np.float32), (0, 0), 0.004 * WIDE))
    return t.astype(np.float32)


def _tidy(cloud: np.ndarray, el: np.ndarray, seen: np.ndarray | None = None) -> np.ndarray:
    """Fair-weather cloud without its crumbs, and without smears: behind what was not `seen` there is cloud only where most of the sky round it is. High up, what is so small and stands so alone may as well be a fly on a windscreen or the
    remains of something that was painted out, and nobody misses it."""
    H, W = cloud.shape
    if seen is not None:
        soft = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), 0.012 * W)
        w = np.maximum(soft(seen), 1e-3)
        keep = np.clip((soft(seen & (cloud > 0.3)) / w - 0.65) / 0.25, 0, 1)
        # (a thin veil goes on behind it as thin as it is round about; the edge of a solid cloud is not drawn out into one)
        veil = np.minimum(cloud, soft(np.minimum(cloud, 0.3) * seen) / w * np.clip((soft(seen & (cloud > 0.08)) / w - 0.65) / 0.25, 0, 1))
        sure = cv2.GaussianBlur(cv2.erode(seen.astype(np.uint8), np.ones((3, 3), np.uint8), borderValue=1).astype(np.float32), (0, 0), 1)
        cloud = cloud * np.maximum(sure, keep) + veil * (1 - np.maximum(sure, keep))
    n, tag, stat, _ = cv2.connectedComponentsWithStats((cloud > 0.1).astype(np.uint8), connectivity=8)
    top = np.zeros(n, np.float32)
    np.maximum.at(top, tag.ravel(), el.ravel())
    crumb = (stat[:, cv2.CC_STAT_AREA] < 0.0018 * H * W) & (top > 9)
    crumb[0] = False
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    faint = np.clip((cloud - 0.06) / 0.12, 0, 1)  # nor a pale patch that is only the shine of a pane of glass
    return cloud * faint * (1 - cv2.GaussianBlur(cv2.dilate(crumb[tag].astype(np.float32), k), (0, 0), 1.5))


def _sheer(cloud: np.ndarray, sky: np.ndarray, el: np.ndarray) -> np.ndarray:
    """Thin cloud less what all of the sky at that height has in common."""
    steps = np.arange(0, max(float(el[sky].max()), 1) + 1, 1.0)
    k = np.clip(np.round(el), 0, len(steps) - 1).astype(int)
    usual = np.array([np.median(cloud[sky & (k == i)]) if (sky & (k == i)).sum() > 40 else np.nan for i in range(len(steps))])
    if not (ok := np.isfinite(usual)).any():
        return cloud
    air = np.interp(el, steps[ok], cv2.GaussianBlur(usual[ok][None], (0, 0), 1.0, borderType=cv2.BORDER_REPLICATE)[0])
    return np.clip((cloud - air) / np.maximum(1 - air, .2), 0, 1).astype(np.float32)


def _heaps(cloud: np.ndarray, lum: np.ndarray, sky: np.ndarray, el: np.ndarray, behind: np.ndarray, mend=None) -> tuple[np.ndarray, np.ndarray]:
    """Fair-weather clouds with nothing round them: how solid, and how bright beside the whitest of them. The haze that a low sky
    lies in hides its blue as thin cloud does, but it lies smooth and wide, so what even the clearest places at that height have is no
    cloud. Behind a beam a solid cloud goes on from both its sides, in pieces of the same sky, and nothing else does."""
    H, W = cloud.shape
    h, w = 96, 128
    share = cv2.resize(sky.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    small = np.where(share > 0.5, cv2.resize(cloud * sky, (w, h), interpolation=cv2.INTER_AREA) / np.maximum(share, 1e-3), np.nan)
    pad = np.pad(small, ((1, 1), (24, 24)), constant_values=np.nan)
    near = np.lib.stride_tricks.sliding_window_view(pad, (3, 49)).reshape(h, w, -1)
    some = np.isfinite(near).sum(-1) > 12
    base = np.where(some, np.nanpercentile(np.where(some[..., None], near, 0), 12, axis=-1), 0).astype(np.float32)
    base = cv2.resize(cv2.GaussianBlur(np.minimum(_carry(base, some)[..., 0], 0.4), (0, 0), 2), (W, H), interpolation=cv2.INTER_LINEAR)
    solid = np.clip(((cloud - base) / (1 - base) - 0.1) / 0.5, 0, 1)
    solid = solid * solid * (3 - 2 * solid)

    seen, clear = solid, np.clip((cv2.distanceTransform(sky.astype(np.uint8), cv2.DIST_L2, 5) - 1) / 3, 0, 1)
    soft = lambda a: cv2.GaussianBlur(a.astype(np.float32), (0, 0), 0.016 * W)
    round_ = np.clip((soft(solid * clear) / np.maximum(soft(clear), 1e-3) - 0.5) / 0.15, 0, 1) * np.clip(soft(clear) / 0.12, 0, 1)
    go_on = lambda a, w: _carry(a, w)[..., 0] if mend is None else weave.take(_carry(a, w)[..., 0], *mend, _carry)
    on = np.clip((go_on(solid, clear) + round_ - 1.1) / 0.5, 0, 1)  # (its end is as ragged as cloud is)
    solid = np.clip(solid * clear + on * behind * (1 - clear), 0, 1)
    solid = cv2.GaussianBlur(solid, (0, 0), 0.7)

    sure = (solid > 0.8) & sky
    if sure.sum() < 50:
        return solid, np.full_like(solid, 0.95)
    # (white is where a picture runs out of room, a camera's or ours: what is a little less bright in it was a good deal less bright)
    light = np.clip((lum / np.percentile(lum[sure], 95) - 0.35) / 0.65, 0.02, 1) ** 0.6
    return solid, np.clip(go_on(light, clear * seen + 1e-4 * clear), 0.2, 1)


def _sea(lum: np.ndarray, sky: np.ndarray) -> np.ndarray:
    """The strip of far sea that passes for sky: what lies under one straight, nearly level edge a little above where the sky ends."""
    H, W = sky.shape
    reach, n, none = H // 8, 4, np.zeros_like(sky)
    foot = np.where(sky.any(0), H - 1 - np.argmax(sky[::-1], 0), -1)
    sums = np.vstack([np.zeros((1, W), np.float32), np.cumsum(cv2.blur(np.log(lum + 0.004), (31, 1)), 0)])
    step = np.zeros((H, W), np.float32)
    step[n:H - n] = np.abs(2 * sums[n:H - n] - sums[:H - 2 * n] - sums[2 * n:H]) / n
    x, y = [], []
    for i in range(0, W, 4):
        b = foot[i]
        if b < reach or b > H - n - 2:
            continue
        s = step[b - reach:b - 1, i]
        j = int(np.argmax(s))
        if s[j] > 0.12 and sky[b - reach:b, i].mean() > 0.9:
            x.append(i)
            y.append(b - reach + j)
    if len(x) < W / 16:
        return none
    x, y = np.array(x, float), np.array(y, float)
    on, rng = np.zeros(len(x), bool), np.random.default_rng(1)
    for _ in range(200):
        i, j = rng.integers(0, len(x), 2)
        if abs(x[i] - x[j]) < W / 8:
            continue
        a = (y[j] - y[i]) / (x[j] - x[i])
        near = np.abs(y - y[i] - a * (x - x[i])) < 1.6
        if abs(a) < 0.12 and near.sum() > on.sum():
            on = near
    if on.sum() < 0.5 * len(x):
        return none
    a, b = np.polyfit(x[on], y[on], 1)
    return np.arange(H)[:, None] > a * np.arange(W)[None] + b - 3


def _specks(lum: np.ndarray, sky: np.ndarray, cloud: np.ndarray) -> np.ndarray:
    """Dust and flies on a windscreen: small faint spots, light or dark, alone in open sky."""
    k = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
    L = cv2.GaussianBlur(np.log(np.where(sky, lum, np.median(lum[sky])) + 0.01).astype(np.float32), (0, 0), 1.2)
    spot = np.maximum(cv2.morphologyEx(L, cv2.MORPH_TOPHAT, k(WIDE // 34 | 1)), cv2.morphologyEx(L, cv2.MORPH_BLACKHAT, k(WIDE // 34 | 1)))
    body = cv2.dilate(cv2.morphologyEx((cloud > 0.45).astype(np.uint8), cv2.MORPH_OPEN, k(5)), k(WIDE // 50 | 1)) > 0
    faint = (spot > max(0.024, 2.5 * np.median(spot[sky]))) & sky & ~body
    if faint.mean() > 0.06:  # so many are the sky's own
        return np.zeros_like(sky)
    n, lab = cv2.connectedComponents(faint.astype(np.uint8))
    most = np.zeros(n, np.float32)
    np.maximum.at(most, lab.ravel(), spot.ravel())
    faint &= most[lab] < 0.45  # a little cloud is brighter
    return cv2.dilate(faint.astype(np.uint8), k(9)) > 0


def _bare(lum: np.ndarray, sky: np.ndarray, record: float | None = None) -> np.ndarray:
    """Cloud in a black and white sky, which has no blue to tell it by. Open sky is smooth, all of about one brightness, and the cloud
    that stands before it is lit: so a smooth place is open where most of what borders it is brighter. A smooth place under something
    darker is a sheet, or rain. A sky smooth all over says nothing, and then `record`, the cover in the weather's record, does."""
    H, W = sky.shape
    w, k = sky.astype(np.float32), lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n | 1, n | 1))
    L = np.log(lum + 0.01)
    soft = _smooth(L, w, 0.003 * W)
    gy, gx = np.gradient(soft)
    slope = np.sqrt(np.maximum(_smooth(gx * gx + gy * gy, w, 0.006 * W), 0)) * W / 20  # how much it changes over a twentieth of the width
    calm = cv2.morphologyEx(((slope < 0.62) & sky).astype(np.uint8), cv2.MORPH_OPEN, k(W // 60))
    n, tag, stat, _ = cv2.connectedComponentsWithStats(calm, connectivity=4)
    found = []
    for i in range(1, n):
        x, y, a, b, area = stat[i]
        if area < 0.012 * sky.sum():
            continue
        m = tag == i
        ring = (cv2.dilate(m.astype(np.uint8), k(W // 22)) > 0) & (cv2.dilate(m.astype(np.uint8), k(W // 60)) == 0) & sky
        own = float(np.median(soft[m]))
        if ring.any() and np.mean(soft[ring] > own + 0.12) > 0.55:
            found.append((area, own, m))
        elif area > 0.7 * sky.sum():
            return np.full(sky.shape, 0.0 if record is None or record < 0.6 else 1.0, np.float32)
    if not found:
        return np.ones(sky.shape, np.float32)
    usual = max(found, key=lambda f: f[0])[1]
    open_ = np.any([m for _, own, m in found if abs(own - usual) < 0.45], 0)  # the smooth shaded foot of a heap is ringed by light too, but darker
    level = _carry(soft, open_.astype(np.float32))[..., 0]
    off = soft - level
    near = np.clip(1.4 * cv2.GaussianBlur(cv2.dilate(open_.astype(np.uint8), k(W // 14)).astype(np.float32), (0, 0), 0.03 * W) - 0.15, 0, 1)
    like = np.clip(1 - (off - 0.06) / 0.55, 0, 1) * np.clip(1 + (off + 0.2) / 0.4, 0, 1)
    # a deep blue sky prints at a sixth of a sunlit cloud, or darker behind a filter; one that prints paler has a veil of haze or ice before it
    pale = np.exp(usual) / np.exp(np.percentile(soft[sky], 92))
    veil = 0.6 * float(np.clip((pale - 0.17) / 0.45, 0, 1))
    return (1 - near * like * (1 - veil)).astype(np.float32)


def _embers(P: np.ndarray, lum: np.ndarray, sky: np.ndarray, el: np.ndarray, side: np.ndarray, sun: float) -> np.ndarray:
    """Cloud at dusk and dawn: a dark shape on the glow, or while the sun still reaches it one lit redder than the open sky there."""
    soft = lambda a: cv2.GaussianBlur(a, (0, 0), 1.5)
    fall = np.zeros_like(lum)
    for a in (soft(lum) + 0.002, (soft(P[..., 2]) + 0.004) / (soft(P[..., 0]) + 0.004))[:2 if sun > -4 else 1]:
        top = _clear(a, sky, el, side)
        if top is not None:
            fall = np.maximum(fall, 1 - a / top)
    full = np.clip(np.percentile(fall[sky], 95), 0.3, 0.6)
    low = np.clip((el - 1) / 4, 0, 1)  # the glow falls off fast down there
    return (np.clip((fall - 0.3 * full) / (0.6 * full), 0, 1) * low).astype(np.float32)


def _ember(P: np.ndarray, sky: np.ndarray, el: np.ndarray, cloud: np.ndarray) -> tuple[float, float] | None:
    """The colour of the reddest fifth of the cloud. The glow along the horizon is not cloud, so where little of the sky is known to
    be cloud, red says nothing; but a sky with no red in it at all says that no cloud in it burned."""
    m = sky & (el > 6)
    if m.mean() < 0.02:
        return None
    soft = cv2.GaussianBlur(P, (0, 0), 3) + 0.002
    red, blue = np.log(soft[..., 0] / soft[..., 1]), np.log(soft[..., 2] / soft[..., 1])
    if np.percentile(red[m], 90) > 0.1:
        m &= cv2.erode((cloud > 0.7).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0  # what glows through its thin rims is the sky
        if m.mean() < 0.02:
            return None
    top = m & (red >= np.percentile(red[m], 80))
    return float(np.median(red[top])), float(np.median(blue[top]))


def _night(rgb: np.ndarray, P: np.ndarray, sky: np.ndarray, mend=None) -> Sky:
    """By night cloud can't be told from the dark; aurora can, by a green that nothing else up there has."""
    soft = cv2.GaussianBlur(P, (0, 0), 3)[sky]
    green = soft[:, 1] - np.maximum(soft[:, 0], soft[:, 2])
    much = (green > np.maximum(0.004, 0.25 * soft[:, 1])).mean()
    glow = float(np.clip(np.percentile(green, 98) / 0.25, 0.15, 1)) if much > 0.04 else 0.0
    none = np.zeros(sky.shape, np.float32)
    return Sky("night", 0.0, 0.0, none, none, _trust(sky, mend), _paint(rgb, sky, mend), glow)


def read(rgb: np.ndarray, line: np.ndarray, cam: Camera, far: tuple[np.ndarray, np.ndarray] | None = None, hole: np.ndarray | None = None, sun: float = 40, above: np.ndarray | None = None,
         bare: bool = False, record: float | None = None) -> Sky | None:
    """`line` is the skyline's row in each column (NaN for none), `far` the land's own skyline by bearing and height in
    degrees, `sun` how high the sun stood, `above` a mask of what may be sky. None where there is too little sky, or too little light to
    tell it by without that mask. `bare` is for black and white: its cloud is read, and no colour. `record` is the cover the weather's record has."""
    H0, W0 = rgb.shape[:2]
    H = round(H0 * WIDE / W0)
    im = cv2.resize(rgb, (WIDE, H), interpolation=cv2.INTER_AREA if W0 > WIDE else cv2.INTER_LINEAR)
    top = np.interp(np.linspace(0, len(line) - 1, WIDE), np.arange(len(line)), np.nan_to_num(line, nan=0)) * WIDE / len(line)
    P = ((im.astype(np.float32) + 0.5) / 255.5) ** 2.2
    lum = P @ np.array([.3, .6, .1], np.float32)
    sky = np.arange(H)[:, None] < (top - 4)[None]
    if above is not None:
        may = cv2.erode(cv2.resize(above.astype(np.uint8), (WIDE, H), interpolation=cv2.INTER_NEAREST), np.ones((3, 3), np.uint8), borderValue=1) > 0
        blind = np.interp(np.linspace(0, len(line) - 1, WIDE), np.arange(len(line)), np.isnan(line).astype(float)) > 0.5
        sky = may & (sky | blind[None] | (sun < 2))
    if hole is not None:
        sky &= cv2.resize(hole.astype(np.uint8), (WIDE, H)) == 0
    if sky.mean() < 0.05:
        return None
    pale = np.median(lum[sky]) < 0.03 or np.median((P[..., 2] - P[..., 0])[sky]) < -0.02
    dusk = sun < 2 or (pale and sun < 12)
    if bare:
        if above is None or sun < 5 or np.median(lum[sky]) < 0.004:
            return None
        dusk = False
    elif (dusk and above is None) or (pale and not dusk):
        return None
    k = cam.scaled(WIDE)
    k.k1 = 0.0
    u, v = np.meshgrid(np.arange(WIDE) + 0.5, np.arange(H) + 0.5)
    d = k.rays(np.column_stack([u.ravel(), v.ravel()]))
    el = np.degrees(np.arcsin(np.clip(d[:, 1], -1, 1))).reshape(H, WIDE).astype(np.float32)
    yaw = np.radians(cam.yaw)
    side = np.arctan2(d[:, 0] * np.cos(yaw) + d[:, 2] * np.sin(yaw), d[:, 0] * np.sin(yaw) - d[:, 2] * np.cos(yaw)).reshape(H, WIDE).astype(np.float32)
    sky &= el > 0.2
    if above is not None:
        sky &= ~_sea(lum, sky)
    if far is not None:
        land = np.interp(np.degrees(side) + cam.yaw, *far).astype(np.float32) + 0.25
        low = (np.zeros_like(sky) if dusk else ~sky) & (el > land) & (lum > 0.55 * np.percentile(lum[sky], 30))  # sky under a branch, a beam or an arch
        sky = (sky & (el > land)) | low
        if hole is not None:
            sky &= cv2.resize(hole.astype(np.uint8), (WIDE, H)) == 0
        if above is not None:
            sky &= may
        if sky.mean() < 0.05:
            return None
    ground = 0.2 if far is None else np.maximum(land, 0.2)
    behind = el > ground - 0.2
    if dusk:
        sky &= ~_lamps(P, lum, sky)
    if sun < NIGHT:
        return _night(rgb, P, sky, _mend(im, sky, behind, 0.35))
    # a mast, a leaf, a mirror: darker than any day's sky, or of a colour it never has
    mid = np.percentile(lum[sky], 40)
    odd = (lum < 0.3 * mid) | (P[..., 1] > 1.06 * np.maximum(P[..., 2], P[..., 0])) | (P[..., 0] > 1.35 * P[..., 2])
    odd = cv2.dilate(cv2.morphologyEx(odd.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), np.ones((15, 15), np.uint8)) > 0  # and the glow a phone draws round it
    if not (dusk or bare):  # (black and white has storm cloud as dark as any mast)
        sky &= ~odd
    if sky.mean() < 0.05:
        return None

    # cloud is white: it adds the same to every colour, so the gap between blue and red is what is left of the sky behind
    blue = cv2.GaussianBlur(P[..., 2] - P[..., 0], (0, 0), 0.8)
    open_ = None if dusk or bare else _clear(blue, sky, el, side)
    if dusk:
        cloud = _embers(P, lum, sky, el, side, sun)
        ember = _ember(P, sky, el, cloud)
        shut = False
    elif bare:
        cloud, shut = _bare(lum, sky, record), False
    elif open_ is None or np.median(open_[sky]) < 0.035:
        cloud = np.ones_like(lum)
        shut = True
    else:
        cloud = np.clip((1 - blue / open_ - 0.11) / 0.74, 0, 1)
        shut = False
    if not (shut or dusk or bare):
        dust = _specks(lum, sky, cloud)  # and what sticks to the glass one looked through
        sky &= ~dust
        behind = behind & ~dust  # a spot so small is filled softly
    w = sky.astype(np.float32)
    if not (shut or bare):
        cloud = np.clip(_follow(cloud.astype(np.float32), np.sqrt(lum), w), 0, 1)
    bright = lum
    held = w * cloud
    if held.sum() > 200:
        lo, hi = np.percentile(bright[(cloud > 0.5) & sky], [3, 96]) if ((cloud > 0.5) & sky).sum() > 200 else (0, 1)
        light = np.clip((bright - lo) / max(hi - lo, 0.12), 0, 1) ** (0.75 if bare else 1) * 0.85 + 0.15  # (a print is harder than the day was)
        thin = np.clip((cloud - 0.25) / 0.45, 0, 1)  # what shows through thin cloud says nothing of its own light, which is always bright
        light = light * thin + 0.9 * (1 - thin)
    else:
        light = np.full_like(lum, 0.8)
    if dusk:
        light = light * 0.3  # cloud after sunset is lit from nowhere
    # what stands before the sky is filled from round it
    own = cloud
    # dark cloud and dark low sky look alike: say which is which. An open sky has nothing to weave with: carried on softly it shows no seam, and a patch of it was a hill of smoke over the wood
    mend = _mend(np.dstack([im, cloud * 200]), sky, behind) if float(cloud[sky].mean()) > .06 else None
    light = _fill(np.where(cloud > 0.15, light, _smooth(light, np.maximum(held, 1e-4), 5)), sky, mend)
    cloud = _fill(cloud, sky, mend)
    known = _trust(sky, mend)

    sure = sky & (el > 3)
    if sure.sum() < 500:
        sure = sky
    cover = float(np.clip((cloud[sure] - 0.38) / 0.3, 0, 1).mean())
    if bare:  # the frame says where its cloud stood; how much there was all round, and whether the sun got through, the record knows better
        if record is not None:
            cover = float(np.clip(record, cover - 0.25, cover + 0.25))
        return Sky("sheet" if cover > 0.93 else "heap", cover, 0.0, cloud, light, known)
    if cover < 0.03 and not dusk:  # open sky pales toward the land with the air before it, more on some days than on others: ice has fibres, and is not as thick all along a height
        cloud = _sheer(cloud, sure, el)
        own = own * np.clip(cloud / np.maximum(own, 1e-3), 0, 1)
    high = float(np.clip(((cloud > 0.08) & (cloud < 0.55))[sure].mean() * 1.2, 0, 1))
    if shut or cover > 0.93:
        kind = "sheet"
    elif cover < 0.03 and high > 0.1:
        kind = "veil"
    elif cover < 0.12:
        kind = "heap"
    else:
        kind = _sort(cloud * lum, sky, el, side)
    if kind == "heap" and not dusk:  # the viewer has open sky of its own, so only clouds that were really seen need be brought
        cloud, light = _heaps(own, lum, sky, el, behind, mend)
        cloud, known = _tidy(cloud, el), _trust(sky, mend, 0.025)
    return Sky(kind, cover, high, cloud, light, known, _paint(rgb, sky, mend), ember=ember if dusk else None)
