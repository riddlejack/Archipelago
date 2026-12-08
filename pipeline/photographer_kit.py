"""Jack's camera and tripod, small, for every island (site/src/islands/touches/photographer.ts): his Nikon D7500 with
the lens he had on it, and his tripod, modelled here from published dimensions, Nikon's manual and reference
photographs, in one GLB the island loads, with the anchors the figure (pipeline/photographer_figure.py) puts his hands on.

    blender -b --python-exit-code 1 -P pipeline/photographer_kit.py -- \
        site/public/_islands/touches/photographer-kit.glb pipeline/photographer_kit.json [renders/]

Writes the GLB, the same file with `-18-300` before `.glb` (the camera with his zoom instead: `camera` and its screen
only), and the anchors JSON. With a renders folder: EEVEE studio views for checking against the reference photographs
(kit3-<view>.png: front, back, top, side, three-quarters, close-ups of the prism, the badge, the dials, the back and
both lenses, the screen tilted; the kit on its legs with the column down and raised, the head close). KIT_VIEWS=a,b
renders only those camera views; KIT_TMP=<dir> keeps the atlas images.

Jack, November 6: "the camera should be ... very closely modeled to the ... Nikon D7500, which is what I took most of
these photos on. It should be almost modeled one-to-one. It'd be great if the tripod wasn't just like basic sticks."
Later: "Why not make it modeled after the exact camera I shoot with ... I'm just looking to be wowed."

THE FRAME (the contract with the figure): metres; origin at the centre of the viewfinder eyecup's rear face; +z forward
along the lens axis; +y up; +x toward the photographer's LEFT (the grip is at -x). The `camera` node's local frame is
this frame. The GLB's scene extras (three's gltf.scene.userData) carry the anchors written to the JSON.

THE CAMERA. Nikon's published body size, 135.5 x 104 x 72.5 mm (W x H x D). Kit 2's layout was measured off Nikon's
orthographic product views (imaging.nikon.com; dpreview's D7500 page for the side and top) scaled by that width; the
controls, their legends and the monitor's tilt from the part diagrams of Nikon's D7500 online manual ("Getting to Know
the Camera"). Kit 3 (November 6) remodelled the shell as one sculpted solid (build_shell: a distance field from the
outlines in three views, the parts smoothly united, surface nets, decimated, cut along its texture boundaries): the
hump whose flanks slope into the shoulders, its top rounded front to back, the recessed stippled plate with its raised
frame round "Nikon" and the ledge under it, the cowl sweeping from the plate down round the mount with its two screws,
the raised mount flange over the mirror box, the deep rounded grip swelling forward of the mount with the red stripe
wrapped round its curve, the rounded ports end. Its outlines were fitted by silhouette to ato's D7500 photographs
(Wikimedia Commons, CC BY-SA 4.0: front, back, top, both sides; each photograph's pose solved from its EXIF focal
length, the lens it carries left out of the score); the plate, the screws and the mode dial were placed by points
back-projected through the solved front and top poses. The lens axis is 36.2 mm below the
eyepiece's centre; the F-mount flange at z = 65.0 mm. Modelled: the grip and its leather-grain rubber (a normal map),
the red stripe, both command dials, the shutter release on its power collar (OFF / ON), ISO, exposure compensation and
movie-record, the top LCD, the prism with its flash head whose face leans back 19 degrees under the Nikon logotype,
the hot shoe, the mode dial (P S A M, AUTO in green, flash off, SCENE, EFFECTS, U1, U2; set at A against its index)
on the release-mode collar (S CL CH Q QC, self-timer, MUP) and its lock release, the AF-assist lamp, Fn1 and Fn2, the
flash and BKT buttons, the lens mount, its release, the AF-mode selector, the D7500 badge (the model badge's
double-line D and stencil numerals), the strap lugs, the port covers, the eyecup, the diopter wheel, ▶ and the delete
button (FORMAT in red, as by ISO), MENU, ?/On (WB), the zoom buttons (QUAL, metering), info, AE-L/AF-L, the multi
selector and its lock (L), i, Lv with its photo/movie selector, the two screws over the mount, the tripod socket.

THE SCREEN. The tilting 3.2-inch monitor is its own nodes: `screen` (a child of `camera`) is the glass over the 4:3
display (65.0 x 48.8 mm) in its own material (SCREEN_MATERIAL, untextured: the island puts its photograph on it), its
UVs 0-1 over the display, u from his left edge to his right, v up; its child `screen-frame` the panel ("Nikon" under
the glass). The node's origin is the panel's top edge: a positive turn about its local +x tilts the bottom out and up.

THE LENSES. His photographs' EXIF LensModel (content/photography/content.json, `exposure.lens`) names two lenses on the
D7500: "30.0 mm f/1.4" (the covers of Hallstatt, Mallorca and Australia) and "18-300mm f/3.5-5.6" (the Vatican's cover,
and the D7500's frames that day at Abisko and at Wyoming's bend). Nikon made no 30 mm f/1.4 for its F mount: Sigma's
30mm F1.4 DC HSM | Art (74.2 x 63.3 mm). f/5.6 at 300 mm is Nikon's 2013 AF-S DX NIKKOR 18-300mm f/3.5-5.6G ED VR
(83 x 120 mm); the 2014 Nikkor and the Sigma and Tamron 18-300s are f/6.3. `camera` carries the Sigma (its window and
two scales, "30mm 1:1.4 DC ø62", SIGMA, the Art badge); the -18-300 file's `camera` the Nikkor at 18 mm with no hood
(its gold Nikon, window and DX over the gold dotted ring, "AF-S NIKKOR 18-300mm 1:3.5-5.6G ED", the zoom ring's focal
lengths, the VR badge).

THE TRIPOD: Manfrotto's Befree Advanced (aluminium, twist locks) with its 494 ball head and 200PL-PRO plate; see the
tripod section's note. Nodes: `tripod-head` (origin at the camera's socket), `tripod-column` (origin at the head's
base) with its child `tripod-spider` (lowered as the column rises), `tripod-leg-0..2` (origin at the hinge; modelled
hanging straight down, -y; legs at azimuths 0, 120 and 240 degrees from +z toward +x, leg-0 under the lens), each with
its sections `tripod-leg-N-s1..3` nested under it, each slid along its parent's -y to lengthen the leg. Each leg node
is turned about y by its azimuth, so in its local frame +z points out from the column, and the island splays it by a
positive rotation about its local (-1, 0, 0) (rotateOnAxis), which swings the foot outward.

THE STRAP: Nikon's strap that ships with the D7500 (black, "Nikon" in yellow), as in Jack's setup photograph at Hallstatt,
node `strap` (a child of `camera` in both files): its webbing through both lugs and keepers, the wide band hanging in
a loop under the camera as it hangs on the tripod, swung back clear of the head and legs. The runtime may hide it.

KIT_SIL=<path.npy> writes the body's triangles (camera-frame mm) for the silhouette fit and nothing else.

MATERIALS. `photographer-kit`: a 2048 colour atlas (swatches, the markings set here in macOS system fonts and the
traced logotype and badge letters, the grain, ribs and glass painted here), a 512 roughness/metal map and a 1024 normal
map in the same layout; `photographer-kit-screen` for the screen's glass. Everything is modelled here; nothing of the
reference photographs or diagrams is copied or shipped. Blender is GPL-2.0-or-later and runs in the pipeline only.
"""
import json
import math
import os
import re
import shutil
import struct
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_GLB = ARGS[0] if ARGS else "photographer-kit.glb"
OUT_JSON = ARGS[1] if len(ARGS) > 1 else "photographer_kit.json"
SHEET = ARGS[2] if len(ARGS) > 2 else None  # a folder: the studio renders (kit3-<view>.png) for checking
TMP = os.environ.get("KIT_TMP") or tempfile.mkdtemp(prefix="photographer-kit-")

# ------------------------------------------------------------------------------------------------ measured (mm, camera frame)
AX_Y = -36.2          # lens axis below the eyepiece centre
BASE = -80.5          # bottom plate
FLANGE = 65.0         # F-mount flange (focal plane 18.5 + 46.5)
X_L, X_G = 53.9, -81.6  # left side (lower body), grip side: 135.5 mm
X_LU = 48.5           # left side above the lug's step
DECK = 7.6            # top deck (left shoulder, top LCD)
PRISM_TOP = 23.8      # 104.3 mm above the base
GRIP_FRONT = 70.2
PRISM_FRONT = 77.2
SOCKET = (0.0, BASE, 34.0)
MODE_DIAL = (39.0, 25.5)  # x, z of the mode dial's axis (kit 2: 36.8; ato's front and top photographs put it at 39 to 44)

# ------------------------------------------------------------------------------------------------ the atlas
# The layout is set out in 512 units (A0) and painted at A (2048): K atlas pixels a unit. A 1024 normal map shares it.
A0, A = 512, 2048
K = A // A0
AN = 1024
SWATCHES = [  # name, sRGB, roughness, metallic
    ("body", "1b1b1b", 0.52, 0.0), ("rubber", "141414", 0.85, 0.0), ("barrel", "141414", 0.38, 0.0),
    ("gloss", "070809", 0.07, 0.0), ("glass", "0a0e11", 0.03, 0.0), ("red", "a3282d", 0.45, 0.0),
    ("chrome", "c4c4c4", 0.22, 1.0), ("dial", "1d1d1d", 0.48, 0.0), ("white", "e8e8e8", 0.5, 0.0),
    ("gold", "c9a247", 0.35, 0.5), ("orange", "b8722c", 0.25, 0.0), ("alu", "585b60", 0.36, 0.9),
    ("alubare", "aeb0b4", 0.3, 1.0), ("foot", "111111", 0.9, 0.0), ("green", "2fb35a", 0.4, 0.0),
    ("lcdtop", "8e9889", 0.15, 0.0), ("anod", "1f2023", 0.34, 0.85), ("matte", "121212", 0.62, 0.0),
    ("inner", "0c0c0c", 0.75, 0.0), ("lugmetal", "3a3a3c", 0.35, 0.9), ("collar", "161616", 0.7, 0.0),
    ("silver", "a9acb0", 0.32, 0.95), ("mred", "c8202a", 0.3, 0.0), ("tube", "222326", 0.3, 0.8),
    ("plastic", "18191b", 0.45, 0.0), ("ringsilver", "8c8f94", 0.28, 1.0), ("tsc", "0f0f10", 0.22, 0.0),
    ("lamp", "6b6258", 0.12, 0.0), ("mount", "d2d2d2", 0.18, 1.0),
]
SW = {s[0]: i for i, s in enumerate(SWATCHES)}
# regions: x, y, w, h (512 units from the top left), roughness, metallic
REG = {
    "nikon": (0, 32, 256, 64, 0.5, 0.0),
    "d7500": (256, 32, 128, 48, 0.3, 0.0),
    "toplcd": (384, 32, 128, 64, 0.12, 0.0),
    "rearlcd": (0, 96, 192, 160, 0.06, 0.0),
    "rubber": (192, 96, 192, 192, 0.8, 0.0),
    "modedial": (384, 96, 128, 128, 0.45, 0.0),
    "glass": (384, 224, 128, 128, 0.03, 0.0),
    "ribs": (0, 256, 192, 16, 0.72, 0.0),
    "blocks": (0, 272, 192, 48, 0.72, 0.0),
    "nkband": (0, 320, 256, 48, 0.35, 0.1),
    "nkfocal": (0, 368, 256, 16, 0.5, 0.0),
    "sgband": (256, 352, 256, 64, 0.22, 0.0),
    "abadge": (192, 288, 32, 32, 0.25, 0.9),
    "vr": (224, 288, 32, 32, 0.4, 0.2),
    "eyepiece": (256, 288, 32, 32, 0.05, 0.0),
    "buttons": (0, 448, 512, 64, 0.5, 0.0),
    "collarside": (256, 320, 128, 16, 0.5, 0.0),
    "panscale": (288, 288, 96, 16, 0.4, 0.6),
    "mbadge": (288, 304, 16, 16, 0.3, 0.2),
    "sgswitch": (304, 304, 32, 16, 0.45, 0.0),
    "nkswitch": (336, 304, 48, 16, 0.45, 0.0),
    "collartop": (256, 336, 128, 16, 0.45, 0.0),
    "sgfront": (0, 384, 256, 16, 0.5, 0.0),
    "nkfront": (256, 416, 256, 16, 0.5, 0.0),
    "stripe": (0, 400, 256, 48, 0.6, 0.0),
    "msel": (464, 0, 32, 32, 0.48, 0.0),
    "strap": (0, 16, 128, 16, 0.75, 0.0),
    "knurl": (256, 432, 256, 16, 0.8, 0.0),
}
STRIPE_Y = (-23.0, -9.0)                         # the stripe region's height (camera frame, mm)
STRIPE_C, STRIPE_TH = (-61.0, 52.0), (42.0, -95.0)  # the stripe wraps the grip: angles (deg) about this (x, z) axis
                                                    # from its inner end by Fn1 round the grip's front to its back point
# 32-unit cells in the buttons strip (two rows of 16): button tops, then the labels printed on the body
SCREEN_MATERIAL = "photographer-kit-screen"
BUTTON_CELLS = ["MENU", "WB", "QUAL", "ZOOMOUT", "info", "PLAY", "TRASH", "AEL", "i", "OK", "Lv", "ISO", "EXP", "MOVIE",
                "BKT", "FLASH",
                "L_WB", "L_QUAL", "L_METER", "L_FORMAT", "L_FN1", "L_FN2", "L_FOCUSLOCK", "L_LV", "L_POWER", "L_EXPDOT",
                "L_FORMAT2", "L_INDEX", "L_FPLANE", "L_AFM", "L_PORTS", "L_MOUNTDOT"]


# ------------------------------------------------------------------------------------------------ traced marks
# The Nikon logotype (the letters of Nikon's corporate mark, File:Nikon Logo.svg, Wikimedia Commons, a text logo; on the
# prism they are set wider, letter-spaced as the D7500 prints them) and the model badge's letters (the double-line D and
# the stencil 5 and 0 of File:Nikon D850 (logo).svg; the 7 drawn here in their strokes). SVG units, y down.
NIKON_LOGOTYPE = ("M144.98,385.39l21.59-97.31l26.61,0.00l-11.60,51.75l21.49-25.95h29.76l-26.70,32.44 l11.01,39.06H190.6l-10.97-37.00l-8.69,37.00H144.98z M48.87,336.48l18.75,48.91h25.50l21.98-97.31l-26.27,0.00 l-11.12,49.50L59.32,288.05H32.68l-21.71,97.34h26.78C40.79,369.80,44.86,353.32,48.87,336.48z M132.23,385.39 l15.93-71.46h-26.14l-15.93,71.46H132.23z M123.36,298.27c0,2.24,0.52,10.17,14.83,10.17 c11.88,0,16.46-7.61,16.46-13.30c0-3.82-3.12-10.47-14.84-10.47C129.04,284.67,123.36,291.88,123.36,298.27z M374.81,312.96c-11.17-3.32-25.03,2.19-31.86,11.65c0.66-2.93,1.37-6.34,2.17-10.27H318.6l-15.52,71.04h26.40 l8.80-40.29c1.61-7.41,7.58-10.58,12.86-9.22c2.27,0.61,5.40,2.33,4.37,8.51l-8.96,40.99h26.09l11.95-54.71 C387.14,318.62,377.23,313.69,374.81,312.96z M286.04,378.95c11.46-9.37,17.12-25.21,16.94-40.12 c-0.19-14.33-12.33-27.92-33.44-27.92c-40.24,0-46.10,31.37-47.26,37.09c-2.94,14.48,0.33,33.28,19.23,38.26 C253.99,389.56,273.50,389.20,286.04,378.95z M256.52,337.53c1.89-5.21,7.04-6.36,9.37-6.39 c5.76-0.04,7.34,3.37,6.84,6.59c-1.38,8.93-4.48,20.27-5.62,23.88c-0.01,0.04-0.02,0.09-0.03,0.13 c-1.25,3.94-4.97,6.24-9.35,6.24c-4.43,0-7.11-2.78-6.72-6.33C251.64,355.66,255.43,340.51,256.52,337.53z")
NIKON_LOGOTYPE_LETTERS = [2, 0, 1, 1, 4, 3, 3]  # each subpath's letter (N i k o n), for the letter-spacing
BADGE_D = ["M25.36,0.00H0v13.79h5.58v38.79H0v13.76h25.36 c16.64,0,26.58-12.42,26.58-33.22C51.94,12.38,42.00,0.00,25.36,0.00 M25.88,61.31H5.55v-3.67h5.58V8.75H5.55v-3.71h20.32 c13.68,0,21.54,10.24,21.54,28.08C47.42,51.03,39.56,61.31,25.88,61.31",
           "M25.78,8.91h-8.74v48.55h8.74 c8.91,0,15.56-8.70,15.56-24.33C41.35,17.32,34.83,8.91,25.78,8.91 M25.78,52.42h-3.70V13.95h3.70c9.49,0,10.52,12.80,10.52,19.17 C36.31,38.11,35.55,52.42,25.78,52.42"]
BADGE_0 = ["M202.62,7.15c-5.02-5.64-12.17-6.78-12.97-6.89 c0,0-1.12-0.15-1.86-0.25v12.97l1.23,0.19 c0.06,0.01,2.25,0.43,4.46,3.06c2.35,2.81,4.77,6.93,4.77,16.14 c0,8.60-1.68,12.68-4.22,16.15c-2.12,2.90-5.16,3.86-5.19,3.87 c0.00-0.00-0.44,0.12-0.44,0.12l-0.60,0.17v13.59l2.11-0.44 c0.27-0.05,6.79-1.46,12.14-6.39c5.46-5.03,9.07-15.74,9.18-27.28 C211.32,21.93,208.51,13.75,202.62,7.15",
           "M183.66,52.74l-0.95-0.27 c-0.01-0.00-3.05-0.95-5.18-3.87c-2.53-3.47-4.22-7.55-4.22-16.15 c0-9.20,2.41-13.33,4.76-16.14c2.20-2.62,4.39-3.05,4.48-3.07 c0,0,0.59-0.08,1.10-0.16V0.07l-1.06,0.14l-0.72,0.09h0.00 c-0.31,0.04-7.80,1.12-12.94,6.89c-5.88,6.59-8.70,14.78-8.60,25.04 c0.10,11.54,3.71,22.25,9.17,27.28c5.35,4.93,11.87,6.33,12.14,6.39 c0,0,1.22,0.25,2.00,0.42V52.74z"]
BADGE_5 = ["M124.88,12.47h27.33V0.64h-0.05h-37.20l-4.49,35.89 h0.01v0.00l0.00-0.00h11.40c1.70-3.40,5.34-6.24,9.12-6.57V18.27 c-2.58,0.21-4.98,0.81-7.16,1.74l0.05-0.06 C124.26,17.16,124.70,13.89,124.88,12.47",
           "M120.91,45.32h-11.38 c1.37,11.17,10.23,20.26,21.48,20.94V54.58 C126.85,54.52,122.06,50.40,120.91,45.32",
           "M135.12,18.36v11.70 c5.53,1.34,9.52,6.12,9.52,12.29c0,5.92-4.04,10.92-9.52,12.16v11.83 c11.62-1.10,20.73-11.41,20.73-23.99S146.74,19.46,135.12,18.36"]


def svg_subpaths(d):
    """SVG path data to closed subpaths of cubic segments: [[(p0, c1, c2, p1), ...], ...] (absolute coordinates)"""
    toks = re.findall(r"[MmLlHhVvCcSsQqZz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?", d)
    i, cmd, cur, start, out, sub, prev_c = 0, None, (0.0, 0.0), (0.0, 0.0), [], [], None

    def num():
        nonlocal i
        v = float(toks[i]); i += 1
        return v

    def line(a, b):
        return (a, (a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3), (a[0] + 2 * (b[0] - a[0]) / 3, a[1] + 2 * (b[1] - a[1]) / 3), b)
    while i < len(toks):
        if re.match(r"[A-Za-z]", toks[i]):
            cmd = toks[i]; i += 1
            if cmd in "Zz":
                if sub:
                    if abs(cur[0] - start[0]) > 1e-6 or abs(cur[1] - start[1]) > 1e-6:
                        sub.append(line(cur, start))
                    out.append(sub)
                sub, cur, prev_c = [], start, None
                continue
        rel = cmd.islower()
        c = cmd.upper()
        ox, oy = cur if rel else (0.0, 0.0)
        if c == "M":
            if sub:
                if abs(cur[0] - start[0]) > 1e-6 or abs(cur[1] - start[1]) > 1e-6:
                    sub.append(line(cur, start))
                out.append(sub)
            sub = []
            cur = (ox + num(), oy + num()); start = cur
            cmd = "l" if rel else "L"; prev_c = None
        elif c == "L":
            p = (ox + num(), oy + num()); sub.append(line(cur, p)); cur = p; prev_c = None
        elif c == "H":
            p = ((cur[0] if rel else 0.0) + num(), cur[1]); sub.append(line(cur, p)); cur = p; prev_c = None
        elif c == "V":
            p = (cur[0], (cur[1] if rel else 0.0) + num()); sub.append(line(cur, p)); cur = p; prev_c = None
        elif c == "C":
            c1 = (ox + num(), oy + num()); c2 = (ox + num(), oy + num()); p = (ox + num(), oy + num())
            sub.append((cur, c1, c2, p)); cur = p; prev_c = c2
        elif c == "S":
            c1 = (2 * cur[0] - prev_c[0], 2 * cur[1] - prev_c[1]) if prev_c else cur
            c2 = (ox + num(), oy + num()); p = (ox + num(), oy + num())
            sub.append((cur, c1, c2, p)); cur = p; prev_c = c2
        elif c == "Q":
            q = (ox + num(), oy + num()); p = (ox + num(), oy + num())
            c1 = (cur[0] + 2 / 3 * (q[0] - cur[0]), cur[1] + 2 / 3 * (q[1] - cur[1]))
            c2 = (p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1]))
            sub.append((cur, c1, c2, p)); cur = p; prev_c = None
        else:
            raise ValueError(cmd)
    if sub:
        if abs(cur[0] - start[0]) > 1e-6 or abs(cur[1] - start[1]) > 1e-6:
            sub.append(line(cur, start))
        out.append(sub)
    return out


