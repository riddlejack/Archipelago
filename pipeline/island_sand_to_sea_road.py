"""Sand to sea island: the road to the lighthouse, graded as a road is built, for the road's own mesh (road.ts).

Called by the bake (pipeline/island_sand_to_sea.py, `bake --layout c|cb|t`), which owns the ground: the road is laid
out and graded before the heights are written, the ground is cut and filled to it, and road.json is written beside
the heights. Running this module re-bakes the layout:

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_road --layout cb

1. Where. OpenStreetMap's ways (registered on the survey) lie on the asphalt within a metre or two. The 2024 25 cm
   orthophoto shows the asphalt itself: a cool grey (sRGB about 142 151 153, blue over red by about 11 levels)
   against the limestone's neutral grey, so each metre along a way the asphalt's two edges are found across it, and
   the run of them, smoothed along the way, gives the road's own centre. Where a pale line (a wall's lit top) runs
   just past an edge on the side where the ground falls away, a parapet is marked on that side.
2. One road. The ways that meet end to end (within JOIN metres) are one chain, drawn as one strip: on the cape the
   Ma-2210's climb, its last hairpins, the loop under the lighthouse's terraces and the lane up their west side are
   one road from the cut to the car park, with no joins to break it (Jack, October 10, saw gaps in it).
3. One width. The asphalt found each metre swings (4.4 to 7 m: parked cars, shadows, dust on the edge); a road is
   built to one width (he found it too uneven), so each chain takes the median of what was found on it. No
   lay-bys: none is placed from his photographs yet.
4. The grade, as an engineer sets it. A road's long section is smooth and its cross-section level but for a small
   camber (his note: it followed the rocks until nearly concave, and must behave as a true road). The long section is the survey's own bench under the road (the median of the ground across the middle of
   the asphalt each metre: the bench is the road, so the cut wall at one edge and the drop at the other are left
   out), run through a median of PROFILE_MEDIAN metres and a Gaussian of PROFILE_SIGMA; across it the crown falls
   CAMBER to each edge. Where the road runs into the lighthouse's car park (lighthouse-plan.json's terrace of that
   name, paved in asphalt), the grade comes to the car park's level and holds it to the road's end up the lane: the
   car park and the road are one level piece meeting the terraces (the road's edges a centimetre over the deck, its
   crown CAMBER above them), and the car park's edges the road runs across carry no wall where it crosses them
   (road.json `endsIn.openSpans`, read by lighthouse.ts; an edge beside the road keeps its wall: a retaining wall at
   the road's edge).
5. Cut and fill. The ground is made to lie under the road everywhere (envelope): under the asphalt and SHOULDER
   past it, DEPTH below the surface; past that a cut face rises at CUT (rock) and a fill falls at FILL, for at most
   FILL_REACH (past that the ground is the survey's: a retaining wall or the cliff). The bake applies the same
   envelope again after the lighthouse's terraces are seated, to the 0.5 m window and the 2 m heights, so nothing
   the engine draws stands above the asphalt (Jack, October 10: objects showed through the asphalt).

road.json: per chain the stations a metre apart, [slab x, slab z, width m, y] with y the graded centre's height
(the island's metres), the parapets as runs of station indices, `graded: true` and the camber; road.ts lays the
asphalt on that grade and reads no ground for it.
"""
import argparse
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site/public/_islands/sand-to-sea"
STEP = 1.0             # metres between stations along a road
ACROSS = 8.0           # metres either side of the centreline searched for the asphalt's edges
ASPHALT = 6.0          # blue over red (sRGB levels, blurred over 25 cm) above which a pixel is asphalt
WIDTH = (4.4, 7.0)     # the widths kept (the Ma-2210 here is two narrow lanes; parked cars widen what is found)
SHIFT = 2.5            # metres the centre may move off the mapped line
PALE = 12.0            # sRGB levels by which a parapet's lit top stands over the stone past it
DROP = 1.0             # metres the ground 5 m past an edge must fall for a parapet there
JOIN = 3.0             # metres within which two ways' ends are one point (one road)
# the grade
CAMBER = 0.02          # the crown's fall to each edge, per metre across (2 %: 5 cm over a 5.5 m road's half)
SHOULDER = 0.3         # metres past the asphalt's edge the ground is held at the edge's level
DEPTH = 0.05           # the ground under the asphalt this far below its surface (road.ts lifts the mesh LIFT over it)
CUT = 10.0             # a cut's face past the shoulder: metres up per metre out (84 degrees: the cape's cuts are rock,
                       # and the survey's own faces are kept; only what stands into the shoulder is trimmed)
