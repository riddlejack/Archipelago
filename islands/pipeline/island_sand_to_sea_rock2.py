"""Sand to sea, the rock at his tripod with depth (round six, November 23-24, 2026; Jack's note #349 on the photography
film, Slate asset photo-film, item i_acw6fws1k4: seven boxes drawn on his photograph mallorca-20250406-013). `?rock2=1`
only.

    pipeline/.venv/bin/python pipeline/island_sand_to_sea_rock2.py [--photo <3200.webp>] [--debug <dir>]

His words: "look at all these piles of rock everywhere. Like there's just crumbled rock and then it's jagged rock on the
right ... look at the depth of the rock on this cliff ... We need to add depth to these rocks horizontally ... similar to
the Australia process ... even if we have to make some estimations, we can make some solid improvements by increasing
the amount of scree on the rock piles and the jagged rocks".

The method is the Australia lane's (its cliff reshaped from his cover through the solved camera, wallshape.ts and
cliff/wall_map.py): his boxes are cast from his lens onto the measured ground, and his own pixels decide what the
ground there is. Here:

  1. THE CAMERA. His tripod is the descent's last pose (poses.json `tripod`: eye -195.08 177.21 -207.05, aimed at
     142.131 173.976 -191.404, vertical lens 25.744 degrees at the 2000 x 1200 window), which the line-up check holds to
     his frame within 0.4 and 4.1 px at the lamp (BASELINE.md 4). His photograph covers that window, centred: 1,920 of its
     2,129 rows across the lens's height. The boxes were drawn on the film's frame (1920 x 1080, his photograph covering
     it, centred): a box's corner (fx, fy) is photo pixel (fx * 3200, (fy * 1080 + 98.6) / 0.6).
  2. WHERE. Every node of the cape's half-metre window (cape-heights.bin) in the boxes' reach is projected through that
     lens; it is in a box when its pixel falls inside it and his ray reaches it (marched over the same ground, nothing
     behind a crest), off the road (road.json's stations and verges). Each box's weight is then feathered over the
     ground in metres (FEATHER_M, its edge broken by a slow noise), so the stones and the shell thin out instead of
     stopping at a border seen from anywhere else (the orbit, the road).
  3. THE ROCK ITSELF (boxes 7 and 6, the outcrop and the cut face between the hairpins, and the jagged rock standing out
     of box 4): shaped, not covered, as a displaced shell in his photograph's own pixel space (the half-metre window
     samples his steep, grazed face too sparsely to carve: tried first, it gave smooth bulges). Every 4 to 8 px of the box
     (SHELL) a ray is marched onto the measured ground (0.2 m steps, then bisection); the hit is moved along the ground's
     normal by his band-passed log luminance (LUM_GEO px over LUM_L px): where his rock is darker than round it, a
     fissure or the shade under a rib, in (K_DOWN m per unit, at most DOWN_MAX), where lighter, a rib, out (K_UP,
     UP_MAX). The cut face adds his beds (BED_M, BED_OUT: an estimate); the jagged rock only stands out of the ground
     (CRAG_UP). Then the shape is chiselled (chisel(), November 29): cut into cells, each a flat face with its own step
     and a groove between, as his limestone breaks; the outcrop twice, large worn blocks and finer ones on them. The piles
     (boxes 1, 2, 3 and 5) take a thin shell of the same kind, their fines: broken facets PILE_UP m high over the whole
     slope, 74,000 of the shell's 103,000 triangles, drawn without a cast shadow. None of his picture is laid on it as colour (his ruling of November
     24, "use this as a reference point"): it is darkened by its own sky occlusion (AO_K, AO_LIM), worked out from the
     shape. Its weight feathers over EDGE_PX (EDGE_FACE) inside the box, the edge broken by a noise, goes to nothing on
     his sea, sky, light trails and the road verge (SHELL_ROAD), where his rays graze the ground and before a step in
     depth (CELLS_EDGE; the outcrop's silhouette and steps are its own since December 8, SIL_N to EDGE_ON below);
     outside the weight it sinks SINK m under the ground. Where our rock stands in front of his sea,
     or (the outcrop) where his frame has a shrub and ours a steep face, his rock's relief is mirrored across the nearest
     rock edge. The window under the shell is pushed back (PUSH_PERP, at most PUSH_MAX m, never within a metre of the
     road) so the ground does not show through the fissures: cb/cape-heights-rock2.bin, the same grid and quantisation as
     cape-heights.bin, which def.ts fetches in place of the first under ?rock2=1. The shell is cb/rock2-shell.bin
     (float32 xyz, then uint8 shade a vertex (200 = 1), uint8 weight a vertex (255 = all rock), padded to 4 bytes, uint32
     triangles), drawn by rock2.ts in a limestone of its own. Made for his tripod; from elsewhere it is the ground's own
     shape with his relief on it. No overhangs: his overhangs are steps.
  4. THE STONES, as the scree's caller's stones (scree-core.ts ScreeExtra: drawn, lit, shaded, seated and tiled with the
     field's own; scree.ts draws them), where his pixel is stone (brightness, blurred two pixels, over 45 of 255; under
     20 a shrub or its shadow):
       piles (boxes 1, 2, 3 and 5, the slopes under the hairpins): his "crumbled rock", broken limestone 0.2 to 0.7 m
         (half-sizes; 0.13 at first; November 29, a quarter as many and none under 0.2 for the frame time: the pile's fines
         are the shell's, PILE_UP below, and these its blocks), PILE_DENS a square metre
         where his pixel is all stone, smaller and fewer toward the feathered edge, lying with the slope;
       crags (box 4, the jagged rock on the right): blocks of 0.35 to 1.6 m, CRAG_DENS a square metre, more on the
         steep, overlapping and half buried, over a fill of 0.15 to 0.5 m, in the karst's neutral grey (GREY);
       rubble (box 7's foot and edges, and the cut face's foot): the same blocks and fill, only where the ground is
         gentler than FOOT_SLOPE degrees or near the box's edge, where what falls off the rock lies.
     THE RETAINING WALL (November 30; Jack, flying the island, on the bend at the right: "I think it was solid stone ...
     on that right side, the base of the road didn't have this more jagged stone or textured stone coming off of it. It
     was fairly smooth"). His photograph has a mortared wall there, from where the guard rail ends round the bend. The
     survey holds its face as a steep slope a metre or two past the verge: `wall_stations` reads where, his frame's foot
     line reads how deep, `wall_cut` takes the ground that slopes over it back behind the face, before the shell is
     cast; no shell and no stone stand in front of it. rock2-wall.ts draws it from rock2.json `wall`.
  5. OUT. cb/cape-heights-rock2.bin (the pushed window), cb/rock2-shell.bin (the shell), cb/rock2.bin (int16 records, RECORD below) and cb/rock2.json
     (counts, the shell's and window's numbers, sources); rock2.ts and def.ts read them under ?rock2=1. With --debug, the shell and
     the stones over his photograph (his photograph is his: debug images stay in scratch).

Nothing outside his photograph and the survey goes in: OUTWARD.md found no finer survey of the cape, and no openly
licensed scan was needed at 160 to 300 m.
"""
import argparse
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CB = os.path.join(REPO, 'site', 'public', '_islands', 'sand-to-sea', 'cb')
OUT = CB
PHOTO = os.path.join(REPO, 'site', 'public', 'photos', 'mallorca-20250406-013', '3200.webp')