def srgb(h):
    return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def lin(c):
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def sw_uv(name):
    i = SW[name]
    x, y = (i % 32) * 16 + 8, (i // 32) * 16 + 8
    return (x / A0, 1 - y / A0)


def reg_rect(name):
    x, y, w, h = REG[name][:4]
    e = 0.3  # units kept clear of the region's edge
    return ((x + e) / A0, 1 - (y + h - e) / A0, (x + w - e) / A0, 1 - (y + e) / A0)  # u0, v0, u1, v1


def cell_rect(name, aspect=1.0):
    """a cell's UV rect (u0, v0, u1, v1): the whole 32-unit cell, or a band through its middle aspect (w/h) wide"""
    k = BUTTON_CELLS.index(name)
    x, y = REG["buttons"][0] + (k % 16) * 32, REG["buttons"][1] + (k // 16) * 32
    h = 31.0 if aspect <= 1.0 else 31.0 / aspect
    w = 31.0 if aspect >= 1.0 else 31.0 * aspect
    cx, cy = x + 16, y + 16
    return ((cx - w / 2) / A0, 1 - (cy + h / 2) / A0, (cx + w / 2) / A0, 1 - (cy - h / 2) / A0)


# ------------------------------------------------------------------------------------------------ geometry
class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)


def V(*a):
    return Vector(a[0]) if len(a) == 1 else Vector(a)


def perp(a):
    a = V(a).normalized()
    t = V(0, 1, 0) if abs(a.y) < 0.9 else V(1, 0, 0)
    return (t - a * t.dot(a)).normalized()


def loft(P, loops, close=True, cap0=False, cap1=False, wrap=False):
    bm = P.bm
    vl = [[bm.verts.new(V(p)) for p in lp] for lp in loops]
    faces, n = [], len(loops[0])
    pairs = [(vl[i], vl[i + 1]) for i in range(len(vl) - 1)] + ([(vl[-1], vl[0])] if wrap else [])
    for a, b in pairs:
        for j in range(n if close else n - 1):
            j2 = (j + 1) % n
            faces.append(bm.faces.new((a[j], a[j2], b[j2], b[j])))
    c0 = bm.faces.new(list(reversed(vl[0]))) if cap0 else None
    c1 = bm.faces.new(vl[-1]) if cap1 else None
    allf = faces + [f for f in (c0, c1) if f]
    if (cap0 and cap1) or wrap:
        bmesh.ops.recalc_face_normals(bm, faces=allf)
    for f in allf:
        f.normal_update()
    return faces, c0, c1, allf


def rrect(u0, u1, v0, v1, r, n=3):
    """CCW rounded rectangle; r scalar or (bl, br, tr, tl)"""
    if not isinstance(r, (tuple, list)):
        r = (r, r, r, r)
    r = [max(0.15, min(x, (u1 - u0) / 2 - 1e-3, (v1 - v0) / 2 - 1e-3)) for x in r]
    cs = [(u0 + r[0], v0 + r[0], math.pi, r[0]), (u1 - r[1], v0 + r[1], 1.5 * math.pi, r[1]),
          (u1 - r[2], v1 - r[2], 0.0, r[2]), (u0 + r[3], v1 - r[3], 0.5 * math.pi, r[3])]
    pts = []
    for cu, cv, a0, rr in cs:
        for i in range(n + 1):
            a = a0 + 0.5 * math.pi * i / n
            pts.append((cu + rr * math.cos(a), cv + rr * math.sin(a)))
    return pts


def offset_poly(pts, d):
    """inset a CCW polygon by d (miter)"""
    n, out = len(pts), []
    for i in range(n):
        p0, p1, p2 = V(pts[i - 1] + (0,)), V(pts[i] + (0,)), V(pts[(i + 1) % n] + (0,))
        e1, e2 = (p1 - p0).normalized(), (p2 - p1).normalized()
        n1, n2 = V(-e1.y, e1.x, 0), V(-e2.y, e2.x, 0)
        m = (n1 + n2).normalized()
        k = d / max(0.2, m.dot(n1))
        q = p1 + m * k
        out.append((q.x, q.y))
    return out


def fillet_poly(pts, radii, n=3):
    out, N = [], len(pts)
    ns = n if isinstance(n, (list, tuple)) else [n] * N
    for i in range(N):
        P0, P1, P2 = V(pts[i - 1] + (0,)), V(pts[i] + (0,)), V(pts[(i + 1) % N] + (0,))
        d1, d2 = (P0 - P1), (P2 - P1)
        l1, l2 = d1.length, d2.length
        d1.normalize()
        d2.normalize()
        th = math.acos(max(-1.0, min(1.0, d1.dot(d2))))
        r = max(0.12, radii[i])
        t = r / math.tan(th / 2)
        t = min(t, 0.45 * l1, 0.45 * l2)
        r = t * math.tan(th / 2)
        S, E = P1 + d1 * t, P1 + d2 * t
        C = P1 + (d1 + d2).normalized() * (r / math.sin(th / 2))
        a0 = math.atan2(S.y - C.y, S.x - C.x)
        a1 = math.atan2(E.y - C.y, E.x - C.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(ns[i] + 1):
            a = a0 + da * k / ns[i]
            out.append((C.x + r * math.cos(a), C.y + r * math.sin(a)))
    return out


def frame(o, U, Vv):
    o, U, Vv = V(o), V(U).normalized(), V(Vv).normalized()
    return o, U, Vv, U.cross(Vv)


def fpt(fr, u, v, w):
    o, U, Vv, W = fr
    return o + U * u + Vv * v + W * w


def edge_levels(w0, w1, e0, e1, k):
    lv = []
    if e0 > 0:
        for i in range(k + 1):
            t = 0.5 * math.pi * i / k
            lv.append((w0 + e0 * (1 - math.cos(t)), e0 * (1 - math.sin(t))))
    else:
        lv.append((w0, 0.0))
    if e1 > 0:
        for i in range(k + 1):
            t = 0.5 * math.pi * i / k
            lv.append((w1 - e1 * (1 - math.sin(t)), e1 * (1 - math.cos(t))))
    else:
        lv.append((w1, 0.0))
    out = [lv[0]]
    for p in lv[1:]:
        if abs(p[0] - out[-1][0]) > 1e-4 or abs(p[1] - out[-1][1]) > 1e-4:
            out.append(p)
    return out


def slab(P, fr, outline, w0, w1, e0=0.0, e1=0.0, k=2, cap0=True, cap1=True):
    lv = edge_levels(w0, w1, e0, e1, k)
    loops = [[fpt(fr, u, v, w) for (u, v) in outline(d)] for (w, d) in lv]
    return loft(P, loops, True, cap0, cap1)


def rbox(P, c, size, axis="y", rc=1.0, e=0.5, k=1, n=1):
    """rounded box centred at c; size in (x, y, z); corners rc round the axis, edges e at its ends"""
    c = V(c)
    sx, sy, sz = size
    if axis == "y":
        fr, su, sv, sw = frame(c, (0, 0, 1), (1, 0, 0)), sz, sx, sy
    elif axis == "z":
        fr, su, sv, sw = frame(c, (1, 0, 0), (0, 1, 0)), sx, sy, sz
    else:
        fr, su, sv, sw = frame(c, (0, 1, 0), (0, 0, 1)), sy, sz, sx
    e = min(e, sw / 2 - 1e-3)
    return slab(P, fr, lambda d: rrect(-su / 2 + d, su / 2 - d, -sv / 2 + d, sv / 2 - d, rc - d, n), -sw / 2, sw / 2, e, e, k)


def lathe(P, c, axis, prof, segs=24, cap0=True, cap1=True, ref=None, teeth=None, phase=0.0):
    """surface of revolution: prof [(r, h)]; teeth: {ring index: depth} alternates radii for knurling"""
    A_ = V(axis).normalized()
    R0 = V(ref).normalized() if ref is not None else perp(A_)
    R0 = (R0 - A_ * R0.dot(A_)).normalized()
    R1 = A_.cross(R0)
    c = V(c)
    loops = []
    for i, (r, h) in enumerate(prof):
        lp = []
        for j in range(segs):
            a = phase + 2 * math.pi * j / segs
            rr = r - (teeth[i] if teeth and i in teeth and j % 2 else 0.0)
            lp.append(c + A_ * h + (R0 * math.cos(a) + R1 * math.sin(a)) * rr)
        loops.append(lp)
    faces, c0, c1, allf = loft(P, loops, True, cap0, cap1)
    rows = [faces[i * segs:(i + 1) * segs] for i in range(len(prof) - 1)]
    return rows, c0, c1, (c, A_, R0, R1)


def cyl(P, c, axis, r, h, segs=12, bevel=0.3, ref=None, bottom=True):
    b = min(bevel, h / 3, r / 3)
    if bottom:
        prof = [(r - b, 0.0), (r, b), (r, h - b), (r - b, h)] if b > 0 else [(r, 0.0), (r, h)]
    else:
        prof = [(r, 0.0), (r, h - b), (r - b, h)] if b > 0 else [(r, 0.0), (r, h)]
    return lathe(P, c, axis, prof, segs, bottom, True, ref)


# ------------------------------------------------------------------------------------------------ UVs
def uv_set(P, faces, fn):
    for f in faces:
        if f is None:
            continue
        for lp in f.loops:
            lp[P.uv].uv = fn(f, lp.vert.co)


def uv_sw(P, faces, name):
    uv = sw_uv(name)
    uv_set(P, faces, lambda f, p: uv)


def uv_plane(P, faces, reg, o, U, Vv):
    """region's bottom-left at o; U spans its width, Vv its height (3D vectors)"""
    u0, v0, u1, v1 = reg_rect(reg)
    o, U, Vv = V(o), V(U), V(Vv)
    uu, vv = U.length_squared, Vv.length_squared

    def fn(f, p):
        s = max(0.0, min(1.0, (p - o).dot(U) / uu))
        t = max(0.0, min(1.0, (p - o).dot(Vv) / vv))
        return (u0 + s * (u1 - u0), v0 + t * (v1 - v0))
    uv_set(P, faces, fn)


def uv_disc(P, faces, reg, c, N, Uref, radius):
    N, U = V(N).normalized(), V(Uref).normalized()
    U = (U - N * U.dot(N)).normalized()
    Vv = N.cross(U)
    uv_plane(P, faces, reg, V(c) - U * radius - Vv * radius, U * 2 * radius, Vv * 2 * radius)


def uv_cyl(P, faces, reg, basis, a_mid, a_half, h0, h1, full=False):
    """u along the angle (increasing with it), v along the axis from h0 to h1; full: the whole turn"""
    c, A_, R0, R1 = basis
    u0, v0, u1, v1 = reg_rect(reg)
    for f in faces:
        angs = []
        for lp in f.loops:
            d = lp.vert.co - c
            angs.append(math.atan2(d.dot(R1), d.dot(R0)))
        if full:
            angs = [a % (2 * math.pi) for a in angs]
            if max(angs) - min(angs) > math.pi:
                angs = [a + 2 * math.pi if a < math.pi else a for a in angs]
        for lp, a in zip(f.loops, angs):
            h = (lp.vert.co - c).dot(A_)
            if full:
                s = a / (2 * math.pi)
                s = s - math.floor(min(angs) / (2 * math.pi))
            else:
                da = (a - a_mid + math.pi) % (2 * math.pi) - math.pi
                s = 0.5 + da / (2 * a_half)
            s = max(0.0, min(1.0, s)) if not full else s
            t = max(0.0, min(1.0, (h - h0) / (h1 - h0)))
            lp[P.uv].uv = (u0 + s * (u1 - u0), v0 + t * (v1 - v0))


def face_angle(f, basis):
    c, A_, R0, R1 = basis
    d = f.calc_center_median() - c
    return math.atan2(d.dot(R1), d.dot(R0))


# ------------------------------------------------------------------------------------------------ helpers on the body
def cr_closed(pts, samples):
    """centripetal Catmull-Rom through closed control points; samples[i] points on segment i (from pts[i])"""
    n, out = len(pts), []
    P_ = [V(p) for p in pts]
    for i in range(n):
        p0, p1, p2, p3 = P_[i - 1], P_[i], P_[(i + 1) % n], P_[(i + 2) % n]
        t0 = 0.0
        t1 = t0 + max(1e-3, (p1 - p0).length ** 0.5)
        t2 = t1 + max(1e-3, (p2 - p1).length ** 0.5)
        t3 = t2 + max(1e-3, (p3 - p2).length ** 0.5)
        for k in range(samples[i]):
            t = t1 + (t2 - t1) * k / samples[i]
            a1 = p0 * ((t1 - t) / (t1 - t0)) + p1 * ((t - t0) / (t1 - t0))
            a2 = p1 * ((t2 - t) / (t2 - t1)) + p2 * ((t - t1) / (t2 - t1))
            a3 = p2 * ((t3 - t) / (t3 - t2)) + p3 * ((t - t2) / (t3 - t2))
            b1 = a1 * ((t2 - t) / (t2 - t0)) + a2 * ((t - t0) / (t2 - t0))
            b2 = a2 * ((t3 - t) / (t3 - t1)) + a3 * ((t - t1) / (t3 - t1))
            out.append(b1 * ((t2 - t) / (t2 - t1)) + b2 * ((t - t1) / (t2 - t1)))
    return out


def interp(knots, x):
    if x <= knots[0][0]:
        return knots[0][1]
    for (x0, y0), (x1, y1) in zip(knots, knots[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return knots[-1][1]


class Surf:
    """ray casts onto what is built so far (to seat buttons and dials on the shell)"""

    def __init__(self, P):
        P.bm.normal_update()
        self.t = BVHTree.FromBMesh(P.bm)

    def hit(self, o, d):
        o, d = V(o), V(d).normalized()
        loc, nor, _, _ = self.t.ray_cast(o, d, 400.0)
        if loc is None:
            raise RuntimeError(f"ray from {tuple(o)} along {tuple(d)} missed")
        if nor.dot(d) > 0:
            nor = -nor
        return loc, nor


def button(P, S, o, d, r, h, label=None, label_up=None, side="dial", top="dial", segs=10, sink=0.4, bevel=0.35):
    """a round button seated where a ray from o along d meets the shell; label: a cell of the buttons strip"""
    loc, nor = S.hit(o, d)
    label_cyl(P, loc - nor * sink, nor, r, h + sink, label, label_up, side, top, segs, bevel)
    return loc, nor


def label_cyl(P, base, nor, r, h, label=None, label_up=None, side="dial", top="dial", segs=10, bevel=0.35):
    up = V(label_up) if label_up is not None else V(0, 1, 0)
    right = up.cross(nor).normalized() if abs(up.dot(nor)) < 0.95 else perp(nor)
    rows, c0, c1, basis = cyl(P, base, nor, r, h, segs if r > 3.2 else 8, bevel, ref=right, bottom=False)
    for row in rows:
        uv_sw(P, row, side)
    if label is not None:
        top_center = base + nor * h
        u0, v0, u1, v1 = cell_rect(label)
        Vv = nor.cross(right)
        rr = r * 1.02

        def fn(f, p, c=top_center, R=right, U_=Vv):
            s = 0.5 + (p - c).dot(R) / (2 * rr)
            t = 0.5 + (p - c).dot(U_) / (2 * rr)
            return (u0 + s * (u1 - u0), v0 + t * (v1 - v0))
        uv_set(P, [c1], fn)
        uv_set(P, rows[-1], fn)
    else:
        uv_sw(P, [c1] + rows[-1], top)


def decal(P, S, o, d, name, w, h, up=(0, 1, 0), lift=0.05, n=(3, 2)):
    """a label printed on the shell: a small grid laid on the surface round where a ray from o along d meets it, w x h
    mm, its u along up x normal (the reader's right), v along up; its UVs the band of a cell (cell_rect) w/h wide"""
    loc, nor = S.hit(o, d)
    upv = V(up)
    right = upv.cross(nor).normalized() if abs(upv.normalized().dot(nor)) < 0.95 else perp(nor)
    upv = nor.cross(right).normalized()
    u0, v0, u1, v1 = cell_rect(name, w / h)
    nu, nv = n
    grid = {}
    for i in range(nu + 1):
        for j in range(nv + 1):
            a, b = i / nu, j / nv
            q0 = loc + right * ((a - 0.5) * w) + upv * ((b - 0.5) * h)
            try:
                q, nq = S.hit(q0 + nor * 3.0, -nor)
            except RuntimeError:
                q, nq = q0, nor
            grid[i, j] = (P.bm.verts.new(q + nq * lift), (u0 + a * (u1 - u0), v0 + b * (v1 - v0)))
    for i in range(nu):
        for j in range(nv):
            vs = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            f = P.bm.faces.new([v for v, _ in vs])
            for lp, (_, uv) in zip(f.loops, vs):
                lp[P.uv].uv = uv
    return loc, nor


# ------------------------------------------------------------------------------------------------ the shell (kit 3)
# Kit 2's shell was lofted slabs: a box of a prism with a lip, a flat grip. Kit 3 models the body as one sculpted
# solid: a signed distance field (mm) built from the D7500's outlines in three views (front x-y, side y-z, plan x-z),
# each part the smooth intersection of its three extruded outlines, the parts smoothly united (the hump into the
# shoulders and the cowl over the mount, the grip into the front), meshed by surface nets and decimated. The outlines
# were fitted to ato's photographs of the D7500 (Wikimedia Commons) by silhouette: see SHELL_FIT.
SHELL_H = 0.42           # voxel (mm)
SHELL_TRIS = 6800        # the shell's triangle budget after decimation (before its texture cuts)
SHELL_FIT = ("outlines fitted by silhouette IoU against ato's D7500 photographs (Wikimedia Commons, CC BY-SA 4.0: "
             "'Nikon D7500 - by ato', '... screen - by ato', '... 18-140mm VR top in', '... side 01', '... side 02'), each "
             "photograph's pose solved with its EXIF focal length (46 mm equivalent)")
_SHELL = {}
GRIP_ZF = [(BASE, 64.0), (-79.0, 68.5), (-76.0, 71.5), (-65.0, 74.0), (-45.0, 75.2), (-25.0, 75.8), (-12.0, 75.8),
           (-5.0, 74.6), (0.0, 72.6), (3.5, 69.8), (6.0, 66.0), (DECK + 1.0, 60.0)]   # the grip's front (z) by height
HUMP_FRONT = [(18.4, PRISM_TOP), (21.4, 8.6), (23.6, 4.0), (23.6, -6.0)]          # its front outline's right half
HUMP_SIDE = [(4.0, 5.0), (4.0, 72.0), (8.5, 74.6), (11.0, 76.0), (12.2, 77.2), (14.0, 76.7), (21.2, 74.3),
             (23.0, 71.5), (PRISM_TOP, 66.0), (PRISM_TOP, 14.0), (23.4, 11.5), (21.6, 9.0), (18.0, 7.0), (12.8, 5.0)]  # (y, z)
HUMP_PLAN = [(-24.5, 4.5), (24.5, 4.5), (24.5, 28.0), (21.0, 77.6), (-21.0, 77.6), (-24.5, 28.0)]        # (x, z)
COWL_SIDE = [(-16.0, 50.0), (-16.0, 62.0), (-5.0, 65.6), (-0.5, 69.5), (4.0, 72.5), (8.0, 74.6), (12.0, 76.0),
             (12.0, 50.0)]                                                                          # (y, z)


def sdf_poly2(px, py, poly):
    """signed distance (negative inside) from points (px, py) to a closed polygon [(x, y)] (Quilez's polygon SDF)"""
    v = np.asarray(poly, np.float64)
    d = (px - v[0, 0]) ** 2 + (py - v[0, 1]) ** 2
    s = np.ones(np.broadcast(px, py).shape)
    for i in range(len(v)):
        j = i - 1
        ex, ey = v[j, 0] - v[i, 0], v[j, 1] - v[i, 1]
        wx, wy = px - v[i, 0], py - v[i, 1]
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12), 0.0, 1.0)
        bx, by = wx - ex * t, wy - ey * t
        d = np.minimum(d, bx * bx + by * by)
        c1, c2, c3 = py >= v[i, 1], py < v[j, 1], ex * wy > ey * wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
    return (s * np.sqrt(d)).astype(np.float32)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b + (a - b) * h - k * h * (1.0 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def fp(pts, radii, n=4):
    """a filleted outline (CCW or CW); radii per vertex; n segments a corner (more for big radii)"""
    ns = [max(1, min(10, int(round(n * max(1.0, r / 3.0) ** 0.5)))) if r > 0.6 else 1 for r in radii]
    return fillet_poly([tuple(p) for p in pts], radii, ns)


def mirror_x(half):
    """a closed outline from its right half (x > 0, listed top to bottom), mirrored about x = 0"""
    return [(x, y) for x, y in half] + [(-x, y) for x, y in reversed(half)]


def shell_field():
    """the body's distance field on a grid: (F, origin, h)"""
    h = SHELL_H
    xs = np.arange(-86.0, 60.0 + h, h)
    ys = np.arange(-84.0, 28.0 + h, h)
    zs = np.arange(-1.0, 81.0 + h, h)
    X2, Y2 = np.meshgrid(xs, ys, indexing="ij")          # front outlines (x, y)
    Ys, Zs = np.meshgrid(ys, zs, indexing="ij")          # side outlines (y, z)
    Xp, Zp = np.meshgrid(xs, zs, indexing="ij")          # plans (x, z)

    def part(front, side, plan, k):
        F = sdf_poly2(X2, Y2, front)[:, :, None]
        S = sdf_poly2(Ys, Zs, side)[None, :, :]
        T = sdf_poly2(Xp, Zp, plan)[:, None, :]
        return smax(smax(F, S, k), T, k)

    # --- the core: rear plate (z 7) to the front plates; the ports end rounded in plan
    core = part(fp([(-50.0, BASE), (X_L, BASE), (X_L, -3.2), (X_LU, -1.6), (X_LU, DECK), (-50.0, DECK)],
                   [0.5, 9.0, 1.2, 1.2, 4.0, 0.5]),
                fp([(BASE, 7.0), (BASE, 66.2), (DECK, 66.2), (DECK, 7.0)], [3.0, 2.5, 3.5, 3.0]),
                fp([(-50.0, 7.0), (X_L, 7.0), (X_L, 66.2), (34.0, 66.2), (31.0, 62.5), (-50.0, 62.5)],
                   [0.5, 4.0, 21.0, 1.5, 1.5, 0.5]), 1.2)

    # --- the grip: its plan swells forward (to z 75.8) from the base to the top front, under a rounded top
    G = np.full((len(xs), len(ys), len(zs)), 1e3, np.float32)
    gx = xs < -32.0
    Xg, Zg = np.meshgrid(xs[gx], zs, indexing="ij")
    ctrl = [(-38.0, 7.3), (-38.3, 61.0), (-42.5, 66.6), (-48.0, 71.4), (-53.5, 74.6), (-58.5, 75.8), (-64.5, 75.0),
            (-70.5, 71.8), (-75.6, 65.6), (-79.4, 56.0), (-81.6, 43.0), (-81.6, 15.0), (-80.6, 6.0), (-70.0, 3.0),
            (-62.0, 6.8), (-48.0, 7.3)]
    zf_knots = GRIP_ZF
    front_g = fp([(-40.0, BASE), (X_G, BASE), (X_G, DECK), (-40.0, DECK)], [0.5, 5.5, 18.0, 0.5])
    Fg = sdf_poly2(X2, Y2, front_g)
    for j, y in enumerate(ys):
        if y < BASE - 1.0 or y > DECK + 1.0:
            continue
        zf = interp(zf_knots, y)
        thumb = max(0.0, min(1.0, (y + 76.0) / 6.0, (-8.0 - y) / 6.0))
        pts = []
        for (x, z) in ctrl:
            if z > 40:
                z = 62.0 + (z - 62.0) * (zf - 62.0) / (75.8 - 62.0)
            pts.append((x, z))
        pts[12] = (pts[12][0], 7.0 - 1.0 * thumb)
        pts[13] = (pts[13][0], 7.0 - 4.0 * thumb)
        pts[14] = (pts[14][0], 7.0 - 0.2 * thumb)
        curve = [(p.x, p.y) for p in cr_closed(pts, [2] * len(pts))]
        G[gx, j, :] = sdf_poly2(Xg, Zg, curve)
    grip = smax(G, Fg[:, :, None], 1.5)

    # --- the hump: the pentaprism's housing with the flash in it, one form: flanks sloping out into the shoulders,
    # the top rounded front to back (the hot shoe on it), the face leaning back over the Nikon plate, its ledge
    hump = part(fp(mirror_x(HUMP_FRONT), [9.0, 3.0, 1.0, 0.5, 0.5, 1.0, 3.0, 9.0]),
                fp(HUMP_SIDE, [0.5] * len(HUMP_SIDE)),
                fp(HUMP_PLAN, [1.0, 1.0, 10.0, 4.5, 4.5, 10.0]), 1.6)
    # the cowl over the mount: from under the plate's ledge down and out round the mount's top
    cowl = part(fp([(-21.0, 10.5), (21.0, 10.5), (37.5, -4.5), (37.5, -14.0), (-37.5, -14.0), (-37.5, -4.5)],
                   [3.0, 3.0, 5.0, 1.0, 1.0, 5.0]),
                fp(COWL_SIDE, [0.5, 0.5, 4.0, 5.0, 5.0, 2.0, 0.5, 0.5]),
                fp([(-37.5, 50.0), (37.5, 50.0), (37.5, 66.0), (19.0, 76.2), (-19.0, 76.2), (-37.5, 66.0)],
                   [0.5, 0.5, 6.0, 9.0, 9.0, 6.0]), 1.6)
    # the mount's flange: a raised ring, and the mirror box behind the bayonet
    R = np.sqrt(xs[:, None, None] ** 2 + (ys[None, :, None] - AX_Y) ** 2)
    Zb = zs[None, None, :]
    flange = np.maximum(np.maximum(R - 36.2, 21.0 - R), Zb - 63.6)
    flange = smax(flange, 50.0 - Zb, 0.5)
    box = np.maximum(np.maximum(R - 21.9, 52.0 - Zb), Zb - 90.0)   # the F mount's 44 mm throat

    kz = np.clip((zs - 50.0) / 10.0, 0.0, 1.0)[None, None, :] * 2.8 + 0.4   # a fillet at the front only
    body = smin(core, grip, kz)
    body = smin(body, hump, 2.6)
    body = smin(body, smax(cowl, 36.4 - R, 1.0), 2.2)
    body = smin(body, flange, 0.8)
    body = smax(body, -box, 0.6)
    return body, (xs[0], ys[0], zs[0]), h


def surface_nets(F, origin, h):
    """naive surface nets: a vertex per sign-changing cell (the mean of its edges' crossings), a quad per crossing edge"""
    s = F < 0
    nx, ny, nz = F.shape
    C8 = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
    E12 = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]
    anyin = np.zeros((nx - 1, ny - 1, nz - 1), bool)
    allin = np.ones((nx - 1, ny - 1, nz - 1), bool)
    for (i, j, k) in C8:
        sl = s[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k]
        anyin |= sl
        allin &= sl
    act = anyin & ~allin
    ci = np.nonzero(act)
    fv = [F[ci[0] + i, ci[1] + j, ci[2] + k].astype(np.float64) for (i, j, k) in C8]
    acc = np.zeros((len(ci[0]), 3))
    cnt = np.zeros(len(ci[0]))
    for a_, b_ in E12:
        fa, fb = fv[a_], fv[b_]
        ch = (fa < 0) != (fb < 0)
        t = np.where(ch, fa / np.where(ch, fa - fb, 1.0), 0.0)
        pa, pb = np.array(C8[a_], float), np.array(C8[b_], float)
        acc[ch] += pa + t[ch, None] * (pb - pa)
        cnt[ch] += 1
    verts = (np.stack(ci, 1) + acc / cnt[:, None]) * h + np.array(origin)
    vid = np.full(act.shape, -1, np.int64)
    vid[ci] = np.arange(len(ci[0]))
    quads = []
    for ax in range(3):
        o = [d for d in range(3) if d != ax]
        a = [slice(None)] * 3
        b = [slice(None)] * 3
        a[ax], b[ax] = slice(0, -1), slice(1, None)
        sa = s[tuple(a)]
        idx = np.nonzero(sa != s[tuple(b)])
        ok = (idx[o[0]] >= 1) & (idx[o[1]] >= 1) & (idx[o[0]] < F.shape[o[0]] - 1) & (idx[o[1]] < F.shape[o[1]] - 1)
        i = [ii[ok] for ii in idx]
        inside_first = sa[tuple(i)]

        def cell(d0, d1):
            c = [i[0].copy(), i[1].copy(), i[2].copy()]
            c[o[0]] += d0
            c[o[1]] += d1
            return vid[tuple(c)]
        q = np.stack([cell(-1, -1), cell(0, -1), cell(0, 0), cell(-1, 0)], 1)
        flip = ~inside_first if ax != 1 else inside_first
        q[flip] = q[flip][:, ::-1]
        quads.append(q)
    return verts, np.concatenate(quads)


def shell_mesh():
    """the decimated shell: (verts mm, faces) cached for every build_body"""
    if "mesh" in _SHELL:
        return _SHELL["mesh"]
    F, origin, h = shell_field()
    verts, quads = surface_nets(F, origin, h)
    me = bpy.data.meshes.new("shell-tmp")
    me.from_pydata(verts.tolist(), [], quads.tolist())
    me.validate()
    ob = bpy.data.objects.new("shell-tmp", me)
    bpy.context.scene.collection.objects.link(ob)
    sm = ob.modifiers.new("smooth", "LAPLACIANSMOOTH")
    sm.iterations, sm.lambda_factor, sm.use_volume_preserve = 2, 0.25, True
    tri = ob.modifiers.new("tri", "TRIANGULATE")
    dec = ob.modifiers.new("dec", "DECIMATE")
    dec.ratio = SHELL_TRIS / max(1, 2 * len(quads))
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    m2 = ev.to_mesh()
    vs = [tuple(v.co) for v in m2.vertices]
    fs = [tuple(p.vertices) for p in m2.polygons]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    _SHELL["mesh"] = (vs, fs)
    print("SHELL", len(verts), "net verts", len(quads), "quads ->", len(fs), "faces")
    return _SHELL["mesh"]


def build_shell(P):
    """the shell into P (the first geometry in it), cut along its texture boundaries so the rubber, the stripe and the
    plastic meet along straight edges rather than the decimated triangles' teeth, and its UVs"""
    vs, fs = shell_mesh()
    bm = P.bm
    vv = [bm.verts.new(V(v)) for v in vs]
    for f in fs:
        try:
            bm.faces.new([vv[i] for i in f])
        except ValueError:
            pass
    cuts = [  # (axis, value, where (centroid test))
        (1, -77.5, lambda c: c.x < -40.0), (1, STRIPE_Y[0], lambda c: c.x < -40.0), (1, STRIPE_Y[1], lambda c: c.x < -40.0),
        (1, -72.0, lambda c: c.x < -55.0 and c.z < 15.0), (1, -12.0, lambda c: c.x < -55.0 and c.z < 15.0),
        (0, -61.0, lambda c: c.z < 15.0 and c.y < -9.0), (0, -44.0, lambda c: c.z > 55.0 and c.y < -9.0),
        (1, -6.5, lambda c: c.x > 30.0), (0, 34.5, lambda c: c.x > 30.0 and c.z > 55.0), (2, 42.0, lambda c: c.x > 45.0)]
    for ax, val, where in cuts:
        fsel = [f for f in bm.faces if where(f.calc_center_median())]
        geom = list({v for f in fsel for v in f.verts}) + list({e for f in fsel for e in f.edges}) + fsel
        co, no = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        co[ax], no[ax] = val, 1.0
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-4, plane_co=co, plane_no=no)
    faces = list(bm.faces)
    for f in faces:
        f.normal_update()
    u0s, v0s, u1s, v1s = reg_rect("stripe")
    cx, cz = STRIPE_C

    def stripe_uv(f, p):
        th = math.degrees(math.atan2(p.x - cx, p.z - cz))
        return (u0s + (STRIPE_TH[0] - th) / (STRIPE_TH[0] - STRIPE_TH[1]) * (u1s - u0s),
                v0s + (p.y - STRIPE_Y[0]) / (STRIPE_Y[1] - STRIPE_Y[0]) * (v1s - v0s))

    def rubber(f, n, side_plane):
        if abs(n.z) >= abs(n.x):
            uv_plane(P, [f], "rubber", (-90, -80, 0), (73, 0, 0), (0, 73, 0))
        else:
            uv_plane(P, [f], "rubber", *side_plane)
    for f in faces:
        c = f.calc_center_median()
        n = f.normal
        r_ax = math.hypot(c.x, c.y - AX_Y)
        th = math.degrees(math.atan2(c.x - cx, c.z - cz))
        if r_ax < 22.4 and c.z > 51.0:
            uv_sw(P, [f], "inner")
        elif r_ax < 36.6 and c.z > 58.0 and c.y < 0.0:
            uv_sw(P, [f], "dial")
        elif c.x < -44.0 and STRIPE_Y[0] < c.y < STRIPE_Y[1] and STRIPE_TH[1] < th < STRIPE_TH[0] and n.z > -0.3:
            uv_set(P, [f], stripe_uv)
        elif c.x < -44.0 and -77.5 < c.y < STRIPE_Y[0] and (n.z > -0.3 or c.z > 30.0):
            rubber(f, n, ((0, -80, 0), (0, 0, 73), (0, 73, 0)))
        elif c.x < -61.0 and -72.0 < c.y < -12.0 and c.z < 15.0 and n.z < -0.3:
            rubber(f, n, ((0, -80, 0), (0, 0, 73), (0, 73, 0)))
        elif c.x > 34.5 and c.y < -6.5 and c.z > 42.0 and (n.z > 0.3 or n.x > 0.3):
            rubber(f, n, ((X_L, -80, 75), (0, 0, -73), (0, 73, 0)))
        else:
            uv_sw(P, [f], "body")
    return faces


# ------------------------------------------------------------------------------------------------ the body
SCREEN_PANEL = (-39.7, 38.5, -75.8, -11.0)      # x0, x1, y0, y1 of the tilting panel (mm), its rear face at z 4.5
SCREEN_GLASS = (-33.1, 31.9, -64.6, -15.8)      # the 3.2" 4:3 display under the glass, 65.0 x 48.8 mm
SCREEN_PIVOT = (-0.6, -11.0, 6.0)               # the panel's top edge, mid-thickness: the hinge it tilts up about


def build_screen(Pf, Pg):
    """the tilting monitor: its panel (Pf, the kit material) and the glass over its display (Pg, its own material, UVs
    0-1 over the display: u from his left edge to his right, v from the bottom up), camera-frame mm"""
    x0, x1, y0, y1 = SCREEN_PANEL
    fr = frame((0, 0, 0), (1, 0, 0), (0, 1, 0))
    _, c0, c1, allf = slab(Pf, fr, lambda d: rrect(x0 + d, x1 - d, y0 + d, y1 - d, 3.5 - d, 3), 4.5, 7.4, 1.0, 0.0, 2)
    uv_sw(Pf, allf, "gloss")
    uv_plane(Pf, [f for f in allf if f.normal.z < -0.7], "rearlcd", (x1, y0, 4.5), (x0 - x1, 0, 0), (0, y1 - y0, 0))
    gx0, gx1, gy0, gy1 = SCREEN_GLASS
    bm = Pg.bm
    vs = [bm.verts.new(V(x, y, 4.46)) for x, y in ((gx1, gy0), (gx1, gy1), (gx0, gy1), (gx0, gy0))]
    f = bm.faces.new(vs)  # facing -z, toward him
    for lp in f.loops:
        p = lp.vert.co
        lp[Pg.uv].uv = ((gx1 - p.x) / (gx1 - gx0), (p.y - gy0) / (gy1 - gy0))
    f.normal_update()
    if f.normal.z > 0:
        bmesh.ops.reverse_faces(bm, faces=[f])


PLATE = (12.7, 21.0, 18.0, 16.0, 3.2)   # the Nikon plate on the hump's face: bottom y, top y, bottom and top half-widths,
                                        # its top corners' radius (mm); from ato's front photograph by the solved pose
PLATE_FRAME = (1.1, 0.5)                # the raised frame round it: width, height (mm)


def plate_outline(grow=0.0, n=4):
    y0, y1, w0, w1, r = PLATE
    pts = [(-w0 - grow, y0 - grow), (w0 + grow, y0 - grow), (w1 + grow, y1 + grow), (-w1 - grow, y1 + grow)]
    return fillet_poly(pts, [0.6 + grow, 0.6 + grow, r + grow, r + grow], [1, 1, n, n])


def build_plate(P, S):
    """the recessed, textured plate with "Nikon" on the hump's face, and the raised frame round it, laid on the shell"""
    def seat(x, y, lift):
        loc, nor = S.hit((x, y, 120.0), (0, 0, -1))
        return loc + nor * lift
    fw, fh = PLATE_FRAME
    inner, outer = plate_outline(0.0), plate_outline(fw)
    loops = [[seat(x, y, -0.2) for x, y in outer], [seat(x, y, fh) for x, y in outer],
             [seat(x, y, fh) for x, y in inner], [seat(x, y, 0.08) for x, y in inner]]
    faces, _, _, _ = loft(P, loops, True, False, False)
    uv_sw(P, faces, "body")
    # the plate: a grid over the trapezoid, its UVs the "nikon" region (painted for a face 56 x 14 mm from y 9, the
    # letters' baseline at 10.7; here raised so they sit in the plate's middle)
    y0, y1, w0, w1, _ = PLATE
    nu, nv = 10, 4
    u0, v0, u1, v1 = reg_rect("nikon")
    lift = (y0 + y1) / 2 - 3.15 - 10.7       # the letters' baseline moved from y 10.7 to centre them
    grid = {}
    for i in range(nu + 1):
        for j in range(nv + 1):
            b = j / nv
            y = y0 + 0.15 + (y1 - y0 - 0.3) * b
            hw = (w0 + (w1 - w0) * b) - 0.15
            if b > 0.6:  # inside the rounded top corners
                hw -= PLATE[4] * (1 - math.cos(math.asin(min(1.0, (b - 0.6) / 0.4)))) * 0.9
            x = -hw + 2 * hw * i / nu
            q = seat(x, y, 0.1)
            grid[i, j] = (P.bm.verts.new(q), (u0 + (x + 28.0) / 56.0 * (u1 - u0), v0 + (y - 9.0 - lift) / 14.0 * (v1 - v0)))
    for i in range(nu):
        for j in range(nv):
            vs = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            f = P.bm.faces.new([v for v, _ in vs])
            for lp, (_, uv) in zip(f.loops, vs):
                lp[P.uv].uv = uv



def build_body(P):
    bm = P.bm
    build_shell(P)

    # --- the lens mount: black ring, chrome bayonet
    rows, c0, c1, basis = lathe(P, (0, AX_Y, 62.0), (0, 0, 1), [(23.2, 0.0), (32.6, 0.3), (32.6, 2.4), (32.0, 3.0),
                                                                 (22.6, 3.0), (22.0, 2.4), (22.0, 0.0)], 40, False, False)
    for i, row in enumerate(rows):
        uv_sw(P, row, "dial" if i in (0, 5) else "chrome")

    # --- the eyecup (the rear screen is its own node: build_screen)

    inner = rrect(-9.6, 9.6, -6.0, 6.2, 2.5, 3)
    outer = lambda d: rrect(-22.0 + d, 22.0 - d, -9.0 + d, 10.4 - d, (6 - d, 6 - d, 8 - d, 8 - d), 3)
    loops = [[V(u, v, 3.2) for u, v in inner], [V(u, v, 0.4) for u, v in inner],
             [V(u, v, 0.0) for u, v in rrect(-10.6, 10.6, -7.0, 7.2, 3.2, 3)],
             [V(u, v, 0.0) for u, v in outer(1.4)], [V(u, v, 0.5) for u, v in outer(0.4)],
             [V(u, v, 1.6) for u, v in outer(0.0)], [V(u, v, 10.5) for u, v in outer(0.0)]]
    faces, c0, c1, allf = loft(P, loops, True, True, True)
    uv_sw(P, allf, "rubber")
    uv_plane(P, [c0], "eyepiece", (9.6, -6.0, 3.2), (-19.2, 0, 0), (0, 12.2, 0))

    # --- the hot shoe
    for f in rbox(P, (0, PRISM_TOP + 0.4, 23.3), (19.2, 1.4, 16.4), "y", 1.0, 0.3)[3]:
        uv_sw(P, [f], "dial")
    y0 = PRISM_TOP + 0.6
    for sx in (-1, 1):
        rail = [(7.0, y0), (9.6, y0), (9.6, y0 + 2.6), (6.2, y0 + 2.6), (6.2, y0 + 2.0), (7.0, y0 + 2.0)]
        if sx < 0:
            rail = [(-x, y) for x, y in reversed(rail)]
        _, _, _, allf = slab(P, frame((0, 0, 0), (1, 0, 0), (0, 1, 0)), lambda d, r_=rail: r_, 15.3, 31.3)
        uv_sw(P, allf, "chrome")

    # --- the top status LCD
    _, _, c1, allf = rbox(P, (-50.5, DECK + 0.25, 22.0), (42.0, 0.6, 22.0), "y", 2.0, 0.2, 1, 2)
    uv_sw(P, allf, "gloss")
    uv_plane(P, [c1], "toplcd", (-29.5, DECK + 0.55, 11.0), (-42.0, 0, 0), (0, 0, 22.0))

    # --- the left section's details: port covers, the card door (grip side)
    for (z0, z1, y0, y1) in [(10.0, 42.0, -52.0, -18.0), (10.0, 42.0, -73.5, -55.5)]:
        _, _, _, allf = rbox(P, (X_L + 0.05, (y0 + y1) / 2, (z0 + z1) / 2), (0.5, y1 - y0, z1 - z0), "x", 2.0, 0.2)
        uv_plane(P, allf, "rubber", (X_L, -80, 75), (0, 0, -73), (0, 73, 0))
    _, _, _, allf = rbox(P, (X_G - 0.02, -54.5, 30.5), (0.5, 35.0, 19.0), "x", 2.0, 0.2)
    uv_sw(P, allf, "body")

    # --- the strap lugs: flat D rings
    for (cx, cy, cz, side) in [(X_G - 2.6, -8.6, 18.0, -1), (X_L + 2.6, -4.6, 25.5, 1)]:
        frl = frame((cx, cy, cz), (0, 0, 1), (1, 0, 0))
        outer_l = rrect(-7.8, 7.8, -3.4, 3.4, 2.8, 2)
        inner_l = rrect(-5.4, 5.4, -1.3 + 0.4 * side, 1.3 + 0.4 * side, 1.1, 2)
        loops = [[fpt(frl, u, v, -0.9) for u, v in outer_l], [fpt(frl, u, v, 0.9) for u, v in outer_l],
                 [fpt(frl, u, v, 0.9) for u, v in inner_l], [fpt(frl, u, v, -0.9) for u, v in inner_l]]
        faces, _, _, _ = loft(P, loops, True, False, False, wrap=True)
        uv_sw(P, faces, "lugmetal")

    S = Surf(P)  # ---------------------------------------------------------------- seated on the shell from here
    build_plate(P, S)
    # --- the D7500 badge (a thin plate on the rubber)
    loc, nor = S.hit((44.2, -14.8, 100), (0, 0, -1))
    _, _, c1, allf = rbox(P, loc + V(0, 0, 0.1), (14.0, 4.7, 0.7), "z", 1.0, 0.2, 1, 2)
    uv_sw(P, allf, "gloss")
    uv_plane(P, [c1], "d7500", (37.2, -17.425, 0), (14.0, 0, 0), (0, 5.25, 0))

    # --- the mode dial on its release-mode collar (left deck)
    loc, nor = S.hit((MODE_DIAL[0], 40.0, MODE_DIAL[1]), (0, -1, 0))
    b = loc - V(0, 0.3, 0)
    rows, c0, c1, basis = lathe(P, b, (0, 1, 0), [(11.6, 0.0), (11.6, 4.6), (11.1, 5.2), (9.6, 5.2)], 48, False, True,
                                ref=(-1, 0, 0), teeth={0: 0.45, 1: 0.45})
    for row in rows:
        uv_sw(P, row, "dial")
    uv_cyl(P, rows[0], "collarside", basis, 0, 0, 0.0, 4.6, full=True)
    uv_sw(P, [c1], "dial")
    cu0, cv0, cu1, cv1 = reg_rect("collartop")
    ctr = V(b)

    def collar_uv(f, p):  # u: clockwise from the front seen from above; v: outward
        phi = math.atan2(-(p.x - ctr.x), p.z - ctr.z) % (2 * math.pi)
        r = math.hypot(p.x - ctr.x, p.z - ctr.z)
        return (cu0 + (phi / (2 * math.pi)) * (cu1 - cu0), cv0 + max(0.0, min(1.0, (r - 9.6) / 2.0)) * (cv1 - cv0))
    for f in rows[1] + rows[2]:
        angs = [math.atan2(-(lp.vert.co.x - ctr.x), lp.vert.co.z - ctr.z) % (2 * math.pi) for lp in f.loops]
        wrap = max(angs) - min(angs) > math.pi
        for lp, a in zip(f.loops, angs):
            u, v = collar_uv(f, lp.vert.co)
            if wrap and a < math.pi:
                u = cu0 + ((a + 2 * math.pi) / (2 * math.pi)) * (cu1 - cu0)
            lp[P.uv].uv = (u, v)
    rows, c0, c1, basis = lathe(P, b + V(0, 5.3, 0), (0, 1, 0), [(9.8, 0.0), (9.8, 6.0), (9.2, 6.9)], 36, False, True,
                                ref=(-1, 0, 0), teeth={0: 0.5, 1: 0.5})
    for row in rows:
        uv_sw(P, row, "dial")
    uv_disc(P, [c1] + rows[-1], "modedial", b + V(0, 12.2, 0), (0, 1, 0), (-1, 0, 0), 9.8)
    rows, c0, c1, _ = cyl(P, b + V(0, 11.9, 0), (0, 1, 0), 3.0, 1.3, 12, 0.3, bottom=False)
    uv_sw(P, [c1] + [f for r in rows for f in r], "dial")
    _, _, _, allf = rbox(P, b + V(-10.2, 2.4, -6.0), (4.5, 3.0, 3.0), "y", 0.8, 0.4)  # the collar's lock tab
    uv_sw(P, allf, "dial")

    # --- the shutter release on its on/off collar, the buttons behind it
    loc, nor = S.hit((-59.0, 40.0, 61.0), (0, -1, 0))
    b = loc - nor * 0.5
    fwd = (V(0, 0, 1) - nor * nor.z).normalized()
    rows, c0, c1, basis = lathe(P, b, nor, [(11.2, 0.0), (11.2, 1.7), (10.4, 2.2)], 32, False, True,
                                ref=fwd, teeth={0: 0.3, 1: 0.3})
    uv_sw(P, [f for r in rows for f in r] + [c1], "dial")
    lever_dir = (fwd + V(1, 0, 0) * 0.9).normalized()
    lc = b + nor * 1.2 + lever_dir * 12.2
    _, _, _, allf = rbox(P, lc, (5.2, 1.6, 5.2), "y", 1.6, 0.4)
    uv_sw(P, allf, "dial")
    rows, c0, c1, basis = lathe(P, b + nor * 2.0, nor, [(5.0, 0.0), (5.0, 1.3), (4.3, 1.9), (2.4, 2.25), (0.6, 2.3)], 18,
                                False, True, ref=fwd)
    uv_sw(P, [f for r in rows for f in r] + [c1], "dial")
    shutter_top = b + nor * 4.3
    button(P, S, (-62.6, 40.0, 42.4), (0, -1, 0), 3.3, 1.3, "ISO", (0, 0, 1))
    button(P, S, (-51.0, 40.0, 44.7), (0, -1, 0), 3.0, 1.2, "MOVIE", (0, 0, 1))
    button(P, S, (-70.0, 40.0, 46.0), (0, -1, 0), 3.3, 1.3, "EXP", (0, 0, 1))

    # --- the command dials: the front one at the grip's top, the main one at the back
    for (c, r, t) in [((-58.0, -9.6, 66.8), 9.8, 3.4), ((-66.5, -4.4, 12.6), 9.8, 3.2)]:
        rows, c0, c1, _ = lathe(P, V(c) - V(0, t / 2, 0), (0, 1, 0), [(9.0, 0.0), (r, 0.5), (r, t - 0.5), (9.0, t)], 24,
                                True, True, teeth={1: 0.55, 2: 0.55})
        uv_sw(P, [f for rr in rows for f in rr] + [c0, c1], "dial")

    # --- the front: AF-assist lamp, Fn, Pv, lens release, AF-mode selector, IR window, flash and BKT buttons
    loc, nor = S.hit((-38.0, 0.6, 100), (0, 0, -1))
    rows, c0, c1, _ = cyl(P, loc - nor * 1.0, nor, 3.5, 2.0, 16, 0.4, bottom=False)
    uv_sw(P, [f for r in rows for f in r] + [c1], "dial")
    rows, c0, c1, _ = cyl(P, loc + nor * 0.6, nor, 2.5, 0.6, 16, 0.25, bottom=False)
    uv_sw(P, [f for r in rows for f in r] + [c1], "orange")
    button(P, S, (-40.5, -25.5, 100), (0, 0, -1), 2.9, 1.0, "L_FN1")
    button(P, S, (-28.0, -69.4, 100), (0, 0, -1), 2.9, 1.0)
    button(P, S, (42.4, -33.8, 100), (0, 0, -1), 4.6, 2.4)
    loc, nor = button(P, S, (38.7, -56.6, 100), (0, 0, -1), 4.4, 2.6)
    _, _, _, allf = rbox(P, loc + nor * 1.6 + V(-4.6, -2.2, 0), (6.0, 2.4, 2.4), "z", 0.9, 0.4)
    uv_sw(P, allf, "dial")
    loc, nor = S.hit((38.0, -3.8, 100), (0, 0, -1))
    _, _, _, allf = rbox(P, loc, (7.6, 4.6, 0.6), "z", 1.2, 0.15)
    uv_sw(P, allf, "gloss")
    for (y, z), lab in zip([(1.0, 67.0), (-3.8, 63.5)], ("FLASH", "BKT")):
        o = V(60.0, y, z + 32.0)
        button(P, S, o, V(24.0, y, z) - o, 2.6, 1.0, lab, (0, 1, 0))

    # --- the back: the left column, play and delete, AE-L/AF-L, multi-selector, i, Lv, the diopter wheel
    back = (0, 0, 1)
    for lab, (x, y) in [("MENU", (45.6, -19.0)), ("WB", (45.6, -31.2)), ("QUAL", (45.6, -42.8)), ("ZOOMOUT", (45.6, -54.8)),
                        ("info", (45.6, -67.6)), ("PLAY", (42.2, -2.0)), ("TRASH", (30.6, -0.6))]:
        button(P, S, (x, y, -30.0), back, 3.6, 1.6, lab)
    button(P, S, (-40.5, -1.7, -30.0), back, 4.4, 1.6, "AEL")
    button(P, S, (-58.5, -57.7, -30.0), back, 3.6, 1.5, "i")
    loc, nor = button(P, S, (-50.1, -68.3, -30.0), back, 4.2, 1.6, "Lv")
    _, _, _, allf = rbox(P, loc + nor * 0.8 + V(-6.0, 0.6, 0), (6.5, 3.0, 1.6), "z", 1.2, 0.4)
    uv_sw(P, allf, "dial")
    loc, nor = S.hit((-51.2, -35.5, -30.0), back)
    rows, c0, c1, basis = lathe(P, loc - nor * 0.4, nor, [(8.2, 0.0), (8.2, 2.2), (7.5, 3.0), (4.4, 3.2)], 28,
                                False, True, ref=(-1, 0, 0))
    uv_sw(P, [f for r in rows for f in r], "dial")
    uv_disc(P, rows[-1] + [c1], "msel", loc - nor * 0.4 + nor * 3.1, nor, (-1, 0, 0), 8.2)   # its four arrows
    label_cyl(P, loc + nor * 2.4, nor, 3.7, 1.2, "OK", (0, 1, 0))
    _, _, _, allf = rbox(P, loc + V(0, -10.6, -1.4), (5.4, 3.2, 2.2), "z", 1.2, 0.5)
    uv_sw(P, allf, "dial")
    rows, c0, c1, _ = lathe(P, (-22.3, 8.0, 8.5), (-1, 0, 0), [(4.2, 0.0), (4.2, 2.6), (3.4, 3.0)], 16, False, True,
                            teeth={0: 0.35, 1: 0.35})
    uv_sw(P, [f for r in rows for f in r] + [c1], "dial")

    # --- the two screws over the mount
    for sx_ in (-19.2, 23.6):
        loc, nor = S.hit((sx_, 1.0, 100), (0, 0, -1))
        rows, c0, c1, _ = cyl(P, loc - nor * 0.3, nor, 1.9, 0.6, 12, 0.25, bottom=False)
        uv_sw(P, [f for r in rows for f in r] + [c1], "lugmetal")
    # --- the release-mode dial's lock release, behind the collar
    button(P, S, (47.6, 40.0, 12.6), (0, -1, 0), 2.3, 1.0)
    # --- what is printed on the body (decal(): a ray to the shell, a label laid on it)
    S = Surf(P)
    bk, dn, fw = (0, 0, 1), (0, -1, 0), (0, 0, -1)
    decal(P, S, (43.9, -26.0, -30), bk, "L_WB", 4.0, 2.0)
    decal(P, S, (43.9, -37.3, -30), bk, "L_QUAL", 5.0, 1.6)
    decal(P, S, (43.3, -48.6, -30), bk, "L_METER", 3.4, 3.4, n=(2, 2))
    decal(P, S, (40.6, -59.0, -30), bk, "L_EXPDOT", 1.2, 1.2, n=(1, 1))
    decal(P, S, (25.8, 5.4, -30), bk, "L_FORMAT", 3.9, 1.17)
    decal(P, S, (-45.0, -25.4, -30), bk, "L_FOCUSLOCK", 6.4, 3.2)
    decal(P, S, (-43.4, -57.4, -30), bk, "L_LV", 7.4, 4.0)
    decal(P, S, (-27.8, -63.4, 100), fw, "L_FN2", 4.4, 2.2)
    decal(P, S, (30.3, -19.8, 100), fw, "L_MOUNTDOT", 1.5, 1.5, n=(1, 1))
    decal(P, S, (45.4, -56.6, 100), fw, "L_AFM", 2.2, 2.2, n=(1, 1))
    decal(P, S, (-61.4, 40.0, 49.3), dn, "L_POWER", 6.8, 2.1, up=(0, 0, 1))
    decal(P, S, (-62.6, 40.0, 36.4), dn, "L_FORMAT2", 3.7, 1.11, up=(0, 0, 1))
    decal(P, S, (-74.6, 40.0, 42.8), dn, "L_EXPDOT", 0.9, 0.9, up=(0, 0, 1), n=(1, 1))
    decal(P, S, (-74.6, 40.0, 18.5), dn, "L_FPLANE", 3.2, 1.6, up=(0, 0, 1), n=(2, 1))
    decal(P, S, (MODE_DIAL[0] + 2.3, 40.0, 12.3), dn, "L_INDEX", 0.5, 1.6, up=(-0.174, 0, 0.985), n=(1, 1))
    decal(P, S, (26.4, 13.2, 25.5), (-1, 0, 0), "L_INDEX", 0.5, 1.6, up=(0, 1, 0), n=(1, 1))
    decal(P, S, (100, -35.0, 26.0), (-1, 0, 0), "L_PORTS", 15.0, 15.0, up=(0, 1, 0), n=(3, 3))

    # --- the bottom: the tripod socket (a chrome ring round a dark thread)
    rows, c0, c1, _ = lathe(P, (SOCKET[0], BASE + 0.25, SOCKET[2]), (0, -1, 0), [(4.6, 0.0), (4.6, 0.3), (3.2, 0.3)], 24, False, True)
    uv_sw(P, [f for r in rows for f in r], "chrome")
    uv_sw(P, [c1], "inner")
    # the fingers' anchor: 1.8 mm off the grip's front where they wrap it (kit 2 had it at z 72 off a front at 70.2;
    # kit 3's grip swells forward to about 75 there, as the photographs show)
    loc, nor = Surf(P).hit((-62.0, -36.0, 120.0), (0, 0, -1))
    return {"shutter": shutter_top, "gripFingers": V(-62.0, -36.0, round(loc.z + 1.8, 2))}


# ------------------------------------------------------------------------------------------------ the lenses
def build_lens(P, kind):
    c = V(0, AX_Y, FLANGE)
    Z = (0, 0, 1)
    if kind == "sigma30":
        prof = [(31.4, -0.6), (32.3, 0.6), (32.3, 9.0), (36.6, 10.0), (37.1, 11.2), (37.1, 33.0), (36.5, 33.6), (36.5, 34.6),
                (37.1, 35.3), (37.1, 52.0), (36.2, 52.8), (36.0, 59.5), (35.6, 60.3), (35.6, 62.6), (34.9, 63.3), (31.0, 63.3),
                (27.2, 60.8), (26.0, 59.9), (16.0, 60.6), (5.0, 61.0)]
        band = (4, 37.1, 11.2, 33.0)  # ring index, radius, h0, h1
        ribs = [8]
        front_face, bevel, glass0 = 14, (15, 16), 17
        length, dia, support_h = 63.3, 74.2, 43.5
    else:
        prof = [(31.4, -0.6), (32.2, 1.0), (35.0, 8.0), (38.8, 14.0), (41.5, 19.8), (41.5, 33.0), (41.0, 33.6), (41.0, 48.5),
                (41.3, 49.2), (41.3, 58.0), (41.5, 58.6), (41.5, 108.0), (40.6, 108.8), (40.6, 113.5), (40.0, 114.5),
                (40.0, 119.2), (39.2, 120.0), (35.5, 120.0), (32.5, 116.5), (31.5, 115.8), (16.0, 116.8), (5.0, 117.3)]
        band = (6, 41.0, 33.6, 48.5)
        ribs = [4]
        front_face, bevel, glass0 = 16, (17, 18), 19
        length, dia, support_h = 120.0, 83.0, 87.0
    rows, c0, c1, basis = lathe(P, c, Z, prof, 48, True, True, ref=(1, 0, 0))
    up = math.pi / 2
    for i, row in enumerate(rows):
        if i == band[0]:
            inband = [f for f in row if abs(((face_angle(f, basis) - up + math.pi) % (2 * math.pi)) - math.pi) < math.radians(66 if kind == "sigma30" else 57)]
            uv_sw(P, [f for f in row if f not in inband], "barrel")
            uv_cyl(P, inband, "nkband" if kind != "sigma30" else "sgband", basis, up,
                   math.radians(55.5 if kind != "sigma30" else 65), band[2], band[3])
        elif i in ribs:
            uv_cyl(P, row, "ribs", basis, 0, 0, prof[i][1], prof[i + 1][1], full=True)
        elif kind != "sigma30" and i == 8:  # the zoom ring's focal lengths
            inb = [f for f in row if abs(((face_angle(f, basis) - math.radians(45) + math.pi) % (2 * math.pi)) - math.pi) < math.radians(50)]
            uv_sw(P, [f for f in row if f not in inb], "matte")
            uv_cyl(P, inb, "nkfocal", basis, math.radians(45), math.radians(50), prof[i][1], prof[i + 1][1])
        elif kind != "sigma30" and i == 2:  # the VR badge on the rear cone
            inb = [f for f in row if abs(((face_angle(f, basis) - up + math.pi) % (2 * math.pi)) - math.pi) < math.radians(14)]
            uv_sw(P, [f for f in row if f not in inb], "matte")
            uv_cyl(P, inb, "vr", basis, up, math.radians(13.5), prof[i][1], prof[i + 1][1])
        elif i == front_face:
            uv_cyl(P, row, "sgfront" if kind == "sigma30" else "nkfront", basis, 0, 0, 0, 1, full=True)
        elif i in bevel:
            uv_sw(P, row, "inner")
        elif i >= glass0:
            uv_disc(P, row, "glass", c, Z, (1, 0, 0), prof[glass0][0])
        elif kind == "sigma30" and i <= 2:
            uv_sw(P, row, "matte")
        elif kind != "sigma30" and (i <= 5 or 11 <= i):
            uv_sw(P, row, "matte")
        else:
            uv_sw(P, row, "barrel")
    uv_sw(P, [c0], "inner")
    uv_disc(P, [c1], "glass", c, Z, (1, 0, 0), prof[glass0][0])
    if kind != "sigma30":  # the zoom ring's blocks: the whole ring
        uv_cyl(P, rows[10], "blocks", basis, 0, 0, prof[10][1], prof[11][1], full=True)

    def on_barrel(phi, h, r):
        d = V(math.cos(phi), math.sin(phi), 0)
        return c + V(0, 0, h) + d * r, d

    if kind == "sigma30":
        p, d = on_barrel(math.radians(-6), 18.5, 37.1)
        t = V(0, 0, 1).cross(d)
        o = frame(p, (0, 0, 1), t)
        _, c0s, _, allf = slab(P, o, lambda dd: rrect(-6.0 + dd, 6.0 - dd, -4.6 + dd, 4.6 - dd, 1.6 - dd, 2), -0.6, 1.6, 0.0, 0.5, 2)
        uv_sw(P, allf, "matte")
        uv_plane(P, [c0s], "sgswitch", p + d * 0.6 + V(0, 0, 6.0) - t * 4.6, V(0, 0, -12.0), t * 9.2)  # AF / MF, FOCUS
        q = p + d * 0.6 + t * 0.6
        rows2, c02, c12, _ = cyl(P, q - d * 0.2, d, 1.25, 1.5, 10, 0.3)
        uv_sw(P, [f for r in rows2 for f in r] + [c02, c12], "dial")
        p, d = on_barrel(math.radians(42), 22.5, 37.1)
        rows2, c02, c12, _ = cyl(P, p - d * 0.3, d, 4.2, 0.6, 20, 0.15, ref=(0, 0, 1))
        uv_sw(P, [f for r in rows2 for f in r] + [c02], "chrome")
        t = d.cross(V(0, 0, 1))
        uv_disc(P, [c12], "abadge", p + d * 0.3, d, -t, 4.2)
    else:
        p, d = on_barrel(0.0, 10.5, 37.0)
        t = V(0, 0, 1).cross(d)
        o = frame(p, (0, 0, 1), t)
        _, c0n, _, allf = slab(P, o, lambda dd: rrect(-7.5 + dd, 7.5 - dd, -8.0 + dd, 8.0 - dd, 2.0 - dd, 2), -4.0, 3.2, 0.0, 0.6, 2)
        uv_sw(P, allf, "matte")
        uv_plane(P, [c0n], "nkswitch", p + d * 4.0 + V(0, 0, 7.5) - t * 8.0, V(0, 0, -15.0), t * 16.0)  # M/A M, VR ON OFF
        for hh in (6.5, 13.5):
            q = c + V(0, 0, hh) + d * 41.6 + t * 0.5
            _, _, _, allf = rbox(P, q, (1.6, 2.6, 2.0), "x", 0.5, 0.3)
            uv_sw(P, allf, "dial")
    return {"lensFront": c + V(0, 0, length), "lensSupport": c + V(0, -dia / 2, support_h), "length": length, "dia": dia}


# ------------------------------------------------------------------------------------------------ the strap
# Nikon's strap that ships with the D7500 (black, "Nikon" in yellow), as in Jack's setup photograph at Hallstatt: its
# webbing through both lugs, the keepers, the wide band hanging in a loop under the camera as it hangs on the tripod,
# swung back toward him clear of the head and the legs. Node `strap`, a child of `camera`; the runtime may hide it.
STRAP_W, STRAP_WEB, STRAP_T = 32.0, 10.0, 1.3       # the wide band, the webbing at its ends, the thickness (mm)
STRAP_LUGS = [(X_G - 2.6, -8.6, 18.0), (X_L + 2.6, -4.6, 25.5)]
STRAP_PATH = [(-87.5, -40.0, 15.0), (-87.0, -125.0, 2.0), (-64.0, -212.0, -24.0), (-22.0, -248.0, -38.0),
              (22.0, -248.0, -38.0), (55.0, -205.0, -20.0), (62.0, -118.0, 6.0), (60.5, -38.0, 22.0)]


def strap_curve(n=60):
    """points along the strap from the grip's lug to the other, evenly spaced: (points, arc lengths)"""
    pts = [V(STRAP_LUGS[0]) + V(0, 1.0, 0)] + [V(q) for q in STRAP_PATH] + [V(STRAP_LUGS[1]) + V(0, 1.0, 0)]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    dense = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(40):
            t = k / 40
            dense.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    dense.append(pts[-1])
    acc = [0.0]
    for a, b in zip(dense, dense[1:]):
        acc.append(acc[-1] + (b - a).length)
    L = acc[-1]
    out, j = [], 0
    for k in range(n + 1):
        sk = L * k / n
        while j < len(acc) - 2 and acc[j + 1] < sk:
            j += 1
        f = (sk - acc[j]) / max(1e-9, acc[j + 1] - acc[j])
        out.append(dense[j].lerp(dense[j + 1], f))
    return out, [L * k / n for k in range(n + 1)], L


def build_strap(P):
    pts, ss, L = strap_curve()
    n = len(pts)
    loops, frames = [], []
    for i, (p, s_) in enumerate(zip(pts, ss)):
        T = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        W = V(0, 0, 1) - T * T.z
        W = W.normalized() if W.length > 1e-6 else V(1, 0, 0)
        N = T.cross(W)                                   # the band's outer face (away from the loop's middle)
        e = min(s_, L - s_)
        w = STRAP_WEB + (STRAP_W - STRAP_WEB) * max(0.0, min(1.0, (e - 58.0) / 22.0))
        loops.append([p + W * (a * w / 2) + N * (b * STRAP_T / 2) for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))])
        frames.append((p, T, W, N, w, s_))
    faces, _, _, _ = loft(P, loops, True, False, False)
    uv_sw(P, faces, "matte")
    # the outer face of the wide band: each half carries a "Nikon", read from its own end
    u0, v0, u1, v1 = reg_rect("strap")
    half, win = L / 2, 230.0
    a0 = max(80.0, half - win - 10.0)
    for i in range(n - 1):
        f = faces[i * 4]                                 # the +N face (corners 0 and 1 of both loops)
        sm = (frames[i][5] + frames[i + 1][5]) / 2
        e = min(sm, L - sm)
        if not (a0 < e < a0 + win):
            continue
        rev = sm > half
        for lp in f.loops:
            q = lp.vert.co
            k = i if (q - frames[i][0]).length < (q - frames[i + 1][0]).length else i + 1
            p_, T_, W_, N_, w_, s_ = frames[k]
            ek = min(s_, L - s_)
            uu = (ek - a0) / win
            vv = 0.5 + (q - p_).dot(W_) / w_
            if rev:
                uu, vv = uu, 1 - vv
            lp[P.uv].uv = (u0 + max(0.0, min(1.0, uu)) * (u1 - u0), v0 + max(0.0, min(1.0, vv)) * (v1 - v0))
    # the keepers: rubber loops round the webbing below each lug
    for side in (0, 1):
        i = 7 if side == 0 else n - 8
        p_, T_, W_, N_, w_, _ = frames[i]
        fr = frame(p_, W_, N_)
        _, _, _, allf = slab(P, fr, lambda d: rrect(-6.6 + d, 6.6 - d, -2.0 + d, 2.0 - d, 1.4 - d, 1), -4.0, 4.0, 0.4, 0.4, 1)
        uv_sw(P, allf, "rubber")
    return {"lowest": min(p.y for p in pts), "length": L}


