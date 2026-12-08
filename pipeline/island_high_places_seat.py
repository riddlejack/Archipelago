"""High places' houses seated on their ground inside the town inlay (November 7, Jack's night review E1, E4, E5: "the
houses are like sunk into the ground", "These houses here are not intentional").

Why. Each house is the survey's own (pipeline/island_high_places_town.py: its OSM footprint, its eave and ridge fitted
to the 1 m surface model), its walls standing from 0.5 m under its lowest ground. The 1 m terrain model between the
houses smears every retaining wall, every yard's terrace and every house's own uphill wall into one ramp, so the
drawn ground ran across a house's walls on a diagonal, through its storeys: a house sunk to its sills on one corner and
standing on its plinth at the other, "melted into the cliff". A house on a slope in Hallstatt stands on a level apron
on its downhill and street sides and is dug into the slope behind, the ground meeting its uphill wall at a storey
line (an upper floor's door onto the lane above), with a retaining wall where the levels change.

What. For each house in the inlay (by OSM id, buildings.json): its floor F, the ground just outside its walls at
their lowest fifth (as town.ts counted its storeys from), held between its lowest ground and one storey under its eave,
and moved by up to SNAP_M to put a street beside it at one of its storey lines (the streets are levelled first:
island_high_places_streets.py, and are never moved here). Then the ground round it, out to APRON_M (each cell to its
nearest house):
    - within LOW_M under F to CUT_INTO_M over it: F, a level apron (a fill of up to LOW_M is the house's terrace)
    - higher: the nearest storey line (F + k STOREY, up to a metre under the eave) it can be cut down to by up to
      CUT_INTO_M, else filled up to: a terrace against an upper floor
    - lower than LOW_M under F: left as it is (the house's plinth stands on the slope, plain wall under its floor)
the footprint itself level at F (its edge band at the apron's level beside it, so the change from one to the other
stands inside the walls), and past the apron the survey again: eased in over EASE_M where the two differ by under
STEP_M, a step (a retaining wall's face, drawn as the town's masonry by the fabric) where they differ by more. Never
in the lake, on a street, or by his stair. Writes seats.json beside the inlay: each house's floor, so town.ts counts
its storeys from the same floor (and the collision check measures against it).

    called by pipeline/island_high_places_fabric.py (bake), after the streets (island_high_places_streets.py)
"""
import json

import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt

from . import island_high_places as hp
from . import island_high_places_stair as stair
from . import island_high_places_streets as streets

