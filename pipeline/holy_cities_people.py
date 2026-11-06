"""Palm Sunday's people for the Holy Cities island's crowd: MakeHuman bodies, posed, dressed and baked to four
levels of detail with three baked motions, in one binary the island loads (site/src/islands/holy-cities/people.ts).

    blender -b --python-exit-code 1 -P pipeline/holy_cities_people.py -- site/public/_islands/holy-cities/people.bin [sheet.png]

(`sheet.png`, if given: every figure at its levels, at rest and raised, in a sample of the crowd's colours, for looking.)
PEOPLE_ONLY=body:pose,... builds only those (for trying a change).

Needs Blender and the MPFB extension, as pipeline/abisko_figures.py (whose header says how they are installed). The
bodies are MakeHuman's base mesh and default rig through MPFB 2: MakeHuman's output is CC0 (the MakeHuman FAQ); MPFB
is GPL and only runs here, nothing of its code ships. No MakeHuman clothing or hair asset is used: the clothes and the
hair are shells made here from the posed body, as Abisko's script makes its parkas.

WHAT IT MAKES. Eight bodies, adults only (BODIES: men of about 22, 40, 60 and 72, women of about 22, 35, 55 and 70; slim
to heavy, tall to short; long hair, hair to the shoulder, a bob, short curls; the men's short hair is the scalp's
own shell, which the island colours dark, grey or as skin for a bald head) in six poses (POSES): standing at rest,
weight on one leg, a branch held low in the right hand; standing holding an olive sprig at the chest in both hands;
standing holding a palm frond up; standing with a phone held up to film (his frame -009, 11:51: many phones held up),
a sprig in the other hand; seated on a plastic chair with a sprig in the lap; seated leaning forward folding a palm
(his frame -002; two bodies only). Each is:
1. posed with Abisko's two-bone IK (the pelvis placed, the spine aimed at the chest, the neck and the head at their
   targets, legs and arms onto ankles and wrists with knees and elbows toward their poles; a hand that holds closes
   round it, one that holds nothing stays open);
2. dressed: every vertex classed by the bone that moves it most and then by where it is (shoes; trousers; a hem over
   the upper thigh that the island colours as the coat's or the trousers'; the coat or jacket; a V at the throat that
   is a shirt, scarf or the coat zipped; hands and face bare; hair over the scalp and down the nape, with a mass of
   hair by the body; a band over the eyes the island colours dark for sunglasses or as skin; the phone) and pushed
   out along its normal by the garment's thickness;
3. fused into one skin by a voxel remesh (fingers become mitts, so a face or a hand has no detail to identify),
   smoothed, and decimated to about 1,500 (near), 400 (mid) and 150 (low) triangles; the far level (tens of
   triangles) is one body's in each pose, rings round its slices;
4. each triangle given the garment it came from (`part`), its vertices split where the garment changes so colours
   stay crisp, and each vertex an occlusion (the share of 32 rays round its normal that leave the figure and its chair);
5. given three motions as offsets per vertex (MORPHS), by skinning every level to the posed rig (each vertex takes the
   bone weights of the body's nearest vertex) and posing the rig again: `raise`, the branch (or the phone, or an open
   hand) lifted overhead, which the island plays as the procession passes and now and then by itself; `turn`, the head
   turned 0.5 rad to the left (the island plays it either way, by a person's own slow rhythm); `shift`, the weight moved
   to the other leg (seated: a lean to the side).
The island colours each figure from the crowd's palette (people.ts); nothing here is a colour.

THE RIDER (November 6; RIDE_OUT=<file>): Mallorca's cyclist (site/src/islands/sand-to-sea/life.ts, THE CYCLIST), one
of these bodies (m40) in a pose of its own, `ride`, never in the crowd's file: seated on the road bike that
life-models.ts draws (its frame: the ground at y 0, facing +z, the bottom bracket at z 0, y 0.28, cranks 0.17 m), the
hips over the saddle, the back leaned 40 degrees to the bars, the hands on the hoods, the feet on the pedals; dressed
as a rider (a short-sleeved jersey as the top, the shorts as the legs over the hips and thighs, the calves and the
forearms bare). In place of the three motions it carries the legs on the cranks: RIDE_FRAMES offsets per vertex, the
rig posed again with the pedals a twelfth of a turn on each time (frame 0 the mesh's own, the cranks level, the left
pedal forward), which the island mixes by the crank's angle; and one frame more, `stop` (November 6): stopped, the
right foot on its pedal with the cranks at frame STOP_FRAME's angle and the left foot down on the road beside the bike,
the bike leaned STOP_LEAN to his left (the island leans it so as he stops, and mixes this frame in as the speed goes).
Written as 'HCR1': HCP2's layout with the morph block RIDE_FRAMES + 1 x 3 int16 per vertex and no far level.

THE FRAME. The island's: metres, y up, the figure facing +z with its right hand toward -x, its feet on y = 0.
Seated figures sit on a chair whose seat is 0.455 m high and centred on the origin (the chair is the island's).

THE FILE. 'HCP2', a uint32 byte length of a JSON header, the header (padded to 4 bytes), then the arrays it points at
(byte offsets from the start of the data), per figure and level: positions as int16 (xyz, metres times QPOS),
normals as int8 (xyz times 127), part and occlusion as uint8 (occlusion times 255), the three motions' offsets as
int16 (raise xyz, turn xyz, shift xyz, metres times QPOS), and uint16 triangle indices. The header also gives each
figure's anchors (the figure's frame): the hand that holds and the way a branch leaves it, at rest and raised; the
crown with the head's up and forward (a hat or a hood); the back between the shoulder blades with the torso's up and
forward (a backpack); the left hip (a bag); and each anchor's offsets under the three motions.
"""
import json
import math
import os
import struct
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGS[0] if ARGS else "people.bin"
SHEET = ARGS[1] if len(ARGS) > 1 else None


def B(x, y, z):
    """the island's frame (y up, facing +z) to Blender's (z up, MakeHuman facing -y)"""
    return Vector((x, -z, y))


def T(v):
    return (v.x, v.z, -v.y)


PARTS = dict(skin=0, hair=1, top=2, legs=3, shoes=4, shirt=5, hem=6, eyes=7, phone=8)
# how far each garment stands off the skin (m)
THICK = dict(top=0.03, shirt=0.024, hem=0.024, legs=0.013, shoes=0.014, hair=0.008, skin=0.0, eyes=0.002, phone=0.0)
TARGETS = dict(near=1500, mid=400, low=150, far=56)
VOXEL = 0.008
MORPHS = ("raise", "turn", "shift")
QPOS = 8192.0
# the body whose far level stands for every body in a pose
FAR_BODY = "m40"