# ------------------------------------------------------------------------------------------------ the tripod
# Manfrotto Befree Advanced (aluminium, twist locks; MKBFRTA4BK-BH) with its 494 centre ball head and the 200PL-PRO
# plate. Manfrotto publishes: 150 cm at most (the column up), 40 cm folded and at least, four leg sections of 22.5, 19,
# 15.5 and 12 mm tubes, a 40 mm head base. The rest is read off Manfrotto's product photographs, scaled by those: the
# head 98 mm from the plate's top to its base, its body 37 mm across with its lock knob and red badge; the column's
# lock collar, the silver spider; the legs' top castings with the angle selector, three twist locks and rubber feet.
# Its legs reach 1230 mm from hinge to foot: with the column down and the legs at Manfrotto's first stop (23 degrees)
# the plate stands 1283 mm up, 1503 mm with the column's 220 mm raised, as published.
LEG_AZ = [0.0, 120.0, 240.0]
HINGE_R, HINGE_Y = 33.0, -52.0    # from the column's origin (the head's base)
LEG_LEN = 1230.0                  # hinge to foot, the sections out
HEAD_H = 98.0                     # socket (the plate's top) to the head's base
COLUMN_TRAVEL = 220.0
# the leg's sections: each a node under the one above, its origin at the lock it slides out of (leg frame, mm); its
# tube runs up HIDDEN inside the section above; slide limits (in, out) keep it inside and a little of it showing
SECTIONS = [  # (origin y under its parent, tube radius, tube bottom, lock (radius, height) at its bottom or the foot)
    (-345.0, 9.5, -300.0, (12.8, 28.0)),
    (-299.0, 7.75, -281.0, (11.0, 26.0)),
    (-281.0, 6.0, -281.0, None),
]
HIDDEN = 120.0
SLIDE = [(-185.0, 80.0), (-250.0, 80.0), (-240.0, 80.0)]


