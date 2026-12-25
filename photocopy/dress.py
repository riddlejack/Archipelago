"""The colours of the place, as the photo saw them.

A satellite measures what colour a field is, ten metres at a time, in numbers that mean the same everywhere. A photo sees it
to the inch, but through the light of the hour, the camera's taste and, often, somebody's edit: oranges pushed, greens
cooled. With the camera known, every pixel of the photo falls on a known kind of ground whose measured colour is known too.
So whatever is in view serves as a colour chart: what the photo does to all the colours near one of them is its edit, and is
taken off (`edit`). Only what is left over says something about the place, and it is believed as far as the satellite can be out.
"""

from __future__ import annotations

import math

import numpy as np

from . import parts, surface

LUMA = np.array([.3, .6, .1], np.float32)
TRUST, OFF = 0.55, 0.16  # how much of what is left over is believed, and the most a measured colour is taken to be out by
REACH = 1500.0  # metres; past this it is the colour of the air
RIM = 12  # metres under the brink that a cliff may be earth and rotten stone
LEAST = 700  # pixels, of a photo about 770 high


def linear(im: np.ndarray) -> np.ndarray:
    v = im.astype(np.float32) / 255
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def _parts(rgb: np.ndarray) -> np.ndarray:
    """Log brightness, and how much red and blue there is beside the green."""
    m = np.maximum(rgb, 1e-4)
    return np.array([np.log(m @ LUMA), np.log(m[0] / m[1]), np.log(m[2] / m[1])])


# what a kind of ground looks like to the network that names a photo's parts
SHOWS = {
    surface.SOIL: (parts.EARTH, parts.SAND, parts.GRASS), surface.GRASS: (parts.GRASS, parts.BUSH), surface.FOREST: (parts.TREE, parts.BUSH, parts.GRASS), surface.ASPHALT: (parts.ROAD,),
    surface.PAVING: (parts.ROAD, parts.EARTH), surface.SAND: (parts.SAND, parts.EARTH), surface.ROCK: (parts.ROCK, parts.HILL), surface.GRAVEL: (parts.SAND, parts.EARTH, parts.ROCK),
    surface.FIELD: (parts.GRASS, parts.EARTH), surface.SCRUB: (parts.BUSH, parts.GRASS, parts.EARTH), surface.COBBLE: (parts.ROAD, parts.EARTH), surface.PITCH: (parts.GRASS,), surface.DECK: (parts.ROAD, parts.OTHER),
}