# MakeHuman's age macro: 0.1875 is 11 years, 0.5 is 25, 1 is 90 (linear between). Hair: None is the scalp's own shell.
BODIES = {
    "m22": dict(macro=dict(gender=1.0, age=0.44, muscle=0.55, weight=0.42, height=0.62, proportions=0.55), hair=None, stoop=0.0),
    "m40": dict(macro=dict(gender=1.0, age=0.615, muscle=0.5, weight=0.56, height=0.52, proportions=0.5), hair=None, stoop=0.0),
    "m60": dict(macro=dict(gender=1.0, age=0.77, muscle=0.42, weight=0.82, height=0.42, proportions=0.5), hair=None, stoop=0.035),
    "m72": dict(macro=dict(gender=1.0, age=0.86, muscle=0.38, weight=0.62, height=0.36, proportions=0.45), hair=None, stoop=0.05),
    "w22": dict(macro=dict(gender=0.0, age=0.44, muscle=0.45, weight=0.38, height=0.55, proportions=0.55, cupsize=0.45), hair="long", stoop=0.0),
    "w35": dict(macro=dict(gender=0.0, age=0.577, muscle=0.45, weight=0.55, height=0.46, proportions=0.5, cupsize=0.55), hair="shoulder", stoop=0.0),
    "w55": dict(macro=dict(gender=0.0, age=0.73, muscle=0.4, weight=0.74, height=0.4, proportions=0.5, cupsize=0.6), hair="bob", stoop=0.025),
    "w70": dict(macro=dict(gender=0.0, age=0.846, muscle=0.36, weight=0.66, height=0.32, proportions=0.45, cupsize=0.6), hair="curls", stoop=0.045),
}
# hair masses: centre (back along the head's forward, up along its up) and radii (side, up, forward)
HAIR = {
    "long": ((-0.088, -0.1), (0.083, 0.155, 0.052)),
    "shoulder": ((-0.075, -0.045), (0.086, 0.118, 0.066)),
    "bob": ((-0.062, 0.0), (0.088, 0.1, 0.078)),
    "curls": ((-0.05, 0.035), (0.084, 0.082, 0.086)),
}

# Poses, in the island's frame. pelvis(R) is the hip joints' midpoint (R: the rest body's hipY, ankleY); lean is the
# chest's offset (x, z) over a torso of its rest length; pitch the head's (radians, up +); ankles and wrists are
# points (callables of R for the standing heights) or ('sh', offset) from the posed shoulder or ('abs', point; a
# negative y is below the neck); poles are directions. `raise` overrides keys for the raised pose; `holds` the hand
# that holds a branch and the way it leaves the hand (raised: `holds_up`); `phone`, the hand with a phone.
SEAT_HIP = 0.455 + 0.098
UP_R = ("sh", (-0.06, 0.43, 0.14))
POSES = {
    "rest": dict(
        pelvis=lambda R: (0.035, R["hipY"] - 0.014, 0.0), lean=(-0.03, 0.0), pitch=-0.12,
        ankle=dict(L=lambda R: (0.085, R["ankleY"], 0.0), R=lambda R: (-0.16, R["ankleY"] + 0.012, 0.11)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.3, 0, 1)),
        wrist=dict(L=("sh", (0.07, -0.47, 0.03)), R=("sh", (-0.1, -0.41, 0.13))),
        elbow_pole=dict(L=(0.6, 0, -1), R=(-1, 0, -0.6)), curl=dict(L=10, R=55), holds=dict(hand="R", dir=(-0.05, 0.6, 0.8)),
        **{"raise": dict(wrist=dict(L=("sh", (0.07, -0.47, 0.03)), R=UP_R), elbow_pole=dict(L=(0.6, 0, -1), R=(-1, 0.2, -0.3)), pitch=0.12)},
        holds_up=(0.0, 1.0, -0.12),
    ),
    "olive": dict(
        pelvis=lambda R: (0.0, R["hipY"] - 0.006, 0.0), lean=(0.0, 0.015), pitch=-0.3,
        ankle=dict(L=lambda R: (0.1, R["ankleY"], 0.0), R=lambda R: (-0.1, R["ankleY"], 0.01)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.1, 0, 1)),
        wrist=dict(L=("sh", (0.08, -0.46, 0.05)), R=("abs", (-0.13, -0.24, 0.31))),
        elbow_pole=dict(L=(0.6, 0, -1), R=(-1, -0.7, -0.4)), curl=dict(L=12, R=60),
        holds=dict(hand="R", dir=(0.0, 1.0, 0.3)),
        **{"raise": dict(wrist=dict(L=("sh", (0.07, -0.45, 0.06)), R=UP_R), elbow_pole=dict(L=(0.6, 0, -1), R=(-1, 0.2, -0.3)), pitch=0.15, curl=dict(L=12, R=60))},
        holds_up=(0.0, 1.0, -0.12),
    ),
    "palm": dict(
        pelvis=lambda R: (0.0, R["hipY"] - 0.006, 0.0), lean=(0.0, 0.0), pitch=0.04,
        ankle=dict(L=lambda R: (0.11, R["ankleY"], 0.02), R=lambda R: (-0.11, R["ankleY"], -0.03)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.1, 0, 1)),
        wrist=dict(L=("sh", (-0.02, -0.36, 0.2)), R=("sh", (-0.07, 0.1, 0.3))),
        elbow_pole=dict(L=(0.7, -0.5, -0.5), R=(-0.6, -1.0, -0.1)), curl=dict(L=12, R=70),
        holds=dict(hand="R", dir=(-0.1, 1.0, 0.14)),
        **{"raise": dict(wrist=dict(L=("sh", (0.05, -0.42, 0.1)), R=UP_R), elbow_pole=dict(L=(0.6, 0, -1), R=(-1, 0.2, -0.3)), pitch=0.15)},
        holds_up=(-0.05, 1.0, -0.05),
    ),
    "phone": dict(
        pelvis=lambda R: (-0.02, R["hipY"] - 0.008, 0.0), lean=(0.01, -0.01), pitch=0.12,
        ankle=dict(L=lambda R: (0.12, R["ankleY"], 0.04), R=lambda R: (-0.1, R["ankleY"], -0.02)),
        knee_pole=dict(L=(0.1, 0, 1), R=(-0.1, 0, 1)),
        wrist=dict(L=("sh", (0.06, -0.44, 0.1)), R=("sh", (0.06, 0.2, 0.36))),
        elbow_pole=dict(L=(0.6, 0, -1), R=(-1, -0.6, -0.2)), curl=dict(L=55, R=45),
        holds=dict(hand="L", dir=(0.05, 0.45, 0.9)), phone="R",
        **{"raise": dict(wrist=dict(L=("sh", (0.06, -0.44, 0.1)), R=("sh", (0.02, 0.4, 0.26))), pitch=0.3)},
        holds_up=(0.05, 0.45, 0.9),
    ),
    "seated": dict(
        pelvis=lambda R: (0.0, SEAT_HIP, -0.05), lean=(0.0, -0.035), pitch=-0.05, seated=True,
        ankle=dict(L=lambda R: (0.13, R["ankleY"], 0.43), R=lambda R: (-0.12, R["ankleY"], 0.4)),
        knee_pole=dict(L=(0.1, 0.6, 1), R=(-0.1, 0.6, 1)),
        wrist=dict(L=("abs", (0.1, 0.63, 0.2)), R=("abs", (-0.13, 0.75, 0.27))),
        elbow_pole=dict(L=(1, -0.2, -0.6), R=(-1, -0.2, -0.6)), curl=dict(L=15, R=60),
        holds=dict(hand="R", dir=(-0.12, 1.0, -0.22)),
        **{"raise": dict(wrist=dict(L=("abs", (0.1, 0.63, 0.2)), R=UP_R), elbow_pole=dict(L=(1, -0.2, -0.6), R=(-1, 0.2, -0.3)), pitch=0.15, lean=(0.0, 0.02))},
        holds_up=(0.0, 1.0, -0.12),
    ),
    "fold": dict(
        pelvis=lambda R: (0.0, SEAT_HIP, -0.03), lean=(0.0, 0.2), pitch=-0.65, seated=True,
        ankle=dict(L=lambda R: (0.17, R["ankleY"], 0.42), R=lambda R: (-0.13, R["ankleY"], 0.47)),
        knee_pole=dict(L=(0.2, 0.6, 1), R=(-0.1, 0.6, 1)),
        wrist=dict(L=("abs", (0.07, 0.69, 0.37)), R=("abs", (-0.1, 0.72, 0.35))),
        elbow_pole=dict(L=(1, -0.3, -0.3), R=(-1, -0.3, -0.3)), curl=dict(L=55, R=55),
        holds=dict(hand="R", dir=(0.55, -0.3, 0.78)),
        **{"raise": dict()},
        holds_up=(0.0, 1.0, -0.12),
    ),
}
# THE RIDER: the bike's numbers (life-models.ts BIKE_RIG) and the pose's
RIDE_FRAMES = 12
BB, CRANK = (0.0, 0.28), 0.17
# the ankle from the pedal's spindle (under the ball of the foot): back and up, the foot near level
ANKLE_OFF = (-0.115, 0.075)
# stopped: the cranks at frame 5 (150 degrees on: the right pedal forward and up, ready to push off), the bike leaned
# 0.22 rad (13 degrees) to his left, his hips 2.5 cm to the saddle's left and 1.5 cm down, his left ankle 0.38 m out
# from the bike's line and 0.088 m over the road (the ball of the foot down), a little ahead of the bottom bracket
STOP_FRAME, STOP_LEAN = 5, 0.22
STOP_ANKLE = (0.38, 0.088, 0.03)
STOP_PELVIS = (0.025, -0.015, 0.0)
STOP_FOOT = (0.12, -0.35, 1.0)