def build_head(P):
    """the 494 ball head and the 200PL-PRO plate, in the camera frame (moved to the socket at the end)"""
    sx, sy, sz = SOCKET
    Y = (0, 1, 0)
    fr = frame((0, 0, 0), (1, 0, 0), (0, 1, 0))
    # the plate: 52 x 44 x 10, Arca dovetails along its sides, a rubber pad on top, the D-ring screw under it
    sec = [(-17.0, sy - 10.0), (17.0, sy - 10.0), (17.0, sy - 7.0), (20.5, sy - 4.0), (20.5, sy - 0.9), (-20.5, sy - 0.9),
           (-20.5, sy - 4.0), (-17.0, sy - 7.0)]
    _, _, _, allf = slab(P, fr, lambda d: fillet_poly(offset_poly(sec, d), [max(0.15, 0.9 - d)] * 8, 1), sz - 26.0, sz + 26.0, 1.0, 1.0, 1)
    uv_sw(P, allf, "anod")
    _, _, _, allf = rbox(P, (0, sy - 0.45, sz), (38.0, 0.9, 46.0), "y", 2.0, 0.3)
    uv_sw(P, allf, "foot")
    rows, c0, c1, _ = lathe(P, (sx, sy - 10.0, sz + 14.0), (0, -1, 0), [(5.5, 0.0), (5.5, 1.6), (4.6, 2.2)], 12, False, True)
    uv_sw(P, [f for r in rows for f in r] + [c1], "chrome")
    # the clamp: body, jaws, its knob at his left
    _, _, _, allf = rbox(P, (0, sy - 17.0, sz), (52.0, 11.0, 50.0), "y", 3.5, 1.6, 1, 2)
    uv_sw(P, allf, "anod")
    for s in (-1, 1):
        jaw = [(17.4, sy - 11.8), (26.0, sy - 11.8), (26.0, sy - 6.4), (23.2, sy - 4.4), (19.8, sy - 7.6)]
        if s < 0:
            jaw = [(-x, y) for x, y in reversed(jaw)]
        _, _, _, allf = slab(P, fr, lambda d, j=jaw: fillet_poly(offset_poly(j, d), [max(0.15, 0.6 - d)] * 5, 1), sz - 25.0, sz + 25.0, 0.6, 0.6, 1)
        uv_sw(P, allf, "anod")
    rows, c0, c1, basis = lathe(P, (26.0, sy - 16.5, sz - 6.0), (1, 0, 0), [(5.5, 0.0), (8.0, 1.2), (8.0, 9.0), (7.0, 10.5), (2.0, 11.0)], 16, False, True)
    uv_sw(P, [f for r in rows for f in r] + [c1], "anod")
    uv_cyl(P, rows[1], "ribs", basis, 0, 0, 1.2, 9.0, full=True)
    _, _, _, allf = rbox(P, (31.0, sy - 16.5, sz + 6.0), (4.0, 5.0, 16.0), "x", 1.6, 0.6)  # its safety lever
    uv_sw(P, allf, "plastic")
    # the stem and the ball's top in its cup
    rows, c0, c1, _ = cyl(P, (sx, sy - 34.0, sz), Y, 5.2, 12.5, 14, 0.4)
    uv_sw(P, [f for r in rows for f in r] + [c0, c1], "alubare")
    ball = V(sx, sy - 46.0, sz)
    prof = [(math.sin(t) * 14.0, math.cos(t) * 14.0) for t in [math.radians(a) for a in (24, 40, 58, 76)]]
    rows, _, _, _ = lathe(P, ball, Y, list(reversed(prof)), 18, False, False)
    uv_sw(P, [f for r in rows for f in r], "alubare")
    # the body: a cup round the ball, the sculpted barrel, the red badge, the lock knob with its friction dial
    b0 = sy - HEAD_H + 9.0
    rows, c0, c1, basis = lathe(P, (sx, b0, sz), Y, [(17.6, 0.0), (18.5, 1.0), (18.5, 38.0), (17.6, 44.0), (15.0, 48.5),
                                                      (12.6, 51.0), (11.4, 51.4)], 24, True, False, ref=(1, 0, 0))
    uv_sw(P, [f for r in rows for f in r] + [c0], "anod")
    for k in range(2):
        rows, c0, c1, basis = lathe(P, (sx, b0 + 6.0 + 14.0 * k, sz), Y, [(18.55, 0.0), (18.6, 0.4), (18.6, 0.9), (18.55, 1.3)], 24, False, False)
        uv_sw(P, [f for r in rows for f in r], "plastic")
    knob = V(sx + 18.0, b0 + 25.0, sz)
    rows, c0, c1, basis = lathe(P, knob, (1, 0, 0), [(11.0, 0.0), (13.8, 2.0), (14.0, 12.0), (13.0, 15.0), (10.8, 16.0),
                                                      (10.0, 15.0), (7.0, 15.4)], 20, False, True, ref=(0, 1, 0))
    uv_sw(P, [f for r in rows for f in r] + [c1], "anod")
    uv_cyl(P, rows[1], "ribs", basis, 0, 0, 2.0, 12.0, full=True)
    rows, c0, c1, _ = cyl(P, knob + V(14.6, 0, 0), (1, 0, 0), 6.8, 1.8, 18, 0.4, bottom=False)
    uv_sw(P, [f for r in rows for f in r] + [c1], "alubare")
    _, _, _, allf = rbox(P, knob + V(16.5, 0, 0), (0.6, 9.0, 1.6), "x", 0.4, 0.2)
    uv_sw(P, allf, "anod")
    bd = V(-math.sin(math.radians(35)), 0, math.cos(math.radians(35)))
    bc = V(sx, b0 + 31.0, sz) + bd * 18.3
    rows, c0, c1, _ = cyl(P, bc, bd, 4.1, 0.6, 18, 0.15, ref=(0, 1, 0), bottom=False)
    uv_sw(P, [f for r in rows for f in r], "mred")
    uv_disc(P, [c1], "mbadge", bc + bd * 0.6, bd, bd.cross(V(0, 1, 0)), 4.1)
    # the panning base with "Manfrotto" round it
    rows, c0, c1, basis = lathe(P, (sx, sy - HEAD_H, sz), Y, [(19.0, 0.0), (20.0, 0.8), (20.0, 8.2), (19.0, 9.0)], 24, True, True, ref=(0, 0, 1))
    uv_sw(P, [f for r in rows for f in r] + [c0, c1], "anod")
    uv_cyl(P, rows[1], "panscale", basis, 0, 0, 0.8, 8.2, full=True)


