"""The Wyoming riders' bodies (round eight): a MakeHuman figure, dressed and seated in the saddle, for
pipeline/wyoming_riders.py's THE MODEL step 4. Runs inside Blender (the bake's model()), with the MPFB extension.

    (called by wyoming_riders.model(); not run by itself)

Reads   the MakeHuman hm08 base mesh, its macro targets and the game-engine rig, as shipped with MPFB 2.0.17 (the
        Blender extension "mpfb" by Joel Palmius and the MakeHuman team, extensions.blender.org; the base mesh and
        targets CC0, the extension's code GPL-3.0-or-later, used here as a tool and not shipped)
        pipeline/terrain_cache/source/makehuman-system-assets/pack/   the MakeHuman system assets, CC0 (meta.json):
            clothes/male_casualsuit03 (a long-sleeved collared shirt and jeans), clothes/shoes03 (boots),
            eyebrows/eyebrow001, eyes/low-poly
Gives   a body (build()): the figure posed on the horse's walk's first frame, in the horse's model units, as faces
        (each one kind: skin, shirt, jeans, boots, hair, sleeve, forearm, eye, brow, lip), each vertex's share of the
        stirrup's bone (the lower leg; the rest rides the saddle's) and its side, TEXCOORD_0 in metres (the shirt's
        own pattern pieces, so a plaid follows its seams); and the head's measures, for the hat, the hair and the
        sunglasses wyoming_riders.py fits to it.

HOW. MPFB makes the human from its macros (BODIES: a man's and a woman's, adult), fits the clothes to it (their
mhclo offsets; the body under them is masked away by their delete groups), and rigs it with the game-engine
skeleton and its weights. Seated: the armature moved so the hip joints are over the saddle's seat, the spine leaned a
touch forward, the legs by IK to the stirrups (the ankle over the tread, the knee round the barrel: the pole angle
searched for the one that puts the knee nearest where it is asked), the arms by IK to the hands over the horn, the
hands turned thumbs up with the fingers curled round the reins, the feet level in the stirrups. The posed meshes are
taken with their modifiers (the pose and the masks), decimated (DECIMATE), and classed face by face.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / "pipeline/terrain_cache/source/makehuman-system-assets/pack"
SUIT = PACK / "clothes/male_casualsuit03/male_casualsuit03.mhclo"
BOOTS = PACK / "clothes/shoes03/shoes03.mhclo"
BROWS = PACK / "eyebrows/eyebrow001/eyebrow001.mhclo"
EYES = PACK / "eyes/low-poly/low-poly.mhclo"
# the woman's hair (his mother's to the shoulders, his sister's ponytail): MakeHuman's, drawn solid
HAIR = {"long": PACK / "hair/long01/long01.mhclo", "tail": PACK / "hair/ponytail01/ponytail01.mhclo"}

# MakeHuman's macros (0..1): age 0.5 is 25 years; gender 1 a man
BODIES = {
    "m": {"gender": 1.0, "age": 0.55, "muscle": 0.55, "weight": 0.52, "height": 0.5, "proportions": 0.6},
    "f": {"gender": 0.0, "age": 0.55, "muscle": 0.5, "weight": 0.48, "height": 0.55, "proportions": 0.6},
}
# what each mesh keeps after the decimation (of its faces as posed and masked)
KEEP = {"head": 0.09, "hands": 0.035, "suit": 0.135, "boots": 0.025, "brows": 0.4, "eyes": 0.35, "long": 0.07, "tail": 0.06}

_enabled = False


def _enable():
    global _enabled
    if not _enabled:
        import addon_utils
        addon_utils.enable("bl_ext.blender_org.mpfb", default_set=True, persistent=False)
        _enabled = True


def build(sex: str, T: dict, keep: dict | None = None, log=print) -> dict:
    """T, in metres in the horse's frame (Blender's: -y forward, +z up, +x the horse's and rider's left): hip (where
    the hip joints' middle goes), lean (radians forward), ankle/knee/wrist/elbow {"L", "R"} (IK targets; the knee and
    the elbow are poles). Returns the pieces (P metres, faces, kinds per face, uv per face corner, ss and side per
    vertex) and the head's measures."""
    import bpy
    import mathutils

    _enable()
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService

    keep = {**KEEP, **(keep or {})}
    before = set(bpy.data.objects)
    md = TargetService.get_default_macro_info_dict()
    md.update(BODIES[sex])
    h = HumanService.create_human(macro_detail_dict=md)
    HumanService.add_builtin_rig(h, "game_engine")
    rig = h.parent
    worn = {}
    for key, path, kind in (("suit", SUIT, "Clothes"), ("boots", BOOTS, "Clothes"), ("brows", BROWS, "Eyebrows"), ("eyes", EYES, "Eyes")):
        worn[key] = HumanService.add_mhclo_asset(str(path), h, asset_type=kind, subdiv_levels=0, material_type="MAKESKIN")
    if sex == "f":
        for key, path in HAIR.items():
            worn[key] = HumanService.add_mhclo_asset(str(path), h, asset_type="Clothes", subdiv_levels=0, material_type="MAKESKIN")
    objs = {"body": h, **worn}
    V = mathutils.Vector
    vl = bpy.context.view_layer

    pb = rig.pose.bones
    Ma = rig.matrix_world

    def head(n):
        vl.update()
        return Ma @ pb[n].head

    def tail(n):
        vl.update()
        return Ma @ pb[n].tail

    # ---- the hips over the seat
    vl.update()
    mid = (head("thigh_l") + head("thigh_r")) / 2
    rig.location = rig.location + (V(T["hip"]) - mid)
    vl.update()

    def turn(name, axis, angle, about=None):
        """rotate a pose bone about a world axis through its head (or `about`)"""
        vl.update()
        b = pb[name]
        M = Ma @ b.matrix
        c = V(about) if about is not None else M.to_translation()
        R = mathutils.Matrix.Translation(c) @ mathutils.Matrix.Rotation(angle, 4, V(axis)) @ mathutils.Matrix.Translation(-c)
        b.matrix = Ma.inverted() @ (R @ M)
        vl.update()

    # the pelvis upright over the seat and the spine a touch forward
    X = V((1, 0, 0))
    turn("spine_01", X, T.get("lean", 0.05))
    turn("neck_01", X, -T.get("lean", 0.05) * 0.6)

    # ---- the legs and the arms by IK, the pole angle searched
    def empty(name, at):
        e = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(e)
        e.location = V(at)
        return e

    def ik(bone, target, pole, ask, check):
        c = pb[bone].constraints.new("IK")
        c.target = empty(f"t.{bone}", target)
        c.pole_target = empty(f"p.{bone}", pole)
        c.chain_count = 2
        best = None
        for a in range(-180, 180, 15):
            c.pole_angle = np.radians(a)
            d = (head(check) - V(ask)).length
            if best is None or d < best[0]:
                best = (d, a)
        for a in np.arange(best[1] - 14, best[1] + 15, 2):
            c.pole_angle = np.radians(a)
            d = (head(check) - V(ask)).length
            if d < best[0]:
                best = (d, a)
        c.pole_angle = np.radians(best[1])
        vl.update()
        return best

    for s, sfx in (("L", "l"), ("R", "r")):
        kb = ik(f"calf_{sfx}", T["ankle"][s], T["knee"][s], T["knee"][s], f"calf_{sfx}")
        ab = ik(f"lowerarm_{sfx}", T["wrist"][s], T["elbow"][s], T["elbow"][s], f"lowerarm_{sfx}")
        log(f"IK {s}: knee off its ask {kb[0]:.3f} m (pole {kb[1]}), elbow {ab[0]:.3f} m (pole {ab[1]}); ankle off "
            f"{(head(f'foot_{sfx}') - V(T['ankle'][s])).length:.3f} m, wrist off {(head(f'hand_{sfx}') - V(T['wrist'][s])).length:.3f} m")

    # ---- the feet level in the stirrups, toes a little out
    for s, sfx, sg in (("L", "l", 1), ("R", "r", -1)):
        b = f"foot_{sfx}"
        d = (tail(b) - head(b)).normalized()
        want = V((0.18 * sg, -1.0, -0.35)).normalized()
        q = d.rotation_difference(want)
        turn(b, q.axis, q.angle)
    # ---- the hands: knuckles forward and down, thumbs up, fingers curled round the reins
    for s, sfx, sg in (("L", "l", 1), ("R", "r", -1)):
        b = f"hand_{sfx}"
        d = (tail(b) - head(b)).normalized()
        want = V((-0.25 * sg, -0.85, -0.45)).normalized()
        q = d.rotation_difference(want)
        turn(b, q.axis, q.angle)
        # roll about the hand's own length until the thumb's root is above it (thumbs up)
        best = None
        for a in np.radians(np.arange(-180, 180, 10)):
            turn(b, want, a)
            th = head(f"thumb_01_{sfx}") - head(b)
            th = th - want * th.dot(want)
            sc = th.normalized().z if th.length > 1e-6 else -1
            if best is None or sc > best[0]:
                best = (sc, a)
            turn(b, want, -a)
        turn(b, want, best[1])
        palm_c = (head(f"middle_01_{sfx}") + head(b)) / 2

        def curl(n, ang):
            # the curl's sign: the one that brings the bone's tip toward the palm's middle
            ax = (Ma.to_3x3() @ pb[n].matrix.to_3x3()).col[0].normalized()
            turn(n, ax, ang)
            d1 = (tail(n) - palm_c).length
            turn(n, ax, -2 * ang)
            d2 = (tail(n) - palm_c).length
            if d1 < d2:
                turn(n, ax, 2 * ang)
        for f_ in ("index", "middle", "ring", "pinky"):
            for j, ang in ((1, 1.1), (2, 1.3), (3, 0.9)):
                curl(f"{f_}_0{j}_{sfx}", ang)
        for j, ang in ((1, 0.3), (2, 0.5), (3, 0.4)):
            curl(f"thumb_0{j}_{sfx}", ang)

    # ---- the posed meshes (the pose and the masks), decimated: the body's head and its hands each to their own share
    vl.update()
    dg = bpy.context.evaluated_depsgraph_get()
    HANDS = ("hand_", "index_", "middle_", "ring_", "pinky_", "thumb_")
    LOWER = ("calf_", "foot_", "ball_")

    def taken(o):
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)  # (the evaluated mesh is in its object's frame; the object rides the rig)
        return me

    def split(me, groups, pred):
        """a copy of the mesh with only the faces whose vertices' mean weight in the named groups passes pred"""
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        dl = bm.verts.layers.deform.active
        gi = [i for i, g in enumerate(groups) if g.startswith(HANDS)]
        gone = []
        for f in bm.faces:
            w = np.mean([sum(v[dl].get(i, 0.0) for i in gi) for v in f.verts]) if dl else 0.0
            if not pred(w):
                gone.append(f)
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        m2 = bpy.data.meshes.new(me.name + ".part")
        bm.to_mesh(m2)
        bm.free()
        return m2

    def decimate(me, groups, ratio):
        if ratio >= 1.0:
            return me
        t = bpy.data.objects.new("tmp.dec", me)
        bpy.context.collection.objects.link(t)
        for g in groups:
            t.vertex_groups.new(name=g)
        md_ = t.modifiers.new("dec", "DECIMATE")
        md_.ratio = ratio
        md_.use_symmetry = True
        md_.symmetry_axis = "X"
        d2 = bpy.context.evaluated_depsgraph_get()
        m2 = bpy.data.meshes.new_from_object(t.evaluated_get(d2), preserve_all_data_layers=True, depsgraph=d2)
        bpy.data.objects.remove(t, do_unlink=True)
        return m2

    def arrays(me, groups):
        P = np.array([tuple(v.co) for v in me.vertices])
        W = {}
        for v in me.vertices:
            for g in v.groups:
                if g.group < len(groups):
                    W.setdefault(groups[g.group], np.zeros(len(me.vertices)))[v.index] = g.weight
        uvl = me.uv_layers.active.data if me.uv_layers.active else None
        faces, uvs = [], []
        for p in me.polygons:
            faces.append(tuple(p.vertices))
            uvs.append([tuple(uvl[li].uv) for li in p.loop_indices] if uvl else [(0.0, 0.0)] * len(p.vertices))
        return P, W, faces, uvs

    def gsum(W, n, prefixes):
        return sum((w for g, w in W.items() if g.startswith(prefixes)), np.zeros(n))

    def image_of(o):
        for m in o.data.materials:
            if m and m.node_tree:
                for nd in m.node_tree.nodes:
                    if nd.type == "TEX_IMAGE" and nd.image and "diffuse" in nd.image.name.lower():
                        return nd.image
        return None

    out = {"pieces": {}}
    for key, o in objs.items():
        groups = [g.name for g in o.vertex_groups]
        me = taken(o)
        n0 = sum(len(p.vertices) - 2 for p in me.polygons)
        if key == "body":
            parts_ = [decimate(split(me, groups, lambda w: w < 0.5), groups, keep["head"]),
                      decimate(split(me, groups, lambda w: w >= 0.5), groups, keep["hands"])]
        else:
            parts_ = [decimate(me, groups, keep[key])]
        P, W, faces, uvs = [], {}, [], []
        base = 0
        for m_ in parts_:
            p_, w_, f_, u_ = arrays(m_, groups)
            n = len(p_)
            for g in set(W) | set(w_):
                W[g] = np.concatenate([W.get(g, np.zeros(base)), w_.get(g, np.zeros(n))])
            P.append(p_)
            faces += [tuple(i + base for i in f) for f in f_]
            uvs += u_
            base += n
        P = np.concatenate(P)
        for g in W:
            if len(W[g]) < base:
                W[g] = np.concatenate([W[g], np.zeros(base - len(W[g]))])
        nv = len(P)
        ss = np.clip(gsum(W, nv, LOWER), 0, 1)
        fc = np.array([P[list(f)].mean(0) for f in faces])
        # ---- each face's kind
        kinds = []
        if key == "body":
            lips, scalp = W.get("lips", np.zeros(nv)), W.get("scalp", np.zeros(nv))
            arm = gsum(W, nv, ("upperarm_", "lowerarm_"))
            hand = gsum(W, nv, HANDS)
            for f in faces:
                fl = list(f)
                if lips[fl].mean() > 0.5:
                    kinds.append("lip")
                elif scalp[fl].mean() > 0.5:
                    kinds.append("scalp")
                elif arm[fl].mean() > 0.5 and hand[fl].mean() < 0.3:
                    kinds.append("forearm")
                else:
                    kinds.append("skin")
        elif key == "suit":
            img = image_of(o)
            px = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], -1)[..., :3] if img else None
            sh_l, el_l = {}, {}
            for s, sfx in (("L", "l"), ("R", "r")):
                sh_l[s], el_l[s] = np.array(head(f"upperarm_{sfx}")), np.array(head(f"lowerarm_{sfx}"))
            arm = gsum(W, nv, ("upperarm_", "lowerarm_", "hand_"))
            for f, uv, c in zip(faces, uvs, fc):
                u, v = np.mean(uv, 0)
                rgb = px[int(np.clip(v, 0, 0.999) * px.shape[0]), int(np.clip(u, 0, 0.999) * px.shape[1])] if px is not None else (0.5, 0.5, 0.5)
                if rgb[2] > rgb[0] + 0.04 and rgb[2] > 0.18:
                    kinds.append("jeans")
                elif arm[list(f)].mean() > 0.5:
                    s = "L" if c[0] > 0 else "R"
                    d = el_l[s] - sh_l[s]
                    t_ = float(np.dot(c - sh_l[s], d) / np.dot(d, d))
                    kinds.append("forearm" if t_ > 0.5 else "sleeve")
                else:
                    kinds.append("shirt")
        elif key == "boots":
            kinds = ["boots"] * len(faces)
        elif key == "brows":
            kinds = ["brow"] * len(faces)
        elif key in HAIR:
            kinds = ["hair"] * len(faces)
        elif key == "eyes":
            # the iris and pupil: the front of each eyeball, dark; the rest of it the white
            for f, c in zip(faces, fc):
                s = 1 if c[0] > 0 else -1
                sel = P[:, 0] * s > 0
                ctr = P[sel].mean(0)
                r = np.ptp(P[sel][:, 1]) / 2
                kinds.append("eye" if (ctr[1] - c[1]) > 0.55 * r else "white")
        # ---- TEXCOORD_0 in metres: the garment's own pieces, scaled by its area in the picture against on the body
        a3 = sum(np.linalg.norm(np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])) / 2 for f in faces)
        a2 = sum(abs(np.cross(np.subtract(uv[1], uv[0]), np.subtract(uv[2], uv[0]))) / 2 for uv in uvs)
        k_m = float(np.sqrt(a3 / max(a2, 1e-9))) if a2 > 0 else 1.0
        uvs = [[(u * k_m, v * k_m) for u, v in uv] for uv in uvs]
        n1 = sum(len(f) - 2 for f in faces)
        log(f"MESH {sex} {key}: {n0} triangles posed, {n1} kept; uv {k_m:.2f} m a unit")
        out["pieces"][key] = {"P": P, "faces": faces, "uv": uvs, "kinds": kinds, "ss": ss}
        if key == "suit":
            # the torso (for an over-layer): off the arms, above the belt
            armw = gsum(W, nv, ("upperarm_", "lowerarm_", "hand_"))
            belt = float(head("thigh_l")[2]) + 0.12
            out["pieces"][key]["torso"] = [j for j, f in enumerate(faces) if fc[j][2] > belt and (kinds[j] == "shirt" or armw[list(f)].mean() < 0.5)]
    # the bones' places as posed (for the classes and the head's measures)
    vl.update()
    out["bones"] = {b.name: (np.array(Ma @ b.head), np.array(Ma @ b.tail)) for b in pb}
    # leave the scene as it was
    for o in list(bpy.data.objects):
        if o not in before:
            bpy.data.objects.remove(o, do_unlink=True)
    return out