STOREY = 2.85      # town-material.ts STOREY: a storey's height, the window rows' period from the floor
APRON_M = 2.0      # the level ground round a house
EASE_M = 1.5       # past the apron, the ease back to the survey where the difference is small
STEP_M = 0.4       # a difference larger than this past the apron is a step (a wall's face), not an ease
CUT_INTO_M = 2.0   # ground up to this over a storey line is cut down to it (more: the next line up, a terrace)
LOW_M = 1.5        # ground down to this under the floor is filled to it (a terrace)
CUT_MAX_M = 8.0    # never cut more than this (a house in a deeper cutting keeps its ground; Hallstatt's back walls stand to ~8 m)
SNAP_M = 1.45      # a floor moved by up to half a storey to meet its street at a storey line
TERRACE_UNDER = 0.10   # a terrace above the floor lies this far under its storey line (a door's sill)
# the buildings modelled by hand (not in buildings.json, or built elsewhere): their floors as the island builds them
# (merged over its buildings.json entry where it has one)
HAND = {
    348584798: {"name": "St Michael's chapel", "floor": 25.75, "ground": 25.6, "eave": 33.65},   # maria.ts chapel(): walls from 25.6
    # the Salzbergbahn's top station (bergstation.ts): its top floor's slab at 331.0 opens onto the plaza (his E4); the
    # track's portal and the lower floors stand down the slope on their own walls
    81178717: {"name": "the top station", "floor": 331.0},
    # the Rudolfsturm (summit.ts): seated on its terrace, the paving at 344.6 m on its stone wall to the south-east,
    # 10 cm over the ground, and its plan the house, the tower, the wing and the terrace together (its frame: the ring's
    # west corner, along 41.8 degrees and square to it; summit.ts RT_O, T). Seated at its ring's own 345.7 m the apron
    # buried the terrace a metre deep and drew a grass crest over the lowest windows from his E4; left unseated, the
    # survey's ground rose over the terrace (the proxy's walks of November 7)
    # `cut_only`: its apron is cut to its floor (never filled) and never terraced at an upper storey line: on the hilltop
    # round it the survey stands up to 2.3 m over its floor, and the terrace rule raised cells beside its north-west and
    # south-west walls to the next storey line, 347.25 m, a 3 m grass mound against its west end and a saw-tooth of
    # grass along the paving where cut and raised cells alternated (the proxy's third walk, November 7)
    # (its floor and its terrace's paving 0.7 m higher than the first seat's 344.5/344.6: there the survey 4 m off its west
    # wing stood up to 1.6 m over the floor, a grass hump to just under its ground-floor windows, the proxy's walk of
    # 06:00; main stood it at 345.7, and the Panoramabrücke lands at 345.9 by its west end)
    131561797: {"name": "Rudolfsturm", "floor": 345.2, "frame": [-483.19, -127.97, 41.8], "cut_only": True,
                "plan": [[0, 0], [16.4, 0], [16.4, 5.7], [26.0, 5.7], [26.0, 20.5], [6.0, 20.5], [6.0, 11.7], [0, 11.7]]},
}
EASE_SMOOTH = True     # the ease and the step past an apron by the footprint's distance (False: by the apron mask's, as before)
STEP_RAMP_M = 1.5      # a step past an apron drawn as a ramp this wide (EASE_SMOOTH)
WALL_FACE_M = 1.2      # a seat's step lower than this is not marked a wall's face (0: every step, as before)
NEW_STEP = True        # a step face only where the seat made the step (False: wherever steep beside moved ground, as before)
NEW_STEP_M = 0.3       # ... more than this further off its neighbour than the survey's
CUT_ONLY = True        # HAND's `cut_only` honoured (False: terraced like any house, as before)
#: ground left as the survey has it within a radius of these lines (map east, north): Maria am Berg's terrace wall
#: (maria.ts terrace T), 14 m
KEEP_LINES = [([(-25.0, 124.5), (-23.2, 124.95), (-19.95, 127.85), (-18.65, 138.0), (-17.9, 147.0), (-21.6, 147.7)], 14.0)]
#: THE TOWERS ON A BANK (his H2, November 7 afternoon: "a house still buried in the mountain"). Where the survey showed
#: no roof over a small footprint, only the slope (island_high_places_town.py `_default_wing`: a main plane steeper than
#: 57 degrees), the town's bake stood its eave 2.2 m over the footprint's *uphill* ground; a footprint drawn over a cliff's
#: foot then rose as a tower: the Hallstatt Nord bus shelter by the B166 (12.9 m2) stood 11 m tall, four storeys of
#: windows, the bank cut to a terrace at its third storey; a 15 m2 shed under the Evangelical church 13 m, a timber
#: chimney. Such a footprint (default-roofed, under TALL_AREA m2) is drawn at the height it could carry over its *lowest*
#: ground (the town bake's own cap: max(3 m, 1.2 x the square root of its area); a public transport shelter SHELTER_EAVE_M),
#: when that takes TALL_DROP_M or more off it; its floor at that lowest ground, and the bank behind it cut back to its
#: floor (down to TALL_CUT_MAX_M) to a stone face: a roadside rock cut, a shed dug into its bank. town.ts lowers its
#: roof and walls' tops by `lowered` (seats.json); `?tallhuts=old` draws them as before (on this ground).
TALL_AREA = 40.0
TALL_DROP_M = 2.0
SHELTER_EAVE_M = 2.6
TALL_CUT_MAX_M = 14.0
STAIR_CLEAR_M = 1.5    # the ground kept as it is round his stair's treads and landing
SPOT_CLEAR_M = 15.0    # and round his spot: the bank, the lane's railing and the houses by his stair as they were (his where-I-stood view)


