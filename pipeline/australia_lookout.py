"""The lookout where he stood for the Australia cover: the timber boardwalk, its two viewing bays, the steps down to it,
the clifftop's paths and the people on them, laid on the lookout cut from OpenStreetMap and the cut's own heights.

    pipeline/.venv/bin/python -m pipeline.australia_lookout [--plan PLAN.png]
    pipeline/.venv/bin/python -m pipeline.australia_lookout --import-osm RAW.json   (once: files an Overpass reply)

Writes site/src/islands/australia/lookout-walk.json (read by site/src/islands/australia/lookout.ts, which builds the
meshes, and by heath.ts and def.ts, which keep the plants off the walk and draw the paths into the ground; the
people's routes by lookout-people.ts). The people's figures are pipeline/australia_people.py's (November 6; until then
eight of the Holy Cities crowd's, copied out by this script's --people). Deterministic; offline; reads only its own
sources. --plan draws the corner from above (hillshade, decks, rails, kerbs, paths, people) for looking.

THE SOURCE. OpenStreetMap through Overpass (ODbL 1.0, (c) OpenStreetMap contributors), filed in
pipeline/terrain_cache/osm/australia-twelve-apostles.json with its URL, time and licence. The ways used:
  633837268  footway, wood      the boardwalk: from the foot of the steps along the brink to the viewpoint "The Twelve
                                Apostles" (node 357060751), there east along the clifftop and on past the cut
  633837264  footway, wood      a short boardwalk from it inland to the asphalt path below
  31886945   steps, wood        20 steps with handrails, from the asphalt path down to the boardwalk's start
  31886948   footway, asphalt   the path from the tunnel under the Great Ocean Road to the top of the steps, and on to
                                a small loop
  31886946   footway, asphalt   from the boardwalk inland past the loop
(633848874, a grass track with access=no, is not drawn.) OSM is WGS84, which is GDA2020 to within centimetres here;
the cut's frame is GDA94, so each node is taken 1.47 m south and 0.54 m west (heights.json `numbers.datum_shift_m`,
pyproj's shift at this site) before island_australia.to_slab puts it on the cut.

WHERE HE STOOD. His vantage (pipeline/australia_vantage/solve.json: x 361.55, z -116.76 on the cut, eye 49.87 m AHD,
1.45 m over the survey's ground) is 2.2 m from the node where the steps meet the boardwalk: the foot of the steps. OSM's
lines are traced from aerial imagery, a few metres either way; the vantage is solved to about a metre. So the walk's
first bay is laid round the vantage (below), and the steps land on it.

THE GROUND IS THE SURVEY'S (2007 LiDAR, bare earth), and nothing here changes it. Round the vantage it rises east, into
the bank the steps come down, at about 1 in 4: a level deck there can only lie where the ground is below it. So:
  - BAY 1, the steps' foot (his): a level deck at the survey's ground at the vantage + 0.17 m (48.55 m: a standing
    figure's eye about 1.3 m over it, his eye's 49.87, within the solve's error), aligned with the boardwalk's first leg
    (bearing 214). Its seaward rail is 0.55 m in front of the vantage, square to the boardwalk, 11 degrees off his line
    of sight: a rail top 1.05 m over the deck stands 0.29 m under his eye there, 30 degrees down, out of his frame
    (its bottom edge is 20.5 degrees down, solve.json), as his cover shows no rail. Its landward side is cut where the
    bank rises to its level (the ground less 4 cm), so it is narrow at his spot (about 1.1 m: he stands 0.55 m back from
    the rail with 0.5 m behind him) and widens south to 2.7 m over 9 m, then narrows into the walk, with a timber kerb
    against the bank; the steps land on that side, a metre south of him.
  - The boardwalk's decks: level across, each station's height the highest ground under its width + 6 cm, smoothed
    upward (an upper envelope: a running maximum over 1.5 m, blurred, never under the ground) and held to a grade of
    1 in 12 (it is mapped wheelchair=yes; the short connector up the bank 1 in 8). Their seaward side stands up to
    about a metre over the falling ground. OSM's lines are moved where the survey says they cannot be: the walk from
    bay 1 to the viewpoint is straight (OSM's two nodes between are within 2 m of it, and through them the deck
    swerved), and the eastward leg runs 3.5 m seaward of OSM's line, off a bank along it (1 in 3 across, rising 1.5 m
    in its first 8 m), then is fitted sideways within 2 m to the levellest ground (fit_line). Where a deck meets
    another its height is the higher of the two's asks (the eastward leg is lifted, eased over 8 m, where the
    connector climbs the bank from it).
  - BAY 2, the viewpoint (node 357060751, where the boardwalk turns east along the brink): 5.5 x 4.2 m, aligned with
    the eastward leg, level with the highest of its own ground + 6 cm and the two walks' heights where they meet it,
    its landward corner cut as bay 1's if the bank rises into it. The boardwalk is split at it: it arrives at its
    north side and leaves from its east side, so no two decks lie over each other (no flicker where boards of two
    directions would share a plane).
  - The steps: the flight from the path's level down to bay 1, treads placed up the ground (each tread's top at least
    3 cm over the highest ground under it, a riser of 0.15 m where the ground rises past it, treads at least 0.3 m
    deep; where the ground is level a tread runs on as a landing). The way's last few metres turn to meet bay 1 square.
  - The paths are not geometry: their centrelines and widths (2.6 m the main path, 2.2 m the other) are drawn into the
    ground's surface (def.ts, the mainland texture's blue) as pale gravel and asphalt.

RAILS, KERBS AND PILES. Every deck's outline is walked: a balustrade (lookout.ts: steel posts, a timber handrail at 1.05
m, wires) where the ground outside falls more than 2 m within 18 m (it faces the brink) or the deck stands more than
0.3 m over the ground beside it, except where another deck, the steps or a path continues it (an opening); posts at the
ends, at every corner and at most 2 m apart. The rest of a deck's outline that is not an opening carries a kerb. The
steps carry handrails both sides (OSM handrail=yes, 0.9 m over the treads' nosings). Under a deck standing more than
0.25 m over the ground: piles every 2.4 m at both edges (and across a bay every 2 m), a bearer under each row.

THE PEOPLE. Seven standing, "the exact spot where people actually take pictures" (Jack, November 5): two at bay 1's
rail south of his spot (none within 1.3 m of the vantage: a session adds him there with his camera), four on bay 2's
seaward rails, one at the rail of the eastward leg; most face the stacks (the bearing to his optical axis 300 m out,
arrival.ts AXIS_TARGET), three with a phone up (`pose`). Their figures and clothes: pipeline/australia_people.py.

THE WALKERS (plan_walkers; "It wasn't abandoned when I was there", November 5). Three routes, each a polyline with its
deck's height at each point (none on the ground: the island reads its own) and the treads' spans along it: from the
tunnel under the road (the main path's start, past the cut's inland edge) down the steps (on their north side,
STEPS_SIDE, so no walker comes within CLEAR_V of his spot: the flight's foot is 1.04 m from it), along bay 1 and the
boardwalk to the viewpoint, a stop at its rail, and east past the cut; the same the other way; and a loop with a stop
at bay 1's north rail and one in the viewpoint's middle, east to the connector, inland and back by the paths. Four
parties walk them (a couple, three alone), each looping its route every `period` seconds from `start`, staggered.
Every route is checked clear of his spot (with each walker's side offset, faded to nothing round the steps: side_fade)
and of everyone standing.

THE FILE (lookout-walk.json; metres on the lookout cut, y metres AHD = world y):
  decks:  [{name, kind: 'bay'|'walk'|'steps', way, pts: [[x, z]...], y: [...], le: [[x, z]...], re: [[x, z]...],
            treads?: [[s0, s1, y]...]}]   a ribbon: stations along its centreline (pts), its deck's height at each
            (for steps, the treads instead: from s0 to s1 metres along, top at y), and its edges at each station, to the
            left (le, the side n = (-dz, dx) of the way's travel) and to the right (re)
  rails:  [{kind: 'balustrade'|'handrail', pts: [[x, base, z, top]...]}]   a post at each point
  kerbs:  [{pts: [[x, y, z]...]}]
  piles:  [[x, z, top, bottom]...]       bearers: [[x0, z0, x1, z1, y]...]
  paths:  [{way, surface, width, pts: [[x, z]...]}]
  people: [{fig, pose: 'rest'|'phone', where, x, y, z, yaw}]   fig names a figure of people/figures.bin; yaw turns
            its +z forward to (sin yaw, cos yaw)
  walkers: {routes: [{name, pts: [[x, z, y|null]...] every metre, treads: [[s0, s1, y]...] (metres along the route),
            stops: [{s, yaw}]}], parties: [{figs, route, speed, side, lag, period, start, acts: [[act per stop] per
            fig], hold: [seconds per stop]}]}
"""