FILL = 1.5             # a fill's fall past the shoulder: metres down per metre out (56 degrees: rubble and dry stone)
FILL_REACH = 2.0       # metres past the shoulder a fill is built
PROFILE_MEDIAN = 9     # metres: the running median of the bench's height along the road
PROFILE_SIGMA = 5.0    # metres: the Gaussian after it (vertical curves of 15 to 30 m)
APRON_OPEN = 0.3       # metres past the asphalt within which a car park's edge counts as crossed by the road
APRON_CROSS = 1.5      # an edge counts as run across where the road's centre comes this close to it (else beside)
REFILL_PAST = 15       # stations past the car park's edge where the fill is laid again after the terraces' seat
REFILL_SLOPE, REFILL_REACH = 0.67, 4.0   # that fill an embankment's (1 down in 1.5 out), for up to 4 m out
APRON_EASE = 20.0      # metres before the car park over which the grade comes to its level


def running_median(v, half):
    out = np.full_like(v, np.nan)
    for i in range(len(v)):
        w = v[max(0, i - half):i + half + 1]
        w = w[~np.isnan(w)]
        if len(w) >= max(3, half // 2):
            out[i] = np.median(w)
    return out


def smooth(v, sigma):
    """Gaussian along the road, NaNs filled from their neighbours first (the ends held)."""
    i = np.arange(len(v))
    good = ~np.isnan(v)
    if not good.any():
        return v
    v = np.interp(i, i[good], v[good])
    k = np.arange(-int(3 * sigma), int(3 * sigma) + 1)
    w = np.exp(-0.5 * (k / sigma) ** 2)
    w /= w.sum()
    p = np.pad(v, len(k) // 2, mode="edge")
    return np.convolve(p, w, mode="valid")


def runs_of(on, least=5):
    """Index runs [from, to] where `on` holds for more than `least` stations."""
    runs, i = [], 0
    while i < len(on):
        if on[i]:
            j = i
            while j + 1 < len(on) and on[j + 1]:
                j += 1
            if j - i >= least:
                runs.append([int(i), int(j)])
            i = j + 1
        else:
            i += 1
    return runs


def inside_poly(poly, x, z):
    """Even-odd test of points (x, z) against a polygon [[x, z], ...] (arrays broadcast)."""
    x, z = np.asarray(x, float), np.asarray(z, float)
    c = np.zeros(np.broadcast(x, z).shape, bool)
    n = len(poly)
    for i in range(n):
        x0, z0 = poly[i]
        x1, z1 = poly[(i + 1) % n]
        cross = ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / ((z1 - z0) or 1e-12) + x0)
        c ^= cross
    return c


# --- 1. where: the asphalt on the orthophoto -------------------------------------------------------------------


def measure(frame, lines, height, log=print):
    """Each way's centre moved onto the asphalt the orthophoto shows, a station a metre, in slab metres, with the
    width found there (NaN where none was) and the parapets. `lines`: [(way dict, slab polyline (n, 2))];
    `height(xs, zs)`: the composed ground at slab metres."""
    import cv2
    import rasterio
    from rasterio.merge import merge
    from pyproj import Transformer
    from pipeline import island_sand_to_sea_cape as C

    to_utm = Transformer.from_crs(C.EPSG_GEO, C.EPSG_SHEET, always_xy=True)
    to_geo = Transformer.from_crs(C.EPSG_SHEET, C.EPSG_GEO, always_xy=True)

    def slab_to_utm(xs, zs):
        lon, lat = frame.to_lonlat(np.asarray(xs, float), np.asarray(zs, float))
        return np.array(to_utm.transform(lon, lat))

    def utm_to_slab(E, N):
        lon, lat = to_geo.transform(np.asarray(E, float), np.asarray(N, float))
        return np.array(frame.to_slab(lat, lon))

    res = []
    for wy, p in lines:
        E, N = slab_to_utm(p[:, 0], p[:, 1])
        Q = np.stack([E, N], 1)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(Q, axis=0).T))])
        n = max(2, int(round(s[-1] / STEP)) + 1)
        si = np.linspace(0, s[-1], n)
        res.append((wy, np.stack([np.interp(si, s, Q[:, 0]), np.interp(si, s, Q[:, 1])], 1)))
    allq = np.concatenate([q for _, q in res])
    box = (allq[:, 0].min() - ACROSS - 2, allq[:, 1].min() - ACROSS - 2, allq[:, 0].max() + ACROSS + 2, allq[:, 1].max() + ACROSS + 2)
    files = sorted(C.ORTHO_DIR.glob("pnoa2024-25cm-*.tif"))
    ds = [rasterio.open(f) for f in files]
    try:
        arr, tr = merge(ds, bounds=box, res=0.25, nodata=0)
    finally:
        for d in ds:
            d.close()
    rgb = np.moveaxis(arr[:3], 0, -1).astype(np.float32)
    br = cv2.GaussianBlur(rgb[..., 2] - rgb[..., 0], (0, 0), 1.0)
    hole = rgb.sum(-1) == 0
    lum = cv2.GaussianBlur(rgb.mean(-1), (0, 0), 0.5)

    def at(img, E, N, fill=np.nan):
        c = ((np.asarray(E) - tr.c) / 0.25 - 0.5).astype(np.float32)
        rr = ((tr.f - np.asarray(N)) / 0.25 - 0.5).astype(np.float32)
        return cv2.remap(img, c.reshape(1, -1), rr.reshape(1, -1), cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=fill)[0]

    offs = np.arange(-ACROSS, ACROSS + 1e-6, 0.25)
    mid = len(offs) // 2
    out = []
    for wy, Q in res:
        t = np.gradient(Q, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        nrm = np.stack([-t[:, 1], t[:, 0]], 1)                       # the left of the way's own direction
        cen, wid = np.full(len(Q), np.nan), np.full(len(Q), np.nan)
        for i, (q, m) in enumerate(zip(Q, nrm)):
            v = at(br, q[0] + m[0] * offs, q[1] + m[1] * offs)
            if np.isnan(v).any() or at(hole.astype(np.float32), [q[0]], [q[1]], 1)[0] > 0:
                continue
            win = np.arange(mid - 8, mid + 9)
            st = win[np.argmax(v[win])]
            if v[st] < ASPHALT + 1:
                continue
            a = b = st
            while a > 0 and v[a - 1] >= ASPHALT:
                a -= 1
            while b < len(v) - 1 and v[b + 1] >= ASPHALT:
                b += 1
            lo, hi = offs[a] - 0.125, offs[b] + 0.125
            if WIDTH[0] - 1.0 <= hi - lo <= WIDTH[1] + 1.5:
                cen[i], wid[i] = (lo + hi) / 2, hi - lo
        c = np.clip(smooth(running_median(cen, 7), 3.0), -SHIFT, SHIFT)
        w = np.clip(smooth(running_median(wid, 7), 3.0), *WIDTH)
        # the ends of a way meet the next way's: they keep the mapped line there, so the joins stay joined
        ramp = np.clip(np.minimum(np.arange(len(Q)), np.arange(len(Q))[::-1]) / 8.0, 0, 1)
        c *= ramp
        # the mapped line is a polyline (OpenStreetMap's nodes a few metres apart, corners at each): the road's own line
        # is that moved onto the asphalt and smoothed along its length (sigma 2 m; its ends held where the next way
        # meets it), so a hairpin is a curve, not a fan of chords
        P = Q + nrm * c[:, None]
        Ps = np.stack([smooth(P[:, 0], 2.0), smooth(P[:, 1], 2.0)], 1)
        P = P + (Ps - P) * ramp[:, None]
        xs, zs = utm_to_slab(P[:, 0], P[:, 1])
        # A parapet: the orthophoto shows its lit top as a pale line just past the asphalt's edge (brighter than the
        # stone beyond it), on the side where the ground falls away (the heights 5 m out under the road's).
        side = {}
        for name, sgn in (("left", 1), ("right", -1)):
            top = np.max([at(lum, *(P + nrm * (sgn * (w / 2 + d))[:, None]).T) for d in (0.15, 0.4, 0.65, 0.9)], axis=0)
            beyond = np.median([at(lum, *(P + nrm * (sgn * (w / 2 + d))[:, None]).T) for d in (1.75, 2.5, 3.25, 4.0)], axis=0)
            ex, ez = utm_to_slab(*(P + nrm * (sgn * (w / 2 + 5.0))[:, None]).T)
            drop = height(xs, zs) - height(ex, ez)
            side[name] = (running_median(top - beyond, 2) > PALE) & (running_median(drop, 2) > DROP)
        out.append({"way": wy, "P": np.stack([xs, zs], 1), "found": wid, "widthSmoothed": w, "moved": np.abs(c),
                    "left": side["left"], "right": side["right"]})
        log(f"road {wy['id']}: {len(P)} stations, asphalt found at {np.mean(~np.isnan(wid)) * 100:.0f}%, width found median "
            f"{np.nanmedian(wid):.2f} m (p10 {np.nanpercentile(wid, 10):.2f}, p90 {np.nanpercentile(wid, 90):.2f}), centre moved "
            f"{np.median(np.abs(c)):.2f} m (max {np.abs(c).max():.2f})")
    return out


# --- 2. one road: the ways that meet end to end, chained -------------------------------------------------------


def chain(measured, log=print):
    """The measured ways joined end to end into chains (a way reversed where it runs the other way), resampled a
    station a metre; a chain is a path through ways whose ends lie within JOIN of each other, and stops at a fork."""
    ends = []                                     # (way index, 0 start / 1 end, point)
    for k, m in enumerate(measured):
        ends += [(k, 0, m["P"][0]), (k, 1, m["P"][-1])]

    def partners(k, e):
        p = measured[k]["P"][0 if e == 0 else -1]
        return [(k2, e2) for k2, e2, q in ends if k2 != k and math.hypot(*(q - p)) < JOIN]

    used, chains = set(), []
    # start from an end with no partner (or a fork), else anywhere
    order = sorted(range(len(measured)), key=lambda k: min(len(partners(k, 0)), len(partners(k, 1))))
    for k0 in order:
        if k0 in used:
            continue
        e0 = 0 if len(partners(k0, 0)) != 1 else 1        # walk away from the free end
        seq, k, e = [], k0, e0
        while True:
            used.add(k)
            seq.append((k, e == 1))                         # reversed when we enter at its end
            out_end = 1 - e
            nxt = [(k2, e2) for k2, e2 in partners(k, out_end) if k2 not in used]
            if len(nxt) != 1 or len(partners(k, out_end)) != 1:
                break
            k, e = nxt[0]
        # (a way entered at its start runs forward; one entered at its end is reversed)
        P, found, left, right, ways = [], [], [], [], []
        for k, rev in seq:
            m = measured[k]
            p, f, l_, r_ = m["P"], m["found"], m["left"], m["right"]
            if rev:
                p, f, l_, r_ = p[::-1], f[::-1], r_[::-1], l_[::-1]     # (reversed, its left is the chain's right)
            if P:
                p, f, l_, r_ = p[1:], f[1:], l_[1:], r_[1:]           # the shared end once
            i0 = sum(len(a) for a in P)
            P.append(p); found.append(f); left.append(l_); right.append(r_)
            ways.append({"osmWay": m["way"]["id"], "ref": m["way"]["tags"].get("ref"), "kind": m["way"]["tags"].get("highway"),
                         "reversed": bool(rev), "from": int(i0), "to": int(i0 + len(p) - 1)})
        P, found, left, right = np.concatenate(P), np.concatenate(found), np.concatenate(left), np.concatenate(right)
        # one station a metre along the chain (the ways' own stations are a metre apart but the joins are not)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
        n = max(2, int(round(s[-1] / STEP)) + 1)
        si = np.linspace(0, s[-1], n)
        near = np.clip(np.searchsorted(s, si), 0, len(s) - 1)
        Pn = np.stack([np.interp(si, s, P[:, 0]), np.interp(si, s, P[:, 1])], 1)
        # the corners at the joins rounded as the ways' own lines are (sigma 2 m), the chain's two ends held
        ramp = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / 6.0, 0, 1)
        Ps = np.stack([smooth(Pn[:, 0], 2.0), smooth(Pn[:, 1], 2.0)], 1)
        Pn = Pn + (Ps - Pn) * ramp[:, None]
        for w in ways:
            w["from"], w["to"] = int(np.searchsorted(si, s[w["from"]])), int(min(n - 1, np.searchsorted(si, s[w["to"]])))
        chains.append({"P": Pn, "found": found[near], "left": left[near], "right": right[near], "ways": ways})
        log(f"road: one chain of {len(ways)} way(s) ({', '.join(str(w['osmWay']) + (' reversed' if w['reversed'] else '') for w in ways)}), "
            f"{si[-1]:.0f} m")
    return chains