def build_column(P):
    """the centre column, in the column's frame (origin at the head's base): its top flange, the tube, the end cap"""
    Y = (0, 1, 0)
    rows, c0, c1, _ = lathe(P, (0, -5.0, 0), Y, [(14.0, 0.0), (17.0, 0.8), (17.0, 4.2), (16.0, 5.0)], 16, True, True)
    uv_sw(P, [f for r in rows for f in r] + [c0, c1], "anod")
    rows, c0, c1, _ = lathe(P, (0, -290.0, 0), Y, [(12.0, 0.0), (12.0, 285.0)], 12, False, False)
    uv_sw(P, [f for r in rows for f in r], "tube")
    rows, c0, c1, _ = lathe(P, (0, -304.0, 0), Y, [(6.0, 0.0), (10.0, 3.0), (13.0, 7.0), (13.0, 14.0)], 12, True, False)
    uv_sw(P, [f for r in rows for f in r] + [c0], "plastic")


def build_spider(P):
    """the spider and the column's lock collar, in the column's frame at rest (the column down); lowered as it rises"""
    Y = (0, 1, 0)
    rows, c0, c1, basis = lathe(P, (0, -26.0, 0), Y, [(14.5, 0.0), (16.5, 1.2), (16.5, 16.5), (15.0, 18.0), (12.6, 18.4)], 20, False, True)
    uv_sw(P, [f for r in rows for f in r] + [c1], "collar")
    uv_cyl(P, rows[1], "knurl", basis, 0, 0, 1.2, 16.5, full=True)
    # the silver top: a hub and three lobes out to the hinges, black under it
    rows, c0, c1, _ = lathe(P, (0, -44.0, 0), Y, [(23.0, 0.0), (23.0, 14.0), (20.5, 17.5), (15.0, 18.2)], 20, True, True)
    uv_sw(P, [f for r in rows for f in r] + [c1], "silver")
    uv_sw(P, [c0], "plastic")
    for az in LEG_AZ:
        a = math.radians(az)
        out = V(math.sin(a), 0, math.cos(a))
        _, _, _, allf = slab(P, frame(V(0, -38.0, 0), out, V(0, 1, 0).cross(out)), lambda d: rrect(8.0 + d, HINGE_R + 15.0 - d, -15.0 + d, 15.0 - d, (3.0 - d, 9.0 - d, 9.0 - d, 3.0 - d), 2),
                             -7.0, 7.0, 1.2, 2.5, 2)
        for f in allf:
            uv_sw(P, [f], "silver" if f.normal.y > 0.3 else "plastic")
        # the clevis's cheeks round the hinge pin, and the pin's caps
        tan = V(0, 1, 0).cross(out)
        for s in (-1, 1):
            c = out * HINGE_R + tan * (s * 13.6) + V(0, HINGE_Y, 0)
            rows, c0, c1, _ = lathe(P, c, tan * s, [(8.5, -1.8), (8.5, 1.8), (6.0, 2.6)], 10, True, True, ref=(0, 1, 0))
            uv_sw(P, [f for r in rows for f in r] + [c0], "plastic")
            uv_sw(P, [c1], "ringsilver")


def build_leg(P0, secs):
    """one leg in its own frame: origin at the hinge pin, hanging down -y, +z away from the column. P0: the top casting,
    the upper tube and its lock; secs[k]: section k+1 in its own node's frame (origin at the lock it slides out of)"""
    Y = (0, 1, 0)
    # the hinge barrel and the top casting, the angle selector on its outer face
    rows, c0, c1, _ = lathe(P0, (-11.0, 0.0, 0), (1, 0, 0), [(7.0, 0.0), (7.6, 0.8), (7.6, 21.2), (7.0, 22.0)], 10, True, True, ref=(0, 1, 0))
    uv_sw(P0, [f for r in rows for f in r] + [c0, c1], "plastic")
    fr = frame((0, 0, 0), (0, 0, 1), (1, 0, 0))  # sections in (z, x), along +y
    lv = [(-6.0, 14.0, 12.0), (-20.0, 16.5, 13.5), (-45.0, 17.0, 14.0), (-62.0, 15.5, 13.2), (-78.0, 13.6, 12.6)]
    loops = []
    for y, zo, xh in lv:
        pts = rrect(-zo + 2.0, zo, -xh, xh, (zo * 0.5, zo * 0.42, zo * 0.42, zo * 0.5), 2)
        loops.append([fpt(fr, u, v, y) for (u, v) in pts])
    loops.reverse()
    _, _, _, allf = loft(P0, loops, True, True, True)
    uv_sw(P0, allf, "plastic")
    for f in allf:
        if f.normal.z > 0.75 and f.calc_center_median().y > -46:
            uv_sw(P0, [f], "silver")
    _, _, _, allf = rbox(P0, (0, -30.0, 17.4), (12.0, 18.0, 4.0), "z", 2.5, 1.2, 1, 2)  # the angle selector's grey tab
    uv_sw(P0, allf, "ringsilver")
    _, _, _, allf = rbox(P0, (0, -24.0, 19.6), (7.0, 4.0, 1.2), "z", 1.0, 0.4)
    uv_sw(P0, allf, "plastic")
    # the upper tube, its lock (rubber, a silver ring at its top)
    rows, _, _, _ = lathe(P0, (0, SECTIONS[0][0] + 15.0, 0), Y, [(11.25, 0.0), (11.25, -SECTIONS[0][0] - 15.0 - 40.0)], 12, False, False)
    uv_sw(P0, rows[0], "tube")

    def lock(P, yb, R, H, rt):
        rows, c0, c1, basis = lathe(P, (0, yb, 0), Y, [(rt + 0.2, -0.8), (R - 1.0, 0.0), (R, 1.6), (R, H - 4.0), (R - 0.3, H - 3.2),
                                                       (R - 0.3, H - 1.6), (R - 1.2, H), (rt + 0.6, H + 0.4)], 14, True, True)
        uv_sw(P, [f for r in rows for f in r] + [c0, c1], "collar")
        uv_cyl(P, rows[2], "knurl", basis, 0, 0, 1.6, H - 4.0, full=True)
        uv_sw(P, rows[4] + rows[5], "ringsilver")
    lock(P0, SECTIONS[0][0] - 15.0, 14.6, 30.0, 11.25)
    for k, (oy, r, bottom, lk) in enumerate(SECTIONS):
        P = secs[k]
        rows, _, _, _ = lathe(P, (0, bottom, 0), Y, [(r, 0.0), (r, HIDDEN - bottom)], 12, False, False)
        uv_sw(P, rows[0], "tube")
        if lk:
            R, H = lk
            nxt = SECTIONS[k + 1][0]
            lock(P, nxt - H / 2.0, R, H, r)
        else:  # the rubber foot
            rows, c0, c1, basis = lathe(P, (0, bottom - 24.0, 0), Y, [(4.5, 0.0), (7.2, 1.5), (8.6, 6.0), (8.6, 19.0), (7.8, 22.0), (r + 0.4, 25.0)],
                                        12, True, False)
            uv_sw(P, [f for rr in rows for f in rr] + [c0], "foot")
            uv_cyl(P, rows[2], "knurl", basis, 0, 0, 6.0, 19.0, full=True)


def blur(a, s):
    if s <= 0:
        return a
    r = int(3 * s)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        a = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, mode="wrap"), k, mode="valid"), ax, a)
    return a


def pebbles(h, w, cell, rng, aniso=1.0):
    """leather grain: a pebble in each jittered cell, grooves between (Worley F2 - F1); height 0 (groove) to 1"""
    gy, gx = int(np.ceil(h / cell)) + 3, int(np.ceil(w / (cell * aniso))) + 3
    pts = rng.random((gy, gx, 2))
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    cy, cx = yy / cell, xx / (cell * aniso)
    iy, ix = np.floor(cy).astype(int), np.floor(cx).astype(int)
    f1, f2 = np.full((h, w), 9.0), np.full((h, w), 9.0)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            jy, jx = iy + dy, ix + dx
            p = pts[jy % gy, jx % gx]
            d = np.hypot(jx + p[..., 1] - cx, jy + p[..., 0] - cy)
            f2 = np.where(d < f1, f1, np.minimum(f2, d))
            f1 = np.minimum(f1, d)
    return np.clip((f2 - f1) / 0.32, 0, 1) ** 0.55