import argparse
import hashlib
import json
import math
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring, unary_union

from . import paths
from .island_australia import CUTS, M_LAT, VANTAGE, to_slab

OSM = paths.PIPELINE_DIR / "terrain_cache" / "osm" / "australia-twelve-apostles.json"
CUT = paths.REPO_ROOT / "site" / "src" / "islands" / "australia" / "lookout"
OUT = paths.REPO_ROOT / "site" / "src" / "islands" / "australia" / "lookout-walk.json"
PEOPLE_OUT = paths.REPO_ROOT / "site" / "public" / "_islands" / "australia" / "people.bin"
SOLVE = paths.PIPELINE_DIR / "australia_vantage" / "solve.json"

# the ways (above) and their widths, metres
BOARDWALK, CONNECTOR, STEPS, MAIN_PATH, SIDE_PATH = 633837268, 633837264, 31886945, 31886948, 31886946
VIEWPOINT = 357060751
WALK_W, CONNECTOR_W, STEPS_W = 1.9, 1.6, 1.5
PATH_W = {MAIN_PATH: 2.6, SIDE_PATH: 2.2}
CLEAR = 0.06          # a deck's top over the highest ground under it
GRADE = 1 / 12
RAMP = 1 / 8          # the short connector's, up the bank from the eastward leg
RISE, MIN_RUN = 0.15, 0.3
RAIL_H, HANDRAIL_H = 1.05, 0.9
POST_MAX = 2.0
EAST_SHIFT = 3.5      # the eastward leg moved off OSM's line toward the brink (build, below)
RAIL_IN = 0.04        # the rail's line inside the deck's edge
# his arrival's target on his optical axis, 300 m out (arrival.ts AXIS_TARGET): where the tourists look
STACKS = (76.72, -28.85)


def log(msg):
    print(f"australia_lookout: {msg}", file=sys.stderr)


# ---- the frame and the ground ---------------------------------------------------------------------------------------

class Ground:
    """The lookout cut's heights (heights.bin), bilinear, world metres (AHD)."""

    def __init__(self):
        self.meta = json.loads((CUT / "heights.json").read_text())
        m = self.meta
        raw = np.frombuffer((CUT / "heights.bin").read_bytes(), dtype="<u2").reshape(m["height"], m["width"])
        self.h = m["min_m"] + raw.astype(np.float64) / 65535.0 * (m["max_m"] - m["min_m"])
        self.W, self.D = m["size_m"]
        self.cell = m["cell_m"][0]
        self.centre = (m["centre"]["lat"], m["centre"]["lon"])
        self.up = m["up_bearing_deg"]
        shift = m["numbers"]["datum_shift_m"]
        self.shift_n, self.shift_e = shift["north"], shift["east"]

    def __call__(self, x, z):
        H, W = self.h.shape
        c = min(max((x + self.W / 2) / self.cell, 0.0), W - 1.0001)
        r = min(max((z + self.D / 2) / self.cell, 0.0), H - 1.0001)
        c0, r0 = int(c), int(r)
        fc, fr = c - c0, r - r0
        a = self.h[r0, c0] * (1 - fc) + self.h[r0, c0 + 1] * fc
        b = self.h[r0 + 1, c0] * (1 - fc) + self.h[r0 + 1, c0 + 1] * fc
        return float(a * (1 - fr) + b * fr)

    def osm_to_slab(self, lat, lon):
        """A WGS84 (= GDA2020) node to the cut: back to GDA94 (the datum shift), then the bake's own mapping."""
        lat94 = lat - self.shift_n / M_LAT
        lon94 = lon - self.shift_e / (111320.0 * math.cos(math.radians(self.centre[0])))
        return to_slab(lat94, lon94, self.centre, self.up)

    def bearing(self, deg):
        """A compass bearing as a unit (x, z) on the cut (its -z is the up bearing)."""
        a = math.radians(deg - self.up)
        return np.array([math.sin(a), -math.cos(a)])

    def inside(self, x, z, m=0.0):
        return abs(x) <= self.W / 2 + m and abs(z) <= self.D / 2 + m


# ---- polylines ---------------------------------------------------------------------------------------------------------

def unit(v):
    v = np.asarray(v, dtype=float)
    return v / (np.linalg.norm(v) or 1.0)


def resample(pts, step):
    """Points every `step` metres along a polyline (its ends kept; the spacing evened out)."""
    P = np.asarray(pts, dtype=float)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(1, int(round(s[-1] / step)))
    t = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])], axis=1)


def chaikin(pts, n=2):
    """Corner cutting, the ends kept: a polyline's corners rounded over a quarter of each leg."""
    P = np.asarray(pts, dtype=float)
    for _ in range(n):
        Q = [P[0]]
        for a, b in zip(P[:-1], P[1:]):
            Q += [0.75 * a + 0.25 * b, 0.25 * a + 0.75 * b]
        Q.append(P[-1])
        P = np.array(Q)
    return P


def frames(P):
    """Each station's tangent and its left normal n = (-tz, tx)."""
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    N = np.stack([-T[:, 1], T[:, 0]], axis=1)
    return T, N


def arclength(P):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])


def gauss1d(v, sigma_px):
    if sigma_px <= 0:
        return v.copy()
    r = int(math.ceil(3 * sigma_px))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma_px) ** 2)
    k /= k.sum()
    pad = np.pad(v, r, mode="edge")
    return np.convolve(pad, k, mode="valid")


def running_max(v, r):
    out = v.copy()
    for k in range(1, r + 1):
        out[k:] = np.maximum(out[k:], v[:-k])
        out[:-k] = np.maximum(out[:-k], v[k:])
    return out


# ---- the decks ---------------------------------------------------------------------------------------------------------

class Deck:
    """A ribbon: stations along a centreline, half-widths either side, a height at each (level across)."""

    def __init__(self, name, kind, way, P, wp, wm, y=None, t0=None, t1=None):
        self.name, self.kind, self.way = name, kind, way
        self.P = np.asarray(P, dtype=float)
        n = len(self.P)
        self.wp = np.full(n, wp) if np.isscalar(wp) else np.asarray(wp, dtype=float)
        self.wm = np.full(n, wm) if np.isscalar(wm) else np.asarray(wm, dtype=float)
        self.y = None if y is None else (np.full(n, y) if np.isscalar(y) else np.asarray(y, dtype=float))
        self.T, self.N = frames(self.P)
        # an end that meets another deck square: its tangent as given, so its cap lies on that deck's edge
        for i, t in ((0, t0), (-1, t1)):
            if t is not None:
                self.T[i] = unit(t)
                self.N[i] = np.array([-self.T[i][1], self.T[i][0]])
        self.s = arclength(self.P)
        self.treads = None

    def edges(self):
        L = self.P + self.N * self.wp[:, None]
        R = self.P - self.N * self.wm[:, None]
        return L, R

    def polygon(self):
        L, R = self.edges()
        return Polygon(np.concatenate([L, R[::-1]])).buffer(0)

    def ground_under(self, g, i, margin=0.1, step=0.25):
        p, nrm = self.P[i], self.N[i]
        return max(g(*(p + nrm * t)) for t in np.arange(-self.wm[i] - margin, self.wp[i] + margin + 1e-9, step))

    def y_at(self, x, z):
        """The deck's top over (x, z): the nearest station's (the treads' for steps)."""
        line = LineString(self.P)
        s = line.project(Point(x, z))
        if self.treads is not None:
            for s0, s1, y in self.treads:
                if s0 - 1e-6 <= s <= s1 + 1e-6:
                    return y
            return self.treads[-1][2] if s > self.treads[-1][1] else self.treads[0][2]
        return float(np.interp(s, self.s, self.y))