# --- 3, 4. one width and the grade -------------------------------------------------------------------------------


def reverse(ch):
    """A chain run the other way (its left becomes its right)."""
    n = len(ch["P"])
    ch.update(P=ch["P"][::-1].copy(), found=ch["found"][::-1].copy(), left=ch["right"][::-1].copy(), right=ch["left"][::-1].copy())
    ch["ways"] = [{**w, "reversed": not w["reversed"], "from": n - 1 - w["to"], "to": n - 1 - w["from"]} for w in ch["ways"][::-1]]
    return ch


def grade(ch, h, aprons=(), log=print):
    """In place on a chain: its one width, its long section (`y`, the centre's height) and where it ends in a car
    park. `h` is the composed ground (the bake's 0.5 m grid, h[j, i] at slab x = i / 2, z = j / 2); `aprons`: [(name, polygon in slab
    metres, level)], level pieces the road runs into and ends in (a chain that starts in one is turned round first)."""
    from pipeline.island_sand_to_sea import sample_h
    for _, poly, _ in aprons:
        ins = inside_poly(poly, ch["P"][:, 0], ch["P"][:, 1])
        if ins.any() and np.flatnonzero(ins)[0] < len(ins) / 2:
            reverse(ch)
    P = ch["P"]
    n = len(P)
    t = np.gradient(P, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    nrm = np.stack([-t[:, 1], t[:, 0]], 1)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(P, axis=0).T))])
    # the car parks it runs into: from the first station inside one (its stations past that are the deck's)
    end, apron = n, None
    for name, poly, level in aprons:
        ins = inside_poly(poly, P[:, 0], P[:, 1])
        if ins.any():
            # the run into it from the chain's far end (the car park is where the road ends)
            k = int(np.flatnonzero(ins)[0])
            if k > n * 0.5:
                apron = {"name": name, "level": float(level), "enters": k, "s": float(s[k]), "poly": poly}
    # one width: the median of what the orthophoto found along it, short of the car park
    f = ch["found"][: apron["enters"] if apron else n]
    w = float(np.clip(np.round(np.nanmedian(f) * 10) / 10, *WIDTH))
    # the bench under the road: the ground across the middle of the asphalt, each station
    us = np.arange(-(w / 2 - 0.75), w / 2 - 0.75 + 1e-6, 0.5)
    X = P[:, 0][:, None] + nrm[:, 0][:, None] * us[None, :]
    Z = P[:, 1][:, None] + nrm[:, 1][:, None] * us[None, :]
    bench = np.median(sample_h(h, X, Z), axis=1)
    y = smooth(running_median(bench, PROFILE_MEDIAN // 2), PROFILE_SIGMA)
    if apron:
        # the grade comes to the car park's level over APRON_EASE metres before it (a smoothstep), and holds it from
        # there to the road's end (the lane up the terraces' west side): the car park and the road are one level piece
        e = np.clip((s - (apron["s"] - APRON_EASE)) / APRON_EASE, 0, 1)
        e = e * e * (3 - 2 * e)
        # (the edges come to the deck: the crown stands the camber over it, so the road lies on the deck, not in it)
        y = y + (apron["level"] + CAMBER * w / 2 + 0.002 - y) * e
        # the spans of the car park's edges the road runs across (lighthouse.ts draws no wall or parapet on them; the
        # plan's edges in order, from and to as fractions along the edge), sampled every quarter metre
        poly, half = apron.pop("poly"), w / 2 + APRON_OPEN
        tail = P[apron["enters"] - 8:]
        openings = []
        for i in range(len(poly)):
            a, b = np.array(poly[i]), np.array(poly[(i + 1) % len(poly)])
            u = np.linspace(0, 1, max(2, int(np.hypot(*(b - a)) / 0.25) + 1))
            q = a[None, :] + (b - a)[None, :] * u[:, None]
            dd = np.hypot(q[:, None, 0] - tail[None, :, 0], q[:, None, 1] - tail[None, :, 1])
            d = dd.min(axis=1)
            # an edge beside the road keeps its wall up the lane (a retaining wall at the road's edge); on the way in,
            # where the fill is laid again over the seat, it is buried and goes
            near = apron["enters"] - 8 + int(np.unravel_index(np.argmin(dd), dd.shape)[1])
            if d.min() > APRON_CROSS and near >= apron["enters"] + REFILL_PAST:
                continue
            for r0, r1 in runs_of(d < half, least=0):
                openings.append([i, round(float(u[max(r0 - 1, 0)]), 3), round(float(u[min(r1 + 1, len(u) - 1)]), 3)])
        apron["openSpans"] = openings
        # where the ground is filled to the road again once the terraces are seated (their seat keeps the ground
        # down to a wall's foot along every edge; across the way in there is no wall, so the road's fill wins): from
        # before the rise to the car park to REFILL_PAST metres in
        ch["refill"] = (max(0, int(np.searchsorted(s, apron["s"] - APRON_EASE)) - 10), min(n - 1, apron["enters"] + REFILL_PAST))
        ch["deck"] = (poly, apron["level"])
    ch.update(P=P, s=s, y=y, w=w, apron=apron)
    g = np.diff(y) / np.maximum(np.diff(s), 1e-6)
    ch["stats"] = {"width": w, "lengthM": round(float(s[-1]), 1), "gradeMaxPct": round(float(np.abs(g).max() * 100), 1),
                   "gradeChangeMaxPctPerM": round(float(np.abs(np.diff(g)).max() * 100), 2),
                   "benchOffM": {"median": round(float(np.median(np.abs(bench - y))), 2), "max": round(float(np.abs(bench - y).max()), 2)}}
    log(f"road: graded {s[-1]:.0f} m at one width {w:.1f} m (found median {np.nanmedian(f):.2f}, p10 {np.nanpercentile(f, 10):.2f}, "
        f"p90 {np.nanpercentile(f, 90):.2f}); grade at most {ch['stats']['gradeMaxPct']}%, its change at most "
        f"{ch['stats']['gradeChangeMaxPctPerM']}% a metre; the grade off the survey's bench median {ch['stats']['benchOffM']['median']} m, "
        f"at most {ch['stats']['benchOffM']['max']} m" + (f"; runs into the {apron['name']} and on to its end at {apron['level']:.2f} m, across its edges {[o[0] for o in apron['openSpans']]}" if apron else ""))
    return ch


# --- 5. the ground under it ---------------------------------------------------------------------------------------


def envelope(h, cell, x0, z0, chains, fill=True, extra=0.0, depth=DEPTH, log=None):
    """The ground made to lie under the road, in place: h[j, i] is the ground at slab x = x0 + i * cell, z = z0 +
    j * cell. Under the asphalt and SHOULDER (+ `extra`) past it, `depth` below the surface; past that no higher
    than a cut face rising at CUT; with `fill`, up to the shoulder's level falling at FILL for FILL_REACH metres
    (`fill="refill"`: only on a chain's stations `refill`, the way into the car park, after the terraces' seat, as
    an embankment: REFILL_SLOPE for REFILL_REACH).
    Returns how many samples it moved and how far."""
    ny, nx = h.shape
    reach = SHOULDER + extra + max(FILL_REACH, REFILL_REACH, 3.0)
    paved = np.full(h.shape, np.inf, np.float32)      # the surface less depth, where under the asphalt or shoulder
    ceil = np.full(h.shape, np.inf, np.float32)       # the cut faces' envelope
    floor = np.full(h.shape, -np.inf, np.float32)     # the fills'
    for ch in chains:
        P, y, w = ch["P"], ch["y"], ch["w"]
        band = w / 2 + SHOULDER + extra
        for k in range(len(P) - 1):
            a, b = P[k], P[k + 1]
            lo = np.minimum(a, b) - band - reach
            hi = np.maximum(a, b) + band + reach
            i0, i1 = max(0, int(math.floor((lo[0] - x0) / cell))), min(nx - 1, int(math.ceil((hi[0] - x0) / cell)))
            j0, j1 = max(0, int(math.floor((lo[1] - z0) / cell))), min(ny - 1, int(math.ceil((hi[1] - z0) / cell)))
            if i1 < i0 or j1 < j0:
                continue
            jj, ii = np.mgrid[j0:j1 + 1, i0:i1 + 1]
            px, pz = x0 + ii * cell, z0 + jj * cell
            d = b - a
            L2 = float(d @ d) or 1e-9
            tt = np.clip(((px - a[0]) * d[0] + (pz - a[1]) * d[1]) / L2, 0, 1)
            qx, qz = a[0] + d[0] * tt, a[1] + d[1] * tt
            dist = np.hypot(px - qx, pz - qz)
            yc = y[k] + (y[k + 1] - y[k]) * tt
            u = np.minimum(dist, w / 2)
            surf = yc - CAMBER * u - depth                          # (past the edge, the edge's)
            out = np.maximum(dist - band, 0)
            sl = (slice(j0, j1 + 1), slice(i0, i1 + 1))
            under = dist <= band
            paved[sl] = np.where(under, np.minimum(paved[sl], surf), paved[sl])
            ceil[sl] = np.minimum(ceil[sl], np.where(dist <= band + reach, surf + out * CUT, np.inf))
            if fill is True:
                floor[sl] = np.maximum(floor[sl], np.where((dist > band) & (out <= FILL_REACH), surf - out * FILL, -np.inf))
            elif fill == "refill" and "refill" in ch and ch["refill"][0] <= k < ch["refill"][1]:
                floor[sl] = np.maximum(floor[sl], np.where((dist > band) & (out <= REFILL_REACH), surf - out * REFILL_SLOPE, -np.inf))
                # (and under the car park's deck beside the road, where its wall is gone, the ground comes up to just
                # under it: a metre past the shoulder, no further, as the deck has holes under the higher terraces)
                poly, level = ch["deck"]
                floor[sl] = np.maximum(floor[sl], np.where(inside_poly(poly, px, pz) & (out <= 1.0), level - 0.1, -np.inf))
    before = h.copy()
    on = np.isfinite(paved)
    h[on] = np.minimum(paved[on], ceil[on])
    rest = ~on & (np.isfinite(ceil) | np.isfinite(floor))
    h[rest] = np.minimum(np.maximum(h[rest], floor[rest]), ceil[rest])
    moved = h - before
    info = {"samples": int((np.abs(moved) > 0.01).sum()), "cutMaxM": round(float(-moved.min()), 2), "fillMaxM": round(float(moved.max()), 2),
            "underRoad": int(on.sum())}
    if log:
        log(f"road: the ground at {cell} m cut and filled to the grade: {info['samples']} samples moved, cut at most "
            f"{info['cutMaxM']} m, filled at most {info['fillMaxM']} m")
    return info


def off_road(road_json, xs, zs, radius):
    """For the plants (island_sand_to_sea_cape.py ground): True where a crown at slab (xs, zs) of `radius` stands clear
    of the graded road (its centre past the shoulder and no more than 0.4 of it over the asphalt); all True when the
    layout has no graded road.json. Jack, October 10, saw objects showing through the asphalt."""
    from scipy.spatial import cKDTree
    xs, zs, radius = np.asarray(xs, float), np.asarray(zs, float), np.asarray(radius, float)
    keep = np.ones(xs.shape, bool)
    if not Path(road_json).is_file():
        return keep
    doc = json.loads(Path(road_json).read_text())
    if not doc.get("graded"):
        return keep
    for r in doc["roads"]:
        p = np.array(r["points"], float)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])
        si = np.arange(0, s[-1] + 1e-6, 0.25)
        dist, _ = cKDTree(np.stack([np.interp(si, s, p[:, 0]), np.interp(si, s, p[:, 1])], 1)).query(np.stack([xs, zs], 1))
        half = float(np.median(p[:, 2])) / 2
        keep &= (dist > half + SHOULDER) & (dist > half + 0.6 * radius)
    return keep