def paint_base():
    """the atlas at A: swatches, regions' grounds, the grain and the ribs; a height field (mm) for the normal map"""
    img = np.zeros((A, A, 3), np.float64)
    hgt = np.zeros((A, A), np.float64)
    mr = np.zeros((A0, A0, 3), np.float64)
    mr[..., 0] = 1.0
    for i, (name, hx, rough, metal) in enumerate(SWATCHES):
        x, y = (i % 32) * 16, (i // 32) * 16
        img[y * K:(y + 16) * K, x * K:(x + 16) * K] = srgb(hx)
        mr[y:y + 16, x:x + 16, 1], mr[y:y + 16, x:x + 16, 2] = rough, metal
    rng = np.random.default_rng(7500)

    def R(name):
        x, y, w, h = REG[name][:4]
        return slice(y * K, (y + h) * K), slice(x * K, (x + w) * K), w * K, h * K
    for name, (x, y, w, h, rough, metal) in REG.items():
        mr[y:y + h, x:x + w, 1], mr[y:y + h, x:x + w, 2] = rough, metal
        img[y * K:(y + h) * K, x * K:(x + w) * K] = srgb("141414")
    # the leather-grain rubber: pebbles of about 1.3 mm (the region spans 73 mm), crevices darker
    ys, xs, w, h = R("rubber")
    peb = pebbles(h, w, 13.5, rng)
    fine = blur(rng.standard_normal((h, w)), 1.2)
    v = 0.038 + 0.034 * peb + 0.004 * fine / max(1e-6, fine.std())
    img[ys, xs] = np.clip(v, 0.02, 0.1)[..., None]
    hgt[ys, xs] = 0.06 * peb
    # the Nikon plate's stipple (finer than the grip's grain; the logotype is set over it in render_marks)
    ys, xs, w, h = R("nikon")
    peb = pebbles(h, w, 5.0, rng)
    img[ys, xs] = (0.04 + 0.03 * peb)[..., None]
    hgt[ys, xs] = 0.035 * peb
    # the twist locks' rubber: finer pebbles, the region's v stretched 4:1 over the collar's height
    ys, xs, w, h = R("knurl")
    peb = pebbles(h, w, 7.0, rng, aniso=1.0)
    img[ys, xs] = (0.03 + 0.03 * peb)[..., None]
    hgt[ys, xs] = 0.05 * peb
    # ribs (the rings' rubber), blocks (the zoom ring)
    ys, xs, w, h = R("ribs")
    u = np.arange(w)
    prof = 0.5 + 0.5 * np.cos(2 * np.pi * u / (1.5 * K))
    img[ys, xs] = (0.035 + 0.06 * prof)[None, :, None]
    hgt[ys, xs] = (0.25 * prof)[None, :]
    ys, xs, w, h = R("blocks")
    uu, vv = np.meshgrid(np.arange(w), np.arange(h))
    blk = ((uu % (3 * K)) < 2 * K) & ((vv % (8 * K)) < 6 * K)
    img[ys, xs] = np.where(blk, 0.09, 0.03)[..., None]
    hgt[ys, xs] = blur(np.where(blk, 0.3, 0.0), 1.0)
    ys, xs, w, h = R("collarside")
    tooth = (np.arange(w) % (2 * K)) < K
    img[ys, xs] = np.where(tooth, 0.12, 0.05)[None, :, None]
    hgt[ys, xs] = blur(np.where(tooth, 0.2, 0.0)[None, :].repeat(h, 0), 0.8)
    # the rear screen's panel: glossy black (the glass over its middle is its own mesh)
    ys, xs, w, h = R("rearlcd")
    img[ys, xs] = srgb("0a0a0b")
    # the top LCD: grey-green behind its glass
    x, y, w, h = REG["toplcd"][:4]
    img[y * K:(y + h) * K, x * K:(x + w) * K] = srgb("1a1c1a")
    img[(y + 6) * K:(y + h - 6) * K, (x + 6) * K:(x + w - 6) * K] = srgb("7c8679")
    # the red stripe: a swoosh over the grip's top front, rubber below it, plastic above

    def grain(h, w):
        p = pebbles(h, w, 13.5, rng)
        return 0.038 + 0.034 * p, 0.06 * p
    red, body = np.array(srgb("a3282d")), np.array(srgb("1b1b1b"))
    ys, xs, w, h = R("stripe")
    t = (np.arange(w) + 0.5) / w                      # 0 at the inner end, 1 at the point behind the grip's front
    yy = STRIPE_Y[1] - (np.arange(h) + 0.5) / h * (STRIPE_Y[1] - STRIPE_Y[0])
    T_, Y = np.meshgrid(t, yy)
    yc = -14.2 - 1.3 * T_ - 0.6 * T_ ** 2             # it falls a little toward the back
    hw = 1.85 * np.clip(T_ / 0.05, 0, 1) * np.clip((1.0 - T_) / 0.5, 0, 1) ** 0.8 * (0.72 + 0.28 * np.clip(T_ / 0.4, 0, 1))
    top, bot = yc + hw, yc - hw
    gv, gh = grain(h, w)
    below = Y < bot
    col = np.where(below[..., None], gv[..., None] * np.ones(3), body)
    edge = np.clip(np.minimum(Y - bot, top - Y) / 0.35, 0, 1) * (hw > 0.05)
    col = col * (1 - edge[..., None]) + red * edge[..., None]
    img[ys, xs] = col
    hgt[ys, xs] = np.where(below, gh, 0.0) * (1 - edge)
    rx, ry, rw, rh = REG["stripe"][:4]
    bel = below[K // 2::K, K // 2::K]
    mr[ry:ry + rh, rx:rx + rw, 1] = np.where(bel, 0.85, 0.52)
    mr[ry:ry + rh, rx:rx + rw, 1] = np.where((edge[K // 2::K, K // 2::K] > 0.5), 0.45, mr[ry:ry + rh, rx:rx + rw, 1])
    # the strap's webbing: black, ribbed along its length
    ys, xs, w, h = R("strap")
    vv = (np.arange(h) + 0.5) / h * STRAP_W
    rib = 0.5 + 0.5 * np.cos(2 * np.pi * vv / 0.9)
    img[ys, xs] = (0.028 + 0.014 * rib)[:, None, None] * np.ones((1, w, 3))
    hgt[ys, xs] = (0.05 * rib)[:, None] * np.ones((1, w))
    # the lens's front glass: coatings' rings and a highlight
    ys, xs, w, h = R("glass")
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot(xx - w / 2 + 0.5, yy - h / 2 + 0.5) / (w / 2)
    col = np.stack([0.02 + 0 * r, 0.026 + 0 * r, 0.03 + 0 * r], -1)
    for rr, wdt, c in [(0.97, 0.03, (0.07, 0.07, 0.07)), (0.82, 0.02, (0.05, 0.11, 0.07)), (0.64, 0.025, (0.09, 0.05, 0.10)),
                       (0.45, 0.02, (0.05, 0.10, 0.07)), (0.28, 0.03, (0.10, 0.06, 0.10))]:
        col = col + np.exp(-((r - rr) / wdt) ** 2)[..., None] * np.array(c)
    ang = np.arctan2(yy - h / 2, xx - w / 2)
    col = col + (np.exp(-((r - 0.72) / 0.06) ** 2) * np.exp(-((ang + 2.3) / 0.35) ** 2))[..., None] * 0.35
    img[ys, xs] = np.where((r > 1.0)[..., None], 0.02, col)
    # the eyepiece window
    ys, xs, w, h = R("eyepiece")
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot(xx - w / 2, yy - h / 2) / (w / 2)
    img[ys, xs] = np.stack([0.06 + 0.06 * (1 - r), 0.025 + 0 * r, 0.07 + 0.08 * (1 - r)], -1).clip(0, 1)
    return img, mr, hgt


def normal_map(hgt, mm_per_px):
    """tangent-space normals (OpenGL: +x along u, +y along v) from the height field, at AN"""
    gy, gx = np.gradient(hgt)
    n = np.stack([-gx / mm_per_px, gy / mm_per_px, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    f = A // AN
    n = n.reshape(AN, f, AN, f, 3).mean(axis=(1, 3))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


FONTS = {"black": "Arial Black.ttf", "bold": "Arial Bold.ttf", "narrow": "Arial Narrow Bold.ttf", "din": "DIN Alternate Bold.ttf",
         "dinc": "DIN Condensed Bold.ttf", "reg": "Arial.ttf", "italic": "Georgia Bold Italic.ttf", "boldit": "Arial Bold Italic.ttf"}


def render_marks(path):
    """the markings: type, traced marks and shapes rendered flat by Workbench (512 units, y down), transparent, A x A"""
    sc = bpy.data.scenes.new("kit_atlas")
    fonts = {}

    def font(name):
        if name not in fonts:
            p = os.path.join("/System/Library/Fonts/Supplemental", FONTS[name])
            fonts[name] = bpy.data.fonts.load(p) if os.path.exists(p) else None
        return fonts[name]
    S = 0.01

    def colour_obj(ob, hx):
        ob.color = lin(srgb(hx)) + [1.0]
        sc.collection.objects.link(ob)
        return ob

    def text(s, x, y, size, hx="ffffff", f="bold", rot=0.0, ax="CENTER", ay="CENTER", z=0.02, sx=1.0, space=1.0):
        cu = bpy.data.curves.new("t", "FONT")
        cu.body = s
        fo = font(f)
        if fo:
            cu.font = fo
        cu.size = size * S
        cu.space_character = space
        cu.align_x, cu.align_y = ax, ay
        cu.fill_mode = "BOTH"
        ob = bpy.data.objects.new("t", cu)
        ob.location = (x * S, -y * S, z)
        ob.rotation_euler = (0, 0, math.radians(rot))
        ob.scale = (sx, 1, 1)
        return colour_obj(ob, hx)

    def poly(pts, hx, z=0.012):
        """a filled polygon (a fan from its first point: convex or star-shaped from it)"""
        me = bpy.data.meshes.new("p")
        me.from_pydata([(x * S, -y * S, z) for x, y in pts], [], [(0, i + 1, i) for i in range(1, len(pts) - 1)])
        return colour_obj(bpy.data.objects.new("p", me), hx)

    def rect(x, y, w, h, hx, z=0.01):
        poly([(x, y), (x, y + h), (x + w, y + h), (x + w, y)], hx, z)

    def frame_(x, y, w, h, t, hx, z=0.015):
        rect(x, y, w, t, hx, z)
        rect(x, y + h - t, w, t, hx, z)
        rect(x, y, t, h, hx, z)
        rect(x + w - t, y, t, h, hx, z)

    def disc(cx, cy, r, hx, z=0.012, n=40):
        poly([(cx, cy)] + [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n + 1)], hx, z)

    def ring(cx, cy, r0, r1, hx, z=0.012, n=48, a0=0.0, a1=360.0):
        me = bpy.data.meshes.new("rg")
        vs, fs = [], []
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            vs += [((cx + r0 * math.cos(a)) * S, -(cy + r0 * math.sin(a)) * S, z), ((cx + r1 * math.cos(a)) * S, -(cy + r1 * math.sin(a)) * S, z)]
            if i:
                fs.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
        me.from_pydata(vs, [], fs)
        return colour_obj(bpy.data.objects.new("rg", me), hx)

    def rrect_line(x, y, w, h, r, t, hx, z=0.015):
        """a rounded rectangle's outline, t thick"""
        rect(x + r, y, w - 2 * r, t, hx, z)
        rect(x + r, y + h - t, w - 2 * r, t, hx, z)
        rect(x, y + r, t, h - 2 * r, hx, z)
        rect(x + w - t, y + r, t, h - 2 * r, hx, z)
        for cx, cy, a0 in ((x + r, y + r, 180), (x + w - r, y + r, 270), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90)):
            ring(cx, cy, r - t, r, hx, z, 8, a0, a0 + 90)

    def svg(paths, tf, hx, z=0.02, letters=None):
        """SVG paths through tf((x, y)) -> (x, y) in 512 units; each path one filled curve (its inner subpaths holes)"""
        for d in paths:
            cu = bpy.data.curves.new("s", "CURVE")
            cu.dimensions = "2D"
            cu.fill_mode = "BOTH"
            for k, sub in enumerate(svg_subpaths(d)):
                off = letters[k] if letters else 0
                sp = cu.splines.new("BEZIER")
                sp.bezier_points.add(len(sub) - 1)
                sp.use_cyclic_u = True
                for j, seg in enumerate(sub):
                    bp = sp.bezier_points[j]
                    for attr, q in (("co", seg[0]), ("handle_right", seg[1]), ("handle_left", sub[j - 1][2])):
                        x, y = tf(q, off)
                        setattr(bp, attr, (x * S, -y * S, 0.0))
                    bp.handle_left_type = bp.handle_right_type = "FREE"
            ob = bpy.data.objects.new("s", cu)
            ob.location = (0, 0, z)
            colour_obj(ob, hx)

    def logotype(cx, base_y, n_height, hx, track=14.3, z=0.02):
        """the Nikon logotype, letter-spaced as the D7500 prints it: centred on cx, its baseline at base_y"""
        k = n_height / 97.3
        w = (376.1 + 4 * track) * k
        svg([NIKON_LOGOTYPE], lambda q, off: (cx - w / 2 + (q[0] - 11.0 + off * track) * k, base_y + (q[1] - 385.4) * k), hx, z,
            NIKON_LOGOTYPE_LETTERS)
        return w

    def badge(cx, cy, width, hx, z=0.02):
        """D7500 in the badge's letters: the double-line D, a 7 in their strokes, the stencil 5 and two 0s"""
        k = width / 263.6
        x0, y0 = cx - width / 2, cy - 33.2 * k
        tf = lambda dx: (lambda q, off: (x0 + (q[0] + dx) * k, y0 + q[1] * k))
        svg(BADGE_D, tf(0.0), hx, z)
        svg(BADGE_5, tf(-3.3), hx, z)
        svg(BADGE_0, tf(-3.3), hx, z)
        svg(BADGE_0, tf(52.3), hx, z)
        X = lambda u: x0 + (56.7 + u) * k
        Y = lambda v: y0 + v * k
        poly([(X(0), Y(0.4)), (X(0), Y(13.6)), (X(44.0), Y(13.6)), (X(44.0), Y(0.4))], hx, z)       # the 7's bar
        poly([(X(44.0), Y(17.4)), (X(30.6), Y(17.4)), (X(10.4), Y(66.3)), (X(24.6), Y(66.3))], hx, z)  # its stem, a stencil cut below the bar

    def lightning(cx, cy, s, hx, z=0.02):
        poly([(cx + 0.15 * s, cy - 0.5 * s), (cx - 0.3 * s, cy + 0.08 * s), (cx - 0.02 * s, cy + 0.08 * s), (cx - 0.15 * s, cy + 0.5 * s),
              (cx + 0.3 * s, cy - 0.1 * s), (cx + 0.02 * s, cy - 0.1 * s)], hx, z)

    def camera_icon(cx, cy, s, hx, z=0.02):
        rect(cx - 0.5 * s, cy - 0.25 * s, s, 0.62 * s, hx, z)
        rect(cx - 0.18 * s, cy - 0.4 * s, 0.36 * s, 0.18 * s, hx, z)
        disc(cx, cy + 0.06 * s, 0.2 * s, "1a1a1a", z + 0.002, 16)

    def magnifier(cx, cy, s, hx, sign, z=0.02):
        ring(cx - 0.1 * s, cy - 0.1 * s, 0.28 * s, 0.38 * s, hx, z, 24)
        poly([(cx + 0.14 * s, cy + 0.2 * s), (cx + 0.2 * s, cy + 0.14 * s), (cx + 0.46 * s, cy + 0.4 * s), (cx + 0.4 * s, cy + 0.46 * s)], hx, z)
        rect(cx - 0.26 * s, cy - 0.14 * s, 0.32 * s, 0.08 * s, hx, z)
        if sign > 0:
            rect(cx - 0.14 * s, cy - 0.26 * s, 0.08 * s, 0.32 * s, hx, z)

    # "Nikon" on the prism: the region spans the face's 56 x 14 mm (4.57 units a mm); its N 6.3 mm, its baseline at y 10.7
    x, y, w, h = REG["nikon"][:4]
    logotype(x + w / 2, y + h - 1.7 * 4.571, 6.3 * 4.571, "f1f1f1")
    # the D7500 badge: a black plate 14.0 x 4.7 mm with a fine rim, the letters 11.4 mm wide (region 14.0 x 5.25 mm)
    x, y, w, h = REG["d7500"][:4]
    u = w / 14.0
    rect(x, y, w, h, "0c0c0c", 0.004)
    rrect_line(x + 0.25 * u, y + (h - 4.7 * u) / 2 + 0.25 * u, w - 0.5 * u, 4.7 * u - 0.5 * u, 1.0 * u, 0.22 * u, "3a3a3a")
    badge(x + w / 2, y + h / 2, 11.4 * u, "ececec")
    # the top LCD's segments (the camera on, in A)
    x, y, w, h = REG["toplcd"][:4]
    ink = "263026"
    text("8.0", x + 82, y + 26, 26, ink, "din", ax="LEFT")
    text("F", x + 70, y + 30, 13, ink, "din", ax="LEFT")
    text("125", x + 14, y + 26, 26, ink, "din", ax="LEFT")
    text("ISO", x + 14, y + 47, 9, ink, "din", ax="LEFT")
    text("[r 1.2k]", x + 62, y + 49, 12, ink, "din", ax="LEFT")
    rect(x + 40, y + 42, 14, 7, ink, 0.012)
    # the rear panel: "Nikon" under the screen, 12.1 mm wide, 5.8 mm above its bottom edge (2.46 units a mm)
    x, y, w, h = REG["rearlcd"][:4]
    logotype(x + w / 2, y + h - (5.8 - 1.4) * 2.469, 12.1 / 4.45 * 2.469, "e2e2e2")
    # the mode dial's top, seen from above (the front up, his right to the right), set at A against the index (3 o'clock)
    x, y, w, h = REG["modedial"][:4]
    cx, cy = x + w / 2, y + h / 2
    disc(cx, cy, 63.5, "1b1b1b", 0.005, 64)
    disc(cx, cy, 25.0, "101010", 0.008, 40)
    turn = 90 - 318
    legends = [("S", 345, 30, "bold"), ("P", 22, 30, "bold"), ("AUTO", 52, 13, "bold"), ("U1", 152, 22, "bold"), ("U2", 205, 22, "bold"),
               ("EFFECTS", 250, 11, "narrow"), ("M", 290, 30, "bold"), ("A", 318, 30, "bold"), ("SCENE", 118, 13, "narrow")]
    for s, a, size, f in legends:
        th = math.radians(a + turn)
        rr = 45 if len(s) <= 2 else 47
        text(s, cx + rr * math.sin(th), cy - rr * math.cos(th), size, "4fbf6a" if s == "AUTO" else "ededed", f, rot=-(a + turn))
    for a, kind in ((63, "camera"), (84, "flashoff")):
        th = math.radians(a + turn)
        px, py = cx + 36 * math.sin(th), cy - 36 * math.cos(th)
        if kind == "camera":
            camera_icon(px, py, 13, "4fbf6a")
        else:
            ring(px, py, 6.2, 7.6, "ededed", 0.02, 24)
            lightning(px, py, 10, "ededed", 0.021)
            poly([(px - 6.0, py - 4.8), (px - 4.8, py - 6.0), (px + 6.0, py + 4.8), (px + 4.8, py + 6.0)], "ededed", 0.022)
    ring(cx, cy, 33.5, 34.8, "bdbdbd", 0.015, 40, -90 + (330 + turn), -90 + (335 + 105 + turn))  # PSAM's arc
    # the release-mode collar's top ring: legends round it, u clockwise from the front seen from above, v outward
    x, y, w, h = REG["collartop"][:4]
    for s, a in (("S", 190), ("CL", 168), ("CH", 147), ("Q", 127), ("QC", 108), ("MUP", 62)):
        text(s, x + w * a / 360.0, y + h / 2 + 0.6, 7.5 if len(s) < 3 else 6.2, "e6e6e6", "bold")
    px = x + w * 86 / 360.0
    ring(px, y + h / 2, 2.0, 3.0, "e6e6e6", 0.02, 16)
    rect(px - 0.4, y + h / 2 - 2.3, 0.8, 2.3, "e6e6e6", 0.021)
    # the 18-300's label panel (a recessed plate): Nikon, the window and DX over a gold dotted line, the name under it
    x, y, w, h = REG["nkband"][:4]
    gold, wlab = "d8b257", "e8e8e8"
    rect(x, y, w, h, "141414", 0.004)
    mid = x + w / 2
    rect(mid - 74, y + 3, 148, 38, "0f0f0f", 0.005)
    rrect_line(mid - 74, y + 3, 148, 38, 4.0, 0.7, "2a2a2a")
    rect(mid - 19, y + 6, 38, 15, "202427", 0.008)
    frame_(mid - 19, y + 6, 38, 15, 0.8, "3c3f42")
    text("ft  \u221e  3  1.5", mid + 1, y + 10.4, 4.8, wlab, "bold")
    text("m   1  0.45", mid + 1, y + 16.6, 4.8, "e2a243", "bold")
    disc(mid, y + 0.9, 1.0, wlab, 0.009, 12)
    logotype(mid - 42, y + 18.6, 8.2, gold, 4.0)
    frame_(mid + 24, y + 7.5, 19, 12, 1.1, gold)
    text("DX", mid + 33.5, y + 13.6, 10.0, gold, "black")
    for i in range(40):
        rect(mid - 68 + i * 3.4, y + 24.4, 2.0, 1.2, gold, 0.009)
    text("AF-S NIKKOR 18-300mm 1:3.5-5.6G", mid + 46, y + 32.6, 8.4, gold, "narrow", ax="RIGHT", space=1.04)
    text("ED", mid + 48, y + 32.6, 8.8, gold, "black", ax="LEFT", sx=1.1)
    # its zoom ring's focal lengths (18 at the index, the rest round toward his left)
    x, y, w, h = REG["nkfocal"][:4]
    for s, uu in (("300", 0.08), ("200", 0.2), ("105", 0.35), ("70", 0.5), ("50", 0.64), ("28", 0.79), ("18", 0.95)):
        text(s, x + w * uu, y + h / 2 + 0.5, 9, "e6e6e6", "bold")
    # the Sigma's band: the window and its two scales, 30mm 1:1.4 DC ø62 under it, SIGMA upright to its right
    x, y, w, h = REG["sgband"][:4]
    mid = x + w / 2
    rect(mid - 46, y + 8, 92, 28, "24272b", 0.008)
    frame_(mid - 46, y + 8, 92, 28, 0.8, "34373b")
    text("1.3  1.5   2    3    5   10  ∞", mid - 2, y + 16, 6.6, "f0f0f0", "bold")
    text("0.4  0.5  0.7   1    2    3  ∞", mid - 2, y + 27, 6.6, "f0f0f0", "bold")
    text("FEET", mid + 50, y + 16, 5.0, "f0f0f0", "bold", ax="LEFT")
    text("M", mid + 50, y + 27, 5.0, "f0f0f0", "bold", ax="LEFT")
    rect(mid - 0.6, y + 36, 1.2, 4, "f0f0f0", 0.009)
    text("30mm 1:1.4 DC ø62", mid, y + 48, 8.4, "eeeeee", "bold")
    text("SIGMA", mid + 84, y + 26, 8.5, "eeeeee", "black", rot=-90)
    # the Art badge (a disc in the barrel), the VR badge, the switches' legends
    x, y, w, h = REG["abadge"][:4]
    disc(x + 16, y + 16, 15.6, "d6d6d6", 0.005)
    text("A", x + 16, y + 17.5, 22, "202020", "reg")
    x, y, w, h = REG["vr"][:4]
    rect(x + 3, y + 9, 26, 14, "151515", 0.005)
    frame_(x + 3, y + 9, 26, 14, 1.0, gold)
    text("VR", x + 16, y + 16.4, 10.5, gold, "black")
    x, y, w, h = REG["sgswitch"][:4]
    rect(x, y, w, h, "151515", 0.004)                  # the panel 12 x 9.2 mm: u 2.67 units a mm, v 1.74
    text("AF", x + 16, y + 3.0, 3.6, "eeeeee", "bold", sx=1.53)
    text("MF", x + 16, y + 12.9, 3.6, "eeeeee", "bold", sx=1.53)
    text("FOCUS", x + 27, y + 8, 2.6, "eeeeee", "bold", rot=90, sx=0.65)
    x, y, w, h = REG["nkswitch"][:4]
    rect(x, y, w, h, "151515", 0.004)                  # the panel 15 x 16 mm: u 3.2 units a mm, v 1.0
    text("M/A", x + 14.4, y + 3.4, 2.1, "eeeeee", "bold", sx=3.2)
    text("M", x + 14.4, y + 12.2, 2.1, "eeeeee", "bold", sx=3.2)
    text("ON", x + 36.8, y + 3.4, 2.1, "eeeeee", "bold", sx=3.2)
    text("OFF", x + 36.8, y + 12.2, 2.1, "eeeeee", "bold", sx=3.2)
    text("VR", x + 26.5, y + 8, 2.3, "eeeeee", "bold", sx=3.2)
    # the multi selector's four arrows round OK (the region is its 16.4 mm disc)
    x, y, w, h = REG["msel"][:4]
    disc(x + 16, y + 16, 16, "1d1d1d", 0.004)
    for k in range(4):
        a = k * math.pi / 2
        ca, sa = math.cos(a), math.sin(a)
        r0, r1, hw_ = 10.6, 13.4, 1.5
        poly([(x + 16 + ca * r1, y + 16 + sa * r1), (x + 16 + ca * r0 - sa * hw_, y + 16 + sa * r0 + ca * hw_),
              (x + 16 + ca * r0 + sa * hw_, y + 16 + sa * r0 - ca * hw_)], "9a9a9a", 0.02)
    # the strap's "Nikon" in Nikon's yellow (the region is 230 x 32 mm of its wide band)
    x, y, w, h = REG["strap"][:4]
    logotype(x + w / 2, y + 12.2, 7.0, "f5c400")
    # the front rings' engravings
    x, y, w, h = REG["sgfront"][:4]
    text("SIGMA   DC 30mm 1:1.4 HSM   ø62   013", x + w / 2, y + h / 2 + 1, 8.6, "bdbdbd", "bold")
    x, y, w, h = REG["nkfront"][:4]
    text("Nikon  AF-S NIKKOR 18-300mm 1:3.5-5.6G ED VR SWM IF Aspherical ø77", x + w / 2, y + h / 2 + 1, 7.4, "bdbdbd", "narrow")
    # the 494's panning base: "Manfrotto" twice round it, and its badge (the red disc with the white M)
    x, y, w, h = REG["panscale"][:4]
    for k in range(2):
        text("Manfrotto", x + w * (0.25 + 0.5 * k), y + h / 2 + 1, 9, "4a4a4c", "boldit")
    x, y, w, h = REG["mbadge"][:4]
    disc(x + 8, y + 8, 7.8, "c8202a", 0.005, 32)
    poly([(x + 3.6, y + 11.5), (x + 6.4, y + 4.2), (x + 8.0, y + 8.2), (x + 9.6, y + 4.2), (x + 12.4, y + 11.5), (x + 10.6, y + 11.5),
          (x + 9.4, y + 8.6), (x + 8.0, y + 11.6), (x + 6.6, y + 8.6), (x + 5.4, y + 11.5)], "f4f4f4", 0.01)
    # the cells: button tops, then the labels printed on the body
    W_ = "ececec"

    def cell(name):
        k = BUTTON_CELLS.index(name)
        return REG["buttons"][0] + (k % 16) * 32 + 16, REG["buttons"][1] + (k // 16) * 32 + 16
    for name in BUTTON_CELLS:
        cx, cy = cell(name)
        if not name.startswith("L_"):
            disc(cx, cy, 15.8, "1d1d1d", 0.005, 32)
        else:
            rect(cx - 16, cy - 16, 32, 32, "0d0d0d" if name == "L_PORTS" else "1b1b1b", 0.004)
        if name == "MENU":
            text("MENU", cx, cy + 0.5, 8.4, W_, "narrow")
        elif name == "WB":
            text("?/", cx - 4.5, cy + 0.5, 9, W_, "bold")
            ring(cx + 4, cy, 1.6, 3.0, W_, 0.02, 16)
            rect(cx + 6.8, cy - 0.6, 5, 1.2, W_, 0.02)
            rect(cx + 9.6, cy, 1.0, 2.2, W_, 0.02)
        elif name == "QUAL":
            magnifier(cx, cy, 15, W_, +1)
        elif name == "ZOOMOUT":
            magnifier(cx - 4, cy, 12, W_, -1)
            for i in range(2):
                for j in range(2):
                    rect(cx + 3 + i * 3.6, cy - 3.4 + j * 3.6, 3.0, 3.0, W_, 0.02)
        elif name == "info":
            rrect_line(cx - 9.5, cy - 6, 19, 12, 2.5, 1.1, W_)
            text("info", cx, cy + 0.4, 8.2, W_, "bold")
        elif name == "PLAY":
            rrect_line(cx - 7.5, cy - 6, 15, 12, 2.0, 1.1, W_)
            poly([(cx - 2.5, cy - 3.6), (cx - 2.5, cy + 3.6), (cx + 3.8, cy)], W_)
        elif name == "TRASH":
            rect(cx - 5.5, cy - 6.2, 11, 1.4, W_, 0.02)
            rect(cx - 2, cy - 7.6, 4, 1.4, W_, 0.02)
            poly([(cx - 4.4, cy - 4.2), (cx - 3.6, cy + 6.4), (cx + 3.6, cy + 6.4), (cx + 4.4, cy - 4.2)], W_)
            for dx in (-1.8, 0.0, 1.8):
                rect(cx + dx - 0.4, cy - 3.0, 0.8, 8.2, "1d1d1d", 0.021)
        elif name == "AEL":
            text("AE-L", cx, cy - 3.6, 7.0, W_, "bold")
            text("AF-L", cx, cy + 4.0, 7.0, W_, "bold")
        elif name == "i":
            text("i", cx, cy + 0.5, 19, W_, "italic")
        elif name == "OK":
            text("OK", cx, cy + 0.5, 11, W_, "bold")
        elif name == "Lv":
            rrect_line(cx - 8, cy - 6, 16, 12, 2.2, 1.1, W_)
            text("Lv", cx, cy + 0.5, 8.5, W_, "bold")
        elif name == "ISO":
            text("ISO", cx, cy + 0.5, 9.5, W_, "bold")
        elif name == "EXP":
            frame_(cx - 6.5, cy - 6.5, 13, 13, 1.1, W_)
            poly([(cx - 6.5, cy + 6.5), (cx + 6.5, cy - 6.5), (cx + 6.5, cy + 6.5)], W_, 0.018)
            text("+", cx - 2.6, cy - 1.8, 7, W_, "bold")
            text("–", cx + 2.6, cy + 2.6, 7, "1d1d1d", "bold", z=0.022)
        elif name == "MOVIE":
            disc(cx, cy, 6.0, "d6302c", 0.01, 32)
        elif name == "BKT":
            text("BKT", cx, cy + 0.5, 8.5, W_, "bold")
        elif name == "FLASH":
            lightning(cx - 2.5, cy, 13, W_)
            text("±", cx + 5.5, cy + 4.5, 7, W_, "bold")
        elif name == "L_WB":
            text("WB", cx, cy + 0.5, 17, W_, "bold")
        elif name == "L_QUAL":
            text("QUAL", cx, cy + 0.5, 12, W_, "bold")
        elif name == "L_METER":
            frame_(cx - 7, cy - 5, 11, 10, 1.0, W_)
            disc(cx - 1.5, cy, 1.8, W_, 0.02, 12)
            for dx, dy in ((-4.5, -2.5), (1.5, -2.5), (-4.5, 2.5), (1.5, 2.5)):
                rect(cx + dx - 0.6, cy + dy - 0.6, 1.2, 1.2, W_, 0.02)
        elif name in ("L_FORMAT", "L_FORMAT2"):
            frame_(cx - 15, cy - 4.5, 30, 9, 0.8, "e0442f")
            text("FORMAT", cx, cy + 0.3, 6.6, "e0442f", "bold")
        elif name == "L_FN1":
            text("Fn1", cx, cy + 0.5, 15, W_, "bold")
        elif name == "L_FN2":
            text("Fn2", cx, cy + 0.5, 15, W_, "bold")
        elif name == "L_FOCUSLOCK":
            disc(cx - 10, cy + 4, 2.0, W_, 0.02, 12)
            text("L", cx + 8, cy - 1, 13, W_, "bold")
        elif name == "L_LV":
            camera_icon(cx - 6, cy + 1, 9, W_)
            rect(cx + 2.5, cy - 2.5, 6, 5, W_, 0.02)
            poly([(cx + 8.5, cy), (cx + 12, cy - 2.5), (cx + 12, cy + 2.5)], W_)
            for dx in (-4, 0, 4):
                disc(cx - 6 + dx, cy - 9, 0.9, W_, 0.02, 10)
        elif name == "L_POWER":
            text("OFF", cx - 9, cy + 0.5, 7.5, W_, "bold")
            text("ON", cx + 6.5, cy + 0.5, 7.5, W_, "bold")
            disc(cx + 13, cy, 1.4, W_, 0.02, 10)
        elif name == "L_EXPDOT":
            disc(cx, cy, 9.0, "3cc35c", 0.02, 24)
        elif name == "L_INDEX":
            rect(cx - 1.6, cy - 12, 3.2, 24, W_, 0.02)
        elif name == "L_FPLANE":
            ring(cx, cy, 6.0, 8.0, W_, 0.02, 24)
            rect(cx - 13, cy - 1.0, 26, 2.0, W_, 0.021)
        elif name == "L_AFM":
            text("AF", cx, cy - 6, 8.5, W_, "bold")
            text("M", cx, cy + 7, 8.5, W_, "bold")
        elif name == "L_PORTS":
            text("MIC", cx - 6, cy - 9, 6.5, "2c2c2c", "bold")
            ring(cx + 7, cy - 9, 1.2, 2.0, "2c2c2c", 0.02, 12)
            text("HDMI", cx, cy + 8, 7.5, "2c2c2c", "black")
        elif name == "L_MOUNTDOT":
            disc(cx, cy, 12, "f2f2f2", 0.02, 24)

    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    cam.ortho_scale = A0 * S
    co = bpy.data.objects.new("c", cam)
    co.location = (A0 * S / 2, -A0 * S / 2, 10)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"
    sc.display.shading.color_type = "OBJECT"
    sc.display.render_aa = "16"
    sc.render.resolution_x = sc.render.resolution_y = A
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    im = bpy.data.images.load(path)
    px = np.array(im.pixels[:], np.float64).reshape(A, A, 4)[::-1]
    bpy.data.images.remove(im)
    bpy.data.scenes.remove(sc)
    return px


def make_images():
    os.makedirs(TMP, exist_ok=True)
    img, mr, hgt = paint_base()
    marks = render_marks(os.path.join(TMP, "marks.png"))
    a = marks[..., 3:4]
    img = img * (1 - a) + marks[..., :3] * a
    # the printed and engraved marks stand a hair proud (the badge's letters, the lens's engravings read in raking light)
    hgt = hgt + 0.02 * a[..., 0]
    nrm = normal_map(hgt, 73.0 / (192 * K))

    def to_image(name, arr, colorspace):
        h, w = arr.shape[:2]
        im = bpy.data.images.new(name, w, h, alpha=False)
        im.colorspace_settings.name = colorspace
        rgba = np.concatenate([arr[::-1], np.ones((h, w, 1))], -1).astype(np.float32)
        im.pixels.foreach_set(rgba.ravel())
        im.filepath_raw = os.path.join(TMP, name + ".png")
        im.file_format = "PNG"
        im.save()
        return im
    return (to_image("photographer_kit_atlas", np.clip(img, 0, 1), "sRGB"), to_image("photographer_kit_mr", np.clip(mr, 0, 1), "Non-Color"),
            to_image("photographer_kit_normal", np.clip(nrm, 0, 1), "Non-Color"))


def make_material(atlas, mrimg, nimg):
    m = bpy.data.materials.new("photographer-kit")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    t1 = nt.nodes.new("ShaderNodeTexImage")
    t1.image = atlas
    t2 = nt.nodes.new("ShaderNodeTexImage")
    t2.image = mrimg
    t3 = nt.nodes.new("ShaderNodeTexImage")
    t3.image = nimg
    nm = nt.nodes.new("ShaderNodeNormalMap")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t1.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t2.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nt.links.new(t3.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def make_screen_material():
    """the rear screen's glass: its own material, untextured (the island puts its photograph on it); dark, glossy"""
    m = bpy.data.materials.new(SCREEN_MATERIAL)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.004, 0.0045, 0.005, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.06
    bsdf.inputs["Metallic"].default_value = 0.0
    return m


# ------------------------------------------------------------------------------------------------ objects, export
CF2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # camera frame (y up) to Blender (z up)


def to_object(P, mat, origin=(0, 0, 0), az=0.0, local=False):
    """P in mm; camera-frame coords (local=False: moved by -origin) or the node's own frame (local=True)"""
    bm = P.bm
    if not local:
        bmesh.ops.translate(bm, verts=bm.verts, vec=-V(origin))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
    bmesh.ops.transform(bm, verts=bm.verts, matrix=CF2B @ Matrix.Scale(0.001, 4))
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0) < math.radians(38)
        else:
            e.smooth = False
    me = bpy.data.meshes.new(P.name)
    bm.to_mesh(me)
    me.materials.append(mat)
    ob = bpy.data.objects.new(P.name, me)
    o = V(origin) * 0.001
    ob.location = (o.x, -o.z, o.y)
    ob.rotation_euler = (0, 0, math.radians(az))
    bpy.context.scene.collection.objects.link(ob)
    return ob, len(me.polygons)


def patch_glb(path, extras):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, ver, total = struct.unpack_from("<III", data, 0)
    jlen, jtype = struct.unpack_from("<II", data, 12)
    js = json.loads(data[20:20 + jlen].decode("utf8"))
    rest = data[20 + jlen:]
    js["scenes"][js.get("scene", 0)]["extras"] = extras
    jb = json.dumps(js, separators=(",", ":")).encode("utf8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    out = struct.pack("<III", magic, ver, 12 + 8 + len(jb) + len(rest)) + struct.pack("<II", len(jb), jtype) + jb + rest
    with open(path, "wb") as fh:
        fh.write(out)


def export(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_texcoords=True, export_normals=True, export_materials="EXPORT", export_image_format="JPEG", export_image_quality=92,
                              export_cameras=False, export_lights=False, export_extras=False, export_animations=False,
                              export_vertex_color="NONE")


# ------------------------------------------------------------------------------------------------ renders (for looking)
def B(v):
    """camera frame (mm) to Blender (m)"""
    v = V(v)
    return V(v.x, -v.z, v.y) * 0.001


def look(ob, eye, target, up=(0, 1, 0)):
    e, t, u = B(eye), B(target), V(up)
    u = V(u.x, -u.z, u.y)
    f = (t - e).normalized()
    r = f.cross(u).normalized()
    u2 = r.cross(f)
    M = Matrix((r, u2, -f)).transposed().to_4x4()
    M.translation = e
    ob.matrix_world = M


def studio(sc, ground_z, size=4.0, tint=0.78):
    me = bpy.data.meshes.new("ground")
    s = size
    me.from_pydata([(-s, -s, ground_z), (s, -s, ground_z), (s, s, ground_z), (-s, s, ground_z)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new("ground", me)
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (tint, tint, tint * 0.98, 1)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me.materials.append(gm)
    sc.collection.objects.link(g)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    bg.inputs["Color"].default_value = (0.8, 0.81, 0.83, 1)
    bg.inputs["Strength"].default_value = 0.22
    bg2 = nt.nodes.new("ShaderNodeBackground")
    bg2.inputs["Color"].default_value = (0.86, 0.865, 0.87, 1)
    bg2.inputs["Strength"].default_value = 1.0
    lp = nt.nodes.new("ShaderNodeLightPath")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg.outputs["Background"], mix.inputs[1])
    nt.links.new(bg2.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], nt.nodes["World Output"].inputs["Surface"])
    lights = []
    for name, loc, power, sz in [("key", (-1.0, -1.4, 1.6), 110.0, 1.4), ("fill", (1.6, -0.6, 0.7), 35.0, 1.8),
                                 ("rim", (0.6, 1.8, 1.3), 90.0, 1.2), ("top", (0.0, 0.0, 2.4), 30.0, 2.0)]:
        L = bpy.data.lights.new(name, "AREA")
        L.energy, L.size = power, sz
        o = bpy.data.objects.new(name, L)
        o.location = loc
        d = V(0, 0, 0.0) - V(loc)
        o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
        lights.append(o)
    return g, lights


def setup_cycles(sc, w, h, samples=96, alpha=False):
    """EEVEE (fast here, headless); the name is historical"""
    sc.render.engine = "BLENDER_EEVEE"
    ee = sc.eevee
    ee.taa_render_samples = samples
    for k, v in (("use_raytracing", True), ("use_shadows", True), ("shadow_ray_count", 2), ("shadow_step_count", 8)):
        if hasattr(ee, k):
            setattr(ee, k, v)
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "None"
    sc.render.film_transparent = alpha
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA" if alpha else "RGB"


def shoot(sc, cam_ob, path):
    sc.camera = cam_ob
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    return path


def hide(o, flag):
    o.hide_render = flag
    for c in o.children_recursive:
        c.hide_render = flag


def render_views(groups, outdir):
    """studio renders for checking against the reference photographs: (name, shown group, eye direction and target in
    the camera frame (mm), distance, lens, size, up); groups: name -> objects (with their children)"""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new("view")
    cam.sensor_width = 36
    cam.clip_start, cam.clip_end = 0.01, 50
    co = bpy.data.objects.new("view", cam)
    sc.collection.objects.link(co)
    os.makedirs(outdir, exist_ok=True)
    allobs = [o for g in groups.values() for o in g]
    T = V(-14.0, -30.0, 40.0)
    shots = [  # name, group, direction, target, distance, lens, (w, h), up
        ("front", "body", V(0.0, 0.04, 1.0), V(-13.8, -28.0, 40.0), 560, 120, (1600, 1200), (0, 1, 0)),
        ("back", "sigma", V(0.0, 0.10, -1.0), V(-13.8, -25.0, 40.0), 560, 120, (1600, 1200), (0, 1, 0)),
        ("top", "nikkor", V(0.0, 1.0, -0.25), V(-13.8, -20.0, 70.0), 800, 120, (1200, 1600), (0, 0, 1)),
        ("side", "nikkor", V(1.0, 0.16, 0.18), V(-5.0, -30.0, 70.0), 760, 120, (1600, 1200), (0, 1, 0)),
        ("front34", "sigma", V(0.62, 0.34, 0.70), V(-10.0, -30.0, 60.0), 640, 100, (1600, 1200), (0, 1, 0)),
        ("back34", "sigma", V(-0.62, 0.42, -0.66), T, 600, 100, (1600, 1200), (0, 1, 0)),
        ("front34-18-300", "nikkor", V(0.62, 0.30, 0.72), V(-10.0, -32.0, 85.0), 760, 100, (1600, 1200), (0, 1, 0)),
        ("close-prism", "body", V(0.0, 0.25, 1.0), V(0.0, 10.0, 75.0), 260, 120, (1400, 900), (0, 1, 0)),
        ("close-badge", "body", V(0.1, 0.0, 1.0), V(44.2, -14.8, 66.0), 160, 120, (1400, 900), (0, 1, 0)),
        ("close-dials", "sigma", V(0.05, 1.0, -0.55), V(-10.0, 5.0, 30.0), 420, 120, (1600, 1100), (0, 0, 1)),
        ("close-back", "sigma", V(0.0, 0.0, -1.0), V(-10.0, -40.0, 5.0), 420, 120, (1600, 1100), (0, 1, 0)),
        ("close-sigma", "sigma", V(0.05, 0.95, 0.3), V(0.0, -10.0, 90.0), 330, 120, (1600, 1000), (0, 0, 1)),
        ("close-nikkor", "nikkor", V(0.05, 0.95, 0.3), V(0.0, -5.0, 115.0), 400, 120, (1600, 1000), (0, 0, 1)),
        ("side-grip", "sigma", V(-1.0, 0.16, 0.12), V(-14.0, -30.0, 45.0), 640, 120, (1600, 1200), (0, 1, 0)),
        ("close-grip", "body", V(-0.62, 0.12, 0.78), V(-60.0, -32.0, 55.0), 300, 120, (1400, 1000), (0, 1, 0)),
        ("close-left", "body", V(0.86, 0.18, 0.48), V(44.0, -32.0, 40.0), 300, 120, (1400, 1000), (0, 1, 0)),
        ("screen-tilt", "tilt", V(-0.5, 0.45, -0.75), V(-10.0, -45.0, 0.0), 750, 100, (1600, 1200), (0, 1, 0)),
    ]
    g, lights = studio(sc, BASE * 0.001 - 0.0004)
    out = {}
    only = os.environ.get("KIT_VIEWS")
    for name, grp, d, tgt, dist, lens, (w, h), up in shots:
        if only and name not in only.split(","):
            continue
        for o in allobs:
            hide(o, True)
        for o in groups[grp]:
            hide(o, False)
        for o in bpy.data.objects:  # the strap hangs below the studio floor: shown with the tripod only
            if o.name.startswith("strap"):
                o.hide_render = True
        setup_cycles(sc, w, h, 96)
        cam.lens = lens
        look(co, tgt + d.normalized() * dist, tgt, up)
        out[name] = shoot(sc, co, os.path.join(outdir, f"kit3-{name}.png"))
    bpy.data.objects.remove(g)
    for L in lights:
        bpy.data.objects.remove(L)
    return out, co, cam


def render_tripod(groups, legs, hinge_y, outdir, co, cam):
    """the kit on its legs (23 degrees, the column down; and raised 220 mm, legs at 12 degrees), and the head close"""
    sc = bpy.context.scene
    for o in [o for gg in groups.values() for o in gg]:
        hide(o, True)
    for o in groups["kit"]:
        hide(o, False)
    out = {}
    for tag, th_deg, col in (("tripod", 23.0, 0.0), ("tripod-raised", 12.0, COLUMN_TRAVEL)):
        th = math.radians(th_deg)
        spider = bpy.data.objects.get("tripod-spider")
        spider.location.z = -col * 0.001
        for i, o in enumerate(legs):
            az = math.radians(LEG_AZ[i])
            loc = V(tuple(o["rest"]))
            loc.z -= col * 0.001
            o.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(az, 4, "Z") @ Matrix.Rotation(th, 4, V(-1, 0, 0))
        ground = hinge_y - col * 0.001 - LEG_LEN * math.cos(th) * 0.001 - 0.0005
        g, lights = studio(sc, ground, 8.0)
        for L in lights:
            L.location = L.location * 2.6
            L.data.energy *= 6.0
            L.data.size *= 2.2
        setup_cycles(sc, 1100, 1600, 96)
        cam.lens = 50
        tgt = V(0.0, ground * 1000.0 * 0.47, 40.0)
        look(co, tgt + V(0.55, 0.16, 0.80).normalized() * 2350.0, tgt)
        out[tag] = shoot(sc, co, os.path.join(outdir, f"kit3-{tag}.png"))
        if tag == "tripod":
            cam.lens = 85
            setup_cycles(sc, 1000, 1400, 96)
            for o in groups["sigma"]:
                hide(o, True)
            tgt2 = V(0.0, -190.0, 34.0)
            look(co, tgt2 + V(0.5, 0.22, 0.84).normalized() * 560.0, tgt2)
            out["tripod-head"] = shoot(sc, co, os.path.join(outdir, "kit3-tripod-head.png"))
            for o in groups["sigma"]:
                hide(o, False)
            tgt3 = V(0.0, ground * 1000.0 * 0.66, 160.0)
            look(co, tgt3 + V(0.3, 0.1, 0.95).normalized() * 820.0, tgt3)
            out["tripod-locks"] = shoot(sc, co, os.path.join(outdir, "kit3-tripod-locks.png"))
        bpy.data.objects.remove(g)
        for L in lights:
            bpy.data.objects.remove(L)
    spider.location.z = 0.0
    for i, o in enumerate(legs):
        o.matrix_world = Matrix.Translation(V(tuple(o["rest"]))) @ Matrix.Rotation(math.radians(LEG_AZ[i]), 4, "Z")
    return out


def m3(v):
    return [round(float(x) * 0.001, 5) for x in v]


def parent(child, par):
    child.parent = par
    child.matrix_parent_inverse = Matrix.Identity(4)


def dump_silhouette(path):
    """KIT_SIL=<path.npy>: the body and its screen at rest as triangles (camera-frame mm, float32 [n, 3, 3]) for the
    silhouette fit against the reference photographs; nothing else is built or written"""
    P, Pf, Pg = Part("sil"), Part("sil-frame"), Part("sil-glass")
    build_body(P)
    build_screen(Pf, Pg)
    tris = []
    for Q in (P, Pf, Pg):
        for f in Q.bm.faces:
            vs = [tuple(v.co) for v in f.verts]
            tris += [(vs[0], vs[k], vs[k + 1]) for k in range(1, len(vs) - 1)]
    np.save(path, np.array(tris, np.float32))
    print("SIL", path, len(tris), "triangles; body", P.tris())


def main():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    if os.environ.get("KIT_SIL"):
        dump_silhouette(os.environ["KIT_SIL"])
        return
    atlas, mrimg, nimg = make_images()
    mat = make_material(atlas, mrimg, nimg)
    smat = make_screen_material()

    cams = {}
    for kind in ("sigma30", "nikkor18300"):
        P = Part("camera")
        body = build_body(P)
        lens = build_lens(P, kind)
        Pf, Pg = Part("screen-frame"), Part("screen")
        build_screen(Pf, Pg)
        cams[kind] = (P, body, lens, Pf, Pg)
    tri = {k: v[0].tris() + v[3].tris() + v[4].tris() for k, v in cams.items()}
    Pst = Part("strap-count")
    strap_info = build_strap(Pst)
    strap_tris = Pst.tris()

    head, col, spider = Part("tripod-head"), Part("tripod-column"), Part("tripod-spider")
    build_head(head)
    build_column(col)
    build_spider(spider)
    L0 = Part("tripod-leg-0")
    secs = [Part(f"tripod-leg-0-s{k + 1}") for k in range(3)]
    build_leg(L0, secs)
    tri_leg = L0.tris() + sum(p.tris() for p in secs)
    tri_tripod = head.tris() + col.tris() + spider.tris() + 3 * tri_leg

    head_origin = V(SOCKET)
    col_origin = head_origin + V(0, -HEAD_H, 0)
    hinges = [col_origin + V(HINGE_R * math.sin(math.radians(a)), HINGE_Y, HINGE_R * math.cos(math.radians(a))) for a in LEG_AZ]
    lens = cams["sigma30"][2]
    lens18 = cams["nikkor18300"][2]
    body = cams["sigma30"][1]
    gx0, gx1, gy0, gy1 = SCREEN_GLASS
    anchors = {
        "frame": "metres; origin at the centre of the eyecup's rear face; +z forward along the lens axis; +y up; +x toward "
                 "the photographer's left (the grip at -x). The camera node's local frame.",
        "camera": "Nikon D7500",
        "lens": "Sigma 30mm F1.4 DC HSM | Art (this file); the -18-300 file: AF-S DX NIKKOR 18-300mm f/3.5-5.6G ED VR at 18 mm",
        "lensAxisY": round(AX_Y * 0.001, 5),
        "eyepiece": [0.0, 0.0, 0.0],
        "bodySize": [0.1355, 0.104, 0.0725],
        "bodyBox": {"x": m3((X_G, X_L))[0:2], "y": m3((BASE, PRISM_TOP)), "z": m3((0.0, PRISM_FRONT)), "hotShoeTop": round((PRISM_TOP + 3.35) * 0.001, 5)},
        "flange": m3((0, AX_Y, FLANGE)),
        "lensFront": m3(lens["lensFront"]),
        "lensSupport": m3(lens["lensSupport"]),
        "gripPalm": m3((-83.0, -40.0, 40.0)),
        "gripFingers": m3(body["gripFingers"]),
        "thumbRest": m3((-70.0, -40.0, 2.5)),
        "shutter": m3(body["shutter"]),
        "socket": m3(SOCKET),
        "bodyCentreX": round(-13.8 * 0.001, 5),
        "anchorsNote": "lensFront: centre of the front element's rim; lensSupport: under the focus (Sigma) or zoom (Nikkor) ring, "
                       "on its surface, where the left hand cradles it; gripPalm/gripFingers/thumbRest: just off the grip's "
                       "outer side, front and rear thumb rest; shutter: top of the release button",
        "screen": {
            "node": "screen", "material": SCREEN_MATERIAL, "frameNode": "screen-frame",
            "note": "the tilting monitor: node `screen` (a child of `camera`) is the glass over the 3.2-inch display, its own "
                    "untextured material, its UVs 0-1 over the display (u from the photographer's left edge to his right, v "
                    "from the bottom up: a photograph shows upright to him with flipY as three loads an image); its child "
                    "`screen-frame` is the panel round it (\"Nikon\" under the glass). The node's origin is the panel's top "
                    "edge (the hinge): a positive rotation about its local +x tilts the panel's bottom out toward him and up, "
                    "to 90 degrees as the D7500's does. The display is 4:3, so a 3:2 photograph fills its width between bars "
                    "(photo3x2Rect).",
            "pivot": m3(SCREEN_PIVOT), "tiltAxisLocal": [1.0, 0.0, 0.0], "tiltUpMaxDeg": 90,
            "tiltDownNote": "to tilt it down (45 degrees on the D7500) turn it the other way about its bottom edge: pivotDown",
            "pivotDown": m3((SCREEN_PIVOT[0], SCREEN_PANEL[2], SCREEN_PIVOT[2])),
            "glassMm": [round(gx1 - gx0, 2), round(gy1 - gy0, 2)], "aspect": round((gx1 - gx0) / (gy1 - gy0), 4),
            "glassCentre": m3(((gx0 + gx1) / 2, (gy0 + gy1) / 2, 4.46)), "uvRect": [0.0, 0.0, 1.0, 1.0],
            "photo3x2Rect": [0.0, round(0.5 - (gx1 - gx0) / 1.5 / (gy1 - gy0) / 2, 4), 1.0, round(0.5 + (gx1 - gx0) / 1.5 / (gy1 - gy0) / 2, 4)],
        },
        "lenses": {
            "sigma-30mm-f1.4-art": {"file": os.path.basename(OUT_GLB), "diameter": 0.0742, "length": 0.0633,
                                    "lensFront": m3(lens["lensFront"]), "lensSupport": m3(lens["lensSupport"])},
            "nikkor-18-300mm-f3.5-5.6g": {"file": os.path.basename(OUT_GLB).replace(".glb", "-18-300.glb"), "diameter": 0.083,
                                          "length": 0.12, "lensFront": m3(lens18["lensFront"]), "lensSupport": m3(lens18["lensSupport"])},
        },
        "islandLens": {"hallstatt": "sigma-30mm-f1.4-art", "mallorca": "sigma-30mm-f1.4-art", "australia": "sigma-30mm-f1.4-art",
                       "vatican": "nikkor-18-300mm-f3.5-5.6g", "abisko": "nikkor-18-300mm-f3.5-5.6g",
                       "wyoming": "nikkor-18-300mm-f3.5-5.6g"},
        "islandLensBasis": "EXIF of each cover (content/photography/content.json, LensModel): Hallstatt -001, Mallorca -013 and "
                           "Australia -003 the 30 mm f/1.4; the Vatican rome-first-20250413-001 the 18-300 (\"18-300mm f/3.5-5.6\": "
                           "f/5.6 at 300 mm is Nikon's 2013 AF-S DX 18-300mm f/3.5-5.6G ED VR; the 2014 Nikkor and the Sigma and "
                           "Tamron 18-300s are f/6.3); Abisko -012 and Wyoming 20250808-001 kept no D7500 lens, so the lens on the "
                           "D7500 that trip and day (Abisko: all 15 frames; Wyoming 8 August: 3 of 3)",
        "tripod": {
            "model": "Manfrotto Befree Advanced aluminium, twist locks (MKBFRTA4BK-BH), 494 centre ball head, 200PL-PRO plate",
            "nodes": {"tripod-head": "origin at the camera's socket", "tripod-column": "origin at the head's base",
                      "tripod-spider": "child of tripod-column: the spider and the column's lock; lowered by the column's rise",
                      "tripod-leg-N": "origin at its hinge; turned about y by its azimuth; hanging down -y",
                      "tripod-leg-N-sK": "section K (1-3) of leg N, each a child of the one above, its origin at the lock it "
                                         "slides out of; slid along its local -y (position.y lowered) to lengthen the leg"},
            "headHeight": round(HEAD_H * 0.001, 5),
            "headBase": m3(col_origin),
            "hinges": [m3(h - col_origin) for h in hinges],
            "hingesCameraFrame": [m3(h) for h in hinges],
            "legAzimuthsDeg": LEG_AZ,
            "legAzimuthFrom": "+z toward +x",
            "legLength": round(LEG_LEN * 0.001, 4),
            "sectionSlide": [[round(a * 0.001, 4), round(b * 0.001, 4)] for a, b in SLIDE],
            "sectionSlideNote": "each section's travel from rest (the leg at legLength), metres: in (negative) and out",
            "columnTravel": round(COLUMN_TRAVEL * 0.001, 4),
            "hingeAxisLocal": [-1.0, 0.0, 0.0],
            "hingeAxisNote": "a positive rotation about the leg node's local (-1, 0, 0) swings its foot out from the column",
            "hingeAxesCameraFrame": [[round(-math.cos(math.radians(a)), 4), 0.0, round(math.sin(math.radians(a)), 4)] for a in LEG_AZ],
            "eyepieceAboveGroundAtSplayDeg": {str(d): round((LEG_LEN * math.cos(math.radians(d)) - HINGE_Y + HEAD_H - BASE) * 0.001, 4)
                                              for d in (10, 15, 20, 23, 25, 30)},
            "eyepieceAboveGroundColumnUpAtSplayDeg": {str(d): round((LEG_LEN * math.cos(math.radians(d)) - HINGE_Y + HEAD_H - BASE + COLUMN_TRAVEL) * 0.001, 4)
                                                      for d in (10, 15, 20, 23)},
        },
        "strap": {
            "node": "strap", "material": "photographer-kit",
            "note": "Nikon's strap (black, \"Nikon\" in yellow) through both lugs, hanging in a loop under the camera as it "
                    "hangs on the tripod, swung back toward the photographer clear of the head and legs. A child of "
                    "`camera` in both files; the runtime may hide it (strap.visible = false) on hand-held islands, where "
                    "the loop would cut through the figure.",
            "lugs": [m3(q) for q in STRAP_LUGS], "lowestY": round(strap_info["lowest"] * 0.001, 4),
            "length": round(strap_info["length"] * 0.001, 4)},
        "triangles": {"camera": tri["sigma30"], "camera-18-300": tri["nikkor18300"], "screen": cams["sigma30"][3].tris() + cams["sigma30"][4].tris(),
                      "strap": strap_tris,
                      "tripod": tri_tripod, "tripod-head": head.tris(), "tripod-column": col.tris() + spider.tris(), "tripod-leg": tri_leg},
        "textures": {"atlas": [A, A], "metallicRoughness": [A0, A0], "normal": [AN, AN]},
    }

    def camera_objects(kind, name):
        P, _, _, Pf, Pg = cams[kind]
        ob, _ = to_object(P, mat)
        ob.name = name
        gl, _ = to_object(Pg, smat, SCREEN_PIVOT)
        fr_, _ = to_object(Pf, mat, SCREEN_PIVOT)
        parent(gl, ob)
        parent(fr_, gl)
        fr_.location = (0, 0, 0)
        Ps = Part("strap")
        build_strap(Ps)
        st, _ = to_object(Ps, mat)
        parent(st, ob)
        return ob, gl, fr_, st

    cam_ob, glass, sframe, strap_ob = camera_objects("sigma30", "camera")
    head_ob, _ = to_object(head, mat, head_origin)
    col_ob, _ = to_object(col, mat, col_origin, local=True)
    spider_ob, _ = to_object(spider, mat, (0, 0, 0), local=True)
    parent(spider_ob, col_ob)
    spider_ob.location = (0, 0, 0)
    leg0, _ = to_object(L0, mat, hinges[0], LEG_AZ[0], local=True)
    sec_obs = []
    prev = leg0
    for k, Ps in enumerate(secs):
        ob, _ = to_object(Ps, mat, (0, 0, 0), local=True)
        parent(ob, prev)
        ob.location = (0, 0, SECTIONS[k][0] * 0.001)
        sec_obs.append(ob)
        prev = ob
    legs = [leg0]
    for i in (1, 2):  # the same meshes: one leg in the file, three nodes
        ob = bpy.data.objects.new(f"tripod-leg-{i}", leg0.data)
        o = hinges[i] * 0.001
        ob.location = (o.x, -o.z, o.y)
        ob.rotation_euler = (0, 0, math.radians(LEG_AZ[i]))
        bpy.context.scene.collection.objects.link(ob)
        prev = ob
        for k, so in enumerate(sec_obs):
            c = bpy.data.objects.new(f"tripod-leg-{i}-s{k + 1}", so.data)
            bpy.context.scene.collection.objects.link(c)
            parent(c, prev)
            c.location = (0, 0, SECTIONS[k][0] * 0.001)
            prev = c
        legs.append(ob)
    for o in legs:
        o["rest"] = o.matrix_world.translation.copy()
    tripod_tree = [head_ob, col_ob] + legs
    objs = [cam_ob, glass, sframe, strap_ob, head_ob, col_ob, spider_ob] + legs
    for o in legs:
        objs += list(o.children_recursive)
    os.makedirs(os.path.dirname(os.path.abspath(OUT_GLB)), exist_ok=True)
    export(objs, OUT_GLB)
    extras = {k: v for k, v in anchors.items() if k not in ("islandLensBasis",)}
    patch_glb(OUT_GLB, extras)

    cam_ob.name = "camera-sigma30"
    glass.name, sframe.name = "screen-sigma30", "screen-frame-sigma30"
    strap_ob.name = "strap-sigma30"
    cam18, glass18, frame18, strap18 = camera_objects("nikkor18300", "camera")
    glass18.name, frame18.name, strap18.name = "screen", "screen-frame", "strap"
    out18 = OUT_GLB.replace(".glb", "-18-300.glb")
    export([cam18, glass18, frame18, strap18], out18)
    ex18 = dict(extras)
    ex18["lens"] = "AF-S DX NIKKOR 18-300mm f/3.5-5.6G ED VR at 18 mm"
    ex18["lensFront"], ex18["lensSupport"] = m3(lens18["lensFront"]), m3(lens18["lensSupport"])
    patch_glb(out18, ex18)

    anchors["files"] = {"glb": os.path.basename(OUT_GLB), "bytes": os.path.getsize(OUT_GLB), "glb18300Bytes": os.path.getsize(out18)}
    with open(OUT_JSON, "w") as fh:
        json.dump(anchors, fh, indent=2)
        fh.write("\n")
    print("KIT", json.dumps(anchors["triangles"]), anchors["files"])

    if SHEET:
        Pb = Part("body-only")
        build_body(Pb)
        Pf, Pg = Part("bo-frame"), Part("bo-glass")
        build_screen(Pf, Pg)
        bo, _ = to_object(Pb, mat)
        bof, _ = to_object(Pf, mat)
        bog, _ = to_object(Pg, smat)
        # a second Sigma camera with its screen tilted up 60 degrees
        cams2 = Part("tilt-cam")
        build_body(cams2)
        build_lens(cams2, "sigma30")
        Pf2, Pg2 = Part("tilt-frame"), Part("tilt-glass")
        build_screen(Pf2, Pg2)
        tc, _ = to_object(cams2, mat)
        tg, _ = to_object(Pg2, smat, SCREEN_PIVOT)
        tf, _ = to_object(Pf2, mat, SCREEN_PIVOT)
        parent(tg, tc)
        parent(tf, tg)
        tf.location = (0, 0, 0)
        tg.rotation_euler = (math.radians(60), 0, 0)
        groups = {"body": [bo, bof, bog], "sigma": [cam_ob], "nikkor": [cam18], "tilt": [tc], "kit": [cam_ob] + tripod_tree}
        _, co, cam = render_views(groups, SHEET)
        hinge_y = B(hinges[0]).z
        render_tripod(groups, legs, hinge_y, SHEET, co, cam)
    if not os.environ.get("KIT_TMP"):
        shutil.rmtree(TMP, ignore_errors=True)


main()