def leaned(u, h, z):
    """a point (u out to his left of the bike's line, h over the road, z along) in the bike's frame leaned STOP_LEAN"""
    c, s = math.cos(STOP_LEAN), math.sin(STOP_LEAN)
    return (u * c - h * s, u * s + h * c, z)


def pedal(side, c):
    """the pedal (z, y) of a side (+1 left, -1 right) at crank angle c, as life.ts turns them"""
    a = -c + (math.pi if side < 0 else 0.0)
    return BB[0] + math.cos(a) * CRANK, BB[1] + math.sin(a) * CRANK


def ride_ankle(side, c):
    z, y = pedal(side, c)
    return lambda R: (0.105 * side, y + ANKLE_OFF[1], z + ANKLE_OFF[0])


def ride_pose(c):
    return dict(
        # the hips over the saddle, high enough that the leg is a little bent at the bottom of the stroke
        pelvis=lambda R: (0.0, BB[1] - CRANK + ANKLE_OFF[1] + 0.93 * (R["hipY"] - R["ankleY"]), -0.13),
        lean=(0.0, 0.42), pitch=0.02, neck=(0.0, 1.0, 0.42), ride=True, holds=None, frames=[f"crank{k}" for k in range(RIDE_FRAMES)] + ["stop"],
        ankle=dict(L=ride_ankle(1, c), R=ride_ankle(-1, c)),
        knee_pole=dict(L=(0.12, 0.25, 1), R=(-0.12, 0.25, 1)), foot=(0.04, -0.2, 1.0),
        wrist=dict(L=("abs", (0.2, 0.985, 0.4)), R=("abs", (-0.2, 0.985, 0.4))),
        elbow_pole=dict(L=(1, -0.7, -0.3), R=(-1, -0.7, -0.3)), curl=dict(L=62, R=62),
    )


# who is built in which pose (folding a palm is rare: two bodies)
ONLY_BODIES = {"fold": ("m60", "w55")}
RIDE = bool(os.environ.get("RIDE_OUT"))
if RIDE:
    POSES = {"ride": ride_pose(0.0)}
    ONLY_BODIES = {"ride": ("m40",)}


def variant(P, kind):
    """the pose for a motion: raised, the head turned, or the weight shifted"""
    V = dict(P)
    if kind.startswith("crank"):
        c = 2 * math.pi * int(kind[5:]) / RIDE_FRAMES
        V["ankle"] = dict(L=ride_ankle(1, c), R=ride_ankle(-1, c))
    elif kind == "stop":
        c = 2 * math.pi * STOP_FRAME / RIDE_FRAMES
        V["ankle"] = dict(L=lambda R: leaned(*STOP_ANKLE), R=ride_ankle(-1, c))
        V["feet"] = dict(L=leaned(*STOP_FOOT))
        V["knee_pole"] = dict(L=(0.35, 0.1, 1), R=P["knee_pole"]["R"])
        # slid a little to the saddle's left edge and down onto it, so the leg reaches the road with the knee unlocked
        pel = P["pelvis"]
        V["pelvis"] = lambda R, pel=pel: tuple(a + b for a, b in zip(pel(R), STOP_PELVIS))
    elif kind == "raise":
        V.update(P["raise"])
    elif kind == "turn":
        V["yaw"] = 0.5
    elif kind == "shift":
        if P.get("seated"):
            V["lean"] = (P["lean"][0] + 0.06, P["lean"][1])
        else:
            pel = P["pelvis"]
            V["pelvis"] = lambda R, pel=pel: tuple(a + b for a, b in zip(pel(R), (-0.05, -0.006, 0.0)))
            V["lean"] = (P["lean"][0] + 0.03, P["lean"][1])
    return V


