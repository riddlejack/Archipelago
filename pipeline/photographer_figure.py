"""Jack at his camera, one figure per island and style, as glTF (site/src/islands/touches/photographer.ts places them):
a generic MakeHuman man in the clothes of that place and day, posed at his camera, with his motions as morph targets.

    blender -b --python-exit-code 1 -P pipeline/photographer_figure.py -- [island ...] [--style clay,model,plain] [--out DIR] [--sheets DIR] [--scratch DIR]
    blender -b ... -- [island ...] [--style ...] --head OUT.png      (his head, neck and shoulders, four ways, unposed)

(no island: all six; no --style: all three; --out defaults to site/public/_islands/touches; --sheets renders a review
sheet per file.) About a minute an island and shape.

Jack, November 6, of figure 3 (his headshot laid on a fitted face, his hair grown card by card): "the version of me
standing with a camera is so unbelievably creepy ... big uncanny valley ... even if we make the face kind of less
realistic and we don't make it look like me and it's more of a generic kind of version ... that's fine but the neck is
weirdly short, the eyes ... are really staring into my soul ... same thing with the hair, I'd rather make it less
realistic. Also the fact that it follows around the camera with this creepy smile ... I'd rather have the version of
me just kind of standing there looking at the camera"; and of the first (a 340-triangle remeshed crowd figure): "These
are like low-res wax figurines ... this does not look like a real human". So between: a crafted, generic person in
believable clothes and posture, never photographic in the face. THE STYLES (STYLES; one build makes each shape, the
textures baked per style): `clay` (the default, photographer-<island>.glb) matte flat colours under a soft baked
occlusion, the head's forms but nothing drawn on it, the lids closed over the eyes, the hair one sculpted mass (or a
beanie); `model` the same shapes in one warm off-white, as an architect's model figure marks where someone stood;
`plain` MakeHuman's own skin and cloth, his brows, eyes that look where his head does, the same solid hair. The others
are photographer-<island>-<style>.glb.

READS   the MakeHuman hm08 base mesh, its macro, body and expression targets and the game-engine rig, through MPFB 2 (the
        Blender extension "mpfb" by Joel Palmius and the MakeHuman team; base mesh and targets CC0, the extension
        GPL-3.0-or-later, a tool here, not shipped);
        pipeline/terrain_cache/source/makehuman-system-assets/pack/ (CC0, its meta.json; a worktree reads the main
        checkout's): the skin young_caucasian_male2, eyebrow004, the low-poly eyes and the brown eye texture, the
        clothes male_casualsuit01/03/05/06 and male_elegantsuit01, the shoes shoes03/04/05/06;
        pipeline/photographer_spots.json (each island's lensAboveFeet, `lensAhead` where a stance stands off the
        camera, `feet`: the spots work's, read at every build);
        pipeline/photographer_kit.json (the kit builder's measured camera anchors and his two lenses), over the brief's
        contract when it is there.
MAKES   site/public/_islands/touches/photographer-<island>[-<style>].glb for sand-to-sea, abisko, high-places (tripod)
        and australia, holy-cities, wyoming (camera in hand). Each: one node, one mesh of one primitive (about 12,000
        triangles; its texture JPEG, 1024 in clay and model, 2048 in plain); 360 to 530 KB in clay and model, 650 to
        900 in plain. Metres, y up (y = 0 the ground under his origin, where the island stands him; on Mallorca's
        hillside one foot is below it), facing +z, his right hand toward -x. A morph target per motion (MOTIONS:
        sparse; positions as normalized shorts, normals as normalized bytes or shorts: KHR_mesh_quantization). The root
        node's extras (and the scene's): kit, lens, style, stance, eye (the right eye's cornea at rest), camera {rest
        and each motion: {origin, x, y, z}} (the camera frame in the figure's frame; on the tripod all the same),
        motions, triangles, outfit (words), eyes (the right eye in each state), lensAboveFeet (asked, got, how),
        lensFromFeet (the lens's front, ahead of his feet and to his left: touches/photographer.ts LENS_FROM_FEET).

THE BODY. A man of 23, 1.80 m, fit (MACRO), not fitted to anyone; a longer neck and the shoulders let down off it
(BODY_TARGETS, SHOULDER_DROP: figure 3's "weirdly short" neck was its trapezius risen into it). The lids by style
(LIDS: MakeHuman's eye-closure expression, closed in clay and model, a touch lowered in plain). HIS HAIR (solid_hair):
the head's skin above a hairline drawn round it (HAIR_SHAPE `line`), subdivided, cut, its rim smoothed into one curve,
stood off the head by a depth for each region (fullest and swept up at the front, short at the sides and nape) and
smoothed into one mass with a crisp edge; or a beanie (OUTFITS `hat`, Hallstatt in clay and model).

WHAT HE WEARS (OUTFITS; Jack's calls to change): each island's words are in its OUTFITS entry and in the file's
extras. MakeHuman's own garments fitted by their mhclo (their delete groups mask the body under them), coloured by class
in their textures (jacket, shirt, legs): plain as the rules say (`tint` keeps the weave and folds, `plain` takes a
pattern or print out); clay each class one flat colour with the garment's own fold map at CLAY_FOLDS; model all
MODEL_TONE. Abisko: the expedition suit grown from his own skin (make_puffy_shell: torso, arms, a hood round the skull
less the face's opening, the head's inside and the ears), coloured through a strip at the atlas's top.

THE POSES (pose(); Blender's frame inside, the figure faces -y). In hand: standing, the camera level at his right eye
(fit_height: a lens a little under his standing eye is taken there; well over it, the Vatican's, held up over his head
in both hands), the right palm on the grip, the index tip on the shutter, the left hand under the lens. At the tripod
by stance (OUTFITS `stance`): `lean`, bent from the hips to the viewfinder, or down on one knee where it is low
(Mallorca); `crouch` (Hallstatt: the camera at the water, the lens below his feet) down on his heels at the landing's
edge, his head bowed to the screen tilted up at him, a hand on the camera where it reaches, else both forearms on his
knees; `back` (Abisko: "I'm standing way too close to my camera ... I'm inside of it") stood clear of the tripod, the
lens ahead and to his left (`stance_at`), his head turned to the screen. The arms by two-bone IK, the hands set by a
full frame, the fingers curled. THE MOTIONS (MOTIONS): in hand `raise`, the camera lowered before his chest, its screen
up to him, his head bowed to it (look_at), and `shift`, the weight on the other leg (the chest pinned, the camera
still); at the tripod `raise`, stood up off the camera, hands off, looking out at the view (up into the aurora at
Abisko), `turn`, his head round to his left from there, `look`, from there down to the camera's screen, and `shift`.
None turns him to the viewer. Each foot on its own ground and tilted to it where the island's hillside is sampled
(OUTFITS `ground`, while the spot is the one it was sampled for).

HOW. MPFB makes and dresses the human; the poses are worked out with the armature alone, then each part's mesh is taken
at rest (masks applied), cut of what is never seen (faces no ray out of gets past the rest of the figure, in the
unposed figure, the pose and raised; skin a garment covers; eyes under closed lids), decimated per piece (BUDGET),
joined into one object on the rig, given one atlas (TEXEL) into which each style's sources are baked (Cycles, an
emission bake), with an occlusion baked once on the figure at rest (BAKE) multiplied in. A corrective smooth over the
shoulders in every state; the cloth kept off the skin in every state (fit_cloth). Each state is the armature's
evaluation of that one mesh, so the morph targets share its topology. The review sheet imports the written file back
and renders it (EEVEE) in every state, with a stand-in camera at the extras' frames.
"""
import json
import math
import os
import struct
import subprocess
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def _main_checkout():
    """the main checkout (a worktree has no pipeline/terrain_cache of its own: it is ignored by git)"""
    try:
        common = subprocess.run(["git", "-C", HERE, "rev-parse", "--git-common-dir"], capture_output=True, text=True, check=True).stdout.strip()
        return os.path.dirname(os.path.abspath(os.path.join(HERE, common)))
    except Exception:
        return ROOT


def _cache(*p):
    for base in (ROOT, _main_checkout()):
        a = os.path.join(base, "pipeline", "terrain_cache", *p)
        if os.path.exists(a):
            return a
    raise FileNotFoundError(os.path.join("pipeline", "terrain_cache", *p))


PACK = _cache("source", "makehuman-system-assets", "pack")
JACKET = _cache("source", "sketchfab", "black-puffy-jacket")
MPFB = "bl_ext.blender_org.mpfb"

# ---------------------------------------------------------------- the camera contract (photographer_kit.json wins)
# the camera's frame: origin the viewfinder eyepiece's rear face, +z along the lens, +y up, +x the photographer's left.
# The brief's contract, then pipeline/photographer_kit.json (the kit builder's measured anchors) read over it at each
# build; his two lenses (EXIF): the Sigma 30mm F1.4 Art and the Nikkor 18-300mm f/3.5-5.6G.
LENS_KEYS = {"30mm": "sigma-30mm-f1.4-art", "18-300": "nikkor-18-300mm-f3.5-5.6g"}
CONTRACT = dict(lens_axis_y=-0.042, grip=(-0.060, -0.045, 0.030), shutter=(-0.050, 0.000, 0.045), socket=(0.000, -0.088, 0.030),
                fingers=None, thumb=None, body_box=dict(x=(-0.068, 0.068), y=(-0.084, 0.02), z=(0.0, 0.0725)),
                lenses={"30mm": dict(support=(0.0, -0.090, 0.110), front=(0.0, -0.042, 0.128), diameter=0.0742, length=0.0633),
                        "18-300": dict(support=(0.0, -0.090, 0.110), front=(0.0, -0.042, 0.185), diameter=0.083, length=0.12)})
KIT_JSON = os.path.join(HERE, "photographer_kit.json")


def kit_anchors(lens):
    """the anchors for a figure carrying `lens` ('30mm' or '18-300'), in the camera's frame"""
    k = json.loads(json.dumps(CONTRACT))
    src = "the brief's contract"
    if os.path.exists(KIT_JSON):
        with open(KIT_JSON) as fh:
            j = json.load(fh)
        src = f"{os.path.relpath(KIT_JSON, ROOT)} ({j.get('status', '')[:40]})"
        k["lens_axis_y"] = j.get("lensAxisY", k["lens_axis_y"])
        for mine, theirs in (("grip", "gripPalm"), ("fingers", "gripFingers"), ("thumb", "thumbRest"), ("shutter", "shutter"), ("socket", "socket")):
            if theirs in j:
                k[mine] = j[theirs]
        if "bodyBox" in j:
            k["body_box"] = j["bodyBox"]
        for short, key in LENS_KEYS.items():
            L = j.get("lenses", {}).get(key)
            if L:
                k["lenses"][short] = dict(support=L["lensSupport"], front=L["lensFront"], diameter=L["diameter"], length=L["length"])
    L = k["lenses"][lens]
    return dict(k, support=L["support"], lens=lens, lens_spec=L, source=src, eye_back=0.015)


KIT = kit_anchors("30mm")


# ---------------------------------------------------------------- the body
# MakeHuman's macros (0..1): age 0.455 is 23 (0.1875 is 11, 0.5 is 25); gender 1 a man; muscle and proportions up
# for a man who lifts; height 0.6 gives 1.80 m
# (muscle 0.62, not figure 3's 0.8: its trapezius rose into the neck, which read "weirdly short", Jack, November 6)
MACRO = dict(gender=1.0, age=0.455, muscle=0.62, weight=0.55, height=0.6, proportions=0.7,
             race=dict(caucasian=0.82, asian=0.1, african=0.08))
# a generic man, not fitted to anyone (November 6: "we don't make it look like me and it's more of a generic kind of
# version"), with a believable neck: longer, a touch slimmer, set a little forward; a calm square jaw
BODY_TARGETS = (("neck/measure-neck-height-incr", 0.5), ("neck/neck-scale-vert-incr", 0.2),
                ("head/head-square", 0.25), ("chin/chin-width-incr", 0.2))
# the lids: closed over the eyes (clay, model: nothing to stare with), or a touch lowered, relaxed (plain)
LIDS = dict(clay=("closure", 1.0), model=("closure", 1.0), plain=("closure", 0.18))
SKIN = "skins/young_caucasian_male2/young_caucasian_male2.mhmat"
BROWS = "eyebrows/eyebrow004/eyebrow004.mhclo"
EYES = "eyes/low-poly/low-poly.mhclo"
EYE_TEX = "eyes/materials/brown.mhmat"

_enabled = False


def enable_mpfb():
    global _enabled
    if not _enabled:
        import addon_utils
        addon_utils.enable(MPFB, default_set=True, persistent=False)
        _enabled = True


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures):
        for d in list(coll):
            if d.users == 0:
                coll.remove(d)


def make_human(outfit, style="clay", log=print):
    """the dressed human: (body, rig, {part: object}): a generic man (BODY_TARGETS), his lids as the style has them"""
    import importlib
    enable_mpfb()
    HS = importlib.import_module(MPFB + ".services.humanservice").HumanService
    TS = importlib.import_module(MPFB + ".services.targetservice").TargetService
    clear()
    md = TS.get_default_macro_info_dict()
    for k, v in MACRO.items():
        md[k] = dict(md[k], **v) if isinstance(v, dict) else v
    body = HS.create_human(macro_detail_dict=md)
    tdir = os.path.join(os.path.dirname(importlib.import_module(MPFB).__file__), "data", "targets")
    lid, lw = LIDS[style]
    want = list(BODY_TARGETS) + [(f"expression/units/caucasian/eye-{s}-{lid}", lw) for s in ("left", "right") if lw > 0]
    for k, (t, w) in enumerate(want):
        p = os.path.join(tdir, t + ".target.gz")
        if not os.path.exists(p):
            raise SystemExit(f"no target {p}")
        TS.load_target(body, p, weight=w, name=f"gen{k:02d}-" + os.path.basename(t))
    HS.add_builtin_rig(body, "game_engine")
    rig = body.parent
    HS.set_character_skin(os.path.join(PACK, SKIN), body, skin_type="MAKESKIN")
    parts = {"body": body}
    wear = [("suit", outfit["suit"], "Clothes"), ("shoes", outfit["shoes"], "Clothes"), ("brows", BROWS, "Eyebrows"), ("eyes", EYES, "Eyes")]
    for key, rel, kind in wear:
        if rel is None:
            continue
        parts[key] = HS.add_mhclo_asset(os.path.join(PACK, rel), body, asset_type=kind, subdiv_levels=0, material_type="MAKESKIN")
    return body, rig, parts


# ---------------------------------------------------------------- posing
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
FWD = Vector((0, -1, 0))  # (Blender: the figure faces -y; his left is +x)
FINGERS = ("index", "middle", "ring", "pinky")


def fig(v):
    """Blender (z up, facing -y) to the figure's glTF frame (y up, facing +z)"""
    return [float(v[0]), float(v[2]), float(-v[1])]