def aprons_of(c, sea):
    """The lighthouse's car park (lighthouse-plan.json, its terrace paved in asphalt) in the layout's slab metres:
    the plan's x runs along slab x from OpenStreetMap's lighthouse node, its z against slab z; its levels are the
    survey's, so the survey's sea is taken off them as off the ground."""
    from pipeline.island_sand_to_sea import LIGHTHOUSE_NODE
    from pipeline.island_sand_to_sea_cape import PLAN
    if not PLAN.is_file():
        return []
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    node = next((n for n in c["ways"]["nodes"] if n["id"] == LIGHTHOUSE_NODE), None)
    if node is None:
        return []
    out = []
    for t in plan["terraces"]:
        if t.get("paving") != "asphalt":
            continue
        poly = [[node["x"] + px, node["z"] - pz] for px, pz in t["poly"]]
        out.append((t["name"], poly, t["level"] - sea))
    return out


def lay_out(c, log=print):
    """The bake's step: the layout's measured roads laid out, graded, and the composed ground (c["h"], 0.5 m) cut
    and filled to them. Returns road.json's document; c["roadChains"] keeps the chains for the bake's later
    envelopes (after the terraces are seated)."""
    import cv2
    from pipeline import island_sand_to_sea as S
    lay, fr, h, xc = c["lay"], c["frame"], c["h"], c["xc"]
    L, W = lay["L"], lay["W"]
    lines = []
    for wy in c["ways"]["roads"]:
        for q in S.runs_inside(wy["xz"], xc, L, W):
            keep = cv2.approxPolyDP(q.astype(np.float32).reshape(-1, 1, 2), 0.25, False)[:, 0, :]
            idx = sorted({int(np.argmin(np.hypot(q[:, 0] - a, q[:, 1] - b))) for a, b in keep})
            lines.append((wy, q[idx].astype(np.float64)))
    if not lines:
        return None
    height = lambda xs, zs: S.sample_h(h, xs, zs)
    measured = measure(fr, lines, height, log=log)
    chains = chain(measured, log=log)
    sea = (c.get("survey") or {}).get("sea", 0.0)
    aprons = aprons_of(c, sea)
    for ch in chains:
        grade(ch, h, aprons, log=log)
    info = envelope(h, S.FINE, 0.0, 0.0, chains, fill=True, log=log)
    c["roadChains"] = chains
    found = np.concatenate([m["found"][~np.isnan(m["found"])] for m in measured])
    roads = []
    for ch in chains:
        roads.append({
            "osmWays": ch["ways"],
            "ref": next((w["ref"] for w in ch["ways"] if w["ref"]), None),
            "points": [[round(float(x), 2), round(float(z), 2), ch["w"], round(float(y), 3)] for (x, z), y in zip(ch["P"], ch["y"])],
            "parapets": {"left": runs_of(ch["left"]), "right": runs_of(ch["right"])},
            **({"endsIn": ch["apron"]} if ch["apron"] else {}),
            "stats": ch["stats"],
        })
    doc = {
        "$comment": "Written by pipeline/island_sand_to_sea_road.py (the bake's lay_out); do not edit by hand.",
        "says": "the road's chains (the ways that meet end to end), a station a metre: [slab x, slab z, width m, y] with y the "
                "graded centre's height (the island's metres); across it the crown falls `camber` a metre to each edge. The ground "
                "under it is cut and filled to it in the bake. parapets: runs of station indices [from, to] with a wall just past "
                "that edge (left is the left of the chain's own direction, from its first station to its last)",
        "graded": True, "camber": CAMBER, "depthUnderM": DEPTH,
        "measured": {
            "stations": int(len(found)),
            "widthFoundM": {"p10": round(float(np.percentile(found, 10)), 2), "median": round(float(np.median(found)), 2),
                            "p90": round(float(np.percentile(found, 90)), 2)},
            "movedM": {"median": round(float(np.median(np.concatenate([m["moved"] for m in measured]))), 2),
                       "max": round(float(np.max(np.concatenate([m["moved"] for m in measured]))), 2)},
            "how": "asphalt where blue exceeds red by 6 sRGB levels (the limestone's is about 1, the asphalt's about 11), "
                   "its contiguous extent across each station; the centre's runs median-filtered over 15 m and smoothed (sigma 3 m); "
                   "each chain's width the median of what was found on it",
            "grade": f"the survey's bench (the median across the asphalt's middle) through a {PROFILE_MEDIAN} m running median and a "
                     f"Gaussian of sigma {PROFILE_SIGMA} m; cut at {CUT}:1, filled at {FILL}:1 for {FILL_REACH} m",
            "groundMoved": info,
        },
        "roads": roads,
    }
    return doc


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--layout", default="cb", help="the layout to re-bake (the road is laid out in the bake)")
    a = ap.parse_args(argv)
    from pipeline import island_sand_to_sea as S
    S.bake([a.layout], OUT, None)


if __name__ == "__main__":
    main()