# his tripod (poses.json `tripod`)
EYE = np.array([-195.08, 177.21, -207.05])
TARGET = np.array([142.131, 173.976, -191.404])
FOV = 25.744
PW, PH = 3200, 2129
F_PX = 960.0 / np.tan(np.radians(FOV / 2))  # 1,920 photo rows across the lens
# his seven boxes on the film's frame (Slate item i_acw6fws1k4, the strokes in the order he drew them) and their kinds
BOXES = [
    ([0.4246, 0.7527, 0.501, 0.891], 'pile'), ([0.5141, 0.7553, 0.5985, 0.845], 'pile'),
    ([0.6237, 0.8568, 0.8772, 0.9456], 'pile'), ([0.8919, 0.8056, 0.9982, 0.937], 'crag'),
    ([0.6668, 0.727, 0.8566, 0.8074], 'pile'), ([0.5881, 0.6779, 0.8642, 0.7678], 'face'),
    ([0.1006, 0.7111, 0.3672, 0.9825], 'outcrop'),
]
KINDS = ('pile', 'crag', 'face', 'outcrop')
# the ground searched (world x0, x1, z0, z1): every box's cast falls inside (the probe of November 23: x -42..78,
# z -248..-90)
SEARCH = (-70.0, 105.0, -270.0, -65.0)
FEATHER_M = 4.0        # the boxes' edges, metres (sigma of the blur of each box's ground)
GROW_M = 1.5           # each box's ground grown before the blur
EDGE_NOISE = 0.35      # the slow noise breaking the edge
ROAD_KEEP = (1.2, 3.0)  # metres past the verge: no stone and no carving under the first, all past the second
# the shell (boxes 7 and 6)
# BOXES' index, kind, photo px between its vertices, the box grown for the shell (left, up, right, down, photo px: the
# outcrop on to our cape's seaward edge, wider than his, and down past his box), his light that says rock, pushed or not
EDGE_FACE = 26.0       # (the cut face is 162 px high)
SHELL = ((6, 'outcrop', 4.0, (330, 0, 60, 120), (20.0, 45.0), True), (5, 'face', 5.0, (0, 0, 0, 0), (20.0, 45.0), True),
         (3, 'crag', 6.0, (40, 10, 0, 60), (9.0, 24.0), False),
         (0, 'pile', 4.3, (190, 40, 40, 50), (14.0, 32.0), False), (1, 'pile', 4.3, (40, 40, 170, 50), (14.0, 32.0), False),
         (2, 'pile', 5.2, (270, 70, 420, 205), (14.0, 32.0), False), (4, 'pile', 4.3, (170, 30, 60, 95), (14.0, 32.0), False))
SHELL_STEP = 1.0       # (lab) times each box's own px between its vertices: 8 (30 cm at 165 m, 55 cm at 290 m; 4 px drew 1 to 2 device px triangles from the descent and cost 1.2 to 2 ms with the ground's material; 8 px about 0.25 ms, the same rock to the eye)
LUM_L = 45.0           # photo px: the mean round it his light is read against (1.7 m at 165 m, 3 m at 290 m)
LUM_GEO = 3.5          # photo px: his light read for the shape
GEO_SMOOTH = 0.6       # the shape softened over this many of the shell's vertices (4.8 px of his)
K_DOWN, K_UP = 2.6, 1.2   # metres along the face's normal a unit of his log luminance off its mean
DOWN_MAX, UP_MAX = 1.3, 0.8
AO_K, AO_LIM = 1.7, (0.38, 1.28)   # the shell's own sky occlusion (horizons over its displaced vertices) to this power, about its mean, held
EDGE_PX, EDGE_WOBBLE = 80.0, 30.0   # the shell comes in over this many photo px inside his box, the edge broken by a noise of this many
CELLS_EDGE = (0.3, 1.8)  # vertices from a step in depth (a crest, a silhouette): none of the shell at the first, all at the second
# the outcrop's silhouette and its steps (December 8, the 3D still at his tripod: the half-metre window showed past the
# shell as a smooth blue-grey rim down the cliff's seaward side, and through a slot along a crack at its foot). There a
# ray that misses the ground is no step, nor two hits whose straight line runs through the rock (his ray grazing round
# a rounded edge): a step is one only where that line stands STEP_AIR m in the air (a fin before a crack). Within SIL_N
# vertices of a miss the shell keeps its weight however his ray grazes (all of it to SIL_N, none past SIL_N + 3), so the
# shell is the outline. At a step it keeps its weight too, only going in within STEP_IN vertices of it (it never ends in
# the air); the far side of the step is carried on behind the near side's edge, at its own depth along the near side's
# rays, where that lies in the rock; the window he sees within STEP_PUSH m of a step is set back as under the shell
SIL_N = 8.0
STEP_AIR = 0.3
STEP_IN = 2.5
STEP_PUSH = 1.0
EDGE_ON = 0.15         # (a triangle of it nearly edge on to his eye faces out of the ground, not his eye: seen from the side
                       # it showed the ground through its back)
RUN_STEP = 6.0         # the outcrop's px between vertices of November 29, by which the shell's run of numbers moves on
STEP_M = 2.2           # metres between neighbouring hits: a step
PUSH_W = (0.35, 0.9)   # the shell's weight over which the window is set back (none where the shell lies under the ground)
BED_M, BED_OUT = 1.5, 0.5   # the cut face's beds: metres of height each, metres their lips stand out
# the shape chiselled (November 29): his limestone breaks in blades and blocks with flat faces, where his light read as
# a smooth height drew wax. Each box's height is cut into cells (their spacing along and up his frame in its px), each cell a plane fitted to the height in it (CHISEL of it, the rest the height itself), its own step in or
# out (metres), a groove where two meet (metres, over this many px)
CELL = {'outcrop': (50.0, 92.0), 'face': (34.0, 26.0), 'crag': (32.0, 40.0), 'pile': (14.0, 12.0), 'outcrop2': (22.0, 34.0)}
CHISEL, CELL_STEP, GROOVE, GROOVE_W = 0.88, 0.18, 0.3, 7.0
CUT = {'outcrop': (0.72, 0.2), 'outcrop2': (0.6, 0.16)}   # (his outcrop is worn: larger faces, more of his own light and shade kept in them)
CELL_LEAN = {'outcrop': 0.18, 'outcrop2': -0.1, 'face': 0.0, 'crag': 0.25, 'pile': 0.0}   # (his blades lean right going up)
SCRAP = {'outcrop': 900, 'face': 150, 'crag': 40, 'pile': 120}
# the piles' fines (November 29, the reviewer: "there's just a few rocks on a smooth hill"): under the stones the pile
# itself, the same shell cut into cells of a stone's size (about 0.4 m), each tilted its own way and standing its own
# height over the ground (metres), dark gaps between: his slopes are stone to stone
PILE_UP, PILE_STEP, PILE_TILT, PILE_GROOVE, PILE_GROOVE_W = 0.16, 0.14, 0.1, 0.22, 3.6
EDGE_PILE = 46.0
PILE_TONES = (0.72, 1.4)   # each stone's own tone
CRAG_W = 0.5   # (the jagged rock's weight byte, at most: rock2.ts draws it without the dusk's warmth)
PILE_TONE = 0.92
CRAG_TONE = 0.86   # (his jagged rock on the right is in the dark: 48 72 76 at its brightest fifth)
CRAG_UP, CRAG_BIAS = 1.2, 0.12  # box 4: only out of the ground, its fissures the ground itself
SINK = 0.35            # metres its edge lies under the ground
PUSH_PERP = 1.7        # metres the window is set back behind the face where the shell is whole (past DOWN_MAX)
PUSH_MAX = 5.0         # metres, the most the window goes down
EDGE_MAX = 2.0         # metres: a triangle with a longer edge is left out (his ray grazing, a step in depth)
FACE_ROAD = (0.2, 0.7)
SHELL_ROAD = (0.6, 1.6)  # metres past the verge: no shell under the first (the cut face between the hairpins is
                        # 4 to 5 m across in plan from verge to verge)
TRAIL_L = (150.0, 215.0)  # his light trails and lamps (luminance, 0-255): no shape read from them
# the stones
PILE_DENS = 0.8       # (3.0 until November 29; half for the frame time, then half again: the fines carry the pile, these are its blocks)
PILE_MIN = 0.2         # (0.13 until November 29)
PILE_TINT = 0.56       # his piles are pale stone in black gaps: the field's own tint read as dark chips on paler ground at night
CRAG_DENS, CRAG_FILL = 1.4, 1.0
RUBBLE_DENS, RUBBLE_FILL = 0.35, 0.6
FOOT_SLOPE = 34.0
ROCK_L = (20.0, 45.0)
GREY = 0.36
# the retaining wall: road.json points of the first road, from the guard rail's end round the bend; the wall's top and foot in his
# photograph (4,096 px wide: x, y), where his rail ends on the left to the bend's silhouette
WALL_RUN = (1242.6, 1290.0)
WALL_TOP_PX = np.array([(2867, 2153), (3000, 2132), (3250, 2097), (3480, 2062), (3600, 2037), (3676, 2012)], float)
WALL_FOOT_PX = np.array([(2867, 2174), (2900, 2208), (2950, 2230), (3050, 2214), (3200, 2199), (3300, 2216), (3450, 2225), (3525, 2260), (3626, 2274)], float)
WALL_BATTER = 0.08     # metres out a metre down
WALL_FLARE = 0.15      # the ground falls this much a metre away from the foot, where the survey's lies higher
WALL_BURY = 0.35       # metres the ground behind the face is under the foot
WALL_STREW, WALL_BANK = 3.2, 5.0  # stones a metre along its foot; metres of the bank before it that take them too
WALL_REACH = (3.0, 5.5)  # metres past the foot the ground is taken down to it (wholly, none)
WALL_UNDER = (2.4, 4.3)  # metres in from the verge, under the asphalt, the ground is taken down too (wholly, none): far
                         # off, the engine's quads are 2 m and more, and one corner left at the road's height by the
                         # face stands out through it as a spike