def fit_line(g, P, width, tmin, tmax, hold=(None, None), sigma=6.0):
    """OSM's line moved sideways (along its left normal, toward the brink on these ways) to where the ground across a
    deck of this width is most nearly level, the move smoothed along it (sigma metres) and held to nothing at an end
    that meets a bay (hold: metres over which it eases in from each end, or None for a free end). OSM's lines are
    traced from aerial imagery and the survey shows a bank a few metres inland of the brink along both legs; a deck on
    it would stand on a 1 in 3 cross-fall. Never closer to the brink than 4 m: candidates whose seaward edge has ground
    falling more than 2 m within 4 m are refused."""
    P = np.asarray(P, dtype=float)
    T, N = frames(P)
    s = arclength(P)
    ts = np.arange(tmin, tmax + 1e-9, 0.25)
    best = np.zeros(len(P))
    for i in range(len(P)):
        cost = []
        for t in ts:
            c = P[i] + N[i] * t
            across = [g(*(c + N[i] * a)) for a in np.linspace(-width / 2, width / 2, 5)]
            edge = c + N[i] * (width / 2)
            cliff = min(g(*(edge + N[i] * b)) for b in (1.0, 2.0, 3.0, 4.0)) < g(*edge) - 2.0
            cost.append((max(across) - min(across)) + 0.04 * abs(t) + (10.0 if cliff else 0.0))
        best[i] = ts[int(np.argmin(cost))]
    ds = float(np.mean(np.diff(s)))
    t = gauss1d(np.array([np.median(best[max(0, i - 3):i + 4]) for i in range(len(best))]), sigma / ds)
    w = np.ones(len(P))
    if hold[0]:
        e = np.clip(s / hold[0], 0, 1)
        w *= e * e * (3 - 2 * e)
    if hold[1]:
        e = np.clip((s[-1] - s) / hold[1], 0, 1)
        w *= e * e * (3 - 2 * e)
    t *= w
    log(f"fit: moved {t.min():+.2f} to {t.max():+.2f} m toward the brink")
    return resample(P + N * t[:, None], 1.0)


def level_heights(d, g, pin0=None, pin1=None, quiet=False, grade=None):
    """A walk's deck heights: the highest ground under each station + CLEAR, smoothed upward, held to GRADE, and pinned
    at an end that meets a bay (pin0, pin1: that end's height); never under the ground."""
    ds = float(np.mean(np.diff(d.s))) if len(d.s) > 1 else 1.0
    target = np.array([d.ground_under(g, i) for i in range(len(d.P))]) + CLEAR
    y = running_max(target, max(1, int(round(1.5 / ds))))
    for _ in range(4):
        y = gauss1d(np.maximum(y, target), 1.2 / ds)
    y = np.maximum(y, target)
    for pin, idx in ((pin0, 0), (pin1, -1)):
        if pin is None:
            continue
        # blend the end to the bay's level over 4 m
        w = np.clip(1 - (d.s if idx == 0 else d.s[-1] - d.s) / 4.0, 0, 1)
        w = w * w * (3 - 2 * w)
        y = y + (pin - y[idx]) * w
    gr = (grade or GRADE) * ds
    for _ in range(3):
        for i in range(1, len(y)):
            y[i] = max(y[i], y[i - 1] - gr)
        for i in range(len(y) - 2, -1, -1):
            y[i] = max(y[i], y[i + 1] - gr)
    under = target - y
    worst = float(under.max())
    if worst > 1e-3 and not quiet:
        log(f"{d.name}: the deck held at its ends lies up to {worst:.2f} m under ground + clearance (lifted there)")
        y = np.maximum(y, target)
    if pin0 is not None and abs(y[0] - pin0) > 1e-3:
        log(f"{d.name}: its start is {y[0] - pin0:+.3f} m off the bay it meets")
    if pin1 is not None and abs(y[-1] - pin1) > 1e-3:
        log(f"{d.name}: its end is {y[-1] - pin1:+.3f} m off the bay it meets")
    d.y = y
    return d


def bay(name, g, origin, u, s0, s1, wp, wm, level, step=0.25, min_width=0.8, taper=None):
    """A level bay along u from s0 to s1 metres of origin, wp to its left (n), wm nominal to its right, its right side
    cut where the ground rises to its level (less 4 cm), smoothed; stations whose deck would be narrower than
    min_width are trimmed off its ends. taper (half-width, metres): its right side eased to that half-width over the
    last metres, so it narrows into the walk that leaves it instead of stepping in."""
    u = unit(u)
    n = np.array([-u[1], u[0]])
    ss = np.arange(s0, s1 + 1e-9, step)
    cut = []
    for s in ss:
        c = origin + u * s
        w = wm
        for t in np.arange(-wp, wm + 1e-9, 0.05):
            if g(*(c - n * t)) > level - 0.04:
                w = t - 0.05
                break
        cut.append(w)
    cut = np.array(cut)
    # smoothed without ever passing the cut: a running minimum, then a blur, then the minimum with the cut
    sm = -running_max(-cut, 2)
    sm = np.minimum(gauss1d(sm, 1.5), cut)
    keep = np.where(sm + wp >= min_width)[0]
    a, b = keep[0], keep[-1]
    if taper is not None:
        to, over = taper
        e = np.clip((ss[b] - ss) / over, 0, 1)
        e = e * e * (3 - 2 * e)
        sm = np.minimum(sm, to + (sm - to) * e)
    if (keep[-1] - keep[0] + 1) != len(keep):
        log(f"{name}: the cut leaves gaps along it; kept from {ss[a]:.2f} to {ss[b]:.2f} m")
    P = np.array([origin + u * s for s in ss[a:b + 1]])
    d = Deck(name, "bay", None, P, wp, sm[a:b + 1], level)
    d.s0 = ss[a]
    return d


def stair_treads(d, g, foot_y):
    """The steps' treads from the foot (s 0, a riser up from foot_y) to the top: the ground under the flight's width at
    each 5 cm read upward; a tread runs on until the ground would rise into it, then a riser of RISE (more if the
    ground asks), no tread shorter than MIN_RUN."""
    dense = resample(d.P, 0.05)
    dd = Deck(d.name, "steps", d.way, dense, d.wp[0], d.wm[0])
    req = np.array([dd.ground_under(g, i, margin=0.05, step=0.15) for i in range(len(dense))]) + 0.03
    s = dd.s
    treads = []
    y = foot_y + RISE
    start = 0
    i = 0
    while i < len(s):
        if req[i] > y:
            if s[i] - s[start] < MIN_RUN:
                # too short: this tread is lifted over the ground ahead of it
                j = np.searchsorted(s, s[start] + MIN_RUN)
                y = max(y, float(req[start:j + 1].max()))
                continue
            end = s[i] - 0.02
            treads.append([s[start], end, y])
            start = i
            y = max(y + RISE, float(req[i]))
        i += 1
    treads.append([s[start], s[-1], y])
    # (the first tread starts at the foot)
    treads[0][0] = 0.0
    for k in range(1, len(treads)):
        treads[k][0] = treads[k - 1][1]
    return treads


# ---- the outline: rails, kerbs ----------------------------------------------------------------------------------------

def walk_outline(d, others, g, wanted, step=0.1):
    """Samples round a deck's outline (its rail line, RAIL_IN inside the edge): (point, outward normal, deck y, kind)
    with kind 'rail', 'kerb' or None (an opening). wanted(point, outward, y) says whether a rail is wanted there."""
    poly = d.polygon()
    inner = poly.buffer(-RAIL_IN, join_style="mitre")
    if inner.geom_type != "Polygon":
        inner = max(inner.geoms, key=lambda q: q.area)
    ring = inner.exterior
    if not ring.is_ccw:
        ring = LineString(list(ring.coords)[::-1])
    n = max(8, int(ring.length / step))
    out = []
    for k in range(n):
        p = np.array(ring.interpolate(k * ring.length / n).coords[0])
        q = np.array(ring.interpolate((k + 0.5) * ring.length / n).coords[0])
        o = np.array(ring.interpolate((k - 0.5) * ring.length / n).coords[0])
        t = unit(q - o)
        # a counter-clockwise ring in (x, z) with z down the page: outward is (tz, -tx)
        nout = np.array([t[1], -t[0]])
        probe = Point(*(p + nout * (RAIL_IN + 0.12)))
        y = d.y_at(*p)
        if poly.buffer(0.02).contains(probe) or any(o_.contains(probe) for o_ in others):
            out.append((p, nout, y, None))
        else:
            out.append((p, nout, y, "rail" if wanted(p, nout, y) else "kerb"))
    return out


def runs_of(samples, kind, min_len=0.8):
    """Contiguous runs of samples of one kind round a closed outline (wrapping), each a list of samples."""
    n = len(samples)
    flags = [s[3] == kind for s in samples]
    if all(flags):
        return [samples + samples[:1]]
    # start at an index that is not of the kind
    k0 = flags.index(False)
    runs, cur = [], []
    for j in range(n + 1):
        i = (k0 + j) % n
        if flags[i] and j < n:
            cur.append(samples[i])
        elif cur:
            runs.append(cur)
            cur = []
    keep = []
    for r in runs:
        length = sum(np.linalg.norm(b[0] - a[0]) for a, b in zip(r[:-1], r[1:]))
        if length >= min_len:
            keep.append(r)
    return keep