def learn(w, u: dict, image: np.ndarray, people: np.ndarray | None = None, named: tuple[np.ndarray, np.ndarray] | None = None, sun: tuple[float, float] | None = None) -> dict:
    """{kind of ground, or "trees": (log brightness, red, blue against the world's own; how many pixels)} from one unfolded photo.
    `named` is what each pixel shows and how sure that is (parts.kinds). With it only grass speaks for grass, and a kind the map has a few
    metres to one side of where the photo shows it is still learned from. `sun` is how high it stood and its bearing, in degrees: what lay in
    the shade of the land itself says nothing of its own colour."""
    import cv2
    c, free = u["camera"], u["free"]
    h, wd = free.shape
    lin = linear(cv2.resize(image, (wd, h), interpolation=cv2.INTER_AREA))
    ok = np.ones((h, wd), bool) if people is None else cv2.resize(people.astype(np.float32), (wd, h)) < 0.1
    ok &= (lin.max(-1) < 0.985) & (lin.max(-1) > 0.004)
    if named is not None:
        what = cv2.resize(named[0], (wd, h), interpolation=cv2.INTER_NEAREST)
        what[cv2.resize(named[1], (wd, h), interpolation=cv2.INTER_AREA) < .45] = 255
    survey = u["land"]
    known = ok & (survey > 1 / REACH) & (survey < 1 / 40)
    # a coarse survey gives the network's distances no sure scale, but one scale fits them all, and what stands in front is nearer
    k = 1.0 if u["measured"] or not known.any() else float(np.median(free[known] / survey[known]))
    far = known & (free < survey * k * 1.6) & (free > survey * k / 2)
    ground = ok & (u.get("earth", u["lies"]) & (survey > 1 / REACH) if u["lies"] is not None and u["measured"] else far)
    from .unfold import _on_water
    ground &= ~_on_water(w, c, survey)
    out = {}
    r, q = np.nonzero(ground)
    if len(r):
        R = c.rays(np.column_stack([q + 0.5, r + 0.5]))
        P = c.position + R * (1 / survey[r, q] / (R @ -c.rotation()[:, 2]))[:, None]
        kind, own = np.full(len(r), 255, np.uint8), np.zeros((len(r), 3), np.float32)
        for i in (1, 0):  # the near ring last, over the other
            g, k = w.grids[i], w.data["classes"][i]
            n = k.shape[0]
            a = np.floor((P[:, 0] - g.cx + g.half) / (2 * g.half) * n).astype(int)
            b = np.floor((P[:, 2] - g.cz + g.half) / (2 * g.half) * n).astype(int)
            at = (a >= 0) & (b >= 0) & (a < n) & (b < n)
            kind[at] = k[b[at], a[at]]
            m = w.data["colours"][i].shape[0] / n
            own[at] = w.data["colours"][i][(b[at] * m).astype(int), (a[at] * m).astype(int)]
            if sun is not None and sun[0] > 4:
                dark = surface.shadow(w.ground[i], g.cell, sun[0], math.radians(sun[1]))
                s = dark.shape[0] / n
                kind[at] = np.where(dark[(b[at] * s).astype(int), (a[at] * s).astype(int)], 255, kind[at])
        for k in np.unique(kind):
            m = kind == k
            if k == surface.SAND:  # the foam running over it is not sand
                m &= lin[r, q, 0] > 1.15 * lin[r, q, 2]
            if k in (255, surface.BED, surface.SNOW, surface.ROOFTOP) or m.sum() < LEAST:
                continue
            if named is not None and k in SHOWS:
                m &= np.isin(what[r, q], SHOWS[k])
                if m.sum() < LEAST:
                    continue
            seen = lin[r[m], q[m]]
            key = "trees" if k == surface.FOREST and (u["lies"] is None or not u["measured"]) else int(k)
            out[key] = _beside(np.median(seen, 0), np.median(own[m], 0), int(m.sum()))
        if named is not None:
            # a few metres astray, or behind a bank the photo looks over: the kinds in sight, each against all of its like in the photo
            away = np.hypot(P[:, 0] - c.x, P[:, 2] - c.z)
            for k in np.unique(kind[away < 400]):
                shown = ok & np.isin(what, SHOWS[k][:1]) & (free < 1 / 3) & (free > 1 / REACH) if k in SHOWS else None
                if shown is None or int(k) in out or k == surface.FOREST or shown.sum() < LEAST:
                    continue
                m = (kind == k) & (away < 400)
                if m.sum() > 100:
                    out[int(k)] = _beside(np.median(lin[shown], 0), np.median(own[m], 0), int(shown.sum()) // 3)
    # what stands up and is green
    T = w.data["trees"]
    if len(T):
        green = ok & ~ground & (free > 1 / 600) & (free < 1 / 6) & (np.isin(what, (parts.TREE, parts.BUSH)) if named is not None else True) & (lin[..., 1] > lin[..., 2] * 1.15) & (lin[..., 1] > lin[..., 0] * 0.92)
        near = np.hypot(T[:, 0] - c.x, T[:, 2] - c.z) < 900
        if green.sum() > 3 * LEAST and near.sum() > 5:
            out["trees"] = _beside(lin[green].mean(0), T[near, 6:9].mean(0), int(green.sum()))
    return out


def _beside(seen: np.ndarray, own: np.ndarray, n: int) -> tuple:
    """How the photo has a colour against what it measures: brighter, redder, bluer; from how many pixels; and which colour that is, red and blue beside green."""
    a, b = _parts(seen), _parts(own)
    return (*(float(v) for v in a - b), n, float(b[1]), float(b[2]))


def edit(one: dict, hue: tuple[float, float], but=None) -> tuple[np.ndarray, float]:
    """What a photo's light, camera and editing did to colours like `hue`, going by everything in it whose colour is known, except `but`:
    how much redder and bluer it made them, and how sure that is, 0 to 1. The nearer in hue, the more a thing says: an edit moves oranges and leaves blues."""
    s, n = np.zeros(2), 0.0
    for k, v in one.items():
        if k == but or len(v) < 6:
            continue
        m = v[3] ** 0.5 * np.exp(-((v[4] - hue[0]) ** 2 + (v[5] - hue[1]) ** 2) / (2 * 0.45**2))
        s += m * np.array(v[1:3])
        n += m
    return s / (n + 1e-9), n / (n + 40.0)


def unedited(one: dict, seen: np.ndarray) -> np.ndarray:
    """What to multiply a linear colour in a photo by to have it as it is, going by the ground in it, whose colour is known.
    Leaves have no say in what a wall is painted: they shine with the sky's blue, whatever the edit."""
    hue, off = _parts(seen)[1:], np.zeros(2)
    for _ in range(3):  # what it was before the edit says which part of the edit was its
        e, sure = edit(one, hue - off, "trees")
        off = e * sure
    return np.exp([-off[0], 0.0, -off[1]])


def left(one: dict, off, hue: tuple[float, float], but=None, most: float = OFF) -> np.ndarray:
    """What a photo says of a colour once its edit is taken off: redder and bluer than measured by so much."""
    e, sure = edit(one, hue, but)
    # with nothing to judge the edit by, what is seen is more likely the edit than the place
    return np.clip((np.asarray(off, float) - e * sure) * TRUST * (0.3 + 0.7 * sure), -most, most)


def rock(w, u: dict, image: np.ndarray, people: np.ndarray | None = None, sun: tuple[float, float] | None = None) -> dict | None:
    """What colour the cliffs are in one unfolded photo, against the world's own: `hue`, red and blue beside green for all of the
    rock, `beds`, how each metre and a half of height differs from the rest, at heights `y`, and `rim`, how the earth and rotten stone
    in each metre under the brink do, from the top down. `earth` is the colour of the bare shoulder over them, as the world would have to
    paint it: the photo has it so much darker or redder than the wall, once the light each of them stood in is taken off."""
    import cv2
    from . import nd as ndimage

    from . import cliffs
    tiles = w.data.get("cliffs")
    if not tiles:
        return None
    c, free, land = u["camera"], u["free"], u["land"]
    h, wd = free.shape
    ok = ~ndimage.binary_dilation(u["above"], iterations=3)
    if people is not None:
        ok &= cv2.resize(people.astype(np.float32), (wd, h)) < .1
    P, N, C = (np.concatenate([t[k] for t in tiles]) for k in range(3))
    q, d = c.project(P)
    i, j = np.floor(q[:, 0]).astype(int), np.floor(q[:, 1]).astype(int)
    m = (d > 4) & (d < REACH) & (i >= 0) & (j >= 0) & (i < wd) & (j < h)
    P, N, C, d, i, j = P[m], N[m], C[m], d[m], i[m], j[m]
    front = np.full((h, wd), np.inf)
    np.minimum.at(front, (j, i), d)
    front = ndimage.minimum_filter(front, 7)
    see = c.position - P
    lie = N
    # steep, turned to the lens, nothing before it in the world or in the photo
    m = P[:, 1] > (4 - w.origin_elevation if w.data.get("ocean") else -np.inf)  # not the wet foot
    m &= ok[j, i] & (d < front[j, i] * 1.04 + 1) & (N[:, 1] < .85) & ((N * see).sum(1) > .15 * np.linalg.norm(see, axis=1))
    m &= land[j, i] * d < 1.15 + 6 / d
    if m.any():  # the network's distances are right but for one scale
        near = free[j, i] * d
        m &= near < 2 * np.median(near[m])
    if m.sum() < 2 * LEAST:
        return None
    lin = linear(cv2.GaussianBlur(cv2.resize(image, (wd, h), interpolation=cv2.INTER_AREA), (0, 0), .8))[j[m], i[m]]
    own, y, down, flat = C[m], P[m, 1] + w.data["rock"].sway(*P[m].T), cliffs.under_brink(w, *P[m].T), N[m, 1]
    bare = (lin[:, 1] < lin[:, 0] * 1.06) & (lin.max(1) < .95) & (lin.max(1) > .01)  # leaves say nothing about the stone
    if bare.sum() < LEAST:
        return None
    lin, own, y, down, flat = lin[bare], own[bare], y[bare], down[bare], flat[bare]
    light = .15 + .2 * (1 + flat)  # of the sky, beside a sun of one
    if sun is not None and sun[0] > 0:
        up, way = math.radians(sun[0]), math.radians(sun[1])
        light = light + np.maximum(lie[m][bare] @ np.array([math.sin(way) * math.cos(up), math.sin(up), -math.cos(way) * math.cos(up)]), 0)
    log = lambda a: np.log(np.maximum(a, 1e-3))
    # the brink is no bed: it goes up and down with the land
    wall, rim = (down > RIM) & (flat < .5), np.zeros((RIM, 3))
    if wall.sum() < LEAST:
        wall = flat < .5
    else:
        half = lambda v: np.median(log(v[(q := v @ LUMA) >= np.median(q)]), 0)  # the brighter half, out of the cracks
        below = wall & (down < 2.2 * RIM)  # the stone just under it, and not the wall's shaded foot
        stone, n = half(lin[below if below.sum() > LEAST else wall]), np.zeros(RIM)
        for t in range(RIM):
            v = lin[(down >= t) & (down < t + 1)]
            n[t] = len(v)
            if len(v) > 40:
                rim[t] = (half(v) - stone) * n[t] / (n[t] + 60)
        rim = ndimage.gaussian_filter1d(rim, .8, axis=0, mode="nearest")
        if (n > 40).sum() < RIM / 2:
            rim[:] = 0
    if wall.sum() < LEAST:
        return None
    earth, over = None, (flat > .58) & (down < RIM)
    if over.sum() > LEAST / 4:
        stone = wall & (down < 3 * RIM)
        stone = stone if stone.sum() > LEAST else wall
        # both by their brighter half, out of the cracks and from between the bushes
        a, b = (np.median(v[(q := v @ LUMA) >= np.median(q)], 0) for v in ((lin / light[:, None])[k] for k in (over, stone)))
        earth = (np.median(own[stone], 0) * np.clip(a / np.maximum(b, 1e-3), .15, 1.2)).tolist()
    lin, own, y = lin[wall], own[wall], y[wall]
    L = lin @ LUMA
    lit = L > np.percentile(L, 70)  # walls stand in their own shade more than the ground does
    a, b = _parts(np.median(lin[lit], 0)), _parts(np.median(own, 0))
    k = np.floor(y / 1.5).astype(int)
    lo = k.min()
    k -= lo
    n = np.bincount(k)
    beds = np.zeros((len(n), 3))
    for t in np.flatnonzero(n > 40):
        v = lin[k == t]
        l = v @ LUMA
        beds[t] = np.median(log(v[l >= np.median(l)]), 0)
    known = n > 40
    beds[known] -= np.average(beds[known], axis=0, weights=np.sqrt(n[known]))
    sure = n / (n + 60.0)
    return dict(light=float(a[0] - b[0]), hue=[float(a[1] - b[1]), float(a[2] - b[2])], own=[float(b[1]), float(b[2])], y=((np.arange(len(n)) + lo + .5) * 1.5).tolist(), beds=(beds * sure[:, None]).tolist(), rim=rim.tolist(), earth=earth, n=int(bare.sum()))


def _shared(one: dict) -> float | None:
    """The brightness everything on the ground in a photo has in common, which is the light and the camera."""
    a = np.array(sorted((v[0], v[3] ** 0.5) for k, v in one.items() if k != "trees"))
    return a[np.searchsorted(np.cumsum(a[:, 1]), a[:, 1].sum() / 2), 0] if len(a) else None


def rocks(seen: dict, ground: dict, said: dict | None = None):
    """What to multiply a cliff by, given heights and metres under the brink, from every photo's reading of it and of the ground, and from what others' photos
    of these cliffs agree on (witness.py); None if none has seen one."""
    from .witness import agree
    many = agree(said or {}).get("rock")
    much = [v["light"] - _shared(ground[k]) for k, v in seen.items() if v and ground.get(k) and _shared(ground[k]) is not None]
    hues = [left(ground.get(k) or {}, v["hue"], v.get("own", (0.05, -0.2)), most=1.5 * OFF) for k, v in seen.items() if v]  # a face is hardly seen from above: its measured colour is that of what fell off it
    seen = [v for v in seen.values() if v]
    if not seen and not many:
        return None
    n = np.array([v["n"] for v in seen], float) ** .5
    r, b = np.average(hues, axis=0, weights=n) if seen else (0.0, 0.0)
    if many:
        r, b = _agreed((r, b), many, 3 * OFF)
    m = np.exp([r, 0.0, b])
    m /= (m * LUMA).sum() / LUMA.sum()
    m *= np.exp(np.clip(.7 * np.mean(much), -.12, .55)) if much else 1  # dark may only be shade; bright can only be the stone

    def at(y: np.ndarray, down: np.ndarray | None = None) -> np.ndarray:
        if not seen:
            return np.broadcast_to(m, (len(y), 3))
        beds = sum(k * np.stack([np.interp(y, v["y"], np.array(v["beds"])[:, q], 0, 0) for q in range(3)], -1) for k, v in zip(n, seen)) / n.sum()
        light = (beds @ LUMA)[:, None]  # half of that may be shade
        # one bed is redder than the next in the place too, but an edit draws them further apart
        out = m * np.exp(np.clip(.45 * light + .6 * (beds - light), -.6, .45))
        if down is not None and any("rim" in v for v in seen):
            rim = sum(k * np.stack([np.interp(down, np.arange(RIM) + .5, np.array(v["rim"])[:, q], right=0) for q in range(3)], -1) for k, v in zip(n, seen) if "rim" in v) / n.sum()
            light = (rim @ LUMA)[:, None]
            out = out * np.exp(np.clip(.75 * light + .6 * (rim - light), -1.3, .5))
        return out
    at.base = m
    loam = [(k, v["earth"]) for k, v in zip(n, seen) if v.get("earth")]
    at.earth = np.clip(np.average([q for _, q in loam], axis=0, weights=[k for k, _ in loam]) * m, .01, .6) if loam else None
    return at


def _agreed(one, many: tuple[np.ndarray, float], most: float) -> np.ndarray:
    """A hue by one's own photos, drawn to what many people's agree on as far as they do."""
    v, trust = many
    return np.asarray(one) * (1 - trust) + np.clip(v * .9, -most, most) * trust


def tarmac(seen: dict, laid: np.ndarray) -> tuple[np.ndarray, float] | None:
    """What the tar of the roads here is like by the photos that show enough of one, beside the ground on both sides of it, and how sure that is.
    `laid` is what the world had taken it for. A whole state's roads are of one stone only on the whole."""
    at, much = np.zeros(3), 0.0
    for one in seen.values():
        v = one.get(surface.ASPHALT)
        beside = {k: q for k, q in one.items() if k != surface.ASPHALT}
        light = _shared(beside)
        if v is None or v[3] < 2000 or light is None:
            continue
        a, b = left(one, v[1:3], v[4:6] if len(v) > 5 else (0.0, 0.0), surface.ASPHALT)
        at += v[3] ** .5 * (np.log(laid) + [a, 0, b] + np.clip(v[0] - light, -1, 1))
        much += v[3] ** .5
    return (np.clip(np.exp(at / much), .025, .32), float(np.clip(much / 120, 0, .9))) if much else None


def tints(seen: dict, said: dict | None = None) -> dict:
    """What to multiply each kind by, from every photo's reading and from what others' photos of the place agree on (witness.py)."""
    from .witness import agree
    others = agree(said or {})
    sums: dict = {}
    for one in seen.values():
        lum, shared = [k for k in one if k != "trees"], _shared(one)
        for k, v in one.items():
            t = np.array([0.6 * (v[0] - shared) if k != "trees" and len(lum) > 1 else 0.0, *left(one, v[1:3], v[4:6] if len(v) > 5 else (0.0, -0.3), k)])
            s = sums.setdefault(k, [np.zeros(3), 0.0])
            s[0] += t * v[3] ** 0.5
            s[1] += v[3] ** 0.5
    for k in others:
        if k != "rock":
            sums.setdefault(k, [np.zeros(3), 0.0])
    out = {}
    for k, (t, n) in sums.items():
        l, a, b = np.clip(t / n if n else t, *((-1, 1) * np.array([[0.45, OFF, OFF]]).T).T)
        if k == surface.SOIL and n and t[0] < 0:  # peat is a quarter as bright as dry loam, and a strip narrower than the satellite's pixels has its neighbours' colour
            l = max(float(t[0] / n), -1.0)
        if k in others:
            a, b = _agreed((a, b), others[k], OFF if k == "trees" else 1.5 * OFF)  # leaves mirror the sky in every photo, and will here
        elif k == "trees":  # what colour the leaves had turned that day only the photo knows, but it may have been worked on
            a, b = .5 * a, .5 * b
        else:  # one photo has the light of its hour and whatever was done to it since in every colour: the hue the satellite measured stands
            a = b = 0.0
        m = np.exp([a, 0.0, b])
        out[k] = (m * np.exp(l) / float((m * LUMA).sum() / LUMA.sum())).astype(np.float32)
    return out


def dress(colour: np.ndarray, kinds: np.ndarray, t: dict) -> np.ndarray:
    """A ring's colours with the photo's say in them."""
    import cv2
    if not any(k != "trees" for k in t):
        return colour
    table = np.ones((256, 3), np.float32)
    for k, v in t.items():
        if k != "trees":
            table[k] = v
    n = colour.shape[0]
    m = table[kinds]
    if kinds.shape[0] != n:
        m = cv2.resize(m, (n, n), interpolation=cv2.INTER_AREA)
    return np.clip(colour * m, 0.004, 0.95)