# a record: x*10, z*10, then r, h, d, yaw, lean, sink, minUp, tint, lichen in thousandths, cast in metres
RECORD = ['x10', 'z10', 'r', 'h', 'd', 'yaw', 'lean', 'sink', 'minUp', 'tint', 'lichen', 'cast']


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Window:
    """cape-heights.bin: nodes x = x0 + i dx, z = z0 + j dz, row j"""

    def __init__(self):
        self.doc = json.load(open(os.path.join(CB, 'cape-heights.json')))
        m = self.doc['meta']
        self.m = m
        raw = np.fromfile(os.path.join(CB, 'cape-heights.bin'), dtype='<u2').reshape(m['height'], m['width'])
        self.raw = raw
        self.y = m['min_m'] + raw.astype(np.float64) / 65535.0 * (m['max_m'] - m['min_m'])
        self.x0, self.z0, x1, z1 = self.doc['rect']
        self.dx, self.dz = (x1 - self.x0) / (m['width'] - 1), (z1 - self.z0) / (m['height'] - 1)

    def sampler(self, y):
        def ground(x, z):
            fi = np.clip((np.asarray(x) - self.x0) / self.dx, 0, self.m['width'] - 1.001)
            fj = np.clip((np.asarray(z) - self.z0) / self.dz, 0, self.m['height'] - 1.001)
            return ndimage.map_coordinates(y, [fj, fi], order=1, mode='nearest')
        return ground

    def write(self, y, path):
        m = self.m
        q = np.round((y - m['min_m']) / (m['max_m'] - m['min_m']) * 65535.0)
        q = np.clip(q, 0, 65535).astype('<u2')
        q.tofile(path)
        return hashlib.sha256(q.tobytes()).hexdigest()


def camera():
    f = TARGET - EYE
    f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0])
    r /= np.linalg.norm(r)
    u = np.cross(r, f)
    return f, r, u


def project(P):
    f, r, u = camera()
    d = P - EYE
    zc, xc, yc = d @ f, d @ r, d @ u
    return np.stack([PW / 2 + F_PX * xc / zc, PH / 2 - F_PX * yc / zc], -1), zc


def box_px(b):
    fx0, fy0, fx1, fy1 = b
    return fx0 * PW, (fy0 * 1080 + 98.6) / 0.6, fx1 * PW, (fy1 * 1080 + 98.6) / 0.6


def in_box(px, b):
    X0, Y0, X1, Y1 = box_px(b)
    return (px[..., 0] >= X0) & (px[..., 0] <= X1) & (px[..., 1] >= Y0) & (px[..., 1] <= Y1)


def visible(ground, P):
    """his ray reaches P: nowhere along it (but the last metre and a half) under the ground by more than 0.15 m"""
    ok = np.ones(len(P), bool)
    for s in range(0, len(P), 20000):
        Q = P[s:s + 20000]
        d = Q - EYE
        L = np.linalg.norm(d, axis=1)
        t = np.linspace(0.02, 1, 240)[None, :] * np.ones((len(Q), 1))
        t = np.minimum(t, (1 - 1.5 / L)[:, None])
        X, Y, Z = (EYE[i] + t * d[:, i:i + 1] for i in range(3))
        g = ground(X.ravel(), Z.ravel()).reshape(X.shape)
        ok[s:s + 20000] = ~(Y < g - 0.15).any(1)
    return ok


def road_dist():
    doc = json.load(open(os.path.join(CB, 'road.json')))
    pts, half = [], []
    for road in doc['roads']:
        for sx, sz, w, _ in road['points']:
            pts.append((sx - 410.0, 420.0 - sz))
            half.append(w / 2)
    tree = cKDTree(np.array(pts))
    half = np.array(half)

    def far(x, z):
        d, i = tree.query(np.stack([x, z], -1))
        return d - half[i]
    return far


def wall_stations(W):
    """The wall, a station every half step of the road's points along its outer verge: where it stands (world x z), the
    way out, the verge's height, how far past the verge its top is (the survey's own face) and how deep its foot (his
    photograph's, the survey's past the bend's silhouette), and the share along the road."""
    doc = json.load(open(os.path.join(CB, 'road.json')))
    P = np.array(doc['roads'][0]['points'])
    camber = doc.get('camber', 0)
    g = W.sampler(W.y)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(P[:, 0]), np.diff(P[:, 1])))])
    ii = np.arange(WALL_RUN[0], WALL_RUN[1] + 1e-6, 0.5)
    at = lambda c, i: np.interp(i, np.arange(len(P)), c)
    sx, sz, w, y = (at(P[:, k], ii) for k in range(4))
    tx = ndimage.gaussian_filter1d(at(P[:, 0], ii + 1) - at(P[:, 0], ii - 1), 1.5)
    tz = ndimage.gaussian_filter1d(at(P[:, 1], ii + 1) - at(P[:, 1], ii - 1), 1.5)
    m = np.hypot(tx, tz)
    nx, nz = tz / m, -tx / m              # the right of the way in the slab, the outer verge
    x, z, nz = sx + nx * w / 2 - 410.0, 420.0 - (sz + nz * w / 2), -nz
    y = y - camber * w / 2
    off = np.arange(0.4, 4.01, 0.05)
    G = g((x[:, None] + nx[:, None] * off).ravel(), (z[:, None] + nz[:, None] * off).ravel()).reshape(len(x), -1) - y[:, None]
    top = off[(G < -0.9).argmax(1)] - 0.3
    top = np.clip(ndimage.gaussian_filter1d(ndimage.median_filter(top, 5), 3.0), 0.55, 2.3)
    # its foot: his photograph's height of it there in his px over the px a metre is
    px, d = project(np.stack([x, y, z], -1))
    X4 = px[:, 0] * 4096 / PW
    hp = (np.interp(X4, WALL_FOOT_PX[:, 0], WALL_FOOT_PX[:, 1]) - np.interp(X4, WALL_TOP_PX[:, 0], WALL_TOP_PX[:, 1])) / (F_PX * 4096 / PW / d * 0.99)
    Go = np.stack([g(x + nx * (top + o), z + nz * (top + o)) - y for o in (1.4, 1.8, 2.2)], 0).mean(0)
    hs = np.clip(-ndimage.gaussian_filter1d(Go, 1.5), 0.3, 12)
    past = smooth(1271.0, 1278.0, ii)
    h = ndimage.gaussian_filter1d(hp * (1 - past) + hs * past, 1.0)
    u = np.interp(ii, np.arange(len(P)), s) / s[-1]
    return np.stack([x, z, nx, nz, y, top, h, u], -1)


def wall_side(S, x, z, under=False):
    """(how far past the verge, how far past the wall's top, the verge's height and the foot's depth there), NaN where the
    wall does not stand"""
    fine = np.linspace(0, len(S) - 1, (len(S) - 1) * 12 + 1)
    F = np.stack([np.interp(fine, np.arange(len(S)), S[:, k]) for k in range(8)], -1)
    d, i = cKDTree(F[:, :2]).query(np.stack([x, z], -1))
    o = (x - F[i, 0]) * F[i, 2] + (z - F[i, 1]) * F[i, 3]
    on = (np.abs(d - np.abs(o)) < 0.12) & (o > -WALL_UNDER[1] if under else o > 0) & (o < 12)
    o = np.where(on, o, np.nan)
    return o, o - F[i, 5], F[i, 4], F[i, 6]


def wall_cut(W, S):
    """the window's nodes under and past the wall: under the foot behind its face and under the outer half of the road,
    and past the face no higher than the foot"""
    j0, j1 = int((S[:, 1].min() - 14 - W.z0) / W.dz), int((S[:, 1].max() + 14 - W.z0) / W.dz)
    i0, i1 = int((S[:, 0].min() - 14 - W.x0) / W.dx), int((S[:, 0].max() + 14 - W.x0) / W.dx)
    X, Z = np.meshgrid(W.x0 + np.arange(i0, i1) * W.dx, W.z0 + np.arange(j0, j1) * W.dz)
    o, past, yv, h = wall_side(S, X.ravel(), Z.ravel(), under=True)
    o, past, yv, h = (v.reshape(X.shape) for v in (o, past, yv, h))
    y = W.y[j0:j1, i0:i1]
    foot = past - WALL_BATTER * h           # metres past the face's foot
    lim = np.where(foot < 0.1, yv - h - WALL_BURY, yv - h - WALL_FLARE * np.maximum(foot, 0))
    under = np.clip((WALL_UNDER[1] + o) / (WALL_UNDER[1] - WALL_UNDER[0]), 0, 1)
    keep = np.where(np.isfinite(o), np.where(o < 0.3, under, 1 - smooth(*WALL_REACH, foot)), 0.0)
    new = np.where(keep > 0, y - keep * np.maximum(y - lim, 0), y)
    out = W.y.copy()
    out[j0:j1, i0:i1] = new
    return out, int((new < y - 0.02).sum())


