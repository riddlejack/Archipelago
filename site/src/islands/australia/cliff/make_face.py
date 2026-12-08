"""The cliff he photographed, designed as a face over the bake's heightfield (round two, item 3 of australia-log.md).

    pipeline/.venv/bin/python site/src/islands/australia/cliff/make_face.py [--cut lookout|near|all] [--preview DIR]

Writes face-<cut>.json and face-<cut>.bin beside this file; cliff.ts builds the mesh from them at mount (face.ts).
Reads only committed files: the cut's heights (../<cut>/heights.*), the rock survey (pipeline/australia_rock/cliff.json,
bands.json) and the vantage solve (pipeline/australia_vantage/solve.json).

What the face is. Every wall of the mainland in the cut (its 25 m contour, smoothed over 5 m) is a reference line with a
seaward normal, a station every metre. At each station the face is an offset along the normal for every height (a row
every 0.25 m): a sheet that can overhang (an offset may grow with height) but never folds back on itself. The
heightfield's own sculpted wall stays behind it: the sheet keeps at least VISIBLE_MARGIN in front of the wall at every
height it shows (the bake's wall is the water's bed and the cut faces' strata; the sheet hides it).

From the bottom up:
  - the talus: where his cover has the green slump (stations 50 to 85 m of the survey), and in short aprons elsewhere,
    a debris cone from the slump's photographed foot on the beach up to the face (32 degrees); the bare-earth survey
    has none of it (its shrubs and their soil are filtered out), so its shape is modelled: the foot measured, the top
    where the photograph's ray to the slump's top meets it;
  - the limestone face: near vertical (5 cm back per metre), from the photographed foot on the beach (cliff.json's
    foot line: measured) or, beyond his frame, a metre in front of the bake's wall foot; with the promontory's undercut
    foot, the grey lower third set back under the overhang of the pale bed (the gold-to-grey change), the alcove over
    the slump (its depth not measured: as deep as the bake's wall leaves room for, at most 3.5 m), buttresses and
    gullies (beyond his frame modelled from noise, inside it at the photographed gully) and the seep's recess;
  - the brink, the top of the limestone, on his photographed line: each traced pixel's ray from the solved vantage
    meets the face at the brink's height (measured); beyond his frame a height under the bake's top by a share of the
    wall (modelled);
  - the Hesse Clay cap, 0.6 to 2.9 m as measured (1 to 3 m beyond), a little set back and ragged;
  - the bank over it, the steep soil and heath slope up to the clifftop (50 to 62 degrees), ending a little inside the
    bake's ground where it meets it.
(Round four, cliffs: modelled, all of it.) Beyond his traced stretch and 50 m either side of it, the relief that
reads from 50 to 300 m: the wall's plan in joint-bounded facets set back 0 to 2.4 m, clefts at about one joint in
three (the brink notched over them), the wave notch in rounded alcoves between pillars, the grey lower third cut back
further under the pale bed, two soft beds cut back under hard ones (overhangs that come and go), the brink ragged, the
cap a lip over the face; every cut compressed softly as it nears the bake's wall. Then the face's occlusion by its
own relief (occlusion(): sky and beach, every station and half metre up), which the material's light takes.
Near the slab's four cut planes (within FADE_M) everything relaxes onto the bake's own wall, 6 cm in front of it, so
the sheet's section at the cut is the cut face's own profile: no gap, no seam.

Per station the .bin carries 20 float32 (STATION fields below), then for every station and row the offset in cm as
int16. The .json carries the walls, the rows, the band table along each wall, the features in (wall, s, y) and what is
measured and what is modelled.
"""
import argparse
import json
import math
import os
import sys

import numpy as np
from scipy import ndimage
from skimage import measure

HERE = os.path.dirname(os.path.abspath(__file__))
AU = os.path.dirname(HERE)
REPO = os.path.abspath(os.path.join(AU, "..", "..", "..", ".."))
ROCK = os.path.join(REPO, "pipeline", "australia_rock")
SOLVE = os.path.join(REPO, "pipeline", "australia_vantage", "solve.json")
COVER = os.path.join(REPO, "site", "public", "photos", "australia-20260317-003", "3200.webp")   # gitignored: his cover
STAIN_DS, STAIN_DY, STAIN_Y = 0.5, 0.5, (-1.0, 50.0)
# (marks pass) the light the island gives the face's lower third at his vantage, as his cover's linear luminance
# (headless at his vantage without the marks, ?cliffmarks=0: 0.076 to 0.096 over s 50 to 180, y 8 to 22, median
# 0.085); where his own lower face's light is under it, his rock there is under a broad wet wash (right of the alcove
# 0.038, round the arch 0.035 to 0.044), the stain map's fourth channel. Never a lightening: where his is lighter (the
# promontory, 0.11 to 0.14) the wash is 0
LOWER_LIGHT = 0.085

SUN_AZ, SUN_ALT = 341.6, 51.3        # 17 March 2026 03:21:33 UTC at the cut's centre (sun.ts)
M_LAT = 110950.0
SHIFT_N, SHIFT_E = 1.47, 0.54        # GDA2020 = GDA94 + this, here
EYE = np.array([361.55, 49.87, -116.76])   # his eye on the lookout cut (arrival.ts; the October cut's x 399.05, z -161.76)

ROW_Y0, ROW_DY, ROW_TOP = -3.0, 0.25, 78.0
STATION = ["x", "z", "nx", "nz", "y_lo", "y_hi", "y_ground", "y_brink", "y_cap", "shade_m", "wet_m", "photo",
           "talus_top", "fade", "y_grey", "y_pale", "bed_a", "bed_b", "bed_c", "o_foot"]
# (cliffs2) the relief built forward of the survey's line beyond his frame (modelled): buttresses up to FWD_MAX, each
# facet turned in plan by up to FWD_STRIKE across it, the two hard beds' lips HARD_LIP further, the pale bed PALE_LIP;
# a buttress's foot leaves FWD_DRY of beach to the wet line (ground 0.6 m) and rises over the notch to its full stand
FWD_MAX, FWD_STRIKE, FWD_DRY = 3.0, 1.5, 3.0
HARD_LIP, HARD_TH, PALE_LIP = 1.2, 1.6, 0.6
# (round five, faces) the vertical structure that reads from 100 to 300 m (his 002 and 008: buttress edges, clefts,
# flutes and dark recesses; cliffs3's measure: the 10 to 60 m structure of his faces is isotropic, a horizontal share
# of 0.58 to 0.62, ours 0.79 to 0.92). Modelled, all of it, beyond his frame: the buttresses stand further forward and
# turn further (R5_FWD, R5_STRIKE), the bays between them are cut back (R5_BAY), slots at about half the joints
# (R5_SLOT), flutes down the buttresses' fronts (R5_FLUTE), the hard beds' lips only on some facets (R5_LIP_SHARE) and
# thinner (R5_LIP)
R5_FWD, R5_STRIKE = 4.2, 3.2
R5_BAY = (1.2, 3.4)
R5_SLOT = (0.5, (0.6, 1.4), (2.5, 5.0))      # share of joints; half-width; depth (m)
R5_FLUTE = ((2.2, 5.5), (0.6, 1.5), (0.5, 1.4))   # spacing; half-width; depth (m) (round five's first draws, kept)
# (round five, faces2) the flutes fewer and irregular: end to end at 2 to 5 m they read as a pleated curtain (the 2 to
# 20 m share went from 0.70 to 0.32 against his 0.53). Now in groups of one to four (spacing within a group, metres),
# the groups 14 to 45 m apart; each flute its own half-width and depth (a long tail of shallow ones), its two sides
# unequal (one steep, one drawn out), its own reach down the face
R5_FLUTE_GROUP = ((14.0, 45.0), (1, 4), (1.4, 4.2))
R5_FLUTE2 = ((0.7, 1.9), (0.25, 1.4), (0.55, 1.45))   # half-width; depth (m); the steep side's share of the width
R5_SLOT_KEEP = 0.4
R5_LIP_SHARE, R5_LIP = 0.45, 0.65
# (round five, faces3) the face in tiers: each column's plan ran from the foot to the brink unbroken, so the facets'
# edges (their stand and turn: the 2 to 20 m share 0.34 with them, 0.51 without) were full-height pleats. His
# buttresses are stacked: at the hard beds the face changes plane (a bench where the tier under stands further out, an
# overhang where the one over does) and the joints above are their own. At each of TIER_BEDS (bed heights, the
# regional coordinate) the tier over has its own joints (TIER_INHERIT of the ones under carried through), its own
# facets drawn as the first tier's are, and takes over within TIER_W of the bed (an overhang's soffit TIER_UNDER deep
# under it); along the wall each bed's change comes and goes (TIER_ALONG m, on about TIER_ON of it)
TIER_BEDS = ((24.6, 81), (29.4, 82), (41.8, 83))
TIER_INHERIT, TIER_W, TIER_UNDER, TIER_ALONG, TIER_ON = 0.3, 0.15, 0.9, 70.0, 0.5
# the tier over stands at most TIER_OVER further out than the one under it (an overhang: his are lips; with no limit
# they were roofs over dark rectangular niches, windows) and at most TIER_BENCH further back (a bench), the bays
# counted in the stand
# (faces6) a bench at most 1.2 m deep (was 2.5): seen from 300 m its ledge, smeared by the far levels, and the beach it
# hides drew a straight dark line ending square at the tier's joints, the bottom of a soft rectangle
TIER_OVER, TIER_BENCH = 0.8, 1.2
# fewer changes of plane: TIER0_MERGE of the first tier's joints carry none (its facet goes on across them; the clefts
# and slots keep every joint), and the tiers over it have their joints TIER_JOINT m apart (his 002: two or three
# through 150 m of headland; ours were 4.5 to 15 m apart end to end)
TIER0_MERGE, TIER_JOINT = 0.6, (10.0, 30.0)
# no panels: each tier's joints wander along the wall as they go up (TIER_WANDER m, over about 19 m of height, and a
# jog of a third of it over 5 m), and each bed's step wanders up and down along the wall (TIER_BED_WANDER m)
TIER_WANDER, TIER_BED_WANDER = 1.5, 0.35
# (round five, faces4) no grid: the lips ended square at their facets' joints and stood at one bed height, and the slots
# ran straight down, so the shade under and in them (the occlusion) drew a grid of dark bars and rectangles. Now a lip
# thins out from each end over R5_LIP_TAPER metres (at most half its facet) and its thickness comes and goes, its bed
# wanders R5_LIP_WANDER (m up and down, over m along); a slot leans R5_SLOT_LEAN (m along per m down, either way: 3 to
# 16 degrees) from where it leaves the brink, wanders R5_SLOT_WANDER (m, over m of height) and narrows and widens by
# R5_SLOT_NECK of its half-width; a bay's depth comes and goes in patches. FACE_OFF=taper and lean leave them out
R5_LIP_TAPER, R5_LIP_WANDER = (2.5, 7.0), (0.45, 9.0)
R5_SLOT_LEAN, R5_SLOT_WANDER, R5_SLOT_NECK = (0.06, 0.28), (0.45, 6.0), 0.3
# (round five, foot) where the carve's bench came down to the beach (island_australia.py cliff_carve), the wall meets
# its talus where the heights first turn gentler than WB_DEG going seaward: under it the face stands on the talus and
# the beach (its wave notch and aprons on the beach); over the floor it is as it was
WB_DEG = 60.0
# (round five, faces7) the slots drawn by the material, not the field: on the field's 1 m stations a slot 1.2 to 2.8 m
# across was a trough several metres wide, softly shaded (his pose 12's soft bars). Each slot's line (its centre and
# half-width at every OCC_DY up, and its depth where it runs) goes to the .json (face.ts slotMap) and the material
# cuts it per pixel: a narrow cleft with steep walls and a dark floor. R5_SLOT_FIELD of the trough stays in the field
# (the brink's notch over each slot stays as it was); FACE_SLOT_FIELD=1 is the trough as before
R5_SLOT_FIELD = float(os.environ.get("FACE_SLOT_FIELD", "0"))
# (faces7) the clefts the same way (straight down their joints, 1.4 to 3 m across, 1.2 to 2.8 m deep and more under a
# buttress): his pose 12's two broad soft bars are clefts, not slots. FACE_CLEFT_FIELD=1 is their trough as before
R5_CLEFT_FIELD = float(os.environ.get("FACE_CLEFT_FIELD", "0"))
VISIBLE_MARGIN = 0.45   # the sheet in front of the bake's wall wherever it shows (face.ts adds up to 0.3 m of relief)
GAP_M, GAP_PHOTO_M = 4.5, 5.0   # and at most this far in front of it (plus the second in his frame)
FADE_M = 12.0
BANK_CREST_DEG, BANK_CREST_RUN = 40.0, 2.0   # the clifftop's crest: gentler than this for this far inland
BANK_MARGIN = 0.3        # the bank in front of the bake's wall under the crest (face.ts moves it up to 0.11 m)
BANK_INSET, BANK_SINK = 0.5, 0.15   # its top row this far inland of the crest and at least this far under the ground
EXTEND_M = 6.0
SEARCH_SEA, SEARCH_LAND = 22.0, -48.0
# (faces3) bake-time switches for the cause, FACE_OFF=a,b,...: each part of the modelled relief beyond his frame left
# out (turn: the facets' strike; fwd: their forward stand; bulge; bay; slot; flute; cleft; lip: the hard beds' lips);
# FACE_OUT=<dir> writes the bake there instead of beside this file (cliff.ts ?facebin= reads it in the lab)
FACE_OFF = set(filter(None, os.environ.get("FACE_OFF", "").split(",")))
FACE_OUT = os.environ.get("FACE_OUT") or None
# (the cliff lane, November 19: ?wallshape=1, `--shape measured`) wall A in his frame carried onto the wall measured
# from his full-size frames (SHAPE-FULLRES.md: delta o against today's sheet in 2 m x 1 m cells along his cover's own
# rays, so moving the sheet onto them keeps his cover's pixels where they are). Written as face-lookout-shape.bin/.json
# beside the shipped pair, which stay as they are. The stations (s, their points and normals) are today's: the shape is
# offsets on them. Cells interpolated by error-weighted normalised convolution (SHAPE_SIG, metres along and up), the
# 10 m bins where cells are sparse; the whole term eased in over SHAPE_IN at the near corner (unmeasured below s 360)
# and out over SHAPE_OUT by s 458 (unmeasured above the foot past s 456; at 456 to 474 the term, carried out from the
# s 450 bin, pulled the far end's seaward outline back 2 to 12 px in his cover, away from his photograph's, which
# stands about 18 px seaward of today's; ending it by 458 holds that outline within 1.5 px, the bins' fit 0.56 -> 0.61
# m median, 38 of 50 under 1.5 m either way). The land's heights do not follow (the
# sea's warm start is keyed by every bed cell of its domain, dry land included, and the wall is inside it: PATCH-SHAPE.md),
# so the sheet keeps VISIBLE_MARGIN in front of the bake's wall as everywhere: where his wall is behind the bake's, the
# sheet stops on the bake's. In the alcove (SHAPE_ALCOVE) the talus his thicket roots on stays where it is.
SHAPE_TARGETS = os.path.join(REPO, "docs", "photography-run", "islands", "australia-cliff-2026-11-19", "shape-targets-fullres.json")
SHAPE_SIG = (2.0, 1.2)
SHAPE_LONE = 1.2
SHAPE_IN, SHAPE_OUT = (350.0, 360.0), (452.0, 458.0)
# (round two, --heights) his bedding on wall A: relief on the rows (cm, + seaward), measured from his frames through their
# solved cameras (the lane's tools/shape/bedding.py), added after the measured term so its 2 m smoothing leaves it alone,
# by the term's weight; FACE_BEDDING=0 leaves it out (the sheet bedding.py reads)
SHAPE_BEDDING = os.path.join(os.path.dirname(SHAPE_TARGETS), "shape-fullres", "bedding-fullres.json")
FACE_BEDDING = os.environ.get("FACE_BEDDING", "1") != "0"
# (round two, --heights) the outside pictures' measure of the same wall (the lane's OUTSIDE.md; same grid, sheet and
# sign, but true surface positions where his are his cover's line-up points) merged with his: his unflagged cells win
# wherever both exist (they are what lines up with his cover); an outside cell fills where his is missing or flagged,
# those kept by one method only at SHAPE_OUTSIDE_ONE of the weight; none in SHAPE_OUTSIDE_BLIND (the alcove's back: the
# outside pictures cannot see in, his 13 to 16 m back there is the only depth evidence). With them the term runs over
# s 296 to 470 (SHAPE_IN2, SHAPE_OUT2, eased past the measured range as before); where the cells are sparse outside his
# bins' s 340 to 470 the fallback is the cells' own wide field (SHAPE_WIDE_SIG), not a bin held from his range's end.
SHAPE_OUTSIDE = os.path.join(os.path.dirname(SHAPE_TARGETS), "shape-targets-outside.json")
SHAPE_OUTSIDE_ONE = 0.25
SHAPE_OUTSIDE_BLIND = (392.0, 400.0)
SHAPE_IN2, SHAPE_OUT2 = (286.0, 296.0), (470.0, 476.0)
SHAPE_WIDE_SIG = (6.0, 4.0)
SHAPE_GAP_M = 8.0         # (round three) m: the widest gap in y between two rows the cells hold that is bridged
# (round two, --heights) his cover's cliff-sea outline (the far end's seaward edge against the sea, his rows v 770 to
# 950: the lane's tools/lineup.py) moves only toward his photograph, which stands 8 to 23 px seaward of today's: the
# outside pictures put the far end 4 to 6 m behind today's sheet at y 20 to 50, and carried there the term takes that
# edge 12 px further from his (projected). So wherever today's sheet, through his cover's solved camera (SHAPE_COVER),
# lands within SHAPE_EDGE_PX of that edge in those rows, the term may bring the sheet forward but never back, over the
# station's whole column (held only on those rows, the rows under them went back and left a lip over the far corner).
SHAPE_COVER = os.path.join(os.path.dirname(SHAPE_TARGETS), "shape-fullres", "skyline-cover.json")
SHAPE_EDGE_V = (770.0, 950.0)
SHAPE_EDGE_PX = 12.0


def cover_project(cam, P):
    """SHAPE_COVER's camera: world points (n, 3) to his 3200 px rendition's (u, v, depth)."""
    d = P - np.asarray(cam["eye"])
    X, Y, Z = d @ np.asarray(cam["right"]), d @ np.asarray(cam["up"]), d @ np.asarray(cam["fwd"])
    with np.errstate(divide="ignore", invalid="ignore"):
        xn, yn = X / Z, Y / Z
    k = 1 + cam["k1"] * (xn * xn + yn * yn)
    return cam["cx"] + cam["f"] * xn * k, cam["cy"] - cam["f"] * yn * k, Z