def _lowered(b, tags):
    """THE TOWERS ON A BANK: metres off a small default-roofed footprint's eave (0 if it keeps its height)."""
    if not str(b.get("fit", "")).startswith("default") or b.get("area", 99.0) >= TALL_AREA or b.get("eave") is None:
        return 0.0
    can = SHELTER_EAVE_M if tags.get("amenity") == "shelter" else max(3.0, 1.2 * float(np.sqrt(b["area"])))
    drop = b["eave"] - (b["ground"] + can)
    return round(drop, 2) if drop >= TALL_DROP_M else 0.0


def _floors(s, lab, owner, dist, st, B):
    """Each house's floor: (label -> F) and what moved it."""
    g = s.ground
    street = st.get("street")
    level = st.get("level")
    n = int(lab.max())
    F = np.full(n + 1, np.nan)
    snapped = 0
    ring = (dist > 0) & (dist <= 1.5) & (g >= 0.05)
    # the ground just outside each house: its cells' heights, by owner
    rr = owner[ring]
    vals = g[ring]
    order = np.argsort(rr, kind="stable")
    rr, vals = rr[order], vals[order]
    starts = np.searchsorted(rr, np.arange(n + 2))
    for k in range(1, n + 1):
        b = B[k]
        if b is None:
            continue
        if "floor" in b:
            F[k] = b["floor"]
            continue
        v = vals[starts[k]:starts[k + 1]]
        if len(v) < 4:
            continue
        f = float(np.percentile(v, 20))
        lo, hi = b["ground"], min(b["ground"] + 4.0, b["eave"] - STOREY + 0.2)
        f = min(max(f, lo), max(lo, hi))
        F[k] = f
    if street is not None and level is not None:
        # a street within 1.5 m of the walls: the floor moved to meet it at a storey line
        on = ring & (street > 0.5) & np.isfinite(level)
        rr = owner[on]
        lv = level[on]
        order = np.argsort(rr, kind="stable")
        rr, lv = rr[order], lv[order]
        starts = np.searchsorted(rr, np.arange(n + 2))
        for k in range(1, n + 1):
            v = lv[starts[k]:starts[k + 1]]
            if len(v) < 3 or not np.isfinite(F[k]) or "floor" in B[k]:
                continue
            L = float(np.median(v))
            kk = round((L - F[k]) / STOREY)
            f2 = L - kk * STOREY
            b = B[k]
            if abs(f2 - F[k]) <= SNAP_M and f2 >= b["ground"] - 0.05 and f2 <= b["eave"] - STOREY + 0.2:
                F[k] = max(f2, b["ground"])
                snapped += 1
    return F, snapped


def _feet(s, h, w, floors=None):
    """The highest wall foot within 1.5 m of each cell (metres over the lake; -inf where none): the bottom edges of the
    town's walls (buildings.bin parts 0, 1 and 4: a triangle's edge at its lowest height, the third corner well above),
    sampled every 0.5 m, plus 0.05 m."""
    doc = json.loads((hp.PUBLIC / "buildings.json").read_text())
    buf = (hp.PUBLIC / "buildings.bin").read_bytes()
    blk = {b["name"]: b for b in doc["layout"]["blocks"]}
    P = np.frombuffer(buf, "<f4", blk["position"]["count"] * 3, blk["position"]["offset"]).reshape(-1, 3)
    PT = np.frombuffer(buf, np.uint8, blk["part"]["count"], blk["part"]["offset"])
    I = np.frombuffer(buf, "<u4", blk["index"]["count"], blk["index"]["offset"]).reshape(-1, 3)
    T = P[I]                                   # triangles x 3 corners x (e, n, z)
    wall = np.isin(PT[I[:, 0]], (0, 1, 4))
    # (a seated house's walls reach down to 0.5 m under its floor whatever their wing: town.ts THE SEATS)
    cap = np.full(len(I), np.inf)
    if floors:
        first = np.array([b["first_index"] for b in doc["buildings"]]) // 3
        cnt = np.array([b["index_count"] for b in doc["buildings"]]) // 3
        for b, f0, c0 in zip(doc["buildings"], first, cnt):
            fl = floors.get(b["osm"])
            if fl is not None:
                cap[f0:f0 + c0] = fl - 0.5
    foot = np.full((h, w), -np.inf, np.float32)
    zs = T[..., 2]
    lo = zs.min(1)
    for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        bottom = wall & (np.abs(zs[:, a] - lo) < 0.02) & (np.abs(zs[:, b] - lo) < 0.02) & (zs[:, c] - lo > 0.5)
        A, Bv = T[bottom, a], T[bottom, b]
        L = np.hypot(*(Bv[:, :2] - A[:, :2]).T)
        for t in np.linspace(0, 1, 9):
            q = A + (Bv - A) * t
            q[:, 2] = np.minimum(q[:, 2], cap[bottom])
            r = np.round((q[:, 0] - s.e0) / s.cell).astype(int)
            c_ = np.round((q[:, 1] - s.n0) / s.cell).astype(int)
            ok = (r >= 0) & (r < h) & (c_ >= 0) & (c_ < w) & (L > 0.3)
            np.maximum.at(foot, (r[ok], c_[ok]), q[ok, 2].astype(np.float32) + 0.05)
    return cv2.dilate(foot, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))