def power_size(a, b, alpha, u):
    k = 1 - alpha
    return (a ** k + u * (b ** k - a ** k)) ** (1 / k)


def chisel(h, kind, rs, step):
    nv, nu = h.shape
    sx, sy = CELL[kind][0] / step, CELL[kind][1] / step
    J, I = np.meshgrid(np.arange(nv), np.arange(nu), indexing='ij')
    warp = [ndimage.gaussian_filter(rs.standard_normal(h.shape), 40.0 / step) for _ in range(2)]
    wi = I + CELL_LEAN[kind] * J + warp[0] / (warp[0].std() + 1e-9) * 9.0 / step
    wj = J + warp[1] / (warp[1].std() + 1e-9) * 12.0 / step
    lo, hi = wi.min() - sx, wi.max() + sx
    gi, gj = np.meshgrid(np.arange(lo, hi, sx), np.arange(-sy, nv + sy, sy))
    gi = gi + (np.arange(gi.shape[0]) % 2)[:, None] * sx * 0.5
    seeds = np.stack([gi.ravel() + (rs.random(gi.size) - 0.5) * sx * 0.95, gj.ravel() + (rs.random(gi.size) - 0.5) * sy * 0.95], -1)
    tree = cKDTree(seeds / np.array([sx, sy]))
    d, c = tree.query(np.stack([wi.ravel() / sx, wj.ravel() / sy], -1), k=2)
    cell, edge = c[:, 0], ((d[:, 1] - d[:, 0]) * min(sx, sy))
    # a plane a cell, by least squares (a little ridge, so a thin cell stays flat)
    n = len(seeds)
    sm = lambda v: np.bincount(cell, weights=v, minlength=n)
    cnt = np.maximum(sm(np.ones(h.size)), 1)
    x, y, z = I.ravel().astype(float), J.ravel().astype(float), h.ravel()
    mx, my, mz = sm(x) / cnt, sm(y) / cnt, sm(z) / cnt
    dx, dy, dz = x - mx[cell], y - my[cell], z - mz[cell]
    xx, yy, xy, xz, yz = sm(dx * dx) + 6, sm(dy * dy) + 6, sm(dx * dy), sm(dx * dz), sm(dy * dz)
    det = xx * yy - xy * xy
    a, b = (xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det
    if kind == 'pile':
        a, b = rs.standard_normal(n) * PILE_TILT, rs.standard_normal(n) * PILE_TILT
        out = (mz + (rs.random(n) - 0.5) * 2 * PILE_STEP)[cell] + a[cell] * dx + b[cell] * dy
        chisel.tone = (PILE_TONES[0] + (PILE_TONES[1] - PILE_TONES[0]) * rs.random(n) ** 1.6)[cell]
        return (out - PILE_GROOVE * np.clip(1 - edge * step / PILE_GROOVE_W, 0, 1)).reshape(h.shape)
    plane = mz[cell] + a[cell] * dx + b[cell] * dy + ((rs.random(n) - 0.5) * 2 * CELL_STEP * (0.5 if kind == 'outcrop2' else 1))[cell]
    cz, gr = CUT.get(kind, (CHISEL, GROOVE))
    out = cz * plane + (1 - cz) * z - gr * np.clip(1 - edge * step / GROOVE_W, 0, 1)
    return out.reshape(h.shape)


def make_shell(W, ground0, ph, lum_raw, road_far, XX, ZZ, Y0, pxn, depthn, wall):
    """boxes 7 and 6: a surface over what he sees in each, a vertex every SHELL_STEP px of his photograph, on the
    window's ground where his ray first meets it, moved along the ground's normal (over a metre) by his light and shade
    there (his log luminance less its mean over LUM_L px: darker, a fissure or the shade under a rib, in; lighter, out),
    cut into flat faces (chisel), darkened by its own sky occlusion. It comes in over EDGE_PX inside his box, off his shrubs
    (his pixel's light blurred 8 px under ROCK_L), off the road, and where his ray meets the ground squarely enough
    (it grazes the crests); outside, it lies SINK m under the ground. The window's nodes he sees there are set back
    behind it (PUSH_PERP m from the face, at most PUSH_MAX m down), so the ground never shows through a fissure.
    Returns the shell (positions, shade, triangles), the push on the search's nodes, and numbers."""
    f, r, u = camera()
    Ys = ndimage.gaussian_filter(W.y, 2.0)
    gs = W.sampler(Ys)
    lumL = np.log(ndimage.gaussian_filter(lum_raw, LUM_L) + 4.0)
    geo_img = np.log(ndimage.gaussian_filter(lum_raw, LUM_GEO) + 4.0) - lumL    # the shape's
    rock_blur = ndimage.gaussian_filter(lum_raw, 8.0)
    rock_img = smooth(*ROCK_L, rock_blur)
    trail_img = 1 - smooth(*TRAIL_L, ndimage.gaussian_filter(lum_raw, 4.0))
    # Where our ground stands in front of his sea (the island's cape is wider than his on the outcrop's seaward side,
    # BASELINE.md 4), his photograph has no rock to read: there his outcrop's own light and shade is carried over,
    # mirrored across the nearest edge of his rock (an estimate, the brief's "even if we have to make some
    # estimations"), and it counts as rock.
    sea = (ph[..., 2] > 1.6 * ph[..., 1]) & (ph[..., 2] > 40) & (ph[..., 0] < 20)
    sea = ndimage.binary_dilation(sea, iterations=3)
    # (and, for the outcrop, his shrubs: ours stand elsewhere, so under his a steep face of ours is rock too)
    fill = sea | (ndimage.gaussian_filter((rock_blur < 24).astype(float), 4) > 0.5)
    _, (nj, ni) = ndimage.distance_transform_edt(fill, return_indices=True)
    Jm, Im = np.indices(sea.shape)
    mj, mi = np.clip(2 * nj - Jm, 0, PH - 1), np.clip(2 * ni - Im, 0, PW - 1)
    bad = fill[mj, mi]
    mj, mi = np.where(bad, nj, mj), np.where(bad, ni, mi)
    geo_fill = np.where(fill, geo_img[mj, mi], geo_img)
    geo_img = np.where(sea, geo_img[mj, mi], geo_img)
    rock_img = np.where(sea, 1.0, rock_img)
    del Jm, Im, nj, ni, mj, mi, bad
    pos, shade, weight, tris = [], [], [], []
    push = np.zeros(XX.shape)
    base = 0
    stats = {'shell_vertices': 0, 'shell_triangles': 0}
    disp_all = []

    def normal_at(x, z):
        dgx = gs(x + 0.5, z) - gs(x - 0.5, z)
        dgz = gs(x, z + 0.5) - gs(x, z - 0.5)
        n = np.stack([-dgx, np.ones_like(dgx), -dgz], -1)
        return n / np.linalg.norm(n, axis=-1, keepdims=True)

    def over(Pa, Pb):
        # the most the straight line between two points stands over the ground, metres
        t = np.linspace(0.1, 0.9, 9)
        Q = Pa[:, None] * (1 - t)[None, :, None] + Pb[:, None] * t[None, :, None]
        return (Q[..., 1] - ground0(Q[..., 0].ravel(), Q[..., 2].ravel()).reshape(Q.shape[:2])).max(1)

    run = np.random.default_rng(6350)
    for bi, kind, step0, grow, rock_l, pushed_box in SHELL:
        X0, Yb0, X1, Yb1 = box_px(BOXES[bi][0])
        X0, Yb0, X1, Yb1 = X0 - grow[0], Yb0 - grow[1], min(X1 + grow[2], PW - 1.0), min(Yb1 + grow[3], PH - 1.0)
        step = step0 * SHELL_STEP
        rs = run
        if kind == 'outcrop' and step0 != RUN_STEP:
            # (its finer grid draws from a copy of the run; the run moves on as it did at RUN_STEP, so every other box
            # keeps its cells, edges and tones)
            rs = np.random.default_rng()
            rs.bit_generator.state = run.bit_generator.state
            old = np.zeros((len(np.arange(Yb0, Yb1 + 1e-6, RUN_STEP * SHELL_STEP)), len(np.arange(X0, X1 + 1e-6, RUN_STEP * SHELL_STEP))))
            run.standard_normal(old.shape)
            chisel(old, 'outcrop', run, RUN_STEP * SHELL_STEP)
            chisel(old, 'outcrop2', run, RUN_STEP * SHELL_STEP)
        us = np.arange(X0, X1 + 1e-6, step)
        vs = np.arange(Yb0, Yb1 + 1e-6, step)
        U, V = np.meshgrid(us, vs)
        dirs = f[None, None, :] + ((U - PW / 2) / F_PX)[..., None] * r + (-(V - PH / 2) / F_PX)[..., None] * u
        D = dirs.reshape(-1, 3)
        zc = np.full(len(D), np.nan)
        steps = np.arange(100.0, 360.0, 0.2)
        for s0 in range(0, len(D), 1500):
            d = D[s0:s0 + 1500]
            Pt = EYE[None, None, :] + steps[None, :, None] * d[:, None, :]
            g = ground0(Pt[..., 0].ravel(), Pt[..., 2].ravel()).reshape(Pt.shape[:2])
            under = Pt[..., 1] < g
            first = np.where(under.any(1), under.argmax(1), -1)
            for k in np.nonzero(first > 0)[0]:
                lo, hi = steps[first[k] - 1], steps[first[k]]
                for _ in range(12):
                    mid = 0.5 * (lo + hi)
                    q = EYE + mid * d[k]
                    if q[1] < ground0(np.array([q[0]]), np.array([q[2]]))[0]:
                        hi = mid
                    else:
                        lo = mid
                zc[s0 + k] = 0.5 * (lo + hi)
        ok = np.isfinite(zc)
        P0 = EYE[None, :] + np.nan_to_num(zc)[:, None] * D
        n = normal_at(P0[:, 0], P0[:, 2])
        ray = D / np.linalg.norm(D, axis=1, keepdims=True)
        graze = np.abs(np.sum(ray * n, 1))
        # the box's edge, broken so no straight side of it shows
        wob = ndimage.gaussian_filter(rs.standard_normal(U.shape), 28.0 / step)
        wob = wob / (wob.std() + 1e-9) * EDGE_WOBBLE * (0.4 if kind == 'face' else 0.6 if kind == 'pile' else 1)
        # (the outcrop on past his box to our cape's seaward edge: no side there; the crest and the steps feather it)
        insL = np.full(U.shape, 1e3) if kind == 'outcrop' else U - X0
        side = np.minimum(np.minimum(insL, X1 + (200 if X1 >= PW - 2 else 0) - U), np.minimum(V - Yb0, Yb1 - V))
        inside = np.minimum(side + wob, side * 4).ravel()
        Vr, Ur = V.ravel(), U.ravel()
        # a step in depth (a crest, a silhouette, a hit missed): the shell goes under the ground before it, so it never
        # ends in the air in the grid's own stairs (November 29)
        Zg = np.where(ok, zc, 1e6).reshape(U.shape)
        okG = ok.reshape(U.shape)
        Pg0 = P0.reshape(U.shape + (3,))
        jump = np.zeros(U.shape, bool)
        for ax_ in (0, 1):
            dz_ = np.abs(np.diff(Zg, axis=ax_)) > STEP_M * step0 / 8.0
            if kind == 'outcrop':
                # (its silhouette against his sea is no step, nor his ray grazing round a rounded edge)
                dz_ &= okG[:-1] & okG[1:] if ax_ == 0 else okG[:, :-1] & okG[:, 1:]
                pa_, pb_ = (Pg0[:-1], Pg0[1:]) if ax_ == 0 else (Pg0[:, :-1], Pg0[:, 1:])
                dz_[dz_] = over(pa_[dz_], pb_[dz_]) > STEP_AIR
            if ax_ == 0:
                jump[:-1] |= dz_; jump[1:] |= dz_
            else:
                jump[:, :-1] |= dz_; jump[:, 1:] |= dz_
        # (the far side of a step is hidden by what stands before it: it keeps the shell nearly to the crest)
        nearer = Zg <= ndimage.minimum_filter(Zg, 3) + STEP_M * 0.5 * step0 / 8.0
        cells = ndimage.distance_transform_edt(~(jump & nearer))
        cells_far = ndimage.distance_transform_edt(~jump)
        step_d = cells_far.ravel()
        if kind == 'outcrop':
            cells = cells_far = np.full(U.shape, 1e3)
        rock_b = rock_img if rock_l == ROCK_L else np.maximum(smooth(*rock_l, rock_blur), rock_img)
        rk_ = smooth(0.3, 0.8, ndimage.map_coordinates(rock_b, [Vr, Ur], order=1))
        grazed = smooth(0.12, 0.3, graze)
        if kind == 'outcrop':
            rk_ = np.maximum(rk_, smooth(0.86, 0.74, n[:, 1]))   # (our steep face, whatever his frame has there)
            grazed = np.maximum(grazed, smooth(SIL_N + 3, SIL_N, ndimage.distance_transform_edt(okG)).ravel())
        w = (smooth(0, {'face': EDGE_FACE, 'pile': EDGE_PILE}.get(kind, EDGE_PX), inside) * rk_
             * grazed * smooth(*(FACE_ROAD if kind == 'face' else SHELL_ROAD), road_far(P0[:, 0], P0[:, 2])) * ok
             * ndimage.map_coordinates(trail_img, [Vr, Ur], order=1) * smooth(*CELLS_EDGE, cells).ravel() * smooth(-0.6, 1.0, cells_far).ravel())
        if kind == 'face':
            # (the knoll in front of the cut face, his box 5, is a pile, not the face)
            kx0, ky0, kx1, ky1 = box_px(BOXES[4][0])
            kn = np.minimum(np.minimum(Ur - kx0, kx1 - Ur), Vr - ky0 + 20)
            w *= 1 - smooth(0, 40, kn) * (zc < np.nanmedian(zc[ok]) - 4)
        # (none under or in front of the retaining wall's face)
        _, past_, _, h_ = wall_side(wall, P0[:, 0], P0[:, 2])
        w *= np.where(np.isfinite(past_), smooth(0.0, 0.4, past_ - WALL_BATTER * h_), 1.0)
        # (no scraps: a patch of it under SCRAP vertices read as a pale stain on the slope)
        lab, _ = ndimage.label((w > 0.3).reshape(U.shape))
        size = np.bincount(lab.ravel())
        w = np.where((lab.ravel() > 0) & (size[lab.ravel()] < SCRAP[kind]), 0.0, w)
        w = ndimage.gaussian_filter(w.reshape(U.shape), 0.8).ravel() * ok * smooth(0, 1.5, cells).ravel() * smooth(-0.6, 1.0, cells_far).ravel()
        geo = ndimage.map_coordinates(geo_fill if kind == 'outcrop' else geo_img, [Vr, Ur], order=1)
        if kind == 'crag':
            h = np.clip(K_DOWN * (geo + CRAG_BIAS), -0.15, CRAG_UP)
        elif kind == 'pile':
            h = PILE_UP + np.clip(0.35 * geo, -0.12, 0.2)
        else:
            h = np.where(geo < 0, np.maximum(K_DOWN * geo, -DOWN_MAX), np.minimum(K_UP * geo, UP_MAX))
        if kind == 'face':
            # his beds: each stands out at its lip and steps back under the next (an estimate of the thickness, his
            # frame's ledges), tilted and broken along the face
            lat = (P0 - EYE) @ r
            tilt = ndimage.gaussian_filter(rs.standard_normal(U.shape), 24.0 / step0)
            tilt = (tilt / (tilt.std() + 1e-9)).ravel()
            amp = ndimage.gaussian_filter(rs.standard_normal(U.shape), 9.0)
            amp = np.clip(0.75 + 0.35 * (amp / (amp.std() + 1e-9)).ravel(), 0.2, 1.2)
            t = np.mod((P0[:, 1] + 0.04 * lat + 0.35 * tilt) / BED_M, 1.0)
            h = 0.75 * h + amp * BED_OUT * (smooth(0.0, 0.6, t) - smooth(0.82, 1.0, t) - 0.35)
        # (softened over the grid: at a vertex every 4 px his crack-by-crack light drew needles a metre long)
        h = ndimage.gaussian_filter(h.reshape(U.shape), GEO_SMOOTH).ravel()
        h = chisel(h.reshape(U.shape), kind, rs, step).ravel()
        if kind == 'outcrop':
            h = chisel(h.reshape(U.shape), 'outcrop2', rs, step).ravel()
            h = np.where(step_d < STEP_IN, np.minimum(h, 0.0), h)
        if kind == 'pile':
            h = np.maximum(h, -0.12)
        if pushed_box:
            # (never deeper than the window behind it is set back there, or the ground shows through the fissure)
            back = np.minimum(PUSH_PERP, PUSH_MAX * n[:, 1]) * smooth(1.0, 2.0, road_far(P0[:, 0], P0[:, 2]))
            h = np.maximum(h, np.minimum(0.35 - back, 0.08))
        disp = w * h - (1 - w) * SINK
        P = P0 + n * disp[:, None]
        # its own sky occlusion (November 29, in place of his light and shade multiplied in: Jack's ruling of November 24,
        # "use this as a reference point", no projection): over eight directions the highest horizon of the displaced
        # vertices within five of it, the share of the sky left
        Pg, Ng = P.reshape(U.shape + (3,)), n.reshape(U.shape + (3,))
        okg = ok.reshape(U.shape)
        vis = np.zeros(U.shape)
        for dj, di in ((0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)):
            hor = np.zeros(U.shape)
            for rr in (1, 2, 3, 5):
                jj = np.clip(np.arange(U.shape[0])[:, None] + dj * rr, 0, U.shape[0] - 1)
                ii = np.clip(np.arange(U.shape[1])[None, :] + di * rr, 0, U.shape[1] - 1)
                vec = Pg[jj, ii] - Pg
                ln = np.linalg.norm(vec, axis=-1)
                up = np.sum(vec * Ng, -1)
                hor = np.maximum(hor, np.where(okg[jj, ii] & (ln > 1e-6) & (ln < 6.0), np.clip(up / np.maximum(ln, 1e-6), 0, 1), 0))
            vis += 1 - hor ** 2
        ao = (vis / 8).ravel() ** AO_K
        strong = w > 0.6
        ao = ao / (np.median(ao[strong]) if strong.any() else 1.0)
        sh = (1 + (np.clip(ao, *AO_LIM) - 1) * smooth(0.15, 0.7, w)) * {'crag': CRAG_TONE, 'pile': PILE_TONE}.get(kind, 1.0)
        if kind == 'pile':
            sh = sh * (1 + (chisel.tone - 1) * smooth(0.15, 0.7, w))
        disp_all.append(disp[w > 0.5])
        stats[f'{kind}_shade_p5_p50_p95'] = np.percentile(sh[strong], [5, 50, 95]).round(2).tolist() if strong.any() else []
        # the triangles: every cell of the grid with some of it shown and no step in it: whole, or the one triangle of it
        # whose corners he sees
        nv, nu = U.shape
        J, I = np.meshgrid(np.arange(nv - 1), np.arange(nu - 1), indexing='ij')
        a_, b_, c_, d_ = J * nu + I, J * nu + I + 1, (J + 1) * nu + I, (J + 1) * nu + I + 1
        q = np.stack([a_, b_, c_, d_], -1).reshape(-1, 4)
        q = q[w[q].max(1) > 0.12]
        T = np.concatenate([q[:, [0, 2, 1]], q[:, [1, 2, 3]]])
        L = lambda i, j: np.linalg.norm(P[T[:, i]] - P[T[:, j]], axis=1)
        T = T[ok[T].all(1)]
        nv_ = n
        if kind == 'outcrop':
            # (the outcrop's longer edges kept where they run through the rock; across a step the far side carried on
            # behind the near side's edge: the near corners at the far one's depth along their own rays, where that is
            # in the rock, moved as the far corner is)
            long_ = np.zeros(len(T), bool)
            for i, j in ((0, 1), (0, 2), (1, 2)):
                Lij = L(i, j)
                lg = Lij >= EDGE_MAX
                air = Lij >= 3 * EDGE_MAX
                air[lg & ~air] = over(P0[T[lg & ~air, i]], P0[T[lg & ~air, j]]) >= STEP_AIR
                long_ |= lg & air
            drop, T = T[long_], T[~long_]
            zt = zc[drop]
            fi = drop[np.arange(len(drop)), zt.argmax(1)]
            nearv = zt.max(1)[:, None] - zt > STEP_AIR
            G0 = EYE + zt.max(1)[:, None, None] * D[drop]
            inrock = ground0(G0[..., 0].ravel(), G0[..., 2].ravel()).reshape(zt.shape) - G0[..., 1] > 0.05
            G = G0 + n[fi][:, None, :] * disp[fi][:, None, None]
            Tg = np.where(nearv, len(P) + np.arange(drop.size).reshape(drop.shape), drop)
            P, sh, wv = np.concatenate([P, G.reshape(-1, 3)]), np.concatenate([sh, np.repeat(sh[fi], 3)]), np.concatenate([w, np.repeat(w[fi], 3)])
            nv_ = np.concatenate([n, np.repeat(n[fi], 3, 0)])
            Tg = Tg[(inrock | ~nearv).all(1) & nearv.any(1)]
            T = np.concatenate([T, Tg[np.maximum.reduce([np.linalg.norm(P[Tg[:, i]] - P[Tg[:, j]], axis=1) for i, j in ((0, 1), (0, 2), (1, 2))]) < EDGE_MAX]])
            stats['outcrop_carried_triangles'] = int(len(T) - (~long_).sum())
        else:
            T = T[np.maximum.reduce([L(0, 1), L(0, 2), L(1, 2)]) < EDGE_MAX]
            wv = w
        # each turned to face his eye
        nn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        flip = np.sum(nn * (EYE[None, :] - P[T[:, 0]]), 1) < 0
        T[flip] = T[flip][:, [0, 2, 1]]
        if kind == 'outcrop':
            nn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
            te = EYE[None, :] - P[T[:, 0]]
            on = np.sum(nn * te, 1) < EDGE_ON * np.linalg.norm(nn, axis=1) * np.linalg.norm(te, axis=1)
            out = on & (np.sum(nn * nv_[T].sum(1), 1) < 0)
            T[out] = T[out][:, [0, 2, 1]]
        used = np.unique(T)
        remap = np.full(len(P), -1)
        remap[used] = np.arange(len(used)) + base
        pos.append(P[used]); shade.append(sh[used]); weight.append(smooth(0.2, 0.9, wv[used]) * (CRAG_W if kind in ('crag', 'pile') else 1.0)); tris.append(remap[T])
        base += len(used)
        stats[f'{kind}_vertices'] = stats.get(f'{kind}_vertices', 0) + int(len(used))
        stats[f'{kind}_triangles'] = stats.get(f'{kind}_triangles', 0) + int(len(T))
        if not pushed_box:
            continue
        # the window's nodes he sees here (at or before the shell's first meeting with the ground along his ray),
        # set back behind it by the shell's weight
        gi = (pxn[..., 0] - us[0]) / step
        gj = (pxn[..., 1] - vs[0]) / step
        inb = (gi >= 0) & (gi <= nu - 1) & (gj >= 0) & (gj <= nv - 1)
        ZC = np.where(ok, zc, 1e9).reshape(U.shape)
        if kind == 'outcrop':
            # (his ray past a step's edge reaches the far side: seen there by the farther of its neighbours)
            ZC = np.where(okG, ndimage.maximum_filter(np.where(okG, ZC, -1e9), 3), 1e9)
        zhit = ndimage.map_coordinates(ZC, [np.clip(gj, 0, nv - 1), np.clip(gi, 0, nu - 1)], order=0)
        wn = ndimage.map_coordinates(smooth(*PUSH_W, w).reshape(U.shape), [np.clip(gj, 0, nv - 1), np.clip(gi, 0, nu - 1)], order=1)
        seenn = inb & (depthn <= zhit + 1.2)
        nyn = normal_at(XX, ZZ)[..., 1]
        # (and never within a metre of the verge: the road's own mesh stands on these nodes)
        pk = np.minimum(PUSH_PERP * wn / np.maximum(nyn, 0.25), PUSH_MAX) * seenn * smooth(1.0, 2.0, road_far(XX.ravel(), ZZ.ravel()).reshape(XX.shape))
        push = np.maximum(push, pk)
        if kind == 'outcrop':
            # (and within STEP_PUSH m of a step, whatever the shell's weight: his ray past the edge met the crack's ground)
            sd, _ = cKDTree(P0[jump.ravel() & ok]).query(np.stack([XX.ravel(), Y0.ravel(), ZZ.ravel()], -1))
            push = np.maximum(push, np.minimum(PUSH_PERP / np.maximum(nyn, 0.25), PUSH_MAX) * seenn * (sd.reshape(XX.shape) < STEP_PUSH)
                              * smooth(1.0, 2.0, road_far(XX.ravel(), ZZ.ravel()).reshape(XX.shape)))
    stats['shell_vertices'] = int(base)
    stats['shell_triangles'] = int(sum(len(t) for t in tris))
    stats['fines_triangles'] = int(sum(len(t) for t, (_, k, *_r) in zip(tris, SHELL) if k == 'pile'))   # (the last of them: no shadow of their own, rock2.ts)
    da = np.concatenate(disp_all) if disp_all else np.zeros(1)
    stats['shell_disp_m_p5_p50_p95'] = np.percentile(da, [5, 50, 95]).round(2).tolist()
    push = np.minimum(push, ndimage.gaussian_filter(push, 0.7) * 1.25)   # (softened, never spread past where the shell covers it)
    shell = (np.concatenate(pos).astype(np.float32), np.concatenate(shade), np.concatenate(weight), np.concatenate(tris).astype(np.uint32))
    return shell, push, stats


def main():
    global SHELL_STEP, GEO_SMOOTH, OUT, PILE_DENS, PILE_MIN
    ap = argparse.ArgumentParser()
    ap.add_argument('--photo', default=PHOTO)
    ap.add_argument('--debug', default=None)
    ap.add_argument('--seed', type=int, default=6349)
    ap.add_argument('--shell-step', type=float, default=SHELL_STEP, help='photo px between the shell\'s vertices (lab)')
    ap.add_argument('--out', default=CB, help='where the outputs go (lab: a scratch folder; default cb/)')
    ap.add_argument('--pile-dens', type=float, default=PILE_DENS, help='the piles\' stones a square metre (lab)')
    ap.add_argument('--pile-min', type=float, default=PILE_MIN, help='the piles\' smallest half-size, metres (lab)')
    a = ap.parse_args()
    PILE_DENS, PILE_MIN = a.pile_dens, a.pile_min
    GEO_SMOOTH = GEO_SMOOTH * SHELL_STEP / a.shell_step    # the same softening in his pixels at another step
    SHELL_STEP, OUT = a.shell_step, a.out
    os.makedirs(OUT, exist_ok=True)
    rng = np.random.default_rng(a.seed)
    W = Window()
    ground0 = W.sampler(W.y)
    ph = np.asarray(Image.open(a.photo).convert('RGB')).astype(np.float64)
    if ph.shape[:2] != (PH, PW):
        sys.exit(f'the photograph is {ph.shape[1]} x {ph.shape[0]}, not {PW} x {PH}')
    lum_raw = 0.2126 * ph[..., 0] + 0.7152 * ph[..., 1] + 0.0722 * ph[..., 2]
    lum = ndimage.gaussian_filter(lum_raw, 2)

    # the window's nodes over the search, their pixels, whether his ray reaches them
    i0, i1 = int((SEARCH[0] - W.x0) / W.dx), int((SEARCH[1] - W.x0) / W.dx) + 1
    j0, j1 = int((SEARCH[2] - W.z0) / W.dz), int((SEARCH[3] - W.z0) / W.dz) + 1
    cell = W.dx
    Y0 = W.y[j0:j1, i0:i1]
    X = W.x0 + np.arange(i0, i1) * W.dx
    Z = W.z0 + np.arange(j0, j1) * W.dz
    XX, ZZ = np.meshgrid(X, Z)
    P = np.stack([XX, Y0, ZZ], -1).reshape(-1, 3)
    px, depth = project(P)
    px, depth = px.reshape(XX.shape + (2,)), depth.reshape(XX.shape)
    onframe = (depth > 1) & (px[..., 0] >= 0) & (px[..., 0] < PW) & (px[..., 1] >= 0) & (px[..., 1] < PH)
    seen = np.zeros(XX.shape, bool)
    cand = onframe & (Y0 > 2)
    seen[cand] = visible(ground0, P[cand.ravel()])
    road = road_dist()(XX.ravel(), ZZ.ravel()).reshape(XX.shape)
    offroad = smooth(*ROAD_KEEP, road)

    # each kind's ground: his box's nodes he sees, grown, blurred (FEATHER_M) and its edge broken by a slow noise
    noise = ndimage.gaussian_filter(rng.standard_normal(XX.shape), 3.0 / cell)
    noise /= noise.std() + 1e-9
    hard = {k: np.zeros(XX.shape, bool) for k in KINDS}
    for b, k in BOXES:
        hard[k] |= in_box(px, b) & seen
    soft = {}
    for k in KINDS:
        g = ndimage.binary_dilation(hard[k], iterations=int(round(GROW_M / cell))) if hard[k].any() else hard[k]
        s = ndimage.gaussian_filter(g.astype(np.float64), FEATHER_M / cell)
        soft[k] = smooth(0.12, 0.85, s + EDGE_NOISE * 0.25 * noise) * offroad

    # his light at each node (log), and the rock-or-not of his pixels
    ok = onframe
    pj, pi = np.clip(px[..., 1], 0, PH - 1), np.clip(px[..., 0], 0, PW - 1)
    rock = smooth(*ROCK_L, ndimage.map_coordinates(lum, [pj, pi], order=1)) * ok

    # ---- the rock itself (boxes 7 and 6): his light and shade as a shell, the window pushed back behind it
    gy, gx = np.gradient(ndimage.gaussian_filter(Y0, 3.0 / cell), cell)
    slope0 = np.degrees(np.arctan(np.hypot(gx, gy)))
    # (the stones below keep the ground as surveyed: their places are drawn from one run of numbers, so a change here would
    # move every stone of his approved piles)
    wall = wall_stations(W)
    WC = Window()
    WC.y, cut_nodes = wall_cut(W, wall)
    shell, push, shell_stats = make_shell(WC, WC.sampler(WC.y), ph, lum_raw, road_dist(), XX, ZZ, Y0, px, depth, wall)
    ycarved = WC.y.copy()
    ycarved[j0:j1, i0:i1] = WC.y[j0:j1, i0:i1] - push
    print('wall', {'stations': len(wall), 'top_m': wall[:, 5].round(2).tolist()[::8], 'foot_m': wall[:, 6].round(1).tolist()[::8], 'cut_nodes': cut_nodes})
    sha = W.write(ycarved, os.path.join(OUT, 'cape-heights-rock2.bin'))
    pushed = push > 0.02
    carve_stats = {'pushed_nodes': int(pushed.sum()), 'push_m_p50_p95': np.percentile(push[pushed], [50, 95]).round(2).tolist() if pushed.any() else [],
                   'window_sha256': sha, **shell_stats}
    print('rock', carve_stats)
    Dout = -push

    # ---- the stones
    slope = slope0
    A = cell * cell
    recs = []

    def add(x, z, r, h, d, yaw, lean, sink, min_up, tint=0.0, lichen=0.0, cast=0):
        recs.append((x, z, r, h, d, yaw % (2 * np.pi), lean, sink, min_up, tint, lichen, cast))

    def grey():
        # the blocks in the karst's neutral grey (rock2.ts: t, 0.98 t, 0.94 t, linear), a little paler or darker each
        return GREY * (0.85 + 0.3 * rng.random())

    counts = {'pile': 0, 'crag': 0, 'crag_fill': 0, 'rubble': 0, 'rubble_fill': 0}
    js, is_ = np.nonzero((np.max(np.stack([soft[k] for k in KINDS]), 0) > 0.01) & ok & (road > ROAD_KEEP[0]))
    for j, i in zip(js, is_):
        x0, z0 = XX[j, i], ZZ[j, i]
        rk = rock[j, i]
        sl = slope[j, i]

        def jitter():
            return x0 + (rng.random() - 0.5) * cell, z0 + (rng.random() - 0.5) * cell
        # piles: the crumbled rock, lying with the slope, smaller and fewer toward the edge
        w = soft['pile'][j, i] * rk * (1 - smooth(50, 62, sl))
        for _ in range(rng.poisson(PILE_DENS * A * w)):
            x, z = jitter()
            add(x, z, power_size(PILE_MIN, 0.7, 2.2, rng.random()) * (0.6 + 0.4 * soft['pile'][j, i]), 0.45 + 0.35 * rng.random(),
                0.6 + 0.4 * rng.random(), rng.random() * 2 * np.pi, 0.55 + 0.4 * rng.random(), 0.15 + 0.2 * rng.random(), 0.4,
                tint=PILE_TINT * (0.8 + 0.4 * rng.random()))
            counts['pile'] += 1
        # box 4's crags: blocks, more on the steep, over a fill
        w = soft['crag'][j, i] * rk
        steep = 0.35 + 0.4 * smooth(18, 30, sl) - 0.6 * smooth(34, 48, sl)
        for _ in range(rng.poisson(CRAG_DENS * A * w * steep)):
            x, z = jitter()
            add(x, z, power_size(0.35, 1.6, 1.8, rng.random()) * (0.6 + 0.4 * soft['crag'][j, i]), 0.6 + 0.35 * rng.random(),
                0.7 + 0.3 * rng.random(), rng.random() * 2 * np.pi, 0.85 + 0.15 * rng.random(), 0.35 + 0.3 * rng.random(), 0.12,
                tint=grey(), cast=80)
            counts['crag'] += 1
        for _ in range(rng.poisson(CRAG_FILL * A * w)):
            x, z = jitter()
            add(x, z, power_size(0.15, 0.5, 2.3, rng.random()), 0.45 + 0.35 * rng.random(), 0.6 + 0.4 * rng.random(),
                rng.random() * 2 * np.pi, 0.5 + 0.4 * rng.random(), 0.2 + 0.2 * rng.random(), 0.25)
            counts['crag_fill'] += 1
        # rubble at the outcrop's and the cut face's foot and edges, where what falls off the rock lies
        foot = 1 - smooth(FOOT_SLOPE - 6, FOOT_SLOPE + 4, sl)
        so = soft['outcrop'][j, i]
        e7 = (so + smooth(0.05, 0.3, so) * (1 - smooth(0.4, 0.7, so))) * foot
        e6 = soft['face'][j, i] * foot
        w = max(e7, e6) * rk
        for _ in range(rng.poisson(RUBBLE_DENS * A * w)):
            x, z = jitter()
            add(x, z, power_size(0.25, 0.9, 2.0, rng.random()), 0.6 + 0.3 * rng.random(), 0.7 + 0.3 * rng.random(),
                rng.random() * 2 * np.pi, 0.85 + 0.15 * rng.random(), 0.35 + 0.3 * rng.random(), 0.12, tint=grey(), cast=80)
            counts['rubble'] += 1
        for _ in range(rng.poisson(RUBBLE_FILL * A * w)):
            x, z = jitter()
            add(x, z, power_size(0.13, 0.45, 2.3, rng.random()), 0.45 + 0.35 * rng.random(), 0.6 + 0.4 * rng.random(),
                rng.random() * 2 * np.pi, 0.5 + 0.4 * rng.random(), 0.2 + 0.2 * rng.random(), 0.3)
            counts['rubble_fill'] += 1

    R = np.array(recs)
    # (none under, in or against the retaining wall)
    _, past_, _, h_ = wall_side(wall, R[:, 0], R[:, 1])
    R = R[~(np.isfinite(past_) & (past_ - WALL_BATTER * h_ < 0.3 + R[:, 2]))]
    # its own foot's rubble, lying against it as in his frame, and the few metres of bank under the rail before it: after the
    # rest, from its own run of numbers, so no stone of the piles moves
    recs, rng_piles, rng = [], rng, np.random.default_rng(a.seed + 1130)
    fx, fz = wall[:, 0] + wall[:, 2] * (wall[:, 5] + WALL_BATTER * wall[:, 6]), wall[:, 1] + wall[:, 3] * (wall[:, 5] + WALL_BATTER * wall[:, 6])
    run = np.concatenate([[0], np.cumsum(np.hypot(np.diff(fx), np.diff(fz)))])
    tx, tz = fx[4] - fx[0], fz[4] - fz[0]
    tx, tz = tx / np.hypot(tx, tz), tz / np.hypot(tx, tz)
    for s_ in np.arange(-WALL_BANK, run[-1] - 3, 1 / WALL_STREW):
        r = power_size(0.14, 0.55, 2.0, rng.random())
        s_ += (rng.random() - 0.5) / WALL_STREW
        o_ = 0.6 * r + (2.2 if s_ < 4 else 1.4) * rng.random() ** 1.3
        x, z = (np.interp(s_, run, c) + min(s_, 0) * t + o_ * np.interp(s_, run, wall[:, k]) for c, t, k in ((fx, tx, 2), (fz, tz, 3)))
        add(x, z, r, 0.5 + 0.35 * rng.random(), 0.65 + 0.35 * rng.random(), rng.random() * 2 * np.pi, 0.7 + 0.3 * rng.random(),
            0.25 + 0.3 * rng.random(), 0.2, tint=grey(), cast=40)
    counts['wall_foot'] = len(recs)
    R, rng = np.concatenate([R, np.array(recs)]), rng_piles
    for name, v in (('rock2.bin', R),):
        q = np.empty((len(v), len(RECORD)), np.int16)
        q[:, 0] = np.round(v[:, 0] * 10)
        q[:, 1] = np.round(v[:, 1] * 10)
        q[:, 2:11] = np.round(v[:, 2:11] * 1000)
        q[:, 11] = np.round(v[:, 11])
        q.tofile(os.path.join(OUT, name))
    doc = {
        '$comment': 'Written by pipeline/island_sand_to_sea_rock2.py; do not edit by hand. Read by rock2.ts and def.ts under ?rock2=1.',
        'record': RECORD, 'encoding': 'int16-le, 12 a stone: x and z in decimetres (world), r h d yaw lean sink minUp tint '
        'lichen in thousandths (h, d shares of r; tint 0 = the field\'s own), cast in metres (0 = the field\'s own)',
        'count': int(len(R)), 'counts': counts, 'seed': a.seed,
        'window': {'file': 'cape-heights-rock2.bin', 'grid': 'cape-heights.json (the same rect, nodes and numbers)',
                   'says': 'the window set back behind the shell in boxes 7 and 6', **carve_stats},
        'feather_m': FEATHER_M,
        'camera': {'eye': EYE.tolist(), 'target': TARGET.tolist(), 'fov': FOV},
        'boxes': [{'film': b, 'kind': k} for b, k in BOXES],
        'sources': 'his photograph mallorca-20250406-013 (3200.webp), cape-heights.bin, road.json; nothing from outside',
    }
    doc['wall'] = {'says': 'the retaining wall under the right bend, a station: world x z, the way out x z, the verge\'s height, metres '
                   'past the verge of its top, metres down to its foot, the share along the road', 'batter': WALL_BATTER,
                   'cut_nodes': cut_nodes, 'stations': wall.round(4).tolist()}
    # the shell: positions (float32 x y z), its light and shade (uint8, 200 = 1), padded to four bytes, triangles (uint32)
    sp, ss, sw, st = shell
    sbin = sp.tobytes() + np.clip(np.round(ss * 200), 0, 255).astype(np.uint8).tobytes() + np.round(sw * 255).astype(np.uint8).tobytes()
    sbin += b'\0' * ((-len(sbin)) % 4) + st.tobytes()
    open(os.path.join(OUT, 'rock2-shell.bin'), 'wb').write(sbin)
    doc['shell'] = {'file': 'rock2-shell.bin', 'vertices': int(len(sp)), 'triangles': int(len(st)), 'fines_triangles': shell_stats['fines_triangles'],
                    'layout': 'float32 x y z a vertex (world), then uint8 shade a vertex (200 = 1), uint8 weight a vertex (255 = all rock), padded to 4 bytes, then uint32 triangles',
                    'step_px': {k: st * SHELL_STEP for _, k, st, *_ in SHELL}, 'k_down': K_DOWN, 'k_up': K_UP, 'down_max': DOWN_MAX, 'up_max': UP_MAX,
                    'lum_px': [LUM_GEO, LUM_L], 'ao_k': AO_K, 'push_perp_m': PUSH_PERP}
    json.dump(doc, open(os.path.join(OUT, 'rock2.json'), 'w'), indent=1)
    print(json.dumps({k: doc[k] for k in ('count', 'counts')}))
    lamp, _ = project(np.array([[141.9, 193.025, -194.37]]))
    print('lamp projects to photo', lamp.round(1), '(the line-up puts his at about 1561, 831)')

    if a.debug:
        os.makedirs(a.debug, exist_ok=True)
        # the carving, top-down (grey 128 = none, a metre 50 levels), and over his photograph's lower frame
        v = np.clip(128 + Dout * 50, 0, 255).astype(np.uint8)[::-1]
        Image.fromarray(v).resize((v.shape[1] * 2, v.shape[0] * 2), Image.NEAREST).save(os.path.join(a.debug, 'carve-top.png'))
        im = Image.open(a.photo).convert('RGB')
        dr = ImageDraw.Draw(im)
        S = np.stack([R[:, 0], W.sampler(ycarved)(R[:, 0], R[:, 1]), R[:, 1]], -1)
        sp, sd = project(S)
        for (x, y), r, dd in zip(sp, R[:, 2], sd):
            rr = max(0.6, r * F_PX / dd)
            dr.ellipse([x - rr, y - rr, x + rr, y + rr], outline=(120, 255, 120))
        for b, k in BOXES:
            dr.rectangle(box_px(b), outline=(255, 80, 80), width=4)
        im.crop((0, 1150, 3200, 2129)).resize((1600, 490)).save(os.path.join(a.debug, 'rock2-cast.jpg'), quality=80)


if __name__ == '__main__':
    main()
