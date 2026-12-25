"""What colour the rock, the sand and the leaves of a place really are, by the word of many photographers.

One photo carries one camera's taste and one person's edit, and no arithmetic can tell all of that from the place. Twenty
photos by twenty people agree only on the place. So the openly licensed photos others took round about are looked at, small,
for what each shows of each kind of thing; each has its own edit worked out and taken off, as with any photo (dress.py); and
the middle one of their answers is believed. None of them needs to be lined up for that, and none goes into the world.
"""

from __future__ import annotations

import hashlib
import io
import json
import time
from pathlib import Path

import numpy as np

from . import dress, net, parts, surface

REACH = 3500  # metres: the same cliffs, the same beach
MOST = 24
LONGEST = 90  # seconds a build goes on asking for their pictures
# what to take for each kind the network names
KINDS = {parts.SAND: surface.SAND, parts.GRASS: surface.GRASS, parts.EARTH: surface.SOIL, parts.TREE: "trees", parts.BUSH: surface.SCRUB, parts.ROCK: "rock"}


def measured(w) -> dict:
    """The satellite's own colour of each kind round about, linear."""
    out, half = {}, 2500
    for k in set(KINDS.values()) - {"trees", "rock"}:
        C = []
        for r in (0, 1):
            g, c, m = w.grids[r], w.data["colours"][r], w.data["classes"][r]
            s = c.shape[0] // m.shape[0]
            if s < 1:
                m = m[:: m.shape[0] // c.shape[0], :: m.shape[0] // c.shape[0]]
                s = 1
            q = c[::s, ::s][:m.shape[0], :m.shape[1]][m[:c.shape[0], :c.shape[1]] == k]
            C.append(q[:: max(1, len(q) // 20000)])
        C = np.concatenate(C)
        if len(C) > 300:
            out[k] = np.median(C, 0)
    T = w.data["trees"]
    if len(T) > 50:
        out["trees"] = np.median(T[np.hypot(T[:, 0], T[:, 2]) < half, 6:9], 0) if (np.hypot(T[:, 0], T[:, 2]) < half).sum() > 50 else np.median(T[:, 6:9], 0)
    tiles = w.data.get("cliffs")
    if tiles:
        N, C = np.concatenate([t[1] for t in tiles]), np.concatenate([t[2] for t in tiles])
        m = (N[:, 1] < .5) & (C[:, 1] < C[:, 0] * 1.06)
        if m.sum() > 300:
            out["rock"] = np.median(C[m], 0)
    return out


def ask(image: np.ndarray, named: tuple[np.ndarray, np.ndarray], own: dict) -> dict | None:
    """One photo's say: {kind: as dress.learn has it}, or None if it is no use (black and white, night, a sunset)."""
    from . import nd as ndimage
    lin = dress.linear(image)
    v = image.astype(np.float32).max(-1) - image.min(-1)
    if np.percentile(v, 90) < 25 or np.median(image) < 45:
        return None
    what, sure = named
    ok = (sure > .6) & (lin.max(-1) < .97) & (lin.max(-1) > .01)
    out = {}
    for p, k in KINDS.items():
        if k not in own:
            continue
        m = ndimage.binary_erosion(what == p, iterations=3) & ok
        if m.mean() < .006:
            continue
        q = lin[m]
        L = q @ dress.LUMA
        q = q[(L > np.percentile(L, 45)) & (L < np.percentile(L, 92))]  # in the light, short of the glints
        out[k] = dress._beside(np.median(q, 0), own[k], int(m.mean() * 4e5))
    if any(max(abs(v[1]), abs(v[2])) > 1.2 for v in out.values()):
        return None  # a sunset, or a filter that left nothing of the colours
    return out or None


def _commons(w, most: int):
    """Small openly licensed pictures from round about, one by one: the picture, its page and its maker."""
    from PIL import Image

    from .sources import commons
    # asked for by the square kilometre: where exactly one stood is nobody's business
    found = [p for p in commons.near(round(w.frame.lat, 2), round(w.frame.lon, 2), REACH, 200) if .5 < p.width / p.height < 2.4 and max(p.width, p.height) >= 900]
    # no more than a few from one maker, whose taste they share, and those nearest first
    by, pick = {}, []
    for p in sorted(found, key=lambda p: float(np.hypot(*w.frame.xz(p.lat, p.lon)))):
        by[p.by] = by.get(p.by, 0) + 1
        if by[p.by] <= 3:
            pick.append(p)
    lost, began = 0, time.monotonic()
    for p in pick[:2 * most]:
        if time.monotonic() - began > LONGEST:
            raise net.Unavailable("Wikimedia Commons is slow just now, so no more of them were asked")
        try:
            yield Image.open(io.BytesIO(commons.glance(p))), p.page, p.by
        except (net.Unavailable, OSError) as e:
            lost += 3 if "left alone" in str(e) else 1  # asked to wait longer than a build should
            if lost >= 3:
                raise net.Unavailable("Wikimedia Commons is busy; run `make` again another time to have them asked" if "429" in str(e) or "left alone" in str(e) else str(e)[:120]) from e


def _folder(at: Path, most: int):
    """The photos in a folder, a maker's first before anybody's second. `credits.json` there may name them: [{"file", "author", "page"}]."""
    from PIL import Image
    said = {}
    if (at / "credits.json").is_file():
        said = {q["file"]: q for q in json.loads((at / "credits.json").read_text())}
    turn, rows = {}, []
    for f in sorted(p for p in at.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")):
        by = str(said.get(f.name, {}).get("author") or f.stem)
        turn[by] = turn.get(by, 0) + 1
        rows.append((turn[by], hashlib.sha1(f.name.encode()).hexdigest(), f, by))
    for n, _, f, by in sorted(rows, key=lambda r: r[:2])[:4 * most]:
        if n > 3:
            return
        try:
            yield Image.open(f), str(said.get(f.name, {}).get("page") or f.name), by
        except OSError:
            continue


def gather(w, folder: Path | None = None, log=print) -> int:
    """Keep the say of each of other people's photos in the world: those in `folder`, or what Wikimedia Commons has. How many spoke."""
    most = 80 if folder else MOST  # those are at hand
    own, said = measured(w), {}
    try:
        for im, page, by in _folder(folder, most) if folder else _commons(w, most):
            im = im.convert("RGB")
            im.thumbnail((640, 640))
            im = np.asarray(im)
            a = ask(im, parts.kinds(im, close=False), own)
            if a:
                said[page] = a | {"by": by}
            if len(said) == most:
                break
    except net.Unavailable as e:
        if not said:
            raise
        log(f"others' photos: {e}")
    w.data["witness"] = said
    if agree(said):
        n = len({a["by"] for a in said.values()})
        w.note("true colours", "surveyed", "photos you gathered" if folder else "Wikimedia Commons", f"what {len(said)} photos by {n} people agree on, each with its own edit worked out and taken off")
        log(f"colours checked against {len(said)} photos by {n} people")
    return len(said)  # fewer than three say nothing, but another day there may be more


def _middle(v: np.ndarray, m: np.ndarray) -> np.ndarray:
    """The weighted middle of each column."""
    out = []
    for c in v.T:
        o = np.argsort(c)
        s = np.cumsum(m[o])
        out.append(np.interp(s[-1] / 2, s - m[o] / 2, c[o]))
    return np.array(out)


def agree(said: dict) -> dict:
    """What the witnesses agree on, for each kind three or more of them show: how its colour differs from the measured one (redder,
    bluer), and how far to believe them, 0 to 1. Each edit is told from the kinds whose measured colour is right, and which those are
    is found out along the way: what everybody has redder than measured is redder."""
    charts = [({k: v for k, v in one.items() if k != "by"}, one.get("by")) for one in said.values()]
    kinds = {k for c, _ in charts for k in c}
    out: dict = {}
    for _ in range(5):
        # what is already known to be so of a kind is no edit
        less = [{k: (v[0], *(np.array(v[1:3]) - (out[k][0] * out[k][1] if k in out else 0)), *v[3:]) for k, v in c.items()} for c, _ in charts]
        now = {}
        for k in kinds:
            V, M, B = [], [], []
            for (c, by), l in zip(charts, less):
                if k in c:
                    e, sure = dress.edit(l, c[k][4:6], k)
                    V.append(np.array(c[k][1:3]) - e * sure)
                    M.append(c[k][3] ** .5 * (.35 + .65 * sure))
                    B.append(by)
            n = len(set(B))
            if n < 3:
                continue
            V, M = np.array(V), np.array(M)
            mid = _middle(V, M)
            spread = _middle(np.abs(V - mid), M).mean() * 1.48
            now[k] = mid, float(np.clip(1 - spread / np.sqrt(n) / .12, 0, 1) * n / (n + 2))
        out = now
    return out