def corners(run, angle_deg=18.0):
    """A run's points to keep: its ends and wherever it turns by more than angle_deg over 0.3 m."""
    P = np.array([s[0] for s in run])
    keep = [0]
    for i in range(1, len(P) - 1):
        a = unit(P[i] - P[max(0, i - 3)])
        b = unit(P[min(len(P) - 1, i + 3)] - P[i])
        if math.degrees(math.acos(max(-1, min(1, float(a @ b))))) > angle_deg and i - keep[-1] > 3:
            keep.append(i)
    keep.append(len(P) - 1)
    return keep


def posts_along(run, max_span=POST_MAX):
    """Post indices of a run: its corners, and between them evenly at most max_span apart."""
    P = np.array([s[0] for s in run])
    s = arclength(P)
    ks = corners(run)
    out = []
    for a, b in zip(ks[:-1], ks[1:]):
        m = max(1, int(math.ceil((s[b] - s[a]) / max_span - 1e-6)))
        for j in range(m):
            out.append(int(np.searchsorted(s, s[a] + (s[b] - s[a]) * j / m)))
    out.append(ks[-1])
    return sorted(set(out))


def merge_runs(rails, tol=0.35):
    """Runs whose ends meet (within tol, at the same base height) joined into one, the joint's two posts one."""
    out = list(rails)

    def meet(p, q):
        return math.hypot(p[0] - q[0], p[2] - q[2]) < tol and abs(p[1] - q[1]) < 0.08

    joined = True
    while joined:
        joined = False
        for i in range(len(out)):
            for j in range(len(out)):
                if i == j:
                    continue
                a, b = out[i]["pts"], out[j]["pts"]
                if meet(a[-1], b[0]):
                    new = a + b[1:]
                elif meet(a[-1], b[-1]):
                    new = a + b[::-1][1:]
                elif meet(a[0], b[0]):
                    new = a[::-1] + b[1:]
                else:
                    continue
                out[i] = {"kind": out[i]["kind"], "pts": new}
                del out[j]
                joined = True
                break
            if joined:
                break
    return out


# ---- the build -----------------------------------------------------------------------------------------------------

def load_osm():
    data = json.loads(OSM.read_text())
    ways = {e["id"]: e for e in data["elements"] if e["type"] == "way"}
    nodes = {e["id"]: e for e in data["elements"] if e["type"] == "node"}
    return data, ways, nodes


def way_pts(g, way):
    return np.array([g.osm_to_slab(q["lat"], q["lon"]) for q in way["geometry"]])


def clip_to_slab(g, P, margin=3.0):
    """The parts of a polyline on the slab (a few metres past its edge, so a mask reaches the edge)."""
    r = box(-g.W / 2 - margin, -g.D / 2 - margin, g.W / 2 + margin, g.D / 2 + margin)
    c = LineString(P).intersection(r)
    parts = [c] if c.geom_type == "LineString" else list(getattr(c, "geoms", []))
    return [np.array(q.coords) for q in parts if q.length > 1]