class Poser:
    def __init__(self, rig, parts):
        self.rig, self.parts = rig, parts
        self.pb = rig.pose.bones
        self.Ma = rig.matrix_world.copy()
        self.vl = bpy.context.view_layer
        self.reset()
        # the rest: bone frames, the eye's front (on the head bone), the hinge senses
        self.rest = {b.name: (self.Ma @ b.matrix).copy() for b in self.pb}
        self.eye_local = self._eye_on_head()
        self.sense = {}
        for up, lo, end, ant in (("upperarm", "lowerarm", "hand", FWD), ("thigh", "calf", "foot", -FWD)):
            for s in "lr":
                h = self.hinge(f"{lo}_{s}")
                c = self.H(f"{end}_{s}") - self.H(f"{lo}_{s}")
                moved = Matrix.Rotation(0.2, 3, h) @ c - c
                self.sense[f"{lo}_{s}"] = 1.0 if moved.dot(ant) > 0 else -1.0
        self.hand_len = {s: (self.H(f"middle_01_{s}") - self.H(f"hand_{s}")).length for s in "lr"}

    # -- reading
    def up(self):
        self.vl.update()

    def H(self, n):
        return self.Ma @ self.pb[n].head

    def T(self, n):
        return self.Ma @ self.pb[n].tail

    def M(self, n):
        return self.Ma @ self.pb[n].matrix

    def hinge(self, n):
        return (self.M(n).to_3x3() @ X).normalized()

    def _eye_on_head(self):
        """the right eye's front (the cornea), in the head bone's rest frame: the eyes ride the head bone"""
        eye = self.parts["eyes"]
        P = np.array([tuple(eye.matrix_world @ v.co) for v in eye.data.vertices])
        R = P[P[:, 0] < 0]
        c = R.mean(0)
        front = R[np.argmin(R[:, 1])]
        self.eye_ball = Vector(c)
        return self.rest["head"].inverted() @ Vector(front)

    def eye(self):
        return self.M("head") @ self.eye_local

    # -- moving
    def reset(self):
        for b in self.pb:
            b.matrix_basis = Matrix.Identity(4)
        self.up()

    def rotate(self, n, R, about=None):
        """rotate a pose bone by the world rotation R (3x3) about a world point (its head)"""
        M = self.M(n)
        c = Vector(about) if about is not None else M.to_translation()
        W = Matrix.Translation(c) @ R.to_4x4() @ Matrix.Translation(-c)
        self.pb[n].matrix = self.Ma.inverted() @ (W @ M)
        self.up()

    def turn(self, n, axis, angle, about=None):
        if abs(angle) > 1e-9:
            self.rotate(n, Matrix.Rotation(angle, 3, Vector(axis).normalized()), about)

    def move(self, n, d):
        M = self.M(n)
        M.translation = M.translation + Vector(d)
        self.pb[n].matrix = self.Ma.inverted() @ M
        self.up()

    def aim(self, n, target, frm=None):
        """the minimal rotation that points the bone (head to `frm`'s head, or its tail) at target"""
        h = self.H(n)
        cur = (self.H(frm) if frm else self.T(n)) - h
        want = Vector(target) - h
        q = cur.rotation_difference(want)
        self.turn(n, q.axis, q.angle)

    def orient(self, n, R_now, R_want):
        """rotate the bone so a frame it carries goes from R_now to R_want (3x3, columns the axes)"""
        self.rotate(n, R_want @ R_now.transposed())

    def two_bone(self, upper, lower, end, W, pole):
        """the end joint (end's head) to W: the upper bone aimed at the elbow (knee) the pole picks, rolled so the
        lower bone's hinge carries it to W without a twist, then the lower bone flexed about that hinge"""
        S = self.H(upper)
        l1 = (self.H(lower) - S).length
        l2 = (self.H(end) - self.H(lower)).length
        d = Vector(W) - S
        dist = min(max(d.length, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995)
        u = d.normalized()
        Wc = S + u * dist
        p = Vector(pole) - u * Vector(pole).dot(u)
        p.normalize()
        a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
        E = S + u * a + p * math.sqrt(max(l1 * l1 - a * a, 0.0))
        self.aim(upper, E, frm=lower)
        ax = (E - S).normalized()
        w = (Wc - E).normalized()
        h0, c0 = self.hinge(lower), (self.H(end) - self.H(lower)).normalized()
        sense = self.sense[lower]
        best = None
        for k in range(-180, 180, 2):
            R = Matrix.Rotation(math.radians(k), 3, ax)
            h, c = R @ h0, R @ c0
            th = math.atan2(c.cross(w).dot(h), c.dot(w)) * sense
            score = abs(h.dot(w)) + (0 if -0.05 < th < 2.7 else 10)
            if best is None or score < best[0]:
                best = (score, k)
        self.turn(upper, ax, math.radians(best[1]))
        h, c = self.hinge(lower), (self.H(end) - self.H(lower)).normalized()
        wp = (w - h * w.dot(h)).normalized()
        self.turn(lower, h, math.atan2(c.cross(wp).dot(h), c.dot(wp)))
        self.aim(lower, Wc, frm=end)
        return (self.H(end) - Vector(W)).length

    def palm_frame(self, s):
        """the hand's length (wrist to the middle knuckle) and the palm's normal (out of the palm), world"""
        d = (self.H(f"middle_01_{s}") - self.H(f"hand_{s}")).normalized()
        across = self.H(f"index_01_{s}") - self.H(f"pinky_01_{s}")
        n = across.cross(d) if s == "r" else d.cross(across)
        n = (n - d * n.dot(d)).normalized()
        return d, n

    def curl(self, n, ang, toward):
        """bend a finger bone about its own x by ang, the way that brings its tip toward `toward`"""
        ax = self.hinge(n)
        self.turn(n, ax, ang)
        d1 = (self.T(n) - toward).length
        self.turn(n, ax, -2 * ang)
        d2 = (self.T(n) - toward).length
        if d1 < d2:
            self.turn(n, ax, 2 * ang)

    def index_to(self, s, target):
        """the index finger's tip onto `target` (the shutter): its knuckle bent and swung, its two joints curled,
        searched; returns the tip's distance from it"""
        nm = [f"index_0{j}_{s}" for j in (1, 2, 3)]
        saved = {n: self.pb[n].matrix_basis.copy() for n in nm}

        def put(a1, a2, c):
            for n in nm:
                self.pb[n].matrix_basis = saved[n]
            self.up()
            self.turn(nm[0], self.hinge(nm[0]), a1)
            self.turn(nm[0], (self.M(nm[0]).to_3x3() @ Z).normalized(), a2)
            self.turn(nm[1], self.hinge(nm[1]), c)
            self.turn(nm[2], self.hinge(nm[2]), c * 0.8)
            return (self.T(nm[2]) - target).length
        best = None
        for a1 in np.radians(np.arange(-40, 61, 10)):
            for a2 in np.radians(np.arange(-30, 31, 10)):
                for c in np.radians(np.arange(-60, 61, 20)):
                    dd = put(a1, a2, c)
                    if best is None or dd < best[0]:
                        best = (dd, a1, a2, c)
        return put(*best[1:])

    def thumb_to(self, s, cam, rest):
        """the thumb laid along the camera's back, its tip on `rest` (the camera's frame): its base swung about two axes and
        its joints bent, searched, what would be inside the body counted against it; returns the tip's distance"""
        nm = [f"thumb_0{j}_{s}" for j in (1, 2, 3)]
        saved = {n: self.pb[n].matrix_basis.copy() for n in nm}
        B, FLESH = KIT["body_box"], 0.009
        target = Vector(rest) - Vector((0, 0, FLESH))

        def in_cam(p):
            q = p - cam["O"]
            return Vector((q.dot(cam["x"]), q.dot(cam["y"]), q.dot(cam["z"])))

        def put(a1, a2, a3, c):
            for n in nm:
                self.pb[n].matrix_basis = saved[n]
            self.up()
            self.turn(nm[0], self.hinge(nm[0]), a1)
            self.turn(nm[0], (self.M(nm[0]).to_3x3() @ Z).normalized(), a2)
            self.turn(nm[1], (self.M(nm[1]).to_3x3() @ Z).normalized(), a3)
            self.turn(nm[1], self.hinge(nm[1]), c)
            self.turn(nm[2], self.hinge(nm[2]), c * 0.7)
            cost = (in_cam(self.T(nm[2])) - target).length
            pts = [self.H(nm[1]), (self.H(nm[1]) + self.H(nm[2])) / 2, self.H(nm[2]), (self.H(nm[2]) + self.T(nm[2])) / 2, self.T(nm[2])]
            for p in map(in_cam, pts):
                if B["x"][0] - FLESH < p.x < B["x"][1] and B["y"][0] < p.y < B["y"][1] + FLESH and -FLESH < p.z < B["z"][1]:
                    cost += 1.5 * min(p.z + FLESH, p.x - (B["x"][0] - FLESH), B["y"][1] + FLESH - p.y)
            return cost
        best = None
        for a1 in np.radians(np.arange(-50, 51, 12.5)):
            for a2 in np.radians(np.arange(-50, 51, 12.5)):
                for a3 in np.radians((-20, 0, 20)):
                    for c in np.radians((-20, 0, 20, 40)):
                        cost = put(a1, a2, a3, c) + 0.004 * (abs(a1) + abs(a2) + abs(a3) + abs(c))
                        if best is None or cost < best[0]:
                            best = (cost, a1, a2, a3, c)
        put(*best[1:])
        return (in_cam(self.T(nm[2])) - target).length

    def hand_to(self, s, palm, d, n, curls, thumb, pole):
        """the palm's surface on `palm`, the hand along d with its palm facing n, the fingers curled"""
        d = Vector(d).normalized()
        n = Vector(n)
        n = (n - d * n.dot(d)).normalized()
        L = self.hand_len[s]
        W = Vector(palm) - d * (0.5 * L) - n * 0.013
        err = self.two_bone(f"upperarm_{s}", f"lowerarm_{s}", f"hand_{s}", W, pole)
        d0, n0 = self.palm_frame(s)
        B0 = Matrix((d0, n0, d0.cross(n0))).transposed()
        B1 = Matrix((d, n, d.cross(n))).transposed()
        self.orient(f"hand_{s}", B0, B1)
        palm_c = self.H(f"hand_{s}") + d * (0.5 * L) + n * 0.05
        for f in FINGERS:
            for j, a in enumerate(curls[f]):
                self.curl(f"{f}_0{j + 1}_{s}", a, palm_c)
        for j, a in enumerate(thumb):
            self.curl(f"thumb_0{j + 1}_{s}", a, palm_c)
        got = self.H(f"hand_{s}") + d * (0.5 * L) + n * 0.013
        return err, (got - Vector(palm)).length


def cam_frame(O, x, y, z):
    return dict(O=Vector(O), x=Vector(x).normalized(), y=Vector(y).normalized(), z=Vector(z).normalized())


def on_cam(cam, p):
    return cam["O"] + cam["x"] * p[0] + cam["y"] * p[1] + cam["z"] * p[2]


# the stance (Blender metres): ankles over the ground, the left foot a little ahead, toes out
STANCE = dict(ankle=dict(r=(-0.115, 0.02), l=(0.11, -0.055)), toe_out=dict(r=0.2, l=0.24))
# the stance and the ground under it for this build (OUTFITS `feet` and `ground`; set by build_figure): a hillside's
# heights, sampled from the island about his feet, put each foot on its own ground, tilted `TILT` of the slope's way
FEET = dict(STANCE)
GROUND = None
PUFFY_ON = False
LOOK_UP = -0.06
TILT = 0.75
# the tripod's raise (his long exposures: the shutter open, he stands off the camera and watches the view): upright,
# the arms hanging easy, the hands `out` of the shoulders' line (more in the down suit) and `fwd` before it, the
# elbows a little bent (the wrist `reach` of the arm's length under the shoulder), the fingers loosely curled
RELAX = dict(out=0.075, out_puffy=0.16, fwd=0.05, reach=0.93, curl=(0.3, 0.42, 0.3), thumb=(0.25, 0.3, 0.2))
# down on one knee at a low tripod (FEET `kneel`: that leg): the knee's joint `knee_up` over its ground at that
# foot's place, the shin back along the ground to the ankle `ankle_up` over it, the foot pitched `pitch` toes-down
# and the toes bent back `ball` onto the ground; the other foot planted ahead, its knee up
KNEEL = dict(knee_up=0.06, ankle_up=0.1, pitch=1.35, ball=0.95)


def ground_at(x, y):
    """the ground's height (Blender z over the origin's ground) and its normal at Blender (x, y): flat but where
    the build has a hillside's samples (GROUND: rows along his heading, `f` forward = -y, columns to his left, `l` =
    +x; bilinear, held at the edges)"""
    if not GROUND:
        return 0.0, Vector((0, 0, 1))
    fs, ls, hs = np.array(GROUND["f"]), np.array(GROUND["l"]), np.array(GROUND["h"])

    def h(xx, yy):
        f, l = float(np.clip(-yy, fs[0], fs[-1])), float(np.clip(xx, ls[0], ls[-1]))
        i = int(np.clip(np.searchsorted(fs, f) - 1, 0, len(fs) - 2))
        j = int(np.clip(np.searchsorted(ls, l) - 1, 0, len(ls) - 2))
        a, b = (f - fs[i]) / (fs[i + 1] - fs[i]), (l - ls[j]) / (ls[j + 1] - ls[j])
        return float((1 - a) * ((1 - b) * hs[i, j] + b * hs[i, j + 1]) + a * ((1 - b) * hs[i + 1, j] + b * hs[i + 1, j + 1]))
    e = 0.05
    gx = (h(x + e, y) - h(x - e, y)) / (2 * e)
    gy = (h(x, y + e) - h(x, y - e)) / (2 * e)
    return h(x, y), Vector((-gx, -gy, 1.0)).normalized()


def relax_arms(P, out):
    """both arms hanging easy at his sides, the palms toward his thighs, the fingers loosely curled"""
    errs = {}
    for s in "rl":
        sg = 1.0 if s == "l" else -1.0
        S = P.H(f"upperarm_{s}")
        l1 = (P.H(f"lowerarm_{s}") - S).length
        l2 = (P.H(f"hand_{s}") - P.H(f"lowerarm_{s}")).length
        W = S + Vector((sg * out, 0, 0)) + FWD * RELAX["fwd"] - Z * (l1 + l2) * RELAX["reach"]
        # (the elbows back and a little out: the arm's own hinge)
        err = P.two_bone(f"upperarm_{s}", f"lowerarm_{s}", f"hand_{s}", W, -FWD + X * sg * 0.35)
        fa = (P.H(f"hand_{s}") - P.H(f"lowerarm_{s}")).normalized()
        # the hand on along the forearm, a little in toward the thigh, its palm to the thigh and a touch back
        d = (fa - X * sg * 0.12).normalized()
        n = -X * sg - FWD * 0.35
        n = (n - d * n.dot(d)).normalized()
        d0, n0 = P.palm_frame(s)
        P.orient(f"hand_{s}", Matrix((d0, n0, d0.cross(n0))).transposed(), Matrix((d, n, d.cross(n))).transposed())
        L = P.hand_len[s]
        palm_c = P.H(f"hand_{s}") + d * (0.5 * L) + n * 0.05
        for f in FINGERS:
            for j, a in enumerate(RELAX["curl"]):
                P.curl(f"{f}_0{j + 1}_{s}", a * (1.0 + 0.12 * FINGERS.index(f)), palm_c)
        for j, a in enumerate(RELAX["thumb"]):
            P.curl(f"thumb_0{j + 1}_{s}", a, palm_c)
        errs[s] = (err, 0.0)
    return errs


def straight_drop(P, reach=0.965):
    """how far the hips must come down for both legs to reach their ground (each at most `reach` of its length); none
    on flat ground, where he stands at his full height"""
    if not GROUND:
        return 0.0
    need = 0.0
    for s in "rl":
        ax, ay = FEET["ankle"][s]
        gz, _ = ground_at(ax, ay)
        A = Vector((ax, ay, P.rest[f"foot_{s}"].translation.z + gz))
        Hh = P.rest[f"thigh_{s}"].translation
        L = (P.rest[f"calf_{s}"].translation - Hh).length + (P.rest[f"foot_{s}"].translation - P.rest[f"calf_{s}"].translation).length
        dxy = math.hypot(A.x - Hh.x, A.y - Hh.y)
        top = A.z + math.sqrt(max((reach * L) ** 2 - dxy ** 2, 0.0))
        need = max(need, Hh.z - top)
    return max(need, 0.0)


def kneel_drop(P):
    """how far the hips come down for the kneeling leg's thigh to reach its knee's place on the ground"""
    s = FEET["kneel"]
    kx, ky = FEET["ankle"][s]
    gz, _ = ground_at(kx, ky)
    Hh = P.rest[f"thigh_{s}"].translation
    l1 = (P.rest[f"calf_{s}"].translation - Hh).length
    dxy = math.hypot(kx - Hh.x, ky - Hh.y)
    return Hh.z - (gz + KNEEL["knee_up"]) - math.sqrt(max(l1 * l1 - dxy * dxy, 0.0))
# weight: -1 on his right leg (the pose), +1 on his left (`shift`)
SHIFT = dict(dx=0.022, roll=0.035, drop=0.004)
# the hands: (the hand's length, the palm's normal) in the camera's frame, finger curls (rad, by joint)
GRIP_CURL = dict(index=(0.25, 0.45, 0.35), middle=(1.05, 1.25, 0.8), ring=(1.1, 1.3, 0.8), pinky=(1.15, 1.25, 0.75))
LENS_CURL = dict(index=(0.55, 0.7, 0.4), middle=(0.65, 0.75, 0.45), ring=(0.7, 0.75, 0.45), pinky=(0.75, 0.75, 0.45))
HANDS = dict(
    r=dict(d=(0.24, 0.52, 0.82), n=(1, 0, 0), curls=GRIP_CURL, thumb=(0.15, 0.25, 0.2)),
    l=dict(d=(-0.5, 0.12, 0.86), n=(0, 1, 0), curls=LENS_CURL, thumb=(0.25, 0.3, 0.25)),
)
POLES = dict(hand=dict(r=(-0.35, -0.15, -1.0), l=(0.25, -0.35, -1.0)), tripod=dict(r=(-0.45, 0.05, -1.0), l=(0.35, -0.1, -1.0)),
             low=dict(r=(-0.5, 0.6, -0.6), l=(0.5, 0.6, -0.6)), over=dict(r=(-1.0, -0.3, 0.1), l=(1.0, -0.3, 0.1)))
# the hand kit's raise (the glance, and the loop's look away from the camera): the camera let down to his belly in
# both hands, the lens forward and down `pitch` degrees, its eyepiece `fwd` m before the spine's middle and `up` over
# it, `x` to his right; he stands up out of any crouch (`unbend` of it kept) and looks out, his chin a touch up
# (November 6, figure 5: "the camera at his eye or lowered to look at its screen": the lens down `pitch` degrees so
# the screen faces up to him, its eyepiece `fwd` m before the chest's base and `up` over it; his head bowed to it)
RAISE = dict(pitch=48, fwd=0.3, up=0.15, x=-0.035, unbend=0.2)
# over a crowd (a hand island whose lens stood well above his eye): the camera up over his head in both hands, its
# lens at most `reach` m over his feet, `fwd` m before his eye, pitched down `pitch` degrees, his head back `tilt`
# (where the camera is put), then, the camera placed, his upper back arched `arch` rad and his head tipped back until
# his eyes are on its screen, up to `look` rad over level (November 7, the proxy review of the Vatican: from his eye
# view his head read level and turned away under the camera, where a man shooting over a crowd looks up at its screen;
# the camera and the lens stay where they were)
# an island's own (OUTFITS `overhead`) goes over these for its build: the Vatican's since November 29, whose lens the
# photograph puts 1.77 m over the paving (pipeline/holy_cities_vantage step 8): held up before his forehead, not over it
OVERHEAD = dict(over=0.22, reach=2.19, fwd=0.0, pitch=10, tilt=0.55, shrug=0.8, tiptoe=0.11, toe_pitch=0.8, arch=0.15, look=1.05)
OVERHEAD_USUAL, POLES_OVER_USUAL = dict(OVERHEAD), dict(POLES["over"])
# in hand, a lens up to this much under his standing eye is taken at his eye, standing (m); more, and his knees give
# and he leans in to it (the lead, November 6: the door's eye must be his lens's, to about 2 cm, on every island: at
# 0.12 he stood 8 cm over Australia's and 21 cm over Wyoming's, the eye in his face as Enter and the visit end there)
HAND_STAND = 0.015
# in hand, a lens more than `under` beneath his standing eye: framed on the screen (live view), the camera held level
# before his chest, its eyepiece `fwd` m ahead of the chest's base, its screen tilted up to him, his head bowed to it,
# the knees soft by `soft` (Jack, November 6, through the lead: Australia's eye stays the door's, 1.32 m over the deck;
# "camera lowered a little, framing on the screen, or knees softly bent ... no crouch that reads odd")
SCREEN_HOLD = dict(under=0.12, fwd=0.3, soft=0.03, x=-0.02)
SPOTS = os.path.join(HERE, "photographer_spots.json")
# at the screen (Hallstatt): the camera `fwd` m before his hips and `x` to his right, his head bowed `bow` to it
# the screen's middle in the camera's frame (photographer_kit.json `screen`: its hinge at the top edge, 48.8 mm tall)
SCREEN_AT = (-0.0006, -0.035, 0.0)
# the shoulders let down off the neck in every pose (November 6: "the neck is weirdly short"), rad at each clavicle
SHOULDER_DROP = 0.075
# where his head may turn to look at something (look_at): the neck's share, and how far down he can look (rad)
LOOK = dict(neck=0.35, down=1.15, up=0.6)
# stances at the tripod (OUTFITS `stance`):
#   lean    (the default) bent from the hips to the viewfinder, or down on one knee where it is low (Mallorca)
#   crouch  (Hallstatt, November 6: "the legs were submerged in the water, and the camera ... the bottom of the camera
#           was about level with the water. And I was leaning down to take the picture"): down on his heels at the
#           landing's edge, leaning in, his head bowed to the screen tilted up at him, the right hand on the camera
#           where it reaches (else on its knee), the left forearm on its knee; the lens `ahead` m before his feet
#   back    (Abisko, November 6: "I'm standing way too close to my camera ... I'm inside of it ... you can't see the
#           screen"): standing clear of the tripod, the lens `ahead` m before him and `side` to his left (+), the
#           camera pitched up `pitch` degrees into the aurora, his hands off it, his head turned to its screen
CROUCH = dict(down=0.47, back=0.17, lean=0.85, reach=0.035,
              feet=dict(ankle=dict(r=(-0.15, 0.0), l=(0.15, 0.02)), toe_out=dict(r=0.38, l=0.38)))
KNEE_HAND = dict(up=0.045, fwd=0.03)


def spot_of(island):
    """the island's entry in pipeline/photographer_spots.json (the spots work's, read at each build), or {}"""
    try:
        with open(SPOTS) as fh:
            return json.load(fh)["islands"][island]
    except Exception:
        return {}


def lens_above_feet(island):
    """the island's lens height over his feet: the door's eye over the ground he stands on, as measured on the island
    (OUTFITS `door_laf`), else photographer_spots.json's, or None"""
    if OUTFITS[island].get("door_laf") is not None:
        return float(OUTFITS[island]["door_laf"]), "the door's eye over his feet, measured on the island"
    j = spot_of(island)
    v = j.get("lensAboveFeet")
    return (float(v), j.get("status", "")) if v is not None else (None, "")


def fit_height(P, kit, laf, ground, log=print):
    """(bend, overhead, note): the bend from the hips and knees that puts his eye at the eyepiece of a level camera
    whose lens is `laf` m over his feet (tripod: bent to it; in hand: a crouch, the camera at his eye), or, in hand,
    the lens's height for the camera held up over his head where it stood well above his eye"""
    if laf is None:
        return {}, None, "no spot: standing"
    target = laf - KIT["lens_axis_y"]

    def eye_at(b):
        pose(P, kit, {}, b, arms=False)
        return P.eye().z - ground
    stand = eye_at(dict(down=straight_drop(P)) if kit == "tripod" else {})
    if kit == "hand" and target > stand + OVERHEAD["over"]:
        h = min(laf, OVERHEAD["reach"])
        note = f"held up in both hands, the lens at {h:.2f} m" + (f" (clamped from {laf:.2f}: past his reach)" if h < laf else "")
        return {}, h + ground, note
    if kit == "hand" and stand - target > SCREEN_HOLD["under"]:
        return dict(down=SCREEN_HOLD["soft"], screen=laf + ground), None, f"framed on the screen: the camera level before his chest, the lens at {laf:.3f} m (his standing eye {stand:.3f})"
    if kit == "hand" and stand - target < HAND_STAND:
        # (a camera at his eye: a few centimetres between the spot's lens and his standing eye are not worth bent knees;
        # November 6, figure 5's first build crouched him 6 cm for Australia's 1.62)
        return {}, None, f"standing: his eye {stand:.3f} m, the lens {stand - target:+.3f} m over the spot's"
    if target >= stand - 0.005:
        return (dict(down=straight_drop(P)) if kit == "tripod" else {}), None, f"standing: his eye {stand:.3f} m" + (f", {target - stand:.3f} m under the eyepiece asked (clamped)" if target > stand + 0.005 else "")
    drop = stand - target
    if kit == "tripod":
        # (November 6, of the squat at Mallorca's low tripod: "awkward front and side". The legs as straight as
        # their ground lets them, a soft knee, and the rest of the way from the hips)
        if FEET.get("kneel"):
            down = kneel_drop(P)
            mk, hi = (lambda lean: dict(lean=lean, back=0.0, down=down)), 1.2
        else:
            base = straight_drop(P)
            down = base + min(max(0.2 * drop - 0.02, 0.0), 0.05)
            mk, hi = (lambda lean: dict(lean=lean, back=0.06 * lean, down=down)), 1.35
    else:
        # (in hand: the knees give for most of it, and he leans in for the rest; to a lens a third of a metre under
        # his eye, Australia's door, his knees go down 0.3 m)
        down = min(0.75 * drop, 0.3)
        mk, hi = (lambda lean: dict(lean=lean, back=0.03 * lean, down=down)), 0.6
    if eye_at(mk(hi)) > target:
        return mk(hi), None, f"bent as far as he goes ({hi} rad, knees {down:.2f} m): his eye {eye_at(mk(hi)):.3f} m for {target:.3f} (clamped)"
    lo_, hi_ = 0.0, hi
    for _ in range(20):
        m = (lo_ + hi_) / 2
        if eye_at(mk(m)) > target:
            lo_ = m
        else:
            hi_ = m
    b = mk((lo_ + hi_) / 2)
    return b, None, f"bent {b['lean']:.2f} rad from the hips, knees down {down:.3f} m: his eye {eye_at(b):.3f} m (standing {stand:.3f})"


def look_at(P, target, up=None, turn=True):
    """his neck and head turned so his eyes look at `target` (world): round about the vertical, then bowed (or
    raised) about the head's own across, LOOK's share in the neck, held inside LOOK's reach (`up`: his own); `turn`
    False: raised or bowed only (a target nearly over his head gives no sure way round)"""
    T = Vector(target)
    up = LOOK["up"] if up is None else up

    def ahead():
        R = P.M("head").to_3x3() @ P.rest["head"].to_3x3().inverted()
        return (R @ FWD).normalized()
    for _ in range(2):
        f, t = ahead(), (T - P.eye()).normalized()
        yaw = math.atan2(f.x * t.y - f.y * t.x, f.x * t.x + f.y * t.y) if turn else 0.0
        P.turn("neck_01", Z, yaw * LOOK["neck"])
        P.turn("head", Z, yaw * (1 - LOOK["neck"]))
        f, t = ahead(), (T - P.eye()).normalized()
        want = min(max(math.asin(max(-1.0, min(1.0, t.z))), -LOOK["down"]), up)
        dp = want - math.asin(max(-1.0, min(1.0, f.z)))
        ax = f.cross(Z)
        if ax.length > 1e-6:
            ax.normalize()
            P.turn("neck_01", ax, dp * LOOK["neck"])
            P.turn("head", ax, dp * (1 - LOOK["neck"]))


def hand_on_knee(P, s):
    """his hand laid over the top of that knee, the fingers over its front, the elbow out"""
    sg = 1.0 if s == "l" else -1.0
    K = P.H(f"calf_{s}")
    th = (K - P.H(f"thigh_{s}")).normalized()
    palm = K + Z * KNEE_HAND["up"] + th * KNEE_HAND["fwd"]
    d = (th * 0.7 - Z * 0.5 + X * sg * -0.1).normalized()
    n = -Z
    curls = {f: (0.35, 0.45, 0.3) for f in FINGERS}
    return P.hand_to(s, palm, d, n, curls, (0.2, 0.25, 0.2), (sg * 1.0, 0.3, -0.2))


def pose(P, kit, state, bend=None, cam=None, pin=None, arms=True, overhead=None, stance=None):
    """pose the figure: kit 'hand' or 'tripod'; state {'raise', 'turn', 'shift'} each 0 or 1. Returns the camera's frame
    (Blender): the hand kit's follows his eye (rest) or is lowered to his chest (raise); the tripod's is `cam` (made from
    the rest pose's eye when None)."""
    rz, tn, sh, lk = state.get("raise", 0), state.get("turn", 0), state.get("shift", 0), state.get("look", 0)
    # (Wyoming's walk keys: each foot's place along the way, lift and pitch, ride_feet)
    walk = ride_feet(state["walk"]) if "walk" in state else None
    P.reset()
    w = 1.0 if sh else -1.0
    bend = dict(bend or {})
    screen_h = bend.pop("screen", None) if kit == "hand" else None
    crouch = kit == "tripod" and stance == "crouch" and not rz
    if crouch:
        bend = dict(lean=CROUCH["lean"], back=CROUCH["back"], down=CROUCH["down"])
    if kit == "tripod" and (rz or stance == "back"):
        # (his long exposures: the shutter open, he stands up off the camera, his hands off it, and watches the view;
        # November 6, the lead, of the half-straightened squat with both hands still on the low camera)
        bend = dict(down=straight_drop(P))
    if kit == "hand" and rz:
        bend = {k: v * RAISE["unbend"] for k, v in bend.items()}
    lean, back, down = bend.get("lean", 0.0), bend.get("back", 0.0), bend.get("down", 0.0)
    # ---- the hips: over the weighted leg, the free hip dropped; back and down for the bend; up on his toes under a
    # camera held over his head (the Vatican: the lens 2.19 m over the chair's seat, the lead, November 6)
    tip = OVERHEAD["tiptoe"] if (kit == "hand" and overhead and not rz) else 0.0
    P.move("pelvis", (SHIFT["dx"] * w, back, -down - SHIFT["drop"] + tip))
    roll = -SHIFT["roll"] * w
    P.turn("pelvis", FWD, -roll)
    P.turn("pelvis", X, lean * 0.3)
    # ---- the spine: forward over the bend, the shoulders brought back level over the hips' roll
    for n, k, kr in (("spine_01", 0.25, 0.55), ("spine_02", 0.2, 0.3), ("spine_03", 0.25, 0.15)):
        P.turn(n, X, lean * k)
        P.turn(n, FWD, roll * kr)
    if kit == "hand":
        P.turn("spine_03", X, -0.03)
    if pin is None:
        # (the neck kept over the middle of the feet)
        for _ in range(3):
            nk, sp = P.H("neck_01"), P.H("spine_01")
            P.turn("spine_01", FWD, math.atan2(nk.x - 0.004 * w, nk.z - sp.z))
    else:
        # `shift`: the chest kept where the pose has it (the hips sway under it), so nothing above the waist moves
        # and the camera at his eye stays put: the lower spine bent sideways until the chest's base is back over
        # its place, then the chest turned to the pose's own frame
        at, R = pin
        for _ in range(6):
            c, s1, s2 = P.H("spine_03"), P.H("spine_01"), P.H("spine_02")
            d = at - c
            for n, base, k in (("spine_01", s1, 0.6), ("spine_02", s2, 0.4)):
                arm = c - base
                ax = arm.cross(d)
                if ax.length > 1e-9:
                    P.turn(n, ax.normalized(), k * d.length / max(arm.length, 1e-6))
        M3 = R.to_4x4()
        M3.translation = at
        P.pb["spine_03"].matrix = P.Ma.inverted() @ M3   # (the spine's bones are not connected: exact)
        P.up()
    # ---- the legs: ankles planted, knees forward; the feet flat, toes out
    feet = CROUCH["feet"] if crouch else FEET
    kneel = feet.get("kneel") if (kit == "tripod" and not rz and stance in (None, "lean")) else None
    for s in "rl":
        ax, ay = feet["ankle"][s]
        gz, gn = ground_at(ax, ay)
        if s == kneel:
            # down on this knee: the knee on its ground, the shin back along the ground (rising with it), the
            # toes tucked under
            K = Vector((ax, ay, gz + KNEEL["knee_up"]))
            sh = (P.H(f"foot_{s}") - P.H(f"calf_{s}")).length
            g1, _ = ground_at(ax, ay + sh)
            rise = min(g1 + KNEEL["ankle_up"] - K.z, sh * 0.9)
            A = K + Vector((0, math.sqrt(max(sh * sh - rise * rise, 1e-6)), rise))
            Hh = P.H(f"thigh_{s}")
            u = (A - Hh).normalized()
            pole = K - (Hh + u * (K - Hh).dot(u))
            P.two_bone(f"thigh_{s}", f"calf_{s}", f"foot_{s}", A, pole if pole.length > 1e-4 else FWD)
            R0 = P.rest[f"foot_{s}"].to_3x3()
            P.orient(f"foot_{s}", P.M(f"foot_{s}").to_3x3(), Matrix.Rotation(KNEEL["pitch"], 3, X) @ R0)
            bn = f"ball_{s}"
            if bn in P.pb:
                P.turn(bn, P.hinge(bn), -KNEEL["ball"])
                if (P.T(bn).z - P.H(bn).z) < -0.02:
                    P.turn(bn, P.hinge(bn), 2 * KNEEL["ball"])
            continue
        wy, wz, wp = walk[s] if walk else (None, 0.0, 0.0)
        if walk:
            ax, ay = (0.11 if s == "l" else -0.11), wy
        A = Vector((ax, ay, P.rest[f"foot_{s}"].translation.z + gz + tip + wz))
        # (the knees forward and a little out: the free knee turned in under `shift`, November 6)
        knee_out = 0.55 if crouch else 0.22
        P.two_bone(f"thigh_{s}", f"calf_{s}", f"foot_{s}", A, FWD + Vector((knee_out if s == "l" else -knee_out, 0, 0)))
        R0 = P.rest[f"foot_{s}"].to_3x3()
        yaw = feet["toe_out"][s] * (1 if s == "l" else -1)
        q = Z.rotation_difference(gn)
        tilt = Matrix.Rotation(q.angle * TILT, 3, q.axis) if q.angle > 1e-6 else Matrix.Identity(3)
        P.orient(f"foot_{s}", P.M(f"foot_{s}").to_3x3(), tilt @ Matrix.Rotation(yaw * (0.4 if walk else 1.0), 3, Z) @ Matrix.Rotation((OVERHEAD["toe_pitch"] if tip else 0.0) + wp, 3, X) @ R0)
        bn = f"ball_{s}"
        if tip and bn in P.pb:
            # (the toes flat on the seat under the raised heel)
            P.turn(bn, P.hinge(bn), -OVERHEAD["toe_pitch"])
            if (P.T(bn).z - P.H(bn).z) > 0.01:
                P.turn(bn, P.hinge(bn), 2 * OVERHEAD["toe_pitch"])
    # ---- the head: level (its rest frame), bowed under the hand kit's raise, turned to his left under turn
    bow = 0.0
    if kit == "hand" and overhead and not rz:
        bow = -OVERHEAD["tilt"]
    if kit == "tripod" and rz:
        bow = LOOK_UP  # looking out at the view, a touch up (at Abisko up into the aurora)
    head_rest = P.rest["head"].to_3x3()
    neck_rest = P.rest["neck_01"].to_3x3()
    tilt = Matrix.Rotation(bow, 3, X)
    P.orient("neck_01", P.M("neck_01").to_3x3(), Matrix.Rotation(bow * 0.4 + lean * 0.45, 3, X) @ neck_rest)
    P.orient("head", P.M("head").to_3x3(), tilt @ head_rest)
    # ---- the camera (before the head turns: the hands do not move under `turn`)
    if kit == "hand":
        E = P.eye()
        if rz:
            a = math.radians(RAISE["pitch"])
            zc = (FWD * math.cos(a) - Z * math.sin(a)).normalized()
            yc = (Z * math.cos(a) + FWD * math.sin(a)).normalized()
            B = P.H("spine_02")
            O = Vector((B.x, B.y, B.z)) + FWD * RAISE["fwd"] + Z * RAISE["up"] + X * RAISE["x"]
            cam = cam_frame(O, X, yc, zc)
        elif screen_h is not None:
            # framed on the screen: level before his chest, the lens at the door's height
            B = P.H("spine_03")
            O = Vector((SCREEN_HOLD["x"], B.y, 0.0)) + FWD * SCREEN_HOLD["fwd"]
            O.z = screen_h - KIT["lens_axis_y"]
            cam = cam_frame(O, X, Z, FWD)
        elif overhead:
            # up over his head: the lens at `overhead` m, the camera pitched down to the eyes looking up at it
            a = math.radians(OVERHEAD["pitch"])
            zc = (FWD * math.cos(a) - Z * math.sin(a)).normalized()
            yc = (Z * math.cos(a) + FWD * math.sin(a)).normalized()
            O = Vector((E.x, E.y, 0.0)) + FWD * OVERHEAD["fwd"]
            O.z = overhead - (yc * KIT["lens_axis_y"] + zc * (KIT["lens_spec"]["front"][2] - 0.03)).z
            cam = cam_frame(O, X, yc, zc)
        else:
            cam = cam_frame(E + FWD * KIT["eye_back"], X, Z, FWD)
    elif cam is None:
        E = P.eye()
        cam = cam_frame(E + FWD * KIT["eye_back"], X, Z, FWD)
    # ---- where he looks, when it is at the camera's screen: in hand, lowered to look at it; at the tripod, stood
    # back from it (Abisko), crouched over it (Hallstatt), or stood up off it and looking down to it (`look`)
    if (kit == "hand" and (rz or screen_h is not None)) or (kit == "tripod" and (lk or (stance in ("back", "crouch") and not rz))):
        look_at(P, on_cam(cam, SCREEN_AT))
    if kit == "hand" and overhead and not rz:
        # (the camera placed: his upper back arched under it, unless `shift` has pinned the chest where the pose had
        # it, and his head back until his eyes are on its screen)
        if pin is None:
            P.turn("spine_02", X, -OVERHEAD["arch"] * 0.4)
            P.turn("spine_03", X, -OVERHEAD["arch"] * 0.6)
        look_at(P, on_cam(cam, SCREEN_AT), up=OVERHEAD["look"], turn=False)
    if tn:
        upn = (P.M("neck_01").to_3x3() @ Y).normalized()
        P.turn("neck_01", upn, 0.5 * 0.4)
        uph = (P.M("head").to_3x3() @ Y).normalized()
        P.turn("head", uph, 0.5 * 0.6)
    # ---- the shoulders: let down off the neck; the right one up and forward a little to the camera (both up under
    # a camera held high)
    P.turn("clavicle_r", FWD, SHOULDER_DROP)
    P.turn("clavicle_l", FWD, -SHOULDER_DROP)
    if kit == "hand" and overhead and not rz:
        P.turn("clavicle_r", FWD, -OVERHEAD["shrug"])
        P.turn("clavicle_l", FWD, OVERHEAD["shrug"])
    hands_off = kit == "tripod" and (rz or stance == "back")
    if not hands_off and not crouch:
        P.turn("clavicle_r", FWD, -0.08)
        P.turn("clavicle_r", Z, -0.12)
        P.turn("clavicle_l", Z, 0.08)
    if not arms:
        return cam, {}
    if hands_off:
        errs = relax_arms(P, RELAX["out_puffy"] if PUFFY_ON else RELAX["out"])
        errs["shutter"] = 0.0
        return cam, errs
    if crouch:
        # the left forearm on its knee; the right hand on the grip where it reaches, else on its knee too
        errs = {"l": hand_on_knee(P, "l")}
        hd = HANDS["r"]
        d = cam["x"] * hd["d"][0] + cam["y"] * hd["d"][1] + cam["z"] * hd["d"][2]
        n = cam["x"] * hd["n"][0] + cam["y"] * hd["n"][1] + cam["z"] * hd["n"][2]
        saved = {b.name: b.matrix_basis.copy() for b in P.pb}
        e = P.hand_to("r", on_cam(cam, KIT["grip"]), d, n, hd["curls"], hd["thumb"], Vector(POLES["low"]["r"]))
        if e[0] > CROUCH["reach"]:
            for b in P.pb:
                b.matrix_basis = saved[b.name]
            P.up()
            errs["r"] = hand_on_knee(P, "r")
            errs["shutter"] = 0.0
        else:
            errs["r"] = e
            errs["shutter"] = P.index_to("r", on_cam(cam, KIT["shutter"]))
        return cam, errs
    # ---- the arms: the palms on the grip and under the lens
    poles = dict(POLES[kit])
    if kit == "hand" and (rz or screen_h is not None):
        poles = POLES["low"]
    if kit == "hand" and overhead and not rz:
        poles = POLES["over"]

    errs = {}
    for s, anchor in (("r", "grip"), ("l", "support")):
        hd = HANDS[s]
        dc, nc = hd["d"], hd["n"]
        d = cam["x"] * dc[0] + cam["y"] * dc[1] + cam["z"] * dc[2]
        n = cam["x"] * nc[0] + cam["y"] * nc[1] + cam["z"] * nc[2]
        pole = Vector(poles[s])
        errs[s] = P.hand_to(s, on_cam(cam, KIT[anchor]), d, n, hd["curls"], hd["thumb"], pole)
    errs["shutter"] = P.index_to("r", on_cam(cam, KIT["shutter"]))
    if kit == "hand" and overhead and not rz and OVERHEAD.get("thumb"):
        errs["thumb"] = P.thumb_to("r", cam, OVERHEAD["thumb"])
    return cam, errs


# ---------------------------------------------------------------- Abisko's story (abisko/jack-sled.ts)
# Jack, October 8: "the dog sled pulls up near that location. I get up, quickly walk to that spot or get off the sled,
# and then snap the photo ... If I got off of the dog sled, that would be pretty cool because it would tie together
# those elements". The poses the island blends between (morph targets: jack-sled.ts sets their weights, his body's
# place and the kit's):
#   sit     in the basket as the sled's own seated Jack sits (abisko/dogs-sled.ts: his hips on the reindeer skin
#           0.597 m over the ice, his legs out along the bag, his heels on it 0.8 m ahead), the camera at his eye on the
#           folded tripod, whose feet stand on the skin between his knees; his hips `back` behind the file's origin
#   perch   turned out over the basket's side and sat on its edge, his feet on the ice, his right hand on the camera
#           of the folded tripod stood beside him, the left on his knee
#   rise    half up from it, leaning over his feet, his hands where they were
#   carry   stood, the folded tripod upright in his right hand before his hip, the camera on top, the left arm easy;
#           walk0..walk3 from it (offsets from carry): the left heel down, the right leg passing, the right heel down,
#           the left passing (a 0.56 m stride, the feet's lift and pitch, the left arm's swing; the legs and that arm alone move)
#   stoop   bent over the folded tripod stood before him, the left hand on the camera, the right on its legs (standing
#           it up and opening them), his feet where `frame` has them, so he straightens as its legs run out
#   frame   at the camera on its open legs, his hands on it, looking at its screen (live view)
# Each pose's camera frame is in the file's extras (camera[<pose>]), so the kit goes with his hands.
STORY = dict(
    sit=dict(hips=0.597, back=0.25, heel=(0.80, 0.70), knee_w=0.2, tilt=-0.25, spine=(0.18, 0.12, 0.08), toes=-1.15, up=0.3),
    perch=dict(hips=0.56, back=0.42, tilt=-0.1, spine=(0.12, 0.08, 0.05), feet_w=0.13, bow=0.25, kit=(-0.36, -0.08)),
    rise=dict(hips=0.74, back=0.2, tilt=0.35, spine=(0.18, 0.12, 0.08), feet_w=0.13, bow=0.0),
    carry=dict(palm=(-0.285, -0.22, 0.95), feet_w=0.105, toe_out=0.12, bow=0.15),
    walk=dict(stride=0.56, lift=0.075, bob=0.0, swing=0.22),
    stoop=dict(back=0.14, down=0.3, tilt=0.4, spine=(0.2, 0.12, 0.08), right_h=0.45),
    frame=dict(ahead=0.27),
    # the camera's origin over the feet of the folded tripod (photographer.ts `tripod.folded`, measured)
    folded=0.79,
)
STORY_MOTIONS = (("sit", {"story": "sit"}, "base"), ("perch", {"story": "perch"}, "base"), ("rise", {"story": "rise"}, "base"),
                 ("carry", {"story": "carry"}, "base")) + tuple((f"walk{k}", {"story": f"walk{k}"}, "carry") for k in range(4)) + (
                 ("stoop", {"story": "stoop"}, "base"), ("frame", {"story": "frame"}, "base"))
# ---------------------------------------------------------------- Wyoming's ride (wyoming/jack-ride.ts)
# Jack, November 7: "the horses should come along, I should get off the horse, take the picture, and then the horses
# maybe stop there". The poses the island blends between as he gets off his horse at its halt (morph targets, each
# from the pose), all in one frame beside the horse (Blender: x his left, -y ahead, z up; the origin on the ground
# where `raise` stands him, the horse's middle `D` to his right, its back along -y): the near (left) side, as a
# rider gets off. The island blends each pose into the next in a straight line (jack-ride.ts KEYS), so the keys are
# close enough together that the lines between them keep his right leg clear of the horse and read as one swing.
#   astride  in the saddle: his hips over the seat (`hips`, the hip joints' middle: the riders' figure's, 0.08 m over
#            the seat, wyoming_riders.py), the thighs round the barrel, the knees out by it, the balls of his feet on
#            the stirrups' treads (riders.bin's, measured on its saddle), the camera in both hands before his belly
#   lift     stood up in the near stirrup, its leg straight under him, leaning in over the saddle, his left hand on
#            the mane before the horn and his right on the horn, the right foot out of its stirrup and lifted back
#            behind the far one, its knee bent; the camera let go onto its strap, against his chest
#   over     the right leg at the top of its swing back over the croup, the knee bent and the foot high over the
#            horse's quarters, his body low over the saddle and turning to it, his weight on the near stirrup
#   reach    the leg come over to the near side and reaching down beside the left, straight, its toe down, his hips
#            let down off the stirrup's bent leg, facing the saddle, his hands where they were
#   down     the right foot on the ground beside the horse, the left come out of the stirrup as it lands (its knee
#            under his hip), still facing the saddle with his hands on it
# then `raise` (stood, the camera lowered before his chest), and walk0..walk3 from `raise` (offsets from it, as
# Abisko's from `carry`): the left heel down, the right leg passing, the right heel down, the left passing.
# (November 7, the proxy review of the first build: its `down`, the left knee level with his hip at the horse's
# shoulder, read as climbing on, and its `over` had the right leg out straight behind him.) Turned toward the horse by
# `yaw` (rad, to his right), the hips' tilt and the spine's bend about his own across. The frame's place on the horse
# at the halt (its seat's point against `hips`) is the island's (jack-ride.ts); the file's extras carry `ride`.
RIDE = dict(
    D=0.62,
    hips=(-0.62, 0.0, 1.52),
    # the stirrups' treads (riders.bin: near (0.282, 0.72, 0.206), far (-0.259, 0.767, 0.174) in the horse's frame,
    # its seat's point about 0.25 ahead of its middle) as his ankles over them: 0.13 m behind the ball, 0.07 over it
    ankle=dict(l=(0.282, 0.17, 0.79), r=(-0.259, 0.20, 0.84)),
    astride=dict(tilt=-0.06, spine=(0.02, 0.02, 0.0), knee=dict(l=(0.37, -0.23, 1.21), r=(-0.37, -0.23, 1.21)), bow=0.12),
    # each: hips, yaw, tilt, spine, bow (the head's, about his across); r / l: the ankle ("stir": in the near stirrup),
    # its knee's pole (frame), the foot's pitch (toe down +) and its turn as a share of the yaw
    lift=dict(hips=(-0.45, 0.12, 1.66), yaw=-0.2, tilt=0.45, spine=(0.12, 0.08, 0.04), bow=0.3,
              l=("stir", (0.3, -1.0, 0.1), -0.1, 0.5), r=((-0.86, 0.48, 1.42), (-0.3, 0.3, -1.0), 0.6, 1.0)),
    # (swing and clear, November 7 evening, the follow-up "the dismount reads linear close up": the morph targets
    # blend in straight lines, so from lift to over and from over to reach the right foot went along chords, the second
    # through the croup's edge; a key at each arc's middle, the rest of the body halfway, puts it on the arc)
    swing=dict(hips=(-0.41, 0.12, 1.66), yaw=-0.45, tilt=0.45, spine=(0.12, 0.08, 0.04), bow=0.33,
               l=("stir", (0.25, -1.0, 0.15), -0.1, 0.5), r=((-0.76, 0.74, 1.74), (0.0, 0.45, -0.95), 0.6, 1.0)),
    over=dict(hips=(-0.38, 0.12, 1.64), yaw=-0.7, tilt=0.45, spine=(0.12, 0.08, 0.04), bow=0.35,
              l=("stir", (0.2, -1.0, 0.2), -0.1, 0.5), r=((-0.48, 0.76, 1.84), (0.3, 0.5, -0.8), 0.6, 1.0)),
    clear=dict(hips=(-0.30, 0.13, 1.56), yaw=-0.88, tilt=0.36, spine=(0.10, 0.065, 0.035), bow=0.4,
               l=("stir", (-0.15, -1.0, 0.1), -0.1, 0.5), r=((-0.15, 0.64, 1.40), (-0.25, 0.0, -0.4), 0.55, 1.0)),
    reach=dict(hips=(-0.20, 0.14, 1.42), yaw=-1.05, tilt=0.25, spine=(0.08, 0.05, 0.03), bow=0.45,
               l=("stir", (-0.5, -1.0, 0.0), -0.1, 0.5), r=((-0.03, 0.34, 0.58), (-0.8, -0.5, 0.1), 0.5, 1.0)),
    down=dict(hips=(-0.13, 0.12, 0.93), yaw=-1.0, tilt=0.12, spine=(0.06, 0.04, 0.02), bow=0.25,
              l=((-0.22, -0.02, 0.26), (-0.8, -0.6, -0.1), 0.45, 1.0), r=((-0.08, 0.18, None), (-0.8, -0.5, 0.1), 0.0, 1.0)),
    # where his hands are from `lift` to `down`: the horn's top (riders.bin: (0, 1.57, 0.35)) and the mane on the
    # near side of the withers before it, in the frame
    horn=(-0.62, -0.10, 1.585),
    mane=(-0.57, -0.40, 1.52),
    # the camera let go onto its strap: its back against his chest `chest` m under the sternum's front, the lens down
    # `hang` degrees
    hang=62, chest=0.17,
)
RIDE_MOTIONS = tuple((m, {"ride": m}, "base") for m in ("astride", "lift", "swing", "over", "clear", "reach", "down")) + tuple(
    (f"walk{k}", {"raise": 1, "walk": k}, "raise") for k in range(4))


def ride_feet(k, half=0.28, lift=0.075):
    """the walk's key k for each foot: (y along the way, up, pitch) (Abisko's story walk, STORY walk)"""
    lead, trail = ("l", "r") if k in (0, 3) else ("r", "l")
    if k in (0, 2):
        return {lead: (-half, 0.012, -0.25), trail: (half, 0.05, 0.45)}
    plant, free = ("l", "r") if k == 1 else ("r", "l")
    return {plant: (0.03, 0.0, 0.0), free: (-0.03, lift, 0.25)}


def arms_on_camera(P, cam, poles, sides="rl"):
    errs = {}
    for s, anchor in (("r", "grip"), ("l", "support")):
        if s not in sides:
            continue
        hd = HANDS[s]
        d = cam["x"] * hd["d"][0] + cam["y"] * hd["d"][1] + cam["z"] * hd["d"][2]
        n = cam["x"] * hd["n"][0] + cam["y"] * hd["n"][1] + cam["z"] * hd["n"][2]
        errs[s] = P.hand_to(s, on_cam(cam, KIT[anchor]), d, n, hd["curls"], hd["thumb"], Vector(poles[s]))
    errs["shutter"] = P.index_to("r", on_cam(cam, KIT["shutter"]))
    return errs


def chest_front(P):
    """the front of his clothed chest on his middle, at rest (world), `RIDE['chest']` under the sternum's top: the
    frontmost point of the suit (else the body) within 3 cm of his middle at that height (cached on the poser)"""
    if getattr(P, "_chest", None) is None:
        top = P.rest["neck_01"].translation
        zc = top.z - RIDE["chest"]
        dg = bpy.context.evaluated_depsgraph_get()
        best = None
        for key in ("suit", "body"):
            o = P.parts.get(key)
            if o is None:
                continue
            ev = o.evaluated_get(dg)
            me = ev.to_mesh()
            V = np.array([tuple(o.matrix_world @ v.co) for v in me.vertices])
            ev.to_mesh_clear()
            m = (np.abs(V[:, 0] - top.x) < 0.03) & (np.abs(V[:, 2] - zc) < 0.02)
            if m.any():
                y = V[m, 1].min()
                best = y if best is None else min(best, y)
        P._chest = Vector((top.x, best if best is not None else top.y - 0.12, zc))
    return P._chest


def ride_pose(P, name):
    """one of Wyoming's ride poses (RIDE); returns the camera's frame (Blender) and the hands' errors"""
    chest0 = chest_front(P)
    P.reset()
    R = RIDE
    S = R[name]
    hx = (P.rest["thigh_l"].translation + P.rest["thigh_r"].translation) / 2
    hips = Vector(S.get("hips", R["hips"]))
    P.move("pelvis", tuple(hips - hx))
    yaw = S.get("yaw", 0.0)
    Ry = Matrix.Rotation(yaw, 3, Z)
    across = Ry @ X
    if yaw:
        P.turn("pelvis", Z, yaw)
    P.turn("pelvis", across, S["tilt"])
    for n, k in zip(("spine_01", "spine_02", "spine_03"), S["spine"]):
        P.turn(n, across, k)
    D = R["D"]
    stir = {s: Vector((v[0] - D, v[1], v[2])) for s, v in R["ankle"].items()}
    rz = lambda s: P.rest[f"foot_{s}"].translation.z
    if name == "astride":
        ank = {s: tuple(stir[s]) for s in "rl"}
        poles = {s: tuple(Vector((S["knee"][s][0] - D, S["knee"][s][1], S["knee"][s][2])) - hips) for s in "rl"}
        rot = {s: Matrix.Rotation((1 if s == "l" else -1) * 0.35, 3, Z) @ Matrix.Rotation(-0.15, 3, X) for s in "rl"}
    else:
        ank, poles, rot = {}, {}, {}
        for s in "rl":
            at, pole, pitch, share = S[s]
            if at == "stir":
                at = stir[s]
            at = Vector((at[0], at[1], rz(s) if at[2] is None else at[2]))
            ank[s] = tuple(at)
            poles[s] = pole
            rot[s] = Matrix.Rotation(yaw * share, 3, Z) @ Matrix.Rotation(pitch, 3, X)
    story_legs(P, ank, poles, rot)
    # the head: turned with him, bowed about his across
    P.orient("neck_01", P.M("neck_01").to_3x3(), Ry @ Matrix.Rotation(S["bow"] * 0.4, 3, X) @ P.rest["neck_01"].to_3x3())
    P.orient("head", P.M("head").to_3x3(), Ry @ Matrix.Rotation(S["bow"], 3, X) @ P.rest["head"].to_3x3())
    story_shoulders(P)
    errs = {}
    if name == "astride":
        a = math.radians(RAISE["pitch"])
        zc = (FWD * math.cos(a) - Z * math.sin(a)).normalized()
        yc = (Z * math.cos(a) + FWD * math.sin(a)).normalized()
        B = P.H("spine_02")
        O = Vector((B.x, B.y, B.z)) + FWD * (RAISE["fwd"] - 0.04) + Z * (RAISE["up"] - 0.06) + X * RAISE["x"]
        cam = cam_frame(O, X, yc, zc)
        errs.update(arms_on_camera(P, cam, POLES["low"]))
        return cam, errs
    # the camera on its strap against his chest (the chest's front at rest carried by spine_03), the lens down
    R3 = P.M("spine_03").to_3x3() @ P.rest["spine_03"].to_3x3().inverted()
    C = P.H("spine_03") + R3 @ (chest0 - P.rest["spine_03"].translation)
    f, u = (R3 @ FWD).normalized(), (R3 @ Z).normalized()
    a = math.radians(R["hang"])
    zc = (f * math.cos(a) - u * math.sin(a)).normalized()
    yc = (u * math.cos(a) + f * math.sin(a)).normalized()
    xc = yc.cross(zc)
    # (its back's lower edge, 7 cm under the eyepiece, on the cloth; the eyepiece stood off it by the tilt)
    O = C + f * 0.008 + yc * 0.07
    cam = cam_frame(O, xc, yc, zc)
    # his hands on the saddle: the left on the mane, the right on the horn
    fw = Ry @ FWD
    side = fw.cross(Z).normalized()
    errs["r"] = palm_on(P, "r", Vector(R["horn"]), (fw * 0.9 + side * 0.2).normalized(), side * 0.8 - Z * 0.6 - fw * 0.2)
    errs["l"] = palm_on(P, "l", Vector(R["mane"]), (fw * 0.6 + side * 0.8).normalized(), -side * 0.8 - Z * 0.6 - fw * 0.2)
    errs["shutter"] = 0.0
    return cam, errs


WRAP = dict(index=(1.0, 1.15, 0.8), middle=(1.05, 1.2, 0.8), ring=(1.1, 1.2, 0.8), pinky=(1.15, 1.2, 0.75))
FLAT = dict(index=(0.25, 0.3, 0.2), middle=(0.25, 0.3, 0.2), ring=(0.3, 0.3, 0.2), pinky=(0.35, 0.3, 0.2))


def pitch_of(cam):
    return math.asin(max(-1.0, min(1.0, cam["z"].z)))


def kit_frame(col, z0, a, fwd=FWD):
    """the camera on the folded tripod stood upright, its column's axis through `col` (Blender x, y), the camera's
    origin `z0` over the ground, facing `fwd` pitched up `a` as on its head"""
    f = Vector((fwd.x, fwd.y, 0.0)).normalized()
    zc = (f * math.cos(a) + Z * math.sin(a)).normalized()
    yc = (Z * math.cos(a) - f * math.sin(a)).normalized()
    xc = yc.cross(zc)
    s = KIT["socket"]
    off = xc * s[0] + yc * s[1] + zc * s[2]
    return cam_frame(Vector((col[0] - off.x, col[1] - off.y, z0)), xc, yc, zc)


def column_of(cam):
    """where the tripod's column stands under a camera frame (Blender x, y), and its socket's height"""
    s = on_cam(cam, KIT["socket"])
    return (s.x, s.y), s.z


def story_legs(P, ankles, poles, rot):
    for s in "rl":
        P.two_bone(f"thigh_{s}", f"calf_{s}", f"foot_{s}", Vector(ankles[s]), Vector(poles[s]))
        R0 = P.rest[f"foot_{s}"].to_3x3()
        P.orient(f"foot_{s}", P.M(f"foot_{s}").to_3x3(), rot[s] @ R0)


def story_body(P, hips_at, tilt, spine):
    """the hips' joints' middle to `hips_at` (Blender y, z), the pelvis tipped forward `tilt`, the spine bent forward"""
    hy = (P.rest["thigh_l"].translation.y + P.rest["thigh_r"].translation.y) / 2
    hz = (P.rest["thigh_l"].translation.z + P.rest["thigh_r"].translation.z) / 2
    P.move("pelvis", (0.0, hips_at[0] - hy, hips_at[1] - hz))
    P.turn("pelvis", X, tilt)
    for n, k in zip(("spine_01", "spine_02", "spine_03"), spine):
        P.turn(n, X, k)


def story_head(P, bow):
    P.orient("neck_01", P.M("neck_01").to_3x3(), Matrix.Rotation(bow * 0.4, 3, X) @ P.rest["neck_01"].to_3x3())
    P.orient("head", P.M("head").to_3x3(), Matrix.Rotation(bow, 3, X) @ P.rest["head"].to_3x3())


def story_shoulders(P):
    P.turn("clavicle_r", FWD, SHOULDER_DROP)
    P.turn("clavicle_l", FWD, -SHOULDER_DROP)


def flat_feet(w, toe_out, at=None, up=None, pitch=None):
    at, up, pitch = at or {}, up or {}, pitch or {}
    ank, rot = {}, {}
    for s in "rl":
        sg = 1.0 if s == "l" else -1.0
        ank[s] = (sg * w, at.get(s, 0.0), up.get(s, 0.0))
        rot[s] = Matrix.Rotation(sg * toe_out, 3, Z) @ Matrix.Rotation(pitch.get(s, 0.0), 3, X)
    return ank, rot


def grip_pole(P, s, axis_pt, n, d, pole):
    """his hand round a vertical pole: the palm's surface beside its axis, facing it (n), the hand along d"""
    n = Vector(n).normalized()
    return P.hand_to(s, Vector(axis_pt) - n * 0.028, d, n, WRAP, (0.6, 0.5, 0.3), Vector(pole))


def palm_on(P, s, at, d, pole):
    """his hand laid flat on top of something at `at`, the palm down"""
    return P.hand_to(s, Vector(at) + Z * 0.004, d, -Z, FLAT, (0.25, 0.3, 0.2), Vector(pole))


def story_pose(P, name, cam0):
    """one of Abisko's story poses (STORY); returns the camera's frame (Blender) and the hands' errors"""
    P.reset()
    a = pitch_of(cam0)
    rz = lambda s: P.rest[f"foot_{s}"].translation.z
    errs = {}
    if name == "sit":
        S = STORY["sit"]
        story_body(P, (S["back"], S["hips"]), S["tilt"], S["spine"])
        ank, poles, rot = {}, {}, {}
        for s in "rl":
            sg = 1.0 if s == "l" else -1.0
            ank[s] = (sg * S["knee_w"], S["back"] - S["heel"][0], S["heel"][1])
            poles[s] = (sg * 0.25, 0.0, 1.0)
            rot[s] = Matrix.Rotation(sg * 0.25, 3, Z) @ Matrix.Rotation(S["toes"], 3, X)
        story_legs(P, ank, poles, rot)
        story_head(P, -S["up"])
        story_shoulders(P)
        E = P.eye()
        zc = (FWD * math.cos(a) + Z * math.sin(a)).normalized()
        yc = (Z * math.cos(a) - FWD * math.sin(a)).normalized()
        cam = cam_frame(E + zc * KIT["eye_back"], yc.cross(zc), yc, zc)
        for s, anchor in (("r", "grip"), ("l", "support")):
            hd = HANDS[s]
            d = cam["x"] * hd["d"][0] + cam["y"] * hd["d"][1] + cam["z"] * hd["d"][2]
            n = cam["x"] * hd["n"][0] + cam["y"] * hd["n"][1] + cam["z"] * hd["n"][2]
            errs[s] = P.hand_to(s, on_cam(cam, KIT[anchor]), d, n, hd["curls"], hd["thumb"], Vector(POLES["hand"][s]))
        errs["shutter"] = P.index_to("r", on_cam(cam, KIT["shutter"]))
        return cam, errs
    if name in ("perch", "rise"):
        S = STORY[name]
        story_body(P, (S["back"], S["hips"]), S["tilt"], S["spine"])
        ank, rot = flat_feet(STORY["perch"]["feet_w"], 0.2)
        ank = {s: (v[0], v[1], v[2] + rz(s)) for s, v in ank.items()}
        story_legs(P, ank, {s: tuple(FWD + Z * 0.3 + X * (0.2 if s == "l" else -0.2)) for s in "rl"}, rot)
        story_head(P, S["bow"])
        story_shoulders(P)
        cam = kit_frame(STORY["perch"]["kit"], STORY["folded"], a)
        errs["r"] = palm_on(P, "r", on_cam(cam, (-0.014, 0.06, 0.03)), FWD, (-1.0, 0.4, -0.3))
        errs["l"] = hand_on_knee(P, "l")
        errs["shutter"] = 0.0
        return cam, errs
    if name == "carry" or name.startswith("walk"):
        S, W = STORY["carry"], STORY["walk"]
        k = int(name[4:]) if name.startswith("walk") else None
        half = W["stride"] / 2
        at, up, pitch, bob, swing = {}, {}, {}, 0.0, 0.0
        if k is not None:
            # (the leading foot's heel down, toes up; the trailing foot's toes on the ground, heel up; or one foot
            # flat under him and the other passing it, lifted, its knee forward)
            lead, trail = ("l", "r") if k in (0, 3) else ("r", "l")
            if k in (0, 2):
                at = {lead: -half, trail: half}
                up = {lead: 0.012, trail: 0.05}
                pitch = {lead: -0.25, trail: 0.45}
                bob = -W["bob"]
                swing = 1.0 if lead == "r" else -1.0
            else:
                plant, free = ("l", "r") if k == 1 else ("r", "l")
                at = {plant: 0.03, free: -0.03}
                up = {free: W["lift"]}
                pitch = {free: 0.25}
                bob = W["bob"] * 0.6
        P.move("pelvis", (0.0, 0.0, bob))
        ank, rot = flat_feet(S["feet_w"], S["toe_out"], at, up, pitch)
        ank = {s: (v[0], v[1], v[2] + rz(s)) for s, v in ank.items()}
        story_legs(P, ank, {s: tuple(FWD + X * (0.15 if s == "l" else -0.15)) for s in "rl"}, rot)
        story_head(P, S["bow"])
        story_shoulders(P)
        errs.update(relax_arms(P, RELAX["out_puffy"] if PUFFY_ON else RELAX["out"]))
        if swing:
            P.turn("upperarm_l", X, -swing * W["swing"])
        palm = Vector(S["palm"])
        n = (X * 0.95 + FWD * 0.1).normalized()
        axis_pt = palm + n * 0.028
        errs["r"] = grip_pole(P, "r", axis_pt, n, (FWD * 0.95 - Z * 0.3).normalized(), (-0.35, 1.0, -0.6))
        cam = kit_frame((axis_pt.x, axis_pt.y), 0.0, a)
        (cx, cy), sz = column_of(cam)
        # (the camera's height: its socket 0.13 m over his grip on the legs' top)
        cam = kit_frame((axis_pt.x, axis_pt.y), axis_pt.z + 0.13 - (sz - cam["O"].z), a)
        errs["shutter"] = 0.0
        return cam, errs
    if name in ("stoop", "frame"):
        F = STORY["frame"]
        # (his eye standing, at rest: the camera's eyepiece `ahead` m before it at the placed camera's height)
        P.reset()
        E0 = P.eye()
        fcam = cam_frame(Vector((E0.x, E0.y, cam0["O"].z)) + FWD * F["ahead"], cam0["x"], cam0["y"], cam0["z"])
        if name == "frame":
            cam, errs = pose(P, "tripod", {"look": 1}, {}, fcam, stance=None)
            return cam, errs
        S = STORY["stoop"]
        col, _ = column_of(fcam)
        cam = kit_frame(col, STORY["folded"], a)
        P.reset()
        P.move("pelvis", (0.0, S["back"], -S["down"]))
        P.turn("pelvis", X, S["tilt"])
        for n_, k_ in zip(("spine_01", "spine_02", "spine_03"), S["spine"]):
            P.turn(n_, X, k_)
        for s in "rl":
            ax, ay = FEET["ankle"][s]
            A = Vector((ax, ay, rz(s)))
            P.two_bone(f"thigh_{s}", f"calf_{s}", f"foot_{s}", A, FWD + Vector((0.3 if s == "l" else -0.3, 0, 0)))
            R0 = P.rest[f"foot_{s}"].to_3x3()
            yaw = FEET["toe_out"][s] * (1 if s == "l" else -1)
            P.orient(f"foot_{s}", P.M(f"foot_{s}").to_3x3(), Matrix.Rotation(yaw, 3, Z) @ R0)
        story_head(P, 0.0)
        look_at(P, on_cam(cam, (0.0, -0.02, 0.05)))
        story_shoulders(P)
        errs["l"] = palm_on(P, "l", on_cam(cam, (-0.014, 0.06, 0.03)), (FWD * 0.7 - X * 0.3).normalized(), (1.0, 0.3, -0.4))
        errs["r"] = grip_pole(P, "r", Vector((col[0], col[1], S["right_h"])), FWD, (X + Z * -0.25).normalized(), (-1.0, 0.5, -0.2))
        errs["shutter"] = 0.0
        return cam, errs
    raise ValueError(name)


# ---------------------------------------------------------------- textures and classes
def image_px(path_or_img, size=None):
    """an image as a float array (h, w, 4), rows from the bottom (Blender's), box-filtered down to `size`"""
    if isinstance(path_or_img, str):
        im = bpy.data.images.load(path_or_img, check_existing=True)
        im.colorspace_settings.name = "Non-Color"
    else:
        im = path_or_img  # (a generated image: setting its colour space would regenerate it blank)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    if size and size < w:
        f = w // size
        px = px.reshape(h // f, f, w // f, f, 4).mean(axis=(1, 3))
    return px


def tex_of(o, word="diffuse"):
    """the file of the object's MakeHuman material's image whose name has `word`"""
    for m in o.data.materials:
        if m and m.node_tree:
            for nd in m.node_tree.nodes:
                if nd.type == "TEX_IMAGE" and nd.image and word in nd.image.name.lower():
                    return bpy.path.abspath(nd.image.filepath)
    return None


def uv_islands(me):
    """each face's UV island (faces joined across edges whose two sides have the same UVs)"""
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    parent = list(range(len(bm.faces)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for e in bm.edges:
        lf = e.link_loops
        if len(lf) != 2:
            continue
        l1, l2 = lf
        # (the two loops run the edge in opposite directions)
        a1, b1 = l1[uvl].uv, l1.link_loop_next[uvl].uv
        a2, b2 = l2.link_loop_next[uvl].uv, l2[uvl].uv
        if (a1 - a2).length < 1e-5 and (b1 - b2).length < 1e-5:
            ra, rb = find(l1.face.index), find(l2.face.index)
            if ra != rb:
                parent[ra] = rb
    isl = np.array([find(f.index) for f in bm.faces])
    bm.free()
    return isl


def face_stats(me, names, px):
    """per face: mean weight on the legs' bones, mean colour of the texture at its corners and centre, height"""
    nv = len(me.vertices)
    legs = np.zeros(nv)
    li = [i for i, g in enumerate(names) if g.startswith(("thigh", "calf", "foot", "ball"))]
    for v in me.vertices:
        legs[v.index] = sum(g.weight for g in v.groups if g.group in li)
    uvl = me.uv_layers.active.data
    h, w = px.shape[:2]
    L, C, Zs = [], [], []
    for p in me.polygons:
        vs = list(p.vertices)
        L.append(legs[vs].mean())
        uv = np.array([tuple(uvl[k].uv) for k in p.loop_indices])
        pts = np.vstack([uv, uv.mean(0)[None]])
        x = np.clip((pts[:, 0] % 1.0) * w, 0, w - 1).astype(int)
        y = np.clip((pts[:, 1] % 1.0) * h, 0, h - 1).astype(int)
        C.append(px[y, x, :3].mean(0))
        Zs.append(np.mean([me.vertices[k].co.z for k in vs]))
    return np.array(L), np.array(C), np.array(Zs)


def srgb_lin(c):
    c = np.asarray(c, np.float64)
    c = c / 255.0 if c.max() > 1.0 else c
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


LUMW = np.array([0.2126, 0.7152, 0.0722])


def blur(a, r):
    """a box blur of radius r (pixels) run three times (about a Gaussian), wrapping"""
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.concatenate([np.take(a, range(-r - 1, 0), axis=ax), a, np.take(a, range(0, r), axis=ax)], axis=ax), axis=ax)
            n = a.shape[ax]
            hi = np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=ax)
            lo = np.take(c, range(0, n), axis=ax)
            a = (hi - lo) / (2 * r + 1)
    return a


def raster(px_shape, tris_uv, values, out, fill=None):
    """write values[i] into `out` over every pixel inside UV triangle i (out: (h, w) array); fill() may give
    per-pixel values: fill(i, bary (k, 3), ys, xs)"""
    h, w = px_shape
    for i, t in enumerate(tris_uv):
        P = np.array(t) * [w, h]
        x0, y0 = np.floor(P.min(0)).astype(int)
        x1, y1 = np.ceil(P.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0:
            continue
        ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        ys, xs = ys.ravel(), xs.ravel()
        q = np.stack([xs + 0.5, ys + 0.5], 1)
        a, b, c = P
        T = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
        det = np.linalg.det(T)
        if abs(det) < 1e-12:
            continue
        lam = np.linalg.solve(T, (q - a).T).T
        bary = np.column_stack([1 - lam.sum(1), lam])
        inside = (bary >= -0.02).all(1)
        if not inside.any():
            continue
        if fill is None:
            out[ys[inside], xs[inside]] = values[i]
        else:
            fill(i, bary[inside], ys[inside], xs[inside])


def face_tris(me, layer=None):
    """the mesh's faces as triangles: (face index, three loop indices) per triangle"""
    me.calc_loop_triangles()
    return [(t.polygon_index, tuple(t.loops)) for t in me.loop_triangles]


def class_map(me, isl_class, size):
    """a (size, size) image of each pixel's class index, by the faces' UVs"""
    uvl = me.uv_layers.active.data
    out = np.full((size, size), -1, np.int16)
    tris, vals = [], []
    for f, loops in face_tris(me):
        tris.append([tuple(uvl[k].uv) for k in loops])
        vals.append(isl_class[f])
    raster((size, size), tris, vals, out)
    return out


def dilate(rgb, valid):
    """the pixels outside `valid` filled from the nearest valid ones (blurs of growing radius, each filling what
    it reaches): a texture's islands carried past their edges, so filtering and mips across a seam take the island's
    own colour (November 6: blue specks of the jeans the chinos were recoloured from, along their seams)"""
    out = rgb.copy()
    filled = valid.copy()
    for r in (1, 2, 4, 8, 16, 32, 64, 128):
        if filled.all():
            break
        num = blur(out * filled[..., None], r)
        den = blur(filled.astype(np.float64), r)
        new = (~filled) & (den > 1e-4)
        out[new] = num[new] / den[new][:, None]
        filled |= new
    return out


# the cloth's recolouring: `tint` keeps the weave and the folds, the wash (a source's broad light and dark: denim's
# fades, a print's ghost) at TINT_WASH of its contrast; `plain` is the colour over a fine weave WEAVE deep (the
# folds come from the garment's AO map); the AO map at AO_MAP of its depth
TINT_WASH, AO_MAP, WEAVE = 0.55, 0.5, 0.008


def recolour(px, cls, rules, names, ao=None, ao_k=None):
    """px (h, w, 4) linear-ish texture (sRGB values as stored), cls (h, w) class index into names; rules
    {name: (mode, colour)}: keep, tint (the colour times the pixel's luminance over the class's mean: its weave and
    folds, its wash softened), plain (the colour times the weave alone: a pattern, print or wash taken out), flat
    (the colour alone, or the class's median where none is given: clay's and model's). The garment's fold map
    (`ao`) multiplied in at `ao_k`. The result carried past the islands' edges."""
    rgb = srgb_lin(px[..., :3])
    out = rgb.copy()
    lum = rgb @ LUMW
    r_hp = max(2, px.shape[0] // 256)
    for k, name in enumerate(names):
        mode, col = rules.get(name, ("keep", None))
        sel = cls == k
        if not sel.any() or mode == "keep":
            continue
        if mode == "flat":
            out[sel] = srgb_lin(col)[None] if col is not None else np.median(rgb[sel], axis=0)[None]
            continue
        m = np.median(lum[sel])
        # (each class's luminance carried past its own edge before any blur, so no other class's tone bleeds in)
        lk = dilate(np.repeat(lum[..., None], 3, -1), sel)[..., 0]
        if mode == "tint":
            lo = blur(lk, r_hp * 4)
            hp = np.clip(lk / np.maximum(lo, 1e-4), 0.6, 1.6)
            ratio = hp * np.clip(lo / max(m, 1e-4), 0.3, 2.5) ** TINT_WASH
            out[sel] = srgb_lin(col)[None] * np.clip(ratio[sel], 0.3, 2.0)[:, None]
        elif mode == "plain":
            # (the source's own luminance kept nothing but its wash, a print's ghost or its outline: a fine weave of
            # our own instead, a pixel or two across, `WEAVE` deep)
            rng = np.random.default_rng(k + 3)
            wv = rng.random(lum.shape)
            wv = (wv - wv.mean()) / max(wv.std(), 1e-6)
            hp = np.clip(1 + WEAVE * wv, 0.95, 1.05)
            out[sel] = srgb_lin(col)[None] * hp[sel][:, None]
    if ao is not None:
        out *= (1 - (AO_MAP if ao_k is None else ao_k) * (1 - ao))[..., None]
    if cls is not None and (cls >= 0).any() and not (cls >= 0).all():
        out = dilate(out, cls >= 0)
    return out


# ---------------------------------------------------------------- what he wears where (Jack's calls to change)
def _legs(s):
    return s["legw"] > 0.5


SPLITS = {
    # the jacket and the shirt under it by colour (the shirt's stripes are red on black); the jeans by their bones
    "male_casualsuit05": lambda s: "legs" if _legs(s) else ("shirt" if s["rgb"][0] > s["rgb"][1] + 0.04 else "jacket"),
    # the suit jacket and trousers dark, the shirt (and the tie on it, painted out) light
    "male_elegantsuit01": lambda s: "legs" if _legs(s) else ("shirt" if s["lum"] > 0.3 else "jacket"),
    "male_casualsuit03": lambda s: "legs" if _legs(s) else "shirt",
    "male_casualsuit06": lambda s: "legs" if _legs(s) else "shirt",
    "male_casualsuit01": lambda s: "legs" if _legs(s) else "shirt",
}
CLASSES = ("jacket", "shirt", "legs")
# a tucked shirt: its faces whose weight on the legs' bones is over the first, or within the second (m) of its
# lowest, are painted as the trousers
TUCK = {"male_elegantsuit01": (0.12, 0.14)}
# faces taken off a suit (none: the elegant suit's tie has no shirt under it, so it is painted out instead, its
# stripes to the plain shirt's colour: a placket)
DROP = {}

OUTFITS = {
    "sand-to-sea": dict(
        # (the spots work, November 6 afternoon: he stands on a level limestone ledge beside the cliff, the lens 0.86 m
        # over his feet, the tripod's feet lower: standing over the low camera, he watches its screen, tilted up)
        lens="30mm", kit="tripod", stance="back", stance_at=dict(ahead=0.6, side=0.0, pitch=0.0),
        # (the door's eye over the ledge he stands on, measured on the island, November 6: the spots' 0.86 was over
        # the ground beside it, and put the lens 7.4 cm over the door's eye)
        door_laf=0.786,
        suit="male_casualsuit05", shoes="shoes06",
        colours=dict(jacket=("tint", (40, 46, 58)), shirt=("plain", (128, 128, 126)), legs=("tint", (58, 74, 104))),
        words="Mallorca at dusk, 15 C and windy: a dark navy-charcoal casual jacket (MakeHuman male_casualsuit05's "
              "field jacket, recoloured) open over a plain grey T-shirt (its striped shirt, the stripes taken out), "
              "mid-blue jeans, navy sneakers (shoes06)"),
    "abisko": dict(
        lens="18-300", kit="tripod", stance="back",
        # (stood clear of the tripod: its lens 0.85 m ahead of his feet and 0.4 m to his left, pitched 19 degrees up as
        # the photograph looks, its screen toward him)
        stance_at=dict(ahead=0.85, side=0.4, pitch=19),
        # (the door's eye over the snow under him, measured on the island, November 6; the spots' 1.69 was 1.6 cm over)
        door_laf=1.674,
        # (the sled story's poses: STORY, jack-sled.ts)
        story=True,
        suit="male_casualsuit01", shoes="shoes03", hair=False, puffy=True, gloves=(22, 22, 24),
        # (stood up off the camera while the aurora runs, he looks up into it: the photograph looks 19 degrees up)
        look_up=-0.36,
        budget=dict(suit=900, puffy=6400),
        colours=dict(shirt=("plain", (20, 20, 22)), legs=("plain", (24, 24, 27))),
        words="Abisko at night, -15 C: the expedition suit he wore there (abisko-20250323-006), funlab117's hooded "
              "down jacket coloured royal blue over black with a black band across the chest, black forearms with a "
              "reflective band, the hood up; black trousers (MakeHuman male_casualsuit01's jeans, recoloured), black "
              "boots (shoes03), black gloves"),
    "high-places": dict(
        lens="30mm", kit="tripod", stance="crouch",
        # (the lead, November 6: the lens about 0.20 m over the lake and his feet on a landing 0.30 m over it, so
        # lensAboveFeet about -0.10; until photographer_spots.json has it, and `lensAhead`, these)
        stance_at=dict(laf=-0.10, laf_over=0.3, ahead=0.6, side=0.0),
        suit="male_casualsuit05", shoes="shoes03",
        # (a charcoal knit beanie on the April dawn, 8 C, in clay and model: his hair in plain)
        hat=dict(kind="beanie", colour=(56, 58, 63)), hat_styles=("clay", "model"),
        colours=dict(jacket=("keep", None), shirt=("tint", (92, 98, 112)), legs=("tint", (50, 62, 90)),
                     shoes=("tint", (62, 44, 32))),
        words="Hallstatt at 07:00, 8 C: an olive field jacket (MakeHuman male_casualsuit05's, as it comes) over a "
              "slate-blue striped shirt (its red stripes recoloured), dark jeans, dark brown boots (shoes03)"),
    "australia": dict(
        lens="30mm", kit="hand",
        # (the door's eye over the lookout's deck where he stands, measured on the island, November 6: 1.32 m over
        # the deck at the door (Jack: it stays), 1.22 over the raised part his feet are on, framing on the screen)
        door_laf=1.218,
        suit="male_casualsuit06", shoes="shoes05", socks=(222, 220, 214),
        colours=dict(shirt=("plain", (226, 224, 218)), legs=("plain", (176, 160, 132))),
        words="the Twelve Apostles, late summer, 22 C: a plain off-white T-shirt (MakeHuman male_casualsuit06's, "
              "its print taken out), stone-coloured chinos (its jeans, recoloured and the denim's wash taken out), "
              "white sneakers (shoes05)"),
    "holy-cities": dict(
        lens="18-300", kit="hand",
        # (the camera up in both hands before his forehead, at arm's length, the lens 13 degrees up as the photograph
        # looks, flat on his feet, his eyes up to its screen)
        overhead=dict(over=0.0, fwd=0.15, pitch=-13, tilt=0.1, shrug=0.2, tiptoe=0.0, arch=0.04, look=0.5,
                      # (his thumb on the camera's back: over its top plate it went into the prism, and the visit stops by it)
                      thumb=(-0.045, -0.012, 0.0),
                      poles=dict(r=(-0.75, -0.2, -0.7), l=(0.75, -0.2, -0.7))),
        suit="male_elegantsuit01", shoes="shoes04",
        colours=dict(jacket=("tint", (30, 38, 64)), shirt=("plain", (198, 216, 240)), legs=("tint", (54, 56, 62))),
        words="St Peter's Square, Palm Sunday 09:12, 15 C, before Mass: as in his headshot, a navy jacket over a "
              "light-blue shirt, no tie (MakeHuman male_elegantsuit01, recoloured; its tie painted to the shirt's colour), "
              "charcoal trousers, black shoes (shoes04)"),
    "wyoming": dict(
        lens="18-300", kit="hand",
        # (the door's eye over the bluff's top under him, measured on the island, November 6: the spots' 1.62 put his
        # lens 21 cm over it, the door's eye in his face)
        door_laf=1.495,
        # (his ride's poses, getting off his horse at its halt: RIDE, wyoming/jack-ride.ts)
        story="ride",
        suit="male_casualsuit03", shoes="shoes03",
        colours=dict(shirt=("plain", (96, 104, 88)), legs=("tint", (58, 72, 104)), shoes=("tint", (88, 58, 38))),
        words="the ranch near Jackson, August: as the rider Jack in wyoming/riders.ts (the same MakeHuman "
              "male_casualsuit03 and shoes03), a plain sage long-sleeved collared shirt (96, 104, 88), jeans "
              "(58, 72, 104), brown boots (88, 58, 38)"),
}
for _k, _o in OUTFITS.items():
    _o["suit"] = f"clothes/{_o['suit']}/{_o['suit']}.mhclo"
    _o["suit_name"] = os.path.basename(_o["suit"])[:-6]
    _o["shoes"] = f"clothes/{_o['shoes']}/{_o['shoes']}.mhclo"


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)




def body_rest(body):
    """the body's vertices as its shape keys stand, world frame, by the base mesh's own indices (no modifiers)"""
    mods = [(m, m.show_viewport) for m in body.modifiers]
    for m, _ in mods:
        m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(body.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    for m, on in mods:
        m.show_viewport = on
    me.transform(body.matrix_world)
    V = mesh_np(me)
    F = [list(p.vertices) for p in me.polygons]
    bpy.data.meshes.remove(me)
    return V, F


# ---------------------------------------------------------------- the textures each part bakes from
TEX = 1024           # the working size of every source texture
SKIN_TEX = 2048      # the skin's (MakeHuman's own size: the face is looked at from a metre)
ATLAS = 2048         # the figure's one texture
# his skin's albedo over the face, sRGB (light, a little olive: the headshot under its soft light, the light taken out)
FACE_TONE = (206, 158, 128)
BROW = (40, 30, 24)        # his brows, dark brown, sRGB
# THE STYLES (November 6, Jack of figure 3, his headshot laid on a fitted face and hair cards: "so unbelievably creepy
# ... big uncanny valley ... even if we make the face kind of less realistic and we don't make it look like me and it's
# more of a generic kind of version ... that's fine"; and of the first, a remeshed crowd figure: "low-res wax
# figurines"). Three looks from the one build, the same poses and shapes:
#   clay   a crafted figurine: matte flat colours under a soft baked occlusion, the head's forms (nose, brow, jaw,
#          ears) but nothing drawn on it, the lids closed over the eyes in skin colour, the hair one sculpted mass
#   model  the same shapes in one warm off-white, as an architect's model figure marks where someone stood
#   plain  MakeHuman's own skin and cloth, his brows, eyes that look where his head does, the hair a solid mesh
STYLES = ("clay", "model", "plain")
DEFAULT_STYLE = "clay"     # its file is photographer-<island>.glb; the others photographer-<island>-<style>.glb
CLAY_SKIN = (198, 152, 122)          # sRGB, matte
MODEL_TONE = (228, 221, 206)         # sRGB, a warm off-white
HAIR_COLOUR = dict(clay=(50, 37, 28), plain=(42, 31, 24))   # matte dark brown, sRGB
# the garments' own fold maps under clay's flat colours, as a share of AO_MAP (their folds, no weave)
CLAY_FOLDS = 0.6
SCLERA = (222, 214, 206)


def parse_mhclo(path):
    """an mhclo's vertex bindings: per clothes vertex, three base-mesh vertices and their weights (offsets dropped)"""
    rows, on = [], False
    with open(path) as fh:
        for line in fh:
            t = line.split()
            if not t or t[0].startswith("#"):
                continue
            if t[0] == "verts":
                on = True
                continue
            if on:
                if t[0] in ("delete_verts", "material", "name"):
                    break
                try:
                    nums = [float(x) for x in t]
                except ValueError:
                    break
                if len(nums) >= 6:
                    rows.append(((int(nums[0]), int(nums[1]), int(nums[2])), (nums[3], nums[4], nums[5])))
                elif len(nums) == 1:
                    rows.append(((int(nums[0]),) * 3, (1.0, 0.0, 0.0)))
    return rows


def save_png(path, srgb_top):
    """an (h, w, 3) array of sRGB values 0..1, rows from the top, as an 8-bit PNG (through a PPM and magick)"""
    a = (np.clip(srgb_top, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w = a.shape[:2]
    tmp = path + ".ppm"
    with open(tmp, "wb") as fh:
        fh.write(f"P6 {w} {h} 255\n".encode())
        fh.write(a[..., :3].tobytes())
    subprocess.run(["magick", tmp, path], check=True)
    os.remove(tmp)


def poly_mask(h, w, pts):
    """(h, w) bool: inside the polygon pts (x, y pixels, rows from the top)"""
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    inside = np.zeros((h, w), bool)
    n = len(pts)
    for i in range(n):
        (x1, y1), (x2, y2) = pts[i], pts[(i + 1) % n]
        cond = (y1 > ys) != (y2 > ys)
        xint = (x2 - x1) * (ys - y1) / ((y2 - y1) + 1e-12) + x1
        inside ^= cond & (xs < xint)
    return inside


def bilinear(img, x, y):
    h, w = img.shape[:2]
    x = np.clip(x - 0.5, 0, w - 1.001)
    y = np.clip(y - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy) + img[y0 + 1, x0] * (1 - fx) * fy
            + img[y0 + 1, x0 + 1] * fx * fy)


def vertex_normals(V, F):
    N = np.zeros_like(V)
    for f in F:
        for k in range(1, len(f) - 1):
            n = np.cross(V[f[k]] - V[f[0]], V[f[k + 1]] - V[f[0]])
            N[[f[0], f[k], f[k + 1]]] += n
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


# ---------------------------------------------------------------- his hair, one sculpted mass (or a beanie)
# November 6, of figure 3's hair cards: "same thing with the hair, I'd rather make it less realistic". His hair (the
# headshot) is short at the sides and the nape and fuller on top, swept up off the forehead and back. Here the head
# (its skin above the ears' line, once subdivided) is cut along a hairline drawn round it (`line`: metres over the
# eyes by the angle round the head from the front, 0, to the back, 180: the forehead's line, the temples, a short
# sideburn before the ear, over the ear, down behind it to the nape), the cut's rim smoothed into one curve on the
# head, and that cap stood off the head by a depth for each region (`depth`: front, top, sides, back), fullest at the
# front's middle (`quiff`), running down to `edge` at the sides' and nape's hairline and standing `front_edge` proud
# along the forehead (a crisp, swept-up front, as a sculptor cuts it), smoothed into one shape (`smooth` passes, held
# `floor` off the head), its rim closed down into the head by a short wall (`sink`).
# A beanie (OUTFITS `hat`, clay and model: Hallstatt's April dawn at 8 C) is the same over the crown down to a line
# from the forehead round over the ears to the occiput (`line`), `depth` thick, its crown fuller, its turned-up cuff
# `cuff` thicker over the last `cuff_h` of it.
HAIR_SHAPE = dict(line=((0, 0.06), (30, 0.056), (50, 0.046), (64, 0.03), (76, 0.012), (86, 0.018), (98, 0.03),
                        (112, 0.02), (130, -0.025), (152, -0.064), (180, -0.078)),
                  depth=dict(front=0.022, top=0.015, side=0.0035, back=0.005), quiff=0.011,
                  edge=0.0016, front_edge=0.015, ramp=0.018, smooth=6, floor=0.0012, sink=0.0015)
BEANIE = dict(line=((0, 0.052), (60, 0.046), (95, 0.026), (130, -0.01), (180, -0.045)),
              depth=0.012, crown=0.02, cuff=0.0065, cuff_h=0.04, smooth=10, floor=0.008, sink=0.002)
RIM_SMOOTH = 10


def solid_hair(body, rig, eyes, hat=None, log=print):
    """his hair (or a beanie) as one closed shell on the rig, weighted as the head under it"""
    from mathutils.kdtree import KDTree
    V, F = body_rest(body)
    me_b = body.data
    gi = {g.name: g.index for g in body.vertex_groups}
    nv = len(V)
    headw, skin, ears = np.zeros(nv), np.zeros(nv, bool), np.zeros(nv)
    for v in me_b.vertices:
        for g in v.groups:
            if g.group in (gi.get("head"), gi.get("neck_01")):
                headw[v.index] += g.weight
            if g.group == gi.get("body") and g.weight > 0:
                skin[v.index] = True
            if g.group == gi.get("ears"):
                ears[v.index] = g.weight
    E = np.array([tuple(eyes.matrix_world @ v.co) for v in eyes.data.vertices])
    ez = float(E[:, 2].mean())
    cy = float(V[(headw > 0.9) & skin, 1].mean())
    H = BEANIE if hat else HAIR_SHAPE
    # the head above its lowest line, the ears left out, subdivided once (smoothly)
    lo = ez + min(z for _, z in H["line"]) - 0.03
    cand = [f for f in F if skin[f].all() and (headw[f] > 0.3).all() and (ears[f] < 0.05).all() and V[f, 2].mean() > lo]
    bm = bmesh.new()
    used = sorted({v for f in cand for v in f})
    bv = {v: bm.verts.new(tuple(V[v])) for v in used}
    for f in cand:
        try:
            bm.faces.new([bv[v] for v in f])
        except ValueError:
            pass
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True, smooth=1.0)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    Q = np.array([tuple(v.co) for v in bm.verts])
    NQ = np.array([tuple(v.normal) for v in bm.verts])
    Fq = [[v.index for v in f.verts] for f in bm.faces]
    bvh = BVHTree.FromBMesh(bm)
    # the cut
    d = Q - np.array([0.0, cy, ez])
    phi = np.degrees(np.arctan2(np.abs(d[:, 0]), -d[:, 1]))
    ks = np.array(H["line"])
    zline = np.interp(phi, ks[:, 0], ks[:, 1])
    inside = d[:, 2] > zline
    R = [f for f in Fq if inside[f].all()]
    # (only the largest connected piece: no islands of hair)
    par = list(range(len(Q)))

    def root(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for f in R:
        for v in f[1:]:
            ra, rb = root(f[0]), root(v)
            if ra != rb:
                par[ra] = rb
    cnt = {}
    for f in R:
        cnt[root(f[0])] = cnt.get(root(f[0]), 0) + 1
    big = max(cnt, key=cnt.get)
    R = [f for f in R if root(f[0]) == big]
    keep = sorted({v for f in R for v in f})
    idx = {v: i for i, v in enumerate(keep)}
    ec = {}
    for f in R:
        for k in range(len(f)):
            e = tuple(sorted((f[k], f[(k + 1) % len(f)])))
            ec[e] = ec.get(e, 0) + 1
    rim_e = [(f[k], f[(k + 1) % len(f)]) for f in R for k in range(len(f)) if ec[tuple(sorted((f[k], f[(k + 1) % len(f)])))] == 1]
    rim_v = sorted({v for e in rim_e for v in e})
    rim_nb = {v: [] for v in rim_v}
    for a, b in rim_e:
        rim_nb[a].append(b)
        rim_nb[b].append(a)
    # the rim smoothed into one curve on the head, and the points next to it relaxed after it
    P0 = Q.copy()
    for _ in range(RIM_SMOOTH):
        new = {}
        for v, n in rim_nb.items():
            if len(n) == 2:
                new[v] = 0.5 * P0[v] + 0.25 * (P0[n[0]] + P0[n[1]])
        for v, c in new.items():
            loc, nrm, _, _ = bvh.find_nearest(Vector(c))
            P0[v] = tuple(loc)
    nb = {v: set() for v in keep}
    for f in R:
        for k in range(len(f)):
            a, b = f[k], f[(k + 1) % len(f)]
            nb[a].add(b)
            nb[b].add(a)
    rim_set = set(rim_v)
    near = [v for v in keep if v not in rim_set and any(n in rim_set for n in nb[v])]
    for _ in range(4):
        for v in near:
            c = 0.5 * P0[v] + 0.5 * np.mean([P0[n] for n in nb[v]], axis=0)
            loc, _, _, _ = bvh.find_nearest(Vector(c))
            P0[v] = tuple(loc)
    N0 = np.array([tuple(bvh.find_nearest(Vector(p))[1]) for p in P0])
    # outward: the subdivided head's normals (the face winding is the body's, outward); fix any flipped
    N0 = np.where((np.einsum("ij,ij->i", N0, NQ) < 0)[:, None], -N0, N0)
    kv = np.array(keep)
    rim_pts = P0[rim_v]
    dist = np.array([np.min(np.linalg.norm(rim_pts - P0[v], axis=1)) for v in kv])
    dd = P0[kv] - np.array([0.0, cy, ez])
    ph = np.degrees(np.arctan2(np.abs(dd[:, 0]), -dd[:, 1]))
    el = dd[:, 2] - np.interp(ph, ks[:, 0], ks[:, 1])   # metres over the line
    fr = 1 - smooth(35, 80, ph)
    bk = smooth(115, 160, ph)
    sd = np.clip(1 - fr - bk, 0, 1)
    tp = smooth(0.04, 0.09, el)
    if hat:
        depth = H["depth"] + H["crown"] * smooth(0.05, 0.12, el) + H["cuff"] * (1 - smooth(H["cuff_h"] - 0.004, H["cuff_h"], dist))
    else:
        D = H["depth"]
        full = tp * D["top"] + (1 - tp) * (fr * D["front"] + sd * D["side"] + bk * D["back"])
        full = full + H["quiff"] * fr * np.exp(-(dd[:, 0] / 0.045) ** 2) * (1 - smooth(0.03, 0.09, el))
        lip = H["edge"] + (H["front_edge"] - H["edge"]) * fr
        depth = lip + (full - lip) * smooth(0.0, H["ramp"], dist)
    P = P0[kv] + N0[kv] * depth[:, None]
    loc_nb = [[idx[n] for n in nb[v]] for v in kv]
    on_rim = np.array([v in rim_set for v in kv])
    for _ in range(H["smooth"]):
        P2 = P.copy()
        for i, n in enumerate(loc_nb):
            if not on_rim[i] and n:
                P2[i] = 0.5 * P[i] + 0.5 * P[n].mean(0)
        P = P2
    lift = np.einsum("ij,ij->i", P - P0[kv], N0[kv])
    floor = np.minimum(H["floor"], depth)
    P = P + N0[kv] * np.maximum(floor - lift, 0)[:, None]
    rim_i = {v: len(kv) + j for j, v in enumerate(rim_v)}
    P_in = P0[rim_v] - N0[rim_v] * H["sink"]
    verts = np.vstack([P, P_in])
    faces = [[idx[v] for v in f] for f in R]
    for a, b in rim_e:
        # (the region face runs a -> b; the wall shares that edge the other way round, so it faces out too)
        faces.append([idx[b], idx[a], rim_i[a], rim_i[b]])
    bm.free()
    me = bpy.data.meshes.new("hair.solid")
    me.from_pydata(verts.tolist(), [], faces)
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    # (the crisp rim: the shell's edge marked sharp, so its normals do not round it off into the wall)
    rim_out = {tuple(sorted((idx[a], idx[b]))) for a, b in rim_e}
    for e in me.edges:
        if tuple(sorted(e.vertices)) in rim_out:
            e.use_edge_sharp = True
    # its uvs: the cap seen from inside the head, straight up (each point's angle down from the top, by its way
    # round): one island with no seam, the walls a thin ring round it, so the bake's occlusion lands once a texel
    u_ = verts - np.array([0.0, cy, ez + 0.01])
    u_ /= np.linalg.norm(u_, axis=1, keepdims=True)
    alpha = np.arccos(np.clip(u_[:, 2], -1, 1))
    beta = np.arctan2(u_[:, 1], u_[:, 0])
    rr = 0.48 * alpha / max(alpha.max(), 1e-6)
    UV = np.column_stack([0.5 + rr * np.cos(beta), 0.5 + rr * np.sin(beta)])
    uvl = me.uv_layers.new(name="orig")
    for p in me.polygons:
        for li, vi in zip(p.loop_indices, p.vertices):
            uvl.data[li].uv = tuple(UV[vi])
    o = link("hair.solid", me)
    o.parent = rig
    o.matrix_parent_inverse = rig.matrix_world.inverted()
    # weights: each point as the body's nearest point has them (the head and neck bones)
    kd = KDTree(len(used))
    for j, v in enumerate(used):
        kd.insert(Vector(V[v]), j)
    kd.balance()
    src = [used[kd.find(Vector(p))[1]] for p in verts]
    for g in body.vertex_groups:
        o.vertex_groups.new(name=g.name)
    gmap = {}
    for vi, v in enumerate(src):
        for g in me_b.vertices[v].groups:
            if g.weight > 0:
                gmap.setdefault(g.group, []).append((vi, g.weight))
    for gidx, lst in gmap.items():
        vg = o.vertex_groups[body.vertex_groups[gidx].name]
        for vi, w in lst:
            vg.add([vi], w, "REPLACE")
    m = o.modifiers.new("rig", "ARMATURE")
    m.object = rig
    log(f"  {'beanie' if hat else 'hair'}: {len(R)} faces, {len(rim_e)} rim edges, depth "
        f"{depth.min() * 1000:.1f} to {depth.max() * 1000:.1f} mm")
    return o


def skin_texture(body, brows_obj, outfit, log, style="plain"):
    """the skin by style: `plain`, MakeHuman's young light-skinned male toned to FACE_TONE over the face, his brows
    painted on (each brow quad laid onto the face where its mhclo binds it, alpha over); `clay`, one flat skin tone
    (no brows, no lips, no eyes drawn: the form alone); `model`, MODEL_TONE all over. Socks at the ankles, gloves where
    the outfit wears them, in each style's way"""
    px = image_px(tex_of(body), SKIN_TEX)
    rgb = srgb_lin(px[..., :3])
    me = body.data
    uvl = me.uv_layers.active.data
    vuv = np.zeros((len(me.vertices), 2))
    for p in me.polygons:
        for li, v in zip(p.loop_indices, p.vertices):
            vuv[v] = tuple(uvl[li].uv)
    names = [g.name for g in body.vertex_groups]
    gi = {n: i for i, n in enumerate(names)}
    W = {}
    for v in me.vertices:
        for g in v.groups:
            W.setdefault(g.group, {})[v.index] = g.weight

    def wsum(prefixes):
        a = np.zeros(len(me.vertices))
        for n, i in gi.items():
            if n.startswith(prefixes) and i in W:
                for vi, w in W[i].items():
                    a[vi] += w
        return a
    headw, handw = wsum(("head",)), wsum(("hand_", "index_", "middle_", "ring_", "pinky_", "thumb_"))
    other = wsum(("scalp", "lips", "eyebrows", "ears", "helper"))
    tris_uv, cls = [], []
    for t in face_tris(me):
        f, loops = t
        vs = me.polygons[f].vertices
        tris_uv.append([tuple(uvl[k].uv) for k in loops])
        vl_ = list(vs)
        cls.append(2 if handw[vl_].mean() > 0.5 else (1 if headw[vl_].mean() > 0.6 and other[vl_].mean() < 0.2 else 0))
    cm = np.full((SKIN_TEX, SKIN_TEX), -1, np.int16)
    raster((SKIN_TEX, SKIN_TEX), tris_uv, cls, cm)
    if style == "plain":
        face = cm == 1
        med = np.median(rgb[face], axis=0)
        gain = np.clip(srgb_lin(FACE_TONE) / np.maximum(med, 1e-4), 0.7, 1.35)
        log(f"  skin: face median sRGB {tuple(int(x) for x in lin_srgb(med) * 255)}, gain {np.round(gain, 3).tolist()}")
        rgb = rgb * gain[None, None, :]
        # the brows
        bpx = image_px(tex_of(brows_obj, "") or tex_of(brows_obj, "brow"), 512)
        rows = parse_mhclo(os.path.join(PACK, BROWS))
        bme = brows_obj.data
        buv = bme.uv_layers.active.data
        tgt = np.array([sum(w * vuv[v] for v, w in zip(vs, ws)) for vs, ws in rows])
        btris, bsrc = [], []
        for t in face_tris(bme):
            f, loops = t
            vids = [bme.loops[k].vertex_index for k in loops]
            btris.append([tuple(tgt[v]) for v in vids])
            bsrc.append(np.array([tuple(buv[k].uv) for k in loops]))
        browc = srgb_lin(BROW)

        def paint(i, bary, ys, xs):
            uv = bary @ bsrc[i]
            bx = np.clip((uv[:, 0] % 1.0) * 512, 0, 511).astype(int)
            by = np.clip((uv[:, 1] % 1.0) * 512, 0, 511).astype(int)
            a = bpx[by, bx, 3] * 0.92
            rgb[ys, xs] = rgb[ys, xs] * (1 - a[:, None]) + browc[None] * a[:, None]
        raster((SKIN_TEX, SKIN_TEX), btris, None, None, fill=paint)
    else:
        rgb[:] = srgb_lin(CLAY_SKIN if style == "clay" else MODEL_TONE)[None, None]
    # his socks: the ankles between the shoe and the hem (kept under the trousers, build_figure)
    Vr, _ = body_rest(body)
    g0 = Vr[:, 2].min()
    sock = np.zeros((SKIN_TEX, SKIN_TEX), bool)
    stris = []
    for f, loops in face_tris(me):
        zs = Vr[list(me.polygons[f].vertices), 2].mean() - g0
        if SOCK["lo"] - 0.02 < zs < SOCK["hi"] + 0.03:
            stris.append([tuple(uvl[k].uv) for k in loops])
    raster((SKIN_TEX, SKIN_TEX), stris, [True] * len(stris), sock)
    hand = cm == 2
    if style == "plain":
        lum_ = rgb @ LUMW
        rgb[sock] = srgb_lin(outfit.get("socks", SOCK["colour"]))[None] * np.clip(lum_[sock] / max(np.median(lum_[sock]), 1e-4), 0.85, 1.15)[:, None]
        if outfit.get("gloves"):
            lum = rgb @ LUMW
            r = np.clip(blur(lum, 3) / max(np.median(lum[hand]), 1e-4), 0.8, 1.15)
            rgb[hand] = srgb_lin(outfit["gloves"])[None] * r[hand][:, None]
    elif style == "clay":
        rgb[sock] = srgb_lin(outfit.get("socks", SOCK["colour"]))[None]
        if outfit.get("gloves"):
            rgb[hand] = srgb_lin(outfit["gloves"])[None]
    return rgb, cm


def solid_texture(colour, size=64):
    """one flat colour (sRGB) as a small linear texture: his sculpted hair's, or the beanie's"""
    return np.broadcast_to(srgb_lin(colour)[None, None], (size, size, 3)).copy()


IRIS = (62, 40, 26)   # dark brown, sRGB (MakeHuman's brown reads red)


def eye_texture(style="plain"):
    """the eyes: MakeHuman's brown eye, its iris darkened (plain); under clay's and model's closed lids, the skin's
    own tone (nothing drawn)"""
    if style != "plain":
        return solid_texture(CLAY_SKIN if style == "clay" else MODEL_TONE, 32)
    path = os.path.join(PACK, "eyes", "materials", "brown_eye.png")
    px = image_px(path, 512)
    a = px[..., 3:4]
    rgb = srgb_lin(px[..., :3])
    rgb = rgb * a + srgb_lin(SCLERA)[None, None] * (1 - a)
    lum = rgb @ LUMW
    rs = (rgb.max(-1) - rgb.min(-1)) / np.maximum(rgb.max(-1), 1e-4)   # (the white is pinkish: relative saturation)
    iris = (smooth(0.45, 0.75, rs) * (1 - smooth(0.25, 0.4, lum)))[..., None]
    sel = iris[..., 0] > 0.5
    tone = srgb_lin(IRIS)[None, None] * np.clip(lum / max(np.median(lum[sel]) if sel.any() else 0.05, 1e-4), 0.2, 1.6)[..., None]
    return rgb * (1 - iris) + tone * iris


def style_rules(rules, style):
    """an outfit's colour rules for a style: plain as they are; clay each class its colour flat (a class kept as it
    comes takes its source's median colour), its folds from the garment's own map; model all MODEL_TONE"""
    if style == "plain":
        return rules
    return {k: ("flat", MODEL_TONE if style == "model" else col) for k, (mode, col) in rules.items()}


def suit_texture(o, me, outfit, log, style="plain"):
    names = [g.name for g in o.vertex_groups]
    px = image_px(tex_of(o), TEX)
    isl = uv_islands(me)
    L, C, Zf = face_stats(me, names, px)
    split = SPLITS[outfit["suit_name"]]
    cls_face = np.zeros(len(me.polygons), np.int16)
    for k in np.unique(isl):
        sel = isl == k
        c = srgb_lin(C[sel].mean(0)) if False else C[sel].mean(0)
        st = dict(legw=L[sel].mean(), rgb=c, lum=float(np.array(c) @ LUMW), faces=int(sel.sum()))
        cls_face[sel] = CLASSES.index(split(st))
    # (a tucked shirt's tail, riding the thighs below the jacket, is the trousers' front: November 6, a pale patch at
    # the Vatican's crotch)
    tuck = TUCK.get(outfit["suit_name"])
    if tuck is not None:
        shirt = cls_face == CLASSES.index("shirt")
        tail = shirt & ((L > tuck[0]) | (Zf < Zf[shirt].min() + tuck[1]))
        cls_face[tail] = CLASSES.index("legs")
        log(f"  suit: {int(tail.sum())} faces of the tucked shirt's tail painted as the trousers")
    drop = DROP.get(outfit["suit_name"])
    gone = np.array([bool(drop(CLASSES[c], C[i])) for i, c in enumerate(cls_face)]) if drop else np.zeros(len(cls_face), bool)
    cm = class_map(me, cls_face, TEX)
    aop = tex_of(o, "_ao")
    ao = image_px(aop, TEX)[..., 0] if aop else None
    counts = {c: int((cls_face == i).sum()) for i, c in enumerate(CLASSES)}
    log(f"  suit {outfit['suit_name']}: faces by class {counts}" + (", its AO map" if ao is not None else "") + (f", {int(gone.sum())} dropped" if gone.any() else ""))
    rules = style_rules({c: outfit["colours"].get(c, ("keep", None)) for c in CLASSES}, style)
    return recolour(px, cm, rules, CLASSES, ao, ao_k=AO_MAP * (CLAY_FOLDS if style != "plain" else 1.0)), gone


def shoes_texture(o, outfit, style="plain"):
    px = image_px(tex_of(o), TEX)
    rule = style_rules({"shoes": outfit["colours"].get("shoes", ("keep", None))}, style)
    cm = np.zeros(px.shape[:2], np.int16)
    aop = tex_of(o, "_ao")
    ao = image_px(aop, TEX)[..., 0] if aop and style != "plain" else None
    return recolour(px, cm, rule, ("shoes",), ao, ao_k=AO_MAP * CLAY_FOLDS)


def image_from(rgb, name):
    """a float, non-colour Blender image from a linear rgb array (rows from the bottom)"""
    h, w = rgb.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    a = np.concatenate([np.clip(rgb, 0, 4), np.ones((h, w, 1))], axis=-1).astype(np.float32)
    im.pixels.foreach_set(a.ravel())
    im.update()
    return im


def emit_material(name, image=None, colour=None):
    """an emission of the image (on the UV map `orig`) or of a colour attribute: what the atlas is baked from"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs[0], out.inputs[0])
    if image is not None:
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "orig"
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.name = "src.image"
        tx.image = image
        tx.interpolation = "Linear"
        nt.links.new(uv.outputs[0], tx.inputs[0])
        nt.links.new(tx.outputs[0], em.inputs[0])
    else:
        at = nt.nodes.new("ShaderNodeAttribute")
        at.attribute_name = colour
        nt.links.new(at.outputs[0], em.inputs[0])
    return m


# ---------------------------------------------------------------- the meshes
HANDG = ("hand_", "index_", "middle_", "ring_", "pinky_", "thumb_")
# triangles each piece keeps (the whole figure about 7,500)
BUDGET = dict(head=3000, hands=1600, skin=1500, suit=5200, shoes=650, hair=1500, eyes=130, puffy=2600)
# the atlas's share for a piece, against its area on the body (the face is looked at)
TEXEL = dict(head=1.9, hands=1.25, skin=1.0, suit=1.0, shoes=0.75, hair=1.0, eyes=2.2, puffy=1.0)


_RIG_OF = {}


def armatures(objs, on):
    """the parts' armature modifiers on or off; off, their rig is unset too, so a pose change does not re-evaluate
    their meshes (the body's hundred-odd shape keys) on every one of the posing's thousands of updates"""
    for o in objs:
        for m in o.modifiers:
            if m.type == "ARMATURE":
                if on:
                    if m.object is None and (o.name, m.name) in _RIG_OF:
                        m.object = _RIG_OF[(o.name, m.name)]
                else:
                    if m.object is not None:
                        _RIG_OF[(o.name, m.name)] = m.object
                    m.object = None
                m.show_viewport = on
    bpy.context.view_layer.update()


def taken(o):
    """the object's evaluated mesh (its modifiers as they stand), in world space, with its vertex groups"""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    me.transform(o.matrix_world)
    return me


def mesh_np(me):
    V = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", V)
    return V.reshape(-1, 3).astype(np.float64)


def fib_dirs(n):
    i = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * i / n)
    th = np.pi * (1 + 5 ** 0.5) * i
    return np.column_stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)])


def hidden_faces(posed, reach=1.2, two_sided=("puffy",), ndirs=96, only=None):
    """per piece, the faces no ray from them gets out past the rest of the figure (a shirt under a jacket, skin under
    a collar): 96 directions over each face's own side"""
    allV, allF, spans = [], [], {}
    base = 0
    for key, me in posed.items():
        V = mesh_np(me)
        allV.append(V)
        allF += [[base + v for v in p.vertices] for p in me.polygons]
        spans[key] = me
        base += len(V)
    bvh = BVHTree.FromPolygons(np.concatenate(allV).tolist(), allF, all_triangles=False)
    D = [Vector(d) for d in fib_dirs(ndirs)]
    out = {}
    for key, me in posed.items():
        if only and key not in only:
            continue
        hid = np.zeros(len(me.polygons), bool)
        for p in me.polygons:
            blocked = True
            for sg in ((1, -1) if key in two_sided else (1,)):
                n = p.normal * sg
                c = p.center + n * 0.003
                for d in D:
                    if d.dot(n) < 0.12:
                        continue
                    if bvh.ray_cast(c, d, reach)[2] is None:
                        blocked = False
                        break
                if not blocked:
                    break
            hid[p.index] = blocked
        out[key] = hid
    return out


def under_cloth(body_me, cloths, out=0.04, back=0.003, seen=None):
    """the body's faces wholly covered by a garment at rest: a ray out along the skin's normal meets the garment
    within `out` (or one back within `back`, for skin that pokes through already). MakeHuman's delete groups leave
    some, which poke through a sleeve when the arm is raised; the skin past a cuff's edge sends its ray past it.
    `seen`: a per-vertex mask of the skin never counted covered (seen_through: the face inside the hood)."""
    V = mesh_np(body_me)
    Nv = np.empty(len(V) * 3, np.float32)
    body_me.vertices.foreach_get("normal", Nv)
    Nv = Nv.reshape(-1, 3)
    covered = np.zeros(len(V), bool)
    for cm_ in cloths:
        bvh = BVHTree.FromPolygons(mesh_np(cm_).tolist(), [list(p.vertices) for p in cm_.polygons], all_triangles=False)
        for i, (v, n) in enumerate(zip(V, Nv)):
            if covered[i]:
                continue
            o, d = Vector(v), Vector(n)
            if bvh.ray_cast(o + d * 0.0005, d, out)[0] is not None or bvh.ray_cast(o, -d, back)[0] is not None:
                covered[i] = True
    if seen is not None:
        covered &= ~seen
    return np.array([covered[list(p.vertices)].all() for p in body_me.polygons])


# the frontal cone a face inside the hood is looked at from: 60 degrees either side of straight ahead, 45 up and down
SEEN_CONE = dict(az=60, el=45, n_az=7, n_el=5, reach=1.0)


def seen_through(body_me, cloth, names, share=0.5):
    """per vertex of the body: head skin (the head's share, with the neck's at 0.6, over `share`) that a viewer in
    front of him sees past the cloth (a ray from it toward the frontal cone, over the skin's own side, gets out).
    November 6: under_cloth's 15 cm reach for the down suit counted the cheeks inside the hood's opening covered
    (their rays met the hood's far wall across the opening), so they were dropped in whole faces; from anywhere but
    straight on, that hole's stair-step edge showed against the hood's dark inside, as a saw-tooth at his cheek."""
    V = mesh_np(body_me)
    Nv = np.empty(len(V) * 3, np.float32)
    body_me.vertices.foreach_get("normal", Nv)
    Nv = Nv.reshape(-1, 3)
    head = np.zeros(len(V))
    for v in body_me.vertices:
        for g in v.groups:
            if g.group < len(names):
                nm = names[g.group]
                head[v.index] += g.weight if nm.startswith("head") else 0.6 * g.weight if nm.startswith("neck_01") else 0
    c = SEEN_CONE
    D = [Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
         for a in np.radians(np.linspace(-c["az"], c["az"], c["n_az"])) for e in np.radians(np.linspace(-c["el"], c["el"], c["n_el"]))]
    bvh = BVHTree.FromPolygons(mesh_np(cloth).tolist(), [list(p.vertices) for p in cloth.polygons], all_triangles=False)
    seen = np.zeros(len(V), bool)
    for i in np.nonzero(head > share)[0]:
        o, n = Vector(V[i]), Vector(Nv[i])
        for d in D:
            if d.dot(n) >= 0.12 and bvh.ray_cast(o + n * 0.0005, d, c["reach"])[0] is None:
                seen[i] = True
                break
    return seen


def drop_faces(me, gone):
    if not np.any(gone):
        return me
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0]], context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.update()
    return me