def update():
    bpy.context.view_layer.update()


def wh(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].head


def wt(rig, name):
    return rig.matrix_world @ rig.pose.bones[name].tail


def aim(rig, name, target):
    """turn a posed bone (world) so it points at `target`, the least turn from where it points now (Abisko's)"""
    pb = rig.pose.bones[name]
    mw = rig.matrix_world
    head, tail = mw @ pb.head, mw @ pb.tail
    q = (tail - head).normalized().rotation_difference((target - head).normalized())
    R = mw.to_3x3().normalized()
    rot = R.inverted() @ q.to_matrix() @ R @ pb.matrix.to_3x3()
    M = rot.to_4x4()
    M.translation = pb.matrix.translation
    pb.matrix = M
    update()


def turn(rig, name, axis, angle):
    """turn a posed bone (world) about an axis through its head"""
    pb = rig.pose.bones[name]
    mw = rig.matrix_world
    pivot = mw @ pb.head
    Rw = Matrix.Translation(pivot) @ Matrix.Rotation(angle, 4, axis.normalized()) @ Matrix.Translation(-pivot)
    pb.matrix = mw.inverted() @ Rw @ mw @ pb.matrix
    update()


def reset(rig, loc):
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    rig.location = loc
    update()


def bone_mats(rig):
    return {pb.name: rig.matrix_world @ pb.matrix for pb in rig.pose.bones}


def two_bone(a, t, l1, l2, pole):
    d = t - a
    dist = max(1e-3, min(d.length, (l1 + l2) * 0.999))
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    p = pole - dn * pole.dot(dn)
    p.normalize()
    return a + dn * (l1 * cos_a) + p * (l1 * math.sqrt(max(0.0, 1 - cos_a * cos_a))), a + dn * dist


def pose(rig, P, stoop):
    update()
    hips = (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2
    R = dict(hipY=hips.z, ankleY=wh(rig, "foot.L").z)
    torso_len = (wh(rig, "neck01") - hips).length
    neck_len = (wh(rig, "head") - wh(rig, "neck01")).length
    pel = B(*P["pelvis"](R))
    rig.location += pel - hips
    update()
    lx, lz = P["lean"]
    lz += stoop
    tdir = B(lx, torso_len, lz).normalized()
    for b in ["spine05", "spine04", "spine03", "spine02", "spine01"]:
        aim(rig, b, wh(rig, b) + tdir)
    head_t = wh(rig, "neck01") + (B(*P["neck"]) if P.get("neck") else B(0, 1.0, 0.18 * stoop / 0.035 if stoop else 0.04)).normalized() * neck_len
    for b in ["neck01", "neck02", "neck03"]:
        aim(rig, b, head_t)
    p = P["pitch"]
    aim(rig, "head", wh(rig, "head") + B(0, math.cos(p), -math.sin(p)))
    if P.get("yaw"):
        turn(rig, "head", B(0, 1, 0), P["yaw"])
    rest = rig.data.bones
    seg = lambda a, b: (rest[b].head_local - rest[a].head_local).length * rig.scale[0]
    for side in ("L", "R"):
        hip = wh(rig, f"upperleg01.{side}")
        l1, l2 = seg(f"upperleg01.{side}", f"lowerleg01.{side}"), seg(f"lowerleg01.{side}", f"foot.{side}")
        knee, ankle = two_bone(hip, B(*P["ankle"][side](R)), l1, l2, B(*P["knee_pole"][side]))
        for b in ("upperleg01", "upperleg02"):
            aim(rig, f"{b}.{side}", knee)
        for b in ("lowerleg01", "lowerleg02"):
            aim(rig, f"{b}.{side}", ankle)
        out = 0.12 if side == "L" else -0.12
        fd = P.get("foot", (0.12, -0.45, 1.0))
        own = (P.get("feet") or {}).get(side)
        if own:
            aim(rig, f"foot.{side}", wh(rig, f"foot.{side}") + B(*own))
        else:
            aim(rig, f"foot.{side}", wh(rig, f"foot.{side}") + B(fd[0] if side == "L" else -fd[0], fd[1], fd[2]) if P.get("foot") else wh(rig, f"foot.{side}") + B(out, -0.45, 1.0))
        sh = wh(rig, f"upperarm01.{side}")
        kind, off = P["wrist"][side]
        if kind == "sh":
            wrist_t = sh + B(*off)
        else:
            wrist_t = B(off[0], off[1] if off[1] > 0 else wh(rig, "neck01").z + off[1], off[2])
        l1, l2 = seg(f"upperarm01.{side}", f"lowerarm01.{side}"), seg(f"lowerarm01.{side}", f"wrist.{side}")
        elbow, wrist = two_bone(sh, wrist_t, l1, l2, B(*P["elbow_pole"][side]))
        for b in ("upperarm01", "upperarm02"):
            aim(rig, f"{b}.{side}", elbow)
        for b in ("lowerarm01", "lowerarm02"):
            aim(rig, f"{b}.{side}", wrist)
        aim(rig, f"wrist.{side}", wrist + (wrist - elbow).normalized())
        for pb in rig.pose.bones:
            if pb.name.endswith(side) and pb.name.startswith("finger") and not pb.name.startswith("finger1"):
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (math.radians(P["curl"][side]), 0, 0)
    update()


def region_of_bone(bone):
    if RIDE:
        # the rider: a short-sleeved jersey, shorts over the hips and thighs, the calves and forearms bare
        for prefixes, r in ((("foot", "toe"), "shoes"), (("lowerleg",), "skin"), (("upperleg", "pelvis"), "legs"),
                            (("root", "spine", "breast", "clavicle", "shoulder", "upperarm"), "top"),
                            (("lowerarm", "wrist", "finger", "metacarpal"), "skin"), (("neck",), "neck")):
            if bone.startswith(prefixes):
                return r
        return "head"
    for prefixes, r in (
        (("foot", "toe"), "shoes"),
        (("upperleg01",), "hem"),
        (("lowerleg", "upperleg"), "legs"),
        (("pelvis", "root", "spine", "breast", "clavicle", "shoulder", "upperarm", "lowerarm"), "top"),
        (("wrist", "finger", "metacarpal"), "skin"),
        (("neck",), "neck"),
    ):
        if bone.startswith(prefixes):
            return r
    return "head"


def posed_mesh(body, rig):
    """the body as posed, helpers masked off, with each vertex's region by the bone that moves it most"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), depsgraph=dg)
    names = {g.index: g.name for g in body.vertex_groups}
    mods = [(m, m.show_viewport) for m in body.modifiers if m.type == "MASK"]
    for m, _ in mods:
        m.show_viewport = False
    update()
    dg = bpy.context.evaluated_depsgraph_get()
    full = body.evaluated_get(dg).to_mesh()
    kd = KDTree(len(full.vertices))
    for v in full.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    bones = set(b.name for b in rig.data.bones)
    reg_full, wts_full = [], []
    for v in body.data.vertices:
        best, w = None, 0.0
        ws = []
        for g in v.groups:
            n = names.get(g.group, "")
            if n in bones and g.weight > 0:
                ws.append((n, g.weight))
                if g.weight > w:
                    best, w = n, g.weight
        tot = sum(x for _, x in ws) or 1.0
        wts_full.append([(n, x / tot) for n, x in ws] or [("head", 1.0)])
        reg_full.append(region_of_bone(best) if best else "head")
    body.evaluated_get(dg).to_mesh_clear()
    for m, sv in mods:
        m.show_viewport = sv
    update()
    near = [kd.find(v.co)[1] for v in me.vertices]
    reg = [reg_full[i] for i in near]
    wts = [wts_full[i] for i in near]
    me.transform(body.matrix_world)
    return me, reg, wts


def link(name, me):
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def ellipsoid(name, centre, axes, radii, region):
    """a soft mass (long hair, a bob) as a UV sphere scaled along the head's axes"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    M = Matrix.Identity(4)
    for k in range(3):
        for j in range(3):
            M[j][k] = axes[k][j] * radii[k]
    M.translation = centre
    bm.transform(M)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me), region