def build(plan=None):
    g = Ground()
    data, ways, nodes = load_osm()
    solve = json.loads(SOLVE.read_text())
    V = np.array(to_slab(*VANTAGE, g.centre, g.up))
    eye = solve["vantage"]["eye_m_ahd"]
    gv = g(*V)
    log(f"vantage x {V[0]:.2f}, z {V[1]:.2f}; ground {gv:.2f}, eye {eye:.2f}")

    walk = way_pts(g, ways[BOARDWALK])
    steps = way_pts(g, ways[STEPS])
    conn = way_pts(g, ways[CONNECTOR])
    vp = nodes[VIEWPOINT]
    N2 = np.array(g.osm_to_slab(vp["lat"], vp["lon"]))
    foot = walk[0]
    log(f"OSM: the steps' foot x {foot[0]:.2f}, z {foot[1]:.2f} ({np.linalg.norm(foot - V):.2f} m from the vantage); "
        f"the viewpoint x {N2[0]:.2f}, z {N2[1]:.2f}")

    # ---- bay 1: round his spot, along the boardwalk's first leg (bearing 214), its rail 0.55 m in front of him
    u1 = g.bearing(214.0)
    n1 = np.array([-u1[1], u1[0]])            # the left of travel south: west, toward the brink and his view
    sight = g.bearing(292.85)
    off = math.degrees(math.acos(float(unit(sight) @ n1)))
    WP1 = 0.9
    Y1 = round(gv + 0.17, 3)
    origin1 = V + n1 * (0.55 - WP1)           # the bay's centreline: WP1 inside its rail edge, the rail's edge 0.55 m out
    b1 = bay("bay at the steps' foot", g, origin1, u1, -3.0, 9.0, WP1, 2.6, Y1, taper=(WALK_W - WP1, 2.5))
    log(f"bay 1: level {Y1:.2f} ({Y1 - gv:+.2f} over the ground at the vantage, the eye {eye - Y1:.2f} over the deck); "
        f"his sight {off:.1f} degrees off the rail's normal; from {b1.s0:.2f} to {b1.s0 + b1.s[-1]:.2f} m along, "
        f"{(b1.wp + b1.wm).min():.2f} to {(b1.wp + b1.wm).max():.2f} m wide")
    # the width at his spot
    k = int(np.argmin(np.abs(b1.s + b1.s0)))
    log(f"bay 1 at the vantage: {b1.wp[k] + b1.wm[k]:.2f} m wide, {b1.wm[k] + (WP1 - 0.55):.2f} m of it behind him")

    # ---- the viewpoint's frame: the eastward leg's direction there
    iv = int(np.argmin(np.linalg.norm(walk - N2, axis=1)))
    u2 = unit(walk[iv + 1] - N2)
    n2 = np.array([-u2[1], u2[0]])            # the left of travel east: south, the sea
    S2A, S2B, WP2, WM2 = -4.0, 1.5, 2.8, 1.4

    # ---- the boardwalk south from bay 1 to bay 2: from bay 1's south end (its rail edge continuous) to bay 2's north
    # side, square to each, and straight between: OSM's two nodes between lie within 2 m of the straight line (its
    # tracing's own error), and through them the deck swerved in an S
    e1 = b1.P[-1]
    start = e1 + n1 * (WP1 - WALK_W / 2)                 # flush with bay 1's rail edge
    arrive_s = 0.4                                       # where it meets bay 2's north side, along u2
    end = N2 + u2 * arrive_s - n2 * WM2
    dl = unit(end - start)
    off = [abs(float(dl[0] * (p - start)[1] - dl[1] * (p - start)[0])) for p in walk[1:iv] if (p - start) @ u1 > 3.0 and (p - end) @ n2 < -3.0]
    log(f"the walk to the viewpoint: OSM's nodes between {max(off):.2f} m at most off the straight line")
    P2 = np.array([start, start + u1 * 1.0, start + u1 * 3.0, end - n2 * 3.0, end - n2 * 1.0, end])
    P2 = resample(chaikin(P2, 3), 1.0)

    # ---- the boardwalk east from bay 2's east side (seaward of its middle), on past the cut. OSM's line here runs
    # along a bank (the ground across it falls 0.7 m in 1.9 m, rising 1.5 m in its first 8 m east of the viewpoint);
    # 3.5 m seaward the clifftop is level and still 8 m from the brink, so the line is moved there first, then fitted
    leave = N2 + u2 * S2B + n2 * 1.5
    rest = [p + n2 * EAST_SHIFT for p in walk[iv + 1:] if (p - leave) @ u2 > 4.0]
    P4 = np.array([leave, leave + u2 * 1.0, leave + u2 * 3.0, *rest])
    P4 = clip_to_slab(g, resample(chaikin(P4, 3), 1.0), margin=4.0)[0]
    P4 = fit_line(g, P4, WALK_W, -2.0, 2.0, hold=(3.0, None), sigma=10.0)

    # ---- bay 2, the viewpoint: level with the highest of what it, the walk arriving and the walk leaving ask for
    under2 = [g(*(N2 + u2 * s + n2 * t)) for s in np.arange(S2A, S2B + 1e-9, 0.25) for t in np.arange(-WM2, WP2 + 1e-9, 0.25)]
    free2 = level_heights(Deck("(boardwalk to the viewpoint, free)", "walk", BOARDWALK, P2, WALK_W / 2, WALK_W / 2, t0=u1, t1=n2), g, quiet=True)
    free4 = level_heights(Deck("(boardwalk east, free)", "walk", BOARDWALK, P4, WALK_W / 2, WALK_W / 2, t0=u2), g, quiet=True)
    Y2 = round(max(float(np.percentile(under2, 97)) + CLEAR, float(free2.y[-1]), float(free4.y[0])), 3)
    b2 = bay("bay at the viewpoint", g, N2, u2, S2A, S2B, WP2, WM2, Y2, step=0.5)
    log(f"bay 2: level {Y2:.2f} (its own {np.percentile(under2, 97) + CLEAR:.2f}, the walks' {free2.y[-1]:.2f} and "
        f"{free4.y[0]:.2f}), ground under it {min(under2):.2f} to {max(under2):.2f}; "
        f"{b2.s[-1]:.2f} m along, {(b2.wp + b2.wm).min():.2f} to {(b2.wp + b2.wm).max():.2f} m wide")
    walk2 = level_heights(Deck("boardwalk to the viewpoint", "walk", BOARDWALK, P2, WALK_W / 2, WALK_W / 2, t0=u1, t1=n2), g, pin0=Y1, pin1=Y2)
    walk4 = level_heights(Deck("boardwalk east along the brink", "walk", BOARDWALK, P4, WALK_W / 2, WALK_W / 2, t0=u2), g, pin0=Y2)

    # ---- the connector inland from the east leg: from the east leg's landward edge, square to it, to the asphalt path;
    # where they meet, the higher of the two decks' asks (the east leg lifted round it if the connector asks more)
    line4 = LineString(walk4.P)
    s_join = line4.project(Point(*conn[0]))
    i4 = int(np.searchsorted(walk4.s, s_join))
    p4, t4 = walk4.P[i4], walk4.T[i4]
    nn4 = np.array([-t4[1], t4[0]])
    cstart = p4 - nn4 * (WALK_W / 2)                     # its landward (right) edge
    P5 = np.array([cstart, cstart - nn4 * 1.0, cstart - nn4 * 3.0, *conn[1:]])
    P5 = resample(chaikin(P5, 3), 1.0)
    free5 = level_heights(Deck("(connector, free)", "walk", CONNECTOR, P5, CONNECTOR_W / 2, CONNECTOR_W / 2, t0=-nn4), g, quiet=True, grade=RAMP)
    J = max(float(walk4.y[i4]), float(free5.y[0]))
    if J > walk4.y[i4] + 1e-3:
        lift = J - walk4.y[i4]
        walk4.y = walk4.y + lift * np.cos(np.clip((walk4.s - walk4.s[i4]) / 8.0, -1, 1) * math.pi / 2) ** 2
        log(f"the east leg lifted {lift:.2f} m where the connector meets it, eased over 8 m either side")
    walk5 = level_heights(Deck("boardwalk inland to the path", "walk", CONNECTOR, P5, CONNECTOR_W / 2, CONNECTOR_W / 2, t0=-nn4), g, pin0=J, grade=RAMP)

    # ---- the steps: from the path at the top down to bay 1's landward side, a metre south of his spot, square to it
    s_land = 1.0 - b1.s0
    i1 = int(np.argmin(np.abs(b1.s - s_land)))
    land = b1.P[i1] - n1 * (b1.wm[i1] - 0.35)            # (its foot 0.35 m onto the bay: the bay's cut edge is slanted)
    top = steps[0]
    turn = steps[1]
    Ps = np.array([land, land - n1 * 1.0, land - n1 * 2.5, turn, top])
    Ps = resample(chaikin(Ps, 2), 0.25)
    flight = Deck("steps down from the path", "steps", STEPS, Ps, STEPS_W / 2, STEPS_W / 2, t0=-n1)
    flight.treads = stair_treads(flight, g, Y1)
    log(f"steps: {len(flight.treads)} treads (OSM: {ways[STEPS]['tags'].get('step_count')} steps), "
        f"{flight.treads[0][2]:.2f} to {flight.treads[-1][2]:.2f} m; the path at their top {g(*top):.2f}")

    decks = [b1, walk2, b2, walk4, walk5, flight]
    for d in decks:
        if d.y is None:
            d.y = np.array([d.y_at(*p) for p in d.P])

    # ---- the paths (the side path's first node is on the eastward leg as OSM has it: carried to the leg as moved)
    path_list = []
    for wid in (MAIN_PATH, SIDE_PATH):
        pts = way_pts(g, ways[wid])
        if wid == SIDE_PATH:
            q = LineString(walk4.P).interpolate(LineString(walk4.P).project(Point(*pts[0])))
            pts = np.array([[q.x, q.y], *pts])
        for part in clip_to_slab(g, pts):
            path_list.append({"way": wid, "surface": ways[wid]["tags"].get("surface"), "width": PATH_W[wid], "pts": resample(part, 1.0)})
    path_polys = [LineString(p["pts"]).buffer(p["width"] / 2, cap_style="flat") for p in path_list]

    # ---- rails and kerbs round each deck
    polys = [d.polygon() for d in decks]

    def seaward(p, o, y):
        g0 = g(*p)
        return min(g(*(p + o * t)) for t in np.arange(1.0, 18.0, 0.5)) < g0 - 2.0

    def wanted(p, o, y):
        return seaward(p, o, y) or (y - g(*(p + o * 0.4)) > 0.3)

    rails, kerbs = [], []
    for k, d in enumerate(decks):
        others = [polys[j] for j in range(len(decks)) if j != k] + path_polys
        if d.kind == "steps":
            continue
        samples = walk_outline(d, others, g, wanted)
        for run in runs_of(samples, "rail"):
            idx = posts_along(run)
            rails.append({"kind": "balustrade", "pts": [[run[i][0][0], run[i][2], run[i][0][1], run[i][2] + RAIL_H] for i in idx]})
        for run in runs_of(samples, "kerb", min_len=0.6):
            idx = posts_along(run, 1.5)
            kerbs.append({"pts": [[run[i][0][0], run[i][2], run[i][0][1]] for i in idx]})
    # a balustrade that runs on from one deck onto the next (a bay into its walk) is one run, its joint one post
    rails = merge_runs(rails)
    # the steps' handrails: both sides along the flight, the rail 0.9 m over the nosings' line
    nos_s = [t[0] for t in flight.treads] + [flight.treads[-1][1]]
    nos_y = [t[2] for t in flight.treads] + [flight.treads[-1][2]]
    L, R = flight.edges()
    for side, E in ((1, L), (-1, R)):
        Ein = E - flight.N * side * (RAIL_IN + 0.02)
        sE = flight.s
        a, b = 0.6, sE[-1] - 0.15
        m = max(1, int(math.ceil((b - a) / 1.8)))
        pts = []
        for j in range(m + 1):
            s = a + (b - a) * j / m
            x = float(np.interp(s, sE, Ein[:, 0]))
            z = float(np.interp(s, sE, Ein[:, 1]))
            base = flight.y_at(*flight.P[int(np.searchsorted(sE, s))])
            pts.append([x, base, z, float(np.interp(s, nos_s, nos_y)) + HANDRAIL_H])
        rails.append({"kind": "handrail", "pts": pts})

    # ---- piles and bearers under decks that stand off the ground
    piles, bearers = [], []
    for d in decks:
        if d.kind == "steps":
            continue
        span = 2.4
        for s in np.arange(0.6, d.s[-1] - 0.3, span):
            i = int(np.searchsorted(d.s, s))
            p, nrm, y = d.P[i], d.N[i], float(d.y[i])
            across = [d.wp[i] - 0.12, -(d.wm[i] - 0.12)]
            if d.kind == "bay":
                width = d.wp[i] + d.wm[i]
                across = list(np.linspace(d.wp[i] - 0.12, -(d.wm[i] - 0.12), max(2, int(math.ceil(width / 2.0)) + 1)))
            row = []
            for t in across:
                q = p + nrm * t
                gq = g(*q)
                if y - gq > 0.25:
                    row.append([round(float(q[0]), 3), round(float(q[1]), 3), round(y - 0.2, 3), round(gq - 0.3, 3)])
            if row:
                piles += row
                a_, b_ = p + nrm * d.wp[i], p - nrm * d.wm[i]
                bearers.append([round(float(a_[0]), 3), round(float(a_[1]), 3), round(float(b_[0]), 3), round(float(b_[1]), 3), round(y - 0.2, 3)])

    # ---- the people
    people = place_people(g, V, b1, b2, walk4, flight, n1, u1, n2, u2, N2)
    for q in people:
        if q["where"] != "steps":
            dv = math.hypot(q["x"] - V[0], q["z"] - V[1])
            assert dv >= 1.3, f"{q['fig']} {dv:.2f} m from the vantage"

    # ---- the walkers
    walkers = plan_walkers(g, V, b1, walk2, b2, walk4, walk5, flight, path_list, n1, u1, n2, u2, N2, people)

    # ---- checks: no deck under the ground, his spot on bay 1
    worst = []
    for d in decks:
        if d.kind == "steps":
            continue
        L, R = d.edges()
        for i in range(len(d.P)):
            for t in np.linspace(0, 1, 7):
                q = L[i] * (1 - t) + R[i] * t
                worst.append((float(g(*q) - d.y[i]), d.name))
    w = max(worst)
    log(f"the highest ground under any deck: {w[0]:+.3f} m against its top ({w[1]})")
    assert w[0] < 0.0, "a deck lies under the ground"
    assert b1.polygon().contains(Point(*V)), "his spot is not on bay 1"

    r = lambda v: round(float(v), 3)
    out = {
        "$comment": "Written by pipeline/australia_lookout.py; do not edit by hand. Its docstring is the manual.",
        "source": {
            "file": str(OSM.relative_to(paths.REPO_ROOT)),
            "ways": [BOARDWALK, CONNECTOR, STEPS, MAIN_PATH, SIDE_PATH],
            "licence": "Open Database License 1.0 (ODbL)",
            "notice": "© OpenStreetMap contributors",
            "osm_base": data.get("osm3s", {}).get("timestamp_osm_base"),
            "sha256": hashlib.sha256(OSM.read_bytes()).hexdigest(),
        },
        "frame": "the lookout cut (heights.json): metres, x across, z along (its -z the up bearing 40), y metres AHD",
        "vantage": [r(V[0]), r(eye), r(V[1])],
        "levels": {"bay1": Y1, "bay2": Y2},
        "decks": [],
        "rails": [{"kind": q["kind"], "pts": [[r(v) for v in p] for p in q["pts"]]} for q in rails],
        "kerbs": [{"pts": [[r(v) for v in p] for p in q["pts"]]} for q in kerbs],
        "piles": piles,
        "bearers": bearers,
        "paths": [{"way": p["way"], "surface": p["surface"], "width": p["width"], "pts": [[r(a), r(b)] for a, b in p["pts"]]} for p in path_list],
        "people": people,
        "walkers": walkers,
    }
    for d in decks:
        L, R = d.edges()
        e = {"name": d.name, "kind": d.kind, "way": d.way, "pts": [[r(a), r(b)] for a, b in d.P], "y": [r(v) for v in d.y],
             "le": [[r(a), r(b)] for a, b in L], "re": [[r(a), r(b)] for a, b in R]}
        if d.treads is not None:
            e["treads"] = [[r(a), r(b), r(c)] for a, b, c in d.treads]
        out["decks"].append(e)
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    log(f"wrote {OUT.relative_to(paths.REPO_ROOT)}: {len(decks)} decks, {len(rails)} rails "
        f"({sum(len(q['pts']) for q in rails)} posts), {len(kerbs)} kerbs, {len(piles)} piles, {len(path_list)} paths, "
        f"{len(people)} people; {OUT.stat().st_size // 1024} KB")
    if plan:
        draw_plan(g, decks, rails, kerbs, path_list, people, piles, V, Path(plan))