def split_by(me, names, keep):
    """a copy of the mesh with only the faces keep(face's mean weights {group: w}) passes"""
    nv = len(me.vertices)
    W = {}
    for v in me.vertices:
        for g in v.groups:
            if g.group < len(names):
                W.setdefault(names[g.group], np.zeros(nv))[v.index] = g.weight

    def gsum(prefixes):
        return sum((w for g, w in W.items() if g.startswith(prefixes)), np.zeros(nv))
    hand, head = gsum(HANDG), gsum(("head", "neck_01"))
    gone = np.array([not keep(hand[list(p.vertices)].mean(), head[list(p.vertices)].mean()) for p in me.polygons])
    m2 = me.copy()
    return drop_faces(m2, gone)


def decimate(me, names, target):
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris <= target or tris == 0:
        return me
    t = bpy.data.objects.new("tmp.dec", me)
    bpy.context.collection.objects.link(t)
    for g in names:
        t.vertex_groups.new(name=g)
    md = t.modifiers.new("dec", "DECIMATE")
    md.ratio = target / tris
    md.use_symmetry = True
    md.symmetry_axis = "X"
    dg = bpy.context.evaluated_depsgraph_get()
    m2 = bpy.data.meshes.new_from_object(t.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    bpy.data.objects.remove(t, do_unlink=True)
    return m2


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def apply_pose(P, mats):
    for b in P.pb:
        b.matrix_basis = mats[b.name]
    P.up()


# ---------------------------------------------------------------- one figure
SHOULDER_SMOOTH = dict(factor=0.7, iterations=12)
SOCK = dict(lo=0.06, hi=0.2, colour=(44, 44, 50))
# his motions, as morph targets: (name, the state it poses, the state its offsets are taken from). In hand: `raise`,
# the camera lowered to look at its screen, and `shift`, the weight on the other leg. At the tripod: `raise`, stood
# up off the camera watching the view (at Abisko, up into the aurora), `turn`, his head round to his left from there
# (played either way: looking round), `look`, from there down to the camera's screen, and `shift`. (November 6: no
# glance at whoever comes near: "I'd rather have the version of me just kind of standing there looking at the
# camera". More can be added here, a name the island plays, as long as the runtime is told.)
MOTIONS = dict(
    hand=(("raise", {"raise": 1}, "base"), ("shift", {"shift": 1}, "base")),
    tripod=(("raise", {"raise": 1}, "base"), ("turn", {"raise": 1, "turn": 1}, "raise"),
            ("look", {"raise": 1, "look": 1}, "raise"), ("shift", {"shift": 1}, "base")),
)


def link(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    return o


def stance_cam(P, ground, laf, ahead, side, pitch):
    """a tripod camera he is not at: its lens's front `ahead` m before his feet and `side` to his left, `laf` m over
    them, pitched up `pitch` degrees"""
    pr = P.rest["pelvis"].translation
    a = math.radians(pitch)
    zc = (FWD * math.cos(a) + Z * math.sin(a)).normalized()
    yc = (Z * math.cos(a) - FWD * math.sin(a)).normalized()
    L = Vector((pr.x + side, pr.y, ground + laf)) + FWD * ahead
    return cam_frame(L - yc * KIT["lens_axis_y"] - zc * (KIT["lens_spec"]["front"][2] - 0.03), X, yc, zc)


def geometry_styles(island, styles):
    """the styles grouped by the figure they share (the lids, and a hat where a style wears one): one build each"""
    of = OUTFITS[island]
    groups = {}
    for st in styles:
        groups.setdefault((LIDS[st], st in of.get("hat_styles", ())), []).append(st)
    return list(groups.values())


def build_figure(island, styles=("clay",), log=print):
    """the island's figure in the given styles (one shape): the posed, decimated mesh and its states, as arrays (the
    glTF's frame), its camera frames and eye, and a baked texture for each style"""
    global KIT, FEET, GROUND, PUFFY_ON, LOOK_UP
    t0 = time.time()
    of = OUTFITS[island]
    kit = of["kit"]
    style0 = styles[0]
    KIT = kit_anchors(of["lens"])
    FEET = of.get("feet", STANCE)
    ov = dict(of.get("overhead", {}))
    POLES["over"] = ov.pop("poles", dict(POLES_OVER_USUAL))
    OVERHEAD.clear()
    OVERHEAD.update(OVERHEAD_USUAL, **ov)
    spot = spot_of(island)
    GROUND = of.get("ground")
    if GROUND is not None and of.get("ground_for") and spot.get("feet"):
        # (the hillside's samples were taken about one spot: if the spots work has moved him, they no longer hold)
        gx, gz = of["ground_for"]
        moved = math.hypot(spot["feet"][0] - gx, spot["feet"][2] - gz)
        if moved > 0.25:
            log(f"  the spot has moved {moved:.2f} m from where the ground was sampled: the ground taken as level")
            GROUND = spot.get("ground")
    PUFFY_ON = bool(of.get("puffy"))
    LOOK_UP = of.get("look_up", -0.06)
    hat = of.get("hat") if style0 in of.get("hat_styles", ()) else None
    log(f"FIGURE {island} ({', '.join(styles)}): kit {kit}, lens {of['lens']} (anchors from {KIT['source']})")
    body, rig, parts = make_human(of, style0, log=log)
    if of.get("hair", True) or hat:
        parts["hair"] = solid_hair(body, rig, parts["eyes"], hat, log)
    if of.get("puffy"):
        parts["puffy"] = make_puffy_shell(body, rig, parts, log)
    objs = list(parts.values())
    armatures(objs, False)
    P = Poser(rig, parts)
    sh = parts["shoes"]
    ground = min((sh.matrix_world @ v.co).z for v in sh.data.vertices)
    laf, laf_status = lens_above_feet(island)
    stance = of.get("stance") if kit == "tripod" else None
    cam0 = None
    if stance in ("crouch", "back"):
        st_ = dict(of["stance_at"])
        if stance == "crouch" and (laf is None or laf > st_.get("laf_over", 9)):
            # (until the spots work sets the low lens: the lead's numbers, November 6)
            laf, laf_status = st_["laf"], f"assumed (spots had {laf})"
        ahead = float(spot.get("lensAhead", st_["ahead"]))
        cam0 = stance_cam(P, ground, laf, ahead, st_.get("side", 0.0), st_.get("pitch", 0.0))
        bend, overhead = {}, None
        height_note = (f"{stance}: the lens {ahead:.2f} m ahead, {st_.get('side', 0.0):+.2f} m to his left, "
                       f"{laf:.2f} m over his feet, pitched {st_.get('pitch', 0.0):.0f} degrees")
    else:
        bend, overhead, height_note = fit_height(P, kit, laf, ground, log)
    log(f"  height: lens {laf} m over his feet ({laf_status or 'no spot'}): {height_note}")
    # ---- the states' poses
    poses, cams, eyes = {}, {}, {}
    chest = cam_base = None
    fits = {}
    # (Abisko's story poses after the tripod's motions: STORY_MOTIONS)
    motions = MOTIONS[kit] + (RIDE_MOTIONS if of.get("story") == "ride" else STORY_MOTIONS if of.get("story") else ())
    for name, st in [("base", {})] + [(m, s_) for m, s_, _ in motions]:
        pin = chest if st.get("shift") else None
        if "story" in st:
            cam, errs = story_pose(P, st["story"], cam0)
        elif "ride" in st:
            cam, errs = ride_pose(P, st["ride"])
        else:
            cam, errs = pose(P, kit, st, bend, cam0 if kit == "tripod" else None, pin, overhead=overhead, stance=stance)
        if kit == "tripod" and cam0 is None:
            cam0 = cam
        if name == "base":
            chest = (P.H("spine_03").copy(), P.M("spine_03").to_3x3().copy())
            if kit == "hand":
                cam_base = cam
        if st.get("shift") and kit == "hand":
            # (the chest pinned, the head where it was: the camera too)
            cam = cam_base
        poses[name] = {b.name: b.matrix_basis.copy() for b in P.pb}
        cams[name] = cam
        eyes[name] = P.eye()
        sh_ = errs.pop("shutter")
        if "thumb" in errs:
            log(f"  pose {name}: thumb tip {errs.pop('thumb') * 1000:.0f} mm off its rest")
        log(f"  pose {name}: eye {tuple(round(v, 3) for v in fig(eyes[name]))}; arm reach off "
            f"{max(e[0] for e in errs.values()) * 1000:.1f} mm, palms off {max(e[1] for e in errs.values()) * 1000:.1f} mm, "
            f"index tip off the shutter {sh_ * 1000:.0f} mm")
        fits[name] = dict(palms_mm=round(max(e[1] for e in errs.values()) * 1000, 1), shutter_mm=round(sh_ * 1000))
    # ---- the textures (from the full meshes at rest), each style's
    P.reset()
    rest = {k: taken(o) for k, o in parts.items() if k != "brows"}
    names = {k: [g.name for g in parts[k].vertex_groups] for k in rest}
    srcs_by = {}
    for style in styles:
        srcs = {}
        skin, _ = skin_texture(body, parts["brows"], of, log, style)
        srcs["body"] = image_from(skin, f"src.skin.{style}")
        if "suit" in rest:
            srgb_, suit_gone = suit_texture(parts["suit"], rest["suit"], of, log, style)
            srcs["suit"] = image_from(srgb_, f"src.suit.{style}")
        srcs["shoes"] = image_from(shoes_texture(parts["shoes"], of, style), f"src.shoes.{style}")
        srcs["eyes"] = image_from(eye_texture(style), f"src.eyes.{style}")
        if "hair" in rest:
            col = MODEL_TONE if style == "model" else (hat["colour"] if hat else HAIR_COLOUR[style])
            srcs["hair"] = image_from(solid_texture(col), f"src.hair.{style}")
        srcs_by[style] = srcs
    srcs = srcs_by[style0]
    # ---- what is never seen (in the pose and raised)
    armatures(objs, True)
    hidden = None
    poses_ = dict(poses, open={b.name: Matrix.Identity(4) for b in P.pb})
    for name in ("open", "base", "raise") + (("astride", "lift", "swing", "over", "clear", "reach", "down") if of.get("story") == "ride" else ("sit", "perch", "stoop") if of.get("story") else ()):
        # (the unposed figure too, arms out: in a pose the arms and the head can stand in front of what is seen)
        apply_pose(P, poses_[name])
        posed = {k: taken(parts[k]) for k in rest}
        h = hidden_faces(posed)
        hidden = h if hidden is None else {k: hidden[k] & h[k] for k in h}
        for me in posed.values():
            bpy.data.meshes.remove(me)
    armatures(objs, False)
    P.reset()
    for k, me in rest.items():
        gone = hidden[k].copy()
        if k == "suit":
            gone |= suit_gone
        if k == "body":
            gone |= under_cloth(me, [rest[c] for c in ("suit",) if c in rest])
            # (the ankles kept, as socks: where a trouser hem stood off the shoe, under `shift` or from low down, the
            # gap showed through to nothing; November 6, "white slivers" at the Mallorca hem)
            zf = np.array([np.mean([me.vertices[i].co.z for i in p_.vertices]) for p_ in me.polygons])
            gone &= ~((zf > ground + SOCK["lo"]) & (zf < ground + SOCK["hi"]))
            if "puffy" in rest:
                # (less the face inside the hood, as a viewer in front of him sees it: seen_through)
                seen = seen_through(me, rest["puffy"], names["body"])
                gone |= under_cloth(me, [rest["puffy"]], out=0.15, seen=seen)
                log(f"  body: {int(seen.sum())} points of his face inside the hood kept (seen through its opening)")
        if k == "suit" and "puffy" in rest:
            gone |= under_cloth(me, [rest["puffy"]], out=0.15)
            # (all of the suit the down jacket covers: its collar's points stood out through the jacket's neck)
            zf = np.array([np.mean([me.vertices[i].co.z for i in p_.vertices]) for p_ in me.polygons])
            gone |= zf > PUFFY["hem"] + 0.03
        if k == "eyes" and LIDS[style0][1] < 0.5:
            # (open eyes kept whole; under closed lids, what the lids hide goes)
            gone[:] = False
        n0 = tri_count(me)
        drop_faces(me, gone)
        log(f"  {k}: {n0} triangles, {n0 - tri_count(me)} never seen or empty")
        if k == "puffy":
            # (its lining gone, the outer shell's finest wrinkles smoothed out: no budget a figure can afford keeps
            # them, and decimated they crumple)
            bm_ = bmesh.new()
            bm_.from_mesh(me)
            inner = [v for v in bm_.verts if not v.is_boundary]
            for _ in range(PUFFY_SMOOTH["before"]):
                bmesh.ops.smooth_vert(bm_, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            bm_.to_mesh(me)
            bm_.free()
    # ---- the pieces, decimated
    pieces = []
    b = rest["body"]
    budget = dict(BUDGET, **of.get("budget", {}))
    for piece, keep in (("head", lambda hand, head: head >= 0.5 and hand < 0.5), ("hands", lambda hand, head: hand >= 0.5),
                        ("skin", lambda hand, head: hand < 0.5 and head < 0.5)):
        m = split_by(b, names["body"], keep)
        pieces.append((piece, decimate(m, names["body"], budget[piece]), names["body"], srcs["body"]))
    for k in ("suit", "shoes", "eyes", "hair"):
        if k in rest:
            pieces.append((k, decimate(rest[k], names[k], budget[k]), names[k], srcs[k]))
    if "puffy" in rest:
        # (the colours worked out on the whole jacket, carried to the decimated one as each point's 10 nearest
        # have them: clean edges between the blue and the black)
        full = puffy_colours(rest["puffy"], names["puffy"], rig)
        pm = decimate(rest["puffy"], names["puffy"], budget["puffy"])
        bm_ = bmesh.new()
        bm_.from_mesh(pm)
        inner = [v for v in bm_.verts if not v.is_boundary]
        for _ in range(PUFFY_SMOOTH["after"]):
            bmesh.ops.smooth_vert(bm_, verts=inner, factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        # (its edges, the hood's opening, the cuffs and the hem: each edge point toward its two neighbours along the
        # edge, the decimation's sawtooth taken out; November 6, "a jagged hood edge")
        bnd = [v for v in bm_.verts if v.is_boundary]
        for _ in range(PUFFY_SMOOTH["edge"]):
            new_co = {}
            for v in bnd:
                nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
                if len(nb) == 2:
                    new_co[v] = v.co * 0.5 + (nb[0].co + nb[1].co) * 0.25
            for v, c in new_co.items():
                v.co = c
        bm_.to_mesh(pm)
        bm_.free()
        from mathutils.kdtree import KDTree
        F = mesh_np(rest["puffy"])
        kd = KDTree(len(F))
        for i, q in enumerate(F):
            kd.insert(Vector(q), i)
        kd.balance()
        pcol = np.array([full[[j for _, j, _ in kd.find_n(Vector(q), 10)]].mean(0) for q in mesh_np(pm)])
        puffy_strip_uv(pm, pcol, [rest[k] for k in ("body", "suit") if k in rest])
        pieces.append(("puffy", pm, names["puffy"], None))
    # ---- one object
    objs2 = []
    for piece, me, nm, im in pieces:
        if len(me.polygons) == 0:
            continue
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        me.uv_layers[0].name = "orig"
        me.materials.clear()
        me.materials.append(emit_material(f"src.{piece}", image=im, colour=None if im is not None else "puffy"))
        for p in me.polygons:
            p.material_index = 0
            p.use_smooth = True
        o = link(f"piece.{piece}", me)
        for g in nm:
            o.vertex_groups.new(name=g)
        objs2.append(o)
        log(f"  piece {piece}: {tri_count(me)} triangles")
    strip_objs = [o for o in objs2 if o.name == "piece.puffy"]
    objs2 = [o for o in objs2 if o not in strip_objs]
    figo = objs2[0]
    with bpy.context.temp_override(active_object=figo, selected_editable_objects=objs2, selected_objects=objs2):
        bpy.ops.object.join()
    figo.name = f"photographer-{island}"
    for o in objs:
        o.hide_render = True
        o.hide_viewport = True
    # ---- the atlas: laid out on all but the jacket, whose uvs are its strip's; then the jacket joined
    layout_atlas(figo, under_strip=bool(strip_objs), log=log)
    if strip_objs:
        sm_ = strip_objs[0].data
        sm_.uv_layers.new(name="atlas", do_init=True)
        both = [figo] + strip_objs
        with bpy.context.temp_override(active_object=figo, selected_editable_objects=both, selected_objects=both):
            bpy.ops.object.join()
    mods = figo.modifiers.new("rig", "ARMATURE")
    mods.object = rig
    # the shoulders and upper arms: a corrective smooth over what the raised arms crumple (the jackets bunched at
    # the shoulder under the skinning), in every state (the morphs are its evaluation)
    gi_ = {g.name: g.index for g in figo.vertex_groups}
    sg = [gi_[n] for n in gi_ if n.startswith(("clavicle_", "upperarm_", "spine_03"))]
    vg = figo.vertex_groups.new(name="smooth.shoulders")
    # (not the down jacket: decimated hard, it tears under the smoothing)
    puffy_v = set()
    for i_, m_ in enumerate(figo.data.materials):
        if m_.name.split(".")[1] == "puffy":
            for p_ in figo.data.polygons:
                if p_.material_index == i_:
                    puffy_v.update(p_.vertices)
    for v in figo.data.vertices:
        if v.index in puffy_v:
            continue
        w = sum(g.weight for g in v.groups if g.group in sg)
        if w > 0.02:
            vg.add([v.index], min(1.0, w * 1.4), "REPLACE")
    cs = figo.modifiers.new("shoulders", "CORRECTIVE_SMOOTH")
    cs.vertex_group = vg.name
    cs.factor, cs.iterations = SHOULDER_SMOOTH["factor"], SHOULDER_SMOOTH["iterations"]
    cs.smooth_type, cs.rest_source, cs.use_pin_boundary = "LENGTH_WEIGHTED", "ORCO", True
    texs = bake_atlas(figo, P, poses["base"], log, {st: srcs_by[st] for st in styles})
    # ---- the states as arrays
    # (y = 0 is the ground under his origin, where the island stands him: on a hillside a foot may be under it)
    out = export_arrays(figo, P, poses, log, ground=ground, motions=motions)
    lift = -out["ground"]
    T = lambda v: [round(c, 5) for c in (np.array(fig(v)) + [0, lift, 0])]
    A = lambda v: [round(float(c), 5) for c in fig(v)]
    camrec = lambda c: dict(origin=T(c["O"]), x=A(c["x"]), y=A(c["y"]), z=A(c["z"]))
    names_ = ["rest"] + [m for m, _, _ in motions]
    if kit == "tripod":
        camera = {k: camrec(cam0) for k in names_ + ["turn"]}
        # (the story's poses carry the camera, or bend to it where it stands: each its own frame)
        camera.update({m: camrec(cams[m]) for m, s_, _ in motions if "story" in s_})
    else:
        camera = {k: camrec(cams["base" if k == "rest" else k]) for k in names_}
        # (a motion that is offsets from another pose, Wyoming's walk keys from `raise`: its camera as the rest's
        # moved by what that motion moves it from its own base, so the island's sum of each motion's change from
        # the rest (photographer.ts holdCamera) holds)
        for m, _, b in motions:
            if b != "base":
                cm, cb, c0 = cams[m], cams[b], cams["base"]
                camera[m] = camrec(dict(O=c0["O"] + (cm["O"] - cb["O"]), x=(c0["x"] + cm["x"] - cb["x"]).normalized(),
                                        y=(c0["y"] + cm["y"] - cb["y"]).normalized(), z=(c0["z"] + cm["z"] - cb["z"]).normalized()))
        # (no turn in hand now: its frame kept as the rest's for an island that still asks)
        camera["turn"] = camera["rest"]
    c0 = cams["base"] if kit == "hand" else cam0
    lens_pt = on_cam(c0, (0.0, KIT["lens_axis_y"], KIT["lens_spec"]["front"][2] - 0.03))
    got = lens_pt.z + lift
    lf = fig(lens_pt)
    log(f"  lens over his feet: {got:.3f} m (asked {laf}); ahead of them {lf[2]:.3f} m, {lf[0]:+.3f} m to his left")
    out.update(lens_above_feet=dict(asked=laf, got=round(got, 3), status=laf_status, note=height_note),
               lens_from_feet=[round(lf[2], 3), round(lf[0], 3)])
    out.update(kit=kit, lens=of["lens"], eye=T(eyes["base"]), camera=camera, outfit=of["words"],
               eyes={k: T(v) for k, v in eyes.items()}, fits=fits, seconds=round(time.time() - t0),
               motions=[m for m, _, _ in motions], motion_bases={m: b for m, _, b in motions},
               stance=stance or ("lean" if kit == "tripod" else "hand"))
    if of.get("story") == "ride":
        # (Wyoming's ride: the frame beside the horse, glTF: the horse's middle `D` to his right, his hips astride)
        out["ride"] = dict(D=RIDE["D"], hips=T(Vector(RIDE["hips"])))
    log(f"  done {island}: {out['triangles']} triangles, {out['vertices']} vertices, {out['seconds']} s")
    return {st: dict(out, texture=texs[st], style=st) for st in styles}


def layout_atlas(figo, under_strip=False, log=print):
    """the figure's islands laid out afresh in one texture (MakeHuman's own seams kept, the face and hands given more
    of it); under the jacket's strip when there is one"""
    me = figo.data
    me.uv_layers.new(name="atlas", do_init=True)
    me.uv_layers.active = me.uv_layers["atlas"]
    vl = bpy.context.view_layer
    vl.update()
    for o in list(bpy.context.scene.objects):
        if o is not None:
            o.select_set(False)
    vl.objects.active = figo
    figo.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # (mode changes reallocate the mesh's layers: every layer is looked up again by name after one)
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers["atlas"].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    mat_of_loop = np.zeros(len(me.loops), int)
    for p in me.polygons:
        mat_of_loop[p.loop_start:p.loop_start + p.loop_total] = p.material_index
    for i, m in enumerate(me.materials):
        f = TEXEL.get(m.name.split(".")[1], 1.0)
        sel = mat_of_loop == i
        if sel.any() and f != 1.0:
            c = uv[sel].mean(0)
            uv[sel] = c + (uv[sel] - c) * f
    me.uv_layers["atlas"].data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.005)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers["atlas"].data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    if under_strip:
        uv[:, 1] *= STRIP["v"][0] - 0.006
        me.uv_layers["atlas"].data.foreach_set("uv", uv.ravel())
    log(f"  atlas uv: {uv.min(0).round(3).tolist()} to {uv.max(0).round(3).tolist()}")


# the bake: the occlusion's samples, its rays' reach (m), its weight in the albedo, its smoothing (px); the margin
BAKE = dict(samples=384, distance=0.12, ao=0.38, smooth=2, margin=12)


def bake_atlas(figo, P, base_pose, log, srcs_by):
    """an occlusion baked on the figure at rest, then for each style its albedo baked through (an emission bake of
    that style's recoloured sources, swapped into the pieces' materials), the occlusion multiplied in at BAKE's
    weight, the jacket's strip painted; {style: texture}"""
    me = figo.data
    me.uv_layers.active = me.uv_layers["atlas"]
    strip_mat = [i for i, m in enumerate(me.materials) if m.name.split(".")[1] == "puffy"]
    vl = bpy.context.view_layer
    vl.update()
    for o in list(bpy.context.scene.objects):
        if o is not None:
            o.select_set(False)
    vl.objects.active = figo
    figo.select_set(True)
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = 16
    if scn.world is None:
        scn.world = bpy.data.worlds.new("bake")
    scn.world.use_nodes = True
    scn.world.light_settings.distance = BAKE["distance"]
    # (the occlusion on the figure at rest, his arms off his sides: what his clothes keep off each other, the collar on
    # the neck, a hem on the trousers, a sleeve on the arm, and none of a pose's arms across his chest; November 6,
    # "blotchy": baked on the pose at 64 samples it was noisy, and black wherever the decimated elbow folded through)
    armatures([figo], False)

    def bake(kind, samples):
        im = bpy.data.images.new(f"bake.{kind}", ATLAS, ATLAS, alpha=False, float_buffer=True)
        im.colorspace_settings.name = "Non-Color"
        for m in me.materials:
            nt = m.node_tree
            nd = nt.nodes.get("bake.target") or nt.nodes.new("ShaderNodeTexImage")
            nd.name = "bake.target"
            nd.image = im
            nt.nodes.active = nd
        scn.cycles.samples = samples
        t1 = time.time()
        bpy.ops.object.bake(type=kind, margin=BAKE["margin"], margin_type="EXTEND", use_clear=True)
        log(f"  bake {kind}: {time.time() - t1:.0f} s")
        px = image_px(im)
        bpy.data.images.remove(im)
        return px
    occ = bake("AO", BAKE["samples"])[..., 0]
    # the islands (the atlas's own triangles), and the occlusion smoothed inside them alone
    uvl = me.uv_layers["atlas"].data
    isl = np.zeros((ATLAS, ATLAS), bool)
    tris = [[tuple(uvl[k].uv) for k in loops] for f, loops in face_tris(me) if me.polygons[f].material_index not in strip_mat]
    raster((ATLAS, ATLAS), tris, [True] * len(tris), isl)
    w = isl.astype(np.float64)
    occ = np.where(isl, blur(occ * w, BAKE["smooth"]) / np.maximum(blur(w, BAKE["smooth"]), 1e-4), 1.0)
    isl_s = isl.copy()
    if strip_mat:
        sv = int(STRIP["v"][0] * ATLAS) - 2
        isl_s[sv:, :] = True
    out = {}
    for style, srcs in srcs_by.items():
        for m in me.materials:
            key = m.name.split(".")[1]
            key = "body" if key in ("head", "hands", "skin") else key
            nd = m.node_tree.nodes.get("src.image")
            if nd is not None and key in srcs:
                nd.image = srcs[key]
        col = bake("EMIT", 16)[..., :3]
        tex = col * (1 - BAKE["ao"] * (1 - np.clip(occ, 0, 1)))[..., None]
        if strip_mat:
            tex = paint_strip(tex, style)
        # (every island carried out over the empty atlas, so no mip level reaches black at a seam)
        out[style] = dilate(tex, isl_s)
        log(f"  {style}: albedo mean {col[isl].mean(axis=0).round(3).tolist()}, occlusion mean {occ[isl].mean():.2f}")
    armatures([figo], True)
    return out


# the cloth kept off the skin in every state (fit_cloth): a cloth point nearer the skin than `gap` along the
# skin's normal (within `reach`, by at most `most`) is pushed out to it, its neighbours `spread` of the way; a point of
# the arms', neck's or legs' skin that stands outside a cloth face by less than `pull` (a ray in along its normal meets
# the cloth's outside, no skin between) is drawn back under it (November 6: skin through both sleeves at the upper arm
# and the elbow, at the camera). (`pull` is short: an arm let down by the shirt's side, half into it, is not a poke,
# and drawn in from 3 cm the whole upper arm went under the shirt)
CLOTH_FIT = dict(gap=0.006, reach=0.035, spread=0.5, pull=0.008, under=0.004, most=0.012,
                 hem_loop=0.42, hem_reach=0.05, hem_gap=0.012)


def fit_cloth(V, pieces, tris, nbrs, log=None, name=""):
    """V (n, 3) one state's points (Blender); pieces: per point its piece; tris (m, 3); nbrs: per cloth point its
    cloth neighbours. Returns V with the cloth pushed off the skin and the poking skin drawn in."""
    V = V.copy()
    skin_p = np.isin(pieces, ("head", "hands", "skin"))
    cloth_p = pieces == "suit"
    if not cloth_p.any():
        return V
    tp = pieces[tris[:, 0]]
    st = tris[np.isin(tp, ("head", "hands", "skin"))]
    ct = tris[tp == "suit"]
    bvh_s = BVHTree.FromPolygons(V.tolist(), st.tolist(), all_triangles=True)
    bvh_c = BVHTree.FromPolygons(V.tolist(), ct.tolist(), all_triangles=True)
    # the cloth's normals (area-weighted, from its own faces)
    Nc = np.zeros_like(V)
    fn = np.cross(V[ct[:, 1]] - V[ct[:, 0]], V[ct[:, 2]] - V[ct[:, 0]])
    for k in range(3):
        np.add.at(Nc, ct[:, k], fn)
    Nc /= np.maximum(np.linalg.norm(Nc, axis=1, keepdims=True), 1e-12)
    G = CLOTH_FIT
    # 1. the skin that pokes out through a cloth face: drawn in under it
    pulled = 0
    Ns = np.zeros_like(V)
    fs = np.cross(V[st[:, 1]] - V[st[:, 0]], V[st[:, 2]] - V[st[:, 0]])
    for k in range(3):
        np.add.at(Ns, st[:, k], fs)
    Ns /= np.maximum(np.linalg.norm(Ns, axis=1, keepdims=True), 1e-12)
    for i in np.nonzero(pieces == "skin")[0]:
        n = Vector(Ns[i])
        o = Vector(V[i]) - n * 0.0005
        hit = bvh_c.ray_cast(o, -n, G["pull"])
        if hit[0] is None or hit[1].dot(n) < 0.3:
            continue
        # (only cloth straight under the skin: a ray that leaves the limb first has found the cloth of another part,
        # an arm hanging by the shirt's side, and is no poke; November 6, the arm drawn onto the shirt)
        hs = bvh_s.ray_cast(o - n * 0.002, -n, G["pull"])
        if hs[0] is not None and hs[3] + 0.002 < hit[3]:
            continue
        V[i] = np.array(hit[0]) - Ns[i] * G["under"]
        pulled += 1
    # 2. the cloth nearer the skin than the gap: pushed out along the skin's normal
    disp = np.zeros_like(V)
    for i in np.nonzero(cloth_p)[0]:
        loc, nrm, fi, d = bvh_s.find_nearest(Vector(V[i]), G["reach"])
        if loc is None:
            continue
        n = np.array(nrm)
        if n @ Nc[i] < 0.2:
            continue
        sgn = (V[i] - np.array(loc)) @ n
        if sgn < G["gap"]:
            # (at most `most`: cloth folded deep into the arm is left there, the skin over it drawn in instead)
            disp[i] = n * min(G["gap"] - sgn, G["most"])
    moved = np.linalg.norm(disp, axis=1) > 1e-6
    out = disp.copy()
    for i in np.nonzero(cloth_p & ~moved)[0]:
        nb = nbrs.get(i)
        if nb:
            out[i] = disp[nb].mean(0) * G["spread"]
    V += out
    # 3. the hems of the sleeves and legs (the cloth's small open loops close round a limb): drawn in to the limb, so
    # an arm raised does not show the sleeve's inside past its hem (November 6, Australia's left sleeve)
    hemmed = 0
    from collections import Counter
    ec = Counter()
    for t in ct:
        for k in range(3):
            a_, b_ = int(t[k]), int(t[(k + 1) % 3])
            ec[(min(a_, b_), max(a_, b_))] += 1
    adj = {}
    for (a_, b_), c in ec.items():
        if c == 1:
            adj.setdefault(a_, []).append(b_)
            adj.setdefault(b_, []).append(a_)
    seen = set()
    for v0 in adj:
        if v0 in seen:
            continue
        loop, stack = [], [v0]
        while stack:
            v = stack.pop()
            if v in seen:
                continue
            seen.add(v)
            loop.append(v)
            stack += [u for u in adj[v] if u not in seen]
        P_ = V[loop]
        per = sum(np.linalg.norm(V[u] - V[v]) for v in loop for u in adj[v]) / 2
        if len(loop) < 6 or per > G["hem_loop"]:
            continue
        near = [bvh_s.find_nearest(Vector(q), G["hem_reach"]) for q in P_]
        if sum(n[0] is not None for n in near) < 0.8 * len(loop):
            continue
        for i, (loc, nrm, _, d) in zip(loop, near):
            if loc is None:
                continue
            off = (V[i] - np.array(loc)) @ np.array(nrm)
            if off > G["hem_gap"]:
                V[i] = np.array(loc) + np.array(nrm) * G["hem_gap"]
                hemmed += 1
    if log:
        log(f"  cloth fit {name}: {int(moved.sum())} cloth points pushed out (at most {np.linalg.norm(disp, axis=1).max() * 1000:.1f} mm), {pulled} skin points drawn in, {hemmed} hem points drawn to the limb")
    return V


def export_arrays(figo, P, poses, log, uv_name="atlas", ground=None, colour=None, motions=MOTIONS["tripod"]):
    """the figure in each state (glTF frame): unique vertices (position, normal, atlas uv), triangles, and the
    three motions' offsets; `turn`'s taken with `raise` on (the island glances from there)"""
    dg_get = bpy.context.evaluated_depsgraph_get
    states = {}
    fit = None
    for name, mats in poses.items():
        apply_pose(P, mats)
        dg = dg_get()
        ev = figo.evaluated_get(dg)
        me = ev.to_mesh()
        V = mesh_np(me)
        N = np.array([tuple(c.vector) for c in me.corner_normals])
        lv = np.empty(len(me.loops), np.int64)
        me.loops.foreach_get("vertex_index", lv)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers[uv_name].data.foreach_get("uv", uv)
        if colour and name == "base":
            ca = me.color_attributes[colour]
            cv = np.empty(len(ca.data) * 4, np.float32)
            ca.data.foreach_get("color", cv)
            cv = cv.reshape(-1, 4)
        me.calc_loop_triangles()
        tl = np.array([tuple(t.loops) for t in me.loop_triangles], np.int64)
        if uv_name == "atlas":
            if fit is None:
                mats = [m.name.split(".")[1] if m and "." in m.name else "" for m in me.materials]
                pieces = np.array([""] * len(V), dtype=object)
                for p_ in me.polygons:
                    for v_ in p_.vertices:
                        pieces[v_] = mats[p_.material_index]
                pieces = pieces.astype(str)
                vt = np.array([tuple(t.vertices) for t in me.loop_triangles], np.int64)
                nbrs = {}
                for e in me.edges:
                    a_, b_ = e.vertices
                    if pieces[a_] == "suit" and pieces[b_] == "suit":
                        nbrs.setdefault(a_, []).append(b_)
                        nbrs.setdefault(b_, []).append(a_)
                fit = (pieces, vt, nbrs)
            V = fit_cloth(V, *fit, log=log, name=name)
        states[name] = (V, N, lv, uv.reshape(-1, 2), tl)
        ev.to_mesh_clear()
    V0, N0, lv, uv, tl = states["base"]
    key = np.column_stack([lv, np.round(uv * 4096).astype(np.int64), np.round(N0 * 64).astype(np.int64)])
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    g = lambda a: np.column_stack([a[:, 0], a[:, 2], -a[:, 1]])
    pos = g(V0[lv[first]])
    nor = g(N0[first])
    ground = float(pos[:, 1].min()) if ground is None else ground
    pos[:, 1] -= ground
    tris = inv[tl]
    # (a triangle's winding: Blender's counter-clockwise outward is glTF's too; the axis swap is a rotation)
    morphs = {}
    for name, _, base in motions:
        Vs, Ns = states[name][0], states[name][1]
        Vb, Nb = states[base][0], states[base][1]
        morphs[name] = (g(Vs[lv[first]] - Vb[lv[first]]), g(Ns[first] - Nb[first]))
    for name, (dp, dn) in morphs.items():
        moved = (np.linalg.norm(dp, axis=1) > 5e-4) | (np.linalg.norm(dn, axis=1) > 0.02)
        log(f"  morph {name}: {moved.sum()} of {len(pos)} vertices move, at most {np.linalg.norm(dp, axis=1).max() * 100:.1f} cm")
    apply_pose(P, poses["base"])
    out = dict(position=pos, normal=nor, uv=uv[first], index=tris, morphs=morphs, ground=ground,
               vertices=len(pos), triangles=len(tris))
    if colour:
        out["colour"] = cv[lv[first]]
    return out


# ---------------------------------------------------------------- the file
JPEG_QUALITY = 90


# the texture's size in the file, by style: clay's and model's flat colours and soft occlusion need half the plain's
OUT_TEX = dict(clay=1024, model=1024, plain=2048)


def jpeg_bytes(tex, scratch, size=None):
    """the atlas (linear, rows from the bottom) as a JPEG: magick, JPEG_QUALITY, its chroma at full resolution
    (November 6: at 84 and 4:2:0 a near-white shirt's smooth shading broke into blocks of tint), at `size`"""
    png = os.path.join(scratch, "atlas.png")
    path = os.path.join(scratch, "atlas.jpg")
    save_png(png, lin_srgb(tex[::-1]))
    rs = ["-filter", "Box", "-resize", f"{size}x{size}"] if size and size < tex.shape[0] else []
    subprocess.run(["magick", png, *rs, "-quality", str(JPEG_QUALITY), "-sampling-factor", "1x1", "-strip", path], check=True)
    with open(path, "rb") as fh:
        b = fh.read()
    os.remove(path)
    os.remove(png)
    return b


def write_glb(path, f, scratch):
    """one node (the figure, its extras), one mesh of one primitive (POSITION float, NORMAL normalized bytes and
    TEXCOORD_0 normalized shorts: KHR_mesh_quantization; its atlas, JPEG); uint16 indices; a morph target for each of
    his motions (f["motions"]; sparse: only the vertices that move)"""
    bin_ = bytearray()
    views, accs = [], []

    def view(b, target=None, stride=None):
        while len(bin_) % 4:
            bin_.append(0)
        v = {"buffer": 0, "byteOffset": len(bin_), "byteLength": len(b)}
        if target:
            v["target"] = target
        if stride:
            v["byteStride"] = stride
        bin_.extend(b)
        views.append(v)
        return len(views) - 1

    def acc(**kw):
        accs.append(dict(kw))
        return len(accs) - 1

    def primitive(g, material):
        pos = g["position"].astype(np.float32)
        n = len(pos)
        attrs = {"POSITION": acc(bufferView=view(pos.tobytes(), 34962), componentType=5126, count=n, type="VEC3",
                                 min=pos.min(0).tolist(), max=pos.max(0).tolist())}
        nq = np.zeros((n, 4), np.int8)
        nn = g["normal"] / np.maximum(np.linalg.norm(g["normal"], axis=1, keepdims=True), 1e-9)
        nq[:, :3] = np.clip(np.round(nn * 127), -127, 127)
        attrs["NORMAL"] = acc(bufferView=view(nq.tobytes(), 34962, 4), componentType=5120, normalized=True, count=n, type="VEC3")
        uvq = np.zeros((n, 2), np.uint16)
        uvq[:, 0] = np.clip(np.round(g["uv"][:, 0] * 65535), 0, 65535)
        uvq[:, 1] = np.clip(np.round((1 - g["uv"][:, 1]) * 65535), 0, 65535)
        attrs["TEXCOORD_0"] = acc(bufferView=view(uvq.tobytes(), 34962, 4), componentType=5123, normalized=True, count=n, type="VEC2")
        if "colour" in g:
            cq = np.clip(np.round(g["colour"] * 255), 0, 255).astype(np.uint8)
            attrs["COLOR_0"] = acc(bufferView=view(cq.tobytes(), 34962, 4), componentType=5121, normalized=True, count=n, type="VEC4")
        idx = g["index"].astype(np.uint16).ravel()
        ii = acc(bufferView=view(idx.tobytes(), 34963), componentType=5123, count=len(idx), type="SCALAR")
        targets = []
        for name in f["motions"]:
            dp, dn = g["morphs"][name]
            moved = np.nonzero((np.linalg.norm(dp, axis=1) > 2e-4) | (np.linalg.norm(dn, axis=1) > 0.01))[0].astype(np.uint16)
            t = {}
            if len(moved) == 0:
                targets.append({"POSITION": acc(componentType=5126, count=n, type="VEC3", min=[0, 0, 0], max=[0, 0, 0]),
                                "NORMAL": acc(componentType=5126, count=n, type="VEC3")})
                continue
            iv_ = view(moved.tobytes())
            # positions: normalized shorts (metres over 1, 0.03 mm steps); normals: normalized bytes where every
            # offset fits in [-1, 1], else normalized shorts with the few that do not clamped
            # (an offset of a metre or more, Abisko's sit: floats)
            if np.abs(dp[moved]).max() < 0.999:
                q = np.clip(np.round(dp[moved] * 32767), -32767, 32767).astype(np.int16)
                full = np.zeros((n, 3), np.int16)
                full[moved] = q
                t["POSITION"] = acc(componentType=5122, normalized=True, count=n, type="VEC3", min=full.min(0).tolist(), max=full.max(0).tolist(),
                                    sparse={"count": int(len(moved)), "indices": {"bufferView": iv_, "componentType": 5123},
                                            "values": {"bufferView": view(q.tobytes())}})
            else:
                q = dp[moved].astype(np.float32)
                full = np.zeros((n, 3), np.float32)
                full[moved] = q
                t["POSITION"] = acc(componentType=5126, count=n, type="VEC3", min=full.min(0).tolist(), max=full.max(0).tolist(),
                                    sparse={"count": int(len(moved)), "indices": {"bufferView": iv_, "componentType": 5123},
                                            "values": {"bufferView": view(q.tobytes())}})
            over = float((np.abs(dn[moved]) > 1).any(1).mean())
            if over > 0:
                # (a normal turned past a right angle, as a leg is in the sit: its offsets past what shorts hold)
                qn, ct = dn[moved].astype(np.float32), 5126
                t["NORMAL"] = acc(componentType=ct, count=n, type="VEC3",
                                  sparse={"count": int(len(moved)), "indices": {"bufferView": iv_, "componentType": 5123},
                                          "values": {"bufferView": view(qn.tobytes())}})
                targets.append(t)
                continue
            if over == 0 and name != "raise":
                qn, ct = np.clip(np.round(dn[moved] * 127), -127, 127).astype(np.int8), 5120
            else:
                qn, ct = np.clip(np.round(dn[moved] * 32767), -32767, 32767).astype(np.int16), 5122
            t["NORMAL"] = acc(componentType=ct, normalized=True, count=n, type="VEC3",
                              sparse={"count": int(len(moved)), "indices": {"bufferView": iv_, "componentType": 5123},
                                      "values": {"bufferView": view(qn.tobytes())}})
            targets.append(t)
        return {"attributes": attrs, "indices": ii, "material": material, "targets": targets}

    prims = [primitive(f, 0)]
    jpg = jpeg_bytes(f["texture"], scratch, OUT_TEX.get(f.get("style", "plain")))
    images = [{"bufferView": view(jpg), "mimeType": "image/jpeg"}]
    textures = [{"sampler": 0, "source": 0}]
    # (matte: clay and model as a figurine's paint, plain as cloth and skin)
    rough = 0.92 if f.get("style") in ("clay", "model") else 0.85
    materials = [{"name": "photographer", "doubleSided": True,
                  "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": rough}}]
    png = b""
    base_of = f.get("motion_bases") or {m: b for m, _, b in MOTIONS[f["kit"]]}
    extras = dict(kit=f["kit"], lens=f["lens"], style=f.get("style"), stance=f.get("stance"), eye=f["eye"], camera=f["camera"],
                  triangles=int(f["triangles"]), outfit=f["outfit"], lensAboveFeet=f.get("lens_above_feet"),
                  lensFromFeet=f.get("lens_from_feet"), motions=f["motions"],
                  eyes={("rest" if k == "base" else k): v for k, v in f["eyes"].items()},
                  units="metres; y up; facing +z; his right hand toward -x; feet on y = 0",
                  eyeIs="the right eye's cornea (its front), at rest",
                  lensFromFeetIs="the lens's front, metres ahead of his feet along his heading and to his left, at rest",
                  morphs="; ".join(f"{m}: offsets from {'the pose' if b == 'base' else b}" for m, b in base_of.items()),
                  source="pipeline/photographer_figure.py")
    if f.get("ride"):
        extras["ride"] = f["ride"]
    gl = {
        "asset": {"version": "2.0", "generator": "pipeline/photographer_figure.py (Blender, MPFB 2, MakeHuman CC0 assets)"},
        "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0, "scenes": [{"name": f["name"], "nodes": [0], "extras": extras}],
        "nodes": [{"name": f["name"], "mesh": 0, "extras": extras}],
        "meshes": [{"name": f["name"], "weights": [0] * len(f["motions"]), "extras": {"targetNames": list(f["motions"])}, "primitives": prims}],
        "materials": materials,
        "textures": textures,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
        "images": images,
        "buffers": [{"byteLength": 0}], "bufferViews": views, "accessors": accs,
    }
    while len(bin_) % 4:
        bin_.append(0)
    gl["buffers"][0]["byteLength"] = len(bin_)
    js = json.dumps(gl, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<4sII", b"glTF", 2, total))
        fh.write(struct.pack("<I4s", len(js), b"JSON"))
        fh.write(js)
        fh.write(struct.pack("<I4s", len(bin_), b"BIN\0"))
        fh.write(bin_)
    return total, len(jpg) + len(png)


# ---------------------------------------------------------------- the review sheet
def render_sheet(glb, island, path, scratch, log=print):
    """the written file, imported back: at rest, raised, raised and turned, and shifted, from the front three-quarter
    and the side, with a close look at the head and hands at rest; a dark box and cylinder where the camera is (the
    contract's frame and the kit's body box and lens), a thin column under it on the tripod islands"""
    clear()
    with open(glb, "rb") as fh:
        fh.seek(12)
        ln = struct.unpack("<I", fh.read(4))[0]
        fh.read(4)
        gl = json.loads(fh.read(ln))
    ex = gl["nodes"][0]["extras"]
    bpy.ops.import_scene.gltf(filepath=glb)
    mo = next(o for o in bpy.data.objects if o.type == "MESH")
    keys = mo.data.shape_keys.key_blocks if mo.data.shape_keys else {}
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 600, 800
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGB"
    scn.view_settings.view_transform = "AgX" if "AgX" in [v.identifier for v in scn.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    w = bpy.data.worlds.new("sky")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.75, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.0
    sun.angle = math.radians(3)
    so = link("sun", sun)
    so.rotation_euler = (math.radians(48), 0, math.radians(-38))
    bpy.ops.mesh.primitive_plane_add(size=30)
    ground = bpy.context.active_object
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (0.36, 0.35, 0.33, 1)
    ground.data.materials.append(gm)
    blk = bpy.data.materials.new("camera")
    blk.use_nodes = True
    blk.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (0.025, 0.025, 0.028, 1)
    blk.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.5
    k = kit_anchors(ex["lens"])
    B = lambda v: Vector((v[0], -v[2], v[1]))

    def camera_at(c):
        made = []
        bb = k["body_box"]
        L = k["lens_spec"]
        r = L["diameter"] / 2
        z1 = L["front"][2]
        z0 = z1 - L["length"]
        boxes = [("box", ((bb["x"][0] + bb["x"][1]) / 2, (bb["y"][0] + bb["y"][1]) / 2, (bb["z"][0] + bb["z"][1]) / 2),
                  ((bb["x"][1] - bb["x"][0]) / 2, (bb["y"][1] - bb["y"][0]) / 2, (bb["z"][1] - bb["z"][0]) / 2)),
                 ("cyl", (0, k["lens_axis_y"], (z0 + z1) / 2), (r, r, (z1 - z0) / 2))]
        if ex["kit"] == "tripod":
            sock = k["socket"]
            O = B(c["origin"])
            yv = B(c["y"])
            low = (O + yv * sock[1]).z
            boxes.append(("cyl", (sock[0], sock[1] - low / 2, sock[2]), (0.012, 0.012, low / 2), "vertical"))
        for item in boxes:
            kind, ctr, half = item[:3]
            if kind == "box":
                bpy.ops.mesh.primitive_cube_add(size=2)
            else:
                bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1, depth=2)
            o = bpy.context.active_object
            ax = [B(c["x"]), B(c["y"]), B(c["z"])]
            if len(item) > 3:
                ax = [B(c["x"]), B(c["z"]), B(c["y"])]
                ax[2] = Vector((0, 0, 1))
            M = Matrix.Identity(4)
            for j, a in enumerate(ax):
                for i in range(3):
                    M[i][j] = a[i] * half[j]
            M.translation = B(c["origin"]) + B(c["x"]) * ctr[0] + B(c["y"]) * ctr[1] + B(c["z"]) * ctr[2]
            o.matrix_world = M
            o.data.materials.append(blk)
            made.append(o)
        return made
    cam = bpy.data.cameras.new("view")
    co = link("view", cam)
    scn.camera = co

    def look(pos, tgt, lens):
        co.location = pos
        co.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        cam.lens = lens
    panels = []
    want = dict(raise_={"raise": 1}, turn={"raise": 1, "turn": 1}, look={"raise": 1, "look": 1}, shift={"shift": 1})
    rows = [("rest", {}, "rest")] + [(m, want.get(m if m != "raise" else "raise_", {m: 1}), m) for m in ex.get("motions", ("raise", "turn", "shift"))]
    for label, wts, camkey in rows:
        for kb in ex.get("motions", ()):
            if kb in keys:
                keys[kb].value = wts.get(kb, 0.0)
        made = camera_at(ex["camera"].get(camkey, ex["camera"]["rest"]))
        views = [("q", (2.0, -2.9, 1.35), (0.0, -0.1, 0.95), 50), ("s", (-3.4, -0.35, 1.25), (0.0, -0.1, 0.95), 50)]
        C = B(ex["camera"].get(camkey, ex["camera"]["rest"])["origin"])
        Et = B(ex["eyes"].get(label, ex["eye"]))
        # the hands on the camera, from his front right; his head and collar from his front left and his right side
        views.append(("c", (C.x - 0.5, C.y - 0.85, C.z + 0.05), (C.x + 0.03, C.y - 0.05, C.z - 0.1), 70))
        views.append(("h", (Et.x + 0.7, Et.y - 0.8, Et.z + 0.02), (Et.x, Et.y + 0.03, Et.z - 0.09), 85))
        views.append(("n", (Et.x - 1.05, Et.y + 0.05, Et.z - 0.05), (Et.x, Et.y + 0.05, Et.z - 0.12), 85))
        for v, pos, tgt, lens in views:
            look(pos, tgt, lens)
            fp = os.path.join(scratch, f"panel-{island}-{label}-{v}.png")
            scn.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            panels.append(fp)
        for o in made:
            bpy.data.objects.remove(o)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    rows_ = []
    for label, _, _ in rows:
        row = [p for p in panels if f"-{label}-" in p]
        rp = os.path.join(scratch, f"row-{label}.png")
        subprocess.run(["magick", *row, "-bordercolor", "#8a8f98", "-border", "4", "+append", rp], check=True)
        rows_.append(rp)
    subprocess.run(["magick", *rows_, "-append", "-resize", "50%", path], check=True)
    for rp in rows_:
        os.remove(rp)
    for p in panels:
        os.remove(p)
    log(f"SHEET {path}")


# ---------------------------------------------------------------- Abisko's down jacket
# "men s black puffy jacket" by funlab117 (Sketchfab, CC BY 4.0; pipeline/abisko_figures.py's, so both Abisko Jacks
# match), a goose-down jacket modelled hood up on an A-posed figure (its sleeves 53 degrees below level, MakeHuman's
# 49): as downloaded (less the viewer's turn) its hood is at -y and its front at -z.
PUFFY_SMOOTH = dict(before=0, after=1, edge=10)
SUIT_BLUE = (0.028, 0.05, 0.3)      # linear, as abisko_figures.py's blue_suit
SUIT_BLACK = (0.034, 0.035, 0.04)
SUIT_BAND = (0.30, 0.31, 0.31)      # the reflective band on each forearm
CHEST_BAND = (1.17, 1.30)           # metres up, at rest: the black band across his chest (abisko-20250323-006)


def fit_puffy(body, rig, parts, log):
    """the jacket onto the MakeHuman body at rest: turned upright, scaled so its sleeves' span is his wrists' and
    6 cm, the hood's top 3 cm over his crown, centred on his chest; each vertex weighted to the rig as the four
    nearest points of his skin (the whole body, unmasked) are"""
    from mathutils.kdtree import KDTree
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(JACKET, "scene.gltf"))
    new = [o for o in bpy.data.objects if o not in before]
    root = next(o for o in new if o.name.startswith("Sketchfab_model"))
    Rr = root.matrix_world.inverted()
    bm = bmesh.new()
    for o in new:
        if o.type == "MESH":
            me = o.data.copy()
            me.transform(Rr @ o.matrix_world)
            for uvl in list(me.uv_layers)[1:]:
                me.uv_layers.remove(uvl)
            bm.from_mesh(me)
            bpy.data.meshes.remove(me)
    for o in new:
        bpy.data.objects.remove(o)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    # (its faces come wound either way, half of them facing in: made consistent, each piece facing out)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("puffy")
    bm.to_mesh(me)
    bm.free()
    P = mesh_np(me)
    Q = np.column_stack([P[:, 0], P[:, 2], -P[:, 1]])
    pb = rig.pose.bones
    Ma = rig.matrix_world
    wl, wr = Ma @ pb["hand_l"].head, Ma @ pb["hand_r"].head
    span = np.percentile(Q[:, 0], 99.7) - np.percentile(Q[:, 0], 0.3)
    k = ((wl - wr).length + 0.06) / span
    Q *= k
    crown = (Ma @ pb["head"].tail).z
    trunk = np.abs(Q[:, 0]) < 0.12
    Q[:, 2] += crown + 0.03 - Q[trunk][:, 2].max()
    # his skin, whole, at rest
    mods = [(m, m.show_viewport) for m in body.modifiers]
    for m, _ in mods:
        m.show_viewport = False
    dg = bpy.context.evaluated_depsgraph_get()
    sk = bpy.data.meshes.new_from_object(body.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    for m, on in mods:
        m.show_viewport = on
    S_ = mesh_np(sk)
    band = (S_[:, 2] > 1.2) & (S_[:, 2] < 1.4) & (np.abs(S_[:, 0]) < 0.1)
    jb = trunk & (Q[:, 2] > 1.2) & (Q[:, 2] < 1.4)
    # (centred on the chest's skin, front to back and side to side: the spine's bones run near his back)
    Q[:, 0] -= (Q[jb][:, 0].max() + Q[jb][:, 0].min()) / 2
    Q[:, 1] += (S_[band][:, 1].max() + S_[band][:, 1].min()) / 2 - (Q[jb][:, 1].max() + Q[jb][:, 1].min()) / 2
    me.vertices.foreach_set("co", Q.astype(np.float32).ravel())
    me.update()
    names = [g.name for g in body.vertex_groups]
    bones = [b.name for b in pb if b.name != "Root"]
    gi = {n: i for i, n in enumerate(names)}
    in_body = gi.get("body")
    # each limb's skin (by its strongest bone), and each jacket point's limb (its nearest bone): a cuff that hangs by
    # the thigh takes the forearm's weights, not the thigh's
    def limb(bn):
        for pre, L in (("clavicle_l", "arm_l"), ("upperarm_l", "arm_l"), ("lowerarm_l", "arm_l"), ("clavicle_r", "arm_r"),
                       ("upperarm_r", "arm_r"), ("lowerarm_r", "arm_r"), ("neck", "head"), ("head", "head"), ("thigh", "legs"),
                       ("calf", "legs"), ("foot", "legs"), ("ball", "legs")):
            if bn.startswith(pre):
                return L
        if bn.endswith("_l") and bn.split("_")[0] in ("hand", "index", "middle", "ring", "pinky", "thumb"):
            return "arm_l"
        if bn.endswith("_r") and bn.split("_")[0] in ("hand", "index", "middle", "ring", "pinky", "thumb"):
            return "arm_r"
        return "trunk"
    W = np.zeros((len(sk.vertices), len(bones)))
    pts = {}
    for v in sk.vertices:
        gs = {g.group: g.weight for g in v.groups}
        if in_body is not None and gs.get(in_body, 0) <= 0:
            continue
        for j, bn in enumerate(bones):
            if bn in gi and gi[bn] in gs:
                W[v.index, j] = gs[gi[bn]]
        if W[v.index].max() > 0:
            pts.setdefault(limb(bones[int(np.argmax(W[v.index]))]), []).append(v.index)
    kds = {}
    for L, ids in pts.items():
        kd = KDTree(len(ids))
        for i in ids:
            kd.insert(sk.vertices[i].co, i)
        kd.balance()
        kds[L] = kd
    segs = [(bn, np.array(Ma @ pb[bn].head), np.array(Ma @ pb[bn].tail)) for bn in
            ("pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head", "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l",
             "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r", "thigh_l", "thigh_r")]
    o = link("puffy", me)
    for bn in bones:
        o.vertex_groups.new(name=bn)
    Wq = np.zeros((len(Q), len(bones)))
    for i, q in enumerate(Q):
        best = None
        for bn, a_, b_ in segs:
            ab = b_ - a_
            t = np.clip(np.dot(q - a_, ab) / np.dot(ab, ab), 0, 1)
            d = np.linalg.norm(q - (a_ + t * ab))
            if best is None or d < best[0]:
                best = (d, bn)
        L = limb(best[1])
        L = L if L in kds else "trunk"
        near = kds[L].find_n(Vector(q), 6)
        ws = np.array([1.0 / max(d, 1e-3) ** 2 for _, _, d in near])
        Wq[i] = (ws[:, None] * W[[j for _, j, _ in near]]).sum(0) / ws.sum()
    Wq /= np.maximum(Wq.sum(1, keepdims=True), 1e-9)
    for j, bn in enumerate(bones):
        vg = o.vertex_groups[bn]
        idx = np.nonzero(Wq[:, j] > 0.01)[0]
        for i in idx:
            vg.add([int(i)], float(Wq[i, j]), "REPLACE")
    o.parent = rig
    md = o.modifiers.new("rig", "ARMATURE")
    md.object = rig
    bpy.data.meshes.remove(sk)
    for p in me.polygons:
        p.use_smooth = True
    log(f"  down jacket: {len(me.polygons)} faces, scale {k:.3f}, hood top {Q[:, 2].max():.3f} m, hem {Q[trunk][:, 2].min():.3f} m")
    return o


# November 6, second pass: funlab117's jacket came out shredded however it was decimated and smoothed (a sculpt's
# topology, fitted and skinned by nearest points: the verifier's "faceted and rough close up, with a jagged hood
# edge"), so the expedition suit is made from his own skin instead (make_puffy_shell): the torso to the hip, the arms
# to the wrist, and the head and neck less a face opening, stood off the skin (the torso and arms along their
# smoothed normals, by PUFFY["thick"] with horizontal baffles; the hood round the skull's middle, the ears smoothed
# out), the opening's, cuffs' and hem's edges evened along themselves. Being his skin's faces it carries his skin's
# weights and bends as he does. Coloured as before (puffy_colours).
PUFFY = dict(thick=0.03, arm=0.024, baffle=(0.09, 0.009), hem=0.9, hood=0.034, opening=(0.072, 0.112, -0.022), inner=0.058,
             hood_smooth=8)


def make_puffy_shell(body, rig, parts, log=print):
    V, F = body_rest(body)
    names = [g.name for g in body.vertex_groups]
    gi = {n: i for i, n in enumerate(names)}
    nv = len(V)
    W = np.zeros((nv, len(names)))
    for v in body.data.vertices:
        for g in v.groups:
            W[v.index, g.group] = g.weight
    col = lambda pre: W[:, [gi[n] for n in names if n.startswith(pre)]].sum(1)
    skin = W[:, gi["body"]] > 0
    hand = col(("hand_", "index_", "middle_", "ring_", "pinky_", "thumb_"))
    head = col(("head",)) + 0.6 * col(("neck_01",))
    eye = np.array([tuple(parts["eyes"].matrix_world @ v.co) for v in parts["eyes"].data.vertices]).mean(0)
    crown = V[(col(("head",)) > 0.9) & skin]
    C = crown[crown[:, 2] > np.percentile(crown[:, 2], 40)].mean(0)
    C[0] = 0.0
    ax, az, dz = PUFFY["opening"]
    zc = eye[2] + dz
    opening = (((V[:, 0] / ax) ** 2 + ((V[:, 2] - zc) / az) ** 2) < 1) & (V[:, 1] < C[1] - 0.02)
    # (and the skin inside the head: the eyes' sockets and the mouth, which the opening's depth test let through, and
    # which pushed out round the skull stood in front of the cheeks as two discs; November 6, figure 5)
    inner = (np.linalg.norm(V - C, axis=1) < PUFFY["inner"]) & (col(("head",)) > 0.5)
    keep_v = skin & (hand < 0.5) & (V[:, 2] > PUFFY["hem"]) & ~opening & ~inner
    # (the ears left out of the hood and their holes closed over it: pushed out round the skull, their folds turned
    # over and showed as two dark discs beside the face; November 6, figure 5)
    ears = col(("ears",))
    faces = [f for f in F if keep_v[f].all() and not (ears[f] > 0.2).any()]
    ear_c = [V[(ears > 0.5) & (np.sign(V[:, 0]) == sg)].mean(0) for sg in (-1, 1)]
    # (the head's helpers and joints are not skin; the legs below the hem and the hands are left out)
    used = sorted({i for f in faces for i in f})
    remap = {o: n for n, o in enumerate(used)}
    P0 = V[used]
    nb = [[] for _ in used]
    for f in faces:
        for k in range(len(f)):
            a, b = remap[f[k]], remap[f[(k + 1) % len(f)]]
            nb[a].append(b)
            nb[b].append(a)
    nb = [np.array(sorted(set(x))) for x in nb]
    N = vertex_normals(V, F)[used]
    for _ in range(12):
        N = np.array([N[i] + N[n].sum(0) for i, n in enumerate(nb)])
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    arm = col(("upperarm_", "lowerarm_"))[used]
    pitch, amp = PUFFY["baffle"]
    t = PUFFY["thick"] * (1 - arm) + PUFFY["arm"] * arm + amp * np.sin(np.pi * P0[:, 2] / pitch) ** 2 * (1 - arm)
    body_pos = P0 + N * t[:, None]
    r = np.linalg.norm(P0 - C, axis=1)
    for _ in range(18):
        r = np.array([0.5 * r[i] + 0.5 * r[n].mean() for i, n in enumerate(nb)])
    d = (P0 - C) / np.maximum(np.linalg.norm(P0 - C, axis=1, keepdims=True), 1e-9)
    # (never inside the skin: by the face's opening the smoothed round dipped inside the cheeks, which showed through
    # the hood's edge as a stair-step; November 6)
    r0 = np.linalg.norm(P0 - C, axis=1)
    hood_pos = C + d * np.maximum(r + PUFFY["hood"], r0 + 0.012)[:, None]
    wh = smooth(0.35, 0.85, head[used])[:, None]
    Q = body_pos * (1 - wh) + hood_pos * wh
    me = bpy.data.meshes.new("puffy")
    me.from_pydata([tuple(q) for q in Q], [], [[remap[i] for i in f] for f in faces])
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    # the ears' holes (loops round each ear) and any other small hole in the shell (at the collar, where skin that is
    # not skin left a gap the suit's collar used to fill), filled and triangulated; not the cuffs, the hem or the face
    seen, filled = set(), 0
    for e0 in [e for e in bm.edges if e.is_boundary]:
        if e0.index in seen:
            continue
        loop, stack = [], [e0]
        while stack:
            e = stack.pop()
            if e.index in seen:
                continue
            seen.add(e.index)
            loop.append(e)
            for v in e.verts:
                stack += [x for x in v.link_edges if x.is_boundary and x.index not in seen]
        ids = [used[v.index] for e in loop for v in e.verts]
        cr = np.mean(V[ids], axis=0)
        cuff = (col(("lowerarm_",))[ids] + hand[ids]).mean() > 0.3
        near_ear = min(np.linalg.norm(cr - ec) for ec in ear_c) < 0.035 and len(loop) < 80
        if near_ear or (len(loop) < 40 and not cuff and cr[2] > PUFFY["hem"] + 0.08):
            res = bmesh.ops.holes_fill(bm, edges=loop, sides=0)
            bmesh.ops.triangulate(bm, faces=res["faces"])
            filled += 1
    bnd = [v for v in bm.verts if v.is_boundary]
    for _ in range(12):
        new_co = {}
        for v in bnd:
            nbv = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nbv) == 2:
                new_co[v] = v.co * 0.4 + (nbv[0].co + nbv[1].co) * 0.3
        for v, c in new_co.items():
            v.co = c
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = link("puffy", me)
    for n in names:
        o.vertex_groups.new(name=n)
    # the hood rides his head: its points take the head bone by how much of the hood they are (wh), and the weights
    # are smoothed over the shell, so the opening's rim turns with the face (November 6: with the cheek's skin on the
    # head and the rim beside it half on the neck, looking up into the aurora tore a stair-step at the hood's edge)
    Wu = W[used].copy()
    hj = gi["head"]
    Wu = Wu * (1 - wh) + np.eye(len(names))[hj][None, :] * wh
    near = (wh[:, 0] > 0.02) | (col(("neck_01",))[used] > 0.02)
    for _ in range(PUFFY["hood_smooth"]):
        Wu = np.where(near[:, None], np.array([0.5 * Wu[i] + 0.5 * Wu[n].mean(0) if len(n) else Wu[i] for i, n in enumerate(nb)]), Wu)
    Wu /= np.maximum(Wu.sum(1, keepdims=True), 1e-9)
    for j, n in enumerate(names):
        idx = np.nonzero(Wu[:, j] > 0.001)[0]
        vg = o.vertex_groups[n]
        for i in idx:
            vg.add([int(i)], float(Wu[i, j]), "REPLACE")
    o.parent = rig
    md = o.modifiers.new("rig", "ARMATURE")
    md.object = rig
    for p_ in me.polygons:
        p_.use_smooth = True
    log(f"  down suit from his skin: {len(faces)} faces, {len(used)} points; the hood round {np.round(C, 3).tolist()}; "
        f"{filled} ear holes closed")
    return o


def puffy_colours(me, names, rig):
    """the expedition suit's colours on the jacket (rest), as a colour attribute: royal blue, the hood, collar and
    forearms black with a reflective band below each elbow, a black band across the chest"""
    nv = len(me.vertices)
    W = {}
    for v in me.vertices:
        for g in v.groups:
            if g.group < len(names):
                W.setdefault(names[g.group], np.zeros(nv))[v.index] = g.weight
    gs = lambda pre: sum((w for g, w in W.items() if g.startswith(pre)), np.zeros(nv))
    head, fore, upper = gs(("head", "neck_01")), gs(("lowerarm_", "hand_")), gs(("upperarm_",))
    P = mesh_np(me)
    col = np.tile(np.array(SUIT_BLUE), (nv, 1))
    trunk = (fore + upper) < 0.5
    band = trunk & (P[:, 2] > CHEST_BAND[0]) & (P[:, 2] < CHEST_BAND[1])
    col[band] = SUIT_BLACK
    col[fore > 0.5] = SUIT_BLACK
    pbn = rig.pose.bones
    for sfx in "lr":
        e = np.array(rig.matrix_world @ pbn[f"lowerarm_{sfx}"].head)
        w_ = np.array(rig.matrix_world @ pbn[f"hand_{sfx}"].head)
        ax = (w_ - e) / np.linalg.norm(w_ - e)
        t = (P - e) @ ax
        side = (P[:, 0] > 0) if sfx == "l" else (P[:, 0] < 0)
        col[side & (fore > 0.3) & (t > 0.05) & (t < 0.085)] = SUIT_BAND
    col[head > 0.4] = SUIT_BLACK
    a = me.color_attributes.new("puffy", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", np.column_stack([col, np.ones(nv)]).astype(np.float32).ravel())
    return col


# the jacket's strip at the atlas's top: its colours along u, its occlusion along v (each vertex one uv: no seams)
STRIP = dict(v=(0.958, 0.996), u={"blue": 0.03, "black": 0.13, "band": 0.23}, end=0.27)


def puffy_strip_uv(me, col, others):
    """each jacket vertex's uv in the strip: its colour's place along u, its occlusion (rays against the jacket
    and the figure at rest) along v"""
    P = mesh_np(me)
    allV, allF, base = [P], [list(p.vertices) for p in me.polygons], len(P)
    for om in others:
        V = mesh_np(om)
        allV.append(V)
        allF += [[base + v for v in p.vertices] for p in om.polygons]
        base += len(V)
    bvh = BVHTree.FromPolygons(np.concatenate(allV).tolist(), allF, all_triangles=False)
    Nv = np.empty(len(P) * 3, np.float32)
    me.vertices.foreach_get("normal", Nv)
    Nv = Nv.reshape(-1, 3)
    D = fib_dirs(32)
    ao = np.ones(len(P))
    for i, (pt, n) in enumerate(zip(P, Nv)):
        nn = Vector(n)
        hits = tot = 0
        for d in D:
            dv = Vector(d)
            c = dv.dot(nn)
            if c <= 0.05:
                continue
            tot += c
            if bvh.ray_cast(Vector(pt) + nn * 0.004, dv, 0.18)[0] is not None:
                hits += c
        ao[i] = 1 - hits / max(tot, 1e-6)
    # (a blended colour's place: least squares on the three, its shares along the strip)
    A = np.array([SUIT_BLUE, SUIT_BLACK, SUIT_BAND]).T
    sh = np.clip(np.linalg.lstsq(A, col.T, rcond=None)[0].T, 0, 1)
    sh /= np.maximum(sh.sum(1, keepdims=True), 1e-6)
    which = sh @ np.array([STRIP["u"]["blue"], STRIP["u"]["black"], STRIP["u"]["band"]])
    v0, v1 = STRIP["v"]
    uv = np.column_stack([which, v0 + (v1 - v0) * ao])
    lv = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", lv)
    lay = me.uv_layers[0] if len(me.uv_layers) else me.uv_layers.new(name="orig")
    lay.data.foreach_set("uv", uv[lv].astype(np.float32).ravel())
    return ao


def paint_strip(tex, style="plain"):
    """the strip's pixels: the colours blended along u (blue, black, the band), darkened down v by occlusion; in model
    all its warm off-white"""
    h, w = tex.shape[:2]
    v0, v1 = STRIP["v"]
    y0, y1 = int(v0 * h) - 2, min(int(np.ceil(v1 * h)) + 2, h)
    xs = (np.arange(w) + 0.5) / w
    us = [STRIP["u"]["blue"], STRIP["u"]["black"], STRIP["u"]["band"]]
    cols = np.array([SUIT_BLUE, SUIT_BLACK, SUIT_BAND]) if style != "model" else np.array([srgb_lin(MODEL_TONE)] * 3)
    row = np.stack([np.interp(xs, us, cols[:, c]) for c in range(3)], -1)
    for y in range(y0, y1):
        a = np.clip(((y + 0.5) / h - v0) / (v1 - v0), 0, 1)
        tex[y, : int(STRIP["end"] * w) + 3] = row[: int(STRIP["end"] * w) + 3] * (1 - 0.55 * (1 - a))
    return tex


# ---------------------------------------------------------------- the head, looked at beside the headshot
def preview_material(name, image, alpha=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = image
    nt.links.new(tx.outputs[0], bs.inputs["Base Color"])
    if alpha:
        nt.links.new(tx.outputs[1], bs.inputs["Alpha"])
    bs.inputs["Roughness"].default_value = 0.6
    return m


def head_preview(island, style, path, scratch, log=print):
    """his head, neck and shoulders (the island's figure at rest, dressed, unposed) from the front, three-quarter,
    side and behind, in a style: for looking at the face and the collar without a build"""
    of = OUTFITS[island]
    body, rig, parts = make_human(of, style, log=log)
    hat = of.get("hat") if style in of.get("hat_styles", ()) else None
    hair = solid_hair(body, rig, parts["eyes"], hat, log) if (of.get("hair", True) or hat) else None
    skin, _ = skin_texture(body, parts["brows"], of, log, style)
    body.data.materials.clear()
    body.data.materials.append(preview_material("prev.skin", image_from(skin, "prev.skin")))
    parts["eyes"].data.materials.clear()
    parts["eyes"].data.materials.append(preview_material("prev.eyes", image_from(eye_texture(style), "prev.eyes")))
    if "suit" in parts:
        sv = taken(parts["suit"])
        srgb_, _ = suit_texture(parts["suit"], sv, of, log, style)
        bpy.data.meshes.remove(sv)
        parts["suit"].data.materials.clear()
        parts["suit"].data.materials.append(preview_material("prev.suit", image_from(srgb_, "prev.suit")))
    parts["brows"].hide_render = True
    if hair is not None:
        col = MODEL_TONE if style == "model" else (hat["colour"] if hat else HAIR_COLOUR[style])
        hair.data.materials.clear()
        hair.data.materials.append(preview_material("prev.hair", image_from(solid_texture(col), "prev.hair")))
    if of.get("puffy"):
        pu = make_puffy_shell(body, rig, parts, log)
        pu.data.materials.clear()
        pu.data.materials.append(preview_material("prev.puffy", image_from(solid_texture((40, 60, 160)), "prev.puffy")))
        if os.environ.get("PUFFY_DEBUG"):
            # (each face its own grey by its normal's facing from the head's middle: inward faces show dark)
            pass
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 560, 700
    scn.render.image_settings.file_format = "PNG"
    scn.render.film_transparent = False
    scn.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("prev")
    scn.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.70, 0.66, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.45
    for nm, loc, en, size in (("key", (-1.2, -1.6, 2.3), 55, 1.6), ("fill", (1.5, -1.2, 1.7), 22, 2.0), ("rim", (0.4, 1.4, 2.2), 25, 1.0)):
        L = bpy.data.lights.new(nm, "AREA")
        L.energy, L.size = en, size
        lo = link(nm, L)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 1.62)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    eye = np.array([tuple(parts["eyes"].matrix_world @ v.co) for v in parts["eyes"].data.vertices]).mean(0)
    c = Vector((0.0, eye[1] + 0.06, eye[2] - 0.12))
    cam = bpy.data.cameras.new("prev")
    cam.lens = 70
    co = link("prev", cam)
    scn.camera = co
    panels = []
    for k, (az, el, dist) in enumerate(((0.0, 0.02, 1.25), (0.65, 0.06, 1.25), (1.57, 0.02, 1.25), (2.6, 0.1, 1.25))):
        pos = c + Vector((math.sin(az) * dist, -math.cos(az) * dist, math.sin(el) * dist))
        co.location = pos
        co.rotation_euler = (c - pos).to_track_quat("-Z", "Y").to_euler()
        fp = os.path.join(scratch, f"head-{island}-{k}.png")
        scn.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        panels.append(fp)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    subprocess.run(["magick", *panels, "+append", path], check=True)
    for fp in panels:
        os.remove(fp)
    log(f"HEAD {path}")


# ---------------------------------------------------------------- main
def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out_dir = os.path.join(ROOT, "site", "public", "_islands", "touches")
    sheets = None
    scratch = os.environ.get("PHOTOGRAPHER_SCRATCH") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "photographer-figure")
    only = []
    head = None
    styles = list(STYLES)
    it = iter(args)
    for a in it:
        if a == "--out":
            out_dir = next(it)
        elif a == "--sheets":
            sheets = next(it)
        elif a == "--scratch":
            scratch = next(it)
        elif a == "--style":
            styles = next(it).split(",")
            bad = [x for x in styles if x not in STYLES]
            if bad:
                raise SystemExit(f"unknown style {bad}; styles: {', '.join(STYLES)}")
        elif a == "--head":
            head = next(it)
        elif a in OUTFITS:
            only.append(a)
        else:
            raise SystemExit(f"unknown argument {a!r}; islands: {', '.join(OUTFITS)}")
    os.makedirs(scratch, exist_ok=True)
    if head:
        for island in only or ["holy-cities"]:
            for style in styles:
                head_preview(island, style, head.replace(".png", f"-{island}-{style}.png"), scratch)
                clear()
        return
    report = {}
    for island in only or list(OUTFITS):
        for group in geometry_styles(island, styles):
            built = build_figure(island, group)
            for style, f in built.items():
                f["name"] = f"photographer-{island}"
                tail = "" if style == DEFAULT_STYLE else f"-{style}"
                path = os.path.join(out_dir, f"photographer-{island}{tail}.glb")
                size, jpg = write_glb(path, f, scratch)
                print(f"WROTE {path}: {size / 1024:.0f} KB (texture {jpg / 1024:.0f} KB), {f['triangles']} triangles, {f['vertices']} vertices")
                report[f"{island}{tail}"] = dict(kb=round(size / 1024), triangles=f["triangles"], eye=f["eye"],
                                                 camera_rest=f["camera"]["rest"], lens=f["lens"], lensFromFeet=f["lens_from_feet"])
                if sheets:
                    render_sheet(path, island, os.path.join(sheets, f"figure-{island}{tail}.png"), scratch)
            clear()
    print("REPORT " + json.dumps(report))


if __name__ == "__main__":
    main()