def build(bname, pname):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    body_d, P = BODIES[bname], POSES[pname]
    macro = TargetService.get_default_macro_info_dict()
    macro.update(body_d["macro"])
    macro["race"] = {"asian": 0.2, "caucasian": 0.7, "african": 0.1}
    body = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(body, "default")
    loc0 = rig.location.copy()
    stoop = body_d["stoop"]
    # the motions' bones first (the rig is posed again for each), then the pose itself, last, for the mesh
    mats = {}
    kinds = P.get("frames") or MORPHS
    for kind in kinds:
        reset(rig, loc0)
        pose(rig, variant(P, kind), stoop)
        mats[kind] = bone_mats(rig)
        if kind == "raise" and P.get("holds"):
            hand_up = hand_point(rig, P["holds"]["hand"] if P["holds"]["hand"] != "both" else "R")
    reset(rig, loc0)
    pose(rig, P, stoop)
    base = bone_mats(rig)
    D = {k: {b: m @ base[b].inverted() for b, m in mats[k].items()} for k in kinds}
    # the head's frame: up along the head bone, forward toward the eyes
    hb, ht = wh(rig, "head"), wt(rig, "head")
    up = (ht - hb).normalized()
    eyes = (wh(rig, "eye.L") + wh(rig, "eye.R")) / 2
    fwd = eyes - hb
    fwd = (fwd - up * fwd.dot(up)).normalized()
    side = up.cross(fwd)
    neck = wh(rig, "neck01")
    tup = (neck - (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2).normalized()
    tfwd = B(0, 0, 1)
    tfwd = (tfwd - tup * tfwd.dot(tup)).normalized()
    tside = tup.cross(tfwd)
    anchors = {}
    hand_base = None
    if P["holds"]:
        h = P["holds"]["hand"]
        hand_base = (hand_point(rig, "L") + hand_point(rig, "R")) / 2 if h == "both" else hand_point(rig, h)
        anchors["dir"] = [round(c, 4) for c in T(B(*P["holds"]["dir"]).normalized())]
        anchors["dirUp"] = [round(c, 4) for c in T(B(*P["holds_up"]).normalized())]
    rig_pts = dict(shoulder=max(wh(rig, "upperarm01.L").z, wh(rig, "upperarm01.R").z), hip=(wh(rig, "upperleg01.L").z + wh(rig, "upperleg01.R").z) / 2,
                   seated=P.get("seated", False))
    me, reg, wts = posed_mesh(body, rig)
    kd_body = KDTree(len(me.vertices))
    for v in me.vertices:
        kd_body.insert(v.co, v.index)
    kd_body.balance()

    def skin(pt):
        """where a point (Blender world) goes under each motion: the bone weights of the body's nearest vertex"""
        w = wts[kd_body.find(pt)[1]]
        out = []
        for k in kinds:
            q = Vector((0.0, 0.0, 0.0))
            for bn, x in w:
                q += (D[k][bn] @ pt) * x
            out.append(q - pt)
        return out

    # ---- dress ----
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    region = []
    for v in bm.verts:
        r = reg[v.index]
        if r in ("head", "neck"):
            d = v.co - eyes
            u, f, s = d.dot(up), d.dot(fwd), d.dot(side)
            if r == "neck":
                dn = v.co - neck
                r = "shirt" if dn.dot(tup) < 0.05 and dn.dot(tfwd) > 0.0 else "skin"
            elif f > -0.035 and abs(u) < 0.021 and abs(s) < 0.068:
                r = "eyes"
            elif u > 0.05 or (f < -0.07 and u > -0.075) or (abs(s) > 0.062 and u > 0.012 and f < -0.025):
                r = "hair"
            else:
                r = "skin"
        elif r == "top":
            dn = v.co - neck
            u, f, s = dn.dot(tup), dn.dot(tfwd), dn.dot(tside)
            if f > 0.03 and -0.17 < u < 0.04 and abs(s) < 0.008 + 0.22 * (u + 0.17):
                r = "shirt"
        region.append(r)
    cloth = [v for v in bm.verts if region[v.index] in ("top", "shirt", "hem", "legs")]
    for _ in range(6):
        bmesh.ops.smooth_vert(bm, verts=cloth, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * THICK[region[v.index]]
    face_reg = []
    for fc in bm.faces:
        rs = [region[v.index] for v in fc.verts]
        face_reg.append(max(set(rs), key=rs.count))
    bm.to_mesh(me)
    bm.free()
    body_o = link(bname + "_dressed", me)
    for o in list(bpy.data.objects):
        if o is not body_o and o.type == "MESH":
            bpy.data.objects.remove(o)
    parts = [(body_o, face_reg)]
    hair = body_d["hair"]
    if hair:
        (cf, cu), radii = HAIR[hair]
        o, r = ellipsoid("hair", eyes + fwd * cf + up * cu, (side, up, fwd), radii, "hair")
        parts.append((o, [r] * len(o.data.polygons)))
    if P.get("phone"):
        # a phone in the hand, its screen to the face: 75 x 155 x 9 mm
        hp = hand_point(rig, P["phone"])
        to_face = (eyes - hp).normalized()
        ax = to_face.cross(Vector((0, 0, 1))).normalized()
        ay = ax.cross(to_face).normalized()
        o, r = slab("phone", hp + to_face * 0.01, (ax, ay, to_face), (0.0375, 0.0775, 0.0045), "phone")
        parts.append((o, [r] * len(o.data.polygons)))
    srcs = []
    for o, freg in parts:
        verts = [v.co.copy() for v in o.data.vertices]
        polys = [tuple(p.vertices) for p in o.data.polygons]
        srcs.append((BVHTree.FromPolygons(verts, polys), freg))

    # ---- fuse ----
    bpy.ops.object.select_all(action="DESELECT")
    for o, _ in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_o
    bpy.ops.object.join()
    fig = bpy.context.view_layer.objects.active
    rm = fig.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = VOXEL
    bpy.ops.object.modifier_apply(modifier="remesh")
    sm = fig.modifiers.new("smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 3
    bpy.ops.object.modifier_apply(modifier="smooth")
    fine = BVHTree.FromObject(fig, bpy.context.evaluated_depsgraph_get())
    rig_pts.update(eyes=eyes.copy(), up=up.copy(), fwd=fwd.copy())

    hit = fine.ray_cast(eyes - fwd * 0.03 + up * 0.5, -up, 1.0)
    crown = hit[0] if hit[0] is not None else eyes + up * 0.12
    # the back between the shoulder blades and the left hip, where the figure's surface is
    sh_mid = (wh(rig, "upperarm01.L") + wh(rig, "upperarm01.R")) / 2
    back_c = sh_mid - tup * 0.17
    hit = fine.ray_cast(back_c - tfwd * 0.6, tfwd, 0.8)
    back = hit[0] if hit[0] is not None else back_c - tfwd * 0.14
    hip_c = (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2 + tup * 0.06
    # a bag hangs at the left hip, a little behind it (clear of an arm hanging at the side)
    hip = hip_c + tside * 0.215 - tfwd * 0.07
    pts = dict(crown=crown, back=back, hip=hip)
    if hand_base is not None:
        pts["hand"] = hand_base
    for k, pt in pts.items():
        anchors[k] = [round(c, 4) for c in T(pt)]
        anchors[k + "Moves"] = [round(c, 4) for d in skin(pt) for c in T(d)]
    if hand_base is not None:
        # the raised hand is the variant's own hand, not the skinned point (the IK put it there)
        anchors["handMoves"][0:3] = [round(c, 4) for c in T(hand_up - hand_base)]
    anchors["up"] = [round(c, 4) for c in T(up)]
    anchors["fwd"] = [round(c, 4) for c in T(fwd)]
    anchors["tup"] = [round(c, 4) for c in T(tup)]
    anchors["tfwd"] = [round(c, 4) for c in T(tfwd)]

    seated = P.get("seated", False)
    occluders = [fine]
    if seated:
        # the chair, for the occlusion only (people.ts draws it): seat and back
        cb = bmesh.new()
        for (x0, y0, z0, x1, y1, z1) in ((-0.22, 0.42, -0.2, 0.22, 0.455, 0.22), (-0.21, 0.46, -0.245, 0.21, 0.86, -0.215)):
            r = bmesh.ops.create_cube(cb, size=1.0)
            bmesh.ops.transform(cb, matrix=Matrix.Diagonal((x1 - x0, z1 - z0, y1 - y0, 1.0)), verts=r["verts"])
            bmesh.ops.translate(cb, vec=B((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=r["verts"])
        occluders.append(BVHTree.FromBMesh(cb))
        cb.free()

    levels = {}
    for lv, target in TARGETS.items():
        if lv == "far" and (P.get("ride") or bname != ONLY_BODIES.get(pname, (FAR_BODY,))[0]):
            continue
        if lv == "far":
            levels[lv] = bake_far(fig, rig_pts, srcs)
        else:
            cp = fig.copy()
            cp.data = fig.data.copy()
            bpy.context.collection.objects.link(cp)
            bpy.context.view_layer.objects.active = cp
            dm = cp.modifiers.new("dec", "DECIMATE")
            dm.ratio = min(1.0, target / max(1, sum(len(p.vertices) - 2 for p in cp.data.polygons)))
            bpy.ops.object.modifier_apply(modifier="dec")
            levels[lv] = bake(cp, srcs, occluders, part_of=rider_hems(cp, rig, tup, srcs) if P.get("ride") else None)
            bpy.data.objects.remove(cp)
        # the motions, per vertex
        pos = levels[lv][0]
        mv = []
        for i in range(0, len(pos), 3):
            for d in skin(B(pos[i], pos[i + 1], pos[i + 2])):
                mv.extend(T(d))
        levels[lv] = levels[lv] + (mv,)
    top = max(v.co.z for v in fig.data.vertices)
    print(f"FIGURE {bname}/{pname}: {', '.join(f'{k} {len(v[4]) // 3} tris' for k, v in levels.items())}, top {top:.3f}", flush=True)
    return levels, anchors, top


def rider_hems(obj, rig, tup, srcs):
    """THE RIDER's hems: the jersey's over the waist, square to the back; each short sleeve's and each leg of the shorts'
    square to the bone; the collar square to the neck. Each garment taken whole from the nearest of the dressed parts would end on the triangles'
    edges in a zigzag of 3 to 5 cm; here the level's mesh is cut along each hem's plane (near it only) and the pieces
    take the garment of their side. Returns bake()'s part_of."""
    hips = (wh(rig, "upperleg01.L") + wh(rig, "upperleg01.R")) / 2
    planes = [dict(co=hips + tup * 0.11, no=tup.copy(), reach=0.32, pair=("top", "legs"), kinds=("top", "legs", "shirt"), side=0)]
    for sd, sx in (("L", 1), ("R", -1)):
        hip, knee = wh(rig, f"upperleg01.{sd}"), wh(rig, f"lowerleg01.{sd}")
        d = (knee - hip).normalized()
        planes.append(dict(co=knee - d * 0.1, no=-d, reach=0.13, pair=("legs", "skin"), kinds=("legs", "skin"), side=sx,
                           limb=((knee - d * 0.12, knee, wh(rig, f"foot.{sd}")), 0.13)))
        sh, el = wh(rig, f"upperarm01.{sd}"), wh(rig, f"lowerarm01.{sd}")
        d = (el - sh).normalized()
        planes.append(dict(co=sh + (el - sh) * 0.55, no=-d, reach=0.1, pair=("top", "skin"), kinds=("top", "skin"), side=sx,
                           limb=((sh + (el - sh) * 0.15, el, wh(rig, f"wrist.{sd}")), 0.11)))
    # the collar: square to the neck at its base, round the neck only (the jersey zipped to it)
    nb, hd = wh(rig, "neck01"), wh(rig, "head")
    d = (hd - nb).normalized()
    planes.append(dict(co=nb + d * 0.03, no=d, reach=0.1, pair=("skin", "top"), kinds=("top", "shirt", "skin"), side=0,
                       limb=((nb - d * 0.04, hd), 0.13)))
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for pl in planes:
        near = [f for f in bm.faces if (f.calc_center_median() - pl["co"]).length < pl["reach"] + 0.05]
        geom = list({v for f in near for v in f.verts}) + list({e for f in near for e in f.edges}) + near
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=pl["co"], plane_no=pl["no"], dist=1e-5)
    bm.to_mesh(obj.data)
    bm.free()

    def on_limb(c, limb):
        """within r of the limb's bones (a polyline through its joints, so a bent knee or elbow is inside it; the hem's
        side decided by the plane)"""
        pts, r = limb
        for a, b in zip(pts, pts[1:]):
            ab = b - a
            t = max(0.0, min(1.0, (c - a).dot(ab) / max(ab.dot(ab), 1e-9)))
            if (c - (a + ab * t)).length < r:
                return True
        return False

    def part_of(c):
        best, r = 1e9, "top"
        for tree, freg in srcs:
            hit = tree.find_nearest(c, 0.12)
            if hit[0] is not None and hit[3] < best:
                best, r = hit[3], freg[hit[2]]
        for pl in planes:
            # (Blender's x is the island's: the left side +x)
            near = on_limb(c, pl["limb"]) if pl.get("limb") else (c - pl["co"]).length < pl["reach"]
            if r in pl["kinds"] and near and (pl["side"] == 0 or c.x * pl["side"] > 0):
                r = pl["pair"][0] if (c - pl["co"]).dot(pl["no"]) > 0 else pl["pair"][1]
        return r
    return part_of


def hand_point(rig, sd):
    w, e = wh(rig, f"wrist.{sd}"), wh(rig, f"lowerarm02.{sd}")
    return w + (w - e).normalized() * 0.075


def slab(name, centre, axes, half, region):
    """a thin box (the phone) along three axes"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    M = Matrix.Identity(4)
    for k in range(3):
        for j in range(3):
            M[j][k] = axes[k][j] * half[k]
    M.translation = centre
    bm.transform(M)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me), region


def bake_far(fig, R, srcs):
    """the far level: five rings of five round the body's slices and a head of two cones, about 60 triangles"""
    co = [v.co for v in fig.data.vertices]
    sh, hip = R["shoulder"], R["hip"]
    if R["seated"]:
        hs = [0.02, 0.47, hip + 0.16, sh - 0.17, sh + 0.02]
    else:
        hs = [0.02, 0.46, hip + 0.02, sh - 0.18, sh + 0.02]
    bm = bmesh.new()
    rings = []
    for h in hs:
        pts = [c for c in co if abs(c.z - h) < 0.035]
        xs, ys = sorted(c.x for c in pts), sorted(c.y for c in pts)
        q = lambda a, f: a[min(len(a) - 1, max(0, int(f * (len(a) - 1))))]
        cx, cy = (q(xs, 0.02) + q(xs, 0.98)) / 2, (q(ys, 0.02) + q(ys, 0.98)) / 2
        rx, ry = (q(xs, 0.98) - q(xs, 0.02)) / 2 * 1.08, (q(ys, 0.98) - q(ys, 0.02)) / 2 * 1.08
        rings.append([bm.verts.new((cx + rx * math.cos(a), cy + ry * math.sin(a), h)) for a in (k * math.tau / 5 + math.pi / 2 for k in range(5))])
    for A, Bv in zip(rings, rings[1:]):
        for k in range(5):
            bm.faces.new((A[k], A[(k + 1) % 5], Bv[(k + 1) % 5], Bv[k]))
    bm.faces.new(list(reversed(rings[0])))
    eyes, up, fwd = R["eyes"], R["up"], R["fwd"]
    side = up.cross(fwd)
    c = eyes - fwd * 0.03 + up * 0.0
    chin, crown = c - up * 0.13, c + up * 0.115
    ring = [bm.verts.new(c + (side * math.cos(a) * 0.088 + fwd * math.sin(a) * 0.1)) for a in (k * math.tau / 5 + math.pi / 2 for k in range(5))]
    lo, hi = bm.verts.new(chin), bm.verts.new(crown)
    for k in range(5):
        bm.faces.new((ring[(k + 1) % 5], ring[k], lo))
        bm.faces.new((ring[k], ring[(k + 1) % 5], hi))
    top = rings[-1]
    cap = bm.verts.new(chin - up * 0.02)
    for k in range(5):
        bm.faces.new((top[k], top[(k + 1) % 5], cap))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("far")
    bm.to_mesh(me)
    bm.free()
    o = link("far", me)
    lap = 0.53 if R["seated"] else hip - 0.09

    def part_of(c):
        if (c - eyes).length < 0.2:
            return "hair" if (c - eyes).dot(up) > 0.03 else "skin"
        if c.z < 0.1:
            return "shoes"
        if c.z < lap:
            return "legs"
        if c.z < hip + 0.13 and not R["seated"]:
            return "hem"
        return "top"
    out = bake(o, srcs, [], part_of)
    bpy.data.objects.remove(o)
    return out


# 32 directions over a hemisphere about +z, cosine weighted (a Fibonacci spiral)
RAYS = []
for k in range(32):
    r = math.sqrt((k + 0.5) / 32)
    a = k * math.pi * (3 - math.sqrt(5))
    RAYS.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))


def bake(obj, srcs, occluders, part_of=None):
    """triangles, each with its garment; vertices split where the garment changes; normals smooth; occlusion"""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.normal_update()
    bm.verts.ensure_lookup_table()
    key, pos, nor, part, ao, idx = {}, [], [], [], [], []
    for fc in bm.faces:
        c = fc.calc_center_median()
        best, r = 1e9, "top"
        for tree, freg in (srcs if part_of is None else ()):
            hit = tree.find_nearest(c, 0.12)
            if hit[0] is not None and hit[3] < best:
                best, r = hit[3], freg[hit[2]]
        if part_of is not None:
            r = part_of(c)
        if r == "neck":
            r = "skin"
        p = PARTS[r]
        for v in fc.verts:
            k = (v.index, p)
            if k not in key:
                key[k] = len(part)
                pos.extend(T(v.co))
                n = v.normal
                nor.extend(T(n))
                part.append(p)
                # occlusion: the share of rays that leave (the ground is not counted: the island's sky light has
                # its own ground colour)
                basis = n.to_track_quat("Z", "Y").to_matrix()
                o = v.co + n * 0.02
                free = 0 if occluders else len(RAYS)
                for d in (RAYS if occluders else ()):
                    dd = basis @ d
                    if all(t.ray_cast(o, dd, 0.7)[0] is None for t in occluders):
                        free += 1
                ao.append(free / len(RAYS))
            idx.append(key[k])
    bm.free()
    return pos, nor, part, ao, idx


def main():
    t0 = time.time()
    figures, blobs = [], []
    offset = 0

    def put(arr, fmt):
        nonlocal offset
        b = struct.pack(f"<{len(arr)}{fmt}", *arr)
        if len(b) % 4:
            b += b"\0" * (4 - len(b) % 4)
        at = offset
        blobs.append(b)
        offset += len(b)
        return at

    q16 = lambda a: [max(-32767, min(32767, round(x * QPOS))) for x in a]
    q8 = lambda a: [max(-127, min(127, round(x * 127))) for x in a]

    def record(pos, nor, part, ao, idx, mv):
        return dict(vertices=len(part), triangles=len(idx) // 3, position=put(q16(pos), "h"), normal=put(q8(nor), "b"),
                    part=put([int(p) for p in part], "B"), ao=put([max(0, min(255, round(a * 255))) for a in ao], "B"),
                    morph=put(q16(mv), "h"), index=put(idx, "H"))

    far = {}
    only = [tuple(x.split(":")) for x in os.environ.get("PEOPLE_ONLY", "").split(",") if x]
    for pname in POSES:
        for bname in ONLY_BODIES.get(pname, BODIES):
            if only and (bname, pname) not in only:
                continue
            levels, anchors, top = build(bname, pname)
            entry = dict(name=f"{bname}-{pname}", body=bname, pose=pname, top=round(top, 4), anchors=anchors, levels={})
            for lv, data in levels.items():
                rec = record(*data)
                if lv == "far":
                    far[pname] = rec
                else:
                    entry["levels"][lv] = rec
            figures.append(entry)
    header = dict(
        version=2,
        source="pipeline/holy_cities_people.py: MakeHuman (CC0) through MPFB 2; clothes and hair made in the script",
        parts=PARTS,
        morphs=list(MORPHS),
        qpos=QPOS,
        bodies=list(BODIES),
        poses=list(POSES),
        figures=figures,
        far=far,
    )
    if RIDE:
        header.update(morphs=[f"crank{k}" for k in range(RIDE_FRAMES)] + ["stop"], frames=RIDE_FRAMES + 1, bb=list(BB), crank=CRANK,
                      stop=dict(frame=RIDE_FRAMES, crank=round(2 * math.pi * STOP_FRAME / RIDE_FRAMES, 6), lean=STOP_LEAN),
                      source=header["source"] + "; Mallorca's cyclist (THE RIDER)")
        header.pop("far")
    hb = json.dumps(header, separators=(",", ":")).encode()
    hb += b" " * ((4 - len(hb) % 4) % 4)
    with open(os.environ.get("RIDE_OUT") or OUT, "wb") as fh:
        fh.write(b"HCR1" if RIDE else b"HCP2")
        fh.write(struct.pack("<I", len(hb)))
        fh.write(hb)
        for b in blobs:
            fh.write(b)
    print(f"WROTE {os.environ.get('RIDE_OUT') or OUT}: {len(figures)} figures, {8 + len(hb) + offset} bytes, {time.time() - t0:.0f} s")
    if SHEET:
        sheet(header, b"".join(blobs), SHEET)


def sheet(header, data, path):
    """every figure: near at rest and raised, mid, low (and the far level of its pose) in a sample of the crowd's
    colours (Workbench, vertex colours)"""
    import array
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    pal = {0: (0.62, 0.42, 0.33), 1: (0.05, 0.04, 0.035), 2: (0.55, 0.62, 0.78), 3: (0.09, 0.11, 0.2), 4: (0.02, 0.02, 0.02),
           5: (0.85, 0.85, 0.82), 6: (0.55, 0.62, 0.78), 7: (0.01, 0.01, 0.01), 8: (0.3, 0.3, 0.32)}

    def arr(fmt, at, n):
        a = array.array(fmt)
        a.frombytes(data[at:at + a.itemsize * n])
        return a

    def make(rec, x, z, raised=0.0):
        n = rec["vertices"]
        P = arr("h", rec["position"], n * 3)
        Mv = arr("h", rec["morph"], n * 9)
        Pt = arr("B", rec["part"], n)
        A = arr("B", rec["ao"], n)
        I = arr("H", rec["index"], rec["triangles"] * 3)
        q = header["qpos"]
        pts = [B((P[3 * i] + raised * Mv[9 * i]) / q, (P[3 * i + 1] + raised * Mv[9 * i + 1]) / q, (P[3 * i + 2] + raised * Mv[9 * i + 2]) / q) + Vector((x, 0, z)) for i in range(n)]
        me = bpy.data.meshes.new("m")
        me.from_pydata(pts, [], [tuple(I[3 * t:3 * t + 3]) for t in range(rec["triangles"])])
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i in range(n):
            c, a = pal[Pt[i]], A[i] / 255
            ca.data[i].color = (c[0] * (0.4 + 0.6 * a), c[1] * (0.4 + 0.6 * a), c[2] * (0.4 + 0.6 * a), 1)
        for p in me.polygons:
            p.use_smooth = True
        link("f", me)

    figs = header["figures"]
    n = len(figs)
    for i, f in enumerate(figs):
        make(f["levels"]["near"], i * 0.8, 0.0)
        make(f["levels"]["near"], i * 0.8, 2.4, 1.0)
        make(f["levels"]["mid"], i * 0.8, 4.8)
        make(f["levels"]["low"], i * 0.8, 7.2)
        if f["pose"] in header["far"] and (i == 0 or figs[i - 1]["pose"] != f["pose"]):
            make(header["far"][f["pose"]], i * 0.8, 9.6)
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "VERTEX"
    w = n * 0.8 + 0.4
    scn.render.resolution_x, scn.render.resolution_y = int(w * 120), int(12 * 120)
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    cam.ortho_scale = max(w, 12)
    co = link("cam", cam)
    co.location = (w / 2 - 0.4, -20.0, 5.8)
    co.rotation_euler = (math.radians(90), 0, 0)
    scn.camera = co
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("SHEET", path)


main()