# ---- the people ------------------------------------------------------------------------------------------------------

def place_people(g, V, b1, b2, walk4, flight, n1, u1, n2, u2, N2):
    """Eight tourists (the docstring, THE PEOPLE). Clothes in sRGB; skin 0 (fair) to 1 (dark); hair codes as the
    crowd's (0 black to 0.33 brown, to 0.66 fair, to 1 grey; 2 bald)."""

    def facing_stacks(p, turn=0.0):
        d = np.array(STACKS) - p
        a = math.atan2(d[0], d[1]) + math.radians(turn)
        return a

    def facing(p, bearing_deg):
        d = g.bearing(bearing_deg)
        return math.atan2(d[0], d[1])

    def on(deck, p):
        return deck.y_at(*p)

    spots = []

    def add(fig, where, p, yaw, look, deck, scale=1.0):
        # (fig names the old crowd's figure and its pose; the figure is now australia_people.py's of that name)
        p = np.asarray(p, dtype=float)
        body, pose = fig.rsplit("-", 1)
        name = {"w35": "s-w35", "m40": "s-m40", "m22": "s-m22", "w22": "s-w22", "m60": "s-m60", "w55": "s-w55"}[body]
        if where == "boardwalk":
            name = "s-m40b"
        if where == "steps":
            return  # she walks now (plan_walkers)
        spots.append({"fig": name, "pose": pose, "where": where, "x": round(float(p[0]), 3), "y": round(float(on(deck, p)), 3),
                      "z": round(float(p[1]), 3), "yaw": round(float(yaw), 4)})

    # bay 1: south of his spot along the rail (its rail edge 0.55 m out from the vantage along n1)
    pa = V + u1 * 3.0 + n1 * 0.22
    add("w35-phone", "bay 1", pa, facing_stacks(pa, 4), {"top": "#f1efe9", "shirt": "#f1efe9", "hem": "legs", "legs": "#3d4f6e",
        "shoes": "#e9e6df", "hair": 0.28, "skin": 0.22, "glasses": True}, b1, 1.03)
    pb = V + u1 * 5.2 + n1 * 0.25
    add("m40-rest", "bay 1", pb, facing_stacks(pb, -10), {"top": "#2c3a52", "shirt": "#2c3a52", "hem": "legs", "legs": "#b9ac8f",
        "shoes": "#5a4a3c", "hair": 0.12, "skin": 0.35, "cap": "#1c1c1e"}, b1)
    # bay 2: along its seaward rails (its west end at S2A -4.0, its seaward edge 2.8 out along n2)
    pd = N2 + u2 * -3.62 + n2 * 0.55
    add("m22-phone", "bay 2", pd, facing_stacks(pd, 0), {"top": "#6d7a4f", "shirt": "#e8e4da", "hem": "legs", "legs": "#2d3442",
        "shoes": "#efefea", "hair": 0.05, "skin": 0.62}, b2)
    pe = N2 + u2 * -3.6 + n2 * 1.35
    add("w22-rest", "bay 2", pe, facing_stacks(pe, 18), {"top": "#d9b9a6", "shirt": "#d9b9a6", "hem": "legs", "legs": "#4f6386",
        "shoes": "#f2f0ea", "hair": 0.5, "skin": 0.15, "glasses": True, "shorts": True}, b2, 1.03)
    pf = N2 + u2 * -1.6 + n2 * 2.42
    add("m60-rest", "bay 2", pf, facing(pf, 250), {"top": "#9aa7b7", "shirt": "#f2f0ef", "hem": "legs", "legs": "#55504a",
        "shoes": "#2b2a28", "hair": 0.9, "skin": 0.2, "cap": "#e8dcc0"}, b2)
    pg = N2 + u2 * -0.6 + n2 * 2.42
    add("w55-phone", "bay 2", pg, facing(pg, 262), {"top": "#a02f2e", "shirt": "#a02f2e", "hem": "legs", "legs": "#1b1c20",
        "shoes": "#3a3633", "hair": 0.6, "skin": 0.1, "glasses": True}, b2, 1.04)
    # on the steps, coming down, eight treads up
    t = flight.treads[min(7, len(flight.treads) - 1)]
    s_mid = (t[0] + t[1]) / 2
    i = int(np.searchsorted(flight.s, s_mid))
    ph = flight.P[i] + flight.N[i] * 0.3
    down = -flight.T[i]
    add("w35-rest", "steps", ph, math.atan2(down[0], down[1]), {"top": "#f4f1ea", "shirt": "#f4f1ea", "hem": "legs", "legs": "#c9bfa9",
        "shoes": "#bfa58a", "hair": 0.02, "skin": 0.78, "glasses": True}, flight, 1.04)
    # the eastward leg: one at its seaward rail, 30 m on, looking out over the beach
    s4 = 30.0
    i = int(np.searchsorted(walk4.s, s4))
    pw = walk4.P[i] + walk4.N[i] * (walk4.wp[i] - 0.3)
    add("m40-phone", "boardwalk", pw, facing(pw, 248), {"top": "#1f2124", "shirt": "#1f2124", "hem": "legs", "legs": "#4a5a78",
        "shoes": "#f0f0ec", "hair": 0.18, "skin": 0.45}, walk4)
    return spots