def seat(s, st):
    """The ground round every house seated on its floor: returns (heights, wall mask) on s.ground's grid, and writes
    seats.json (OSM id -> floor, metres over the lake) beside the inlay."""
    log = s.log
    g0 = s.ground
    h, w = s.h, s.w
    sub = 4
    B_all = {b["osm"]: b for b in json.loads((hp.PUBLIC / "buildings.json").read_text())["buildings"]}
    lab = np.zeros((h, w), np.int32)
    B = [None]
    ids = [None]
    lowered = {}
    for el, p in s.houses:
        b = {**B_all.get(el["id"], {}), **HAND[el["id"]]} if el["id"] in HAND else B_all.get(el["id"])
        if b is None or b.get("eave") is None:
            continue
        drop = _lowered(b, el.get("tags", {})) if el["id"] not in HAND else 0.0
        if drop:
            # (its floor at its lowest ground, its eave where its footprint could carry it, its bank cut back deeper)
            b = {**b, "eave": b["eave"] - drop, "floor": b["ground"], "cut_max": TALL_CUT_MAX_M}
            lowered[str(el["id"])] = drop
        B.append(b)
        ids.append(el["id"])
        if "plan" in b:
            # (a hand-built plan in its own frame: along the bearing and square to it, from its origin; to the inlay's
            # pixels, column along north and row along east)
            e0_, n0_, brg = b["frame"]
            A = np.array([np.sin(np.radians(brg)), np.cos(np.radians(brg))])
            Bq = np.array([np.sin(np.radians(brg + 90)), np.cos(np.radians(brg + 90))])
            en = np.array([[e0_ + A[0] * al + Bq[0] * ac, n0_ + A[1] * al + Bq[1] * ac] for al, ac in b["plan"]])
            p = np.stack([(en[:, 1] - s.n0) / s.cell, (en[:, 0] - s.e0) / s.cell], -1)
        q = np.round(np.asarray(p) * (1 << sub)).astype(np.int32)[None]
        cv2.fillPoly(lab, q, len(B) - 1, shift=sub)
    # every cell's nearest house (its footprint cell), and the metres to it
    dist, ind = distance_transform_edt(lab == 0, return_indices=True)
    dist = dist * s.cell
    owner = lab[ind[0], ind[1]]
    F, snapped = _floors(s, lab, owner, dist, st, B)
    Fc = F[owner]
    have = np.isfinite(Fc)
    # never on a street, in the lake, or by his stair and spot
    street = st.get("street")
    keep = (g0 < 0.05) | (s.survey < 0.05)
    lake = keep.copy()
    if street is not None:
        keep |= street > 0.5
    # (his stair: its treads and landing with STAIR_CLEAR_M to spare, and his spot in the water; the houses beside the
    # stair are seated like any other, their ground kept off the stair's own)
    rr, cc = np.mgrid[0:h, 0:w]
    E, N = s.e0 + rr * s.cell, s.n0 + cc * s.cell
    keep |= np.hypot(E - streets.SPOT[0], N - streets.SPOT[1]) < SPOT_CLEAR_M
    for e, n_, y, half in stair.footprint(s.stair, step=0.5):
        r0, c0 = int(round((e - s.e0) / s.cell)), int(round((n_ - s.n0) / s.cell))
        rad = int(np.ceil((half + STAIR_CLEAR_M) / s.cell)) + 1
        a0, a1, b0, b1 = max(0, r0 - rad), min(h, r0 + rad + 1), max(0, c0 - rad), min(w, c0 + rad + 1)
        keep[a0:a1, b0:b1] |= np.hypot(E[a0:a1, b0:b1] - e, N[a0:a1, b0:b1] - n_) <= half + STAIR_CLEAR_M
    # (and the ground before Maria am Berg's terrace wall, KEEP_LINES: the aprons of the houses below it cut 2 to 3 m into
    # the slope at its foot, and the wall, built down into the ground, hung under its balustrade in two V teeth from his
    # E5 view, the proxy's walks of 06:00 to 06:40; main and ?streets=0 have it as a smooth drape)
    for line, rad in KEEP_LINES:
        L = np.asarray(line, float)
        dmin = np.full(E.shape, np.inf)
        for (ea, na), (eb, nb) in zip(L[:-1], L[1:]):
            de, dn = eb - ea, nb - na
            t = np.clip(((E - ea) * de + (N - na) * dn) / max(de * de + dn * dn, 1e-9), 0, 1)
            dmin = np.minimum(dmin, np.hypot(E - ea - de * t, N - na - dn * t))
        keep |= dmin < rad
        kept_lines = (dmin < rad) if 'kept_lines' not in dir() else (kept_lines | (dmin < rad))
    stair_keep = keep & ~lake & ~((street > 0.5) if street is not None else np.zeros_like(keep))
    # the apron's level at each cell round a house
    r = g0 - Fc
    eave = np.array([np.nan] + [b["eave"] for b in B[1:]])[owner]
    kmax = np.floor((eave - 1.0 - Fc) / STOREY)
    k = np.clip(np.floor((r + STOREY - CUT_INTO_M) / STOREY), 0, None)   # cut to the floor up to CUT_INTO_M, else the next line
    k = np.minimum(k, np.maximum(kmax, 0))
    co = np.array([False] + [bool(b.get("cut_only")) for b in B[1:]])[owner] if CUT_ONLY else np.zeros(owner.shape, bool)
    k = np.where(co, 0, k)
    # (a cut_only house's apron, and its ease and step back to the survey, go over the footways round it too: by the
    # Rudolfsturm's south-west end the summit's footway, held at the survey, stood a grass hump 1.5 m over its floor
    # against its wall to its ground-floor windows, the proxy's walk of 05:35; his stair's treads and the lake are kept)
    keep = keep & ~(co & ~lake & ~stair_keep)
    lvl = np.where(k > 0, Fc + k * STOREY - TERRACE_UNDER, Fc)
    apron = have & (dist > 0) & (dist <= APRON_M) & ~keep
    # (a cut_only house's apron is never filled either: in front of the Rudolfsturm's terrace a fill to its floor buried
    # the terrace's stone wall in a grass shelf, a spike of grass in its middle where the fill gave out)
    cmax = np.array([np.nan] + [b.get("cut_max", CUT_MAX_M) for b in B[1:]])[owner]
    act = apron & (r >= np.where(co, 0.0, -LOW_M)) & ((g0 - lvl) <= cmax)
    t = np.where(act, lvl, np.nan)
    # inside the footprint: level at F, its edge band at the apron's level beside it
    inside = have & (lab > 0)
    # (filled to F only where its ground is within LOW_M under it, as the apron: a hand-built station stands its walls
    # on the drawn ground, and a deep fill inside lifted their feet off the ground outside)
    tin = np.where(inside, np.where(g0 >= Fc - LOW_M, Fc, g0), np.nan)
    ring_t = np.where(act, lvl, -np.inf).astype(np.float32)
    nb = cv2.dilate(ring_t, np.ones((3, 3), np.uint8))
    din = distance_transform_edt(lab > 0) * s.cell
    band = inside & (din <= 1.0) & np.isfinite(nb) & (nb > Fc)
    tin = np.where(band, np.maximum(Fc, nb), tin)
    # (a cut_only house's own ground is never raised either: cells just inside the Rudolfsturm's terrace front, filled to
    # its floor where the survey lay within 1.5 m under it, drew the ground outside the wall up in spikes to its top)
    tin = np.where(inside & co, np.minimum(g0, Fc), tin)
    out = g0.copy()
    out = np.where(act, t, out)
    # (a hand-built plan is seated whole, over a street through it: the Rudolfsturm's terrace is an OSM footway, and the
    # street's ground, kept as the levelling left it, stood 0.8 to 1.4 m over the terrace's paving in a row of grass
    # teeth along its front, the proxy's third walk)
    planin = inside & np.array([False] + ["plan" in b for b in B[1:]])[lab] & (g0 >= 0.05)
    out = np.where(inside & (~keep | planin), tin, out)
    # past the apron: the survey eased back in where the change is small, a step where it is not
    delta = np.where(act, t - g0, 0.0)
    dr, ind2 = distance_transform_edt(~act, return_indices=True)
    dr = dr * s.cell
    nd = delta[ind2[0], ind2[1]]
    ease = np.clip(1 - dr / EASE_M, 0, 1)
    if EASE_SMOOTH:
        # (the ease by the footprint's own distance, not by the apron mask's: that mask is a staircase of whole cells,
        # and a small difference eased off its edge drew the staircase in the ground, a zigzag of little faces along
        # every apron whose north-facing ones went blue in the sky's light: the dashed blue-teal blotches along the
        # E1 school's foot, the proxy's walks two and three)
        ease = np.where(dist > APRON_M, np.clip(1 - (dist - APRON_M) / EASE_M, 0, 1), ease)
    ease = ease * ease * (3 - 2 * ease)
    soft = (~act) & (dr > 0) & (np.abs(nd) <= STEP_M) & have & ~keep & ~inside
    out = np.where(soft, g0 + nd * ease, out)
    # (a step stands over two cells, half in the first past the apron: a one-cell step lying across the grid was drawn
    # as a saw of triangles)
    half = (~act) & (dr > 0) & (dr <= 1.01 * s.cell) & (np.abs(nd) > STEP_M) & have & ~keep & ~inside
    if EASE_SMOOTH:
        # (and a step past the apron as a ramp by the footprint's own distance over STEP_RAMP_M, not half a cell past the
        # mask's staircase edge: the step then jogged a cell every few cells along a wall at a slant to the grid, and the
        # jogs' little faces, turned from the sun, drew a dashed blue line in front of the E1 school, the proxy's third walk)
        ramp = (~act) & (dr > 0) & (np.abs(nd) > STEP_M) & have & ~keep & ~inside & (dist > APRON_M) & (dist < APRON_M + STEP_RAMP_M)
        out = np.where(ramp, g0 + nd * np.clip(1 - (dist - APRON_M) / STEP_RAMP_M, 0, 1), out)
    else:
        out = np.where(half, g0 + nd * 0.5, out)
    out = np.where((g0 >= 0.05) & (out < 0.06), np.maximum(g0, 0.06), out)
    # (within KEEP_LINES the survey itself, the streets' levelling and the stairs' fitted ground undone too: it was the
    # Kirchenstiege's fit, cells set 2 to 3 m off the survey along the wall's foot, that cut the teeth)
    if KEEP_LINES:
        out = np.where(kept_lines, s.survey, out)
    # never under a wall's foot (buildings.bin: each wing's walls stand from 0.5 m under that wing's lowest ground) within
    # a metre and a half of it: an apron cut to the house's floor left a higher wing's foot standing over the ground,
    # and in a row of houses a neighbour's apron did the same along a wall
    foot = _feet(s, h, w, {ids[i]: float(F[i]) for i in range(1, len(B)) if np.isfinite(F[i])})
    changed = np.abs(out - g0) > 1e-6
    out = np.where(changed & (lab == 0) & (out < foot), np.minimum(np.maximum(out, foot), np.maximum(g0, out)), out)
    # the steps: a cell at the apron's edge beside one past it that stands more than STEP_M off
    moved = np.abs(out - g0) > 0.05
    near_moved = cv2.dilate(moved.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    up = np.zeros_like(out)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        up = np.maximum(up, np.abs(np.roll(out, (dy, dx), (0, 1)) - out))
    # (THE SEATS' WALLS, November 7, the proxy's third walk: "the central slope between the houses is still stone": a
    # wall is a step the seat made, where its ground stands more than NEW_STEP_M further off its neighbour than the
    # survey's did; before, any ground steeper than about 22 degrees within a metre of a moved cell, so in the old town,
    # where the aprons and their eases touch, whole slopes between the houses were marked wall and drawn in stone)
    up0 = np.zeros_like(g0)
    for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        up0 = np.maximum(up0, np.abs(np.roll(g0, (dy, dx), (0, 1)) - g0))
    made = (up > up0 + NEW_STEP_M) if NEW_STEP else np.ones_like(up, bool)
    wall = (up > STEP_M) & made & near_moved & (lab == 0) & (out >= 0.05)
    # (and a stone face only on a step of WALL_FACE_M or more: a lower one, drawn over two cells, is a grass bank's slope
    # however it is marked, and its mark only drew stone in patches where the 1 m ground happened to stand steep)
    low = wall & (up < WALL_FACE_M)
    log(f"seat: step faces {int(wall.sum())} m2, of them under {WALL_FACE_M} m {int(low.sum())} m2" + (" (left to the bank)" if WALL_FACE_M > 0 else ""))
    wall = wall & ~low
    n = len(B) - 1
    seated = int(np.isfinite(F[1:]).sum())
    cut = (g0 - out)[act | (inside & ~keep)]
    log(f"seat: {seated} of {n} houses seated ({snapped} floors met their street at a storey line); the ground moved on "
        f"{int(moved.sum())} m2 (aprons {int(act.sum())} m2, terraces at a storey line {int((act & (k > 0)).sum())} m2), "
        f"cut up to {cut.max() if cut.size else 0:.2f} m, filled up to {-cut.min() if cut.size else 0:.2f} m; "
        f"{int(wall.sum())} m2 of step faces")
    seats = {str(ids[i]): round(float(F[i]), 3) for i in range(1, n + 1) if np.isfinite(F[i])}
    (s.d / "seats.json").write_text(json.dumps({
        "$comment": "Written by pipeline/island_high_places_seat.py; do not edit by hand.",
        "says": "each house's floor (OSM id -> metres over the lake): the ground round it is seated on it; town.ts counts "
                "its storeys from it", "storey_m": STOREY, "floors": seats,
        "lowered": lowered,
        "says_lowered": "THE TOWERS ON A BANK: metres off a small default-roofed house's roof and walls' tops (OSM id -> m), "
                        "town.ts (not under ?tallhuts=old)"}, indent=0) + "\n")
    return out, wall.astype(np.float32)


def check(public=None, heights="heights.bin", floors="seats", top=12, log=print):
    """The seats' own gate, off the baked files: along every house's walls in the inlay, 0.4 m out every 0.5 m, where
    the ground stands against its floor F. Clean: under F + 0.6 (the plinth); a terrace: within 0.35 m of one of its
    storey lines (F + k STOREY - TERRACE_UNDER); crossed: anything else (the ground's line across a storey: the sunk
    look). `floors`: "seats" (seats.json) or "drawn" (the old rule: the ground 0.3 m out at its lowest fifth).
    Returns {osm: (crossed share, worst crossing m, centroid)} and prints the worst."""
    from scipy.ndimage import map_coordinates
    public = public or hp.PUBLIC.parent.parent
    d = hp.PUBLIC / "bowl-village" / "inlay"
    meta = json.loads((d / "heights.json").read_text())
    w, h = meta["width"], meta["height"]
    raw = np.fromfile(d / heights, dtype="<u2").reshape(h, w)
    g = meta["min_m"] + raw.astype(np.float64) * (meta["max_m"] - meta["min_m"]) / 65535
    outer = json.loads((d.parent / "heights.json").read_text())["inlay"]
    e0, n0 = outer["extent_map_m"]["east"][0], outer["extent_map_m"]["north"][0]
    cell = meta["cell_m"][0]
    seats = json.loads((d / "seats.json").read_text())["floors"] if floors == "seats" else {}
    B = {b["osm"]: b for b in json.loads((hp.PUBLIC / "buildings.json").read_text())["buildings"]}
    osm = {el["id"]: el for el in hp.load_osm() if el.get("type") == "way" and "building" in el.get("tags", {})}
    at = lambda e, n: map_coordinates(g, [(np.asarray(e) - e0) / cell, (np.asarray(n) - n0) / cell], order=1, mode="nearest")
    res = {}
    for oid, b in B.items():
        el = osm.get(oid)
        if not el or not el.get("geometry"):
            continue
        xy = np.array([hp.ll_to_xy(q["lat"], q["lon"]) for q in el["geometry"]])
        if xy[:, 0].min() < e0 + 20 or xy[:, 1].min() < n0 + 20 or (xy[:, 0].max() - e0) / cell > h - 20 or (xy[:, 1].max() - n0) / cell > w - 20:
            continue
        ring = xy if np.allclose(xy[0], xy[-1]) else np.vstack([xy, xy[:1]])
        area2 = np.sum(ring[:-1, 0] * ring[1:, 1] - ring[1:, 0] * ring[:-1, 1])
        pts = []
        for a, c in zip(ring[:-1], ring[1:]):
            L = np.hypot(*(c - a))
            if L < 0.3:
                continue
            t = (c - a) / L
            nrm = np.array([t[1], -t[0]]) * (1 if area2 > 0 else -1)   # outward
            for u in np.arange(0.25, L, 0.5):
                pts.append(a + t * u + nrm * 0.4)
        if len(pts) < 6:
            continue
        pts = np.array(pts)
        gs = at(pts[:, 0], pts[:, 1])
        if str(oid) in seats:
            F = seats[str(oid)]
        else:
            ins = []
            for a, c in zip(ring[:-1], ring[1:]):
                L = np.hypot(*(c - a))
                if L < 0.3:
                    continue
                t = (c - a) / L
                nrm = np.array([t[1], -t[0]]) * (1 if area2 > 0 else -1)
                for u in np.arange(0.1 * L, L, 0.2 * L):
                    ins.append(a + t * u + nrm * 0.3)
            ins = np.array(ins)
            F = min(b["ground"] + 4, max(b["ground"], float(np.percentile(at(ins[:, 0], ins[:, 1]), 20))))
        r = gs - F
        k = np.clip(np.round((r + TERRACE_UNDER) / STOREY), 1, None)
        terr = np.abs(r - (k * STOREY - TERRACE_UNDER)) <= 0.35
        crossed = (r > 0.6) & ~terr & (gs > 0.05)
        res[oid] = (float(crossed.mean()), float(np.max(np.where(crossed, r, 0))), b["centroid"])
    shares = np.array([v[0] for v in res.values()])
    log(f"seat check ({heights}, floors {floors}): {len(res)} houses; crossed share median {np.median(shares):.2f}, "
        f"over 10% {int((shares > 0.1).sum())}, over 25% {int((shares > 0.25).sum())}, over 50% {int((shares > 0.5).sum())}")
    for oid, (sh, worst, c) in sorted(res.items(), key=lambda kv: -kv[1][0])[:top]:
        log(f"  {sh * 100:4.0f}% crossed (up to {worst:.1f} m)  osm {oid} {B[oid].get('name') or ''}  map e {c[0]:.0f} n {c[1]:.0f}  world x {c[1] + 1200:.0f} z {c[0] + 200:.0f}")
    return res


if __name__ == "__main__":
    import sys
    a = sys.argv[1:]
    check(heights=a[0] if a else "heights.bin", floors=a[1] if len(a) > 1 else "seats")