def edge_hold(w, T, O, rows, log, what="the term"):
    """SHAPE_EDGE_*: T no further back than O at the samples that make his cover's cliff-sea edge (and next to them)."""
    cam = json.load(open(SHAPE_COVER))["camera"]
    st = w["station"]
    n = len(O)
    xs = st[:, 0:1] + O * st[:, 2:3]
    zs = st[:, 1:2] + O * st[:, 3:4]
    ys = np.broadcast_to(rows[None], O.shape)
    ok = ys >= st[:, 6:7] - 0.5
    u, v, dep = (a.reshape(O.shape) for a in cover_project(cam, np.stack([xs.ravel(), ys.ravel(), zs.ravel()], 1)))
    band = ok & (dep > 5) & (v >= SHAPE_EDGE_V[0]) & (v <= SHAPE_EDGE_V[1]) & (u > 1700) & (u < 2600)
    near = np.zeros(O.shape, bool)
    vb = np.floor(v / 6.0)
    for b in np.unique(vb[band]):
        m = band & (vb == b)
        near |= m & (u <= u[m].min() + SHAPE_EDGE_PX)
    # (the whole column of each such station, and a station either side at half: no step where the hold ends)
    col = near.any(1).astype(float)
    col = np.maximum(col, 0.5 * np.max([np.roll(col, k) for k in (-1, 1)], axis=0))
    h = col[:, None] * np.ones(O.shape[1])
    back = T < O
    Tn = T + h * (np.maximum(T, O) - T)
    ss = np.nonzero(near.any(1))[0]
    log(f"  wall {w['name']}: his cover's cliff-sea edge held at {int(near.sum())} samples (s {ss.min()} to {ss.max()}), "
        f"{int((back & (h > 0)).sum())} of them {what} had taken back (by up to {float(np.max(np.where(h > 0, O - T, 0))):.1f} m)")
    return Tn


def read_bedding(n, rows):
    """SHAPE_BEDDING as metres on wall A's stations and rows (0 where it has none)."""
    b = json.load(open(SHAPE_BEDDING))
    assert b["rows"]["n"] == len(rows) and abs(b["rows"]["y0"] - rows[0]) < 1e-6 and abs(b["rows"]["dy"] - (rows[1] - rows[0])) < 1e-6, "the bedding's rows are not the sheet's"
    R = np.zeros((n, len(rows)))
    rel = np.asarray(b["relief_cm"], dtype=float) / 100.0
    R[b["s0"]:b["s0"] + b["ns"]] = rel
    return R
SHAPE_ALCOVE = (362.0, 368.0, 417.0, 425.0)
# The bank over the cap runs from the cap's top to the bake's crest, which does not move (the heights stay). Where his
# brink is 3 to 9 m behind today's (s 400 to 456), the cap taken back leaves a bank of 61 to 65 degrees (today's 31 to
# 55), the heath on it hanging and its shadows streaking down it. Holding the cap for a gentler bank (SHAPE_BANK_DEG,
# the face's top eased to it over SHAPE_BANK_RAMP metres, no row behind the one over it) was tried at 46 to 52 degrees:
# it costs the measured lean of the face's top 10 to 30 m (a plumb or lipped top instead; 32 to 36 of 50 bins under
# 1.5 m against 38), so it is off (None): the lean is the measured shape, the bank is the bake's (PATCH-SHAPE.md).
SHAPE_BANK_DEG = None
SHAPE_BANK_RAMP = 16.0