# kept for pipeline/sand_to_sea_people.py (Mallorca's people); Australia's own people come from australia_people.py since 69779165
def subset_people(src, figs, out=PEOPLE_OUT, note="the Australia lookout's tourists copied out by pipeline/australia_lookout.py"):
    """The figures named, copied out of the crowd's HCP2 file into one of their own (people.ts loadPeople reads both):
    `out` the file written (the Australia lookout's by default; pipeline/sand_to_sea_people.py writes Mallorca's), `note`
    what the header's source adds."""
    buf = src.read_bytes()
    if buf[:4] != b"HCP2":
        raise SystemExit(f"{src}: not HCP2")
    n = struct.unpack("<I", buf[4:8])[0]
    head = json.loads(buf[8:8 + n])
    base = 8 + n
    by = {f["name"]: f for f in head["figures"]}
    missing = [f for f in figs if f not in by]
    if missing:
        raise SystemExit(f"{src}: no figures {missing}")
    blob = bytearray()
    sizes = {"position": (6, "vertices"), "normal": (3, "vertices"), "part": (1, "vertices"), "ao": (1, "vertices"),
             "morph": (18, "vertices"), "index": (6, "triangles")}

    def copy(rec):
        out = dict(rec)
        for key, (per, count) in sizes.items():
            nbytes = per * rec[count]
            while len(blob) % 4:
                blob.append(0)
            out[key] = len(blob)
            blob.extend(buf[base + rec[key]:base + rec[key] + nbytes])
        return out

    figures = []
    for name in figs:
        f = dict(by[name])
        f["levels"] = {lv: copy(rec) for lv, rec in f["levels"].items()}
        figures.append(f)
    poses = sorted({by[f]["pose"] for f in figs})
    far = {p: copy(head["far"][p]) for p in poses}
    newhead = {k: v for k, v in head.items() if k not in ("figures", "far")}
    newhead["source"] = head["source"] + "; " + note
    newhead["figures"] = figures
    newhead["far"] = far
    hb = json.dumps(newhead, separators=(",", ":")).encode()
    while (8 + len(hb)) % 4:
        hb += b" "
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(b"HCP2" + struct.pack("<I", len(hb)) + hb + bytes(blob))
    log(f"wrote {out.relative_to(paths.REPO_ROOT)}: {len(figures)} figures, {out.stat().st_size // 1024} KB")


# ---- the walkers -----------------------------------------------------------------------------------------------------
# (Jack, November 5: "It wasn't abandoned when I was there"; "having the exact spot where people actually take
# pictures here")
WALK_SPEED = {"stroll": 1.12, "walk": 1.3}
# a walker's centre on the steps: this far off the flight's centreline to its north side (the side away from his
# spot: the flight's foot is 1.04 m from his eye's point, its south edge 0.39 m), so no walker comes within CLEAR_V of it
STEPS_SIDE = 0.42
CLEAR_V = 1.3


SIDE_FADE = (2.5, 2.0)


def side_fade(s, lo, hi):
    """a walker's side offset's share at arc s: none from SIDE_FADE[0] before the steps' first tread to as far past
    their last, whole SIDE_FADE[1] further on (lookout-people.ts sideFade)"""
    s = np.asarray(s, dtype=float)
    d = np.maximum(np.maximum(lo - SIDE_FADE[0] - s, s - hi - SIDE_FADE[0]), 0.0)
    return np.clip(d / SIDE_FADE[1], 0, 1)


def plan_walkers(g, V, b1, walk2, b2, walk4, walk5, flight, path_list, n1, u1, n2, u2, N2, statics):
    """The routes the walkers loop (the docstring, THE WALKERS): polylines with each point's deck height (None on the
    ground: the island reads its own), the treads' spans, the stops, and the parties that walk them."""
    main = np.asarray([p for p in path_list if p["way"] == MAIN_PATH][0]["pts"], dtype=float)
    side = np.asarray([p for p in path_list if p["way"] == SIDE_PATH][0]["pts"], dtype=float)
    ftop, ffoot = flight.P[-1], flight.P[0]
    k_top = int(np.argmin(np.linalg.norm(main - ftop, axis=1)))
    # the steps down, on their north side, and off them onto bay 1 heading for the viewpoint
    down = flight.P[::-1] + flight.N[::-1] * STEPS_SIDE
    off_foot = ffoot + flight.N[0] * STEPS_SIDE - flight.T[0] * 0.45
    i_land = int(np.argmin(np.linalg.norm(b1.P - off_foot, axis=1)))
    bay1 = [b1.P[i] - b1.N[i] * 0.25 for i in range(i_land + 4, len(b1.P))]
    to_vp = list(walk2.P)
    # bay 2: in at its north side, to a rail spot, out at its east side
    def at2(s, t):
        return N2 + u2 * s + n2 * t
    leave2 = at2(1.5, 1.5)
    # the east leg to the cut's edge, and to the connector inland
    # (on the east leg a little landward of its middle: someone at its seaward rail is passed behind)
    east = [p - n4 * 0.3 for p, n4 in zip(walk4.P, walk4.N) if abs(p[0]) < g.W / 2 + 3]
    j4 = int(np.argmin(np.linalg.norm(walk4.P - walk5.P[0], axis=1)))
    inland = list(walk5.P)
    i_side = int(np.argmin(np.linalg.norm(side - walk5.P[-1], axis=1)))
    k_end = len(main) - 1
    tunnel_in = list(main[:k_top + 1]) + [ftop]

    spots = {
        "bay2 west rail": (at2(-2.7, 2.3), "stacks"),
        "bay2 east rail": (at2(0.65, 2.35), "stacks"),
        "bay2 middle": (at2(-1.1, 1.2), "stacks"),
        "bay1 north rail": (b1.P[-6] + b1.N[-6] * (b1.wp[-6] - 0.35), "stacks"),
    }

    def route(parts):
        pts = []
        for q in parts:
            q = np.atleast_2d(np.asarray(q, dtype=float))
            for p in q:
                if not pts or np.linalg.norm(p - pts[-1]) > 0.05:
                    pts.append(p)
        P = np.array(pts)
        # corners rounded except on the steps (their line is already smooth)
        P = resample(chaikin(P, 2), 1.0)
        return P

    def y_of(P):
        """each point's deck top (the steps' treads; None where it is on the ground)"""
        polys = [(d, d.polygon().buffer(0.05)) for d in (b1, walk2, b2, walk4, walk5, flight)]
        ys = []
        for p in P:
            y = None
            for d, poly in polys:
                if poly.contains(Point(*p)):
                    y = d.y_at(*p)
                    if d.kind == "steps":
                        break
            ys.append(None if y is None else round(float(y), 3))
        return ys

    plans = {
        # from the tunnel down to the viewpoint, a photo at its rail, and on east past the cut
        "tunnel to east": [tunnel_in, down, off_foot, bay1, to_vp, "STOP", leave2, east],
        # from the east, a photo at the viewpoint, back by bay 1, up the steps and off through the tunnel
        "east to tunnel": [east[::-1], leave2, at2(-0.5, 0.8), at2(-2.3, 1.25), "STOP", to_vp[::-1], bay1[::-1], off_foot, down[::-1], tunnel_in[::-1]],
        # the loop: down the steps, a photo at bay 1's north rail, a look from the viewpoint, the east leg to the
        # connector, inland, and back to the tunnel along the paths
        "loop": [tunnel_in, down, off_foot, bay1[:-5], "STOP", bay1[-4:], to_vp, "STOP2", leave2, [p - n4 * 0.3 for p, n4 in zip(walk4.P[:j4 + 1], walk4.N[:j4 + 1])],
                 inland, side[i_side:], main[k_end:k_top - 1:-1], main[k_top::-1]],
    }
    stop_at = {"tunnel to east": ["bay2 east rail"], "east to tunnel": ["bay2 west rail"], "loop": ["bay1 north rail", "bay2 middle"]}

    def facing_stacks(p):
        d = np.array(STACKS) - p
        return math.atan2(d[0], d[1])

    routes = []
    for name, parts in plans.items():
        flat, stops = [], []
        si = 0
        for q in parts:
            if isinstance(q, str):
                spot = spots[stop_at[name][si]]
                si += 1
                flat.append(spot[0])
                stops.append(spot)
            else:
                flat.append(q)
        P = route(flat)
        s = arclength(P)
        line = LineString(P)
        ys = y_of(P)
        # the treads, in this route's arc (a tread's two ends projected onto it)
        tr = []
        Tf, Nf = flight.T, flight.N
        for s0, s1, y in flight.treads:
            a = np.array([np.interp(s0, flight.s, flight.P[:, 0]), np.interp(s0, flight.s, flight.P[:, 1])]) + np.array([np.interp(s0, flight.s, Nf[:, 0]), np.interp(s0, flight.s, Nf[:, 1])]) * STEPS_SIDE
            b = np.array([np.interp(s1, flight.s, flight.P[:, 0]), np.interp(s1, flight.s, flight.P[:, 1])]) + np.array([np.interp(s1, flight.s, Nf[:, 0]), np.interp(s1, flight.s, Nf[:, 1])]) * STEPS_SIDE
            # the far end on the same pass as the near one: the loop passes the top of the steps again on its way back,
            # and projected alone that end took the return (route 2's top tread spanned 133 to 356 m, 222 m of it at the
            # landing's height, so its walker went 2 m over the ground path; November 6)
            ra = line.project(Point(*a))
            w0 = max(0.0, ra - 12.0)
            rb = w0 + substring(line, w0, min(line.length, ra + 12.0)).project(Point(*b))
            if line.distance(Point(*a)) < 0.3 and line.distance(Point(*b)) < 0.3:
                tr.append([round(min(ra, rb), 3), round(max(ra, rb), 3), round(float(y), 3)])
        tr.sort()
        st = []
        for p, kind in stops:
            sp = line.project(Point(*p))
            st.append({"s": round(sp, 2), "yaw": round(facing_stacks(np.asarray(p)), 4)})
        # clearance from his spot and from the people standing
        dmin = min(float(np.linalg.norm(p - V)) for p in P)
        assert dmin >= CLEAR_V + 0.1, f"route {name} {dmin:.2f} m from the vantage"
        assert min(min(float(np.hypot(p[0] - q["x"], p[1] - q["z"])) for q in statics) for p in P) > 0.6, f"route {name} through someone standing"
        ds = min(min(float(np.hypot(p[0] - q["x"], p[1] - q["z"])) for q in statics) for p in P)
        log(f"walkers: route '{name}' {s[-1]:.0f} m, {len(tr)} treads, stops at {[x['s'] for x in st]}; "
            f"{dmin:.2f} m from his spot at the nearest, {ds:.2f} m from anyone standing")
        routes.append({"name": name, "pts": [[round(float(a), 3), round(float(b), 3), y] for (a, b), y in zip(P, ys)],
                       "treads": tr, "stops": st})
    idx = {r["name"]: i for i, r in enumerate(routes)}
    # the parties: who walks which route, how fast, how often (each loops its route every `period` seconds, from
    # `start` into the loop; out of sight at the cut's edges between), side by side (`side`: metres to the left of
    # the route; on the steps every walker keeps to their north side), what each does at each stop
    parties = [
        {"figs": ["w-m30", "w-w30"], "route": idx["tunnel to east"], "speed": WALK_SPEED["stroll"], "side": [0.3, -0.3], "lag": [0.0, 0.9],
         "period": 440, "start": 120, "acts": [["look"], ["photo"]], "hold": [9.0]},
        {"figs": ["w-w45"], "route": idx["east to tunnel"], "speed": WALK_SPEED["walk"], "side": [0.15], "lag": [0.0],
         "period": 440, "start": 330, "acts": [["photo"]], "hold": [6.5]},
        {"figs": ["w-m50"], "route": idx["loop"], "speed": WALK_SPEED["walk"], "side": [-0.1], "lag": [0.0],
         "period": 520, "start": 40, "acts": [["photo", "look"]], "hold": [6.0, 4.0]},
        {"figs": ["w-w25"], "route": idx["tunnel to east"], "speed": WALK_SPEED["walk"], "side": [0.1], "lag": [0.0],
         "period": 440, "start": 340, "acts": [["photo"]], "hold": [5.5]},
    ]
    # the side offsets keep clear of his spot too
    for q in parties:
        r = routes[q["route"]]
        P = np.array([[a, b] for a, b, _ in r["pts"]])
        T, N = frames(P)
        s_r = arclength(P)
        lo, hi = (min(t[0] for t in r["treads"]), max(t[1] for t in r["treads"])) if r["treads"] else (1e9, -1e9)
        far = side_fade(s_r, lo, hi)
        for o in q["side"]:
            # (on the steps and SIDE_FADE either side of them every walker keeps to the route's own line)
            Q = P + N * (o * far)[:, None]
            d = float(np.min(np.linalg.norm(Q - V, axis=1)))
            assert d >= CLEAR_V, f"a walker {d:.2f} m from the vantage"
    return {"routes": routes, "parties": parties, "steps_foot": [round(float(ffoot[0]), 3), round(float(ffoot[1]), 3)]}