def smoothstep(e0, e1, v):
    t = np.clip((np.asarray(v, float) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def vnoise(s, wavelength, seed):
    """Smooth 1D value noise in -1..1 along s (metres)."""
    s = np.asarray(s, float) / wavelength + seed * 17.13
    i = np.floor(s)
    f = s - i
    def h(k):
        return (np.sin(k * 127.1 + seed * 311.7) * 43758.5453) % 1.0 * 2 - 1
    u = f * f * (3 - 2 * f)
    return h(i) * (1 - u) + h(i + 1) * u


def vnoise2(s, y, wavelength, seed):
    a = vnoise(s + 13.7 * np.floor(np.asarray(y) / wavelength), wavelength, seed)
    b = vnoise(s + 13.7 * (np.floor(np.asarray(y) / wavelength) + 1), wavelength, seed)
    t = smoothstep(0, 1, np.asarray(y) / wavelength - np.floor(np.asarray(y) / wavelength))
    return a * (1 - t) + b * t


class Cut:
    def __init__(self, name, heights_bin=None):
        """heights_bin: (?wallshape=1, round two) another bin on the cut's own grid and numbers (heights-shape.bin)."""
        self.name = name
        d = os.path.join(AU, name)
        self.meta = json.load(open(os.path.join(d, "heights.json")))
        m = self.meta
        raw = np.fromfile(heights_bin or os.path.join(d, "heights.bin"), dtype="<u2").reshape(m["height"], m["width"])
        self.H = m["min_m"] + raw.astype(np.float64) / 65535 * (m["max_m"] - m["min_m"]) - (m.get("sea_level_m") or 0)
        self.NX, self.NZ = m["width"], m["height"]
        # the heights as the carve's floor left them (island_australia.py cliff_carve): the cells it took down to the beach
        # for a talus foot (numbers.stack_fixes.cliff.bench.runs) at the floor's height, for finding the wall's foot, which is
        # where the wall's base was and is (the talus is in front of the face, not the wall)
        self.H_floor = self.H
        bench = (m.get("numbers", {}).get("stack_fixes", {}).get("cliff", {}).get("bench") or {})
        self.floor_m = float(bench.get("floor_m", -1e9))
        if bench.get("runs"):
            self.H_floor = self.H.copy()
            # (round five, foot) to the bit: the floor and the stubs, rim and fins brought down with it (`kept`) at their
            # codes in the file before; the walls' lines are found on these heights too (wall_lines)
            dec = lambda q: m["min_m"] + q / 65535 * (m["max_m"] - m["min_m"]) - (m.get("sea_level_m") or 0)
            floor = dec(bench["floor_q"]) if "floor_q" in bench else bench["floor_m"]
            for r, c0, c1 in bench["runs"]:
                self.H_floor[r, c0:c1 + 1] = floor
            for r, c, q in bench.get("kept", []):
                self.H_floor[r, c] = dec(q)
        self.W, self.D = m["size_m"]
        self.lat_c, self.lon_c = m["centre"]["lat"], m["centre"]["lon"]
        self.m_lon = 111320.0 * math.cos(math.radians(self.lat_c))
        self.B = math.radians(m["up_bearing_deg"])

    def sample(self, x, z, floor=False):
        i = (np.asarray(x, float) / self.W + 0.5) * (self.NX - 1)
        j = (np.asarray(z, float) / self.D + 0.5) * (self.NZ - 1)
        i0 = np.clip(np.floor(i).astype(int), 0, self.NX - 2)
        j0 = np.clip(np.floor(j).astype(int), 0, self.NZ - 2)
        fi = np.clip(i - i0, 0, 1)
        fj = np.clip(j - j0, 0, 1)
        H = self.H_floor if floor else self.H
        return (H[j0, i0] * (1 - fi) * (1 - fj) + H[j0, i0 + 1] * fi * (1 - fj) + H[j0 + 1, i0] * (1 - fi) * fj
                + H[j0 + 1, i0 + 1] * fi * fj)

    def ll94(self, lat, lon):
        n = (np.asarray(lat) - self.lat_c) * M_LAT
        e = (np.asarray(lon) - self.lon_c) * self.m_lon
        return e * math.cos(self.B) - n * math.sin(self.B), -e * math.sin(self.B) - n * math.cos(self.B)

    def ll20(self, lat, lon):
        return self.ll94(np.asarray(lat) - SHIFT_N / M_LAT, np.asarray(lon) - SHIFT_E / self.m_lon)

    def dir_en(self, e, n):
        return e * math.cos(self.B) - n * math.sin(self.B), -e * math.sin(self.B) - n * math.cos(self.B)

    def bearing(self, deg):
        r = math.radians(deg)
        return self.dir_en(math.sin(r), math.cos(r))

    def inside(self, x, z, margin=0.0):
        return (np.abs(x) <= self.W / 2 - margin) & (np.abs(z) <= self.D / 2 - margin)


# ---------------------------------------------------------------------------------------------------- the walls
def wall_lines(cut):
    lab, _ = ndimage.label(cut.H_floor > 6)
    ids = np.unique(lab[0][cut.H_floor[0] > 6])
    main = np.isin(lab, ids[ids > 0])
    Hm = np.where(main, cut.H_floor, 0)
    out = []
    for cn in measure.find_contours(Hm, 25.0):
        x = cn[:, 1] / (cut.NX - 1) * cut.W - cut.W / 2
        z = cn[:, 0] / (cut.NZ - 1) * cut.D - cut.D / 2
        P = np.stack([x, z], 1)
        L = np.sum(np.hypot(*np.diff(P, axis=0).T))
        if L < 40:
            continue
        out.append(line_from(cut, P))
    out.sort(key=lambda w: -len(w["x"]))
    for k, w in enumerate(out):
        w["name"] = "ABCDEF"[k]
    return out


def resample(P, step):
    seg = np.hypot(*np.diff(P, axis=0).T)
    s = np.r_[0, np.cumsum(seg)]
    S = np.arange(0, s[-1] + 1e-9, step)
    return np.stack([np.interp(S, s, P[:, 0]), np.interp(S, s, P[:, 1])], 1)


def line_from(cut, P):
    Q = resample(P, 1.0)
    # past each end that reaches the slab's border, the line runs on straight for EXTEND_M (the cut planes clip it)
    def extend(Q, at_start):
        a, b = (Q[0], Q[min(6, len(Q) - 1)]) if at_start else (Q[-1], Q[max(-7, -len(Q))])
        t = (a - b) / max(np.linalg.norm(a - b), 1e-6)
        if not (abs(abs(a[0]) - cut.W / 2) < 1.5 or abs(abs(a[1]) - cut.D / 2) < 1.5):
            return Q
        ext = np.array([a + t * k for k in np.arange(1, EXTEND_M + 1)])
        return np.concatenate([ext[::-1], Q]) if at_start else np.concatenate([Q, ext])
    Q = extend(extend(Q, True), False)
    Q = resample(Q, 1.0)
    xs = ndimage.gaussian_filter1d(Q[:, 0], 5.0, mode="nearest")
    zs = ndimage.gaussian_filter1d(Q[:, 1], 5.0, mode="nearest")
    Q = resample(np.stack([xs, zs], 1), 1.0)
    t = np.gradient(Q, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    N = np.stack([t[:, 1], -t[:, 0]], 1)
    sea = cut.sample(Q[:, 0] + N[:, 0] * 12, Q[:, 1] + N[:, 1] * 12) < cut.sample(Q[:, 0] - N[:, 0] * 12, Q[:, 1] - N[:, 1] * 12)
    if sea.mean() < 0.5:
        N = -N
    return {"x": Q[:, 0], "z": Q[:, 1], "nx": N[:, 0], "nz": N[:, 1], "tx": t[:, 0], "tz": t[:, 1], "s": np.arange(len(Q), dtype=float)}


# ---------------------------------------------------------------------------------------------------- the bake's wall
T_GRID = np.arange(SEARCH_LAND, SEARCH_SEA + 1e-9, 0.1)


def profiles(cut, w, floor=False):
    X = w["x"][:, None] + w["nx"][:, None] * T_GRID[None]
    Z = w["z"][:, None] + w["nz"][:, None] * T_GRID[None]
    return cut.sample(X, Z, floor)


def bank_crest(hp, t_from):
    """The clifftop's crest on one profile: going inland from t_from (the bake's wall at the brink's height), the first
    t past which the ground rises inland at less than BANK_CREST_DEG (or falls) for BANK_CREST_RUN metres, its slope
    taken over a metre as the engine's steepness is (ground.ts); None if there is none inside the search. Signed: the
    back of a rim falling into a hollow behind it is the crest's far side, not more wall."""
    rise = -np.gradient(ndimage.uniform_filter1d(hp, 11, mode="nearest"), 0.1)
    gentle = rise < math.tan(math.radians(BANK_CREST_DEG))
    run = int(round(BANK_CREST_RUN / 0.1))
    j = int(np.clip(np.searchsorted(T_GRID, t_from), 0, len(T_GRID) - 1))
    # all gentle over [k - run, k]: a running count of steep samples
    steep_n = np.concatenate([[0], np.cumsum(~gentle)])
    for k in range(j, run, -1):
        if steep_n[k + 1] - steep_n[k - run] == 0:
            return float(T_GRID[k])
    return None


def seaward_crossing(Hp, y):
    """For each station, the seaward-most t (index into T_GRID) where the ground is at or above y (−1 if none)."""
    above = Hp >= y
    idx = np.where(above.any(1), Hp.shape[1] - 1 - np.argmax(above[:, ::-1], axis=1), -1)
    return idx


def wall_offsets(Hp, rows):
    """o_hf[s, k]: the bake's wall at row k (its seaward-most ground at or above the row), metres along the normal,
    refined between samples; NaN where the ground in front is already that high (under the beach) or nowhere."""
    n = Hp.shape[0]
    o = np.full((n, len(rows)), np.nan)
    for k, y in enumerate(rows):
        idx = seaward_crossing(Hp, y)
        ok = (idx >= 0) & (idx < Hp.shape[1] - 1)
        i = np.clip(idx, 0, Hp.shape[1] - 2)
        h0 = Hp[np.arange(n), i]
        h1 = Hp[np.arange(n), i + 1]
        frac = np.clip((h0 - y) / np.maximum(h0 - h1, 1e-6), 0, 1)
        o[ok, k] = T_GRID[i[ok]] + 0.1 * frac[ok]
    return o


# ---------------------------------------------------------------------------------------------------- the camera
def camera(cut):
    p = json.load(open(SOLVE))["params_array"]
    yaw, pitch, roll = map(math.radians, p[3:6])
    fwd = np.array([math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)])
    right0 = np.array([math.cos(yaw), -math.sin(yaw), 0.0])
    up0 = np.cross(right0, fwd)
    right = math.cos(roll) * right0 - math.sin(roll) * up0
    up = math.sin(roll) * right0 + math.cos(roll) * up0
    conv = lambda v: np.array([cut.dir_en(v[0], v[1])[0], v[2], cut.dir_en(v[0], v[1])[1]])
    return {"fwd": conv(fwd), "right": conv(right), "up": conv(up), "f": p[6], "cx": p[7], "cy": p[8], "k1": p[9]}


def cam_ray(cam, u, v):
    xd, yd = (np.asarray(u, float) - cam["cx"]) / cam["f"], -(np.asarray(v, float) - cam["cy"]) / cam["f"]
    xn, yn = xd, yd
    for _ in range(12):
        r2 = xn * xn + yn * yn
        xn, yn = xd / (1 + cam["k1"] * r2), yd / (1 + cam["k1"] * r2)
    d = cam["fwd"] + np.asarray(xn)[..., None] * cam["right"] + np.asarray(yn)[..., None] * cam["up"]
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


def cam_project(cam, P):
    # (a camera of another view carries its own eye, wall_map.py's views; the cover's is his, EYE)
    d = np.asarray(P, float) - cam.get("eye", EYE)
    x, y, z = d @ cam["right"], d @ cam["up"], d @ cam["fwd"]
    xn, yn = x / z, y / z
    r2 = xn * xn + yn * yn
    return cam["cx"] + cam["f"] * xn * (1 + cam["k1"] * r2), cam["cy"] - cam["f"] * yn * (1 + cam["k1"] * r2)


def to_line(w, x, z):
    """(s, o) of world points on a wall's reference line: the nearest station, refined along its tangent."""
    x = np.atleast_1d(np.asarray(x, float))
    z = np.atleast_1d(np.asarray(z, float))
    d2 = (w["x"][None] - x[:, None]) ** 2 + (w["z"][None] - z[:, None]) ** 2
    k = np.argmin(d2, axis=1)
    dx, dz = x - w["x"][k], z - w["z"][k]
    along = dx * w["tx"][k] + dz * w["tz"][k]
    o = dx * w["nx"][k] + dz * w["nz"][k]
    return w["s"][k] + along, o


# ---------------------------------------------------------------------------------------------------- the design
def interp_rows(o_row, rows, y):
    """o at height y for one station's row array (linear)."""
    return np.interp(y, rows, o_row)


def design(cut, w, survey, cam, log, as_floor=False):
    """as_floor: (round five, foot) the face over the heights as the carve's floor left them (the bench standing): what
    his traced lines are cast onto (run), so the casts are as they were.
    w["shape"] (shape_field, ?wallshape=1): the measured wall the rows are taken onto."""
    n = len(w["x"])
    s = w["s"]
    shp = w.get("shape")
    rows = np.arange(ROW_Y0, ROW_TOP + 1e-9, ROW_DY)
    Hp = profiles(cut, w, floor=as_floor)
    Hf = profiles(cut, w, floor=True)    # (the wall's foot and offsets are found on the heights at the carve's floor)
    o_hf = wall_offsets(Hf, rows)
    bank_flat, bank_none = [], []
    # the wall's foot and top on the bake: where the steep part ends seaward and landward of the 25 m line
    slope = np.abs(np.gradient(Hf, 0.1, axis=1))
    t0 = np.argmin(np.abs(T_GRID))
    y_foot = np.zeros(n)
    y_top = np.zeros(n)
    t_foot = np.zeros(n)
    t_top = np.zeros(n)
    # (round five, foot) where the carve's bench stood (the profile crosses its cells: Hp and Hf differ), the face meets
    # the beach at y_beach (found as y_foot is, on the heights as they are), not at the floor; and the wall comes down
    # to the talus at y_wb (where the heights first turn gentler than WB_DEG seaward of the 25 m line)
    benched = np.abs(Hp - Hf).max(1) > 0.05
    slope_p = np.abs(np.gradient(Hp, 0.1, axis=1))
    y_beach = np.zeros(n)
    y_wb = np.zeros(n)
    for i in range(n):
        j = t0
        while j < len(T_GRID) - 6 and not (slope[i, j:j + 6].max() < math.tan(math.radians(25))):
            j += 1
        t_foot[i] = T_GRID[j]
        y_foot[i] = np.median(Hf[i, j:min(len(T_GRID), j + 40)])
        j = t0
        while j > 6 and not (slope[i, j - 6:j].max() < math.tan(math.radians(30))):
            j -= 1
        t_top[i] = T_GRID[j]
        y_top[i] = Hp[i, j]
        if benched[i]:
            j = t0
            while j < len(T_GRID) - 6 and not (slope_p[i, j:j + 6].max() < math.tan(math.radians(25))):
                j += 1
            y_beach[i] = np.median(Hp[i, j:min(len(T_GRID), j + 40)])
            j = t0
            while j < len(T_GRID) - 6 and not (slope_p[i, j:j + 6].max() < math.tan(math.radians(WB_DEG))):
                j += 1
            y_wb[i] = Hp[i, j]
    y_foot = ndimage.median_filter(y_foot, 7, mode="nearest")
    y_top = ndimage.median_filter(y_top, 7, mode="nearest")
    y_beach = np.where(benched, ndimage.median_filter(np.where(benched, y_beach, y_foot), 7, mode="nearest"), y_foot)
    y_beach = np.minimum(y_beach, y_foot)
    y_wb = np.clip(y_wb, y_beach, np.maximum(y_foot, cut.floor_m))

    # fill the wall's offsets under the beach with the lowest one known, and over the top with the highest
    def settle(r, y_hold):
        ok = np.isfinite(r)
        if not ok.any():
            return np.zeros_like(r)
        first, last = np.argmax(ok), len(r) - 1 - np.argmax(ok[::-1])
        r[:first] = r[first]
        # under the wall's foot the ground in front is the beach: hold the wall's offset at its foot
        kf = int(np.clip(np.searchsorted(rows, y_hold + 0.5), 0, len(r) - 1))
        if np.isfinite(r[kf]):
            r[:kf] = r[kf]
        r[last + 1:] = SEARCH_LAND
        bad = ~np.isfinite(r)
        if bad.any():
            r[bad] = np.interp(np.nonzero(bad)[0], np.nonzero(~bad)[0], r[~bad])
        # monotone: the wall never leans out (the bake cannot overhang); keep the seaward-most so far going up
        return np.minimum.accumulate(r)
    o_hp = wall_offsets(Hp, rows) if benched.any() else None
    for i in range(n):
        o_hf[i] = settle(o_hf[i], y_foot[i])
    o_hf_floor = o_hf.copy()    # (the wall as the floor left it: the face's base over the floor is found on it, as before)
    for i in range(n):
        if benched[i]:
            # (round five, foot) under the floor, and under the carve's stubs that stood over it, the bench is gone: the
            # wall there is the heights' own, held at the talus's top (the talus is ground in front of the face, as the
            # beach is); over them, as before
            gone = np.abs(Hp[i] - Hf[i]) > 0.05
            low = rows < max(y_foot[i], cut.floor_m, float(Hf[i][gone].max())) + 0.5
            o_hf[i, low] = settle(o_hp[i], y_wb[i] - 0.25)[low]

    # where the line is inside the slab, and how near a cut plane
    X, Z = w["x"], w["z"]
    edge = np.minimum(cut.W / 2 - np.abs(X), cut.D / 2 - np.abs(Z))
    fade = 1 - smoothstep(0, FADE_M, edge)

    # ---- his frame: the photographed foot, the slump's foot, the brink's rays, the cap, the bands
    photo = np.zeros(n)
    o_pfoot = np.full(n, np.nan)
    slump = np.zeros(n)
    if survey is not None:
        fx, fz = cut.ll20(*np.array([p["lat_lon"] for p in survey["foot_line"]]).T)
        fs, fo = to_line(w, fx, fz)
        near_line = np.abs(fo) < 30
        if near_line.sum() > 10:
            fs, fo = fs[near_line], fo[near_line]
            order = np.argsort(fs)
            fs, fo = fs[order], fo[order]
            lo, hi = fs.min(), fs.max()
            inside = (s >= lo) & (s <= hi)
            o_pfoot[inside] = ndimage.gaussian_filter1d(np.interp(s[inside], fs, fo), 1.5, mode="nearest")
            o_pfoot[s < lo] = np.interp(lo, fs, fo)
            o_pfoot[s > hi] = np.interp(hi, fs, fo)
            photo = smoothstep(lo - 20, lo, s) * (1 - smoothstep(hi, hi + 20, s))
            # the slump's stretch (stations of the survey whose foot is the slump's)
            st = survey["stations_every_5m_from_promontory"]
            sx, sz = cut.ll20(*np.array([q["foot_lat_lon"] for q in st]).T)
            ss, _ = to_line(w, sx, sz)
            kinds = np.array([q["foot_kind"] == "slump" for q in st], float)
            order = np.argsort(ss)
            slump = np.interp(s, ss[order], kinds[order], left=0, right=0)
            slump = ndimage.gaussian_filter1d(slump, 2.0)
            w["photo_s"] = [float(lo), float(hi)]
            w["photo_station_s"] = [float(v) for v in ss]
            log(f"  wall {w['name']}: his frame on s {lo:.0f} to {hi:.0f} m; slump {np.sum(slump > 0.5):.0f} m")

    # ---- the units along the wall (bands.json's cliff columns where photographed; the stacks' levels beyond)
    units = {"y_grey": 21.5, "y_pale": 24.6, "bed_a": 37.6, "bed_b": 34.6, "bed_c": 32.2}
    U = {k: np.full(n, v) for k, v in units.items()}
    band_cols = None
    if survey is not None and "photo_s" in w:
        band_cols = survey["band_cols"]   # filled by the caller: per band name, [(s, y)] cast on this design (pass 2)
        for key, pts in band_cols.items():
            if not pts:
                continue
            ps = np.array([p[0] for p in pts])
            py = np.array([p[1] for p in pts])
            order = np.argsort(ps)
            ps, py = ps[order], py[order]
            # between his columns as cast; beyond them held at the outer column's (a tilt carried on along the coast
            # would be a fold the photograph does not show)
            U[key] = ndimage.gaussian_filter1d(np.interp(s, ps, py), 6.0, mode="nearest")

    # ---- the brink, the cap, the bank
    cliff_h = np.maximum(y_top - y_foot, 1)
    bank_h = np.clip(0.18 * cliff_h, 4, 12) + 1.5 * vnoise(s, 37, 1)
    y_brink = y_top - bank_h
    cap_t = 1.6 + 0.9 * vnoise(s, 23, 2)
    if survey is not None and "photo_s" in w and survey.get("brink_s") is not None:
        bs, by = survey["brink_s"], survey["brink_y"]
        v = np.interp(s, bs, by)
        # the cast brink holds over the whole stretch the rays reached, fading out 15 m beyond it
        k = smoothstep(bs.min() - 15, bs.min(), s) * (1 - smoothstep(bs.max(), bs.max() + 15, s))
        y_brink = y_brink * (1 - k) + v * k
        cs, ct = survey["cap_s"], survey["cap_t"]
        cap_t = cap_t * (1 - photo) + np.interp(s, cs, ct) * photo
    # ---- (round four, cliffs) relief that reads from 50 to 300 m, all modelled and all beyond his frame (q, 1 off
    # it): the wall's plan broken into joint-bounded facets set back from the face by 0 to 2.4 m (in groups of tens of
    # metres: the buttresses are the facets least set back), narrow clefts at some joints from the brink down, the
    # wave notch at the foot in rounded alcoves between pillars, the soft beds under two hard ones cut back so the
    # hard ones stand as overhangs, the brink ragged and the cap a lip over the face. Cut back from the face as the
    # survey places it, never past VISIBLE_MARGIN in front of the bake's wall (compressed softly as it nears it).
    # (his silhouettes: none of it over his traced stretch and 30 m either side of the frame's own ramp, coming in
    # over the next 20 m; his camera sees the wall on down the coast, smaller there)
    seen = np.zeros(n)
    if w.get("photo_s"):
        lo_p, hi_p = w["photo_s"]
        seen = smoothstep(lo_p - 70, lo_p - 50, s) * (1 - smoothstep(hi_p + 50, hi_p + 70, s))
    q = (1 - photo) * (1 - seen)
    r4 = np.random.default_rng(4040 + len(w["name"]) * 13 + ord(w["name"][0]))
    J = [-r4.uniform(0, 10)]
    while J[-1] < s[-1] + 16:
        J.append(J[-1] + r4.uniform(4.5, 15.0))
    J = np.array(J)
    nj = len(J) - 1
    mid_j = 0.5 * (J[:-1] + J[1:])
    facet_d = np.clip(0.9 + 0.9 * vnoise(mid_j, 47, 61) + r4.uniform(-0.75, 0.75, nj), 0.0, 2.4)
    facet_t = r4.uniform(-0.45, 0.45, nj)
    kj = np.clip(np.searchsorted(J, s, side="right") - 1, 0, nj - 1)
    u_j = (s - J[kj]) / (J[kj + 1] - J[kj])
    # (cliffs2) the facets stand forward of the survey's line instead of back from it: the bake's wall stands
    # VISIBLE_MARGIN + 0.1 behind the face, so a facet set back had no room and read as paint. A facet's forward
    # stand is FWD_MAX less its old set-back (the buttresses are the facets least set back, as before; the deepest
    # embayments stay on the line), each turned in plan by its strike (up to FWD_STRIKE m across it, 6 to 34
    # degrees) and bulging a little (his upper face: planar but bulging in plan)
    facet_t = facet_t * (R5_STRIKE / 0.45)
    # (a uniform stand is no relief: the facets are buttresses, in groups along tens of metres, or embayments)
    g_b = vnoise(mid_j, 31, 71) + r4.uniform(-0.6, 0.6, nj) - 0.6 * (facet_d - 0.9) / 0.9
    facet_f = np.where(g_b > 0.05, r4.uniform(2.0, R5_FWD, nj), r4.uniform(0.0, 0.5, nj))
    facet_b = r4.uniform(0.0, 0.6, nj) * (r4.uniform(size=nj) < 0.6)
    if "turn" in FACE_OFF:
        facet_t = facet_t * 0
    if "fwd" in FACE_OFF:
        facet_f = facet_f * 0
    if "bulge" in FACE_OFF:
        facet_b = facet_b * 0
    # (faces3) the first tier's merged facets: each takes its first facet's draws
    rm = np.random.default_rng(8080 + len(w["name"]) * 13 + ord(w["name"][0]))
    keep_j = np.ones(len(J), bool)
    if "tier" not in FACE_OFF:
        keep_j[1:-1] = rm.uniform(size=len(J) - 2) >= TIER0_MERGE
    Jm = J[keep_j]
    first_j = np.nonzero(keep_j)[0][:-1]
    km = np.clip(np.searchsorted(Jm, s, side="right") - 1, 0, len(Jm) - 2)
    kj = first_j[km]
    u_j = (s - Jm[km]) / (Jm[km + 1] - Jm[km])
    plan = facet_f[kj] + facet_t[kj] * (2 * u_j - 1) + facet_b[kj] * (1 - (2 * u_j - 1) ** 2)
    # the joint between two facets: the columns within 0.6 m of it take the mean of the two (an edge, not a ramp)
    nb = np.where(u_j < 0.5, first_j[np.maximum(km - 1, 0)], first_j[np.minimum(km + 1, len(Jm) - 2)])
    e_j = np.minimum(s - Jm[km], Jm[km + 1] - s)
    plan_nb = facet_f[nb] + facet_t[nb] * np.where(u_j < 0.5, 1.0, -1.0)
    plan = plan + (plan_nb - plan) * 0.5 * (1 - smoothstep(0.0, 0.5, e_j))
    plan = np.clip(plan, 0.0, R5_FWD + 0.3)
    # clefts at about one joint in three: 0.7 to 1.5 m across each side, 1.2 to 2.8 m deep, from the brink down a
    # share of the face, the brink notched where they cut it
    clefts = [(float(J[k]), r4.uniform(0.7, 1.5), r4.uniform(1.2, 2.8), r4.uniform(0.3, 1.0), r4.uniform(0.6, 2.0))
              for k in range(1, nj) if r4.uniform() < 0.33]
    # the wave notch's alcoves: cells 4 to 11 m along the foot, each its own depth and height
    A_c = [-r4.uniform(0, 6)]
    while A_c[-1] < s[-1] + 12:
        A_c.append(A_c[-1] + r4.uniform(4.0, 11.0))
    A_c = np.array(A_c)
    na = len(A_c) - 1
    alc_d = r4.uniform(0.5, 2.0, na) * (0.6 + 0.4 * (vnoise(0.5 * (A_c[:-1] + A_c[1:]), 33, 66) > -0.3))
    alc_h = r4.uniform(2.0, 5.0, na)
    # (cliffs2) deeper and taller now the face stands forward over them (his lower third: rounded lobes and alcoves)
    alc_d = alc_d * 1.4 + 0.3
    alc_h = alc_h * 1.25
    ka = np.clip(np.searchsorted(A_c, s, side="right") - 1, 0, na - 1)
    u_a = (s - A_c[ka]) / (A_c[ka + 1] - A_c[ka])
    alc_s = np.sqrt(np.clip(1 - (2 * u_a - 1) ** 2, 0, 1)) ** 0.7
    # (round five, faces) the bays: the facets that are not buttresses cut back, deepest in their middle, so a
    # buttress's nose stands out of them with an edge; slots at about half the joints, narrow and deep, most of the
    # way down; flutes down the buttresses' fronts from the brink, each its own width, depth and reach; the hard beds'
    # lips on some facets only (they end at the joints)
    r5 = np.random.default_rng(5050 + len(w["name"]) * 13 + ord(w["name"][0]))
    is_bay = g_b <= 0.05
    bay_d = np.where(is_bay, r5.uniform(*R5_BAY, nj), r5.uniform(0.0, 0.6, nj))
    bay_s = np.sqrt(np.clip(1 - (2 * u_j - 1) ** 2, 0, 1)) ** 0.6
    slots = [(float(J[k]) + r5.uniform(-0.4, 0.4), r5.uniform(*R5_SLOT[1]), r5.uniform(*R5_SLOT[2]), r5.uniform(0.55, 1.0))
             for k in range(1, nj) if r5.uniform() < R5_SLOT[0]]
    F_s = [r5.uniform(0, 3)]
    while F_s[-1] < s[-1] + 6:
        F_s.append(F_s[-1] + r5.uniform(*R5_FLUTE[0]))
    flutes = [(f, r5.uniform(*R5_FLUTE[1]), r5.uniform(*R5_FLUTE[2]), r5.uniform(0.3, 0.95), 1.0) for f in F_s]
    # (faces2) the draws above stay in r5's stream, so the lips and the fluted facets below are as they were
    rf = np.random.default_rng(7070 + len(w["name"]) * 13 + ord(w["name"][0]))
    flutes, x = [], rf.uniform(0, 20)
    while x < s[-1] + 6:
        f = x
        for _ in range(int(rf.integers(R5_FLUTE_GROUP[1][0], R5_FLUTE_GROUP[1][1] + 1))):
            depth = R5_FLUTE2[1][0] + (R5_FLUTE2[1][1] - R5_FLUTE2[1][0]) * rf.uniform() ** 1.6
            flutes.append((f, rf.uniform(*R5_FLUTE2[0]), depth, rf.uniform(0.2, 0.95), rf.uniform(*R5_FLUTE2[2])))
            f += rf.uniform(*R5_FLUTE_GROUP[2])
        x = f + rf.uniform(*R5_FLUTE_GROUP[0])
    lip_on = (r5.uniform(size=nj) < R5_LIP_SHARE).astype(float)
    # (faces2) the slots at fewer joints (R5_SLOT_KEEP of them, drawn from their own stream): with a cleft or a slot at
    # nearly every joint the facets' edges ran dark end to end
    rs = np.random.default_rng(9090 + len(w["name"]) * 13 + ord(w["name"][0]))
    slots = [sl for sl in slots if rs.uniform() < R5_SLOT_KEEP]
    # (flutes in groups: on about half the buttresses and a few of the bays, so the wall is not pleated end to end)
    flute_on = np.where(is_bay, r5.uniform(size=nj) < 0.2, r5.uniform(size=nj) < 0.45).astype(float)
    if "bay" in FACE_OFF:
        bay_d = bay_d * 0
    if "slot" in FACE_OFF:
        slots = []
    if "flute" in FACE_OFF:
        flutes = []
    if "cleft" in FACE_OFF:
        clefts = []
    if "lip" in FACE_OFF:
        lip_on = lip_on * 0
    flute_s = flute_on[kj] * smoothstep(0.3, 1.5, e_j)
    # (a lip is whole across its facet and ends within half a metre of the joint)
    lip_s = lip_on[kj] * smoothstep(0.0, 0.5, e_j)
    # (faces4) each lip thins out from its ends (its own stream, so nothing else moves)
    rl = np.random.default_rng(4040 + len(w["name"]) * 13 + ord(w["name"][0]))
    def lip_taper(Jn, k_, e_, seed):
        if "taper" in FACE_OFF:
            return smoothstep(0.0, 0.5, e_)
        Lt = np.minimum(rl.uniform(*R5_LIP_TAPER, len(Jn) - 1), 0.5 * np.diff(Jn))
        return smoothstep(0.0, Lt[k_], e_) * (0.65 + 0.35 * vnoise(s, 7.0, seed))
    lip_s = lip_on[kj] * lip_taper(Jm, km, e_j, 4041)
    # (faces3) the tiers over the first (whose layout is the one above): each its own joints and facets, then the plan
    # each tier ends up with, the change at its bed coming and going along the wall
    def tier_layout(rt, Jn):
        nj_ = len(Jn) - 1
        mid = 0.5 * (Jn[:-1] + Jn[1:])
        k_ = np.clip(np.searchsorted(Jn, s, side="right") - 1, 0, nj_ - 1)
        u_ = (s - Jn[k_]) / (Jn[k_ + 1] - Jn[k_])
        e_ = np.minimum(s - Jn[k_], Jn[k_ + 1] - s)
        fd = np.clip(0.9 + 0.9 * vnoise(mid, 47, 61) + rt.uniform(-0.75, 0.75, nj_), 0.0, 2.4)
        ft = rt.uniform(-0.45, 0.45, nj_) * (R5_STRIKE / 0.45) * ("turn" not in FACE_OFF)
        gb = vnoise(mid, 31, 71) + rt.uniform(-0.6, 0.6, nj_) - 0.6 * (fd - 0.9) / 0.9
        ff = np.where(gb > 0.05, rt.uniform(2.0, R5_FWD, nj_), rt.uniform(0.0, 0.5, nj_)) * ("fwd" not in FACE_OFF)
        fb = rt.uniform(0.0, 0.6, nj_) * (rt.uniform(size=nj_) < 0.6) * ("bulge" not in FACE_OFF)
        pl = ff[k_] + ft[k_] * (2 * u_ - 1) + fb[k_] * (1 - (2 * u_ - 1) ** 2)
        nb_ = np.where(u_ < 0.5, np.maximum(k_ - 1, 0), np.minimum(k_ + 1, nj_ - 1))
        pl_nb = ff[nb_] + ft[nb_] * np.where(u_ < 0.5, 1.0, -1.0)
        pl = np.clip(pl + (pl_nb - pl) * 0.5 * (1 - smoothstep(0.0, 0.5, e_)), 0.0, R5_FWD + 0.3)
        isb = gb <= 0.05
        bd = np.where(isb, rt.uniform(*R5_BAY, nj_), rt.uniform(0.0, 0.6, nj_)) * ("bay" not in FACE_OFF)
        bs = np.sqrt(np.clip(1 - (2 * u_ - 1) ** 2, 0, 1)) ** 0.6
        fo = np.where(isb, rt.uniform(size=nj_) < 0.2, rt.uniform(size=nj_) < 0.45).astype(float)
        lo = (rt.uniform(size=nj_) < R5_LIP_SHARE).astype(float) * ("lip" not in FACE_OFF)
        return {"plan": pl, "bay": bd[k_] * bs, "flute": fo[k_] * smoothstep(0.3, 1.5, e_),
                "lip": lo[k_] * lip_taper(Jn, k_, e_, 4042 + nj_), "rag": rt.uniform(-0.5, 0.5, nj_)[k_] + 0.4 * (ff[k_] / R5_FWD - 0.5)}
    tier0 = {"plan": plan, "bay": bay_d[kj] * bay_s, "flute": flute_s, "lip": lip_s}
    tiers = [tier0]
    rt = np.random.default_rng(6060 + len(w["name"]) * 13 + ord(w["name"][0]))
    J_prev = Jm
    for tb, tseed in (() if "tier" in FACE_OFF else TIER_BEDS):
        Jn = [-rt.uniform(0, 10)]
        while Jn[-1] < s[-1] + 16:
            Jn.append(Jn[-1] + rt.uniform(*TIER_JOINT))
        Jn = np.array(Jn)
        keep = J_prev[rt.uniform(size=len(J_prev)) < TIER_INHERIT]
        if len(keep):
            Jn = np.sort(np.concatenate([Jn[np.min(np.abs(Jn[:, None] - keep[None]), axis=1) > 2.5], keep]))
        if Jn[0] > -1:
            Jn = np.concatenate([[Jn[0] - 8.0], Jn])
        if Jn[-1] < s[-1] + 1:
            Jn = np.concatenate([Jn, [Jn[-1] + 8.0]])
        lay = tier_layout(rt, Jn)
        # the stand (plan less bay) changes at the bed by no more than an overhang's or a bench's; the tier's own
        # facets carry no bay of their own (a set-back stand past the line is carried as one)
        st_prev = tiers[-1]["plan"] - tiers[-1]["bay"]
        st_new = st_prev + np.clip(lay["plan"] - st_prev, -TIER_BENCH, TIER_OVER)
        lay["plan"], lay["bay"] = np.maximum(st_new, 0.0), np.maximum(-st_new, 0.0)
        a_t = smoothstep(-0.25, 0.25, vnoise(s, TIER_ALONG, tseed) + TIER_ON)
        tiers.append({k: tiers[-1][k] + a_t * (lay[k] - tiers[-1][k]) for k in tier0} | {"bed": tb, "rag": lay["rag"], "on": a_t})
        J_prev = Jn
    # (faces3) where each cleft and slot ends: the first tier's bed over the height it reached (a bed coordinate,
    # taken at its own station; within a metre under counts), so it stops at a hard bed and none runs down through the
    # tiers to the lower third; None where it ends in the top tier as before
    def snap_end(c_s, down):
        if "tier" in FACE_OFF:
            return None
        i_c = int(np.clip(np.searchsorted(s, c_s), 0, n - 1))
        y_e = y_brink[i_c] - (y_brink[i_c] - y_foot[i_c]) * down
        b_e = float(bed_coord(np.array([y_e]), U, i_c)[0])
        over = [tb for tb, _ in TIER_BEDS if tb >= b_e - 1.0]
        return min(over) if over else None
    cleft_end = [snap_end(c[0], c[3]) for c in clefts]
    slot_end = [snap_end(c[0], c[3]) for c in slots]
    # (faces4) each slot's line down the face (its centre at every row: leaning from the brink, wandering) and its
    # half-width at every row (a stream of its own)
    rsl = np.random.default_rng(3030 + len(w["name"]) * 13 + ord(w["name"][0]))
    slot_line = []
    for k_s, (cs_, ch, cd, cdown) in enumerate(slots):
        i_c = int(np.clip(np.searchsorted(s, cs_), 0, n - 1))
        lean = rsl.uniform(*R5_SLOT_LEAN) * (1 if rsl.uniform() < 0.5 else -1)
        if "lean" in FACE_OFF:
            slot_line.append((np.full(len(rows), cs_), np.full(len(rows), ch)))
            continue
        cy = cs_ + lean * (y_brink[i_c] - rows) + R5_SLOT_WANDER[0] * vnoise(rows, R5_SLOT_WANDER[1], 301 + k_s)
        slot_line.append((cy, ch * (1 + R5_SLOT_NECK * vnoise(rows, 4.0, 401 + k_s))))
    # the brink ragged: a step at every joint, a short wander, the clefts' notches
    k_brink = np.zeros(n)
    if survey is not None and "photo_s" in w and survey.get("brink_s") is not None:
        bs = survey["brink_s"]
        k_brink = smoothstep(bs.min() - 15, bs.min(), s) * (1 - smoothstep(bs.max(), bs.max() + 15, s))
    q_b = q * (1 - k_brink)
    # (cliffs2) a step of up to 0.9 m at every joint (the buttresses' tops stand a little higher than the embayments')
    rag = r4.uniform(-0.5, 0.5, nj)[kj] + 0.4 * (facet_f[kj] / R5_FWD - 0.5) + 0.45 * vnoise(s, 5.5, 65)
    # (faces3) the brink is the top tier's: its steps at that tier's joints, where its change is on
    for tr in tiers[1:]:
        rag = rag + tr["on"] * (tr["rag"] + 0.45 * vnoise(s, 5.5, 65) - rag)
    for (cs_, ch, cd, cdown, cdip) in clefts:
        rag -= cdip * (1 - smoothstep(0.3 * ch, 1.6 * ch, np.abs(s - cs_)))
    for (cs_, ch, cd, cdown) in slots:
        rag -= 0.5 * cd / R5_SLOT[2][1] * (1 - smoothstep(0.5 * ch, 1.4 * ch, np.abs(s - cs_)))
    y_brink = y_brink + q_b * rag
    LEDGES = ((29.4, 2.4, 1.5, 67), (41.8, 2.0, 1.2, 68))   # (bed height, the soft bed's height under it, depth, seed)
    y_cap = y_brink + np.maximum(cap_t, 0.4)

    # ---- the face, row by row
    lean = 0.05 + 0.02 * vnoise(s, 53, 3)
    # (o_hf_floor: the face's base is found on the wall as the floor left it, as before)
    base_default = np.array([interp_rows(o_hf_floor[i], rows, y_foot[i] + 1.5) for i in range(n)]) + 1.0
    base_slump = np.array([interp_rows(o_hf_floor[i], rows, y_foot[i] + 4.0) for i in range(n)]) + 0.6
    o_base = base_default.copy()
    if np.isfinite(o_pfoot).any():
        pf = np.where(np.isfinite(o_pfoot), o_pfoot, base_default)
        face_base = pf * (1 - slump) + base_slump * slump
        o_base = base_default * (1 - photo) + face_base * photo
    # buttresses and gullies beyond his frame (modelled); inside it, the photographed gully
    swell = 1.1 * vnoise(s, 41, 4) + 0.5 * vnoise(s, 13, 5)
    gully = np.zeros(n)
    rng = np.random.default_rng(20260317 + len(w["name"]) * 7 + ord(w["name"][0]))
    g_s = []
    pos = rng.uniform(10, 40)
    while pos < s[-1] - 10:
        g_s.append((pos, rng.uniform(2.5, 4.5), rng.uniform(1.6, 3.4), rng.uniform(0.25, 0.65)))
        pos += rng.uniform(35, 95)
    if survey is not None and survey.get("gully_s") is not None:
        g_s = [g for g in g_s if abs(g[0] - survey["gully_s"]) > 40 and not (w.get("photo_s") and w["photo_s"][0] - 10 < g[0] < w["photo_s"][1] + 10)]
        g_s.append((survey["gully_s"], 4.2, 2.6, 0.12))
    gullies = []
    for gs, half, depth, reach in g_s:
        gullies.append({"s": float(gs), "half": float(half), "depth": float(depth), "down": float(reach)})

    # (cliffs2) the beach in front of the face's foot: how far to the wet line (ground under 0.6 m), and so how far a
    # buttress's foot may stand forward of the line
    wet0 = np.full(n, SEARCH_SEA)
    for i in range(n):
        ahead = (T_GRID > o_base[i]) & (Hp[i] < 0.6)
        if ahead.any():
            wet0[i] = T_GRID[np.argmax(ahead)] - o_base[i]
        else:
            wet0[i] = SEARCH_SEA - o_base[i]
    fwd_foot = np.clip(ndimage.minimum_filter1d(wet0, 9, mode="nearest") - FWD_DRY, 0.0, R5_FWD)
    if (q > 0.5).any():
        log(f"  wall {w['name']}: beach to the wet line beyond his frame p10/p50 {np.percentile(wet0[q > 0.5], 10):.1f}/"
            f"{np.percentile(wet0[q > 0.5], 50):.1f} m; a buttress's foot held back at {np.mean(fwd_foot[q > 0.5] < R5_FWD) * 100:.0f}%"
            f" of stations, to the line at {np.mean(fwd_foot[q > 0.5] < 0.05) * 100:.0f}%")
    O = np.zeros((n, len(rows)))
    slot_on = [np.zeros(len(rows)) for _ in slots]
    cleft_dep = [np.zeros(len(rows)) for _ in clefts]
    kind = np.zeros((n, len(rows)), np.int8)  # 0 face, 1 cap, 2 bank, 3 talus
    y_lo = np.zeros(n)
    y_hi = np.zeros(n)
    talus_top = np.full(n, -99.0)
    o_foot = np.zeros(n)
    for i in range(n):
        R = rows
        ground_front = y_foot[i]
        rel = R - ground_front
        # (round five, foot) the beach the foot stands on (ground_front, but under the carve's bench the beach under the
        # floor). Over the floor the face is as it was (designed from ground_front); under it the face goes on down at its
        # lean to the beach (below), with the wave notch at the beach as well as the one at the floor, and the aprons
        gb = y_beach[i]
        rel_b = R - gb
        o = o_base[i] - lean[i] * (np.maximum(R, gb) - ground_front) + swell[i] * smoothstep(-2, 12, rel) * (1 - photo[i])
        # the promontory's undercut foot (his frame, stations 0 to 25 m) and a shallow notch elsewhere
        notch = 0.35 + 0.25 * vnoise(s[i], 17, 6)
        if survey is not None and survey.get("prom_s") is not None:
            notch += 0.9 * (1 - smoothstep(10, 22, abs(s[i] - survey["prom_s"])))
        notch_at = lambda v: (1 - smoothstep(0.4, 2.6, v)) * smoothstep(-1.0, 0.2, v)
        notch_b = notch * np.maximum(0.0, notch_at(rel_b) - notch_at(rel))    # (the beach's own, under the bench's floor)
        o -= notch * notch_at(rel) + notch_b
        # the grey lower third set back under the overhang of the pale bed (the gold-to-grey change)
        yg = U["y_grey"][i]
        # (the overhang comes and goes: from none to a metre along the wall)
        recess = max(0.0, 0.45 + 0.45 * vnoise(s[i], 29, 7) + 0.35 * vnoise(s[i], 9, 17))
        lower = 1 - smoothstep(yg - 0.35, yg + 0.05, R)
        o -= recess * lower * smoothstep(-0.5, 3.0, rel)
        # the pale bed stands proud a little
        yp = U["y_pale"][i]
        o += max(0.0, 0.12 + 0.18 * vnoise(s[i], 15, 18)) * smoothstep(yg - 0.05, yg + 0.25, R) * (1 - smoothstep(yp - 0.4, yp + 0.1, R))
        # the base of the gold face: a notch a few decimetres deep (his dark line over the pale bed)
        o -= max(0.0, 0.3 + 0.2 * vnoise(s[i], 12, 19)) * smoothstep(yp - 0.7, yp - 0.35, R) * (1 - smoothstep(yp - 0.1, yp + 0.25, R))
        # flutes and ribs down the face: ridged noise along the wall, a few metres to twenty across, strongest
        # mid-face and fading at the foot and under the brink (modelled; the bare-earth survey is too coarse for them)
        yb_reg = bed_coord(R, U, i)
        mid_face = smoothstep(1.0, 6.0, rel) * (1 - smoothstep(y_brink[i] - 6, y_brink[i] - 0.5, R))
        n1 = vnoise(s[i] + 0.35 * vnoise(yb_reg, 11, 21) * 4, 8.5, 22)
        n2 = vnoise(s[i] + 0.5 * vnoise(yb_reg, 17, 23) * 6, 23, 24)
        ribs = 0.45 * (1 - 2 * np.abs(n1)) + 0.5 * n2
        o += ribs * mid_face * (0.6 + 0.4 * smoothstep(-0.3, 0.6, vnoise2(s[i], yb_reg, 31, 25)))
        # hard beds standing out a little over tens of metres, coming and going (modelled)
        for (b0, b1, amp, seed) in HARD_BEDS:
            on = smoothstep(b0 - 0.15, b0 + 0.1, yb_reg) * (1 - smoothstep(b1 - 0.1, b1 + 0.15, yb_reg))
            along = smoothstep(-0.1, 0.5, vnoise(s[i], 21 + 30 * ((seed * 0.37) % 1), seed))
            o += amp * on * along * smoothstep(0.5, 3.0, rel) * (1 - 0.45 * q[i])
        # the alcove over the slump: back under the overhang, its roof at the change. The bake's wall stands where
        # the bare-earth survey interpolated it between the clifftop and the slump, in front of the alcove's back, so
        # the face over the alcove is brought forward (the overhang his cover shows) to make room for it under the
        # roof; its brink stays on his traced line (cast again onto this face)
        # (round three) its roof is an arch, not a level ledge: his cover has the crown over the slump's middle about
        # 6 m under the change (u 2650, v 1330: 15.5 m on this face) and the sides coming down onto the talus (u 2200
        # and 2900: s 133 and 96), the lip ragged; the face between the change and the arch stands out with it
        # (?wallshape=1) the alcove is the measured one: no arch (its station was October's, s 111)
        if slump[i] > 0.01 and shp is None:
            a = survey.get("arch") if survey is not None else None
            roof = 9.0
            if a is not None:
                hw = a["half_left"] if s[i] > a["s"] else a["half_right"]
                roof = a["foot"] + (a["crown"] - a["foot"]) * math.sqrt(max(0.0, 1 - ((s[i] - a["s"]) / hw) ** 2))
            roof += 0.7 * vnoise(s[i], 3.7, 33) + 0.35 * vnoise(s[i], 1.3, 34)
            o += 3.0 * slump[i] * smoothstep(roof - 0.8, roof + 0.2, R)
            floor_ = 8.5
            depth = 3.5 * slump[i]
            shape = smoothstep(floor_, floor_ + 3.5, R) * (1 - smoothstep(roof - 1.0, roof + 0.05, R))
            o -= depth * shape
        # gullies: a V cut back from the brink, fading downward
        for g in gullies:
            d = abs(s[i] - g["s"])
            if d < g["half"] * 1.6:
                v = (1 - smoothstep(0, g["half"], d)) * g["depth"]
                down = smoothstep(y_brink[i] - (y_brink[i] - ground_front) * g["down"], y_brink[i] - 1, R)
                o -= v * down
        # the seep's recess in his frame
        if survey is not None and survey.get("seep") is not None:
            sp = survey["seep"]
            d = abs(s[i] - sp["s"])
            if d < sp["half"]:
                o -= 1.2 * (1 - smoothstep(0, sp["half"], d)) * smoothstep(sp["y0"], sp["y0"] + 2, R) * (1 - smoothstep(sp["y1"] - 3, sp["y1"], R))
        # ---- (round three) the promontory on his traced left edge: the bake lowered the mainland behind it
        # (pipeline/island_australia.py, CLIFF_EDGE_PX, in heights.json); every row his camera sees left of the edge
        # goes back along the normal until it sits on it
        if survey is not None and survey.get("edge_px") is not None and abs(s[i] - survey["prom_s"]) < 45:
            ev, eu = survey["edge_px"]
            nrm = np.array([w["nx"][i], 0.0, w["nz"][i]])
            for _ in range(3):
                P0 = np.stack([np.full(len(R), X[i]), R, np.full(len(R), Z[i])], 1) + o[:, None] * nrm
                u0, v0 = cam_project(cam, P0)
                u1, _ = cam_project(cam, P0 - 0.25 * nrm)
                du = (u1 - u0) / 0.25
                rng = np.hypot(P0[:, 0] - EYE[0], P0[:, 2] - EYE[2])
                known = (v0 >= ev[0]) & (v0 <= ev[-1]) & (du > 2) & (rng < 340)
                need = np.where(known, np.interp(v0, ev, eu) - u0, 0.0)
                o = o - 0.85 * np.where(need > 0, need / np.maximum(du, 1e-3), 0.0)
        # (round five, foot) at and under the bench's floor the face stands out no further than the face just over the
        # floor (as his traced edge left it: it pulls the rows it saw back, most at their foot), less the beach's notch:
        # its base there was found on the bench's front, or is his photographed foot's held on from where the foot line
        # ends, and his edge did not see it. Carried down (the face's
        # own slope over the floor carried on, at least the lean, at most 0.3 m a metre); then the rows at the floor
        # lose what stands out of them in a band under 1.25 m tall (what the bench's top and the carve's stubs left
        # there: no ledge over the beach)
        if benched[i]:
            fl = cut.floor_m
            o_c = float(np.interp(fl + 0.25, R, o)), float(np.interp(fl + 0.5, R, o))
            slope = float(np.clip(o_c[1] - np.interp(fl + 1.5, R, o), lean[i], 0.3))
            o_ref = min(o_c) + slope * np.maximum(fl + 0.25 - R, 0) - notch_b
            o = np.where(R <= fl, np.minimum(o, o_ref), o)
            k = np.nonzero((R >= fl - 2.0) & (R <= fl + 2.5))[0]
            op = ndimage.grey_opening(o[k], size=5, mode="nearest")
            paste = (R[k] > fl - 1.0) & (R[k] <= fl + 0.75)
            o[k] = np.where(paste, op, o[k])
        # ---- (round four, cliffs) the relief at the scale that reads from 50 to 300 m (none in his frame)
        f_row = np.zeros(len(R))
        if q[i] > 0.005:
            yb_i, yg_i = y_brink[i], U["y_grey"][i]
            # (faces3) each row's plan, bay, flutes and lips from its tier: at each tier's bed the one over takes over
            # (an overhang: its soffit cut up under the bed; a bench: a ledge just over it)
            vals = []
            for k_t, tr in enumerate(tiers):
                dl = TIER_WANDER * (vnoise2(s[i], yb_reg, 19, 90 + k_t) + 0.33 * vnoise2(s[i], yb_reg, 5, 95 + k_t))
                vals.append({k: np.interp(s[i] + dl, s, tr[k]) for k in tier0})
            tv = dict(vals[0])
            for k_t in range(1, len(tiers)):
                tb = tiers[k_t]["bed"] + TIER_BED_WANDER * vnoise(s[i], 17, 100 + k_t)
                d_p = vals[k_t]["plan"] - vals[k_t - 1]["plan"]
                h_t = np.where(d_p > 0, smoothstep(tb - TIER_UNDER, tb + 0.05, yb_reg) ** 2, smoothstep(tb - TIER_W, tb + TIER_W, yb_reg))
                for k in tier0:
                    tv[k] = tv[k] + h_t * (vals[k_t][k] - vals[k_t - 1][k])
            plan_r = tv["plan"]
            # (cliffs2) built forward: the facet's stand (a little uneven up the face), at the foot no more than the
            # beach in front allows (FWD_DRY to the wet line), reached over the notch's height
            f_full = plan_r * (0.85 + 0.15 * vnoise2(s[i], R, 19, 62))
            k_foot = np.minimum(1.0, fwd_foot[i] / np.maximum(f_full, 1e-3))
            f_row = f_full * (k_foot + (1 - k_foot) * smoothstep(0.5, 4.5, rel))
            # the pale bed over the grey lower third: a lip standing out over it, coming and going (his gold light
            # under it is the beach's, on its underside)
            yp_i = U["y_pale"][i]
            pale_on = smoothstep(yg_i - 0.05, yg_i + 0.2, R) * (1 - smoothstep(yp_i - 0.45, yp_i - 0.1, R))
            f_row = f_row + PALE_LIP * smoothstep(-0.3, 0.3, vnoise(s[i], 41, 69) + 0.2) * pale_on * (0.7 + 0.3 * vnoise(s[i], 7, 70))
            # the two hard beds: lips HARD_TH thick standing HARD_LIP out (their tops a ledge, their undersides over
            # the soft beds cut back below them, as before)
            for (lb, lh, ld, lseed) in LEDGES:
                along = smoothstep(-0.15, 0.35, vnoise(s[i], 55, lseed))
                if along < 0.01:
                    continue
                lb = lb + (0 if "taper" in FACE_OFF else R5_LIP_WANDER[0] * vnoise(s[i], R5_LIP_WANDER[1], lseed + 5))
                hard = smoothstep(lb - 0.04, lb + 0.12, yb_reg) * (1 - smoothstep(lb + HARD_TH - 0.25, lb + HARD_TH, yb_reg))
                f_row = f_row + R5_LIP * (0.7 + 0.3 * vnoise(s[i], 9, lseed + 2)) * along * tv["lip"] * hard * (R < yb_i - 0.8)
            o = o + q[i] * f_row
            r = np.zeros(len(R))
            for k_c, ((cs_, ch, cd, cdown, cdip), c_end) in enumerate(zip(clefts, cleft_end)):
                d = abs(s[i] - cs_)
                if d < 1.8 * ch:
                    y_end = yb_i - (yb_i - ground_front) * cdown
                    bottom = smoothstep(y_end, y_end + 4, R) if c_end is None else smoothstep(c_end - 0.1, c_end + 0.6, yb_reg)
                    # (faces7) the cleft for the material, as the slots: its depth where it runs, at its nearest station
                    if d <= 0.5:
                        cleft_dep[k_c] = (cd + 0.7 * plan_r) * bottom * q[i] * (1 - fade[i]) * (R <= y_cap[i] + 0.5)
                    r -= R5_CLEFT_FIELD * (cd + 0.7 * plan_r) * (1 - smoothstep(0.35 * ch, 1.5 * ch, d)) * bottom
            # the wave notch: rounded alcoves between pillars (none where the slump's talus stands)
            h_a = alc_h[ka[i]]
            r -= alc_d[ka[i]] * alc_s[i] * np.sqrt(np.clip(1 - (np.maximum(rel, 0) / h_a) ** 2, 0, 1)) * (1 - slump[i])
            # the grey lower third under the pale bed cut back further, coming and going
            r -= max(0.0, 0.5 + 0.9 * vnoise(s[i], 37, 63)) * (1 - smoothstep(yg_i - 0.3, yg_i + 0.02, R)) * smoothstep(-0.5, 3.0, rel)
            # two hard beds standing out over their soft beds, which are cut back under a sharp roof
            for (lb, lh, ld, lseed) in LEDGES:
                along = smoothstep(-0.15, 0.35, vnoise(s[i], 55, lseed))
                if along < 0.01:
                    continue
                lb = lb + (0 if "taper" in FACE_OFF else R5_LIP_WANDER[0] * vnoise(s[i], R5_LIP_WANDER[1], lseed + 5))
                roof = 1 - smoothstep(lb - 0.3, lb - 0.04, yb_reg)
                foot = smoothstep(lb - lh, lb - 0.45 * lh, yb_reg)
                r -= ld * R5_LIP / HARD_LIP * (0.75 + 0.25 * vnoise(s[i], 13, lseed + 1)) * along * tv["lip"] * roof * foot * (R < yb_i - 0.8)
            # (round five, faces) the bay, the slots and the flutes
            face_up = smoothstep(-0.5, 2.5, rel) * (1 - smoothstep(yb_i - 1.0, yb_i + 0.3, R))
            # (faces4) a bay's depth in patches a few metres across (not a recessed panel between two joints and two
            # tier beds, whose shade was the grid's dark rectangles)
            r -= tv["bay"] * face_up * (1.0 if "taper" in FACE_OFF else 0.55 + 0.45 * vnoise2(s[i], R, 4.5, 4043))
            for k_s, ((cs_, ch, cd, cdown), c_end, (cy, chv)) in enumerate(zip(slots, slot_end, slot_line)):
                d = np.abs(s[i] - cy)
                if d.min() < 1.6 * ch * (1 + R5_SLOT_NECK):
                    y_end = yb_i - (yb_i - ground_front) * cdown
                    bottom = smoothstep(y_end, y_end + 3, R) if c_end is None else smoothstep(c_end - 0.1, c_end + 0.6, yb_reg)
                    run = bottom * (1 - smoothstep(yb_i + 0.2, yb_i + 1.5, R) * 0.5)
                    # (faces7) where the slot's centre is nearest this station, how far it runs there (for the material)
                    here = d <= 0.5
                    slot_on[k_s][here] = (run * q[i] * (1 - fade[i]) * (R <= y_cap[i] + 0.5))[here]
                    r -= R5_SLOT_FIELD * cd * (1 - smoothstep(0.45 * chv, 1.25 * chv, d)) * run
            for (fs_, fh, fd, fdown, asym) in flutes:
                # (faces2) the side toward lower s is asym of the half-width, the other 2 - asym
                d = s[i] - fs_
                hw = fh * (asym if d < 0 else 2.0 - asym)
                if abs(d) < hw:
                    y_end = yb_i - (yb_i - ground_front) * fdown
                    prof = math.cos(0.5 * math.pi * abs(d) / hw) ** 2
                    r -= fd * prof * smoothstep(y_end, y_end + 6, R) * (1 - smoothstep(yb_i - 0.6, yb_i + 0.2, R)) * (0.4 + 0.6 * (plan_r / R5_FWD)) * tv["flute"]
            r *= q[i]
            # cut back softly: never past VISIBLE_MARGIN (and 0.1) in front of the bake's wall
            room = np.maximum(o - (o_hf[i] + VISIBLE_MARGIN + 0.1), 0.05)
            o = o - room * (1 - np.exp(np.minimum(r, 0) / room))
        # ---- (?wallshape=1) the measured wall: every row taken onto today's sheet plus the measured delta o, by the
        # term's weight (the cap and the bank are laid from it below, the clamps after hold it in front of the bake's wall)
        w_shape = 0.0
        if shp is not None and shp["W"][i] > 0:
            w_shape = float(shp["W"][i])
            # (round three) not onto today's talus: T is today's finished sheet, its talus rows included, and the talus
            # below is laid again from the face's foot (an apron from the row at the beach). Taken onto today's apron,
            # the face's foot was today's talus foot and the new apron ran 1.3 to 3.6 m further over the sand (s 326 to
            # 344, o_foot 7.5 to 10 m became 10.8 to 13.5): the dark slab at the near end's foot from the rim. The face
            # rows under it keep the design's own; the measured foot still moves a slump's talus (Dfoot, below)
            w_row = w_shape * (shp["kind0"][i] != 3)
            o = o + w_row * (shp["T"][i] - o)
            # (round two) his bedding, outside the term's smoothing
            if shp.get("bed") is not None:
                o = o + w_row * shp["bed"][i]
        # ---- never more than a few metres in front of the bake's wall (where the bake's ground is a slope, not a
        # wall, the face follows it): GAP_M, more in his frame where the photographed foot stands further out
        gap = GAP_M + GAP_PHOTO_M * photo[i] + q[i] * f_row
        o = np.minimum(o, o_hf[i] + gap + 1e3 * w_shape)
        # ---- the cap and the bank
        yb, yc = y_brink[i], y_cap[i]
        o_brink = np.interp(yb, R, o)
        cap = (R > yb)
        # (round four) beyond his frame the cap is a lip over the face, 0.1 to 0.6 m out, ragged in plan
        lip = q_b[i] * max(0.1, 0.35 + 0.25 * vnoise(s[i], 4.3, 64))
        o_capface = o_brink + lip * (1 - 0.6 * smoothstep(yb + 0.3, yc, R)) - (0.2 + 0.25 * smoothstep(yb, yc, R)) * (1 - q_b[i])
        # (the bank itself is laid after the clamps below, from the cap's top as it ends up)
        o = np.where(cap & (R <= yc), o_capface, o)
        kind[i] = np.where(R > yc, 2, np.where(R > yb, 1, 0))
        # ---- the talus: the slump's cone from its photographed foot, short aprons elsewhere
        apron_h = max(0.0, 2.2 * vnoise(s[i], 31, 9) + 0.6) * (1 - slump[i])
        tal_foot = None
        tal_h = 0.0
        if slump[i] > 0.01 and np.isfinite(o_pfoot[i]):
            tal_foot = o_pfoot[i] * slump[i] + (o_base[i] + 2.0) * (1 - slump[i])
            # (?wallshape=1) the measured foot, except under his thicket (SHAPE_ALCOVE)
            if shp is not None:
                tal_foot += shp["Wt"][i] * shp["Dfoot"][i]
            tal_h = 9.0 * slump[i]
        elif apron_h > 0.3:
            tal_foot = np.interp(gb, R, o) + apron_h * 1.6
            # (cliffs2) never onto the wet band in front of a buttress
            tal_foot -= q[i] * max(0.0, tal_foot - (o_base[i] + max(wet0[i] - 1.5, 0.5)))
            tal_h = apron_h
        if tal_foot is not None:
            ang = math.radians(32 + 4 * vnoise(s[i], 7, 10))
            o_tal = tal_foot - np.maximum(rel_b, 0) / math.tan(ang)
            # rounded where it meets the face
            top = gb + tal_h
            o_tal = np.where(R < top, o_tal, -1e9)
            on = (o_tal > o) & (R < yb)
            if on.any():
                talus_top[i] = R[on].max()
            kind[i] = np.where(on, 3, kind[i])
            o = np.where(on, o_tal, o)
        # ---- never behind the bake's wall where it shows (the face, the cap, the talus); relax onto the wall at the
        # cut planes
        bank_rows = kind[i] == 2
        o = np.where(bank_rows, o, np.maximum(o, o_hf[i] + VISIBLE_MARGIN))
        top_hf = np.nonzero(o_hf[i] <= SEARCH_LAND + 0.5)[0]
        k_top_hf = top_hf[0] if len(top_hf) else len(R)
        # ---- the bank (round four: the hollow hill). It rises from the cap's top to the clifftop's crest and goes
        # into the ground there: the crest is where the bake's ground, going inland from the brink, turns gentler
        # than BANK_CREST_DEG for BANK_CREST_RUN metres (the ground's own limestone is drawn on ground steeper than
        # about 44 degrees: def.ts). Under the crest it keeps BANK_MARGIN in front of the bake's wall wherever the
        # straight slope would cut into it (so none of the bake's wall shows through or over it); its top row is
        # BANK_INSET inland of the crest and at least BANK_SINK under the ground there (so it never stands proud of
        # the clifftop: a hollow shell from behind, with the plants on it in the air).
        # Where the bake's crest is no higher than the cap's top (his frame, where the face stands metres in front of
        # the bake's wall), the bank runs on inland, nearly level, to where the ground is 0.75 m over the cap's top.
        o0 = float(np.interp(yc, R, o))
        crest = bank_crest(Hp[i], float(np.interp(yb, R, o_hf[i])))
        o_up = float(np.interp(yc + 0.75, R, o_hf[i]))
        if o_up <= SEARCH_LAND + 0.5:
            o_up = None
        ends = [v for v in (crest, o_up) if v is not None]
        y_hi_k = None
        if ends:
            t_c = min(ends)
            # (the highest ground between the crest and BANK_INSET inland of it: the ground may dip behind a crest)
            cand = t_c - np.linspace(0.1, BANK_INSET, 5)
            hc = np.interp(cand, T_GRID, Hp[i])
            o_top = float(cand[np.argmax(hc)])
            y_want = float(hc.max()) - BANK_SINK
            k_top = int(np.searchsorted(R, y_want, side="right")) - 1
            if R[k_top] > yc + 0.2 and o_top < o0 - 0.3:
                y_e = R[k_top]
                o_line = o0 + (o_top - o0) * (R - yc) / (y_e - yc)
                margin = BANK_MARGIN * (1 - smoothstep(y_e - 1.5, y_e - 0.1, R))
                o_b = np.maximum(o_line, o_hf[i] + margin)
                o = np.where(bank_rows & (R < y_e), o_b, o)
                o[k_top:] = o_top
                y_hi_k = k_top
            else:
                bank_flat.append(int(i))
        if y_hi_k is None:
            # no crest found, or the crest no higher than the cap's top: a short bank at 35 degrees from the cap's top
            # until it is in the ground
            bank_none.append(int(i))
            o = np.where(bank_rows, o0 - (R - yc) / math.tan(math.radians(35)), o)
        o = np.where(np.arange(len(R)) < k_top_hf, o * (1 - fade[i]) + (o_hf[i] + 0.06) * fade[i], o)
        if y_hi_k is not None:
            o[y_hi_k:] = o_top
        # ---- where the sheet meets the ground: the bottom (a little under the beach) and the top (a little inside)
        ground_at = np.interp(o, T_GRID, Hp[i])
        under = ground_at > R + 0.02
        above_rows = np.nonzero(~under & (R > gb - 3))[0]
        k_lo = above_rows[0] if len(above_rows) else 0
        y_lo[i] = max(R[k_lo] - 0.8, ROW_Y0)
        if y_hi_k is not None:
            k_hi = max(k_lo + 1, y_hi_k)
        else:
            # the first row over the cap's top whose point is in the ground, and never past the bake's own top
            k_hi = min(len(R) - 1, max(k_lo + 1, k_top_hf - 1))
            for k in range(k_lo + 1, k_hi + 1):
                if R[k] > yc and under[k]:
                    k_hi = k
                    break
            o[k_hi] = min(o[k_hi], o[k_hi - 1] - 0.3)
        y_hi[i] = R[k_hi]
        o[k_hi:] = o[k_hi]
        o[:k_lo] = o[k_lo]
        O[i] = o
        o_foot[i] = np.interp(gb, R, o)

    # the light thrown back: how far the cliff's shadow reaches out from the foot, and where the dry beach ends
    sun_xz = np.array(cut.bearing(SUN_AZ)) * math.cos(math.radians(SUN_ALT))
    sun_y = math.sin(math.radians(SUN_ALT))
    shade_m = np.zeros(n)
    wet_m = np.zeros(n)
    for i in range(n):
        ox = X[i] + w["nx"][i] * o_foot[i]
        oz = Z[i] + w["nz"][i] * o_foot[i]
        lit_at = 80.0
        for d in np.arange(0.5, 80, 0.5):
            px, pz = ox + w["nx"][i] * d, oz + w["nz"][i] * d
            py = cut.sample(px, pz) + 0.05
            tt = np.arange(1.0, 140, 1.0)
            hy = cut.sample(px + sun_xz[0] * tt, pz + sun_xz[1] * tt)
            if np.all(py + sun_y * tt > hy):
                lit_at = d
                break
        shade_m[i] = lit_at
        wet = 150.0
        for d in np.arange(0.5, 150, 1.0):
            if cut.sample(ox + w["nx"][i] * d, oz + w["nz"][i] * d) < 0.6:
                wet = d
                break
        wet_m[i] = wet
    shade_m = ndimage.median_filter(shade_m, 5, mode="nearest")

    live = fade < 0.5
    log(f"  wall {w['name']}: the bank goes into the ground at the crest at {int(np.sum(live)) - len([i for i in bank_none if live[i]])} of "
        f"{int(np.sum(live))} stations off the cut planes; no crest at {len([i for i in bank_none if live[i] and i not in bank_flat])}, "
        f"the crest not over the cap's top at {len([i for i in bank_flat if live[i]])}"
        + (f" (s {', '.join(str(i) for i in bank_none if live[i])})" if any(live[i] for i in bank_none) else ""))
    st = np.stack([X, Z, w["nx"], w["nz"], y_lo, y_hi, y_beach, y_brink, y_cap, shade_m, wet_m, photo, talus_top, fade,
                   U["y_grey"], U["y_pale"], U["bed_a"], U["bed_b"], U["bed_c"], o_foot], 1).astype(np.float32)
    # (faces7) the slots for the material: every OCC_DY up (the occlusion's rows) over the rows each runs (and one either
    # side), its centre (s), half-width and depth (cm), sorted along the wall
    step = int(round(OCC_DY / ROW_DY))
    slot_out = []
    for (cs_, ch, cd, cdown), (cy, chv), on in zip(slots, slot_line, slot_on):
        dd = cd * on[::step]
        live = np.nonzero(dd > 0.01)[0]
        if not len(live):
            continue
        r0, r1 = max(0, live[0] - 1), min(len(dd) - 1, live[-1] + 1)
        cm = lambda v: [int(x) for x in np.round(np.asarray(v)[r0:r1 + 1] * 100)]
        slot_out.append({"s": round(float(cs_), 2), "r0": int(r0), "cy": cm(cy[::step]), "hw": cm(chv[::step]), "d": cm(dd)})
    # (faces7) and the clefts (straight down their joints, their own half-width), on the rows where no slot runs within
    # 2 m of one (a slot and a cleft at one joint: the slot's, until it leans away)
    for (cs_, ch, cd, cdown, cdip), dep in zip(clefts, cleft_dep):
        dd = dep[::step].copy()
        for v in slot_out:
            cy_v = np.full(len(dd), np.inf)
            cy_v[v["r0"]:v["r0"] + len(v["cy"])] = np.array(v["cy"]) * 0.01
            dd[np.abs(cy_v - cs_) < 2.0] = 0.0
        live = np.nonzero(dd > 0.01)[0]
        if not len(live):
            continue
        r0, r1 = max(0, live[0] - 1), min(len(dd) - 1, live[-1] + 1)
        k_ = r1 + 1 - r0
        slot_out.append({"s": round(float(cs_), 2), "r0": int(r0), "cy": [int(round(cs_ * 100))] * k_,
                         "hw": [int(round(ch * 100))] * k_, "d": [int(x) for x in np.round(dd[r0:r1 + 1] * 100)], "cleft": 1})
    slot_out.sort(key=lambda v: v["s"])
    w.update({"rows": rows, "O": O, "kind": kind, "o_hf": o_hf, "station": st, "gullies": gullies, "y_top": y_top,
              "Hp": Hp, "slots": slot_out})
    return w


def shape_field(w, log, merge=False):
    """(?wallshape=1) The measured wall on this wall's stations and rows, from today's sheet as just designed (w["O"],
    which the targets were measured against: face-lookout.bin at 9305b243e): T = O + D, D the measured delta o.
    D: the cells (flags left out: the thicket, the corner, the heath over the brink, the alcove's back) by an
    error-weighted normalised convolution, SHAPE_SIG metres along and up; where the cells are sparse (their density
    under about half a full grid's) the 10 m bins in their bands; above and below what is measured held. W: the term's
    weight along the wall (SHAPE_IN, SHAPE_OUT). Wt: the talus's (W less his thicket's stations). Dfoot: D at the foot.
    merge (round two, --heights): his cells and the outside pictures' (SHAPE_OUTSIDE) over s 296 to 470."""
    t = json.load(open(SHAPE_TARGETS))
    rows, O = w["rows"], w["O"]
    n = len(O)
    s = w["s"]
    i0, i1 = (280 if merge else 320), min(n, 500)
    S = s[i0:i1]
    cells = [c for c in t["cells"] if not c.get("flags")]
    cw = 1.0 / np.maximum(np.array([c["error_m"] for c in cells]), 0.3) ** 2
    n_his = len(cells)
    if merge:
        o = json.load(open(SHAPE_OUTSIDE))
        assert o["grid"] == "2 m x 1 m cells: s [even, even+2], y [whole, whole+1], s 296-500, y -2 to 66", "the outside grid is not his"
        his_keys = {(c["s"][0], c["y"][0]) for c in cells}
        b0, b1 = SHAPE_OUTSIDE_BLIND
        add = [c for c in o["cells"] if (c["s"][0], c["y"][0]) not in his_keys and not (c["s"][1] > b0 and c["s"][0] < b1)]
        one = np.array([bool(c.get("flags")) for c in add])
        ow = 1.0 / np.maximum(np.array([c["error_m"] for c in add]), 0.3) ** 2 * np.where(one, SHAPE_OUTSIDE_ONE, 1.0)
        n_blind = sum(1 for c in o["cells"] if c["s"][1] > b0 and c["s"][0] < b1 and (c["s"][0], c["y"][0]) not in his_keys)
        log(f"  wall {w['name']}: {n_his} of his cells, {len(add)} outside cells where his are missing or flagged "
            f"({int((~one).sum())} kept by two methods, {int(one.sum())} by one at {SHAPE_OUTSIDE_ONE} of the weight; "
            f"{n_blind} left out in the alcove's back, s {b0:.0f} to {b1:.0f})")
        cells = cells + add
        cw = np.concatenate([cw, ow])
    cs = np.array([0.5 * (c["s"][0] + c["s"][1]) for c in cells])
    cy = np.array([0.5 * (c["y"][0] + c["y"][1]) for c in cells])
    cd = np.array([c["delta_o_m"] for c in cells])
    # a lone cell more than SHAPE_LONE off its neighbours (a 4 m x 3 m field without it) is left out: the measured
    # relief's p90 is 0.8 m, so a 2 m bulge from three or four cells is the sweep's noise, not the rock
    # (round three, merge) an outside cell is held against its neighbours' weighted median, not their mean: at the near
    # end (s 296 to 304, y 35 to 37) five sweep cells at -17 to -24 m among -4.5 to -6 m pulled the mean 2 to 5 m off,
    # and 19 good cells around them were left out with them, so the sheet stayed on today's at mid-height there. His
    # cells keep the mean (his stretch's fit is measured on it)
    out_k = np.zeros(len(cells), bool)
    if merge:
        out_k[n_his:] = True
    keep = np.ones(len(cells), bool)
    for k in range(len(cells)):
        g = np.exp(-0.5 * ((cs - cs[k]) / 4.0) ** 2 - 0.5 * ((cy - cy[k]) / 3.0) ** 2) * cw
        g[k] = 0.0
        if g.sum() <= 1e-6:
            continue
        if out_k[k]:
            m = g > 1e-3 * g.max()
            order = np.argsort(cd[m])
            cum = np.cumsum(g[m][order])
            ref = cd[m][order][np.searchsorted(cum, 0.5 * cum[-1])]
        else:
            ref = (g * cd).sum() / g.sum()
        if abs(cd[k] - ref) > SHAPE_LONE:
            keep[k] = False
    log(f"  wall {w['name']}: {int((~keep).sum())} lone cells left out (more than {SHAPE_LONE} m off their neighbours)")
    cs, cy, cd, cw = cs[keep], cy[keep], cd[keep], cw[keep]
    cells = [c for c, k in zip(cells, keep) if k]
    num = np.zeros((len(S), len(rows)))
    den = np.zeros_like(num)
    cnt = np.zeros_like(num)
    for k in range(len(cells)):
        K = np.exp(-0.5 * ((S - cs[k]) / SHAPE_SIG[0]) ** 2)[:, None] * np.exp(-0.5 * ((rows - cy[k]) / SHAPE_SIG[1]) ** 2)[None]
        num += cw[k] * cd[k] * K
        den += cw[k] * K
        cnt += K
    full = 2 * math.pi * SHAPE_SIG[0] * SHAPE_SIG[1] / 2.0     # a full 2 m x 1 m grid's kernel sum
    Dc = num / np.maximum(den, 1e-9)
    alpha = smoothstep(0.2, 0.5, cnt / full)
    # the bins: (10 m of s, band) at the band's middle height; unconstrained ones filled from their neighbours
    bins = t["bins"]
    bs = np.array([0.5 * (b["s"][0] + b["s"][1]) for b in bins])
    names = ["foot-10", "10-20", "20-30", "30-40", "40-brink"]
    B = np.full((len(bins), len(names)), np.nan)
    BY = np.zeros_like(B)
    for a, b in enumerate(bins):
        for k, nm in enumerate(names):
            e = b["bands"][nm]
            BY[a, k] = {"foot-10": 0.5 * (b["sheet_foot_y"] + 10), "40-brink": 0.5 * (40 + b["sheet_brink_y"])}.get(nm, 10 * k + 5)
            if not e.get("unconstrained") and e.get("delta_o_m") is not None:
                B[a, k] = e["delta_o_m"]
    top_measured = np.isfinite(B[:, -1])   # (round three) the bins whose 40-brink band his cells measured
    for a in range(len(bins)):          # along y within a bin: the nearest band measured
        ok = np.isfinite(B[a])
        if ok.any() and not ok.all():
            B[a, ~ok] = np.interp(np.nonzero(~ok)[0], np.nonzero(ok)[0], B[a, ok])
    for k in range(len(names)):         # along s: the nearest bin measured
        ok = np.isfinite(B[:, k])
        B[~ok, k] = np.interp(bs[~ok], bs[ok], B[ok, k])
    Db = np.zeros_like(Dc)
    for k in range(len(S)):
        col = np.array([np.interp(rows, BY[a], B[a]) for a in range(len(bins))])
        Db[k] = np.array([np.interp(S[k], bs, col[:, r]) for r in range(len(rows))])
    if merge:
        # past his bins (s 340 to 470) the sparse cells fall back on their own wide field, not a bin held from the end
        numw = np.zeros_like(num)
        denw = np.zeros_like(num)
        cntw = np.zeros_like(num)
        for k in range(len(cells)):
            K = np.exp(-0.5 * ((S - cs[k]) / SHAPE_WIDE_SIG[0]) ** 2)[:, None] * np.exp(-0.5 * ((rows - cy[k]) / SHAPE_WIDE_SIG[1]) ** 2)[None]
            numw += cw[k] * cd[k] * K
            denw += cw[k] * K
            cntw += K
        fullw = 2 * math.pi * SHAPE_WIDE_SIG[0] * SHAPE_WIDE_SIG[1] / 2.0
        supw = smoothstep(0.1, 0.3, cntw / fullw)
        Dw = supw * numw / np.maximum(denw, 1e-9)
        wb = (smoothstep(bs[0] - 5.0, bs[0] + 5.0, S) * (1 - smoothstep(bs[-1] - 5.0, bs[-1] + 5.0, S)))[:, None]
        Db = wb * Db + (1 - wb) * Dw
    if merge:
        # (round three) past his bins, a gap of up to SHAPE_GAP_M between two rows the cells hold (their share over a
        # half) at one station takes the line between those two rows, not the wide field faded toward 0. At s 298 to
        # 302 the outside cells hold y 32 and y 38 to 42 at -4.5 to -6 m, and the fade put y 34 to 36 at -2.2 m: a
        # 2 m bump seaward in the middle of the face that no cell measured
        gapped = 0
        for k in range(len(S)):
            if wb[k, 0] >= 1.0:
                continue
            held = np.nonzero(alpha[k] > 0.5)[0]
            for r0, r1 in zip(held[:-1], held[1:]):
                if r1 - r0 < 2 or rows[r1] - rows[r0] > SHAPE_GAP_M:
                    continue
                Dk = alpha[k] * Dc[k] + (1 - alpha[k]) * Db[k]
                f = (rows[r0 + 1:r1] - rows[r0]) / (rows[r1] - rows[r0])
                Db[k, r0 + 1:r1] = wb[k, 0] * Db[k, r0 + 1:r1] + (1 - wb[k, 0]) * ((1 - f) * Dk[r0] + f * Dk[r1])
                gapped += 1
        log(f"  wall {w['name']}: {gapped} gaps between the cells' rows bridged at stations past his bins")
    D = alpha * Dc + (1 - alpha) * Db
    if merge:
        # (round three) over the highest row the cells reach (their share over a half), D is held at that row's value
        # up the rest of the face, unless his bins measured the 40-brink band there. Without it, where the cells end
        # under the brink (the near end, under the heath over it) D fell back toward 0 and the sheet's top 3 to 6 m
        # came back to today's sheet, 2 to 4 m seaward of the rows under it: a lip over the lowered brow (s 298 to
        # 358, seen from the foot), where the heights carry the wall on back over the same top
        held_top = 0
        for k in range(len(S)):
            a = int(np.argmin(np.abs(bs - S[k])))
            if abs(bs[a] - S[k]) <= 5.0 and top_measured[a]:
                continue
            # (the highest row the cells hold alone, their share 0.9; over a half where none does; past his bins, where
            # no row is held so, the highest the wide field stands on its cells by half or more: at s 306 to 314 and 334 it ran
            # 2 to 5 m back at mid-height and faded to today's sheet over the top 8 m, the same lip)
            rr = np.nonzero(alpha[k] >= 0.9)[0]
            if not len(rr):
                rr = np.nonzero(alpha[k] > 0.5)[0]
            if not len(rr) and wb[k, 0] < 1.0:
                rr = np.nonzero(supw[k] >= 0.5)[0]
            if not len(rr) or rr.max() >= len(rows) - 1:
                continue
            r = rr.max()
            D[k, r + 1:] = D[k, r]
            held_top += 1
        log(f"  wall {w['name']}: D held over the cells' top at {held_top} stations (no bin measured the 40-brink band there)")
    Wf = np.zeros(n)
    e_in, e_out = (SHAPE_IN2, SHAPE_OUT2) if merge else (SHAPE_IN, SHAPE_OUT)
    Wf[i0:i1] = smoothstep(*e_in, S) * (1 - smoothstep(*e_out, S))
    a0, a1, a2, a3 = SHAPE_ALCOVE
    Wt = Wf * (1 - smoothstep(a0, a1, s) * (1 - smoothstep(a2, a3, s)))
    T = O.copy()
    T[i0:i1] = O[i0:i1] + D
    # the bank's steepest (SHAPE_BANK_DEG): the cap no further back than the line from the bank's top (today's: it stays)
    st = w["station"]
    held = 0
    for i in (range(i0, i1) if SHAPE_BANK_DEG else ()):
        y_hi, y_cap = float(st[i, 5]), float(st[i, 8])
        o_top = float(np.interp(y_hi, rows, O[i]))
        if y_hi <= y_cap + 1.0:
            continue
        lim = o_top + (y_hi - y_cap) / math.tan(math.radians(SHAPE_BANK_DEG))
        # (the cap's lift eased in down the face's top SHAPE_BANK_RAMP metres, by the cap's own amount: no lip, no step)
        ramp = smoothstep(y_cap - SHAPE_BANK_RAMP, y_cap, rows)
        lift = max(lim - float(np.interp(y_cap, rows, T[i])), 0.0) * ramp
        held += int(lift.max() > 0.05 and Wf[i] > 0.5)
        # (never in front of today's: the outline only toward his)
        T[i] = np.minimum(T[i] + lift, np.maximum(T[i], O[i]))
        # (no lip over the face's top: going down from the cap no row behind the one over it)
        if lift.max() > 0.05:
            for k in range(int(np.searchsorted(rows, y_cap)) - 1, int(np.searchsorted(rows, y_cap - SHAPE_BANK_RAMP)) - 1, -1):
                T[i, k] = max(T[i, k], T[i, k + 1])
    if merge:
        T = edge_hold(w, T, O, rows, log)
    Dfull = np.zeros_like(O)
    Dfull[i0:i1] = D
    yg = w["station"][:, 6]
    Dfoot = np.array([np.interp(yg[i] + 0.5, rows, Dfull[i]) for i in range(n)])
    w["shape"] = {"T": T, "W": Wf, "Wt": Wt, "Dfoot": Dfoot, "D": Dfull, "O0": O.copy(), "kind0": w["kind"].copy(),
                  "station0": w["station"].copy(), "alpha": alpha, "i0": i0, "i1": i1, "ease": (e_in, e_out), "merge": merge}
    if SHAPE_BANK_DEG:
        log(f"  wall {w['name']}: the cap held for the bank's {SHAPE_BANK_DEG:.0f} degrees at {held} stations")
    log(f"  wall {w['name']}: measured wall from {len(cells)} cells ({os.path.basename(SHAPE_TARGETS)}); the bins where sparse "
        f"(cells' share under half at {100 * (alpha[(Wf[i0:i1] > 0.99)] < 0.5).mean():.0f}% of the stretch's samples); "
        f"D p10/p50/p90 over s 360 to 456: {np.percentile(D[360 - i0:456 - i0], 10):.1f}/{np.percentile(D[360 - i0:456 - i0], 50):.1f}/{np.percentile(D[360 - i0:456 - i0], 90):.1f} m")


def shape_report(w, log):
    """(?wallshape=1) What the sheet reached of the measured wall, and why not: the bake's wall in front of it."""
    sh = w["shape"]
    rows, O, O0, D = w["rows"], w["O"], sh["O0"], sh["D"]
    t = json.load(open(SHAPE_TARGETS))
    out = []
    for c in t["cells"]:
        if c.get("flags"):
            continue
        sc, yc = 0.5 * (c["s"][0] + c["s"][1]), 0.5 * (c["y"][0] + c["y"][1])
        i = int(np.floor(sc))
        f = sc - i
        at = lambda A: np.interp(yc, rows, A[i]) * (1 - f) + np.interp(yc, rows, A[i + 1]) * f
        out.append((sc, yc, c["delta_o_m"], at(O) - at(O0), at(w["o_hf"]) + VISIBLE_MARGIN - (at(O0) + c["delta_o_m"])))
    R = np.array(out)
    bands = [("foot-10", -3, 10), ("10-20", 10, 20), ("20-30", 20, 30), ("30-40", 30, 40), ("40-brink", 40, 60)]
    res = []
    for s0 in range(360, 460, 10):
        for nm, y0, y1 in bands:
            m = (R[:, 0] >= s0) & (R[:, 0] < s0 + 10) & (R[:, 1] >= y0) & (R[:, 1] < y1)
            if m.sum() < 3:
                continue
            res.append({"s": [s0, s0 + 10], "band": nm, "cells": int(m.sum()), "target_m": round(float(np.median(R[m, 2])), 2),
                        "reached_m": round(float(np.median(R[m, 3])), 2), "miss_m": round(float(np.median(R[m, 3] - R[m, 2])), 2),
                        "bake_wall_in_front_m": round(float(np.median(np.maximum(R[m, 4], 0))), 2)})
    w["shape_fit"] = res
    miss = np.array([r["miss_m"] for r in res])
    log(f"  wall {w['name']}: measured bins {len(res)}: |reached - measured| median {np.median(np.abs(miss)):.2f} m, under 1.5 m in "
        f"{int((np.abs(miss) < 1.5).sum())} of {len(res)}; the worst: " + ", ".join(f"s{r['s'][0]} {r['band']} {r['miss_m']:+.1f} (bake {r['bake_wall_in_front_m']:.1f})" for r in sorted(res, key=lambda r: -abs(r["miss_m"]))[:6]))


REF = {"y_grey": 21.5, "y_pale": 24.6, "bed_c": 32.2, "bed_b": 34.6, "bed_a": 37.6}


def bed_coord(R, U, i):
    """The regional bed height of local heights R at station i (face.ts bedY, the same map)."""
    ks = [U["y_grey"][i], max(U["y_pale"][i], U["y_grey"][i] + 0.5)]
    ks.append(max(U["bed_c"][i], ks[-1] + 1))
    ks.append(max(U["bed_b"][i], ks[-1] + 0.5))
    ks.append(max(U["bed_a"][i], ks[-1] + 0.5))
    rs = [REF["y_grey"], REF["y_pale"], REF["bed_c"], REF["bed_b"], REF["bed_a"]]
    out = np.interp(R, ks, rs)
    out = np.where(R < ks[0], R - ks[0] + rs[0], out)
    out = np.where(R > ks[-1], R - ks[-1] + rs[-1], out)
    return out


def _hard_beds():
    rng = np.random.default_rng(714)
    beds = []
    y = 2.0
    k = 0
    while y < 75:
        y += rng.uniform(2.5, 6.5)
        t = rng.uniform(0.5, 1.8)
        if REF["y_grey"] - 0.5 < y < REF["y_pale"] + 0.5:
            continue
        beds.append((y, y + t, rng.uniform(0.15, 0.55), 40 + k))
        k += 1
    return beds


HARD_BEDS = _hard_beds()


def face_point(w, i, y):
    o = np.interp(y, w["rows"], w["O"][i])
    return np.array([w["x"][i] + w["nx"][i] * o, y, w["z"][i] + w["nz"][i] * o])


def ray_hit(w, eye, r, tmax=420.0, y_range=None):
    """Where a ray first meets the face (the sheet as designed): its (s, y), or None."""
    prev = None
    for t in np.arange(20.0, tmax, 0.25):
        p = eye + r * t
        s_, o_ = to_line(w, p[0], p[2])
        s_, o_ = float(s_[0]), float(o_[0])
        i = int(round(s_))
        if i < 0 or i >= len(w["x"]) or abs(o_) > 40:
            prev = None
            continue
        if not (w["station"][i, 4] <= p[1] <= w["station"][i, 5]):
            prev = None
            continue
        of = np.interp(p[1], w["rows"], w["O"][i])
        inside = o_ <= of
        if inside and prev is not None:
            # refine between the last outside point and this one
            a, b = t - 0.25, t
            for _ in range(20):
                m = 0.5 * (a + b)
                q = eye + r * m
                ss, oo = to_line(w, q[0], q[2])
                ii = int(round(float(ss[0])))
                if oo[0] <= np.interp(q[1], w["rows"], w["O"][ii]):
                    b = m
                else:
                    a = m
            q = eye + r * b
            ss, _ = to_line(w, q[0], q[2])
            return float(ss[0]), float(q[1]), q
        prev = (t, o_ - of)
    return None


def survey_inputs(cut, walls, log):
    """His frame's lines and features on this cut (the lookout cut only; the near cut does not reach his cliff)."""
    if cut.name != "lookout":
        return None
    C = json.load(open(os.path.join(ROCK, "cliff.json")))
    Bd = json.load(open(os.path.join(ROCK, "bands.json")))
    fx, fz = cut.ll20(*np.array([p["lat_lon"] for p in C["foot_line"]]).T)
    # the wall his frame is on: the one nearest the photographed foot
    best = None
    for w in walls:
        _, o = to_line(w, fx, fz)
        d = np.median(np.abs(o))
        if best is None or d < best[0]:
            best = (d, w)
    w = best[1]
    sv = {"foot_line": C["foot_line"], "stations_every_5m_from_promontory": C["stations_every_5m_from_promontory"],
          "wall": w["name"], "band_cols": {}, "brink_s": None}
    feats = {f["feature"]: f for f in C["features"]}

    def feat_s(name):
        f = feats[name]
        x, z = cut.ll20(*f["centre_lat_lon"])
        s_, _ = to_line(w, x, z)
        return float(s_[0]), f
    sv["gully_s"], _ = feat_s("gully notching the brink")
    sv["prom_s"], _ = feat_s("promontory foot overhang")
    s_seep, f = feat_s("dark seep stain and recess, upper-left of the face")
    sv["seep"] = {"s": s_seep, "half": f["along_face_extent_m"] / 2, "y0": f["bottom_m_ahd"], "y1": f["top_m_ahd"]}
    sv["features"] = []
    for f in C["features"]:
        x, z = cut.ll20(*f["centre_lat_lon"])
        s_, o_ = to_line(w, x, z)
        sv["features"].append({"name": f["feature"], "wall": w["name"], "s": round(float(s_[0]), 1), "half": round(f["along_face_extent_m"] / 2, 1),
                               "y0": f["bottom_m_ahd"], "y1": f["top_m_ahd"], "px_box": f["px_box"], "note": f["note"]})
    # (round three) the alcove's arch, read from his cover (design's alcove) and his promontory's traced left edge,
    # which the bake carved the mainland behind (heights.json's numbers)
    sv["arch"] = {"s": 111.0, "crown": 15.5, "foot": 9.0, "half_left": 22.0, "half_right": 15.0}
    edge = (cut.meta.get("numbers", {}).get("stack_fixes", {}).get("cliff", {}).get("promontory", {}) or {}).get("edge_px")
    sv["edge_px"] = (np.array([e[0] for e in edge], float), np.array([e[1] for e in edge], float)) if edge else None
    sv["cap_px"] = C["cap"]
    sv["traced"] = C["traced_px"]
    sv["band_px"] = Bd["cliff"]
    return sv


def pass_casts(cut, w, sv, cam, log):
    """Cast his traced lines onto the face as designed: the brink's height along the wall, the cap, the bands."""
    tr = sv["traced"]
    # the brink: every 8 px along the traced line
    pts = np.array(tr["brink_top_of_limestone_face"], float)
    us = np.arange(pts[0, 0], pts[-1, 0], 8.0)
    vs = np.interp(us, pts[:, 0], pts[:, 1])
    bs, by = [], []
    for u, v in zip(us, vs):
        h = ray_hit(w, EYE, cam_ray(cam, u, v))
        if h:
            bs.append(h[0])
            by.append(h[1])
    order = np.argsort(bs)
    sv["brink_s"] = np.array(bs)[order]
    sv["brink_y"] = ndimage.median_filter(np.array(by)[order], 3, mode="nearest")
    # the cap's top (the soil-slip edge) over the brink at the same columns: thickness
    cpts = np.array(tr["cap_top_soil_slip_edge"], float)
    cs, ct = [], []
    for u in np.arange(max(pts[0, 0], cpts[0, 0]), min(pts[-1, 0], cpts[-1, 0]), 25.0):
        vb = np.interp(u, pts[:, 0], pts[:, 1])
        vt = np.interp(u, cpts[:, 0], cpts[:, 1])
        hb = ray_hit(w, EYE, cam_ray(cam, u, vb))
        ht = ray_hit(w, EYE, cam_ray(cam, u, vt))
        if hb and ht:
            cs.append(hb[0])
            ct.append(float(np.clip(ht[1] - hb[1], 0.5, 3.2)))
    order = np.argsort(cs)
    sv["cap_s"] = np.array(cs)[order]
    sv["cap_t"] = ndimage.median_filter(np.array(ct)[order], 3, mode="nearest")
    # the bands at his three columns
    names = {"dark bed line (upper)": "bed_a", "dark bed pair (mid-upper)": "bed_b", "dark bed line": "bed_c",
             "base of the gold upper face / top of the pale bed": "y_pale", "base of the pale bed: overhang, the gold-to-grey change": "y_grey"}
    cols = {}
    for nm, key in names.items():
        cols[key] = []
        for p in sv["band_px"][nm]:
            h = ray_hit(w, EYE, cam_ray(cam, *p["px"]))
            if h:
                cols[key].append((h[0], h[1]))
    sv["band_cols"] = cols
    # the photographed features: their pixel boxes cast onto this face (centre and the four edges' middles)
    feats = []
    for f in sv["features"]:
        u0, v0, u1, v1 = f["px_box"]
        us = [(u0 + u1) / 2, u0, u1, (u0 + u1) / 2, (u0 + u1) / 2]
        vs = [(v0 + v1) / 2, (v0 + v1) / 2, (v0 + v1) / 2, v0, v1]
        hits = [ray_hit(w, EYE, cam_ray(cam, u, v)) for u, v in zip(us, vs)]
        ok = [h for h in hits if h]
        if not ok:
            feats.append(f)
            continue
        ss = [h[0] for h in ok]
        ys = [h[1] for h in ok]
        g = dict(f)
        g["s"] = round(float(np.mean([min(ss), max(ss)])), 1)
        g["half"] = round(float(max(2.0, (max(ss) - min(ss)) / 2)), 1)
        if hits[3]:
            g["y1"] = round(float(hits[3][1]), 1)
        if hits[4]:
            g["y0"] = round(float(hits[4][1]), 1)
        feats.append(g)
    sv["features"] = feats
    byname = {f["name"]: f for f in feats}
    g = byname.get("gully notching the brink")
    if g:
        sv["gully_s"] = g["s"]
    p = byname.get("promontory foot overhang")
    if p:
        sv["prom_s"] = p["s"]
    sp = byname.get("dark seep stain and recess, upper-left of the face")
    if sp:
        sv["seep"] = {"s": sp["s"], "half": sp["half"], "y0": sp["y0"], "y1": sp["y1"]}
    log("  features cast: " + "; ".join(f"{f['name'][:22]} s {f['s']} +-{f['half']} y {f['y0']}..{f['y1']}" for f in feats))
    log("  brink cast: " + ", ".join(f"{a:.0f}:{b:.1f}" for a, b in zip(sv["brink_s"][::8], sv["brink_y"][::8])))
    log("  bands cast: " + "; ".join(f"{k} " + ", ".join(f"{a:.0f}:{b:.1f}" for a, b in v) for k, v in cols.items()))


def sheet_at(w, sv, yv):
    """The sheet's point (world), kind and offset at fractional stations sv and heights yv (bilinear in the sheet;
    stain_map's, and wall_map.py's)."""
    R, O, K = w["rows"], w["O"], w["kind"]
    i0 = np.clip(np.floor(sv).astype(int), 0, len(O) - 2)
    f = sv - i0
    kr = np.clip((yv - R[0]) / (R[1] - R[0]), 0, len(R) - 1)
    k0 = np.clip(np.floor(kr).astype(int), 0, len(R) - 2)
    g = kr - k0
    o = (O[i0, k0] * (1 - g) + O[i0, k0 + 1] * g) * (1 - f) + (O[i0 + 1, k0] * (1 - g) + O[i0 + 1, k0 + 1] * g) * f
    x = w["x"][i0] * (1 - f) + w["x"][i0 + 1] * f
    z = w["z"][i0] * (1 - f) + w["z"][i0 + 1] * f
    nx = w["nx"][i0] * (1 - f) + w["nx"][i0 + 1] * f
    nz = w["nz"][i0] * (1 - f) + w["nz"][i0 + 1] * f
    kind = K[np.round(sv).astype(int).clip(0, len(O) - 1), np.round(kr).astype(int)]
    return np.stack([x + nx * o, yv, z + nz * o], -1), kind, o


def sheet_depth(w, cam, shape, s0, s1):
    """The sheet's depth buffer from his eye at half the cover's size (shape: the cover's rows and columns at the
    solve's 3200 px), from the sheet every 0.25 m over s0 - 30 to s1 + 30, each texel the nearest of its 3 x 3
    (stain_map's, and wall_map.py's)."""
    R, O, st = w["rows"], w["O"], w["station"]
    Hh, Wh = shape[0] // 2, shape[1] // 2
    zb = np.full((Hh, Wh), np.inf, np.float32)
    sa, ya = np.meshgrid(np.arange(max(0.0, s0 - 30), min(len(O) - 1.0, s1 + 30), 0.25), np.arange(R[0], R[-1], 0.25), indexing="ij")
    P, kind, _ = sheet_at(w, sa.ravel(), ya.ravel())
    live = (ya.ravel() >= np.interp(sa.ravel(), np.arange(len(O)), st[:, 4])) & (ya.ravel() <= np.interp(sa.ravel(), np.arange(len(O)), st[:, 5]))
    P = P[live]
    u, v = cam_project(cam, P)
    d = np.linalg.norm(P - cam.get("eye", EYE), axis=1)
    iu, iv = np.round(u / 2).astype(int), np.round(v / 2).astype(int)
    ok = (iu >= 0) & (iu < Wh) & (iv >= 0) & (iv < Hh)
    np.minimum.at(zb, (iv[ok], iu[ok]), d[ok].astype(np.float32))
    return ndimage.minimum_filter(zb, 3)


def stain_map(cut, w, cam, log):
    """(round three) His cover's marks on his wall, as he photographed them: where the rock is darker than the face's
    own light round it (the seeps' streaks and heads, the wet stains over the alcove, the dark mouths), greener (moss,
    the ledges' plants), paler (the flowstone, the scar under the seep). A grid over (s, y) every 0.5 m in his frame:
    each point of the sheet (the face only, not the cap, the bank, the talus, nor under an overhang) is projected through
    the solved camera, kept where it is the first surface along his ray (a depth buffer of the sheet), and read from
    the cover (linear light) against the face's light round it (the mean of the pixels within about 3 m that are not
    themselves dark marks). Three bytes a sample. Only marks, never the photograph's colour or light: the material
    draws them over its own rock (material.ts)."""
    from PIL import Image
    if not os.path.exists(COVER):
        raise SystemExit(f"make_face: the stain map reads his cover, which is not committed: {COVER}")
    img = np.asarray(Image.open(COVER).convert("RGB")).astype(np.float32) / 255
    lin = np.where(img <= 0.04045, img / 12.92, ((img + 0.055) / 1.055) ** 2.4)
    L = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    chroma = lin[..., 1] / np.maximum(lin.sum(-1), 1e-4)
    sat = (lin.max(-1) - lin.min(-1)) / np.maximum(lin.max(-1), 1e-4)
    # the face's own light: a masked blur along the beds (80 px across, 4 px up: a dark bed is its own reference, so
    # only what is darker than the bed it is in counts), dark marks left out (two rounds), not the sunlit sand, the
    # sea's foam nor the sky
    sig = (4, 80)
    rock = (L < 0.36).astype(np.float32)
    ref = ndimage.gaussian_filter(L * rock, sig) / np.maximum(ndimage.gaussian_filter(rock, sig), 1e-3)
    for _ in range(2):
        m = ((L > 0.7 * ref) & (L < 0.36)).astype(np.float32)
        ref = ndimage.gaussian_filter(L * m, sig) / np.maximum(ndimage.gaussian_filter(m, sig), 1e-3)
    # thin horizontal dark lines are the beds' partings (the material draws its own): a closing 9 px tall leaves out
    # what is shorter than half a metre up and keeps the streaks and the stains
    Ls = ndimage.grey_closing(ndimage.gaussian_filter(L, 1.5), size=(9, 1))
    cs = ndimage.gaussian_filter(chroma, 2.0)
    ss_ = ndimage.gaussian_filter(sat, 2.0)
    lo, hi = w["photo_s"]
    # (marks pass) 30 m past his photographed stations, not 12: the face right of the alcove (s 52 to 62) is in his
    # frame, and was faded out by the stretch's end; the frame's own edge (below) is what ends his marks
    s0, s1 = max(0.0, lo - 30), min(len(w["x"]) - 1.0, hi + 12)
    S = np.arange(s0, s1 + 1e-9, STAIN_DS)
    Y = np.arange(STAIN_Y[0], STAIN_Y[1] + 1e-9, STAIN_DY)
    R, O, K = w["rows"], w["O"], w["kind"]
    st = w["station"]
    at = lambda sv, yv: sheet_at(w, sv, yv)
    # the depth buffer at half the cover's size, from the sheet every 0.25 m
    Hh, Wh = L.shape[0] // 2, L.shape[1] // 2
    zb = sheet_depth(w, cam, L.shape, s0, s1)
    # the samples
    sg, yg = np.meshgrid(S, Y, indexing="ij")
    P, kind, o = at(sg.ravel(), yg.ravel())
    lo_y = np.interp(sg.ravel(), np.arange(len(O)), st[:, 4])
    hi_y = np.interp(sg.ravel(), np.arange(len(O)), st[:, 5])
    # under an overhang: the most the sheet within 7 m above stands out in front
    under = np.zeros(len(o))
    for dy in np.arange(0.5, 7.01, 0.5):
        _, _, oa = at(sg.ravel(), yg.ravel() + dy)
        under = np.maximum(under, oa - o)
    u, v = cam_project(cam, P)
    d = np.linalg.norm(P - EYE, axis=1)
    iu, iv = np.round(u / 2).astype(int), np.round(v / 2).astype(int)
    inside = (u >= 4) & (u < L.shape[1] - 4) & (v >= 4) & (v < L.shape[0] - 4)
    vis = inside & (kind == 0) & (yg.ravel() >= lo_y) & (yg.ravel() <= hi_y) & (under < 0.6)
    vis[vis] &= d[vis] <= zb[iv[vis].clip(0, Hh - 1), iu[vis].clip(0, Wh - 1)] + 0.6
    uu, vv = np.clip(u, 0, L.shape[1] - 2), np.clip(v, 0, L.shape[0] - 2)
    samp = lambda a: ndimage.map_coordinates(a, [vv, uu], order=1)
    r = samp(Ls) / np.maximum(samp(ref), 1e-4)
    # (marks pass) dark is his own darkening, so the material can draw it as a veil at his ratio: 0 where his rock is
    # at 0.95 of its light or lighter, 1 at 0.15 (darker than his seep's head, 0.16 to 0.2, never reached), linear
    # between (material.ts DARK_SPAN); pale from 1.05 of its light (his flowstone column is 1.1 to 1.3, a grey film)
    dark = np.clip((0.95 - r) / 0.80, 0, 1)
    green = np.clip((samp(cs) - 0.355) / 0.07, 0, 1) * np.clip((1.25 - r) / 0.4, 0, 1)
    pale = np.clip((r - 1.05) / 0.35, 0, 1) * np.clip((0.42 - samp(ss_)) / 0.2, 0, 1)
    # the broad wash: his face's own light (the marks left out) under the island's lower-third light, as darkening
    wash = np.clip(1 - samp(ref) / LOWER_LIGHT, 0, 1)
    # where the face is seen so obliquely that half a metre along it is under 2 px, his pixel would be drawn out
    # into a bar along the wall: faded out there (the material's own marks take over)
    u2, v2 = cam_project(cam, at(sg.ravel() + STAIN_DS, yg.ravel())[0])
    along = smoothstep(1.5, 4.0, np.hypot(u2 - u, v2 - v))
    grid = np.stack([dark, green, pale, wash], -1) * (vis * along)[:, None]
    # fade over the frame's edges and the photographed stretch's ends (the material's own marks take over)
    edge_px = np.minimum.reduce([u - 4, L.shape[1] - 4 - u, v - 4, L.shape[0] - 4 - v])
    grid *= (smoothstep(0, 60, edge_px) * smoothstep(s0, s0 + 10, sg.ravel()) * (1 - smoothstep(s1 - 10, s1, sg.ravel())))[:, None]
    grid = grid.reshape(len(S), len(Y), 4)
    # the wash is broad: softened over 1.5 m so it has no edge of its own (the half-metre cells, the holes where the
    # face is hidden, the frame's edge), only his marks do
    grid[..., 3] = ndimage.gaussian_filter(grid[..., 3], 3.0, mode="nearest")
    q = np.round(grid * 255).astype(np.uint8)
    w["stain"] = {"s0": float(S[0]), "ds": STAIN_DS, "ns": int(len(S)), "y0": float(Y[0]), "dy": STAIN_DY, "ny": int(len(Y)), "data": q}
    log(f"  wall {w['name']}: stain map {len(S)} x {len(Y)} (s {S[0]:.0f} to {S[-1]:.0f}, y {Y[0]:.0f} to {Y[-1]:.0f}); "
        f"seen {100 * vis.mean():.0f}%, dark > 0.5 on {100 * (dark * vis > 0.5).sum() / max(vis.sum(), 1):.1f}%, "
        f"green {100 * (green * vis > 0.5).sum() / max(vis.sum(), 1):.1f}%, pale {100 * (pale * vis > 0.5).sum() / max(vis.sum(), 1):.1f}%, "
        f"wash > 0.3 {100 * (wash * vis > 0.3).sum() / max(vis.sum(), 1):.1f}%")


OCC_DY = 0.5     # (round four, cliffs) the occlusion's rows: every other row of the field
OCC_DIRS = 12
OCC_STEPS = (0.5, 1.0, 1.6, 2.4, 3.4, 4.8, 6.6, 9.0, 12.0)


def occlusion(w):
    """(round four, cliffs) What the face's own relief leaves it of the sky and of the beach in front, at every
    station and every OCC_DY up: the sheet taken as a height (its offset) over its wall's s and y, and from each point
    the horizon across the wall in OCC_DIRS directions out to 12 m, the relief's own scale (horizon-based obscurance:
    Bavoil and Sainz 2008, on the sheet's own field). Sky: the directions weighted to up; beach: weighted to down.
    The face is in its own shade all afternoon, so this is what makes a recess read darker than a facet."""
    O, R = w["O"], w["rows"]
    n = len(O)
    ys = np.arange(ROW_Y0, ROW_TOP + 1e-9, OCC_DY)
    S_, Y_ = np.meshgrid(np.arange(n, dtype=float), ys, indexing="ij")

    def at(sv, yv):
        return ndimage.map_coordinates(O, [np.clip(sv, 0, n - 1), np.clip((yv - ROW_Y0) / ROW_DY, 0, len(R) - 1)],
                                       order=1, mode="nearest")
    o0 = at(S_, Y_)
    sky = np.zeros_like(o0)
    gnd = np.zeros_like(o0)
    wsky = wgnd = 0.0
    for d in range(OCC_DIRS):
        th = 2 * math.pi * (d + 0.5) / OCC_DIRS
        cs, sn = math.cos(th), math.sin(th)
        h = np.zeros_like(o0)
        for t in OCC_STEPS:
            h = np.maximum(h, (at(S_ + t * cs, Y_ + t * sn) - o0) / t)
        vis = 1 - h / np.sqrt(1 + h * h)
        ws, wg = max(0.0, sn + 0.35), max(0.0, -sn + 0.35)
        sky += ws * vis
        gnd += wg * vis
        wsky += ws
        wgnd += wg
    w["occ"] = np.stack([sky / wsky, gnd / wgnd], -1)
    w["occ_rows"] = ys


def run(cut_name, preview, log=print, shape=None, heights=None):
    cut = Cut(cut_name)
    walls = wall_lines(cut)
    # (?wallshape=1, round two) the shape's passes on the lowered clifftop (heights-shape.bin): the stations, today's
    # sheet (what the targets are relative to) and his casts on it come from the shipped heights as before
    cut_s = Cut(cut_name, heights) if (shape == "measured" and heights) else cut
    log(f"{cut_name}: walls " + ", ".join(f"{w['name']} {len(w['x'])} m" for w in walls))
    cam = camera(cut)
    sv = survey_inputs(cut, walls, log)
    out_walls = []
    for w in walls:
        own = sv if (sv is not None and sv["wall"] == w["name"]) else None
        design(cut, w, own, cam, log, as_floor=own is not None)
        if own is not None:
            # two passes: his lines are cast onto the face, the face is designed again with them. (round five, foot) They
            # are cast onto the face as it stood over the carve's bench (his photographed promontory foot's left edge met
            # the face there): the foot under the floor is designed after, in the last pass
            for k in range(2):
                pass_casts(cut, w, own, cam, log)
                design(cut, w, own, cam, log, as_floor=k == 0)
            if shape == "measured":
                # (?wallshape=1) today's sheet as designed is what the targets were measured against: the measured wall
                # is built on it, then the face designed onto it in the same three passes (his brink cast again onto
                # the moved face: SHAPE-FULLRES.md section 5.3)
                if cut_name != "lookout":
                    raise SystemExit("make_face: --shape measured is the lookout cut's (his frame)")
                shape_field(w, log, merge=bool(heights))
                if heights and FACE_BEDDING:
                    w["shape"]["bed"] = read_bedding(len(w["x"]), w["rows"])
                    b = w["shape"]["bed"]
                    log(f"  wall A: his bedding ({os.path.relpath(SHAPE_BEDDING, REPO)}): |relief| median {np.median(np.abs(b[b != 0])):.2f} m, max {np.abs(b).max():.2f} m")
                st0 = w["shape"]["station0"]
                design(cut_s, w, own, cam, log, as_floor=True)
                for k in range(2):
                    pass_casts(cut_s, w, own, cam, log)
                    design(cut_s, w, own, cam, log, as_floor=k == 0)
                # the stations are the address everything else uses (the stain map, the wall map, the bank's cover, the
                # plants' sites, the measurement): their count, points and normals must be today's to the bit
                st1 = w["station"]
                assert st1.shape == st0.shape and len(w["x"]) == 1078, "wall A's station count changed"
                for k_f in ("x", "z", "nx", "nz"):
                    j = STATION.index(k_f)
                    assert np.array_equal(st1[:, j], st0[:, j]), f"wall A's station {k_f} changed"
                log(f"  wall {w['name']}: stations unchanged ({len(st1)}; x, z, nx, nz identical to today's)")
                if heights:
                    # (round two) the face as designed on the moved sheet (its lean, bedding, notches) held at his
                    # cover's cliff-sea edge too: never behind today's sheet there
                    w["O"] = edge_hold(w, w["O"], w["shape"]["O0"], w["rows"], log, what="the design")
                shape_report(w, log)
            stain_map(cut_s, w, cam, log)
        occlusion(w)
        log(f"  wall {w['name']}: occlusion (sky, beach) p10 {np.percentile(w['occ'][..., 0], 10):.2f} {np.percentile(w['occ'][..., 1], 10):.2f}, median {np.median(w['occ'][..., 0]):.2f} {np.median(w['occ'][..., 1]):.2f}")
        out_walls.append(w)
    # fold check: neighbouring columns keep their order at every offset the sheet takes
    for w in out_walls:
        P = np.stack([w["x"][:, None] + w["nx"][:, None] * w["O"], w["z"][:, None] + w["nz"][:, None] * w["O"]], -1)
        step = np.einsum("ijk,ik->ij", np.diff(P, axis=0), np.stack([w["tx"][:-1], w["tz"][:-1]], 1))
        live = (w["rows"][None] >= w["station"][:-1, 4:5]) & (w["rows"][None] <= w["station"][:-1, 5:6])
        bad = (step < 0.15) & live
        log(f"  wall {w['name']}: least column step {step[live].min():.2f} m; folded samples {int(bad.sum())}")
        if bad.any():
            bi, bk = np.nonzero(bad)
            for q in np.unique(bi)[:: max(1, len(np.unique(bi)) // 12)]:
                ks = bk[bi == q]
                log(f"     fold at s {q}: rows y {w['rows'][ks.min()]:.1f}..{w['rows'][ks.max()]:.1f}, o {w['O'][q, ks].min():.1f}..{w['O'][q, ks].max():.1f}, fade {w['station'][q, 13]:.2f}")
        gx = w["x"][:, None] + w["nx"][:, None] * w["O"]
        gz = w["z"][:, None] + w["nz"][:, None] * w["O"]
        shows = cut_s.sample(gx, gz) < w["rows"][None] - 0.05
        live_all = (w["rows"][None] >= w["station"][:, 4:5]) & (w["rows"][None] < w["station"][:, 5:6]) & (w["station"][:, 13:14] < 0.5) & shows
        margin = (w["O"] - w["o_hf"])[live_all]
        log(f"  wall {w['name']}: in front of the bake's wall (off the cut planes): least {margin.min():.2f} m, median {np.median(margin):.2f} m")
    write(cut, out_walls, sv, log, shape, heights)
    if preview:
        previews(cut_s, out_walls, sv, cam, preview)


def write(cut, walls, sv, log, shape=None, heights=None):
    rows = walls[0]["rows"]
    # (round two: on the lowered clifftop, heights-shape.bin, face-lookout-shape2; round one's stays beside it)
    name = f"face-{cut.name}" + (("-shape2" if heights else "-shape") if shape == "measured" else "")
    blobs = []
    meta_walls = []
    offset = 0
    for w in walls:
        st = w["station"]
        O = np.clip(np.round(w["O"] * 100), -32000, 32000).astype("<i2")
        kind = w["kind"].astype("<u1")
        occ = np.clip(np.round(w["occ"] * 255), 0, 255).astype("<u1")
        meta_walls.append({"name": w["name"], "stations": int(len(st)), "station_offset": offset,
                           "offsets_offset": offset + st.nbytes, "kind_offset": offset + st.nbytes + O.nbytes,
                           "gullies": w["gullies"], "photo_s": w.get("photo_s"),
                           "occ": {"offset": offset + st.nbytes + O.nbytes + kind.nbytes, "y0": ROW_Y0, "dy": OCC_DY,
                                   "n": int(occ.shape[1]), "channels": ["sky", "beach"]}})
        blobs += [st.astype("<f4").tobytes(), O.tobytes(), kind.tobytes(), occ.tobytes()]
        offset += st.nbytes + O.nbytes + kind.nbytes + occ.nbytes
        pad = (-offset) % 4
        if pad:
            blobs.append(b"\0" * pad)
            offset += pad
        if w.get("stain") is not None:
            sm = w["stain"]
            raw = sm["data"].transpose(1, 0, 2).copy()          # rows of s, y up: texture rows are heights
            meta_walls[-1]["stain"] = {k: sm[k] for k in ("s0", "ds", "ns", "y0", "dy", "ny")} | {"offset": offset, "channels": ["dark", "green", "pale", "wash"]}
            blobs.append(raw.tobytes())
            offset += raw.nbytes
            pad = (-offset) % 4
            if pad:
                blobs.append(b"\0" * pad)
                offset += pad
        # (faces7) the slots and clefts for the material: per groove, n rows from occ row r0, int16 the centre's offset
        # from s (cm), the half-width (cm), the depth (cm), each n long
        meta_walls[-1]["slots"] = []
        for v in w.get("slots", []):
            cyo = np.round(np.array(v["cy"]) - v["s"] * 100).astype("<i2")
            arr = np.concatenate([cyo, np.array(v["hw"], "<i2"), np.array(v["d"], "<i2")]).astype("<i2")
            meta_walls[-1]["slots"].append({"s": v["s"], "r0": v["r0"], "n": len(v["cy"]), "offset": offset} | ({"cleft": 1} if v.get("cleft") else {}))
            blobs.append(arr.tobytes())
            offset += arr.nbytes
        pad = (-offset) % 4
        if pad:
            blobs.append(b"\0" * pad)
            offset += pad
    data = b"".join(blobs)
    open(os.path.join(FACE_OUT or HERE, f"{name}.bin"), "wb").write(data)
    meta = {
        "$comment": "Written by make_face.py; do not edit by hand. The cliff's face over the bake's walls (cliff.ts, face.ts).",
        "cut": cut.name,
        "rows": {"y0": ROW_Y0, "dy": ROW_DY, "n": int(len(rows))},
        "station_fields": STATION,
        "walls": meta_walls,
        "bytes": len(data),
        "sun": {"azimuth": SUN_AZ, "altitude": SUN_ALT},
        "features": (sv or {}).get("features", []),
        "his_wall": (sv or {}).get("wall"),
        "measured": [
            "the photographed foot of the face and of the green slump on the beach (cliff.json's foot line, his pixels cast to VCDEM 2021 from the solved vantage)",
            "the brink, the top of the limestone, on his traced line: each pixel's ray meets the face at the brink's height",
            "the cap's thickness at six columns (0.6 to 2.9 m) and the heights of five beds at three columns, cast onto this face",
            "where the walls stand beyond his frame: the bake's walls (VCDEM 2021, sculpted), the face kept in front of them",
        ],
        "modelled": [
            "the face's lean (5 cm a metre), the undercut foot's depth, the grey lower third's set-back, the alcove's depth (as deep as the bake's wall leaves room for, at most 3.5 m), the talus cone under the slump and the short aprons elsewhere",
            "beyond his frame: the brink's height (the bake's top less a share of the wall), the cap's thickness, the buttresses and gullies, the beds' heights (the stacks' levels)",
            "(round four, cliffs) beyond his frame: the wall's plan broken into joint-bounded facets set back 0 to 2.4 m (the buttresses are the facets least set back), clefts at about one joint in three (1.2 to 2.8 m deep, the brink notched over them), the wave notch's alcoves (0.5 to 2 m deep, 2 to 5 m high, 4 to 11 m along), the grey lower third cut back a further 0 to 1.4 m under the pale bed, the soft beds under two hard ones (bed heights 29.4 and 41.8) cut back up to 1.5 m, the brink ragged (a step at every joint), the cap a lip 0.1 to 0.6 m over the face; all cut back from the face, never nearer the bake's wall than the visible margin",
            "(round four, cliffs) the occlusion of the face by its own relief (sky and beach, every station and half metre up), from the sheet as designed",
            "everything under about 1 m (face.ts: ledges, notches and pits at the beds)",
        ],
    }
    # spheres for the camera (camera.colliders): along each wall every 8 m inside the slab, every 8 m up the face,
    # their seaward side 0.3 m in front of the face at their middle
    spheres = []
    r = 7.0
    for w in walls:
        st = w["station"]
        for i in range(0, len(st), 8):
            x, z, nx, nz = st[i, 0], st[i, 1], st[i, 2], st[i, 3]
            if not cut.inside(x, z, 2.0):
                continue
            yf, yb = st[i, 6], st[i, 7]
            for yc in np.arange(yf + 4.0, yb - 2.0, 8.0):
                o = np.interp(yc, w["rows"], w["O"][i]) - (r - 0.3)
                spheres.append([round(float(x + nx * o), 2), round(float(yc), 2), round(float(z + nz * o), 2), r])
    meta["colliders"] = spheres
    if shape == "measured":
        import hashlib
        wA = [w for w in walls if w.get("shape") is not None][0]
        meta["shape"] = {
            "what": "(?wallshape=1) wall A in his frame carried onto the wall measured from his full-size frames: today's sheet plus the measured delta o, eased in over s 350 to 360 and out over s 452 to 458, held VISIBLE_MARGIN in front of the bake's wall (the land's heights do not follow: the sea's warm start is keyed by its whole bed); no arch; the alcove's talus kept",
            "targets": os.path.relpath(SHAPE_TARGETS, REPO),
            "targets_md5": hashlib.md5(open(SHAPE_TARGETS, "rb").read()).hexdigest(),
            "sigma_m": list(SHAPE_SIG), "ease_in": list(SHAPE_IN), "ease_out": list(SHAPE_OUT), "alcove_talus_kept": list(SHAPE_ALCOVE), "bank_deg_max": SHAPE_BANK_DEG, "lone_m": SHAPE_LONE,
            "fit": wA.get("shape_fit"),
        }
        if heights:
            # (round two) on the lowered clifftop, with his bedding
            meta["shape"]["what"] = ("(?wallshape=1, round two) wall A in his frame carried onto the wall measured from his full-size frames, on the lookout "
                                     "cut's heights with the clifftop lowered behind the brink (heights-shape.bin, pipeline/australia_wallshape_heights.py): "
                                     "today's sheet plus the measured delta o (his cells, and the outside pictures' where his are missing or flagged: "
                                     "shape-targets-outside.json), eased in over s 286 to 296 and out over s 470 to 476, held VISIBLE_MARGIN in "
                                     "front of those heights; his bedding added on the rows after the term's smoothing" + ("" if wA["shape"].get("bed") is not None else " (left out: FACE_BEDDING=0)")
                                     + "; no arch; the alcove's talus kept")
            meta["shape"]["ease_in"], meta["shape"]["ease_out"] = list(SHAPE_IN2), list(SHAPE_OUT2)
            meta["shape"]["outside"] = {"file": os.path.relpath(SHAPE_OUTSIDE, REPO), "md5": hashlib.md5(open(SHAPE_OUTSIDE, "rb").read()).hexdigest(),
                                        "one_method_weight": SHAPE_OUTSIDE_ONE, "left_out_s": list(SHAPE_OUTSIDE_BLIND), "wide_sigma_m": list(SHAPE_WIDE_SIG)}
            meta["shape"]["edge_hold"] = {"camera": os.path.relpath(SHAPE_COVER, REPO), "rows_v": list(SHAPE_EDGE_V), "px": SHAPE_EDGE_PX,
                                          "what": "his cover's cliff-sea edge: the term brings the sheet forward there, never back"}
            meta["shape"]["heights"] = {"bin_sha256": hashlib.sha256(open(heights, "rb").read()).hexdigest()}
            if wA["shape"].get("bed") is not None:
                meta["shape"]["bedding"] = {"file": os.path.relpath(SHAPE_BEDDING, REPO), "md5": hashlib.md5(open(SHAPE_BEDDING, "rb").read()).hexdigest()}
    json.dump(meta, open(os.path.join(FACE_OUT or HERE, f"{name}.json"), "w"), indent=1)
    log(f"  wrote {name}.bin ({len(data) / 1024:.0f} KB) and .json")


def previews(cut, walls, sv, cam, outdir):
    from PIL import Image, ImageDraw
    os.makedirs(outdir, exist_ok=True)
    for w in walls:
        # the sheet's offset relative to the bake's wall, s across, y up
        rows = w["rows"]
        M = (w["O"] - w["o_hf"]).T[::-1]
        live = ((rows[:, None] >= w["station"][None, :, 4]) & (rows[:, None] <= w["station"][None, :, 5]))[::-1]
        img = np.zeros(M.shape + (3,), np.uint8)
        v = np.clip(M / 6.0, 0, 1)
        img[..., 0] = (v * 255).astype(np.uint8)
        img[..., 1] = (np.clip(-w["O"].T[::-1] / 25 + 0.5, 0, 1) * 200).astype(np.uint8)
        img[..., 2] = (w["kind"].T[::-1] * 60).astype(np.uint8)
        img[~live] = 0
        Image.fromarray(img).resize((M.shape[1], M.shape[0] * 2)).save(os.path.join(outdir, f"{cut.name}-{w['name']}-sheet.png"))
        # profiles at a few stations
        im = Image.new("RGB", (1600, 900), (20, 20, 24))
        d = ImageDraw.Draw(im)
        picks = np.linspace(10, len(w["x"]) - 10, 8).astype(int)
        if w.get("photo_s"):
            picks = np.r_[np.linspace(w["photo_s"][0], w["photo_s"][1], 8).astype(int)]
        for k, i in enumerate(picks):
            ox = 100 + (k % 4) * 380
            oy = 420 + (k // 4) * 440
            sc = 5.0
            for t, h in zip(T_GRID[::5], w["Hp"][i, ::5]):
                d.point((ox + t * sc, oy - h * sc), fill=(120, 120, 120))
            pts = [(ox + o * sc, oy - y * sc) for o, y in zip(w["O"][i], rows) if w["station"][i, 4] <= y <= w["station"][i, 5]]
            if len(pts) > 1:
                d.line(pts, fill=(255, 200, 80), width=2)
            d.text((ox - 60, oy - 400), f"{w['name']} s {i}", fill=(255, 255, 255))
        im.save(os.path.join(outdir, f"{cut.name}-{w['name']}-profiles.png"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cut", default="all")
    ap.add_argument("--preview", default=None)
    # (the cliff lane, November 19) --shape measured: the lookout cut's ?wallshape=1 sheet (face-lookout-shape.*)
    ap.add_argument("--shape", default=None, choices=["measured"])
    # (round two) --heights PATH: the shape's passes on that bin (pipeline/australia_wallshape_heights.py's
    # heights-shape.bin, the lookout cut's grid): writes face-lookout-shape2.*
    ap.add_argument("--heights", default=None)
    a = ap.parse_args()
    if a.heights and a.shape != "measured":
        raise SystemExit("make_face: --heights is for --shape measured")
    for c in (["lookout", "near"] if a.cut == "all" else [a.cut]):
        run(c, a.preview, shape=a.shape, heights=a.heights)