def draw_plan(g, decks, rails, kerbs, path_list, people, piles, V, out, x0=335.0, x1=470.0, z0=-140.0, z1=-58.0, ppm=10.0):
    from PIL import Image, ImageDraw
    w, h = int((x1 - x0) * ppm), int((z1 - z0) * ppm)
    xs = x0 + (np.arange(w) + 0.5) / ppm
    zs = z0 + (np.arange(h) + 0.5) / ppm
    H = np.array([[g(x, z) for x in xs[::2]] for z in zs[::2]])
    gy, gx = np.gradient(H, 2 / ppm)
    shade = np.clip(0.75 - 0.6 * (gx * 0.6 - gy * 0.6) / np.sqrt(1 + gx * gx + gy * gy), 0, 1)
    band = (np.floor(H / 0.5) % 2) * 0.05
    img = Image.fromarray(((shade * 0.9 + band) * 255).clip(0, 255).astype(np.uint8)).resize((w, h)).convert("RGB")
    dr = ImageDraw.Draw(img)
    P = lambda x, z: ((x - x0) * ppm, (z - z0) * ppm)
    for p in path_list:
        poly = LineString(p["pts"]).buffer(p["width"] / 2, cap_style="flat")
        dr.polygon([P(*c) for c in poly.exterior.coords], fill=(225, 214, 190))
    for d in decks:
        poly = d.polygon()
        dr.polygon([P(*c) for c in poly.exterior.coords], fill=(150, 130, 105) if d.kind != "steps" else (120, 100, 80), outline=(60, 50, 40))
        if d.treads:
            for s0, _, _ in d.treads:
                i = int(np.searchsorted(d.s, s0))
                i = min(i, len(d.P) - 1)
                L, R = d.edges()
                dr.line([P(*L[i]), P(*R[i])], fill=(60, 50, 40))
    for k in kerbs:
        dr.line([P(p[0], p[2]) for p in k["pts"]], fill=(200, 160, 40), width=2)
    for q in rails:
        dr.line([P(p[0], p[2]) for p in q["pts"]], fill=(30, 30, 30), width=2)  # [x, base, z, top]
        for p in q["pts"]:
            x, y = P(p[0], p[2])
            dr.rectangle([x - 2, y - 2, x + 2, y + 2], fill=(0, 0, 0))
    for p in piles:
        x, y = P(p[0], p[1])
        dr.rectangle([x - 1, y - 1, x + 1, y + 1], fill=(90, 60, 30))
    for q in people:
        x, y = P(q["x"], q["z"])
        dr.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(200, 40, 40))
        dr.line([x, y, x + 8 * math.sin(q["yaw"]), y + 8 * math.cos(q["yaw"])], fill=(200, 40, 40), width=2)
    x, y = P(*V)
    dr.ellipse([x - 4, y - 4, x + 4, y + 4], outline=(0, 160, 255), width=2)
    s = g.bearing(292.85)
    dr.line([x, y, x + 40 * s[0], y + 40 * s[1]], fill=(0, 160, 255), width=1)
    img.save(out)
    log(f"plan: {out}")


# ---- filing the extract ----------------------------------------------------------------------------------------------

def import_osm(raw):
    """Files an Overpass reply (JSON, `out geom`) as the cache with its header, as the Wentworth Falls extract is."""
    raw = Path(raw)
    data = json.loads(raw.read_text())
    fetched = datetime.fromtimestamp(raw.stat().st_mtime, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = json.dumps(data["elements"], separators=(",", ":")).encode()
    out = {
        "url": "https://overpass-api.de/api/interpreter",
        "query": None,
        "query_note": ("The request's text was not kept: the extract was fetched by the orchestrating thread on 5 November "
                       "2026 (US Central) with `out geom` round the Twelve Apostles' visitor area; it holds every element "
                       "below as Overpass returned them. australia_lookout.py uses the ways it names."),
        "fetched_at": fetched,
        "licence": "Open Database License 1.0 (ODbL)",
        "licence_url": "https://www.openstreetmap.org/copyright",
        "notice": "© OpenStreetMap contributors",
        "sha256": hashlib.sha256(body).hexdigest(),
        "osm3s": data.get("osm3s"),
        "elements": data["elements"],
    }
    OSM.parent.mkdir(parents=True, exist_ok=True)
    OSM.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    log(f"filed {raw} as {OSM.relative_to(paths.REPO_ROOT)} ({len(data['elements'])} elements, fetched {fetched})")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("--plan", help="draw the corner from above into this PNG")
    p.add_argument("--import-osm", help="file this Overpass reply as the extract, and stop")
    args = p.parse_args(argv)
    if args.import_osm:
        import_osm(args.import_osm)
        return 0
    build(args.plan)
    return 0


if __name__ == "__main__":
    sys.exit(main())
